//! The pull-to-refresh disc comes out of the top toolbar's foot on Android (Mention's feed and profile on the Pixel: it came down
//! from the list's own top, under the status bar and the floating toolbar, and was hidden). It is placed from the screen's top room
//! as the list keeps it (`ChromeInsets.top`), never from a hard-coded value, and what of it is above that line is clipped, so it is
//! never drawn under the toolbar's glass (its numbers: `tests/jvm/RefreshPlacementConformance.kt`, run by
//! `scripts/refresh-placement-conformance.sh`).

fn read(path: &str) -> String {
    let at = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join(path);
    std::fs::read_to_string(&at).unwrap_or_else(|e| panic!("{}: {e}", at.display()))
}

#[test]
fn the_refresh_disc_rests_below_the_top_toolbar() {
    let refresh = read("../../../runtime/android/so/oxy/bloom/ui/Refresh.kt");
    assert!(
        refresh.contains("inset: Dp = LocalChromeInsets.current.top,"),
        "the disc's line is the screen's top room, the one the list keeps its first row clear of"
    );
    assert!(refresh.contains("refreshDiscTop(insetPx, shown, discPx)"), "the disc comes down from that line");
    assert!(
        refresh.contains("clipRect(top = hidden)")
            && refresh.contains("refreshDiscHidden(insetPx, y, discPx)"),
        "what of the disc is above the line is clipped, not drawn under the toolbar's glass"
    );
    // Every refreshable scroll takes the default line: none passes its own.
    let views = read("../../../runtime/android/so/oxy/bloom/ui/Views.kt");
    assert!(
        !views.contains("PullToRefresh(refreshing, onRefresh, modifier, "),
        "no scroll passes a line of its own"
    );
    let placement = read("../../../runtime/android/so/oxy/bloom/ui/RefreshPlacement.kt");
    assert!(placement.contains("(inset + pull - disc).roundToInt()"));
    assert!(placement.contains("(inset - top).coerceIn(0f, disc)"));
}
