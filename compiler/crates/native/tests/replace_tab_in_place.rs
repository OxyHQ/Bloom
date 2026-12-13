//! A replace with another tab of the screen in front (`@tab`) on Android shows it there, the screen staying, with no step of the history: Back
//! leaves the screen instead of walking back through the tabs chosen on it (Mention's Explore), as the DOM's replace keeps the screen of a run of
//! tabs. It drew a new screen in place of the one in front. No emulator runs here, so the runtime's source holds it.

use std::path::Path;

fn navigation() -> String {
    std::fs::read_to_string(
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/android/so/oxy/bloom/ui/Navigation.kt"),
    )
    .expect("Navigation.kt")
}

#[test]
fn a_replace_with_a_tab_of_the_screen_in_front_shows_it_there_with_no_step() {
    let kt = navigation();
    let replace = &kt[kt.find("  fun replace(route: Any) {").expect("replace")..];
    let first = &replace[..replace.find("val top = top()").expect("the screen in front")];
    assert!(first.contains("if (showInPlace(route, step = false)) {"), "{first}");
    // A push's tab is a step Back returns to; a replace's is not.
    assert!(kt.contains("private fun showInPlace(route: Any, step: Boolean = true): Boolean {"));
    assert!(kt.contains("if (step) top.routesBefore.add(top.route)"));
    assert!(kt.contains("if (step) footTabsBefore.add(now)"));
    assert!(kt.contains("    if (showInPlace(route)) {\n      changed()\n      return\n    }"));
}
