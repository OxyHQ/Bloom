//! A sheet presented by a `Group` on the Kotlin backend.

/// `Group { button; … }.sheet(open, …)` (Oxy's account button: its row, its dialog, and the sheet a phone opens): the group has no box,
/// but its sheet needs none; it is drawn after the group's views. The emitter dropped it, and the account button of Mention's drawer
/// opened nothing on Android.
#[test]
fn a_group_presents_its_sheet() {
    let root = std::env::temp_dir().join(format!("bloom-native-group-sheet-{}", std::process::id()));
    let module = root.join("Sources/Account");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Account\",\n  platforms: [.android(26)],\n  targets: [.module(\"Account\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("Account.bloom"),
        "public struct Account: View {\n  @State private var open: Bool = false\n  var body: some View {\n    Group {\n      Button(Text(\"Nate\")).onPress { open = true }\n      Text(\"menu\")\n    }\n    .sheet(open, { Text(\"accounts\") }, { onDismiss: { open = false } })\n  }\n}\n",
    )
    .expect("source");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    let sheet = text.find("BloomSheet(").unwrap_or_else(|| panic!("the group's sheet: {text}"));
    assert!(text[sheet..].contains("Text(\"accounts\""), "{text}");
    assert!(text.find("Text(\"menu\"").is_some_and(|menu| menu < sheet), "after the group's views: {text}");
}

fn emit_sheet(name: &str, source: &str, android: bool) -> (String, Vec<String>) {
    let root = std::env::temp_dir().join(format!("bloom-native-sheet-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/Card");
    std::fs::create_dir_all(&module).expect("package");
    let platform = if android { ".android(26)" } else { ".iOS(17)" };
    std::fs::write(
        root.join("Package.bloom"),
        format!("let package = Package(\n  name: \"Card\",\n  platforms: [{platform}],\n  targets: [.module(\"Card\")]\n)\n"),
    )
    .expect("manifest");
    std::fs::write(module.join("Card.bloom"), source).expect("source");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) =
        if android { bloom_native::kotlin::emit_all(&app) } else { bloom_native::swift::emit_all(&app) };
    let _ = std::fs::remove_dir_all(&root);
    (files.iter().map(|f| f.text.clone()).collect(), problems.into_iter().map(|p| p.message).collect())
}

const SHEET_ID: &str = "public struct Card: View {\n  @State private var open: Bool = false\n  @State private var person: String = \"a\"\n  @State private var lifts: Bool = false\n  var body: some View {\n    Text(\"x\").sheet(open, { BottomSheet { Text(\"card\") }.id(person).keyboardAvoiding(lifts) })\n  }\n}\n";

/// `BottomSheet { … }.id(v)`: what the sheet draws is a new view for a new `v` (another person's card), as `.id` on any view; the
/// native backends refused it. `.keyboardAvoiding(v)` reaches the runtime's sheet on Android.
#[test]
fn a_sheets_id_keys_what_it_draws_on_android() {
    let (text, problems) = emit_sheet("id-android", SHEET_ID, true);
    assert!(problems.is_empty(), "{problems:?}");
    let sheet = text.find("BloomSheet(").unwrap_or_else(|| panic!("the sheet: {text}"));
    assert!(text[sheet..].contains("keyboardAvoiding = lifts"), "{text}");
    let key = text[sheet..].find("key(person)").unwrap_or_else(|| panic!("the content's identity: {text}"));
    assert!(text[sheet + key..].contains("Text(\"card\""), "{text}");
}

/// The same on iOS: the content is one view with the identity, and `.keyboardAvoiding(false)` lets the keyboard rise over it
/// (SwiftUI's keyboard safe area ignored), as Android's sheet keeps its height; the SwiftUI backend wrote nothing for it.
#[test]
fn a_sheets_id_and_keyboard_reach_swiftui() {
    let (text, problems) = emit_sheet("id-ios", SHEET_ID, false);
    assert!(problems.is_empty(), "{problems:?}");
    assert!(
        text.contains(
            "}.id(person).ignoresSafeArea((lifts) ? SafeAreaRegions() : .keyboard, edges: .bottom)"
        ),
        "{text}"
    );
}

const SHEET_FILL: &str = "public struct Card: View {\n  @State private var open: Bool = false\n  var body: some View {\n    Text(\"x\").sheet(open, { BottomSheet { Text(\"card\") }.dragIndicator(.hidden).sizing(.fill) })\n  }\n}\n";

/// `.dragIndicator(.hidden)` and `.sizing(.fill)` reach the runtime's sheet on Android.
#[test]
fn a_sheets_handle_and_sizing_reach_compose() {
    let (text, problems) = emit_sheet("fill-android", SHEET_FILL, true);
    assert!(problems.is_empty(), "{problems:?}");
    assert!(text.contains("showDragIndicator = false"), "{text}");
    assert!(text.contains("fill = true"), "{text}");
}

/// On iOS a handle hidden is `showDragIndicator: false`, and `.sizing(.fill)` is SwiftUI's sheet at its large detent (as tall as its
/// room); the SwiftUI backend wrote nothing for `fill`.
#[test]
fn a_sheets_handle_and_sizing_reach_swiftui() {
    let (text, problems) = emit_sheet("fill-ios", SHEET_FILL, false);
    assert!(problems.is_empty(), "{problems:?}");
    assert!(text.contains("showDragIndicator: false"), "{text}");
    assert!(text.contains("detents: (true) ? [.large] : []"), "{text}");
}

#[test]
fn the_handle_can_own_sheet_dismissal_without_removing_it() {
    let source = SHEET_FILL.replace(".hidden", ".handleOnly");
    for (platform, android, expected) in [
        ("handle-android", true, "handleOnly = true"),
        ("handle-ios", false, "showDragIndicator: true, handleOnly: true"),
    ] {
        let (text, problems) = emit_sheet(platform, &source, android);
        assert!(problems.is_empty(), "{problems:?}");
        assert!(text.contains(expected), "{text}");
        assert!(!text.contains("showDragIndicator = false"), "{text}");
    }
}

#[test]
fn the_handle_tracks_a_runtime_choice_of_dismissal() {
    let source = SHEET_FILL.replace(".hidden", "open ? .handleOnly : .hidden");
    for (platform, android, expected) in
        [("choice-android", true, "handleOnly = (open)"), ("choice-ios", false, "handleOnly: (open)")]
    {
        let (text, problems) = emit_sheet(platform, &source, android);
        assert!(problems.is_empty(), "{problems:?}");
        assert!(text.contains(expected), "{text}");
        assert!(
            !text.contains("showDragIndicator = false") && !text.contains("showDragIndicator: false"),
            "{text}"
        );
    }
}
