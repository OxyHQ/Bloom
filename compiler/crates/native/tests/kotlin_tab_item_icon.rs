//! `TabItem(…).icon(.name)` is drawn on Android, as the DOM draws it (the glyph before the label): Compose's `TabItem` takes an
//! `icon`, so the backend writes it instead of reporting "the runtime's `TabItem` takes no `icon`".

#[test]
fn a_tab_draws_its_icon() {
    let root = std::env::temp_dir().join(format!("bloom-native-tab-icon-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/Tabbed");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Tabbed\",\n  platforms: [.android(26)],\n  targets: [.module(\"Tabbed\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("Tabbed.bloom"),
        "public struct Tabbed: View {\n  @State private var tab: String = \"a\"\n  var body: some View {\n    Tabs($tab) {\n      TabItem(\"a\", \"Discover\").icon(.search)\n      TabItem(\"b\", \"Requests\").icon(.mail).count(2)\n    }\n  }\n}\n",
    )
    .expect("source");
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{problems:?}");
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert!(text.contains("icon = "), "the tab's icon is not written:\n{text}");
}

#[test]
fn the_runtime_tab_item_takes_an_icon() {
    let params = bloom_native::android::runtime_params_of("TabItem").expect("TabItem is the runtime's");
    assert!(params.contains("icon"), "{params:?}");
}
