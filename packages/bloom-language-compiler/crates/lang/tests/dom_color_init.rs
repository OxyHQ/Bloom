//! The DOM renderer's app colours (`Color(hex:)`, `Color(red:green:blue:)`): the CSS string it paints.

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
