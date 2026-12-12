//! A top toolbar's title block on Kotlin: the visual (an avatar, a cluster of them), its layout (beside the label or
//! stacked above it), the capsule the label sits in and the title's alignment, as the chat headers of the design
//! draw them.

use std::path::Path;

#[test]
fn a_top_toolbar_draws_the_title_visual_stacked_over_a_capsule() {
    let golden = std::fs::read_to_string(
        Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/golden/top_toolbar_identity.kt"),
    )
    .unwrap();
    assert!(golden.contains("titleAlign = TextAlignment.center, titleLayout = TitleLayout.stacked, titleAppearance = TitleAppearance.capsule, titleVisual = {"), "{golden}");
    // `.titleAction("label") { … }` is the title's one button, named by its label.
    assert!(golden.contains("titleLabel = \"Open the group\", onTitle = {"), "{golden}");
    // `.frame(maxWidth:)` on the toolbar is the bar's own width, in the middle of the room it is given (the column's, under it).
    assert!(
        golden.contains(
            "TopToolbar(title = \"Column\", modifier = Modifier.bloomFrame(maxWidth = columnWidth), backLabel = String__common(CommonString.back))"
        ),
        "{golden}"
    );
    // An inline title keeps the layout and appearance it had.
    assert!(golden.contains("TopToolbar(title = \"Pepe\", titleVisual = {"), "{golden}");
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/android/so/oxy/bloom/ui");
    let chrome = std::fs::read_to_string(root.join("Chrome.kt")).unwrap();
    for part in [
        "enum class TitleLayout { inline, stacked }",
        "enum class TitleAppearance { plain, capsule }",
        // The bar's own width is centred in what it is given (nothing changes without one).
        "Modifier.wrapContentWidth(Alignment.CenterHorizontally).then(modifier).fillMaxWidth()",
        // The title as one button: 44 dp at least each way, the toolbar's own press (a small scale, dimmed), a button role.
        "sizeIn(minWidth = 44.dp, minHeight = 44.dp)",
        "if (down) 0.96f else 1f",
        ".pressedLook { pressed }",
        // The capsule rises over the visual's foot by an eighth of the visual's height, 12 dp at most.
        "minOf(12.dp.roundToPx(), ((if (visualHeight.intValue > 0) visualHeight.intValue.toFloat() else m.control.toPx()) / 8f)",
        // A stacked identity hangs from the row's top and is not held to the row's height.
        "wrapContentHeight(Alignment.Top, unbounded = true)",
    ] {
        assert!(chrome.contains(part), "{part} missing in Chrome.kt");
    }
}

#[test]
fn a_top_toolbar_subtitle_is_read_by_its_own_line() {
    let golden = std::fs::read_to_string(
        Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/golden/top_toolbar_subtitle.kt"),
    )
    .unwrap();
    // A text is a lambda the line reads, so a status that changes recomposes the line and not the bar.
    assert!(golden.contains("subtitle = { status }"), "{golden}");
    assert!(golden.contains("subtitle = { \"@pepe\" }"), "{golden}");
    assert!(golden.contains("subtitleView = {"), "{golden}");
    // The screen's own `.subtitle` goes to its default top toolbar as `.title` does.
    assert!(golden.contains("TopToolbar(title = \"Pepe\", subtitle = { \"@pepe\" })"), "{golden}");
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/android/so/oxy/bloom/ui");
    let chrome = std::fs::read_to_string(root.join("Chrome.kt")).unwrap();
    for part in [
        // Its own scope reads the text; it opens and closes in height with a fade and is a polite live region.
        "private fun TitleSubtitle(",
        "val value = text?.invoke()",
        "expandVertically(tween(160))",
        "liveRegion = LiveRegionMode.Polite",
        // A centred title is the middle of three slots that weigh the same: the sides weigh 1 and the title keeps its own size.
        "Box(Modifier.weight(1f).padding(start = m.topToolbarStart)",
        "hanging.keepingSides(m.topToolbarSide)",
    ] {
        assert!(chrome.contains(part), "{part} missing in Chrome.kt");
    }
    // Nothing is measured and handed back: the row has no `Layout` that places the title from the sides' widths.
    assert!(
        !chrome.contains("val room = (constraints.maxWidth - leadEnd"),
        "the title's room is measured again"
    );
}
