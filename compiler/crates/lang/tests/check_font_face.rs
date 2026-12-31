//! A view never names Bloom's display face: `.font(.display)` is B0510. Bloom's `Text` sets the display face itself, for the
//! titles of the ramp and a heading; an app that wants another face packs it (`bloom.json`'s `app.fonts`).

use bloom_lang::{Options, compile};

fn diagnostics(chain: &str) -> Vec<String> {
    view_diagnostics(&format!("Text(\"a\"){chain}"))
}

fn view_diagnostics(view: &str) -> Vec<String> {
    let source =
        format!("public struct Row: View {{\n  var body: some View {{\n    VStack {{ {view} }}\n  }}\n}}\n");
    let out = compile(&source, "row.bloom", &Options::default());
    out.diagnostics.iter().chain(out.warnings.iter()).map(|d| d.rendered.clone()).collect()
}

#[test]
fn the_display_face_named_by_hand_is_an_error() {
    for chain in [".font(.display)", ".font(\"36\").font(\"display\")"] {
        let problems = diagnostics(chain);
        assert!(
            problems
                .iter()
                .any(|p| p.contains("B0510") && p.contains("Bloom's `Text` sets the display face")),
            "{chain}: {problems:#?}"
        );
    }
}

#[test]
fn a_title_step_a_heading_and_code_s_face_are_not() {
    for chain in [".font(.title1)", ".font(\"18\").headingLevel(2)", ".font(.mono)", ".font(.md)"] {
        let problems = diagnostics(chain);
        assert!(problems.is_empty(), "{chain}: {problems:#?}");
    }
}

/// The handwritten face (`hand`) is a face a view names, as code's is: on a text, and on a run of one.
#[test]
fn the_hand_face_is_named_by_a_view() {
    for view in [
        "Text(\"now on TV\").font(.hand)",
        "Text(\"now on TV\").font(\"hand\").weight(.bold)",
        "Text(Text(\"Oxy, \"), Text(\"now on TV\").font(.hand))",
    ] {
        let problems = view_diagnostics(view);
        assert!(problems.is_empty(), "{view}: {problems:#?}");
    }
}
