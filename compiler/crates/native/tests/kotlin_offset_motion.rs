//! `.offset(x:y:)` under an `.animation(timing, value)` on Kotlin: the offset is the view's motion (`bloomMotion`'s `offset`), drawn
//! shifted as `.offset` is and moved to its new place on the timing when the value changes, as the DOM transitions its `translate`.

use std::path::Path;

#[test]
fn an_offset_under_a_timing_moves_to_its_new_place_on_it() {
    let golden =
        std::fs::read_to_string(Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/golden/offset_motion.kt"))
            .unwrap();
    assert!(
        golden.contains("animation = Motion.restack, key = front, offset = MotionOffset(x = "),
        "the offset is the motion's: {golden}"
    );
    assert!(!golden.contains("bloomOffset("), "and not drawn a second time: {golden}");
    let runtime = std::fs::read_to_string(
        Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../../runtime/android/so/oxy/bloom/std/AnimationModifiers.kt"),
    )
    .unwrap();
    assert!(runtime.contains("class MotionOffset(val x: Any? = null, val y: Any? = null)"), "{runtime}");
    // Transitioned with the opacity's gate and timing, and drawn in the motion's one layer.
    assert!(runtime.contains("shiftX.animateTo(toX, spec(t))"), "{runtime}");
    assert!(runtime.contains("var x = shiftX.value"), "{runtime}");
}
