//! `NavigationStack(action:)`: the bar's primary action is the app's view (Bloom's FAB), the same one `BottomBar(…).action(…)` holds, drawn by
//! the stack's floating bar beside its tabs (and folded with it). It was a `Tab` the runtime drew as a FAB of its own, so an app whose web shell
//! draws `BottomBar(…).action(FAB(…))` declared its action twice, and Mention's Android declared none.
mod scratch;

#[test]
fn the_stacks_bar_takes_the_apps_fab() {
    let root = scratch::fixture("tab-bar-action");
    let app = bloom_native::load(&root).unwrap_or_else(|problems| panic!("{}", problems[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|file| file.text.as_str()).collect();
    // A content the bar draws, never a value: the FAB is built where the bar composes it, so its label follows `label`.
    assert!(text.contains("action = {"), "{text}");
    assert!(text.contains("action = {\n    ComposeFAB(label)"), "{text}");
    // The tabs declared once: the stack's list, and the bar's list as it is (not a list of one list).
    assert!(text.contains("tabs = barTabs("), "{text}");
    assert!(text.contains("BottomBar(barTabs("), "{text}");
    assert!(!text.contains("BottomBar(listOf(barTabs("), "{text}");
}

#[test]
fn the_floating_bar_draws_the_given_action() {
    let path =
        std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/android/so/oxy/bloom/ui");
    let chrome = std::fs::read_to_string(path.join("Chrome.kt")).unwrap();
    let navigation = std::fs::read_to_string(path.join("Navigation.kt")).unwrap();
    assert!(chrome.contains("  action: (@Composable () -> Unit)? = null,\n  modifier: Modifier = Modifier,\n  appearance: BottomBarStyle"), "FloatingBottomBar takes no view");
    // The action is the companion beside the tabs (the toolbar contract §10's one slot), else the app's search.
    assert!(
        chrome.contains("val tabsCompanion: (@Composable () -> Unit)? = action ?: onSearch"),
        "the floating bar does not take the given action as its companion"
    );
    assert!(chrome.contains("{ tabsCompanion() }"), "the floating bar does not draw the given action");
    assert!(!chrome.contains("class BarAction"), "a second description of the bar's action is back");
    assert!(
        navigation.contains("    action = action,\n    appearance = tabBarStyle,"),
        "the stack does not hand its action to the bar"
    );
    // The glass capsule 12 in from the window's sides, as the DOM's (`nodes.css`' `padding: 0 12px`): the same capsule and FAB on both.
    assert!(chrome.contains("  val barInset = 12.dp"), "the glass bar's inset is not the DOM's");
    assert!(
        std::fs::read_to_string(path.join("../../../../../web/src/nodes.css"))
            .unwrap()
            .contains("  padding: 0 12px max(16px, env(safe-area-inset-bottom, 0px));"),
        "the DOM's glass bar is no longer 12 from the window's sides: change Android's with it"
    );
}
