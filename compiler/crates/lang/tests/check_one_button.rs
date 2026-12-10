//! One Button (ADR 0015): a press on a view that paints itself is a button made by hand, a Button given a look of its own is repainted, and a
//! look chosen by `.when(.dark)` is one view per scheme; each is a warning naming the Button configuration (or the token) to use instead.

use bloom_lang::{Options, compile};

fn problems(body: &str) -> Vec<String> {
    let source = format!("public struct Row: View {{\n  var body: some View {{\n    {body}\n  }}\n}}\n");
    let out = compile(&source, "row.bloom", &Options::default());
    out.diagnostics.iter().chain(out.warnings.iter()).map(|d| d.rendered.clone()).collect()
}

#[test]
fn a_press_on_a_view_that_paints_itself_is_a_button_made_by_hand() {
    for body in [
        "VStack { Icon(\"more\") }.padding(.sm).background(.surface).onPress { }",
        "HStack { Text(\"Follow\") }.corner(.full).onPress { }",
        "VStack { Icon(\"more\") }.role(.button).onPress { }",
    ] {
        let found = problems(body);
        assert!(
            found.iter().any(|p| p.contains("a button made by hand") && p.contains("Button(")),
            "{body}: {found:#?}"
        );
    }
    // A row that opens what it shows, unpainted, is content, not a button.
    assert!(!problems("VStack { Text(\"a\") }.onPress { }").iter().any(|p| p.contains("made by hand")));
}

#[test]
fn a_button_with_a_look_of_its_own_is_repainted() {
    for (body, word) in [
        ("Button(\"Go\").background(.surface)", ".style("),
        ("Button(\"Go\").corner(.lg)", ".shape("),
        ("Button(\"Go\").padding(.sm)", ".size("),
    ] {
        let found = problems(body);
        assert!(
            found.iter().any(|p| p.contains("a repainted Button") && p.contains(word)),
            "{body}: {found:#?}"
        );
    }
    assert!(
        !problems("Button(\"Go\").style(.subtle).size(.compact).shape(.squircle)")
            .iter()
            .any(|p| p.contains("repainted"))
    );
}

#[test]
fn a_look_chosen_by_the_scheme_is_warned() {
    let found = problems("Text(\"a\").when(.dark) { v in v.hidden() }");
    assert!(found.iter().any(|p| p.contains("chosen by the scheme")), "{found:#?}");
}
