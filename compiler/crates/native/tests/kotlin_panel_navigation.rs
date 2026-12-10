//! Navigation by panel on Kotlin: `NavigationPanel` is the runtime's composable (its stacks keep a history of their own), a link can open in a new panel, and Back,
//! Forward, `go(_:)` and a serializable history are the runtime's `Navigator` (`docs/panel-navigation.mdx`).

use std::path::Path;

#[test]
fn a_panel_and_its_calls_are_the_runtimes() {
    let golden = std::fs::read_to_string(
        Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/golden/panel_navigation.kt"),
    )
    .unwrap();
    for part in [
        "NavigationPanel(id = \"a\", active = { active == \"a\" }, source = \"/\", state = { saved }, onChange = { h -> ",
        "openPanel = { path -> ",
        "NavigationStack<Route>(root = Route.Home) { route ->",
        "NavigationLink(Route.Post(id = \"42\"), newPanel = true) {",
        "goForward()",
        // An `Int` is a `Long` on Kotlin, as everywhere.
        "go(-2L)",
        "openInNewPanel(Route.Post(id = \"7\"))",
        "mutableStateOf<NavigationHistory?>(null)",
    ] {
        assert!(golden.contains(part), "{part} missing in the golden:\n{golden}");
    }
    let navigation = std::fs::read_to_string(
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/android/so/oxy/bloom/ui/Navigation.kt"),
    )
    .unwrap();
    for part in [
        "data class HistoryEntry(val key: String, val path: String)",
        "data class NavigationHistory(val entries: List<HistoryEntry>, val index: Long)",
        "fun NavigationPanel(",
        "fun goForward()",
        "fun go(delta: Long)",
        "fun canGoForward(): Boolean",
        "fun openInNewPanel(route: Any): Boolean",
        "fun navigationHistory(): NavigationHistory",
        // What is not a panel's stack is the page's; the system's Back goes to the active panel alone.
        "PredictiveBackHandler(enabled = nav.canGoBack && nav.ownsBack())",
        // A bare push goes where the person touched last; a link goes where it is drawn.
        "Navigation.used = nav",
        "val own = LocalStackNavigator.current",
    ] {
        assert!(navigation.contains(part), "{part} missing in Navigation.kt");
    }
}
