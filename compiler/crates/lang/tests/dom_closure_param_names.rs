//! A closure's parameters on the DOM: each emitted parameter has a name of its own, so the module parses.
//! `.onChange(of: id) { _, _ in … }` was `(_: string, _: string) =>`, "Duplicate parameter name not allowed in this
//! context": Mention's watch page failed to load and its hot update could not be applied.

use bloom_lang::{Options, Platform, compile};

fn web(source: &str) -> bloom_lang::Output {
    let options = Options { platform: Some(Platform::Web), ..Options::default() };
    compile(source, "dup.bloom", &options)
}

#[test]
fn on_change_with_two_wildcards_names_each_parameter() {
    let out = web(
        "public struct Row: View {\n  let id: String\n  func publish() {}\n  var body: some View {\n    Text(id)\n    .onChange(of: id) { _, _ in publish() }\n  }\n}\n",
    );
    assert!(
        out.diagnostics.is_empty(),
        "{:#?}",
        out.diagnostics.iter().map(|d| &d.rendered).collect::<Vec<_>>()
    );
    assert!(!out.code.contains("(_: string, _: string)"), "{}", out.code);
    assert!(out.code.contains("(_: string, _1: string) =>"), "{}", out.code);
}

#[test]
fn a_closure_with_two_wildcards_names_each_parameter() {
    let out = web(
        "func pairs(_ f: (Int, Int) -> Int) -> Int { f(1, 2) }\n\npub view Row(on: Bool) {\n  body {\n    Text(\"\\(pairs { _, _ in 3 })\")\n  }\n}\n",
    );
    assert!(
        out.diagnostics.is_empty(),
        "{:#?}",
        out.diagnostics.iter().map(|d| &d.rendered).collect::<Vec<_>>()
    );
    assert!(out.code.contains("(_: number, _1: number) => 3"), "{}", out.code);
}

/// The implicit row index must not shadow the helper that translates a failed JS lookup to none.
#[test]
fn lookup_in_a_row_uses_the_index_of_the_match_not_the_loop_position() {
    let out = web(r#"public struct Picks: View {
  let album: [String]
  let picks: [String]
  var body: some View {
    VStack {
      for key in album {
        let position = picks.firstIndex(where: { art in art == key }) ?? -1
        Text(String(position)).id(key)
      }
    }
  }
}
"#);
    assert!(
        out.diagnostics.is_empty(),
        "{:#?}",
        out.diagnostics.iter().map(|d| &d.rendered).collect::<Vec<_>>()
    );
    assert!(out.code.contains("$optionalIndex(props.picks.findIndex("), "{}", out.code);
    assert!(!out.code.contains("$index(props.picks"), "{}", out.code);
}
