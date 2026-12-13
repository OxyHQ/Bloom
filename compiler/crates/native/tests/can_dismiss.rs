//! `canDismiss()` (the standard library's `Navigation.bloom`) on Android: whether `dismiss()` has somewhere to go, the stack in front's own
//! `canGoBack`. The web drew it; an app that called it on Android (Mention's composer ✕) failed to compile with `Unresolved reference
//! 'canDismiss'`. No emulator runs here, so the runtime's source holds it.

use std::path::Path;

#[test]
fn can_dismiss_is_the_stack_in_fronts_can_go_back() {
    let kt = std::fs::read_to_string(
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/android/so/oxy/bloom/ui/Navigation.kt"),
    )
    .expect("Navigation.kt");
    assert!(kt.contains("fun canDismiss(): Boolean = Navigation.target()?.canGoBack ?: false"));
}
