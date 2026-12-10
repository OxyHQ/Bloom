//! `.glyphBadge(badge, selected)` on Kotlin: the bottom bar's mark (`Chrome.kt`'s `destinationMark`) on any glyph, as `bloomGlyphBadge`.

#[test]
fn a_glyph_badge_is_the_bars_mark_on_kotlin() {
    let root = std::env::temp_dir().join(format!("bloom-native-glyph-badge-{}", std::process::id()));
    let module = root.join("Sources/Rows");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Rows\",\n  platforms: [.android(26)],\n  targets: [.module(\"Rows\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("Rows.bloom"),
        "public struct Glyph: View {\n  let unread: Int\n  let selected: Bool\n\n  var body: some View {\n    VStack {\n      Icon(.notification3).glyphBadge(unread > 0 ? TabBadge.count(unread) : none, selected)\n      Icon(.home).glyphBadge(TabBadge.dot)\n    }\n  }\n}\n",
    )
    .expect("source");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert!(
        text.contains(".bloomGlyphBadge((if (unread > 0L) TabBadge__count(unread) else null), selected)"),
        "{text}"
    );
    assert!(text.contains(".bloomGlyphBadge(TabBadge__dot)"), "{text}");
}
