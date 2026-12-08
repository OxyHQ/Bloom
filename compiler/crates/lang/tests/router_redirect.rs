//! `Redirect(to: href)`: a view that draws nothing and, when it appears, replaces the route on
//! screen with `href`, the language router's `<Redirect href>` (expo-router's, a deck panel's own
//! on the web).

use bloom_lang::{Options, compile};

fn rendered(output: &bloom_lang::Output) -> String {
    output.diagnostics.iter().map(|d| d.rendered.as_str()).collect::<Vec<_>>().join("\n")
}

#[test]
fn a_redirect_takes_one_path_labelled_to() {
    for call in ["Redirect(\"/login\")", "Redirect(href: \"/login\")", "Redirect(to: \"/a\", replace: true)"]
    {
        let source = format!("public struct Gate: View {{\n  var body: some View {{\n    {call}\n  }}\n}}\n");
        let out = compile(&source, "Gate.bloom", &Options::default());
        assert!(out.diagnostics.iter().any(|d| d.code == "B0207"), "{call}:\n{}", rendered(&out));
    }
    let source = "public struct Gate: View {\n  var body: some View {\n    Redirect(to: 42)\n  }\n}\n";
    let out = compile(source, "Gate.bloom", &Options::default());
    assert!(!out.diagnostics.is_empty(), "an Int as the path:\n{}", out.code);
}
