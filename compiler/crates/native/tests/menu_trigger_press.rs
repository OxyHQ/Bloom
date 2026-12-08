//! A menu whose trigger is a `Button` opens on Kotlin (`Menu(Button(Icon(.more))) { … }`).
//!
//! The menu's label sits in a clickable box, but a `Button` there has a clickable of its own,
//! which takes the tap: the menu never opened (native-screens-profile-10, Mention's profile
//! menu on the Pixel 8a). React's `TriggerSlot` composes the child's `onPress` with the
//! trigger's, so the runtime does the same: the menu hands its label `LocalTriggerPress`, and a
//! button presses as itself and then opens it.

use std::path::Path;

fn runtime(file: &str) -> String {
    std::fs::read_to_string(
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/android/so/oxy/bloom/ui").join(file),
    )
    .unwrap()
}

/// The text of `fun <name>(` from its signature to the next top-level `fun`.
fn function<'a>(text: &'a str, signature: &str) -> &'a str {
    let start = text.find(signature).unwrap_or_else(|| panic!("no `{signature}`"));
    let rest = &text[start..];
    let end = rest[signature.len()..].find("\nfun ").map_or(rest.len(), |i| i + signature.len());
    &rest[..end]
}

#[test]
fn a_menu_hands_its_label_the_press_that_opens_it() {
    let controls = runtime("Controls.kt");
    assert!(
        controls
            .contains("internal val LocalTriggerPress = staticCompositionLocalOf<(() -> Unit)?> { null }"),
        "Controls.kt declares no LocalTriggerPress"
    );
    let menu = function(&controls, "fun Menu(");
    assert!(
        menu.contains("CompositionLocalProvider(LocalTriggerPress provides {"),
        "Menu does not hand its label the press that opens it:\n{menu}"
    );
}

#[test]
fn a_button_in_a_trigger_presses_as_itself_then_opens_it() {
    let views = runtime("Views.kt");
    // The view-content Button (the text one delegates to it).
    let button = function(&views, "fun Button(\n  content: @Composable () -> Unit,");
    assert!(button.contains("val trigger = LocalTriggerPress.current"), "{button}");
    let own = button.find("onPress()").expect("the button's own press");
    let opens = button.find("trigger?.invoke()").expect("the trigger's press");
    assert!(own < opens, "the button's own press runs first, as React's TriggerSlot:\n{button}");
}
