//! A screen's header on Kotlin: `.backLabel` names the back button; `Header(…).inPage()` compiles.

#[test]
fn a_screens_back_label_names_its_back_button_and_an_in_page_header_is_the_native_one() {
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
         \x20 var body: some View { ScrollView { Text(\"Body\") }.header(Header(\"Bar\").presentation(.bar)) }\n\
         }\n\
         public struct NoEdge: View {\n\
         \x20 var body: some View { ScrollView { Text(\"Body\") }.header(Header(\"Clear\").scrollEdge(.none)) }\n\
         }\n\
         public struct Explore: View {\n\
         \x20 var body: some View {\n\
         \x20   Text(\"Trends\")\n\
         \x20     .header(Header(\"Explore\").presentation(.floating).backLabel(\"Atrás\").inPage())\n\
         \x20 }\n\
         }\n",
    )
    .expect("source");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert!(text.contains("PageHeader(title = \"Bar\", presentation = HeaderPresentation.bar)"), "{text}");
    assert!(text.contains("PageHeader(title = \"Clear\", scrollEdge = ScrollEdge.none)"), "{text}");
    assert_eq!(text.matches("progressiveHeader = false").count(), 2);
    assert!(text.contains("PageHeader(title = \"Search\", backLabel = \"Back\")"), "{text}");
    assert!(text.contains("PageHeader(title = \"Explore\", backLabel = \"Atrás\")"), "{text}");
}
