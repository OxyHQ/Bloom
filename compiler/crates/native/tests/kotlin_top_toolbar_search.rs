use std::path::Path;

#[test]
fn top_toolbar_keeps_conditional_leading_content_and_a_bound_search_slot() {
    let package = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/top-toolbar-search");
    let app = bloom_native::load(&package).unwrap_or_else(|e| panic!("{}", e[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let file = &files.iter().find(|f| f.text.contains("fun Find(")).unwrap().text;
    assert!(file.contains("TopToolbar(title = \"Agents\", leading = {"), "{file}");
    // The conditional leading item appears and leaves with its context (`ToolbarItemPresence`, the toolbar contract §2).
    assert!(file.contains("so.oxy.bloom.ui.ToolbarItemPresence(visible = showMenu) {"), "{file}");
    assert!(file.contains("search = {"), "{file}");
    assert!(
        file.contains(
            "Search(Binding({ query }, { query = it }), collapsible = true, placeholder = \"Find\")"
        ),
        "{file}"
    );
}

#[test]
fn a_dynamic_bar_action_uses_the_public_fab_and_receives_the_branch_callback() {
    let package = Path::new(env!("CARGO_MANIFEST_DIR")).join("../lang/tests/fixtures/chrome/fab");
    let app = bloom_native::load(&package).unwrap_or_else(|e| panic!("{}", e[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let file = &files.iter().find(|f| f.text.contains("fun ContextBar(")).unwrap().text;
    assert!(file.contains("action = {"), "{file}");
    assert!(file.contains(r#"if (selected.value == "alerts")"#), "{file}");
    assert!(file.contains(r#"FAB(label = "Mark read", onPress = { markRead() }"#), "{file}");
    assert!(file.contains(r#"FAB(label = "Create", onPress = { create() }"#), "{file}");
    assert_eq!(file.matches("BottomBar(").count(), 1);
}
