//! The window lens draws the page under the glass once a frame per band, and warms the GPU's
//! programs before a fling needs them (Home's scroll jank on the Pixel 8a).
//!
//! Each glass used to draw the page's display list again into its own layer (three times a frame on
//! Home while it scrolls), and the draws a row brings under the glass compiled their GPU programs
//! mid-fling, in hwui's "flush layers". The runtime now samples one band layer per run of surfaces
//! that share rows, draws the page into a layer as it fills (`warmPage`), and draws the feed's
//! draw families under each clip kind into a small layer as the page first shows (`warmOps`).

use std::path::Path;

fn material() -> String {
    std::fs::read_to_string(
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/android/so/oxy/bloom/ui/Material.kt"),
    )
    .unwrap()
}

/// The text of `WindowGlass`, from its class line to the next top-level declaration.
fn window_glass(text: &str) -> &str {
    let start = text.find("private class WindowGlass ").expect("no WindowGlass");
    let rest = &text[start..];
    let end = rest[1..]
        .find("\n@RequiresApi")
        .or_else(|| rest[1..].find("\nprivate "))
        .map_or(rest.len(), |i| i + 1);
    &rest[..end]
}

#[test]
fn every_glass_blurs_its_bands_layer_not_the_page_again() {
    let text = material();
    let glass = window_glass(&text);
    assert!(glass.contains("drawGlass(canvas, sources[band], state, limits)"), "{glass}");
    assert!(!glass.contains("drawGlass(canvas, backdrop"), "a glass draws the page into its own layer again");
    assert!(
        glass.contains("it.node.setUseCompositingLayer(true, null)"),
        "a band's lens is a layer of its own"
    );
}

#[test]
fn the_page_and_the_feeds_draws_are_warmed_before_a_fling() {
    let text = material();
    let glass = window_glass(&text);
    let draw = glass.find("override fun onDraw(canvas: Canvas) {").expect("onDraw");
    let page = glass[draw..].find("warmPage(canvas)").expect("onDraw warms the page");
    let ops = glass[draw..].find("warmOps(canvas)").expect("onDraw warms the feed's draws");
    let bands = glass[draw..].find("joinBands()").expect("onDraw joins the bands");
    assert!(page < bands && ops < bands, "the warm-ups draw before the glass");
    // Both are invisible: near-zero alpha through one clipped pixel.
    assert!(glass.contains("canvas.clipRect(0f, 0f, 1f, 1f)"));
    assert!(text.contains("object OpWarm"), "the draw families' warm-up");
}
