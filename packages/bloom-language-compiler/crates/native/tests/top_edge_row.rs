//! The top toolbar's edge effect (the blur of `.scrollEdge(.auto)`, the scrim of `.always`) lives inside the
//! toolbar's box: from the window's top, over the status bar and the cutout, to the foot of the row, with no tail
//! past it. Its ramp is a smoothstep and its length `min(48dp, the band)`. The bottom edge keeps its own ramp.
//! These read the runtime's Kotlin: nothing here draws it (no device was connected).

use std::path::Path;

fn runtime(name: &str) -> String {
    std::fs::read_to_string(
        Path::new(env!("CARGO_MANIFEST_DIR")).join("runtime/android/so/oxy/bloom/ui").join(name),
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
        "the blur's band is the box"
    );
    // The scrim: solid to where the ramp starts, the ramp `min(48, box)` ending on the row's foot.
    assert!(band.contains("val ramp = minOf(ProgressiveEdgeRamp.lengthDp.dp, edgeBox)"), "{band}");
    assert!(band.contains("height(edgeBox - ramp).background(fill)"), "{band}");
    assert!(band.contains("EdgeScrim(color = fill, modifier = Modifier.height(ramp))"), "{band}");
}

#[test]
fn the_blur_strip_is_min_of_the_ramp_and_the_band_and_the_bottom_edge_is_untouched() {
    let edge = runtime("ProgressiveTopToolbar.kt");
    assert!(edge.contains(".fillMaxWidth().heightIn(max = ProgressiveEdgeRamp.lengthDp.dp).fillMaxHeight()"));
    assert!(edge.contains("val ramp = minOf(length, bounds.height())"));
    assert!(
        edge.contains("readingEdges.set(owner, lower, bounds, ramp, opacity)\n"),
        "the bottom band: no profile"
    );
    assert!(edge.contains("ProgressiveEdgeRamp.topStops, ProgressiveEdgeRamp.topCovered"));
    assert!(edge.contains("if (fromBottom) ProgressiveEdgeRamp.stops else ProgressiveEdgeRamp.topStops"));
    // The bottom toolbar's band is still its room plus the ramp, read at layout (the keyboard moves it every frame).
    let chrome = runtime("Chrome.kt");
    assert!(chrome.contains(
        "(bottomToolbarRoom.intValue - keyboard).coerceAtLeast(0) + ProgressiveEdgeRamp.lengthDp.dp.roundToPx()"
    ));
}

#[test]
fn the_tokens_are_a_smoothstep_for_the_top_and_the_old_ramp_for_the_bottom() {
    let ramp = runtime("ProgressiveEdgeRamp.kt");
    assert!(ramp.contains("const val lengthDp = 48f"));
    assert_eq!(floats(&ramp, "stops"), vec![0.0, 0.2, 0.5, 0.8, 1.0]);
    let at = floats(&ramp, "topStops");
    let covered = floats(&ramp, "topCovered");
    assert_eq!(at.len(), 17);
    assert_eq!(covered.len(), 17);
    assert_eq!(
        (covered[0], covered[16]),
        (1.0, 0.0),
        "covered at the window's top, nothing at the row's foot"
    );
    for (i, (t, c)) in at.iter().zip(&covered).enumerate() {
        assert!((t - i as f32 / 16.0).abs() < 1e-6);
        let smooth = 1.0 - t * t * (3.0 - 2.0 * t);
        assert!((c - smooth).abs() < 1e-4, "stop {i}: {c} vs {smooth}");
    }
    // Flat where it starts and where it ends.
    assert!(covered[0] - covered[1] < 0.02 && covered[15] - covered[16] < 0.02);
}

#[test]
fn the_reading_edges_take_the_profile_for_the_top_band_only() {
    let text = std::fs::read_to_string(
        Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../../../android/screen-backdrop/so/oxy/bloom/glassmenu/backdrop/ReadingEdges.kt"),
    )
    .unwrap();
    assert!(text.contains("positions: FloatArray? = null, covered: FloatArray? = null"));
    assert!(text.contains("if (!lower && positions != null && covered != null"));
    assert!(text.contains("(255f * (1f - opacity * covered[i])).toInt()"));
}
