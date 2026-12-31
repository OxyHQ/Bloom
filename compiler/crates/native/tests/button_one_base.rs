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
    for part in [
        "val glass = glassTint?.let { GlassValue.regular.tint(it) } ?: GlassValue.regular",
        "touch && style == ButtonStyle.solid && !neutral && !disabled && colors == null && !inverted",
        ".bloomGlass(glass.copy(opaqueTint = solid).interactive(), corner)",
    ] {
        assert!(button.contains(part), "{part} missing in {button}");
    }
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

/// `Button(…).underline()` draws the line under its texts on every platform, as the DOM's `text-decoration` on the button reaches
/// every text in it: Compose's Button takes `underline` (the label's own line, and `LocalUnderline` for a view's texts) and SwiftUI's
/// sets `bloomUnderline`, which `Text` reads beside its own `.underline()`.
#[test]
fn an_underlined_button_draws_its_line_on_android_and_ios() {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("button-underline");
    let module = root.join("Sources/Buttons");
    std::fs::create_dir_all(&module).unwrap();
    std::fs::write(
        root.join("Package.bloom"),
        r#"let package = Package(name: "Buttons", platforms: [.android(26)], targets: [.module("Buttons")])"#,
    )
    .unwrap();
    std::fs::write(
        module.join("Buttons.bloom"),
        "public struct Buttons: View {\n  var body: some View {\n    VStack {\n      Button(\"Terms\").underline()\n      Button { Text(\"Privacy\") }.underline()\n    }\n  }\n}\n",
    )
    .unwrap();
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, issues) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(issues.is_empty(), "{issues:?}");
    let code: String = files.iter().map(|f| f.text.as_str()).collect();
    assert_eq!(code.matches("underline = true").count(), 2, "{code}");
    let views = runtime("android/so/oxy/bloom/ui/Views.kt");
    let label = kotlin_fn(&views, "fun Button(\n  label: String,");
    assert!(
        label.contains(
            "val line = if (underline) androidx.compose.ui.text.style.TextDecoration.Underline else null"
        ),
        "{label}"
    );
    let button = kotlin_fn(&views, "fun Button(\n  content: @Composable () -> Unit,");
    assert!(
        button.contains(
            "val content: @Composable () -> Unit = if (underline) underlined(content) else content"
        ),
        "{button}"
    );
    assert!(views.contains("{ CompositionLocalProvider(LocalUnderline provides true) { content() } }"));
    assert!(views.contains("val underlined = link != null || underline || LocalUnderline.current"));
    let controls = runtime("ios/Sources/BloomUI/Nodes/Controls.swift");
    assert!(controls.contains(
        "public func underline(_ value: Bool = true) -> Self { var b = self; b.underlined = value; return b }"
    ));
    assert!(controls.contains(".environment(\\.bloomUnderline, underlined)"));
    let text = runtime("ios/Sources/BloomUI/Nodes/Text.swift");
    assert!(text.contains(".underline(underlined || inheritedUnderline || href != nil)"));
}
