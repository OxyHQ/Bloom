//! BloomUI's `CoverHeader` on the Kotlin backend, from its one source: the band and the content column are two layers of one
//! `ZStack` from its top. The inset follows half the avatar diameter when a cutout is declared. An explicit overlap takes
//! precedence and headers without a cutout retain the original 45. The avatar gap is cut out of the band (`bloomCutout`).

#[test]
fn the_cover_header_emits_for_android() {
    let source = include_str!("../../../../ui/Sources/CoverHeader/CoverHeader.bloom");
    let root = std::env::temp_dir().join(format!("bloom-native-cover-header-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/CoverHeader");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Cover\",\n  platforms: [.android(26)],\n  targets: [.module(\"CoverHeader\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("CoverHeader.bloom"), source).expect("source");
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.as_str()).collect();
    assert!(text.contains("val COVER_HEADER_HEIGHT: Double = 170.0"), "{text}");
    assert!(text.contains("val COVER_HEADER_OVERLAP: Double = 45.0"), "{text}");
    assert!(text.contains("return height - minOf(maxOf(overlap, 0.0), height)"), "{text}");
    assert!(text.contains("ZStack(alignment = Align.topLeading"), "{text}");
    assert!(text.contains("return cutout.diameter / 2.0"), "{text}");
    assert!(text.contains("return COVER_HEADER_OVERLAP"), "{text}");
    assert!(
        text.contains("val inset = coverHeaderInset(height, coverHeaderOverlap(overlap, cutout))"),
        "{text}"
    );
    assert!(text.contains(".bloomPadding(Edge.top, inset)"), "{text}");
    // The avatar's gap is cut out of the band, never painted: `bloomCutout` round the band, at the declared place.
    assert!(text.contains(".bloomCutout(diameter = "), "{text}");
    assert!(text.contains("dy = "), "{text}");
    assert!(text.contains("ZStack(alignment = Align.bottomTrailing"), "{text}");
    assert!(text.contains("Image(image, contentFit = ContentFit.cover"), "{text}");
    assert!(text.contains(".bloomBackground(Colors.popover)"), "{text}");
}
