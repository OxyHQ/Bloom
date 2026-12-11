//! A follow button is Bloom's one `Button` (ADR 0015) on Kotlin: Android's `FollowButton` drew its own height, padding, corner,
//! glass and label type beside the Button's, so Mention's profile Follow drifted from every other button (Edit profile beside
//! it). It now hands its two words to `Button(content = …)`, which draws the rest; this keeps a surface of its own from coming
//! back.

use std::path::Path;

fn runtime(file: &str) -> String {
    std::fs::read_to_string(
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/android/so/oxy/bloom/ui").join(file),
    )
    .unwrap()
}

/// The text of `fun <name>(` from its signature to the next top-level declaration.
fn function<'a>(text: &'a str, signature: &str) -> &'a str {
    let start = text.find(signature).unwrap_or_else(|| panic!("no `{signature}`"));
    let rest = &text[start..];
    let end = rest[signature.len()..].find("\n/**").map_or(rest.len(), |i| i + signature.len());
    &rest[..end]
}

#[test]
fn the_follow_button_is_the_button_with_its_words_in_the_label() {
    let views = runtime("Views.kt");
    let follow = function(&views, "fun FollowButton(");
    assert!(
        follow.contains("Button(\n    content = {"),
        "FollowButton does not draw Bloom's Button:\n{follow}"
    );
    assert!(
        follow.contains("buttonType(rung)"),
        "FollowButton's words do not take the Button's label type:\n{follow}"
    );
    for own in [
        ".height(",
        ".padding(",
        "RoundedCornerShape",
        "bloomGlass",
        "bloomMaterial",
        ".clickable(",
        "FontWeight.",
    ] {
        assert!(
            !follow.contains(own),
            "FollowButton draws `{own}` of its own beside the Button's:\n{follow}"
        );
    }
}
