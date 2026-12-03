//! The native host's chrome draws its labels in the app's type, as React Native's does: the
//! header's title is a heading, Bloom's `headline-medium` (React Native's PageHeader default) in
//! Bloom's display face (`BloomFonts.display()`, BlomusModernus, as React Native's `Text` draws a
//! heading on a phone), and the tab bar's labels are in the text face (`BloomFonts.sans()`,
//! Inter), never the platform's Roboto.

use std::path::Path;

fn chrome() -> String {
    std::fs::read_to_string(
        Path::new(env!("CARGO_MANIFEST_DIR")).join("runtime/android/so/oxy/bloom/ui/Chrome.kt"),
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
fn the_headers_title_is_headline_medium_in_the_display_face() {
    let text = chrome();
    let header = function(&text, "fun PageHeader(");
    assert!(
        header.contains(
            "Font.headlineMedium.copy(color = Colors.foreground, fontFamily = BloomFonts.display())"
        ),
        "PageHeader's title is not React Native's headline-medium in the display face:\n{header}"
    );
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

/// The display face is React Native's `displayFaceFamily`: the Regular cut up to 500, the Bold
/// cut above, from the app's assets, and the text face where the app ships none.
#[test]
fn the_display_face_is_react_natives_cuts() {
    let views = std::fs::read_to_string(
        Path::new(env!("CARGO_MANIFEST_DIR")).join("runtime/android/so/oxy/bloom/ui/Views.kt"),
    )
    .unwrap();
    let at = views.find("private fun loadDisplay(").expect("no loadDisplay");
    let body: String = views[at..].lines().take(14).collect::<Vec<_>>().join("\n");
    for needle in [
        "\"fonts/BlomusModernus-Regular.ttf\"",
        "\"fonts/BlomusModernus-Bold.ttf\"",
        "if (!present(regular)) return load(context)",
        "if (w > 500) bold else regular",
    ] {
        assert!(body.contains(needle), "loadDisplay lacks `{needle}`:\n{body}");
    }
}
