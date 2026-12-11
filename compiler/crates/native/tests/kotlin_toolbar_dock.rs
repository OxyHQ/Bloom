//! A top toolbar that docks on Kotlin: `.titleReveal(.onDock)` and a screen's `.scrollEdge`.

#[test]
fn a_top_toolbar_that_reveals_its_title_on_dock_and_a_screens_scroll_edge() {
    let root = std::env::temp_dir().join(format!("bloom-native-dock-{}", std::process::id()));
    let module = root.join("Sources/Dock");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Dock\",\n  platforms: [.android(26)],\n  targets: [.module(\"Dock\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("Dock.bloom"),
        "public struct Profile: View {\n\
         \x20 var body: some View {\n\
         \x20   Text(\"Posts\")\n\
         \x20     .topToolbar(TopToolbar(\"Nate\").titleReveal(.onDock))\n\
         \x20     .scrollEdge(.auto)\n\
         \x20 }\n\
         }\n\
         public struct Feed: View {\n\
         \x20 var body: some View {\n\
         \x20   Text(\"Feed\")\n\
         \x20     .scrollEdge(.none)\n\
         \x20 }\n\
         }\n",
    )
    .expect("source");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert!(
        text.contains(
            "TopToolbar(title = \"Nate\", titleReveal = TitleReveal.onDock, backLabel = String__common(CommonString.back), scrollEdge = ScrollEdge.auto)"
        ),
        "{text}"
    );
    // A scroll edge alone draws no top toolbar.
    assert!(text.contains("ScreenChrome(topToolbar = null)"), "{text}");
}
