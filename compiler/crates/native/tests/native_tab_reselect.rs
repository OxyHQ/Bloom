//! A tab pressed again on Kotlin, as on the web (`Navigator.scrollToTop()` before `Tab.onReselect`): a page scrolled down goes back to
//! its top, and only a page already at its top runs the screen's reselect (Home's refresh).

#[test]
fn a_tab_pressed_again_scrolls_its_page_to_the_top_before_its_reselect() {
    let root = std::env::temp_dir().join(format!("bloom-native-reselect-{}", std::process::id()));
    let module = root.join("Sources/Tabs");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Tabs\",\n  platforms: [.android(26)],\n  app: App(id: \"org.example.tabs\"),\n  targets: [.module(\"Tabs\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("App.bloom"),
        "public struct App: View {\n  var body: some View {\n    Text(\"Hi\")\n  }\n}\n",
    )
    .expect("source");
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let runtime = bloom_native::android::runtime_sources(&program);
    let _ = std::fs::remove_dir_all(&root);
    let text = |name: &str| {
        runtime
            .iter()
            .find(|file| file.path.ends_with(name))
            .map(|file| file.text.clone())
            .unwrap_or_default()
    };
    let navigation = text("Navigation.kt");
    let views = text("Views.kt");
    let tabs = text("Tabs.kt");
    for want in [
        "LocalTabScroll provides scrolls.getOrPut(route) { TabScrollTargets() }",
        "val again = tab.route == nav.selected && nav.top() == null",
        "again && page != null && !page.atTop() -> reselectScope.launch { page.toTop() }",
        "again && reselect != null -> reselect()",
    ] {
        assert!(navigation.contains(want), "{want}");
    }
    for want in [
        "atTop = { state.firstVisibleItemIndex == 0 && state.firstVisibleItemScrollOffset == 0 }",
        "state.animateScrollToItem(0)",
        "tabScroll.add(target)",
    ] {
        assert!(views.contains(want), "{want}");
    }
    assert!(tabs.contains("class TabScrollTargets") && tabs.contains("val LocalTabScroll"));
    // One request for the tab pressed again and `@Environment(\.scrollToTop)`: the page's list in sight, to its item 0 (its header).
    assert!(tabs.contains("suspend fun toTop(): Boolean"), "TabScrollTargets.toTop");
    assert!(tabs.contains("targets.firstOrNull { it.visible() }"), "the page's list is the first in sight");
    assert!(views.contains("visible = inSight"), "a list kept out of sight says so");
    let modifiers = text("Modifiers.kt");
    assert!(modifiers.contains("val scrollToTop: () -> Boolean"), "Environment.scrollToTop");
    assert!(
        modifiers.contains("if (away) scope.launch { page!!.toTop() }"),
        "the environment's action makes the same request"
    );
}
