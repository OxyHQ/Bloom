//! A view never names Bloom's display face: `.font(.display)` is B0509. Bloom's `Text` sets the display face itself, for the
//! titles of the ramp and a heading; an app that wants another face packs it (`bloom.json`'s `app.fonts`).

use bloom_lang::{Options, compile};

fn diagnostics(chain: &str) -> Vec<String> {
    let source = format!(
        "public struct Row: View {{\n  var body: some View {{\n    VStack {{ Text(\"a\"){chain} }}\n  }}\n}}\n"
    );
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
                .any(|p| p.contains("B0509") && p.contains("Bloom's `Text` sets the display face")),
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
