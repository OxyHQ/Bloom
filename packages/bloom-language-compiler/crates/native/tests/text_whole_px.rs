//! Text on Kotlin at React Native's pixel sizes: the font rounded up to a whole pixel
//! (`TextAttributeProps.setFontSize`), and a set line height as React Native's line box: the
//! line height put through the font scale on its own (`PixelUtil.toPixelFromSP`) and rounded up
//! (`CustomLineHeightSpan`). Compose keeps an sp line height in proportion to the scaled font on
//! Android 14's font-scale curve, so the rounded-up font grew the Profile stat labels' line box
//! (54 px against React Native's 52 on the Pixel 8a at 1.15).

use std::path::Path;

fn runtime(file: &str) -> String {
    std::fs::read_to_string(
        Path::new(env!("CARGO_MANIFEST_DIR")).join("runtime/android/so/oxy/bloom/ui").join(file),
    )
    .unwrap()
}

/// The text of `<signature>` up to the next top-level `}`.
fn function<'a>(text: &'a str, signature: &str) -> &'a str {
    let start = text.find(signature).unwrap_or_else(|| panic!("no `{signature}`"));
    let rest = &text[start..];
    &rest[..rest.find("\n}\n").map_or(rest.len(), |i| i + 2)]
}

#[test]
fn a_set_line_height_is_react_natives_line_box() {
    let views = runtime("Views.kt");
    let line_box = function(&views, "internal fun rnLineBox(");
    // The sp through the density's own font-scale conversion, then rounded up.
    assert!(line_box.contains("line.isSp -> line.value"), "{line_box}");
    assert!(line_box.contains("line.isEm && size.isSp -> line.value * size.value"), "{line_box}");
    assert!(line_box.contains("kotlin.math.ceil(with(density) {"), "{line_box}");
    let whole = function(&views, "internal fun wholePx(");
    assert!(whole.contains("val box = rnLineBox(style.lineHeight, size, density)"), "{whole}");
    // Given to Compose as an em of the whole font, a hundredth under the box (Compose ceils it).
    assert!(
        whole.contains("TextUnit((box - .01f) / whole, androidx.compose.ui.unit.TextUnitType.Em)"),
        "{whole}"
    );
    assert!(whole.contains("val whole = kotlin.math.ceil(px)"), "{whole}");
}

#[test]
fn every_text_the_runtime_draws_goes_through_whole_px() {
    for file in ["Views.kt", "Controls.kt"] {
        let text = runtime(file);
        let mut at = 0;
        while let Some(i) = text[at..].find("BasicText(") {
            let start = at + i;
            let next = text[start + 1..].find("BasicText(").map_or(text.len(), |j| start + 1 + j);
            let call = &text[start..next.min(start + 400)];
            assert!(call.contains("wholePx("), "{file}: a text not at React Native's size:\n{call}");
            at = start + 1;
        }
    }
    let controls = runtime("Controls.kt");
    let editor = function(&controls, "fun TextEditor(");
    assert!(editor.contains("textStyle = wholePx(Font.body.copy(color = fg)),"), "{editor}");
}

#[test]
fn a_text_that_names_no_face_is_set_in_blooms_sans() {
    let views = runtime("Views.kt");
    let whole = function(&views, "internal fun wholePx(");
    assert!(
        whole.contains(
            "val style = if (text.fontFamily == null) text.copy(fontFamily = BloomFonts.sans()) else text"
        ),
        "the runtime's own labels (Button, tabs, rows) were drawn in Roboto:\n{whole}"
    );
    // `wholePx` is read-only, so the face it calls is too.
    assert!(views.contains(
        "  @Composable\n  @androidx.compose.runtime.ReadOnlyComposable\n  fun sans(): androidx.compose.ui.text.font.FontFamily {"
    ));
}

#[test]
fn a_line_box_under_the_faces_own_cuts_the_first_and_last_lines_too() {
    let views = runtime("Views.kt");
    let whole = function(&views, "internal fun wholePx(");
    assert!(whole.contains("return if (box > 0f) shrunkLines(sized, box, whole) else sized"), "{whole}");
    let shrunk = function(&views, "private fun shrunkLines(");
    // Only textStyleOf's untrimmed set line height, and only under the face's own line.
    assert!(
        shrunk.contains(
            "if (lines.trim != androidx.compose.ui.text.style.LineHeightStyle.Trim.None) return style"
        ),
        "{shrunk}"
    );
    assert!(shrunk.contains("if (box >= faceLine(face, px)) return style"), "{shrunk}");
    // Compose's fixed mode pads a shrunk first top and last bottom back to the face's (the stat
    // labels' 52 px box at a 44 px Inter came out at 54); tight mode, trimmed at both ends, keeps
    // every line at the box, as React Native's CustomLineHeightSpan cuts them.
    assert!(shrunk.contains("androidx.compose.ui.text.style.LineHeightStyle.Trim.Both,"), "{shrunk}");
    assert!(shrunk.contains("androidx.compose.ui.text.style.LineHeightStyle.Mode.Tight,"), "{shrunk}");
    assert!(shrunk.contains("lines.alignment,"), "{shrunk}");
    let face = function(&views, "private fun faceLine(");
    assert!(face.contains("metrics.descent - metrics.ascent"), "{face}");
}
