//! A toolbar's islands have one height on Android (`docs/toolbar-contract.md` §7): a button alone and a `ButtonGroup`'s island are both
//! `chromeControl` high, the group draws no room of its own around its buttons, and a button is the same `ChromeButton` alone or grouped.
//! (Mention Home's notifications in a one-button group stood taller than the glass circles beside it on the web: the group had a height of
//! its own.)

use std::path::Path;

fn chrome() -> String {
    std::fs::read_to_string(
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/android/so/oxy/bloom/ui/Chrome.kt"),
    )
    .unwrap()
}

/// The text of `<signature>` up to the next top-level declaration.
fn function<'a>(text: &'a str, signature: &str) -> &'a str {
    let start = text.find(signature).unwrap_or_else(|| panic!("no `{signature}`"));
    let rest = &text[start..];
    let end = ["\nfun ", "\ninternal fun ", "\nprivate fun ", "\n@Composable"]
        .iter()
        .filter_map(|n| rest[signature.len()..].find(n).map(|i| i + signature.len()))
        .min()
        .unwrap_or(rest.len());
    &rest[..end]
}

#[test]
fn a_group_is_exactly_as_high_as_a_button_alone() {
    let text = chrome();
    let group = function(&text, "fun ButtonGroup(");
    assert!(
        group.contains("modifier.height(chromeControl).bloomGlass("),
        "the island is not the buttons' control size:\n{group}"
    );
    for own in [".padding(", "36.dp", "ChromeMetrics.control"] {
        assert!(!group.contains(own), "the group sizes itself (`{own}`):\n{group}");
    }
    let button = function(&text, "internal fun ChromeButton(");
    assert!(
        button.contains("val control = chromeControl"),
        "a button's side is not the control size where it stands:\n{button}"
    );
    assert!(button.contains("val side = control.roundToPx()"), "{button}");
    assert!(!button.contains("m.control"), "a button has a side of its own besides chromeControl:\n{button}");
}

#[test]
fn the_control_size_is_the_regular_buttons_and_md_in_a_search_plate() {
    // A group's island and a toolbar's button stand as high as a regular Button (one table, `buttonRung`): Edit Profile and the group
    // beside it on Mention's profile were 44 and 36 on Android.
    let text = chrome();
    let at = text.find("internal val chromeControl: Dp").expect("chromeControl");
    let body: String = text[at..].lines().take(3).collect::<Vec<_>>().join("\n");
    assert!(body.contains("if (LocalBottomToolbarSearchControls.current) Space._36 else buttonRung(ButtonSize.regular).first"), "{body}");
}

#[test]
fn a_quiet_button_in_a_toolbar_or_a_group_is_one_component() {
    // A Button in a group, and a quiet one alone in a floating toolbar, are the same ChromeButton; a prominent one in a toolbar keeps its
    // tint on the one glass base, as on the web (`top-toolbar.ts`'s islands).
    let views = std::fs::read_to_string(
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/android/so/oxy/bloom/ui/Views.kt"),
    )
    .unwrap();
    assert!(
        views.contains("if (LocalButtonGroup.current || (LocalTopToolbarControls.current && !prominent)) {\n    ChromeButton(content, press, named, pressed = pressed, decoration = decoration)"),
        "a quiet Button alone in a toolbar and a Button in a group are not the same ChromeButton"
    );
    assert!(
        views.contains("val prominent = ((style == ButtonStyle.solid || style == ButtonStyle.glassProminent) && tint != Tone.neutral) || colors != null || inverted"),
        "a prominent Button in a toolbar loses its tint"
    );
}
