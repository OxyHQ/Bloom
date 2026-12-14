//! `Pager($page, count) { index in … }` on the DOM: a page for each index below the count, the closure handed to the runtime's
//! `PagerPages`, which calls it for the pages near the one in front only (a story viewer of fifty people draws three). The children form
//! (`Pager($page) { … }`) is still `Pager`. The count is an `Int`, and the closure takes the index and draws a view or nothing.

use std::path::PathBuf;

use bloom_lang::{Options, compile};

const MANIFEST: &str = r#"let package = Package(
  name: "Bench",
  platforms: [.web],
  targets: [
    .module("People"),
  ]
)
"#;

fn build(name: &str, source: &str) -> bloom_lang::Output {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("dom_pager_pages").join(name);
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in [("Package.bloom", MANIFEST), ("Sources/People/Reel.bloom", source)] {
        let path: PathBuf = root.join(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }
    let path = root.join("Sources/People/Reel.bloom");
    let options = Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    compile(&std::fs::read_to_string(&path).unwrap(), &path.to_string_lossy(), &options)
}

#[test]
fn a_pager_of_a_count_hands_the_runtime_the_closure_of_its_pages() {
    let source = "public struct Reel: View {\n  let people: [String]\n  @State private var page: Int = 0\n\n  func person(_ index: Int) -> View? {\n    if !people[index].isEmpty {\n      Text(people[index])\n    }\n  }\n\n  public var body: some View {\n    Pager($page, people.count) { index in person(index) }\n    .pageTransition(.cube)\n  }\n}\n";
    let out = build("count", source);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    assert!(js.contains("PagerPages([page, setPage] as const, "), "{js}");
    assert!(js.contains("(index: number) => person(index))"), "{js}");
    assert!(js.contains("m$pageTransition(PagerPages("), "{js}");
    assert!(!js.contains("Pager(["), "{js}");
}

#[test]
fn the_children_form_is_still_the_pager_of_its_views() {
    let source = "public struct Reel: View {\n  @State private var page: Int = 0\n  public var body: some View {\n    Pager($page) {\n      Text(\"One\")\n      Text(\"Two\")\n    }\n  }\n}\n";
    let out = build("children", source);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("Pager([page, setPage] as const, Text("), "{}", out.code);
    assert!(!out.code.contains("PagerPages"), "{}", out.code);
}

#[test]
fn the_count_is_a_number_and_the_page_takes_its_index() {
    let source = "public struct Reel: View {\n  @State private var page: Int = 0\n  public var body: some View {\n    Pager($page, \"three\") { index in Text(\"\\(index)\") }\n  }\n}\n";
    let out = build("not_a_count", source);
    assert!(out.diagnostics.iter().any(|d| d.code == "B0201"), "{:#?}", out.diagnostics);
}
