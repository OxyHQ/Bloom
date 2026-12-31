//! `.fullScreenCover($open, Gallery(items))` on the Kotlin backend: the runtime's `GalleryCover`, drawn after the view as a
//! sheet is, with the gallery's page binding, corner, indicator and style; the view itself keeps no `fullScreenCover`. The view
//! is drawn in the scope of its pictures (`GallerySourceScope`), the thumbnails the viewer grows out of and shrinks back into.

fn emit(source: &str) -> (String, Vec<String>) {
    // One directory per test: they run in threads of the same process.
    let name = std::thread::current().name().unwrap_or("test").replace("::", "-");
    let root = std::env::temp_dir().join(format!("bloom-native-gallery-cover-{}-{name}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/Shell");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Shell\",\n  platforms: [.android(26)],\n  targets: [.module(\"Shell\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("Shell.bloom"), source).expect("source");
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    (files.iter().map(|f| f.text.clone()).collect(), problems.into_iter().map(|p| p.message).collect())
}

#[test]
fn a_gallery_cover_is_the_runtimes_after_the_view() {
    let (text, problems) = emit(
        "public struct Shell: View {\n  @State var open = false\n  @State var page = 0\n  public var body: some View {\n    VStack { Text(\"a\").onPress { open = true } }\n    .fullScreenCover($open, Gallery([GalleryMedia(uri: \"https://a.test/1.jpg\", alt: \"One\")]).page($page).mediaCorner(.full).pageIndicator(.thumbnails).style(.page))\n  }\n}\n",
    );
    assert!(problems.is_empty(), "{problems:?}");
    assert!(
        text.contains(
            "GalleryCover(open = Binding({ open }, { open = it }), items = { listOf(GalleryMedia(uri = \"https://a.test/1.jpg\", alt = \"One\")) }, page = Binding({ page }, { page = it }), corner = \"full\", thumbnails = true, opaque = true, sources = bloomGallery"
        ),
        "{text}"
    );
    // The pictures are declared before the view, which is drawn in their scope; the viewer is drawn after it, outside it.
    let declared = text.find("val bloomGallery").expect("the view's pictures");
    let scope = text.find("GallerySourceScope(bloomGallery").expect("the view in its pictures' scope");
    let view = text.find("VStack(modifier = modifier)").expect("the view");
    let cover = text.find("GalleryCover(").expect("the viewer");
    assert!(declared < scope && scope < view && view < cover, "{text}");
    let inside = &text[scope..cover];
    assert_eq!(
        inside.matches('{').count(),
        inside.matches('}').count(),
        "the scope closes before the viewer: {text}"
    );
    assert!(!text.contains("fullScreenCover ="), "{text}");
}

#[test]
fn an_adaptive_gallery_keeps_tap_to_hide_controls() {
    let (text, problems) = emit(
        "public struct Photos: View {\n  @State var open = false\n  public var body: some View {\n    VStack { Text(\"Photo\") }\n    .fullScreenCover($open, Gallery([GalleryMedia(uri: \"photo.jpg\")]).style(.adaptive))\n  }\n}\n",
    );
    assert!(problems.is_empty(), "{problems:?}");
    assert!(text.contains("opaque = true, adaptive = true"), "{text}");
}
