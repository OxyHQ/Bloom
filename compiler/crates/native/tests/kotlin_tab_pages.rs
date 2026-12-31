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
    // The bar's plate follows the pages while a finger moves them (the stack's one toolbar reads the pager the pages hand it).
    assert!(pages.contains("chrome.pager = pager"), "{pages}");
    let toolbar = function(&navigation, "private fun <T : Any> StackToolbar(");
    assert!(toolbar.contains("tracking = {"), "{toolbar}");
}

#[test]
fn a_swipe_the_content_cannot_take_reveals_the_drawer() {
    let shell = runtime("AiChatShell.kt");
    assert!(
        shell.contains("Box(gesture.fillMaxSize().dragNestedScroll(reveal))"),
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
    assert!(pages.contains("BackHandler(enabled = nav.top() == null && restingOnLead)"), "{pages}");
    assert!(
        pages.contains("derivedStateOf { lead > 0 && pager.settledPage == 0 && !pager.isScrollInProgress }"),
        "{pages}"
    );
    // Its leftover swipe stops there: the shell's drawer (its menu button's) never takes it.
    assert!(pages.contains(".nestedScroll(fold).nestedScroll(stopAtLead)"), "{pages}");
    // No bar over it (the stack's toolbar hides there); the bar fades with the first tab while it is uncovered.
    assert!(pages.contains("chrome.restingOnLead = restingOnLead"), "{pages}");
    let toolbar = function(&navigation, "private fun <T : Any> StackToolbar(");
    assert!(
        toolbar.contains("if (chrome.restingOnLead) BottomToolbarMode__hidden else host.mode()"),
        "{toolbar}"
    );
    assert!(navigation.contains("fun firstTabShown(position: Float, lead: Int): Float = if (lead == 0) 1f else position.coerceIn(0f, 1f)"), "{navigation}");
    // The bar's plate counts the tabs, not the leading page.
    assert!(
        toolbar.contains("BarPlate.at(moving.currentPage + moving.currentPageOffsetFraction, chrome.lead, chrome.paged.size)"),
        "{toolbar}"
    );
    assert!(
        runtime("PagerGestures.kt").contains("val at = (position - lead).coerceIn(0f, (tabs - 1).toFloat())")
    );
}

/// The settled page is the tab chosen whatever the tabs were when the pager was made: the settle reads the tabs and the leading page as
/// they are now. It captured the first frame's (Mention's Profile became a page once the session said who the reader was), never matched
/// the pager again, and the tab chosen stayed Home whatever page a swipe left in front. A settle a finger made ticks.
#[test]
fn a_settle_reads_the_tabs_as_they_are_now_and_ticks() {
    let navigation = runtime("Navigation.kt");
    let pages = function(&navigation, "private fun <T : Any> TabPages(");
    assert!(pages.contains("val latestPaged = rememberUpdatedState(paged)"), "{pages}");
    assert!(pages.contains("val paged = latestPaged.value"), "{pages}");
    assert!(pages.contains("val lead = latestLead.value"), "{pages}");
    assert!(pages.contains("if (PagerSettle.ticks(before, page, dragged)) tick.value()"), "{pages}");
    assert!(pages.contains("DragInteraction.Start) {\n          dragged = true"), "{pages}");
    // The pages changing under the pager keep the tab chosen in front.
    assert!(pages.contains("LaunchedEffect(paged.map { it.route }, lead)"), "{pages}");
}

/// A horizontal swipe a page's own scroller started stays that scroller's to its end: the leftover and the fling never page the tabs in
/// the middle of it ([PageGestureOwner], its cases in tests/jvm/PagerGesturesConformance.kt). Each finger down decides again, seen
/// before any child and never consumed, so a tap reaches what it lands on.
#[test]
fn a_swipe_a_page_scroller_started_is_that_scrollers() {
    let navigation = runtime("Navigation.kt");
    let pages = function(&navigation, "private fun <T : Any> TabPages(");
    assert!(pages.contains(".nestedScroll(handoff)"), "{pages}");
    assert!(pages.contains("gestures.afterScroll(consumed.x, available.x)"), "{pages}");
    assert!(pages.contains("gestures.afterFling(available.x)"), "{pages}");
    assert!(
        pages.contains("awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)"),
        "{pages}"
    );
    // The down is watched, never consumed; only a lift after the pager dragged is.
    let fresh = &pages[pages.find("val freshGesture").unwrap()..];
    let fresh = &fresh[..fresh.find("val composed").unwrap()];
    assert_eq!(fresh.matches("consume()").count(), 1, "{fresh}");
    assert!(
        fresh.contains("if (PagerTaps.swallowsLift(dragsAtDown, pagerDrags[0])) change.consume()"),
        "{fresh}"
    );
}

/// A swipe that moved the pages presses nothing under the finger: the lift is consumed in the pass before the pages' (Initial), so a
/// press there never runs (a swipe right on a video post opened the camera and pressed the post, Clips opening under the camera).
#[test]
fn a_swipe_that_moved_the_pages_presses_nothing() {
    let navigation = runtime("Navigation.kt");
    let pages = function(&navigation, "private fun <T : Any> TabPages(");
    assert!(pages.contains("pagerDrags[0]++"), "{pages}");
    assert!(
        pages
            .contains("awaitPointerEvent(PointerEventPass.Initial).changes.firstOrNull { it.id == down.id }"),
        "{pages}"
    );
    assert!(
        runtime("PagerGestures.kt")
            .contains("fun swallowsLift(dragsAtDown: Int, dragsNow: Int): Boolean = dragsNow > dragsAtDown")
    );
}

/// Nothing the pages' offset moves is read in composition: a page's place beside the one in front and whether it is measured are derived
/// (they change when it wakes or sleeps), and the bar's plate follows the pages in an effect and is read only where it is placed. The
/// capsule recomposed with its tabs and labels at every frame of a swipe.
#[test]
fn a_swipe_composes_nothing_at_each_frame() {
    let navigation = runtime("Navigation.kt");
    let pages = function(&navigation, "private fun <T : Any> TabPages(");
    assert!(pages.contains("val near by remember(pager, page)"), "{pages}");
    assert!(pages.contains("val awake by remember(pager, page)"), "{pages}");
    let chrome = runtime("Chrome.kt");
    let capsule = function(&chrome, "internal fun TabCapsule(");
    assert!(!capsule.contains("val follow = drag ?: tracking?.invoke()"), "{capsule}");
    assert!(capsule.contains("snapshotFlow { (drag ?: latestTracking.value?.invoke())"), "{capsule}");
    assert!(capsule.contains("slide.snapTo(follow)"), "{capsule}");
    assert!(capsule.contains("item * slide.value"), "{capsule}");
    assert!(capsule.contains(".offset {"), "{capsule}");
}

/// A tab page writing another address of itself (Clips following its reel, `/clips/<postId>`) stays the tab's page: shown in place, a
/// page of the pager with the bar under it. It pushed a Clips screen with Back and no bar over the root at the reel's first swipe.
#[test]
fn a_tab_pages_other_address_is_shown_in_place() {
    let navigation = runtime("Navigation.kt");
    let replace = &navigation[navigation.find("  fun replace(route: Any) {").unwrap()..];
    let replace = &replace[..replace.find("  fun back(): Boolean").unwrap()];
    let tab = replace.find("TabAddresses.tabOf(tabs.map { it.route }, route)").expect(replace);
    let away = replace.find("if (awayFromRoot(route))").expect(replace);
    assert!(
        tab < away,
        "a tab's other address is decided before a route away from the root is pushed: {replace}"
    );
    assert!(replace.contains("footTabs[tabs[tab].route!!] = route"), "{replace}");
    assert!(replace.contains("footTabs.remove(route)"), "{replace}");
}

/// With a leading page the closed drawer is its menu button's alone: its edge drag never races the pager for a swipe towards the end.
#[test]
fn a_leading_page_takes_the_drawers_edge_drag() {
    let shell = runtime("AiChatShell.kt");
    assert!(shell.contains("if (!open && LeadingPages.inUse > 0) return@awaitEachGesture"), "{shell}");
    let navigation = runtime("Navigation.kt");
    assert!(navigation.contains("if (lead > 0) LeadingPages.inUse++"), "{navigation}");
}
