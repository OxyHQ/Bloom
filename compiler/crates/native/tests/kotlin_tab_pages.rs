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
    assert!(pages.contains("beyondViewportPageCount = (paged.size + lead - 1)"), "{pages}");
    // A key the saved state holds in a Bundle (a route object is not one: the app crashed as it opened).
    assert!(
        pages.contains(
            "key = { page -> if (page < lead) \"leading\" else \"tab:${paged[page - lead].route}\" }"
        ),
        "{pages}"
    );
    // A screen pushed over the tabs takes the swipe.
    assert!(pages.contains("userScrollEnabled = paging && paged.size + lead > 1"), "{pages}");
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

/// `NavigationStack(leading:leadingOpen:)`: the leading page (a camera before Home) is the pager's first page, open only once the pager
/// rests on it (a peek starts nothing), its swipe towards the start never reaching the drawer, Back returning to the first tab, and no bar
/// over it.
#[test]
fn a_leading_page_is_the_pagers_first_and_opens_only_at_rest() {
    let navigation = runtime("Navigation.kt");
    let pages = function(&navigation, "private fun <T : Any> TabPages(");
    assert!(pages.contains("val lead = if (leading != null && paged.isNotEmpty()) 1 else 0"), "{pages}");
    assert!(
        pages.contains(
            "rememberPagerState(initialPage = pageOf(nav.selected).coerceAtLeast(0)) { paged.size + lead }"
        ),
        "{pages}"
    );
    // Open only on the settled page: the pager's `settledPage`, never its current page while a finger moves it.
    assert!(pages.contains("val open = LeadingPages.isOpen(page, lead)"), "{pages}");
    assert!(
        navigation
            .contains("fun isOpen(settledPage: Int, lead: Int): Boolean = lead > 0 && settledPage == 0"),
        "{navigation}"
    );
    // The app opens and closes it.
    assert!(pages.contains("LaunchedEffect(wantsLeading, lead)"), "{pages}");
    // Back on it returns to the first tab.
    assert!(
        pages.contains("BackHandler(enabled = lead > 0 && nav.top() == null && pager.settledPage == 0"),
        "{pages}"
    );
    // Its leftover swipe stops there: the shell's drawer (its menu button's) never takes it.
    assert!(pages.contains(".nestedScroll(fold).nestedScroll(stopAtLead)"), "{pages}");
    // No bar over it; the bar fades with the first tab while it is uncovered.
    assert!(
        pages.contains("val barShown = !(lead > 0 && pager.settledPage == 0 && !pager.isScrollInProgress)"),
        "{pages}"
    );
    assert!(navigation.contains("fun firstTabShown(position: Float, lead: Int): Float = if (lead == 0) 1f else position.coerceIn(0f, 1f)"), "{navigation}");
    // The bar's plate counts the tabs, not the leading page.
    assert!(
        pages.contains(
            "val at = (pager.currentPage + pager.currentPageOffsetFraction - lead).coerceAtLeast(0f)"
        ),
        "{pages}"
    );
}
