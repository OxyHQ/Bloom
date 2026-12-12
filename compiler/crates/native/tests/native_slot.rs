//! The Kotlin runtime's `Slot()` (what bloomc emits for a layout's `Slot()`): it draws the content
//! the host provides in `LocalSlotContent`, the child route in front, and nothing outside a host.

use std::path::Path;

fn read(rel: &str) -> String {
    std::fs::read_to_string(Path::new(env!("CARGO_MANIFEST_DIR")).join(rel)).unwrap()
}

#[test]
fn slot_ships_with_the_runtime() {
    assert!(read("src/android.rs").contains("\"so/oxy/bloom/ui/Slot.kt\""));
}

#[test]
fn slot_draws_the_hosts_child_route_and_nothing_outside_a_host() {
    let s = read("../../../runtime/android/so/oxy/bloom/ui/Slot.kt");
    assert!(
        s.contains("val LocalSlotContent = staticCompositionLocalOf<(@Composable () -> Unit)?> { null }")
    );
    assert!(s.contains(
        "@Composable @androidx.compose.ui.UiComposable\nfun Slot() {\n  LocalSlotContent.current?.invoke()\n}"
    ));
}
