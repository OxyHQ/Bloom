//! The Kotlin runtime's `ScreenFocusEffect` (what bloomc emits for `.onScreenFocus` and
//! `.onScreenBlur`): its block runs while the screen is in front (`LocalBackInFront`, which a
//! navigation host clears for the screens it keeps under the top one) and the app is resumed, the
//! latest block launched afresh at each focus and cancelled at each blur.

use std::path::Path;

fn read(rel: &str) -> String {
    std::fs::read_to_string(Path::new(env!("CARGO_MANIFEST_DIR")).join(rel)).unwrap()
}

#[test]
fn screen_focus_ships_with_the_runtime() {
    assert!(read("src/android.rs").contains("\"so/oxy/bloom/ui/ScreenFocus.kt\""));
}

#[test]
fn focus_is_in_front_and_resumed() {
    let s = read("../../../runtime/android/so/oxy/bloom/ui/ScreenFocus.kt");
    // The parameter keeps the function's name as its label: the emit uses `return@ScreenFocusEffect`.
    assert!(s.contains(
        "fun ScreenFocusEffect(initial: Boolean = true, block: suspend CoroutineScope.() -> Unit)"
    ));
    assert!(s.contains("val inFront = LocalBackInFront.current"));
    assert!(s.contains("return inFront && resumed"));
    assert!(s.contains("lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)"));
    assert!(s.contains("onDispose { lifecycle.removeObserver(observer) }"));
}

#[test]
fn the_latest_block_runs_at_each_focus_and_is_cancelled_at_blur() {
    let s = read("../../../runtime/android/so/oxy/bloom/ui/ScreenFocus.kt");
    assert!(s.contains("val latest by rememberUpdatedState(block)"));
    // Keyed on focus: a blur cancels the running block (an `.onScreenBlur` body is its `finally`).
    assert!(s.contains("LaunchedEffect(focused) {\n    if (!focused) return@LaunchedEffect"));
    assert!(s.contains("latest.invoke(this)\n  }"));
}

/// `.onScreenFocus(initial: false)`: the first focus since the view was composed is skipped, and only that one, so the block runs
/// each time the screen comes into focus again (popped back to, its tab chosen again, the app resumed) and never at its first appearance.
#[test]
fn initial_false_skips_only_the_first_focus() {
    let s = read("../../../runtime/android/so/oxy/bloom/ui/ScreenFocus.kt");
    assert!(s.contains("val seen = remember { booleanArrayOf(false) }"));
    assert!(s.contains(
        "val first = !seen[0]\n    seen[0] = true\n    if (first && !initial) return@LaunchedEffect"
    ));
}
