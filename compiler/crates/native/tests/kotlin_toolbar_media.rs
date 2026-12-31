//! A top toolbar over media on Kotlin: `.tone(.onImage)` with `.titleReveal(.onScroll)` (a video's page, its title a level below the
//! page's own heading: `.headingLevel(2)`, nothing to draw on Android) and alone (a reel).

#[test]
fn a_top_toolbar_over_media_takes_its_tone() {
    let root = std::env::temp_dir().join(format!("bloom-native-media-{}", std::process::id()));
    let module = root.join("Sources/Media");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Media\",\n  platforms: [.android(26)],\n  targets: [.module(\"Media\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("Media.bloom"),
        "public struct Watch: View {\n\
         \x20 var body: some View {\n\
         \x20   Text(\"Player\")\n\
         \x20     .topToolbarPlacement(.overlay)\n\
         \x20     .topToolbar(TopToolbar(\"Video\").tone(.onImage).titleReveal(.onScroll).headingLevel(2))\n\
         \x20 }\n\
         }\n\
         public struct Reel: View {\n\
         \x20 var body: some View {\n\
         \x20   Text(\"Reel\")\n\
         \x20     .topToolbar(TopToolbar(\"For You\").tone(.onImage).scrollEdge(.none))\n\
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
            "TopToolbar(title = \"Video\", tone = TopToolbarTone.onImage, titleReveal = TitleReveal.onScroll"
        ),
        "{text}"
    );
    assert!(text.contains("topToolbarPlacement = ChromePlacement.overlay"), "{text}");
    // A change of ink, even at runtime, must not change the screen's insets.
    assert!(!text.contains("topToolbarOverMedia"), "{text}");
    assert!(text.contains("tone = TopToolbarTone.onImage, scrollEdge = ScrollEdge.none"), "{text}");
}
