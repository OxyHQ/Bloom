//! `Embed(x)` given where TS takes a `ReactNode` (Bloom's `GroupedSectionItem`'s `rightElement`,
//! from a `.d.ts`): one React element, never the `Embed` node itself (React cannot draw it:
//! "Objects are not valid as a React child") nor `toElement(Embed(Embed(…)))`. The render test is
//! `test/embed-element-props.test.tsx`.

use std::collections::BTreeMap;
use std::path::Path;

use bloom_lang::{Options, compile};

/// The fixtures' project, with `@/*` the frontend stubs (`stubs/frontend/grouped-row.d.ts`).
fn options() -> Options {
    let mut paths = BTreeMap::new();
    paths.insert("@/*".to_string(), vec!["stubs/frontend/*".to_string()]);
    Options {
        root: Some(Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures")),
        paths,
        dev: false,
        ..Default::default()
    }
}

/// The TS of `body` in a view with `on: Bool` and `n: Int`, beside a Bloom view `Chip`, the
/// `satisfies` checks dropped.
fn emitted(body: &str) -> String {
    let source = format!(
        "import {{ GroupedRow, OpaqueRow, Badge }} from \"@/grouped-row\"
struct Chip: View {{
  let n: Int
  var body: some View {{ Text(\"\\(n)\") }}
}}
public struct Row: View {{
  let on: Bool
  let n: Int
  var body: some View {{
    {body}
  }}
}}
"
    );
    let out = compile(&source, "emit/Row.bloom", &options());
    let rendered: Vec<&str> = out.diagnostics.iter().map(|d| d.rendered.as_str()).collect();
    assert!(out.diagnostics.is_empty(), "{}", rendered.join("\n"));
    let mut code = out.code;
    for host in ["GroupedRow", "OpaqueRow", "Badge"] {
        code = code.replace(&format!(" satisfies ComponentProps<typeof {host}>"), "");
    }
    code
}

#[test]
fn an_embedded_ts_component_is_its_element() {
    for row in ["GroupedRow", "OpaqueRow"] {
        let code = emitted(&format!("{row}(title: \"a\", rightElement: Embed(Badge(count: n)))"));
        assert!(code.contains("rightElement: $jsx(Badge, { count: n })"), "{row}:\n{code}");
        let code = emitted(&format!("{row}(title: \"a\", rightElement: on ? Embed(Badge(count: n)) : none)"));
        assert!(code.contains("rightElement: on ? $jsx(Badge, { count: n }) : undefined"), "{row}:\n{code}");
    }
}

#[test]
fn an_embedded_bloom_view_is_one_to_element() {
    let code = emitted("GroupedRow(title: \"a\", rightElement: Embed(Chip(n: n)))");
    assert!(code.contains("rightElement: toElement(Chip({ n: n }))"), "{code}");
    let code = emitted("GroupedRow(title: \"a\", rightElement: on ? Embed(Chip(n: n)) : none)");
    assert!(code.contains("rightElement: on ? toElement(Chip({ n: n })) : undefined"), "{code}");
    let code = emitted("GroupedRow(title: \"a\", rightElement: on ? (Chip(n: n)) : none)");
    assert!(code.contains("rightElement: on ? (toElement(Chip({ n: n }))) : undefined"), "{code}");
    let code = emitted("GroupedRow(title: \"a\", rightElement: none)");
    assert!(code.contains("rightElement: undefined"), "{code}");
}

/// A static one, built once at module scope, crosses the same way.
#[test]
fn a_static_embed_is_its_element_too() {
    let code = emitted("GroupedRow(title: \"a\", rightElement: Embed(Badge(count: 2)))");
    assert!(!code.contains("Embed(Embed("), "{code}");
    assert!(code.contains("rightElement: $jsx(Badge, { count: 2 })"), "{code}");
    let code = emitted("GroupedRow(title: \"a\", rightElement: on ? Embed(Text(\"x\")) : none)");
    assert!(!code.contains("toElement(Embed("), "{code}");
}

/// In a Bloom tree, `Embed(TSComponent(…))` is one `Embed` of the TS element, never an `Embed` of
/// the component's `Embed` node, which the renderer handed React as a child.
#[test]
fn an_embed_of_a_ts_component_in_a_tree_embeds_its_element() {
    let code =
        emitted("VStack {\n      Embed(Badge(count: n))\n      on ? Embed(Badge(count: n)) : none\n    }");
    assert!(!code.contains("Embed(Embed("), "{code}");
    assert!(code.contains("Embed($jsx(Badge, { count: n }))"), "{code}");
}
