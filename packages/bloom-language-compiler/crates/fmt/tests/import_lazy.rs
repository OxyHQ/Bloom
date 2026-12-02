//! `import lazy { X } from "./X"` keeps its `lazy` through the formatter.

#[test]
fn import_lazy_is_written_back() {
    let source = "import lazy { Panel, Other as Second } from \"./Panel\"\n\npublic struct A: View {\n  var body: some View {\n    Deferred { Panel() } placeholder: { Text(\"…\") }\n  }\n}\n";
    let once = bloom_fmt::format(source, "A.bloom").expect("formats");
    assert!(once.starts_with("import lazy { Panel, Other as Second } from \"./Panel\"\n"), "{once}");
    assert!(once.contains("Deferred { Panel() } placeholder: { Text(\"…\") }"), "{once}");
    assert_eq!(bloom_fmt::format(&once, "A.bloom").expect("formats"), once);
}
