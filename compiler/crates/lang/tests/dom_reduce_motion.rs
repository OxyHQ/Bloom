//! `@Environment(\.accessibilityReduceMotion)` on the DOM: the runtime's `$reduceMotion()`, a getter that follows the page's
//! `prefers-reduced-motion`, read where the view reads it.

use std::path::PathBuf;

use bloom_lang::{Options, compile};

fn package(name: &str, files: &[(&str, &str)]) -> PathBuf {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("dom_reduce_motion").join(name);
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in files {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }
    root
}

const MANIFEST: &str =
    "let package = Package(\n  name: \"Bench\",\n  platforms: [.web],\n  targets: [.module(\"Slides\")]\n)\n";

#[test]
fn reduce_motion_is_the_pages_preference_as_a_getter() {
    let source = r#"public struct Slides: View {
  @Environment(\.accessibilityReduceMotion) var reduceMotion

  public var body: some View {
    Text(reduceMotion ? "still" : "playing")
  }
}
"#;
    let root = package("getter", &[("Package.bloom", MANIFEST), ("Sources/Slides/Slides.bloom", source)]);
    let path = root.join("Sources/Slides/Slides.bloom");
    let options = Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    let out = compile(source, &path.to_string_lossy(), &options);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("const reduceMotion = $reduceMotion();"), "{}", out.code);
    assert!(out.code.contains("reduceMotion()"), "read as a getter: {}", out.code);
}
