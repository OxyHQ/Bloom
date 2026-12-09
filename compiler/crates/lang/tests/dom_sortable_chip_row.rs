//! `SortableChipRow` on the DOM renderer: its chips are `SortableChip`s, `.onReorder { keys in … }` hands the chips' keys as
//! `[String]` (a Bloom list, its methods Bloom's) and `.onDragChange { dragging in … }` a `Bool`.

use bloom_lang::{Options, compile};

fn dom() -> Options {
    Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() }
}

#[test]
fn a_row_of_links_reorders_by_its_keys() {
    let source = r#"public struct Link: Equatable {
  public let id: String
  public let title: String
}

public struct Links: View {
  @State private var links: [Link] = []
  @State private var dragging = false

  public var body: some View {
    SortableChipRow(..links.map { link in SortableChip(link.id, link.title, Chip(link.title)) })
      .onReorder { keys in
        links = keys.compactMap { key in links.first { $0.id == key } }
      }
      .onDragChange { on in dragging = on }
      .trailing(Button(Text("Add")))
      .label("Links")
  }
}
"#;
    let out = compile(source, "Links.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("SortableChipRow("), "{}", out.code);
    assert!(out.code.contains("SortableChip("), "{}", out.code);
    assert!(out.code.contains("m$onReorder("), "{}", out.code);
    assert!(out.code.contains("m$onDragChange("), "{}", out.code);
    assert!(out.code.contains("m$trailing("), "{}", out.code);
}

#[test]
fn a_drag_change_is_a_bool() {
    let source = r#"public struct Links: View {
  @State private var count = 0

  public var body: some View {
    SortableChipRow(SortableChip("a", "A", Chip("A")))
      .onDragChange { on in count = on }
  }
}
"#;
    let out = compile(source, "Links.bloom", &dom());
    assert!(!out.diagnostics.is_empty(), "a Bool is not an Int: {}", out.code);
}
