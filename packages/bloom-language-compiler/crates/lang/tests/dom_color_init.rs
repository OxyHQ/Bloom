//! The DOM renderer's app colours (`Color(hex:)`, `Color(red:green:blue:)`, `Color(mix:with:by:)`): the CSS string it paints.

use std::path::{Path, PathBuf};

use bloom_lang::{Options, Renderer, compile};

fn package(name: &str, files: &[(&str, &str)]) -> PathBuf {
    let root = Path::new(env!("CARGO_TARGET_TMPDIR")).join("dom_color_init").join(name);
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in files {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }
    root
}

const MANIFEST: &str = r#"let package = Package(
  name: "Bench",
  platforms: [.web],
  targets: [
    .module("Settings"),
  ]
)
"#;

fn dom() -> Options {
    Options { renderer: Renderer::Dom, platform: Some(bloom_lang::Platform::Web), ..Options::default() }
}

fn build(root: &Path, file: &str, options: &Options) -> bloom_lang::Output {
    let path = root.join(file);
    let source = std::fs::read_to_string(&path).unwrap();
    compile(&source, &path.to_string_lossy(), options)
}

#[test]
fn an_app_colour_is_the_css_string_the_dom_paints() {
    let fixture = include_str!("fixtures/emit/color_init.bloom");
    let root = package(
        "an_app_colour_is_the_css_string_the_dom_paints",
        &[("Package.bloom", MANIFEST), ("Sources/Settings/Bubble.bloom", fixture)],
    );
    let out = build(&root, "Sources/Settings/Bubble.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    // Written out, the hex itself; computed, the DOM runtime's (a string, never React's token).
    assert!(js.contains("const VIOLET: string = \"#8b5cf6\";"), "{js}");
    assert!(js.contains("\"#f5f5f5\"") && js.contains("\"#8b5cf680\"") && js.contains("\"#8c5cf5\""), "{js}");
    assert!(js.contains("colorHex(") && js.contains("colorRGB("), "{js}");
    assert!(!js.contains("@oxy.so/bloom-language\"") && !js.contains("/core\""), "{js}");
    let imports: Vec<&str> =
        js.lines().filter(|l| l.contains("from \"@oxy.so/bloom-language/dom\"")).collect();
    assert!(imports.iter().any(|l| l.contains("colorHex") && l.contains("colorRGB")), "{js}");
}

const MIX: &str = r##"
public struct TrustBadge: View {
  let score: Double
  let tail: Color

  var body: some View {
    HStack {
      Icon("shield").foreground(Color(mix: .muted, with: Color(hex: "#0095F6"), by: (score - 1) / 99))
      Text("fixed").foreground(Color(mix: .muted, with: .primary, by: 0.25))
      Text("fade").background(Color(mix: tail, with: Color(red: 1, green: 0, blue: 0), by: 0.5))
    }
  }
}
"##;

#[test]
fn a_mix_is_the_runtimes_color_mix_over_both_colours() {
    let root = package(
        "a_mix_is_the_runtimes_color_mix_over_both_colours",
        &[("Package.bloom", MANIFEST), ("Sources/Settings/Badge.bloom", MIX)],
    );
    let out = build(&root, "Sources/Settings/Badge.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    // A role stays its token (the runtime turns it into its theme variable), a computed
    // fraction is the runtime's to clamp; the DOM runtime's, never React's.
    assert!(js.contains("colorMix(\"muted\", \"#0095f6\", (props.score - 1) / 99)"), "{js}");
    assert!(js.contains("colorMix(\"muted\", \"primary\", 0.25)"), "{js}");
    assert!(js.contains("colorMix(props.tail, \"#ff0000\", 0.5)"), "{js}");
    assert!(!js.contains("@oxy.so/bloom-language\"") && !js.contains("/core\""), "{js}");
    let imports: Vec<&str> =
        js.lines().filter(|l| l.contains("from \"@oxy.so/bloom-language/dom\"")).collect();
    assert!(imports.iter().any(|l| l.contains("colorMix")), "{js}");
}

#[test]
fn react_does_not_draw_a_mix() {
    let root = package(
        "react_does_not_draw_a_mix",
        &[("Package.bloom", MANIFEST), ("Sources/Settings/Badge.bloom", MIX)],
    );
    let out = build(&root, "Sources/Settings/Badge.bloom", &Options::default());
    let messages: Vec<&str> = out.diagnostics.iter().map(|d| d.message.as_str()).collect();
    assert!(
        out.diagnostics.iter().all(|d| d.code == "B0960")
            && messages.iter().any(|m| m.contains("the React renderer does not draw `Color(mix:with:by:)`")),
        "{messages:#?}"
    );
}

const PAIR: &str = r##"
public struct GoldCheck: View {
  let tail: Color

  var body: some View {
    HStack {
      Icon("shield").foreground(Color(light: Color(hex: "#9b6b00"), dark: Color(hex: "#e5b544")))
      Text("role").foreground(Color(light: .foreground, dark: .background))
      Text("fade").background(Color(light: tail, dark: Color(mix: .muted, with: .primary, by: 0.5)))
    }
  }
}
"##;

#[test]
fn a_pair_is_the_runtimes_color_pair_over_both_colours() {
    let root = package(
        "a_pair_is_the_runtimes_color_pair_over_both_colours",
        &[("Package.bloom", MANIFEST), ("Sources/Settings/Gold.bloom", PAIR)],
    );
    let out = build(&root, "Sources/Settings/Gold.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    // A role stays its token (the runtime turns it into its theme variable); the DOM runtime's,
    // never React's.
    assert!(js.contains("colorPair(\"#9b6b00\", \"#e5b544\")"), "{js}");
    assert!(js.contains("colorPair(\"foreground\", \"background\")"), "{js}");
    assert!(js.contains("colorPair(props.tail, colorMix(\"muted\", \"primary\", 0.5))"), "{js}");
    assert!(!js.contains("@oxy.so/bloom-language\"") && !js.contains("/core\""), "{js}");
    let imports: Vec<&str> =
        js.lines().filter(|l| l.contains("from \"@oxy.so/bloom-language/dom\"")).collect();
    assert!(imports.iter().any(|l| l.contains("colorPair")), "{js}");
}

#[test]
fn react_does_not_draw_a_pair() {
    let root = package(
        "react_does_not_draw_a_pair",
        &[("Package.bloom", MANIFEST), ("Sources/Settings/Gold.bloom", PAIR)],
    );
    let out = build(&root, "Sources/Settings/Gold.bloom", &Options::default());
    let messages: Vec<&str> = out.diagnostics.iter().map(|d| d.message.as_str()).collect();
    assert!(
        out.diagnostics.iter().all(|d| d.code == "B0960")
            && messages.iter().any(|m| m.contains("the React renderer does not draw `Color(light:dark:)`")),
        "{messages:#?}"
    );
}
