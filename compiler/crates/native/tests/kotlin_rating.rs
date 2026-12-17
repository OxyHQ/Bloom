//! `Rating(…)` on the Kotlin backend: the runtime's `Rating` (`Rating.kt`), as the DOM's `rating.ts` draws it: its value, its count and
//! the count's style, its size, its five stars and their fill, its paints. Before, Compose had no `Rating` and every app that drew one
//! (Homiio's review lists and property cards) stopped at "the `Rating` node is not supported by this backend yet".

#[test]
fn a_rating_is_the_runtimes_with_its_options() {
    let root = std::env::temp_dir().join(format!("bloom-native-rating-{}", std::process::id()));
    let module = root.join("Sources/Stars");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Stars\",\n  platforms: [.android(26)],\n  targets: [.module(\"Stars\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("Stars.bloom"),
        "public struct Stars: View {\n  var body: some View {\n    VStack {\n      Rating(4.92).count(128).countStyle(.reviews).size(.sm)\n      Rating(\"4,5\").style(.stars).fillValue(4.5).starTint(.primary).showsValue(false)\n      Rating(none)\n    }\n  }\n}\n",
    )
    .expect("source");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert!(text.contains("Rating(4.92"), "{text}");
    assert!(text.contains("countStyle = RatingCountStyle.reviews"), "{text}");
    assert!(text.contains("size = ControlSize.sm"), "{text}");
    assert!(text.contains("style = RatingStyle.stars"), "{text}");
    assert!(text.contains("showsValue = false"), "{text}");
}
