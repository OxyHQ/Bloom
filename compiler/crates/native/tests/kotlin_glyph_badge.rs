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

/// A tab's badge was cut off on Android (Mention's Activity count): the Button clipped its label's box to its outline, a pill as high as the
/// glyph and its label, and the badge hangs past the glyph's corner. Nothing between the glyph and the tab clips now, and the mark's box is
/// `badgeFrame`'s (`BadgePlacement.kt`, held to the DOM's and SwiftUI's numbers by `scripts/badge-placement-conformance.sh`), as wide as its
/// digits measure: a dot, 1, 2 and 3+ characters.
#[test]
fn a_tab_badge_is_never_clipped_on_kotlin() {
    let ui =
        std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/android/so/oxy/bloom/ui");
    let views = std::fs::read_to_string(ui.join("Views.kt")).unwrap();
    let chrome = std::fs::read_to_string(ui.join("Chrome.kt")).unwrap();
    let placement = std::fs::read_to_string(ui.join("BadgePlacement.kt")).unwrap();
    assert!(!views.contains("Box(Modifier.clip(outline).padding("), "the Button clips its label's box again");
    assert!(
        views.contains("    Box(Modifier.padding(horizontal = if (square) 0.dp else padX), contentAlignment = Alignment.Center) {"),
        "the Button's label box changed: keep it unclipped"
    );
    assert!(
        chrome.contains("val frame = badgeFrame(size.value, badgeTextWidth(badge))"),
        "the tab's cut is not the mark's frame"
    );
    assert!(
        chrome.contains("val frame = badgeFrame(size.width / density, textWidth)"),
        "the mark is not drawn where badgeFrame puts it"
    );
    assert!(!chrome.contains("badgeBox("), "an estimated badge width is back: measure the digits");
    assert!(placement.contains("maxOf(BADGE_PILL, textWidth + 2 * BADGE_PAD)"));
    assert!(
        placement
            .contains("return BadgeFrame(glyph - inset - height / 2, inset - height / 2, width, height)")
    );
    // SwiftUI's tab: the badge on its glyph, where `GlyphBadgePlacement` puts it, and a cell that clips nothing (it clipped to its label's width).
    let ios = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../../../runtime/ios/Sources/BloomUI/Material");
    let bar = std::fs::read_to_string(ios.join("TabBar.swift")).unwrap();
    assert!(bar.contains(".bloomBadgeMark(item.badge, glyph: M.iconSize)"), "SwiftUI's tab draws no badge");
    assert!(!bar.contains(".clipped()"), "SwiftUI's tab cell clips again");
    let swift = std::fs::read_to_string(ios.join("GlyphBadge.swift")).unwrap();
    assert!(swift.contains(
        "return CGRect(x: glyph - inset - height / 2, y: inset - height / 2, width: width, height: height)"
    ));
}
