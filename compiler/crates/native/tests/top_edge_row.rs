//! The toolbars' edges are plain gradients of the surface they sit on (ADR 0015: no blur). The top toolbar's (`.scrollEdge(.auto)`,
//! arriving with the scroll, and `.always`) lives inside the toolbar's box: from the window's top, over the status bar and the cutout,
//! to the foot of the row, with no tail past it. Its ramp is a smoothstep and its length `min(48dp, the band)`. The bottom edge's is 72dp
//! above the bottom toolbar, as on the web.
//! These read the runtime's Kotlin: nothing here draws it (no device was connected).

use std::path::Path;

fn runtime(name: &str) -> String {
    std::fs::read_to_string(
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/android/so/oxy/bloom/ui").join(name),
    )
    .unwrap_or_else(|e| panic!("{name}: {e}"))
}

fn floats(text: &str, name: &str) -> Vec<f32> {
    let line = text
        .lines()
        .find(|l| l.contains(&format!("val {name} = floatArrayOf(")))
        .unwrap_or_else(|| panic!("no {name}"));
    let inner = &line[line.find('(').unwrap() + 1..line.rfind(')').unwrap()];
    inner.split(',').map(|v| v.trim().trim_end_matches('f').parse().unwrap()).collect()
}

#[test]
fn the_top_edge_has_no_tail_past_the_row() {
    let chrome = runtime("Chrome.kt");
    assert!(!chrome.contains("SCRIM_TAIL"), "the 12dp tail is gone");
    assert!(
        chrome.contains("val edgeBox = status + lift + m.topToolbarTop + m.control\n"),
        "the band is the status inset plus the row, and nothing more"
    );
    // The container never takes the ramp's length as a tail again.
    let band = &chrome[chrome.find("val edgeBox").unwrap()..];
    let band = &band[..band.find("if (docking) {").unwrap()];
    assert!(!band.contains("lengthDp.dp)\n      },"), "{band}");
    assert!(band.contains("val tall = maxOf(edgeBox.roundToPx(), fillBox.roundToPx())"), "{band}");
    assert!(
        band.contains("Modifier.fillMaxWidth().height(edgeBox).graphicsLayer"),
        "the edge's band is the box"
    );
    // `auto` and `always` are the same gradient; `auto` arrives with the first 20 of the scroll.
    assert!(band.contains("} else if (progressive || edge == ScrollEdge.always) {"), "{band}");
    assert!(band.contains("(scroll.offsetPx() / SCRIM_THRESHOLD).coerceIn(0f, 1f)"), "{band}");
    // The scrim: solid to where the ramp starts, the ramp `min(48, box)` ending on the row's foot.
    assert!(band.contains("val ramp = minOf(ProgressiveEdgeRamp.lengthDp.dp, edgeBox)"), "{band}");
    assert!(band.contains("height(edgeBox - ramp).background(fill)"), "{band}");
    assert!(band.contains("EdgeScrim(color = fill, modifier = Modifier.height(ramp))"), "{band}");
}

#[test]
fn the_edges_are_gradients_of_the_surface_and_nothing_blurs_them() {
    let edge = runtime("ProgressiveTopToolbar.kt");
    for blur in ["BlurEffect", "renderEffect", "ProgressiveScreenEdge", "readingEdges"] {
        assert!(!edge.contains(blur), "the screen's backdrop draws no edge of its own: {blur}");
    }
    // The bottom toolbar's band is its room plus the ramp, read at layout (the keyboard moves it every frame): the surface's gradient over the ramp,
    // solid under the toolbar.
    let chrome = runtime("Chrome.kt");
    assert!(!chrome.contains("ProgressiveScreenEdge"));
    assert!(chrome.contains(
        "(bottomToolbarRoom.intValue - keyboard).coerceAtLeast(0) + ProgressiveEdgeRamp.bottomLengthDp.dp.roundToPx()"
    ));
    assert!(chrome.contains(
        "EdgeScrim(edge = Edge.bottom, color = edgeFill, modifier = Modifier.height(ProgressiveEdgeRamp.bottomLengthDp.dp))"
    ));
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
