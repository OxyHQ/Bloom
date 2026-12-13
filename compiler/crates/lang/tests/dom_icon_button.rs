//! `Button(icon:label:)`: the one Button configured as Bloom's own icon buttons are (icon-only, neutral, plain, a circle, compact,
//! named by its label), rewritten onto the language's `Button(Icon(…))` and its modifiers; a modifier written after it replaces the
//! default it names.

use std::path::{Path, PathBuf};

use bloom_lang::{Options, compile};

fn package(name: &str, files: &[(&str, &str)]) -> PathBuf {
    let root = Path::new(env!("CARGO_TARGET_TMPDIR")).join("dom_icon_button").join(name);
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in files {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }
    root
}

const MANIFEST: &str = "let package = Package(\n  name: \"Bench\",\n  platforms: [.web],\n  targets: [\n    .module(\"Kit\"),\n  ]\n)\n";

fn build(source: &str, name: &str) -> bloom_lang::Output {
    let root = package(name, &[("Package.bloom", MANIFEST), ("Sources/Kit/Bar.bloom", source)]);
    let path = root.join("Sources/Kit/Bar.bloom");
    compile(
        source,
        &path.to_string_lossy(),
        &Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() },
    )
}

#[test]
fn an_icon_button_is_the_button_configured() {
    let source = "public struct Bar: View {\n  @State private var open = false\n  var body: some View {\n    HStack {\n      Button(icon: .close, label: \"Close\").onPress { open = false }\n      Button(icon: .more, label: \"More\").style(.subtle).size(.regular).onPress { open = true }\n    }\n  }\n}\n";
    let out = build(source, "configured");
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    assert!(js.contains("m$iconOnly("), "{js}");
    for token in
        ["\"neutral\"", "\"plain\"", "\"circle\"", "\"compact\"", "\"Close\"", "\"subtle\"", "\"regular\""]
    {
        assert!(js.contains(token), "{token}: {js}");
    }
    assert!(
        js.contains("GlyphMetaFbCross") && js.contains("GlyphMetaMorehorizontalpano"),
        "the glyphs are lowered as a written Icon's: {js}"
    );
}

#[test]
fn a_file_with_its_own_button_keeps_it() {
    let source = "struct Button: View {\n  let icon: String\n  let label: String\n  var body: some View { Text(label) }\n}\npublic struct Bar: View {\n  var body: some View { Button(icon: \"x\", label: \"Close\") }\n}\n";
    let out = build(source, "own");
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(!out.code.contains("m$iconOnly("), "{}", out.code);
}

#[test]
fn a_glyph_that_is_a_word_names_its_button_and_a_toolbar_names_its_back() {
    let source = "public struct Bar: View {\n  var body: some View {\n    VStack {\n      TopToolbar(\"Lists\").inPage()\n      TopToolbar(\"Mine\").backLabel(\"Home\")\n      Button(icon: .close).onPress {}\n      Button(icon: .more).onPress {}\n    }\n  }\n}\n";
    let out = build(source, "words");
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    assert!(js.contains("\"bloom.close\"") || js.contains("String$$common(\"close\")"), "{js}");
    assert!(js.contains("\"bloom.more\"") || js.contains("String$$common(\"more\")"), "{js}");
    let backs = js.matches("m$backLabel(").count();
    assert_eq!(backs, 2, "each toolbar names its back once, the written one kept: {js}");
    assert!(js.contains("\"Home\""), "{js}");
}
