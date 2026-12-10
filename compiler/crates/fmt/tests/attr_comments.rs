//! A comment inside an attribute's arguments (`@Query(\n  // why\n  key: k)`) is written once, with
//! the attribute, on every run: it was led again by the next element each time.

#[test]
fn a_comment_in_an_attribute_is_written_once() {
    let source = "public struct A: View {\n  let id: String\n  @Query(\n    // Whom the viewer follows.\n    key: [\"following\", id]\n  ) var profiles: [String] = { signal in\n    // fetched once\n    []\n  }\n  var body: some View {\n    Text(id)\n  }\n}\n";
    let once = bloom_fmt::format(source, "A.bloom").expect("formats");
    assert_eq!(once.matches("Whom the viewer follows").count(), 1, "{once}");
    assert_eq!(once.matches("fetched once").count(), 1, "{once}");
    let twice = bloom_fmt::format(&once, "A.bloom").expect("formats");
    assert_eq!(twice, once);
}
