//! `Icon(.whatsapp.brand)`: a brand's mark in its brand colour (`runtime/icons/glyphs.txt`'s `brand=`), its filled form with that
//! colour as the icon's foreground, the same in light and dark; ordinary glyphs keep the theme's ink. The app never writes the colour.
//! (The native backends' emission is `bloom_native`'s goldens `brand_mark`.)

use std::path::{Path, PathBuf};

use bloom_lang::{Options, compile};

fn package(name: &str, view: &str) -> PathBuf {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("brand_marks").join(name);
    let _ = std::fs::remove_dir_all(&root);
    let files = [
        (
            "Package.bloom",
            "let package = Package(\n  name: \"Bench\",\n  platforms: [.web],\n  targets: [\n    .module(\"Accounts\"),\n  ]\n)\n",
        ),
        ("Sources/Accounts/Mark.bloom", view),
    ];
    for (path, text) in files {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }
    root
}

fn build(root: &Path) -> bloom_lang::Output {
    let path = root.join("Sources/Accounts/Mark.bloom");
    let source = std::fs::read_to_string(&path).unwrap();
    compile(
        &source,
        &path.to_string_lossy(),
        &Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() },
    )
}

fn errors(out: &bloom_lang::Output) -> Vec<String> {
    out.diagnostics
        .iter()
        .filter(|d| d.severity == bloom_lang::Severity::Error)
        .map(|d| format!("{}: {}", d.code, d.message))
        .collect()
}

#[test]
fn the_set_gives_whatsapp_and_telegram_their_colours_and_nothing_else_one() {
    use bloom_lang::brand_marks::brand_glyph;
    assert_eq!(brand_glyph("whatsapp"), Some(("#25D366", "whatsappFill")));
    assert_eq!(brand_glyph("whatsappFill"), Some(("#25D366", "whatsappFill")));
    assert_eq!(brand_glyph("whatsappLine"), Some(("#25D366", "whatsappFill")));
    assert_eq!(brand_glyph("telegram"), Some(("#26A5E4", "telegramFill")));
    assert_eq!(brand_glyph("heart"), None);
    assert_eq!(brand_glyph("verified"), None);
}

#[test]
fn a_brand_mark_draws_its_filled_form_in_its_colour_and_a_glyph_keeps_the_ink() {
    let root = package(
        "draws",
        "public struct Mark: View {\n  let telegram: Bool\n\n  public var body: some View {\n    HStack {\n      Icon(.whatsapp.brand)\n      Icon(telegram ? .telegram.brand : .whatsapp.brand).size(.lg)\n      Icon(.whatsapp)\n    }\n  }\n}\n",
    );
    let out = build(&root);
    assert!(errors(&out).is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    // The filled forms are drawn (and imported), each in its colour; the plain mark is the outline, in the ink.
    for glyph in ["GlyphRemixWhatsappFill", "GlyphRemixTelegramFill", "GlyphRemixWhatsapp"] {
        assert!(js.contains(glyph), "{glyph}: {js}");
    }
    assert!(js.contains("\"#25d366\"") && js.contains("\"#26a5e4\""), "{js}");
    assert_eq!(js.matches("\"#25d366\"").count(), 2, "one per mark that asks for it: {js}");
    assert!(!js.contains(".brand"), "{js}");
}

#[test]
fn a_glyph_with_no_brand_colour_or_brand_on_a_controls_glyph_is_b0502() {
    let said = |name: &str, body: &str| {
        let root = package(
            name,
            &format!(
                "public struct Mark: View {{\n  let on: Bool\n\n  public var body: some View {{\n    {body}\n  }}\n}}\n"
            ),
        );
        errors(&build(&root)).join("\n")
    };
    let heart = said("heart", "Icon(.heart.brand)");
    assert!(heart.contains("B0502") && heart.contains("`.heart` has no brand colour"), "{heart}");
    let button = said("button", "Button(\"WhatsApp\") {}.icon(.whatsapp.brand)");
    assert!(button.contains("B0502") && button.contains("drawn by `Icon(.whatsapp.brand)`"), "{button}");
    let mixed = said("mixed", "Icon(on ? .whatsapp.brand : .heart)");
    assert!(mixed.contains("B0502") && mixed.contains("both branches"), "{mixed}");
}
