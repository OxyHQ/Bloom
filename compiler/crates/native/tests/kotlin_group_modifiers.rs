//! The modifiers of a `Group` on the Kotlin backend: a group has no box, so what needs none applies to it (beside or around its
//! views), and what needs one is reported.

fn emit(name: &str, body: &str) -> (String, Vec<String>) {
    let root = std::env::temp_dir().join(format!("bloom-native-group-{name}-{}", std::process::id()));
    let module = root.join("Sources/Gate");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Gate\",\n  platforms: [.android(26)],\n  targets: [.module(\"Gate\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("Gate.bloom"), body).expect("source");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    (files.iter().map(|f| f.text.clone()).collect(), problems.into_iter().map(|p| p.message).collect())
}

/// `Group { if loaded { content } else { pending } }.task(id: account) { load() }` (Mention's supervision gate, Explore's trends,
/// oxy's follow button): the load runs beside the group's views. The emitter dropped every modifier of a group but its sheet, so
/// the load never ran and the screen waited on its skeleton forever.
#[test]
fn a_group_runs_its_effects() {
    let (text, problems) = emit(
        "effects",
        "public struct Gate: View {\n  @State private var loaded: Bool = false\n  @State private var account: String = \"a\"\n  @State private var seen: Int = 0\n  var body: some View {\n    Group {\n      if loaded {\n        Text(\"content\")\n      } else {\n        Text(\"pending\")\n      }\n    }\n    .task(id: account) { loaded = true }\n    .task { seen = 1 }\n    .onChange(of: loaded) { _, _ in seen = 2 }\n    .onAppear { seen = 3 }\n  }\n}\n",
    );
    assert!(problems.is_empty(), "{problems:?}");
    let keyed = text.find("BloomTask({ account })").unwrap_or_else(|| panic!("the keyed task: {text}"));
    assert!(text[keyed..].contains("loaded = true"), "{text}");
    assert!(text.contains("LaunchedEffect(Unit)"), "the plain task and the appearance: {text}");
    assert!(text.contains("OnChange(loaded)"), "{text}");
    assert!(
        text.find("Text(\"pending\"").is_some_and(|views| views < keyed),
        "beside the group's views: {text}"
    );
    // No box: the views stay in the parent's layout.
    assert!(!text.contains("Box(modifier"), "{text}");
}

/// The scopes around a group's views (a colour, an environment value) and its identity apply to them as to any view's.
#[test]
fn a_group_scopes_its_views() {
    let (text, problems) = emit(
        "scopes",
        "public struct Gate: View {\n  @State private var id: String = \"a\"\n  var body: some View {\n    Group {\n      Text(\"one\")\n      Text(\"two\")\n    }\n    .colorScope(.dark)\n    .haptics(false)\n    .id(id)\n  }\n}\n",
    );
    assert!(problems.is_empty(), "{problems:?}");
    let scope = text
        .find("ColorScope(scope = ColorScopeMode.dark)")
        .unwrap_or_else(|| panic!("the colour scope: {text}"));
    assert!(text[scope..].contains("Text(\"one\"") && text[scope..].contains("Text(\"two\""), "{text}");
    assert!(text.contains("BloomHaptics(false)"), "{text}");
    assert!(text.contains("key(id)"), "{text}");
}

/// `.testID` on a group is each of its views' (SwiftUI's modifiers on a `Group` apply to each view), those a `for` draws too: a group
/// has no box to carry one test tag, and the emitter reported it.
#[test]
fn a_group_gives_each_view_its_test_id() {
    let (text, problems) = emit(
        "test-id",
        "public struct Gate: View {\n  let names: [String] = [\"a\", \"b\"]\n  var body: some View {\n    VStack {\n      Group {\n        Text(\"one\")\n        for name in names {\n          Text(name)\n        }\n      }\n      .testID(\"gate\")\n      Text(\"after\")\n    }\n  }\n}\n",
    );
    assert!(problems.is_empty(), "{problems:?}");
    assert!(text.contains("Text(\"one\", modifier = Modifier.bloomTestID(\"gate\"))"), "{text}");
    assert!(
        text.contains("Text(name, modifier = Modifier.bloomTestID(\"gate\"))"),
        "each pass's view: {text}"
    );
    assert!(text.contains("Text(\"after\")"), "a view after the group keeps none: {text}");
    // No box: the views stay in the parent's layout.
    assert!(!text.contains("Box(modifier"), "{text}");
}

/// A group at a screen's root has the screen's chrome, as a stack has (`ScreenChrome` with its top toolbar's title); it was
/// reported "outside an island".
#[test]
fn a_group_at_a_screens_root_has_its_chrome() {
    let (text, problems) = emit(
        "chrome",
        "public struct Gate: View {\n  var body: some View {\n    Group {\n      Text(\"one\")\n    }\n    .title(\"Inbox\")\n  }\n}\n",
    );
    assert!(problems.is_empty(), "{problems:?}");
    let chrome = text.find("ScreenChrome(").unwrap_or_else(|| panic!("the screen's chrome: {text}"));
    assert!(text[chrome..].contains("title = \"Inbox\""), "{text}");
    assert!(text[chrome..].contains("Text(\"one\""), "{text}");
}

/// What needs a box has none on a group: the checker refuses a padding or a press on one (B0501), and what the language lets a group
/// say but Compose does not draw on it (a keyboard's room, which a screen's chrome on the native host does not take yet) is reported, so
/// `bloom check` says so rather than the app losing it silently.
#[test]
fn a_group_reports_what_needs_a_box() {
    let (_, problems) = emit(
        "boxed",
        "public struct Gate: View {\n  var body: some View {\n    Group {\n      Text(\"one\")\n    }\n    .keyboardAvoiding()\n  }\n}\n",
    );
    assert!(problems.iter().any(|p| p.contains("`.keyboardAvoiding`")), "{problems:?}");
}

#[test]
fn a_growing_view_value_receives_the_remaining_room_on_both_axes() {
    let (text, problems) = emit(
        "slots",
        r#"public struct Gate: View {
  let content: View

  var body: some View {
    VStack {
      content.grow().basis(.none).shrink(.normal)
      HStack {
        content.shrink(.normal).basis(.none).grow()
        content.basis("120")
      }
      content.basis(.none)
    }
  }
}
"#,
    );
    assert!(problems.is_empty(), "{problems:?}");
    assert_eq!(text.matches("Box(modifier = Modifier.weight(1f))").count(), 2, "{text}");
    assert_eq!(text.matches("bloomFrame(height = Space.none)").count(), 1, "{text}");
    assert!(text.contains("bloomFrame(width = Space._120)"), "{text}");
}
