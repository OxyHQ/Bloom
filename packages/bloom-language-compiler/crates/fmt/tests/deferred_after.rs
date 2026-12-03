//! `Deferred(after: x) { … } placeholder: { … }` is written back as written: `after:` in the
//! parentheses, the placeholder after the content.

#[test]
fn deferred_after_is_written_back() {
    let source = "import lazy { Panel } from \"./Panel\"\n\npublic struct A: View {\n  var body: some View {\n    Deferred(after: preloadTagField()) { Panel() } placeholder: { Text(\"…\") }\n  }\n}\n";
    let once = bloom_fmt::format(source, "A.bloom").expect("formats");
    assert!(
        once.contains("Deferred(after: preloadTagField()) { Panel() } placeholder: { Text(\"…\") }"),
        "{once}"
    );
    assert_eq!(bloom_fmt::format(&once, "A.bloom").expect("formats"), once);
}
