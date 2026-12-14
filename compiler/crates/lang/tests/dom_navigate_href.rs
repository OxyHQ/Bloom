//! `push(href:)` and `replace(href:)` on the DOM (were B0960): the runtime's `navigationAddress`, in a view and in a free function, and
//! `.blur(radius)` beside `.blur()`.

use std::path::PathBuf;

use bloom_lang::{Options, compile};

const MANIFEST: &str = r#"let package = Package(
  name: "Bench",
  platforms: [.web],
  targets: [
    .module("Moves"),
  ]
)
"#;

fn build(name: &str, source: &str) -> bloom_lang::Output {
    let root: PathBuf =
        bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("dom-navigate-href").join(name);
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in [("Package.bloom", MANIFEST), ("Sources/Moves/View.bloom", source)] {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }
    let path = root.join("Sources/Moves/View.bloom");
    let options = Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    compile(&std::fs::read_to_string(&path).unwrap(), &path.to_string_lossy(), &options)
}

#[test]
fn push_and_replace_by_address_are_the_runtimes_navigation_address() {
    let out = build(
        "moves",
        "public struct Sample: View {\n  public var body: some View {\n    VStack {\n      Button(\"Go\") { push(href: \"/p/42\") }\n      Button(\"Swap\") { replace(href: \"/login\") }\n    }\n  }\n}\n\npublic func goFree(_ to: String) { push(href: to) }\n",
    );
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("navigationAddress(\"/p/42\")"), "{}", out.code);
    assert!(out.code.contains("navigationAddress(\"/login\", true)"), "{}", out.code);
    assert!(out.code.contains("navigationAddress(to)"), "{}", out.code);
}

#[test]
fn blur_with_a_radius_passes_it_and_without_is_the_material() {
    let out = build(
        "blur",
        "public struct Sample: View {\n  public var body: some View {\n    VStack {\n      Text(\"a\").blur(24)\n      Text(\"b\").blur()\n    }\n  }\n}\n",
    );
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("m$blur(Text(\"a\"), 24)"), "{}", out.code);
    assert!(out.code.contains("m$blur(Text(\"b\"))"), "{}", out.code);
}
