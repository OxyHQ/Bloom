//! Alia's light is part of the surface it lights: `.aliaLight()` on the Button, the Composer or the card draws it on that surface's own
//! shape, size and press. On an empty layer laid over a control it guesses the shape and drifts from it, and `bloom check` refuses it.

use bloom_lang::{Options, compile};

fn errors(body: &str) -> Vec<String> {
    let source = format!(
        "public struct Lit: View {{\n  @State var draft = \"\"\n  var body: some View {{\n    {body}\n  }}\n}}\n"
    );
    let out = compile(&source, "lit.bloom", &Options::default());
    out.diagnostics.iter().map(|d| d.rendered.clone()).collect()
}

#[test]
fn a_light_on_an_empty_layer_is_refused() {
    for body in [
        "ZStack { VStack {}.frame(width: .full, height: .full).aliaLight(.full) }",
        "ZStack { ZStack {}.frame(maxWidth: .full, maxHeight: .full).aliaLight() }",
        "ZStack { HStack {}.frame(width: .full).aliaLight(.xl, true) }",
        "ZStack { VStack {}.frame(width: .full, height: .full).corner(.full).aliaVoice(-1.0, true, \"alia\") }",
    ] {
        let found = errors(body);
        assert!(
            found
                .iter()
                .any(|p| p.contains("Alia's light on an empty layer") && p.contains("the surface itself")),
            "{body}: {found:#?}"
        );
    }
}

#[test]
fn a_light_on_the_surface_itself_is_the_way() {
    for body in [
        "Button(\"Ask Alia\").style(.glass).onPress { }.aliaLight(.full, true)",
        "Button(\"Ask Alia\").style(.glass).onPress { }.aliaVoice(-1.0, true, \"alia\")",
        "Composer($draft, { layout: \"pill\", expandOnFocus: true }).aliaLight()",
        "VStack { Text(\"Card\") }.padding(.md).corner(.xl).background(.card).aliaLight(.xl)",
    ] {
        let found = errors(body);
        assert!(!found.iter().any(|p| p.contains("empty layer")), "{body}: {found:#?}");
    }
}
