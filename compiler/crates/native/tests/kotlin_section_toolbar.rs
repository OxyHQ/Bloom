//! A section's toolbar on Kotlin: `TopToolbar(title).presentation(.section)` written in the content is the runtime's `TopToolbar` in place,
//! with its section presentation and its trailing Buttons, and leaves the screen's own toolbar as it was.

#[test]
fn a_section_toolbar_in_the_content_is_drawn_where_it_is_written() {
    let root = std::env::temp_dir().join(format!("bloom-native-section-toolbar-{}", std::process::id()));
    let module = root.join("Sources/Band");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Band\",\n  platforms: [.android(26)],\n  targets: [.module(\"Band\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("Band.bloom"),
        "public struct Band: View {\n\
         \x20 var body: some View {\n\
         \x20   VStack(spacing: .md) {\n\
         \x20     TopToolbar(\"Who to follow\")\n\
         \x20       .presentation(.section)\n\
         \x20       .toolbar { Button(\"See more\").size(.compact).onPress { } }\n\
         \x20     Text(\"Cards\")\n\
         \x20   }\n\
         \x20   .topToolbar(TopToolbar(\"Home\"))\n\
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
            "TopToolbar(title = \"Who to follow\", presentation = TopToolbarPresentation.section, toolbar = {"
        ),
        "{text}"
    );
    assert!(text.contains("Button(\"See more\", size = ButtonSize.compact"), "{text}");
    assert!(
        text.contains("TopToolbar(title = \"Home\", backLabel = String__common(CommonString.back))"),
        "the screen's toolbar stays the screen's: {text}"
    );
}
