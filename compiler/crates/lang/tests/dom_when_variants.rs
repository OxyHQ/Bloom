//! `.when(c) { v in v… }` in a web build: the DOM's recorder has a method for each modifier of the spec's list
//! (`variants.modifiers`, `runtime/web/src/variants.ts`), so a variant compiles to calls it has, and what it cannot
//! record is refused at compile time (B0960), never a `v.font is not a function` on the page.

use bloom_lang::{Options, Platform, compile};

fn web(chain: &str) -> bloom_lang::Output {
    let source =
        format!("pub view Row(on: Bool) {{\n  body {{\n    VStack {{ Text(\"a\") }}{chain}\n  }}\n}}\n");
    let options = Options { platform: Some(Platform::Web), ..Options::default() };
    compile(&source, "row.bloom", &options)
}

fn refused(out: &bloom_lang::Output) -> Vec<String> {
    out.diagnostics.iter().filter(|d| d.code == "B0960").map(|d| d.rendered.clone()).collect()
}

/// A call of each modifier of the spec's list, as an app writes it in a variant.
const SAMPLES: &[(&str, &str)] = &[
    ("padding", "v.padding(.horizontal, .lg)"),
    ("frame", "v.frame(width: \"260\")"),
    ("background", "v.background(.muted)"),
    ("border", "v.border(.border)"),
    ("ring", "v.ring(.primary, .thick)"),
    ("corner", "v.corner(.lg)"),
    ("opacity", "v.opacity(.half)"),
    ("shadow", "v.shadow(.m)"),
    ("foreground", "v.foreground(.muted)"),
    ("font", "v.font(\"48\")"),
    ("weight", "v.weight(.semibold)"),
    ("leading", "v.leading(\"48px\")"),
    ("spacing", "v.spacing(.md)"),
    ("horizontalSpacing", "v.horizontalSpacing(.md)"),
    ("verticalSpacing", "v.verticalSpacing(.md)"),
    ("childSpacing", "v.childSpacing(.horizontal, .md)"),
    ("align", "v.align(.center)"),
    ("justify", "v.justify(.between)"),
    ("wrap", "v.wrap()"),
    ("axis", "v.axis(.horizontal)"),
    ("grow", "v.grow()"),
    ("shrink", "v.shrink(.never)"),
    ("alignSelf", "v.alignSelf(.center)"),
    ("position", "v.position(top: .md)"),
    ("zIndex", "v.zIndex(.raised)"),
    ("hidden", "v.hidden()"),
    ("basis", "v.basis(.full)"),
    ("flex", "v.flex(\"1\")"),
    ("margin", "v.margin(.top, .md)"),
    ("allowsHitTesting", "v.allowsHitTesting(false)"),
    ("scale", "v.scale(.swell)"),
    ("offset", "v.offset(x: .xs, y: .xs)"),
    ("rotation", "v.rotation(.quarter)"),
    ("when", "v.when(on) { w in w.opacity(.half) }"),
];

/// The two the DOM draws on no chain either (`.shadow`, `.childSpacing`): refused outside a variant too.
const NOT_DRAWN: &[&str] = &["shadow", "childSpacing"];

#[test]
fn each_modifier_of_the_list_is_one_the_samples_name() {
    let mut named: Vec<&str> = SAMPLES.iter().map(|(name, _)| *name).collect();
    let mut listed = bloom_language_compiler::spec::VARIANT_MODIFIERS.to_vec();
    named.sort_unstable();
    listed.sort_unstable();
    assert_eq!(named, listed);
}

#[test]
fn a_breakpoint_variant_compiles_every_modifier_the_dom_draws_to_its_recorder() {
    for (name, call) in SAMPLES {
        let out = web(&format!(".when(.md) {{ v in {call} }}"));
        let problems = refused(&out);
        if NOT_DRAWN.contains(name) {
            assert!(!problems.is_empty(), ".{name}: refused on the web\n{}", out.code);
            continue;
        }
        assert!(problems.is_empty(), ".{name}: {problems:#?}");
        let others: Vec<&str> = out
            .diagnostics
            .iter()
            .filter(|d| d.severity == bloom_lang::diagnostic::Severity::Error)
            .map(|d| d.rendered.as_str())
            .collect();
        assert!(others.is_empty(), ".{name}: {others:#?}");
        assert!(out.code.contains(&format!("v.{name}(")), ".{name}: {}", out.code);
    }
}

#[test]
fn the_welcome_headline_records_its_size_and_line_height() {
    let out = web(".font(\"36\").leading(\"40px\").when(.md) { v in v.font(\"48\").leading(\"48px\") }");
    assert!(refused(&out).is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("\"md\", (v) => v.font(\"48\").leading(\"48px\"))"), "{}", out.code);
}

#[test]
fn a_variant_inside_a_variant_records_into_the_same_recorder() {
    let out = web(".when(.md) { v in v.when(on) { w in w.opacity(.half) } }");
    assert!(refused(&out).is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("w.opacity(\"half\")"), "{}", out.code);
    assert!(!out.code.contains("m$opacity(w"), "{}", out.code);
}

#[test]
fn a_live_condition_inside_a_variant_is_refused() {
    let out = web(".when(.md) { v in v.when(.hovered) { w in w.opacity(.half) } }");
    let problems = refused(&out);
    assert!(
        problems.iter().any(|p| p.contains("`.when(.hovered)` inside a `.when(…)` variant")),
        "{problems:#?}"
    );
}

#[test]
fn the_dom_does_not_record_an_unreachable_platform_branch() {
    for platform in ["native", "ios", "android"] {
        let out = web(&format!(r#".when("{platform}") {{ v in v.screenScroll(.content) }}.padding(.sm)"#));
        assert!(refused(&out).is_empty(), "{platform}: {:?}", refused(&out));
        assert!(!out.code.contains("screenScroll"));
    }
    let out = web(r#".when("web") { v in v.screenScroll(.content) }"#);
    assert!(!refused(&out).is_empty());
}

#[test]
fn content_scroll_is_a_screen_option_on_the_dom() {
    let out = web(".screenScroll(.content)");
    assert!(refused(&out).is_empty());
    assert!(out.code.contains("m$screenScroll"), "{}", out.code);
}

#[test]
fn a_modifier_the_recorder_does_not_have_is_refused() {
    // A condition the view settles lets the chain take more (`variants.held`); the DOM's recorder records the list only.
    let out = web(".when(on) { v in v.accessibilityHidden() }");
    let problems = refused(&out);
    assert!(
        problems.iter().any(|p| p.contains("`.accessibilityHidden` in a `.when(…)` variant")),
        "{problems:#?}\n{}",
        out.code
    );
}

#[test]
fn the_runtime_leaves_out_the_same_modifiers() {
    let runtime =
        std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/../../../runtime/web/src/variants.ts"))
            .expect("the DOM's variants");
    let mut not_drawn: Vec<&str> =
        runtime.split("notDrawn('").skip(1).filter_map(|rest| rest.split('\'').next()).collect();
    not_drawn.sort_unstable();
    let mut expected = NOT_DRAWN.to_vec();
    expected.sort_unstable();
    assert_eq!(not_drawn, expected);
}
