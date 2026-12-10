//! A node's own modifiers in a `.when(…)` variant on the Kotlin backend (`.font`, `.leading`, a stack's `.spacing`):
//! the node's argument is the variant's while its condition holds.

use std::path::PathBuf;

fn package(tag: &str, source: &str) -> PathBuf {
    let root = std::env::temp_dir().join(format!("bloom-native-node-variants-{tag}-{}", std::process::id()));
    let module = root.join("Sources/Variants");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Variants\",\n  platforms: [.android(26)],\n  targets: [.module(\"Variants\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("Variants.bloom"), source).expect("source");
    root
}

fn emit(tag: &str, body: &str) -> (String, Vec<String>) {
    let source = format!(
        "public struct Probe: View {{\n  let collapsed: Bool\n  var body: some View {{\n    {body}\n  }}\n}}\n"
    );
    let root = package(tag, &source);
    let app = bloom_native::load_modules(&root, &[], None).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    (files.iter().map(|f| f.text.clone()).collect(), problems.into_iter().map(|p| p.message).collect())
}

fn clean(tag: &str, body: &str) -> String {
    let (text, problems) = emit(tag, body);
    assert!(problems.is_empty(), "{problems:?}");
    text
}

/// WelcomeHome's headline, a heading: its size in the display face (Bloom's face for a heading), and from `md` the variant's size
/// in the same face.
#[test]
fn a_text_font_variant_keeps_its_face() {
    let text = clean(
        "font",
        "Text(\"a\").font(\"36\").leading(\"40px\").headingLevel(1).when(.md) { v in v.font(\"48\").leading(\"48px\") }",
    );
    assert!(
        text.contains("font = if (Environment.windowWidthDp >= 768) fontOfSize(48.0).inFace(TextFace.display) else (fontOfSize(36.0).inFace(TextFace.display))"),
        "{text}"
    );
    assert!(
        text.contains(
            "leading = if (Environment.windowWidthDp >= 768) leadingOf(48.0) else (leadingOf(40.0))"
        ),
        "{text}"
    );
    assert_eq!(text.matches("font = ").count(), 1, "{text}");
}

/// A text that is a heading is set in the display face, as the DOM's `.bl-text[role=heading]`: with no `.font`, the body's size in
/// it; a face the text names itself (`.font(.mono)`) wins; a text that is no heading keeps Inter.
#[test]
fn a_heading_is_set_in_the_display_face() {
    let text = clean("heading", "Text(\"a\").role(.header)");
    assert!(text.contains("font = Font.body.inFace(TextFace.display)"), "{text}");
    let text = clean("heading-step", "Text(\"a\").font(.body).weight(.semibold).headingLevel(2)");
    assert!(text.contains("font = Font.body.inFace(TextFace.display)"), "{text}");
    let text = clean("heading-mono", "Text(\"a\").font(.mono).headingLevel(2)");
    assert!(text.contains("inFace(TextFace.mono)") && !text.contains("TextFace.display"), "{text}");
    let text = clean("plain", "Text(\"a\").font(\"18\")");
    assert!(!text.contains("TextFace.display"), "{text}");
}

/// SidebarItem's label row: a stack's spacing is the variant's while its `Bool` holds.
#[test]
fn a_stack_spacing_variant_holds_while_its_condition_does() {
    let text =
        clean("spacing", "HStack(spacing: .sm) { Text(\"b\") }.when(collapsed) { v in v.spacing(.none) }");
    assert!(text.contains("HStack(spacing = if (collapsed) Space.none else (Space.sm), "), "{text}");
}

/// A role and no face is the role, as before.
#[test]
fn a_font_role_alone_is_unchanged() {
    let text = clean("role", "Text(\"c\").font(.title1)");
    assert!(text.contains("font = Font.title1"), "{text}");
}

/// A variant's own modifier on a view with none of its own has nothing to fall back on: reported.
#[test]
fn a_variant_with_no_base_is_reported() {
    let (_, problems) = emit("nobase", "Text(\"d\").when(collapsed) { v in v.leading(\"48px\") }");
    assert!(problems.iter().any(|p| p.contains("no `.leading` of its own")), "{problems:?}");
}
