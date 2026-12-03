//! A Kotlin `Text` breaks its lines where React Native's Text breaks them on Android.
//!
//! React Native's `ReactTextView` lays out with `Layout.BREAK_STRATEGY_HIGH_QUALITY` (the default
//! `textBreakStrategy`) and `HYPHENATION_FREQUENCY_NONE`, and sets no line-break style. Compose's
//! default `TextStyle` breaks greedily (`LineBreak.Simple`): on the Pixel 8a, Explore's post
//! "…this is the road" kept "road" on its first line where React Native moved it to the next, in
//! the same 802 px box (native-parity-7). The runtime's `textStyleOf`, which both `Text`s
//! (a string and runs) go through, sets the platform's breaks on a text that can wrap (no line
//! limit, or more than one line). A one-line text keeps Compose's default: it breaks no line, and
//! the paragraph-wide strategy cost the Profile scroll measurable jank (native-parity-8, pp3-pp5).

use std::path::Path;

fn views() -> String {
    std::fs::read_to_string(
        Path::new(env!("CARGO_MANIFEST_DIR")).join("runtime/android/so/oxy/bloom/ui/Views.kt"),
    )
    .unwrap()
}

/// The text of `fun <name>(` from its signature to the next top-level declaration.
fn function<'a>(text: &'a str, signature: &str) -> &'a str {
    let start = text.find(signature).unwrap_or_else(|| panic!("no `{signature}`"));
    let rest = &text[start..];
    let end = rest[signature.len()..].find("\n}\n").map_or(rest.len(), |i| i + signature.len());
    &rest[..end]
}

#[test]
fn a_text_breaks_its_lines_with_the_high_quality_strategy_and_no_hyphens() {
    let views = views();
    let style = function(&views, "internal fun textStyleOf(");
    for wanted in [
        "lineBreak = androidx.compose.ui.text.style.LineBreak(",
        "strategy = androidx.compose.ui.text.style.LineBreak.Strategy.HighQuality,",
        "strictness = androidx.compose.ui.text.style.LineBreak.Strictness.Default,",
        "wordBreak = androidx.compose.ui.text.style.LineBreak.WordBreak.Default,",
        "hyphens = androidx.compose.ui.text.style.Hyphens.None,",
    ] {
        assert!(style.contains(wanted), "textStyleOf lacks `{wanted}`:\n{style}");
    }
}

#[test]
fn both_texts_take_their_style_from_text_style_of() {
    let views = views();
    for signature in ["fun Text(\n  text: String,", "fun Text(\n  runs: List<TextRun>,"] {
        let text = function(&views, signature);
        assert!(
            text.contains("textStyleOf(font, leading, lines)"),
            "`{signature}` does not take textStyleOf's breaks:\n{text}"
        );
    }
}

#[test]
fn only_a_text_that_can_wrap_takes_the_high_quality_breaks() {
    let views = views();
    let style = function(&views, "internal fun textStyleOf(");
    assert!(style.contains("  lines: Long? = null,\n"), "textStyleOf takes no line limit:\n{style}");
    // The breaks are set under the wrap guard, and nowhere else in the function.
    let guard = "if (lines == null || lines > 1) style = style.copy(\n    lineBreak = ";
    assert!(style.contains(guard), "the breaks are not guarded by the line limit:\n{style}");
    assert_eq!(style.matches("lineBreak =").count(), 1, "{style}");
    assert_eq!(style.matches("hyphens =").count(), 1, "{style}");
    // Each Text hands its own limit (`lines`, which is also its BasicText's maxLines) to the guard,
    // so `.lineLimit(1)` stays greedy and an unlimited or multi-line text breaks as React Native.
    for signature in ["fun Text(\n  text: String,", "fun Text(\n  runs: List<TextRun>,"] {
        let text = function(&views, signature);
        assert!(text.contains("  lines: Long? = null,\n"), "`{signature}` has no lines:\n{text}");
        assert!(
            text.contains("maxLines = lines?.toInt() ?: Int.MAX_VALUE,"),
            "`{signature}` limits its lines some other way:\n{text}"
        );
    }
}
