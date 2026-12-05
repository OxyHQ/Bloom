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
    // An inline title keeps the layout and appearance it had.
    assert!(golden.contains("TopToolbar(title = \"Pepe\", titleVisual = {"), "{golden}");
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("runtime/android/so/oxy/bloom/ui");
    let chrome = std::fs::read_to_string(root.join("Chrome.kt")).unwrap();
    for part in [
        "enum class TitleLayout { inline, stacked }",
        "enum class TitleAppearance { plain, capsule }",
        // The capsule rises over the visual's foot by an eighth of the visual's height, 12 dp at most.
        "minOf(12.dp,",
        // A stacked identity hangs from the row's top and is not held to the row's height.
        "mid.place(x, if (stackedVisual) 0 else (h - mid.height) / 2)",
    ] {
        assert!(chrome.contains(part), "{part} missing in Chrome.kt");
    }
}
