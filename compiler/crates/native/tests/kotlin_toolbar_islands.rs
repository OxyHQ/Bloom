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
        button.contains("val control = toolbarControl(joined)"),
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
    let body = text[at..].split("\n}").next().unwrap();
    assert!(body.contains("@Composable get() = toolbarControl()"), "{body}");
    assert!(
        body.contains("LocalBottomToolbarSearchControls.current -> buttonRung(ButtonSize.md).first"),
        "{body}"
    );
    assert!(body.contains("LocalFloatingBottomToolbarInput.current -> dockControlEdge.dp"), "{body}");
    assert!(body.contains("joined -> dockActionEdge.dp"), "{body}");
    assert!(body.contains("else -> ChromeMetrics.control"), "{body}");
    assert!(text.contains("if (adaptiveTouch) touchTarget else buttonRung(ButtonSize.regular).first"));
    assert!(text.contains("if (adaptiveTouch) islandEdge else outerDiscEdge"));
    assert!(text.contains("topToolbarTop + control + topToolbarGap"));
    assert!(text.contains("val touchTarget = 48.dp"));
}

#[test]
fn the_tab_rail_reserves_the_scaled_line_and_the_folded_targets() {
    let text = chrome();
    for part in [
        "if (adaptiveTouch) touchTarget else foldedBarHeight",
        "navWidth - m.touchTarget * items.size - m.rowPad * 2",
        "if (bare || touch) m.bareIcon else m.tabIcon",
        "if (touch) 11.sp else m.tabLabel.sp",
        "with(LocalDensity.current) { labelLine.toDp() }",
    ] {
        assert!(text.contains(part), "{part} missing in Chrome.kt");
    }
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
        views.contains("if (LocalButtonGroup.current || (LocalTopToolbarControls.current && !prominent)) {\n    ChromeButton("),
        "a quiet Button alone in a toolbar and a Button in a group are not the same ChromeButton"
    );
    assert!(
        views.contains(
            "iconSize = iconSize, disabled = disabled, loading = loading, onLongPress = onLongPress"
        )
    );
    assert!(chrome().contains("body.bloomNodePress(onPress, onLongPress, enabled = !disabled && !loading"));
    assert!(
        views.contains("val prominent = ((style == ButtonStyle.solid || style == ButtonStyle.glassProminent) && tint != Tone.neutral) || colors != null || inverted"),
        "a prominent Button in a toolbar loses its tint"
    );
}

#[test]
fn a_menu_follows_its_row_when_the_editor_grows() {
    let ui = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/android/so/oxy/bloom/ui");
    let flex = std::fs::read_to_string(ui.join("FlexRow.kt")).unwrap();
    let anchor = flex.split("fun Modifier.menuTriggerAlignment()").nth(1).unwrap().lines().next().unwrap();
    assert!(anchor.contains("alignX = Alignment.Start") && !anchor.contains("align ="), "{anchor}");
    for engine in ["Controls.kt", "GlassMenu.kt"] {
        let file = std::fs::read_to_string(ui.join(engine)).unwrap();
        assert!(file.contains("modifier.menuTriggerAlignment()"), "{engine}");
    }
}
