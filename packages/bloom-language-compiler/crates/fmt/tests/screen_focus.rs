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
