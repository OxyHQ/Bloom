//! A resize under `.animation(…)` on Android (`bloomMotion`'s `Resize`): each resize plays from its first frame on a progress of its own
//! at 0. One progress kept from the last resize stood at 1 until the new resize's coroutine reset it, so the view showed its new size for
//! a frame, then jumped back to the old one and played (a TV rail flashed closed before it narrowed). No emulator runs here, so the
//! runtime's source holds it.

#[test]
fn a_resize_plays_from_its_first_frame() {
    let motion = std::fs::read_to_string(
        std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../../runtime/android/so/oxy/bloom/std/AnimationModifiers.kt"),
    )
    .expect("AnimationModifiers.kt");
    assert!(motion.contains(
        "val progress = Animatable(0f)\n              resize.progress = progress\n              resize.flight = from to next"
    ));
    assert!(motion.contains("progress.animateTo(1f, spec(t))"));
    assert!(!motion.contains("resize.progress.snapTo(0f)"));
}
