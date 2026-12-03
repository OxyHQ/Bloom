//! Bloom's `Menu` on the Kotlin backend.

fn emit(tag: &str, source: &str) -> (String, Vec<String>) {
    let root = std::env::temp_dir().join(format!("bloom-native-menu-{tag}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/Menus");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Menus\",\n  platforms: [.android(26)],\n  targets: [.module(\"Menus\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("Menus.bloom"), source).expect("source");
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    (files.iter().map(|f| f.text.clone()).collect(), problems.into_iter().map(|p| p.message).collect())
}

/// A row's key chord and a menu's own actions are not drawn on Kotlin yet: each is a problem naming
/// it, not a parameter kotlinc would reject. A row's `.subtitle` and `.keepOpen` and the menu's
/// `.presented` are the runtime's own (the subtitle is not the screen's chrome).
#[test]
fn a_menu_reports_what_it_does_not_draw() {
    let source = "public struct Menus: View {\n  @State var open = false\n  var body: some View {\n    Menu(Text(\"More\")) {\n      Item(\"Copy\").subtitle(\"The link\").keepOpen().shortcut(\"c\")\n    }\n    .presented($open)\n    .actions { }\n  }\n}\n";
    let (text, problems) = emit("report", source);
    assert_eq!(
        problems,
        [
            "kotlin-compose: a menu's `.actions` is not supported by this backend yet",
            "kotlin-compose: a menu row's `.shortcut` is not supported by this backend yet",
        ],
    );
    assert!(text.contains("subtitle = \"The link\""), "{text}");
    assert!(!text.contains("ScreenChrome("), "{text}");
}

/// `.label(title)` names the menu (its trigger's accessibility name), beside the trigger itself.
#[test]
fn a_menus_label_is_its_name() {
    let source = "public struct Menus: View {\n  let title: String\n  var body: some View {\n    Menu(Text(\"More\")) {\n      Item(\"Copy\")\n    }\n    .label(title)\n  }\n}\n";
    let (text, problems) = emit("label", source);
    assert!(problems.is_empty(), "{problems:?}");
    assert!(text.contains("label = title"), "{text}");
}
