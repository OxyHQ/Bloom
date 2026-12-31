//! The top toolbar's fill, edge and dock on Kotlin come from the screen's top chrome stack (ADR 0020), as on the web and iOS: the screen's
//! chrome keeps one `ChromeStack`, its lists and the rows they pin join it, and the toolbar reads the stack's state (`chromeStackState`, held to
//! `runtime/conformance/chrome-stack.cases` by `scripts/chrome-stack-conformance.sh`) where it draws. The overlay starts transparent and the inset group tinted.
//! Both reach an opaque surface when scrolled content lies under the strip. These read the runtime's Kotlin; `ChromeStackTest` (Robolectric) runs it.

use std::path::Path;

fn runtime(name: &str) -> String {
    std::fs::read_to_string(
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/android/so/oxy/bloom/ui").join(name),
    )
    .unwrap_or_else(|e| panic!("{name}: {e}"))
}

/// The squashed text of `text` from `start` on, up to (not including) the first `end` after it.
fn between<'a>(text: &'a str, start: &str, end: &str) -> &'a str {
    let from = text.find(start).unwrap_or_else(|| panic!("no `{start}`"));
    let rest = &text[from..];
    &rest[..rest.find(end).unwrap_or_else(|| panic!("no `{end}` after `{start}`"))]
}

/// The number after `prefix` on the line that starts with it.
fn number(text: &str, prefix: &str) -> f64 {
    text.lines()
        .find_map(|l| l.trim().strip_prefix(prefix))
        .unwrap_or_else(|| panic!("no `{prefix}`"))
        .trim_end_matches(';')
        .trim_end_matches('f')
        .trim()
        .parse()
        .unwrap()
}

#[test]
fn the_ramps_are_the_ones_the_web_uses() {
    let web = std::fs::read_to_string(
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/web/src/chrome-stack-model.ts"),
    )
    .expect("the web's derivation");
    let kotlin = runtime("ChromeStack.kt");
    for name in ["STACK_RAMP", "STACK_EDGE_SCROLL", "TOOLBAR_EDGE_ALPHA"] {
        assert_eq!(
            number(&web, &format!("export const {name} = ")),
            number(&kotlin, &format!("internal const val {name} = ")),
            "{name}"
        );
    }
    // The web's px are dp on a device.
    let live = runtime("ChromeStackLive.kt");
    assert!(
        live.contains("chromeStackState(input, STACK_RAMP.dp.toPx(), STACK_EDGE_SCROLL.dp.toPx())"),
        "{live}"
    );
}

#[test]
fn the_derivation_is_pure() {
    let model = runtime("ChromeStack.kt");
    let imports: Vec<&str> = model.lines().filter(|l| l.starts_with("import ")).collect();
    assert!(
        imports.iter().all(|l| l.starts_with("import kotlin.")),
        "no Compose, so the JVM holds it to the cases: {imports:?}"
    );
    assert!(model.contains("internal fun chromeStackState(input: StackInput"));
}

#[test]
fn a_pinned_row_joins_the_stack_where_it_is_in_the_flow() {
    let views = runtime("Views.kt");
    let sticky = between(&views, "stickyHeader(key = key, contentType = LIST_STICKY) {", "from = at + 1");
    // Its natural top (not where Compose draws it once held), from the list's own layout.
    assert!(sticky.contains("flow = { lazyPinFlow(state.layoutInfo, before[0] + at) }"), "{sticky}");
    assert!(sticky.contains("JoinStack(source, member, content = false)"), "{sticky}");
    // A `Collapsible` that is the row folds it ([LocalStackPin]).
    assert!(sticky.contains("LocalStackPin provides member"), "{sticky}");
    // Its own fill: the stack's for the live row (transparent at rest), its surface for the others, read where it draws.
    assert!(views.contains("val groupSurface = Colors.surfaceFill"));
    assert!(sticky.contains(".drawBehind {\n              drawRect(groupSurface, alpha = screenStack.pinFill(source, member, this))"), "{sticky}");
    assert!(!sticky.contains(".background(LocalBacking.current ?: Colors.page)"), "{sticky}");
    let live = runtime("ChromeStackLive.kt");
    let flow = between(&live, "internal fun lazyPinFlow(", "\n}\n");
    assert!(
        flow.contains("if (at != null && next != null) return next.offset - at.size"),
        "held: from the row after it: {flow}"
    );
    assert!(
        flow.contains("first != null && first > index -> null"),
        "its place gone up: not laid out: {flow}"
    );
}

