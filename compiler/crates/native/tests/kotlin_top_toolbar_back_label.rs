//! A screen's top toolbar on Kotlin: `.backLabel` names the back button; `TopToolbar(…).inPage()` compiles.

#[test]
fn a_screens_back_label_names_its_back_button_and_an_in_page_top_toolbar_is_the_native_one() {
    let root = std::env::temp_dir().join(format!("bloom-native-back-label-{}", std::process::id()));
    let module = root.join("Sources/Back");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Back\",\n  platforms: [.android(26)],\n  targets: [.module(\"Back\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("Back.bloom"),
        "public struct Search: View {\n\
         \x20 var body: some View {\n\
         \x20   Text(\"Results\")\n\
         \x20     .title(\"Search\")\n\
         \x20     .backLabel(\"Back\")\n\
         \x20 }\n\
         }\n\
         public struct Standard: View {\n\
         \x20 var body: some View { ScrollView { Text(\"Body\") }.topToolbar(TopToolbar(\"Bar\").presentation(.bar)) }\n\
         }\n\
         public struct NoEdge: View {\n\
         \x20 var body: some View { ScrollView { Text(\"Body\") }.topToolbar(TopToolbar(\"Clear\").scrollEdge(.none)) }\n\
         }\n\
         public struct Explore: View {\n\
         \x20 var body: some View {\n\
         \x20   Text(\"Trends\")\n\
         \x20     .topToolbar(TopToolbar(\"Explore\").presentation(.floating).backLabel(\"Atrás\").inPage())\n\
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
        text.contains("TopToolbar(title = \"Bar\", presentation = TopToolbarPresentation.bar, backLabel = String__common(CommonString.back))"),
        "{text}"
    );
    assert!(text.contains("TopToolbar(title = \"Clear\", scrollEdge = ScrollEdge.none, backLabel = String__common(CommonString.back))"), "{text}");
    assert!(
        !text.contains("progressiveTopToolbar"),
        "the toolbars' edges read no backdrop: nothing to switch off"
    );
    assert!(text.contains("TopToolbar(title = \"Search\", backLabel = \"Back\")"), "{text}");
    assert!(text.contains("TopToolbar(title = \"Explore\", backLabel = \"Atrás\")"), "{text}");
}
