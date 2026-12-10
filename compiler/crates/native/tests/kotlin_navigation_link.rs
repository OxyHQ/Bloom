//! `NavigationLink(route) { content }` on Kotlin: the runtime's pressable that pushes the route, with the content as its trailing view, over any route
//! (a view of a library takes a `Routable`); the runtime's link has the look of a toolbar control's press and is announced as a button.

use std::path::Path;

#[test]
fn a_navigation_link_is_the_runtimes_pressable_with_its_content() {
    let golden = std::fs::read_to_string(
        Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/golden/navigation_link.kt"),
    )
    .unwrap();
    assert!(golden.contains("NavigationLink(Route.Post(id = \"42\"), modifier = modifier) {"), "{golden}");
    assert!(golden.contains("Text(\"Open the post\")"), "{golden}");
    // A library view's route is the `Routable` it was given.
    assert!(
        golden.contains("NavigationLink(home, modifier = modifier.bloomPadding(Space.md)) {"),
        "{golden}"
    );
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/android/so/oxy/bloom/ui");
    let navigation = std::fs::read_to_string(root.join("Navigation.kt")).unwrap();
    for part in [
        "fun NavigationLink(route: Any, modifier: Modifier = Modifier, newPanel: Boolean = false, content: @Composable () -> Unit)",
        // The toolbar controls' press: a small scale and dimming drawn in the layer.
        ".pressedLook { pressed }",
        "role = androidx.compose.ui.semantics.Role.Button",
        "nav?.push(route)",
    ] {
        assert!(navigation.contains(part), "{part} missing in Navigation.kt");
    }
    let chrome = std::fs::read_to_string(root.join("Chrome.kt")).unwrap();
    assert!(chrome.contains("internal fun Modifier.pressedLook(pressed: () -> Boolean)"));
    assert!(chrome.contains("if (down) 0.96f else 1f"));
}
