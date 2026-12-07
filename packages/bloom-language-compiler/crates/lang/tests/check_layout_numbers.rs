//! A view is placed by its stack and its container, never by a number of its own: `.margin`, `.offset`, `.position` and `.zIndex`
//! are a warning (B0508) that names what to use instead; `spacing:` and `.padding` are not.

use bloom_lang::{Options, compile};

fn diagnostics(chain: &str) -> Vec<String> {
    let source = format!(
        "public struct Row: View {{\n  var body: some View {{\n    VStack {{ Text(\"a\"){chain} }}\n  }}\n}}\n"
    );
    let out = compile(&source, "row.bloom", &Options::default());
    out.diagnostics.iter().chain(out.warnings.iter()).map(|d| d.rendered.clone()).collect()
}

#[test]
fn a_margin_an_offset_a_position_and_a_z_index_are_warned() {
    for chain in
        [".margin(.top, .md)", ".offset(x: 4.0)", ".position({ top: \"none\" })", ".zIndex(.floating)"]
    {
        let problems = diagnostics(chain);
        assert!(
            problems
                .iter()
                .any(|p| p.contains("B0508") && p.contains("places a view by a number of its own")),
            "{chain}: {problems:#?}"
        );
    }
}

#[test]
fn spacing_and_padding_are_the_layout() {
    let problems = diagnostics(".padding(.horizontal, .lg)");
    assert!(problems.is_empty(), "{problems:#?}");
}
