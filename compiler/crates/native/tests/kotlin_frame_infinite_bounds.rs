//! A frame's bound of `Length.full` (`.frame(minHeight: .full)`, an infinite length) inside a parent that gives an unbounded side (a
//! scroll's content) must never become a least size of `Int.MAX_VALUE`: Compose throws `Can't represent a width of … and height of
//! 2147483647 in Constraints` at the first frame, which closed Mention's Android app as it opened (BloomUI's Sidebar in the drawer,
//! its list's `.frame(width: .full, minHeight: .full)` inside its ScrollView). Compose is not run here (no device): the frame's measure
//! is held to the rule, and the generated project compiles with Gradle.

fn grid() -> String {
    let path = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../../../runtime/android/so/oxy/bloom/ui/Grid.kt");
    std::fs::read_to_string(&path).unwrap_or_else(|e| panic!("{}: {e}", path.display()))
}

#[test]
fn an_infinite_frame_bound_is_the_parents_room_never_int_max() {
    let text = grid();
    let measure = text
        .split("override fun MeasureScope.measure(measurable: Measurable, constraints: Constraints): MeasureResult {")
        .find(|part| part.contains("val minH = "))
        .expect("GridFrameNode's measure");
    // Each bound goes through `bound`, which reads an infinite length as the parent's room (none when that is unbounded).
    for side in ["minW", "maxW", "minH", "maxH"] {
        assert!(
            measure.contains(&format!("val {side} = bound(")),
            "{side} is not read through bound():\n{measure}"
        );
    }
    assert!(
        measure.contains("it.isInfinite() -> room(1f, offered)"),
        "an infinite bound is not the parent's room:\n{measure}"
    );
    assert!(
        measure.contains("if (fraction.isNaN() || offered == Constraints.Infinity) Float.NaN"),
        "an unbounded room must give no bound:\n{measure}"
    );
    // A fixed side of an infinite length is left to the fill beside the node.
    assert!(
        measure.contains("val fh = px(height).let { if (it.isInfinite()) Float.NaN else it }"),
        "{measure}"
    );
    assert!(
        measure.contains("val fw = px(width).let { if (it.isInfinite()) Float.NaN else it }"),
        "{measure}"
    );
}
