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
