//! The Kotlin runtime's navigator: `Environment.pathname` and `Environment.navigator` (what bloomc
//! emits for `@Environment(\.pathname)` and `Redirect(to:)`) read one `LocalNavigator`, which is a
//! no-op navigator at `/` outside any host, so a preview or a test host never throws.

use std::path::Path;

fn runtime(file: &str) -> String {
    std::fs::read_to_string(
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/android/so/oxy/bloom/ui").join(file),
    )
    .unwrap()
}

#[test]
fn the_navigator_ships_with_the_runtime() {
    let list = std::fs::read_to_string(Path::new(env!("CARGO_MANIFEST_DIR")).join("src/android.rs")).unwrap();
    assert!(list.contains("\"so/oxy/bloom/ui/Navigator.kt\""));
}

#[test]
fn environment_reads_the_local_navigator() {
    let m = runtime("Modifiers.kt");
    assert!(m.contains("val pathname: String\n    @androidx.compose.runtime.Composable get() = LocalNavigator.current.pathname"));
    assert!(m.contains("val navigator: BloomNavigator\n    @androidx.compose.runtime.Composable get() = LocalNavigator.current"));
}

#[test]
fn outside_a_navigator_the_path_is_the_root() {
    let n = runtime("Navigator.kt");
    assert!(n.contains("staticCompositionLocalOf<BloomNavigator> { NoNavigator }"));
    assert!(n.contains("override val pathname: String get() = \"/\""));
}

#[test]
fn moves_wait_for_the_frame_and_links_leave_the_app() {
    let n = runtime("Navigator.kt");
    // A Redirect in a screen's first frame never edits the stack mid-composition.
    assert!(n.contains("main.post { stack[stack.lastIndex] = path }"));
    assert!(n.contains("if (isExternalPath(path)) return openExternal(path)"));
    // expo-router's usePathname(): no query, fragment or group segment.
    assert!(n.contains("substringBefore('#').substringBefore('?')"));
}

#[test]
fn an_apps_own_stack_can_be_the_navigator() {
    let n = runtime("Navigator.kt");
    assert!(n.contains("class BloomRouteNavigator("));
    assert!(n.contains("override val pathname: String get() = pathnameOf(href())"));
    assert!(n.contains("main.post { replacePath(path) }"));
}

/// A screen at the foot of the page's stack that is not its root nor a tab's page (a page opened by its address, a screen that replaced the foot)
/// goes over the root, so its top toolbar draws Back and Back brings the root, as the DOM's navigator does (`awayFromRoot`).
#[test]
fn a_screen_away_from_the_root_goes_over_it() {
    let n = runtime("Navigation.kt");
    assert!(n.contains(
        "private fun awayFromRoot(route: Any): Boolean = panel == null && route != root && tabs.none { it.route == route }"
    ));
    // replace at the foot: the root under, the screen over at once.
    assert!(n.contains(
        "      if (awayFromRoot(route)) {\n        // In place of the foot: the root under it and the screen over it at once (no slide), so it has Back to the root.\n        putRootAtFoot()\n        entries.add(RouteEntry(route, nextKey++, isSheet(route), shown = true))"
    ));
    // a restored history whose first screen is away from the root.
    assert!(
        n.contains("if (footed) putRootAtFoot() else if (tabs.isEmpty()) base = first else selected = first")
    );
    assert!(n.contains("for ((i, key, route) in if (footed) routes else routes.drop(1)) {"));
}
