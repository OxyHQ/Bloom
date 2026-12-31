//! A top toolbar that pads by the device's safe area on Kotlin: `TopToolbar(…).safeArea(true)` (a full-screen sheet's, which is under the
//! status bar) is the screen's `topToolbarSafeArea`, so its chrome draws the bar below the status bar; `.safeArea(false)` opts out for an inset panel.

#[test]
fn a_top_toolbar_that_pads_by_the_safe_area_draws_below_the_status_bar() {
    let root = std::env::temp_dir().join(format!("bloom-native-safe-area-{}", std::process::id()));
    let module = root.join("Sources/Safe");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Safe\",\n  platforms: [.android(26)],\n  targets: [.module(\"Safe\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("Safe.bloom"),
        "public struct Gallery: View {\n\
         \x20 var body: some View { ScrollView { Text(\"Photos\") }.topToolbar(TopToolbar(\"Add to story\").safeArea(true)) }\n\
         }\n\
         public struct Panel: View {\n\
         \x20 public var inset: Bool = false\n\
         \x20 var body: some View { ScrollView { Text(\"List\") }.topToolbar(TopToolbar(\"Live\").safeArea(inset)) }\n\
         }\n\
         public struct InPage: View {\n\
         \x20 var body: some View { ScrollView { Text(\"Rows\") }.screenScroll(.none).topToolbar(TopToolbar(\"Page\").safeArea(false)) }\n\
         }\n",
    )
    .expect("source");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert!(text.contains("topToolbarSafeArea = inset"), "{text}");
    assert_eq!(text.matches("boundedCanvas = true").count(), 1, "{text}");
    assert_eq!(text.matches("topToolbarSafeArea = true").count(), 1, "{text}");
    assert_eq!(text.matches("topToolbarSafeArea = false").count(), 1, "{text}");
    assert!(
        text.contains("TopToolbar(title = \"Add to story\", backLabel = String__common(CommonString.back))"),
        "{text}"
    );
    assert!(
        text.contains("TopToolbar(title = \"Page\", backLabel = String__common(CommonString.back))"),
        "{text}"
    );
}
