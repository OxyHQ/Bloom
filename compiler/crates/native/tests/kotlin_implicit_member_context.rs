//! An implicit member takes its type from where it goes, through a ternary, `??`, parentheses and an `if` expression, as Swift's
//! contextual type does: `Button(…).tint(mine ? .inverse : .accent)` named `Tone.inverse`, which no `Tone` has, and kotlinc failed
//! Mention's and Gemies' Android builds (`Unresolved reference 'inverse'`). A Button's tint chosen as a value is the runtime's
//! `ButtonTint`, whose cases are the spec's `buttonTint`. The golden (`tests/golden/implicit_member_context.kt`) is compiled with
//! kotlinc by `scripts/compile-goldens.sh`.

use std::path::Path;

fn read(relative: &str) -> String {
    let path = Path::new(env!("CARGO_MANIFEST_DIR")).join(relative);
    std::fs::read_to_string(&path).unwrap_or_else(|e| panic!("{}: {e}", path.display()))
}

#[test]
fn a_tint_that_may_invert_is_a_button_tint_in_every_form() {
    let kt = read("tests/golden/implicit_member_context.kt");
    assert!(!kt.contains("Tone.inverse"), "no Tone is `inverse`:\n{kt}");
    for button in ["Call", "Email", "Text", "Video", "Share", "Go"] {
        let line = kt
            .lines()
            .find(|l| l.contains(&format!("Button(\"{button}\"")))
            .unwrap_or_else(|| panic!("{button}:\n{kt}"));
        assert!(line.contains(".inverted, tint = ") && line.contains(".tone)"), "{line}");
    }
    assert!(kt.contains("Button(\"Save\", tint = Tone.success)"), "a written tone stays a Tone:\n{kt}");
    assert!(
        kt.contains("Text(\"Seen\", foreground = (if (mine) Colors.muted else Colors.foreground))"),
        "an `if` expression's tokens are the parameter's:\n{kt}"
    );
}

#[test]
fn the_runtimes_button_tint_has_the_specs_cases() {
    // The spec's token set, one file of its own (compiler/spec/enums).
    let spec = read("../../spec/enums/buttonTint.json");
    let list = spec
        .split_once('[')
        .and_then(|(_, rest)| rest.split_once(']'))
        .map(|(list, _)| list)
        .expect("the spec's buttonTint");
    let cases: Vec<&str> =
        list.split(',').map(|c| c.trim().trim_matches('"')).filter(|c| !c.is_empty()).collect();
    let tokens = read("../../../runtime/android/so/oxy/bloom/ui/Tokens.kt");
    let body = tokens
        .split_once("enum class ButtonTint(")
        .and_then(|(_, rest)| rest.split_once("{\n"))
        .and_then(|(_, rest)| rest.split_once("\n}"))
        .map(|(body, _)| body)
        .expect("ButtonTint in Tokens.kt");
    let runtime: Vec<&str> =
        body.lines().filter_map(|l| l.trim().split_once('(').map(|(name, _)| name)).collect();
    assert_eq!(runtime, cases);
}
