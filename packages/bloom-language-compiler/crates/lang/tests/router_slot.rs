//! `Slot()`: where a layout draws the route below it, with no navigator of its own, the language
//! router's `<Slot />` (expo-router's, a deck panel's own on the web).

use bloom_lang::{Options, compile};

fn rendered(output: &bloom_lang::Output) -> String {
    output.diagnostics.iter().map(|d| d.rendered.as_str()).collect::<Vec<_>>().join("\n")
}

#[test]
fn a_slot_takes_no_arguments() {
    for call in ["Slot(\"main\")", "Slot(name: \"main\")", "Slot { Text(\"x\") }"] {
        let source = format!("public struct L: Layout {{\n  var body: some View {{\n    {call}\n  }}\n}}\n");
        let out = compile(&source, "L.bloom", &Options::default());
        assert!(out.diagnostics.iter().any(|d| d.code == "B0207"), "{call}:\n{}", rendered(&out));
    }
}