#[test]
fn the_toolbar_reads_its_fill_edge_and_dock_from_the_stack_where_it_draws() {
    let chrome = runtime("Chrome.kt");
    assert!(chrome.contains("val stack = LocalChromeStack.current"));
    // An overlay follows the actual panel behind the edge. Inset chrome
    // and an overlay with no known backing still use the surface fill.
    assert!(chrome.contains("val fill = if (overlay) LocalScreenBackdrop.current?.background"));
    assert!(chrome.contains("?: LocalBacking.current ?: Colors.surfaceFill else Colors.surfaceFill"));
    let band = between(&chrome, "val edgeBox = status", "FloatingRegion {");
    // The stack keeps the gradient behind the fill until the latter covers it. Both read in a draw layer.
    assert!(band.contains(".graphicsLayer { alpha = scroll.state(this).edge }"), "{band}");
    let fill = between(&chrome, "if (docking && edge != ScrollEdge.none) {", "FloatingRegion {");
    assert!(fill.contains(".graphicsLayer { alpha = scroll.state(this).fill }"), "{fill}");
    assert!(fill.contains(".background(fill)"), "{fill}");
    // Read in a draw layer, not composed: a scroll frame recomposes nothing.
    assert!(!fill.contains("remember"), "{fill}");
    assert!(chrome.contains("titleReveal == TitleReveal.onDock && scroll != null -> Modifier.graphicsLayer { alpha = scroll.state(this).stuck }"));
    // A video under the row suppresses the gradient. A still cover never delays it until a scroll threshold.
    let media = between(&chrome, "val overMedia by remember(", "StatusBarOverMedia(");
    assert!(media.contains("scroll.media.values.any { (top, bottom) -> top < line && bottom > line }"));
    assert!(!media.contains("scroll.offsetPx()"), "{media}");
    // The toolbar tells the stack what it is.
    assert!(chrome.contains("stack.toolbar = stackToolbar"));
    // The app's own view (`.presentation(.content)`) draws no veil and no fill: it returns before the band.
    let content = between(&chrome, "if (free) {", "val progressive");
    assert!(content.contains("return"), "{content}");
    assert!(!content.contains("state("), "{content}");
}

#[test]
fn a_kept_tab_behind_and_a_folded_strip_are_never_live() {
    let live = runtime("ChromeStackLive.kt");
    // The live scroller is the first shown, not the first composed.
    assert!(live.contains("internal fun live(): StackSource? = sources.firstOrNull { it.shown() }"));
    // Shown: in the tab in front, and in a drawn layer while the screen is (a pop's slide hides the whole screen, not one of its tabs).
    assert!(live.contains("{ { inScreen() && (layer() || stack?.screenShown?.invoke() == false) } }"));
    let navigation = runtime("Navigation.kt");
    let tabs = between(&navigation, "fun <T : Any> TabContent(", "\n}\n");
    assert!(
        tabs.contains("val shownInScreen = remember(inScreen) { { inScreen() && key == frontNow.value } }"),
        "{tabs}"
    );
    assert!(tabs.contains("LocalStackShown provides shownInScreen"), "{tabs}");
    // A Collapsible folds its pinned row the moment it shuts (not when its height reaches 0), and only the outermost one.
    let collapsible = runtime("Collapsible.kt");
    let folds = collapsible.find("FoldsStackPin(open)").expect("the Collapsible tells the stack");
    let height = collapsible.find("(placeable.height * progress.value)").unwrap();
    assert!(folds < height);
    assert!(collapsible.contains("CompositionLocalProvider(LocalStackPin provides null)"));
    assert!(live.contains("SideEffect { fold.shut = !open }"));
}
