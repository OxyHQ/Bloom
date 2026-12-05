//! The modifiers Mention's DOM build found missing (G15): each was B0960 ("the DOM renderer does not draw
//! `.name` yet") and is now the runtime's `m$name`.

use std::path::{Path, PathBuf};

use bloom_lang::{Options, Renderer, compile};

const MANIFEST: &str = r#"let package = Package(
  name: "Bench",
  platforms: [.web],
  targets: [
    .module("Settings"),
  ]
)
"#;

fn package(name: &str, files: &[(&str, &str)]) -> PathBuf {
    let root = Path::new(env!("CARGO_TARGET_TMPDIR")).join("dom-mention-modifiers").join(name);
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in files {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }
    root
}

fn dom() -> Options {
    Options { renderer: Renderer::Dom, platform: Some(bloom_lang::Platform::Web), ..Options::default() }
}

fn build(name: &str, source: &str) -> bloom_lang::Output {
    let root = package(name, &[("Package.bloom", MANIFEST), ("Sources/Settings/View.bloom", source)]);
    let path = root.join("Sources/Settings/View.bloom");
    compile(&std::fs::read_to_string(&path).unwrap(), &path.to_string_lossy(), &dom())
}

fn view(body: &str) -> String {
    format!("public struct Sample: View {{\n  public var body: some View {{\n    {body}\n  }}\n}}\n")
}

#[test]
fn a_texts_line_slant_and_shadow_are_drawn() {
    let out = build(
        "text",
        &view(
            "VStack {\n      Text(\"terms\").underline().italic().strikethrough()\n      Text(\"cap\").textShadow(\"0 1px 3px rgb(0 0 0 / 0.8)\")\n    }",
        ),
    );
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    for call in ["m$underline(", "m$italic(", "m$strikethrough(", "m$textShadow("] {
        assert!(out.code.contains(call), "{call}: {}", out.code);
    }
}

#[test]
fn a_wrapping_stacks_gaps_and_a_pinned_view_are_drawn() {
    let out = build(
        "layout",
        &view(
            "VStack {\n      HStack { Text(\"a\") }.wrap().horizontalSpacing(.lg).verticalSpacing(.xs)\n      VStack { Text(\"pin\") }.position({ top: \"none\", leading: \"none\" })\n      VStack { Text(\"pin2\") }.position(right: .lg, top: .md)\n    }",
        ),
    );
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("m$verticalSpacing(m$horizontalSpacing("), "{}", out.code);
    assert!(
        out.code.contains("m$position(VStack(Text(\"pin\")), { top: \"none\", leading: \"none\" })"),
        "{}",
        out.code
    );
    assert!(out.code.contains("{ right: \"lg\", top: \"md\" }"), "{}", out.code);
}

#[test]
fn the_press_modifiers_are_drawn() {
    let out = build(
        "press",
        &view(
            "VStack {\n      VStack { Text(\"x\") }.onPress { }.pressFade(\"70\").cursor(.pointer).onDoubleTap { }\n      Button(\"Go\").tint(.neutral).inverted()\n    }",
        ),
    );
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    for call in ["m$pressFade(", "m$cursor(", "m$onDoubleTap(", "m$inverted("] {
        assert!(out.code.contains(call), "{call}: {}", out.code);
    }
}

/// `over: 0...120` is the record the runtime reads (`{ lowerBound, upperBound }`), and the values stay as written.
#[test]
fn a_view_that_follows_the_scroll_is_drawn() {
    let out = build("linked", &view("Text(\"avatar\").scrollLinked(over: 0...120, scale: 0.45, y: 16)"));
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(
        out.code.contains("{ over: { lowerBound: 0, upperBound: 120 }, scale: 0.45, y: 16 }"),
        "{}",
        out.code
    );
}
