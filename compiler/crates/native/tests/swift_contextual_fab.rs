mod scratch;

#[test]
fn the_bottom_bar_builds_the_action_for_the_selected_route() {
    let package = scratch::fixture("../../lang/tests/fixtures/chrome/fab");
    let app = bloom_native::load(&package).unwrap_or_else(|problems| panic!("{}", problems[0].message));
    let (files, problems) = bloom_native::swift::emit_all(&app);
    assert!(problems.is_empty(), "{problems:?}");
    let view = &files.iter().find(|file| file.text.contains("struct ContextBar:")).unwrap().text;
    for expected in [
        ".action(Group {",
        r#"if selected == "alerts" {"#,
        "BloomUI.FAB(Icon(.check))",
        ".bloomOnPress { markRead() }",
        "BloomUI.FAB(Icon(.add))",
        ".bloomOnPress { create() }",
    ] {
        assert!(view.contains(expected), "{view}");
    }
}
