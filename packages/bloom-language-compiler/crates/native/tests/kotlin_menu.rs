//! Bloom's `Menu` on the Kotlin backend.

/// A menu row's subtitle, check, staying open and key chord, and a menu's actions and binding, are
/// not drawn on Kotlin yet: each is a problem naming it, not a parameter kotlinc would reject.
#[test]
fn a_menu_reports_what_it_does_not_draw() {
    let root = std::env::temp_dir().join(format!("bloom-native-menu-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/Menus");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Menus\",\n  platforms: [.android(26)],\n  targets: [.module(\"Menus\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("Menus.bloom"),
        "public struct Menus: View {\n  @State var open = false\n  var body: some View {\n    Menu(Text(\"More\")) {\n      Item(\"Copy\").subtitle(\"The link\").keepOpen()\n    }\n    .presented($open)\n  }\n}\n",
    )
    .expect("source");
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (_, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    let messages: Vec<&str> = problems.iter().map(|p| p.message.as_str()).collect();
    assert_eq!(
        messages,
        [
            "kotlin-compose: a menu's `.presented` is not supported by this backend yet",
            "kotlin-compose: a menu row's `.subtitle` is not supported by this backend yet",
            "kotlin-compose: a menu row's `.keepOpen` is not supported by this backend yet",
        ],
    );
}
