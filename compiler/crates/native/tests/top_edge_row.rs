//! The toolbars' edges are plain gradients of the surface they sit on (ADR 0015: no blur). The top toolbar's (`.scrollEdge(.auto)`,
//! arriving with the scroll, and `.always`) lives inside the toolbar's box: from the window's top, over the status bar and the cutout,
//! to the toolbar's foot (its band under the controls, and its accessory's when it has one), where the content starts, with no tail
//! past it, as the web's spans its row. Its 48dp ramp stays fixed as the opacity grows. A shared, inset-aware ramp
//! covers the lower edge for panel and standalone bottom toolbars.
//! These read the runtime's Kotlin: nothing here draws it (no device was connected).

use std::path::Path;

fn runtime(name: &str) -> String {
    std::fs::read_to_string(
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/android/so/oxy/bloom/ui").join(name),
    )
    .unwrap_or_else(|e| panic!("{name}: {e}"))
}

#[test]
fn the_top_edge_has_no_tail_past_the_row() {
    let chrome = runtime("Chrome.kt");
    assert!(!chrome.contains("SCRIM_TAIL"), "the 12dp tail is gone");
    // The bar's foot is its band's (the room under its controls, a pushed screen's foot), or its accessory's under it (`.accessory { … }`:
    // the accessory's measured room). It was the controls' foot, and the ramp ran through the title row: a title over a scrolled page was
    // half veiled.
    assert!(
        chrome.contains("val edgeBox = status + grabberRoom + m.topToolbarBand + extra\n"),
        "the band includes the status inset, sheet grabber, stacked title and accessory once"
    );
    let reserve =
        chrome.split("val extra = with(density) {").nth(1).unwrap().split(").toDp()").next().unwrap();
    assert!(reserve.contains("topToolbarReserve("));
    assert!(reserve.contains("if (stackedVisual) titleRoom?.intValue ?: 0 else 0"));
    assert!(reserve.contains("if (accessory != null) accessoryRoom?.intValue ?: 0 else 0"));
    assert!(chrome.contains("topToolbarTop + control + topToolbarGap + if (classicDetail) 4.dp else 0.dp"));
    // The container never takes the ramp's length as a tail again.
    let band = &chrome[chrome.find("val edgeBox").unwrap()..];
    let band = &band[..band.find("if (docking && edge != ScrollEdge.none) {").unwrap()];
    assert!(!band.contains("lengthDp.dp)\n      },"), "{band}");
    // The box is the band to the toolbar's foot, and a pull's stretch grows it (the stack's foot), read as it is laid out.
    assert!(band.contains("val tall = edgeBox.roundToPx() + scroll.stretchPx()"), "{band}");
    assert!(band.contains("Modifier.fillMaxSize().graphicsLayer"), "the edge's band is the box");
    // `auto` and `always` use the same gradient. The title reveal is independent of the longer scroll distance for the edge.
    assert!(band.contains("if (progressive || edge == ScrollEdge.always) {"), "{band}");
    assert!(band.contains(".graphicsLayer { alpha = scroll.state(this).edge }"), "{band}");
    assert!(runtime("ChromeStack.kt").contains("const val STACK_EDGE_SCROLL = 72f"));
    assert!(chrome.contains("scroll.offsetPx() / 20.dp.toPx()"));
    // The ramp holds under the title and eases out to the row's foot, even after a long scroll.
    assert!(band.contains("val ramp = minOf(ProgressiveEdgeRamp.lengthDp.dp, edgeBox)"), "{band}");
    assert!(band.contains("Box(Modifier.fillMaxWidth().weight(1f).background(fill))"), "{band}");
    assert!(band.contains("ToolbarEdgeScrim(color = fill, modifier = Modifier.height(ramp))"), "{band}");
    assert!(!band.contains("clearFoot"), "{band}");
    let views = runtime("Views.kt");
    assert!(views.contains("val u = if (toolbar) t * t * t else t"));
    assert!(views.contains("1f - u * u * (3f - 2f * u)"));
}

#[test]
fn the_edges_are_gradients_of_the_surface_and_nothing_blurs_them() {
    let edge = runtime("ProgressiveTopToolbar.kt");
    for blur in ["BlurEffect", "renderEffect", "ProgressiveScreenEdge", "readingEdges"] {
        assert!(!edge.contains(blur), "the screen's backdrop draws no edge of its own: {blur}");
    }
    // A standalone toolbar paints the inverse of the content mask used by panels.
    // Embedded controls must never contribute a second layer over that mask.
    let chrome = runtime("Chrome.kt");
    assert!(!chrome.contains("ProgressiveScreenEdge"));
    assert!(chrome.contains("val fade = !embedded"));
    assert!(chrome.contains("Modifier.readingFoot(backing"));
    assert!(chrome.contains("bottomSoft && reachesFoot -> readingFoot(insetBottom)"));
    assert!(chrome.contains("overlaysBottomToolbar -> ScrollEdge.soft"));
    assert!(!chrome.contains("opticalBottomToolbar"));
    assert!(!chrome.contains("background(edgeFill)"));
}

#[test]
fn the_ramps_are_the_webs() {
    let ramp = runtime("ProgressiveEdgeRamp.kt");
    assert!(ramp.contains("const val lengthDp = 48f"));
    assert!(ramp.contains("const val bottomLengthDp = 72f"));
}

#[test]
fn the_reading_edges_take_the_profile_for_the_top_band_only() {
    let text = std::fs::read_to_string(
        Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../../runtime/android/so/oxy/bloom/glassmenu/backdrop/ReadingEdges.kt"),
    )
    .unwrap();
    assert!(text.contains("positions: FloatArray? = null, covered: FloatArray? = null"));
    assert!(text.contains("if (!lower && positions != null && covered != null"));
    assert!(text.contains("(255f * (1f - opacity * covered[i])).toInt()"));
}

/// Every scroll that can be a screen's page joins the screen's top chrome stack: a `ScrollArea` (a post's page, Explore, Settings) as a
/// `ScrollView` and a list do, so the top toolbar's edge arrives with its scroll. It never claimed the screen, and those screens had no edge under their title.
#[test]
fn a_scroll_area_speaks_for_its_screen() {
    let views = runtime("Views.kt");
    let area = views.split("\nfun ScrollArea(").nth(1).expect("ScrollArea");
    let area = area.split("\n}\n").next().unwrap();
    let vertical = area.split("} else {").last().unwrap();
    assert!(vertical.contains("rememberStackSource(offset)"), "{vertical}");
    assert!(
        vertical.contains("LocalScrollOffset provides offset"),
        "what it holds reads its scroll: {vertical}"
    );
}
