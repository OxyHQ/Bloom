//! `.frame(maxWidth: "4/5")` on Kotlin: a fraction (or a percentage) of the parent as a bound: the runtime hugs the content up to it.

use std::path::Path;

#[test]
fn a_fractional_bound_is_a_length_fraction_the_runtime_bounds_by() {
    let golden =
        std::fs::read_to_string(Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/golden/frame_fraction.kt"))
            .unwrap();
    assert!(golden.contains("maxWidth = LengthFraction(4f / 5f)"), "{golden}");
    assert!(golden.contains("maxWidth = LengthFraction(0.8f)"), "{golden}");
    assert!(
        golden.contains("minWidth = LengthFraction(1f / 2f), maxWidth = LengthFraction(4f / 5f)"),
        "{golden}"
    );
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/android/so/oxy/bloom/ui");
    let modifiers = std::fs::read_to_string(root.join("Modifiers.kt")).unwrap();
    assert!(
        modifiers.contains("(maxWidth as? LengthFraction)?.fraction"),
        "bloomFrame reads a fractional bound"
    );
    let grid = std::fs::read_to_string(root.join("Grid.kt")).unwrap();
    // The share of what the parent offers, and none of an unbounded room.
    assert!(grid.contains("offered * fraction"), "{grid}");
    assert!(grid.contains("offered == Constraints.Infinity"), "{grid}");
}
