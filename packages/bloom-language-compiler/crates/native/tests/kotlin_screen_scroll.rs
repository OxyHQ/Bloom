//! A stack at a screen's root scrolls in its viewport on Kotlin (`.screenScroll(.auto)`).

#[test]
fn a_stack_at_a_screens_root_scrolls_in_its_viewport_unless_it_says_otherwise() {
    let root = std::env::temp_dir().join(format!("bloom-native-screen-scroll-{}", std::process::id()));
    let module = root.join("Sources/Scroll");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Scroll\",\n  platforms: [.android(26)],\n  targets: [.module(\"Scroll\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("Scroll.bloom"),
        "public struct Explore: View {\n\
         \x20 var body: some View {\n\
         \x20   VStack { Text(\"Trends\") }\n\
         \x20     .title(\"Explore\")\n\
         \x20 }\n\
         }\n\
         public struct Canvas: View {\n\
         \x20 var body: some View {\n\
         \x20   VStack { Text(\"Map\") }\n\
         \x20     .title(\"Map\")\n\
         \x20     .screenScroll(.none)\n\
         \x20 }\n\
         }\n",
    )
    .expect("source");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    let explore = text.split("fun Explore(").nth(1).expect("Explore");
    let explore = explore.split("fun Canvas(").next().unwrap_or(explore);
    assert!(explore.contains("ScrollView {"), "{text}");
    let canvas = text.split("fun Canvas(").nth(1).expect("Canvas");
    let canvas = canvas.split("fun Explore(").next().unwrap_or(canvas);
    assert!(!canvas.contains("ScrollView {"), "{text}");
}
