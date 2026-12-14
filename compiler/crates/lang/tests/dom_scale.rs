//! `.scale(_:)` on the DOM (was B0960): the runtime's `m$scale`, CSS's own `scale` about the view's anchor, its layout the unscaled one's.

use std::path::PathBuf;

use bloom_lang::{Options, compile};

const MANIFEST: &str = "let package = Package(\n  name: \"Bench\",\n  platforms: [.web],\n  targets: [\n    .module(\"Scaled\"),\n  ]\n)\n";

fn build(name: &str, source: &str) -> bloom_lang::Output {
    let root: PathBuf = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("dom-scale").join(name);
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in [("Package.bloom", MANIFEST), ("Sources/Scaled/View.bloom", source)] {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }
    let path = root.join("Sources/Scaled/View.bloom");
    let options = Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    compile(&std::fs::read_to_string(&path).unwrap(), &path.to_string_lossy(), &options)
}

#[test]
fn a_scale_is_the_runtimes_m_scale() {
    let out = build(
        "token",
        "public struct Sample: View {\n  public var body: some View {\n    Text(\"a\").scale(.swell)\n  }\n}\n",
    );
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("m$scale(Text(\"a\"), \"swell\")"), "{}", out.code);
}
