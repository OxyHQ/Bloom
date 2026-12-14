//! `.onScreenFocus { }` / `.onScreenBlur { }` are written back as they were, on every run.

#[test]
fn focus_effects_are_kept_as_written() {
    let source = "public struct FeedScreen: View {\n  @State var visible = false\n  var body: some View {\n    Text(visible ? \"on\" : \"off\")\n      .onScreenFocus {\n        visible = true\n      }\n      .onScreenBlur {\n        visible = false\n      }\n  }\n}\n";
    let once = bloom_fmt::format(source, "FeedScreen.bloom").expect("formats");
    assert_eq!(once.matches(".onScreenFocus {").count(), 1, "{once}");
    assert_eq!(once.matches(".onScreenBlur {").count(), 1, "{once}");
    let twice = bloom_fmt::format(&once, "FeedScreen.bloom").expect("formats");
    assert_eq!(twice, once);
}

/// `.onScreenFocus(initial: false) { }` keeps its argument: dropped, the body would run at the screen's first appearance too.
#[test]
fn focus_again_keeps_initial() {
    let source = "public struct FeedScreen: View {\n  @State var returns = 0\n  var body: some View {\n    Text(\"\\(returns)\")\n      .onScreenFocus(initial: false) {\n        returns += 1\n      }\n  }\n}\n";
    let once = bloom_fmt::format(source, "FeedScreen.bloom").expect("formats");
    assert_eq!(once.matches(".onScreenFocus(initial: false) {").count(), 1, "{once}");
    let twice = bloom_fmt::format(&once, "FeedScreen.bloom").expect("formats");
    assert_eq!(twice, once);
}
