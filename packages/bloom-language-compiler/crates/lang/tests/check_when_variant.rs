//! `.when(c) { v in … }`: `v` is the view the variant is on, so the variant's modifiers are
//! checked as the chain's own: their tokens are read (`.half`, `"384"`) and a value a token
//! parameter refuses outside a variant is refused inside one too.

use bloom_lang::{Options, compile};

fn diagnostics(chain: &str) -> Vec<String> {
    let source = format!("pub view Row(on: Bool) {{\n  body {{\n    Text(\"a\"){chain}\n  }}\n}}\n");
    let out = compile(&source, "row.bloom", &Options::default());
    out.diagnostics.iter().map(|d| d.rendered.clone()).collect()
}

#[test]
fn a_variants_modifiers_read_their_tokens() {
    let problems = diagnostics(".when(on) { v in v.opacity(.half).frame(minHeight: \"384\") }");
    assert!(problems.is_empty(), "{problems:#?}");
}

#[test]
fn a_variant_refuses_what_the_chain_refuses() {
    let outside = diagnostics(".padding(4)");
    let inside = diagnostics(".when(on) { v in v.padding(4) }");
    assert!(!outside.is_empty(), "the chain refuses a bare number");
    let code = |p: &[String]| p.first().and_then(|d| d.split(']').next().map(String::from));
    assert_eq!(code(&inside), code(&outside), "{inside:#?}");
}
