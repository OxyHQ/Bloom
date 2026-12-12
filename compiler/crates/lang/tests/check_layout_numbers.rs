//! A view is placed by its stack and its container, never by a number of its own: `.margin`, `.offset`, `.position` and `.zIndex`
//! are a warning (B0508) that names what to use instead; `spacing:` and `.padding` are not. A padding, a gap, an inset or a corner
//! takes a step of the one scale: a number between two steps is B0511, which names the nearest one.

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

fn fixes(chain: &str) -> Vec<(String, String)> {
    let source = format!(
        "public struct Row: View {{\n  var body: some View {{\n    VStack {{ Text(\"a\"){chain} }}\n  }}\n}}\n"
    );
    let out = compile(&source, "row.bloom", &Options::default());
    out.diagnostics
        .iter()
        .chain(out.warnings.iter())
        .filter_map(|d| d.fix.clone().map(|(_, text)| (d.code.to_string(), text)))
        .collect()
}

#[test]
fn a_number_between_the_steps_names_the_nearest_step_and_rewrites_to_it() {
    for (chain, code, step) in [
        (".padding(.horizontal, \"6\")", "B0511", ".xsPlus"),
        (".padding(.vertical, \"13\")", "B0511", ".mdPlus"),
        (".padding(.top, \"-10\")", "B0511", "\"-smPlus\""),
        (".padding(.bottom, \"64\")", "B0511", ".xxxxxl"),
        // Halfway between two steps, the larger.
        (".padding(.all, \"3\")", "B0511", ".xs"),
        (".corner(\"15\")", "B0511", ".lg"),
        (".padding(12)", "B0502", ".md"),
    ] {
        let found = fixes(chain);
        assert!(found.contains(&(code.to_string(), step.to_string())), "{chain}: {found:#?}");
    }
}

#[test]
fn a_step_a_computed_number_and_a_size_are_not_reported() {
    for chain in [
        ".padding(.horizontal, .xsPlus)",
        ".padding(.vertical, \"mdPlus\")",
        ".corner(.smPlus)",
        ".frame(width: \"320\")",
        ".padding(.leading, 2.0 * 16.0)",
    ] {
        let problems = diagnostics(chain);
        assert!(
            problems.iter().all(|p| !p.contains("B0511") && !p.contains("B0502")),
            "{chain}: {problems:#?}"
        );
    }
}
