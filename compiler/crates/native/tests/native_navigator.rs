//! The Kotlin runtime's navigator: `Environment.pathname` and `Environment.navigator` (what bloomc
//! emits for `@Environment(\.pathname)` and `Redirect(to:)`) read one `LocalNavigator`, which is a
//! no-op navigator at `/` outside any host, so a preview or a test host never throws; inside a
//! `NavigationStack` the pathname is the stack's route in front.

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
    // In a `NavigationStack`, its route in front (another tab of a screen included); else the host's navigator's; else the page's stack's
    // (a root layout around its `NavigationStack`); else the root.
    assert!(m.contains(
        "val pathname: String\n    @androidx.compose.runtime.Composable get() =\n      LocalStackNavigator.current?.let { pathnameOf(it.frontPath()) }\n        ?: LocalNavigator.current.takeUnless { it.isNone }?.pathname\n        ?: Navigation.page?.let { pathnameOf(it.frontPath()) }\n        ?: \"/\""
    ));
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
        "      } else if (awayFromRoot(route)) {\n        // In place of the foot: the root under it and the screen over it at once (no slide), so it has Back to the root.\n        putRootAtFoot()\n        entries.add(RouteEntry(route, nextKey++, isSheet(route), shown = true))"
    ));
    // On a TV a destination that replaced the foot is the foot (a rail's section): Back walks its panes to the rail, never to the root.
    assert!(
        n.contains("      if (awayFromRoot(route) && tabs.isEmpty() && so.oxy.bloom.std.BloomWindow.tv) {")
    );
    assert!(n.contains("        base = route\n      } else if (awayFromRoot(route)) {"));
    // a restored history whose first screen is away from the root.
    assert!(
        n.contains("if (footed) putRootAtFoot() else if (tabs.isEmpty()) base = first else selected = first")
    );
    assert!(n.contains("for ((i, key, route) in if (footed) routes else routes.drop(1)) {"));
}

/// The tab bar folds as the page in front scrolls (the toolbar contract §3), as the DOM's `foldOnScroll` does: a nested-scroll connection on
/// the tab pages, open at the page's top and when a tab is chosen; folded, the capsule is its glyphs and the action steps aside.
#[test]
fn the_tab_bar_folds_on_scroll() {
    let n = runtime("Navigation.kt");
    // The fold is the stack's (`TabsChrome`): the pages scroll it, the one toolbar reads it.
    assert!(n.contains("  val fold = BarFold(density)\n"));
    assert!(n.contains("LaunchedEffect(nav.selected) { fold.open() }"));
    // The fold reads the tab pages' scroll first; a leading page's swipe that goes nowhere is stopped after it (`stopAtLead`, 65e5ce768).
    assert!(n.contains(
        "Box(Modifier.fillMaxSize().nestedScroll(fold).nestedScroll(stopAtLead).then(freshGesture)) {"
    ));
    assert!(n.contains("if (nav.top() != null) pageFold else tabsChrome.fold"));
    assert!(n.contains("PushedLayer(entry, draw, shared, pageFold, depthMotion)"));
    assert!(n.contains("folded = fold.folded,"));
    let c = runtime("Chrome.kt");
    assert!(c.contains("class BarFold(private val density: Float) : androidx.compose.ui.input.nestedscroll.NestedScrollConnection {"));
    assert!(c.contains("const val TOP_ZONE = 24f"));
    assert!(c.contains("const val DIRECTION_THRESHOLD = 3f"));
    assert!(c.contains(
        "tween<Float>(250, easing = androidx.compose.animation.core.CubicBezierEasing(0.2f, 0.8f, 0.2f, 1f))"
    ));
    // The capsule 62 to 44, 68 narrower, the pill 54 to 35; the action (the companion) fades, shrinks to 0.85 and gives back its room.
    assert!(c.contains("val foldedBarHeight = 44.dp"));
    assert!(c.contains("val foldNarrower = 68.dp"));
    assert!(c.contains("val foldedHighlight = 35.dp"));
    assert!(c.contains("val scale = 0.85f + 0.15f * shown"));
    assert!(c.contains("val room = companion.roundToPx()") && c.contains("layout(room, h) {"));
    assert!(c.contains("companionRoom(face, send, (if (away) 0.dp else tabsRoom).value).dp"));
}
