//! The native host's chrome draws its labels in the app's type, as React Native's does: the
//! top toolbar's title is a heading, Bloom's `headline-medium` (React Native's TopToolbar default) in
//! Bloom's display face (`BloomFonts.display()`, BlomusModernus, as React Native's `Text` draws a
//! heading on a phone), and the tab bar's labels are in the text face (`BloomFonts.sans()`,
//! Inter), never the platform's Roboto.

use std::path::Path;

fn chrome() -> String {
    std::fs::read_to_string(
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/android/so/oxy/bloom/ui/Chrome.kt"),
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
fn the_top_toolbars_title_is_headline_medium_in_the_display_face() {
    let text = chrome();
    let header = function(&text, "fun TopToolbar(");
    assert!(
        header.contains(
            "Font.headlineMedium.copy(color = Colors.foreground, fontFamily = BloomFonts.display())"
        ),
        "TopToolbar's title is not React Native's headline-medium in the display face:\n{header}"
    );
}

#[test]
fn adaptive_titles_make_room_for_the_portrait_and_use_the_sans_face() {
    let text = chrome();
    let identity = function(&text, "fun ToolbarIdentity(");
    for part in [
        "!adaptiveTouch -> Font.headlineMedium",
        "capsule || twoLines || visual != null",
        "Font.headlineSemibold.copy(color = Colors.foreground, fontSize = 17.sp, fontFamily = BloomFonts.sans())",
        "else -> Font.title2Semibold.copy(color = Colors.foreground, fontFamily = BloomFonts.sans())",
    ] {
        assert!(identity.contains(part), "missing title typography: {part}");
    }
}

#[test]
fn every_chrome_label_is_in_the_apps_face() {
    let text = chrome();
    // Each label's style (the call's next lines) names one of Bloom's faces.
    for (at, _) in text.match_indices("BasicText(") {
        let call: String = text[at..].lines().take(10).collect::<Vec<_>>().join("\n");
        assert!(call.contains("fontFamily = BloomFonts."), "a chrome label in the platform's face:\n{call}");
    }
}

/// The display face is React Native's `displayFaceFamily`: BlomusModernus's Regular and Bold cuts
/// from the app's assets (a 500 matches the Regular), and the text face where the app ships none.
#[test]
fn the_display_face_is_react_natives_cuts() {
    let views = std::fs::read_to_string(
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/android/so/oxy/bloom/ui/Views.kt"),
    )
    .unwrap();
    assert_eq!(views.matches("fun display(): androidx.compose.ui.text.font.FontFamily").count(), 1);
    let at = views.find("fun display(").expect("no display()");
    let body: String = views[at..].lines().take(14).collect::<Vec<_>>().join("\n");
    for needle in [
        "\"fonts/BlomusModernus-Regular.ttf\"",
        "\"fonts/BlomusModernus-Bold.ttf\"",
        "if (!present) return sans()",
        "FontWeight.Normal",
        "FontWeight.Bold",
    ] {
        assert!(body.contains(needle), "display() lacks `{needle}`:\n{body}");
    }
}
