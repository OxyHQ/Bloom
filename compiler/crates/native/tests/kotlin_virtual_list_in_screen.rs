//! A `VirtualList` inside a view that scrolls (a screen's stack: the screen is a scroller). A lazy list is
//! given no height there, and Compose throws (`Vertically scrollable component was measured with an
//! infinity maximum height constraints`). The runtime's list is lazy only where it has a height and is
//! as long as its rows where it does not. Compose is not run here (no device): the source is held to
//! the rule, and the generated project compiles with Gradle.

fn runtime(file: &str) -> String {
    let path = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../../../runtime/android/so/oxy/bloom/ui")
        .join(file);
    std::fs::read_to_string(&path).unwrap_or_else(|e| panic!("{}: {e}", path.display()))
}

#[test]
fn a_virtual_list_is_lazy_only_where_it_has_a_height() {
    let views = runtime("Views.kt");
    // `VirtualList` keys its rows (`KeyedRow`) and hands them to `IdentifiedVirtualList`, which chooses the list.
    let list =
        views.split("fun <T : Identifiable> IdentifiedVirtualList(").nth(1).expect("IdentifiedVirtualList");
    let dispatch = list.split("private fun <T : Identifiable> InlineVirtualList").next().unwrap();
    assert!(dispatch.contains("BoxWithConstraints(modifier)"), "{dispatch}");
    assert!(dispatch.contains("if (constraints.hasBoundedHeight)"), "{dispatch}");
    assert!(dispatch.contains("LazyVirtualList(") && dispatch.contains("InlineVirtualList("), "{dispatch}");
    // The only LazyColumn is the bounded one's.
    let lazy = views.split("private fun <T : Identifiable> LazyVirtualList").nth(1).expect("LazyVirtualList");
    assert!(lazy.contains("LazyColumn("), "the lazy list lost its LazyColumn");
    let inline = views
        .split("private fun <T : Identifiable> InlineVirtualList")
        .nth(1)
        .unwrap()
        .split("private fun <T : Identifiable> LazyVirtualList")
        .next()
        .unwrap();
    assert!(!inline.contains("LazyColumn") && inline.contains("items.forEachIndexed"), "{inline}");
}
