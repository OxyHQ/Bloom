//! Bloom's interaction states (`docs/interaction-states.mdx`) on the native backends: a press is drawn in the view's corner whatever the
//! order the corner is written in, and `.interactionStates(false)` reaches the press (Kotlin's `bloomOnPress(states =)`, SwiftUI's
//! `BloomPressTarget`, right after its press).

fn package(name: &str, source: &str) -> std::path::PathBuf {
    let root = std::env::temp_dir().join(format!("bloom-native-states-{name}-{}", std::process::id()));
    let module = root.join("Sources/Rows");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Rows\",\n  platforms: [.android(26), .iOS(17)],\n  targets: [.module(\"Rows\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("Rows.bloom"), source).expect("source");
    root
}

const ROWS: &str = "public struct Rows: View {\n  let open: () -> Unit\n\n  var body: some View {\n    VStack {\n      HStack { Text(\"Who to follow\") }\n        .corner(.lg)\n        .onPress { open() }\n      HStack { Text(\"Clip\") }\n        .interactionStates(false)\n        .onPress { open() }\n        .corner(.sm)\n    }\n  }\n}\n";

#[test]
fn kotlin_hands_the_press_its_corner_and_its_states() {
    let root = package("kotlin", ROWS);
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert!(text.contains("stateShape = cornerShape(Corner.lg))"), "{text}");
    assert!(text.contains(", states = false, stateShape = cornerShape(Corner.sm))"), "{text}");
    assert!(!text.contains("bloomInteractionStates"), "{text}");
}

#[test]
fn swiftui_puts_the_corner_and_the_states_on_the_press() {
    let root = package("swift", ROWS);
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::swift::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{problems:?}");
    let view = &files.iter().find(|file| file.text.contains("struct Rows:")).unwrap().text;
    // Each right after its press, where `BloomPressTarget` takes it, whatever the order written.
    let first = view.find(".bloomOnPress").expect("a press");
    let corners = view[first..].find(".bloomPressCorners([BloomCornerLayer(.lg)])").expect(view);
    assert!(!view[first..first + corners].contains(".bloomCorner("), "{view}");
    let second = first + 1 + view[first + 1..].find(".bloomOnPress").expect("a second press");
    let after = &view[second..];
    let mut lines = after.lines().map(str::trim);
    lines.next();
    assert_eq!(lines.next(), Some(".bloomInteractionStates(false)"), "{view}");
    assert_eq!(lines.next(), Some(".bloomPressCorners([BloomCornerLayer(.sm)])"), "{view}");
}

const TABS: &str = "public struct Tabs: View {\n  let open: () -> Unit\n\n  var body: some View {\n    HStack {\n      HStack { Text(\"Following\") }\n        .role(.tab)\n        .onPress { open() }\n    }\n  }\n}\n";

#[test]
fn a_tab_takes_no_layer_on_either_backend() {
    let root = package("tabs-kotlin", TABS);
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert!(text.contains(", states = false)"), "{text}");
    let root = package("tabs-swift", TABS);
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::swift::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{problems:?}");
    let view = &files.iter().find(|file| file.text.contains("struct Tabs:")).unwrap().text;
    let press = view.find(".bloomOnPress").expect(view);
    let mut lines = view[press..].lines().map(str::trim);
    lines.next();
    assert_eq!(lines.next(), Some(".bloomInteractionStates(false)"), "{view}");
}
