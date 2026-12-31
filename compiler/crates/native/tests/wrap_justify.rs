//! `.wrap().justify(…)` on Kotlin: a wrapping HStack (Compose's FlowRow) placed its lines at the
//! start whatever its `justify`, so Mention's profile controls (`.wrap().justify(.end)` across the
//! width) drew the "…" at x 300 on the Pixel 8a against React Native's 944
//! (native-screens-profile-13). Each line now takes the row's `justify` beside the gap, as Yoga
//! places a `flexWrap` row's lines with `justifyContent`; the row is Bloom's `FlexWrapRow` since it reads its children's weights.

use std::path::Path;

fn views() -> String {
    std::fs::read_to_string(
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/android/so/oxy/bloom/ui/Views.kt"),
    )
    .unwrap()
}

/// The text of `<signature>` up to the next top-level `}`.
fn block<'a>(text: &'a str, signature: &str) -> &'a str {
    let start = text.find(signature).unwrap_or_else(|| panic!("no `{signature}`"));
    let rest = &text[start..];
    &rest[..rest.find("\n}\n").map_or(rest.len(), |i| i + 2)]
}

#[test]
fn a_wrapping_row_reads_its_justify() {
    let views = views();
    let hstack = block(&views, "fun HStack(");
    // Bloom's own wrapping row (it reads the children's FlexItem, a weight written outside the row's scope included), handed the
    // row's `justify`.
    assert!(
        hstack.contains("FlexWrapRow(gap, lines, across, modifier, justify = justify) { with(FlexRowScope) { content() } }"),
        "a wrapping HStack is FlexWrapRow, with its justify"
    );
    let row = std::fs::read_to_string(
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/android/so/oxy/bloom/ui/FlexRow.kt"),
    )
    .unwrap();
    let policy = block(&row, "private class FlexWrapRowPolicy(");
    // Each line spreads the room its children and gaps leave by FlexRow's own rule, so `end` puts a line against the trailing edge.
    assert!(policy.contains("justifySpread(justify, (width - lineWidths[l]).toFloat(), line.count())"));
    assert!(policy.contains("x += p.width + gap + extra"));
    // A spreading row takes the room it has, as FlexRow does.
    assert!(policy.contains("val fills = bounded && (justify != Justify.start || weight.any { it > 0f })"));
}

#[test]
fn each_line_spreads_its_free_room_as_a_flex_row_does() {
    let views = views();
    let wrap = block(&views, "internal class WrapJustify(");
    // The gap is the arrangement's spacing, which FlowRow breaks lines by.
    assert!(wrap.contains("override val spacing: Dp"));
    // The room left on the line after its children and gaps, spread by the row's own rule
    // (`justifySpread`, FlexRow's), so `end` puts a line against the trailing edge.
    assert!(wrap.contains("val used = sizes.sum() + gap * (sizes.size - 1).coerceAtLeast(0)"));
    assert!(wrap.contains("justifySpread(justify, (totalSize - used).toFloat(), sizes.size)"));
    assert!(wrap.contains("x += size + gap + extra"));
    // Right to left, the line runs from the right.
    assert!(wrap.contains("outPositions[index] = if (rtl) totalSize - start - size else start"));
}

#[test]
fn the_emitter_hands_a_wrapping_row_its_justify() {
    let golden = std::fs::read_to_string(
        Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/golden/hstack_wrap_justify.kt"),
    )
    .unwrap();
    assert!(golden.contains("HStack(spacing = Space.sm, wrap = true, justify = Justify.end,"));
}
