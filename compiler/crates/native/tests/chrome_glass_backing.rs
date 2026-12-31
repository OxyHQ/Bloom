//! On Android, a glass of the screen's chrome composites over whatever is directly under it on screen, its toolbar's fill included, and the
//! stuck chrome is over everything the content draws (the owner's reports of 2026-12-14: Mention's toolbar buttons were holes through the
//! docked fill to the feed; posts showed over the stuck tabs). These read the runtime's Kotlin; `ChromeGlassLayeringTest` (Robolectric,
//! `native_robolectric.rs`) draws it and reads the pixels.

fn ui(file: &str) -> String {
    let at = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../../../runtime/android/so/oxy/bloom/ui")
        .join(file);
    std::fs::read_to_string(&at).unwrap_or_else(|e| panic!("{}: {e}", at.display()))
}

/// The text of `source` from `start` to the first `end` after it.
fn between<'a>(source: &'a str, start: &str, end: &str) -> &'a str {
    let from = source.find(start).unwrap_or_else(|| panic!("no `{start}`"));
    let rest = &source[from..];
    &rest[..rest.find(end).unwrap_or_else(|| panic!("no `{end}` after `{start}`"))]
}

#[test]
fn the_chromes_glass_samples_the_content_and_then_the_chromes_fills() {
    let material = ui("Material.kt");
    let sample =
        between(&material, "  fun sample(draw: DrawScope, bounds: Rect): RenderNode? {", "  fun release()");
    let content = sample.find("drawLayer(source.layer)").expect("the content first");
    let fills =
        sample.find("drawLayer(slot.backing.layer)").expect("then what the chrome paints under its glass");
    assert!(content < fills, "{sample}");
    assert!(sample.contains("slot.backing !== backing"));
    assert!(sample.contains("slots.removeAt(slots.lastIndex)"));
    assert!(sample.contains("source.position.read()") && sample.contains("backing.position.read()"));
    assert!(sample.contains("scratch.values.contentEquals(into.values)"));
    assert!(!sample.contains(".values.toList()") && !sample.contains("mapNotNull"));
    assert!(sample.contains("source.backings"), "read in the glass's draw: {sample}");
    // The content's own glass is under the chrome: it never samples the toolbars' fills.
    assert!(sample.contains("if (!chrome) emptyList()"), "{sample}");
    assert!(material.contains("ScreenLensPlacement(source, chrome = true, overlay = overlay)"));
    assert!(material.contains("ScreenLensPlacement(source, chrome = false)"));
}

#[test]
fn only_the_overlay_can_sample_its_scroller_and_the_viewport_cannot_sample_itself() {
    let views = ui("Views.kt");
    let overlay = between(&views, "fun BloomOverlay(", "val placed =");
    assert!(overlay.contains("val outer = LocalOverlayContent.current"));
    assert!(overlay.contains("remember(screen, outer) { ChromeLayers(outer) }"));
    assert!(overlay.contains("Modifier.chromeBacking(outer)"));
    assert!(overlay.contains("LocalOverlayContent provides scope"));
    assert!(overlay.contains("LocalOverlayLens provides scope, LocalOverlayContent provides null"));
    let material = ui("Material.kt");
    let viewport =
        between(&material, "internal fun ScrollGlassViewport(", "val source = LocalContentBackdrop");
    assert!(viewport.contains("LocalOverlayContent provides null, LocalOverlayLens provides null"));
    assert!(viewport.contains("Modifier.chromeBacking(destination).then(modifier)"));
    assert!(material.contains("val local = overlay?.backings"));
    assert!(material.contains("if (i < screenCount) backings[i] else local"));
}

#[test]
fn toolbar_glass_sees_the_top_fill_and_the_single_bottom_fade() {
    let chrome = ui("Chrome.kt");
    // The top toolbar's edge, a bar's fill and the stack's fill: one recording, its band grown by a pull's stretch, before its look over media.
    let top = between(&chrome, "val edgeBox = status", "FloatingRegion {");
    let backing = top
        .find(".chromeBacking(LocalScreenBackdrop.current)")
        .expect("the top toolbar's fill is its glass's backing");
    let look = top.find(".graphicsLayer { alpha = ownLook.value }").expect("its look over media");
    assert!(backing < look, "the look is a layer inside the recording: {top}");
    // Record the masked content once. A second backing behind the bottom controls would darken the fade.
    let screen = between(&chrome, "private fun ScreenChromeLayers(", "private object BottomToolbarSlot");
    let mask =
        screen.find(".recordScreenBackdrop(backdrop).then(edgeMask)").expect("record the faded viewport");
    let host = screen.find("ContentGlassHost(backdrop,").expect("draw the content glass over it");
    let footer = screen.find("Modifier.layoutId(BottomToolbarSlot)").expect("the bottom controls");
    assert!(mask < host && host < footer);
    assert!(screen[footer..].contains("LocalScreenBackdrop provides backdrop"));
    assert!(!screen.contains(".chromeBacking(backdrop)"), "no extra fill over the masked content");
    let screen = ui("ProgressiveTopToolbar.kt");
    let modifier = between(&screen, "internal fun Modifier.chromeBacking(", "\n}\n");
    assert!(
        modifier.contains("source.register(backing)") && modifier.contains("source.unregister(backing)"),
        "{modifier}"
    );
    assert!(modifier.contains("layer.record { this@drawWithContent.drawContent() }"), "{modifier}");
    assert!(screen.contains("val backings = androidx.compose.runtime.mutableStateListOf<ChromeBacking>()"));
    assert!(screen.contains("outer?.register(backing)") && screen.contains("outer?.unregister(backing)"));
    assert!(screen.contains("backings.indexOfFirst { it.depth < backing.depth }"));
}

#[test]
fn a_pinned_row_is_over_every_row_and_the_contents_glass() {
    let views = ui("Views.kt");
    let sticky = between(&views, "stickyHeader(key = key, contentType = LIST_STICKY) {", "from = at + 1");
    assert!(sticky.contains("Modifier.zIndex(PINNED_ROW_LAYER)"), "{sticky}");
    assert!(views.contains("private const val PINNED_ROW_LAYER = Float.MAX_VALUE"));
    // Registered where it is drawn (after the offset that pins it), its own glass drawn over it.
    let moved = sticky.find("translationY = ").unwrap();
    let pinned = sticky
        .find(".pinnedOverContent(LocalContentBackdrop.current, pin)")
        .expect("the pinned row tells the screen");
    assert!(moved < pinned, "{sticky}");
    assert!(sticky.contains("LocalPinnedRow provides pin"), "{sticky}");
    // The host cuts a glass where a pinned row covers it, unless the glass is that row's.
    let material = ui("Material.kt");
    let draw = between(
        &material,
        "  override fun draw(scope: DrawScope, host: LayoutCoordinates) {",
        "  fun release()",
    );
    assert!(draw.contains("for (row in source.pinned)"), "{draw}");
    assert!(draw.contains("if (row === pinnedIn) continue"), "{draw}");
    assert!(draw.contains("canvas.clipOutRect("), "{draw}");
    let cut = draw.find("canvas.clipOutRect(").unwrap();
    let drawn = draw.find("lens.draw(").unwrap();
    assert!(cut < drawn, "cut before the glass is drawn: {draw}");
}
