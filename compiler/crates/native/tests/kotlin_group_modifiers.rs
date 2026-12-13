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

/// What needs a box has none on a group: the checker refuses a padding or a press on one (B0501), and what the language lets a group
/// say but Compose has no box for (a UI test's id) is reported, so `bloom check` says so rather than the app losing it silently.
#[test]
fn a_group_reports_what_needs_a_box() {
    let (_, problems) = emit(
        "boxed",
        "public struct Gate: View {\n  var body: some View {\n    Group {\n      Text(\"one\")\n    }\n    .testID(\"gate\")\n  }\n}\n",
    );
    assert!(
        problems.iter().any(|p| p.contains("`.testID` on a `Group`, which has no box of its own")),
        "{problems:?}"
    );
}
