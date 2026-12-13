//! `.frame(…)` and `.aspectRatio(r)` on one view, on Kotlin: the frame sizes the box and the ratio gives the side it leaves
//! open, whichever is written last, as the DOM (`width` and `aspect-ratio` on one element) and SwiftUI (`FrameHost`'s width
//! handed to the ratio's layout) draw it. Compose measures the outer modifier first, so the ratio is emitted inside the frame:
//! outside it, it took the parent's whole width and every film's title logo (`.frame(width: share).aspectRatio(r)`) spanned its card.

use std::path::PathBuf;

fn package(tag: &str, source: &str) -> PathBuf {
    let root = std::env::temp_dir().join(format!("bloom-native-frame-aspect-{tag}-{}", std::process::id()));
    let module = root.join("Sources/Ratios");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Ratios\",\n  platforms: [.android(26)],\n  targets: [.module(\"Ratios\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("Ratios.bloom"), source).expect("source");
    root
}

fn emit(tag: &str, body: &str) -> String {
    let source = format!(
        "public struct Probe: View {{\n  let url: String\n  let share: Double\n  let r: Double\n  var body: some View {{\n    {body}\n  }}\n}}\n"
    );
    let root = package(tag, &source);
    let app = bloom_native::load_modules(&root, &[], None).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    let problems: Vec<String> = problems.into_iter().map(|p| p.message).collect();
    assert!(problems.is_empty(), "{problems:?}");
    files.iter().map(|f| f.text.clone()).collect()
}

/// The modifier chain of the probe's image.
fn chain(text: &str) -> &str {
    let at = text.find("modifier = modifier").unwrap_or_else(|| panic!("no modifier: {text}"));
    let rest = &text[at + "modifier = modifier".len()..];
    rest.lines().next().unwrap_or_default()
}

/// The film logo's form: the ratio written last is still inside the frame.
#[test]
fn a_ratio_written_after_a_frame_is_inside_it() {
    let text = emit("after", "Image(url).contentFit(.contain).frame(width: \"2/5\").aspectRatio(r)");
    let chain = chain(&text);
    let frame = chain.find(".bloomFrame(width = LengthFraction(").unwrap_or_else(|| panic!("{chain}"));
    let ratio = chain.find(".bloomAspectRatio(r)").unwrap_or_else(|| panic!("{chain}"));
    assert!(frame < ratio, "the frame is outer, the ratio inner: {chain}");
}

/// The other order was already right, and is the same chain.
#[test]
fn a_ratio_written_before_a_frame_stays_inside_it() {
    let after = emit("same-after", "Image(url).contentFit(.contain).frame(width: \"2/5\").aspectRatio(r)");
    let before = emit("same-before", "Image(url).contentFit(.contain).aspectRatio(r).frame(width: \"2/5\")");
    assert_eq!(chain(&after), chain(&before));
}

/// A bound is a frame too: `.frame(maxWidth: "400").aspectRatio(16 / 9)` is at most 400 wide, its height from that width.
#[test]
fn a_ratio_is_inside_a_bounding_frame() {
    let text = emit("bound", "Image(url).frame(maxWidth: \"400\").aspectRatio(r).corner(.lg)");
    let chain = chain(&text);
    let corner = chain.find(".bloomCorner(").unwrap_or_else(|| panic!("{chain}"));
    let frame = chain.find(".bloomFrame(maxWidth = ").unwrap_or_else(|| panic!("{chain}"));
    let ratio = chain.find(".bloomAspectRatio(r)").unwrap_or_else(|| panic!("{chain}"));
    assert!(corner < frame && frame < ratio, "{chain}");
}

/// Only a ratio moves, and only inside the frames: what is written between keeps its place, and two ratios their order.
#[test]
fn only_the_ratio_moves() {
    let text = emit(
        "between",
        "Image(url).padding(.xs).frame(height: .full).corner(.sm).aspectRatio(r).aspectRatio(2)",
    );
    let chain = chain(&text);
    assert!(
        chain.starts_with(".bloomCorner(Corner.sm).bloomFrame(height = Length.full).bloomAspectRatio(2.0).bloomAspectRatio(r).bloomPadding("),
        "{chain}"
    );
}
