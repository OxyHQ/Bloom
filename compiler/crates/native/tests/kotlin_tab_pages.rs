//! The tab bar's pages on Android are a pager: a horizontal swipe moves between them with the content following the finger, each page kept
//! composed (its state and scroll) once shown, the bar's plate following the pages, and a swipe the first page cannot take reaching the shell
//! around it (the drawer's reveal). Compose is not run here (no device): the runtime's source is held to the rule, and the generated project
//! compiles with Gradle.

fn runtime(file: &str) -> String {
    let path = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../../../runtime/android/so/oxy/bloom/ui")
        .join(file);
    std::fs::read_to_string(&path).unwrap_or_else(|e| panic!("{}: {e}", path.display()))
}

fn function<'a>(text: &'a str, signature: &str) -> &'a str {
    let at = text.find(signature).unwrap_or_else(|| panic!("{signature} is not in the file"));
    let rest = &text[at..];
    let end = rest[signature.len()..].find("\n@Composable").map_or(rest.len(), |i| i + signature.len());
    &rest[..end]
}

#[test]
fn the_tab_pages_are_a_pager_that_keeps_each_page() {
    let navigation = runtime("Navigation.kt");
    let pages = function(&navigation, "private fun <T : Any> TabPages(");
    assert!(pages.contains("HorizontalPager("), "{pages}");
    // Every page stays composed once shown (none is disposed as the pager moves), keyed by its route.
    assert!(pages.contains("beyondViewportPageCount = (paged.size - 1)"), "{pages}");
    // A key the saved state holds in a Bundle (a route object is not one: the app crashed as it opened).
    assert!(pages.contains("key = { page -> \"tab:${paged[page].route}\" }"), "{pages}");
    // A screen pushed over the tabs takes the swipe.
    assert!(pages.contains("userScrollEnabled = paging && paged.size > 1"), "{pages}");
    assert!(pages.contains("val paging = nav.top() == null"), "{pages}");
    // A page settled on is the tab chosen, and a tab chosen slides there.
    assert!(pages.contains("pager.settledPage") && pages.contains("nav.push(route)"), "{pages}");
    assert!(pages.contains("pager.animateScrollToPage(target)"), "{pages}");
    // The bar's plate follows the pages while a finger moves them.
    assert!(pages.contains("tracking = {"), "{pages}");
}

#[test]
fn a_swipe_the_content_cannot_take_reveals_the_drawer() {
    let shell = runtime("AiChatShell.kt");
    assert!(
        shell.contains("Box(gesture.fillMaxSize().nestedScroll(reveal))"),
        "the drawer does not take the content's leftover swipe"
    );
    assert!(shell.contains("override fun onPostScroll("), "{shell}");
    assert!(shell.contains("override suspend fun onPreFling("), "{shell}");
}
