//! `Button(Icon(.more))` on Kotlin: a button whose only content is an icon was drawn as a text
//! button, 36 dp high with 12 dp side padding and a 16 dp glyph, so Mention's profile "…" was a
//! 106x94 px oval on the Pixel 8a against React Native's 94x94 circle with a 20 dp glyph
//! (native-screens-profile-16, r7b). The emitter marks it `iconOnly`; the runtime draws React's
//! square (`isSquare`): as wide as it is high, no side padding, `ICON_BUTTON_ICON_SIZE`'s glyph.

use std::path::Path;

fn read(rel: &str) -> String {
    std::fs::read_to_string(Path::new(env!("CARGO_MANIFEST_DIR")).join(rel)).unwrap()
}

#[test]
fn the_emitter_marks_an_icon_only_button() {
    let golden = read("tests/golden/button_icon_only.kt");
    // The icon alone is square; a label beside the icon keeps the text button.
    assert!(
        golden.contains("Button({\n      Icon(Icons.more)\n    }, style = ButtonStyle.subtle, label = label, onPress = { onMore() }, iconOnly = true)"),
        "{golden}"
    );
    assert_eq!(golden.matches("iconOnly").count(), 1, "{golden}");
}

#[test]
fn the_runtime_draws_an_icon_only_button_square() {
    let views = read("../../../runtime/android/so/oxy/bloom/ui/Views.kt");
    assert!(views.contains("iconOnly: Boolean = false,"));
    // As wide as it is high (the pill's radius makes it a circle), with no side padding.
    assert!(views.contains("val square = iconOnly || shape == ButtonShape.circle"));
    assert!(views.contains("square -> Modifier.size(h)"));
    assert!(views.contains(".padding(horizontal = if (square) 0.dp else padX)"));
    // The glyph at the icon button's size (ADR 0015: 16 compact, 20 regular, 24 large; 14, 16, 20, 20, 24 on the older rungs).
    assert!(views.contains("LocalIconSize provides (iconSize?.dp ?: iconButtonGlyph(size))"));
    assert!(views.contains(
        "ButtonSize.xs -> 14.dp\n  ButtonSize.compact, ButtonSize.sm -> 16.dp\n  ButtonSize.regular, ButtonSize.md, ButtonSize.lg -> 20.dp"
    ));
}
