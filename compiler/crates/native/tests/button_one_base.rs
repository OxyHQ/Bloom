//! One base for every Button (ADR 0015's one Button, the owner's rule of 2026-12-13): on Android and iOS every Button but a plain one is
//! the toolbar's glass, its light rim the hairline, and its style and tint choose only the glass's tint and the label's ink. No Button,
//! `SocialButton` or `FollowButton` draws the solid material, a border of its own or a darkened fill of its own.

use std::path::Path;

fn runtime(path: &str) -> String {
    std::fs::read_to_string(Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime").join(path))
        .unwrap()
}

/// The body of the Kotlin function that starts at `head`, up to the next top-level declaration.
fn kotlin_fn(text: &str, head: &str) -> String {
    let at = text.find(head).unwrap_or_else(|| panic!("{head}"));
    let rest = &text[at..];
    let end = rest[1..].find("\n@Composable").map_or(rest.len(), |e| e + 1);
    rest[..end].to_string()
}

#[test]
fn an_android_button_stands_on_the_glass_whatever_its_style() {
    let views = runtime("android/so/oxy/bloom/ui/Views.kt");
    let button = kotlin_fn(&views, "fun Button(\n  content: @Composable () -> Unit,");
    assert!(
        button.contains(".bloomGlass((glassTint?.let { GlassValue.regular.tint(it) } ?: GlassValue.regular).interactive(), corner)"),
        "{button}"
    );
    for gone in ["bloomMaterial(outline", ".border(1.dp, Colors.border", "glassy(style)"] {
        assert!(!button.contains(gone), "an Android Button draws a base of its own ({gone})");
    }
    // Disabled is its own paint, the original's: the glass one surface step up under the quiet text, no dimming; `.disabled` is the
    // Button's parameter, not the universal fade.
    assert!(button.contains("    disabled -> Colors.popover\n"), "{button}");
    assert!(button.contains("if (disabled) Colors.textTertiary"), "{button}");
    // A subtle Button's tint is opaque (the glass sets its alpha): the soft wash over the card.
    assert!(
        button.contains("style == ButtonStyle.subtle -> toneSubtle(tint).compositeOver(Colors.card)"),
        "{button}"
    );
}

#[test]
fn android_following_is_the_neutral_glass_and_social_buttons_stand_on_the_same_base() {
    let views = runtime("android/so/oxy/bloom/ui/Views.kt");
    let follow = kotlin_fn(&views, "fun FollowButton(");
    assert!(follow.contains("style: ButtonStyle = ButtonStyle.solid,"), "{follow}");
    assert!(follow.contains("tint: Tone = Tone.action,"), "{follow}");
    assert!(follow.contains("style = if (on) ButtonStyle.glass else style,"), "{follow}");
    assert!(follow.contains("tint = if (on) Tone.neutral else tint,"), "{follow}");
    assert!(!follow.contains("pressed = on"), "Following darkens a fill of its own:\n{follow}");
    let social = runtime("android/so/oxy/bloom/ui/SocialButton.kt");
    assert!(social.contains(
        "Modifier.bloomGlass((body?.let { GlassValue.regular.tint(it) } ?: GlassValue.regular).interactive())"
    ));
    assert!(!social.contains("bloomMaterial("), "a SocialButton draws the solid material");
}

#[test]
fn an_ios_button_stands_on_the_glass_whatever_its_style() {
    let controls = runtime("ios/Sources/BloomUI/Nodes/Controls.swift");
    let at = controls.find("  var material: BloomMaterial {").expect("material");
    let material = &controls[at..at + controls[at..].find("\n  }\n").unwrap()];
    for want in [
        "if appearance == .plain { return .flat }",
        "if isDisabled { return .tinted(BloomColor(.popover)) }\n    if let fillOverride { return .tinted(fillOverride) }",
        "case .solid, .glassProminent: return .glassProminent(role)",
        "case .glass, .outline, .plain: return .glass(.regular, interactive: true)",
    ] {
        assert!(material.contains(want), "{want}\n{material}");
    }
    assert!(!material.contains(".solid("), "an iOS Button draws the solid material:\n{material}");
    assert!(
        !controls.contains("if appearance == .outline { shape.strokeBorder"),
        "an iOS outline Button draws a border of its own"
    );
    let account = runtime("ios/Sources/BloomUI/Nodes/AccountNodes.swift");
    assert!(account.contains(".style(on ? .glass : Self.buttonStyle(appearance))"));
    assert!(account.contains(".tint(on ? .neutral : Self.buttonTint(tone))"));
    assert!(!account.contains("restRole"), "Following darkens a fill of its own on iOS");
}
