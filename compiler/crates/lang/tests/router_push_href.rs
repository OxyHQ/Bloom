//! `push(href: "/post/42")` and `replace(href:)`: the language router's moves for an app of
//! expo-router's file routes (`$push`, `$replace` of `@oxy.so/bloom-language/router`), beside the
//! standard library's `push(route)` of a `Routable` enum, which the label tells apart.

use std::path::{Path, PathBuf};

use bloom_lang::{Options, compile};

fn package(name: &str, files: &[(&str, &str)]) -> PathBuf {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("push-href").join(name);
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in files {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }
    root
}

fn build(root: &Path, file: &str) -> bloom_lang::Output {
    let path = root.join(file);
    let source = std::fs::read_to_string(&path).unwrap();
    compile(&source, &path.to_string_lossy(), &Options::default())
}

fn rendered(out: &bloom_lang::Output) -> String {
    out.diagnostics.iter().map(|d| d.rendered.as_str()).collect::<Vec<_>>().join("\n")
}

const MANIFEST: &str = "let package = Package(\n  name: \"App\",\n  targets: [.app(\"App\")]\n)\n";

#[test]
fn a_path_is_a_string() {
    let source = "public func go(n: Int) {\n  push(href: n)\n}\n";
    let root = package("typed", &[("Package.bloom", MANIFEST), ("Sources/App/Go.bloom", source)]);
    let out = build(&root, "Sources/App/Go.bloom");
    assert!(out.diagnostics.iter().any(|d| d.code == "B0201"), "{}", rendered(&out));
}

/// A function of the file's own that takes an `href:` is the one called.
#[test]
fn a_files_own_push_href_wins() {
    let source = "func push(href: String) {}\npublic func go() {\n  push(href: \"/a\")\n}\n";
    let root = package("own", &[("Package.bloom", MANIFEST), ("Sources/App/Go.bloom", source)]);
    let out = build(&root, "Sources/App/Go.bloom");
    assert!(out.diagnostics.is_empty(), "{}", rendered(&out));
    assert!(!out.code.contains("$push"), "{}", out.code);
    assert!(out.code.contains("push(\"/a\")"), "{}", out.code);
}

/// The DOM goes by the runtime's `navigationAddress` (was B0960), from a free function as from a view.
#[test]
fn the_dom_renderer_goes_by_the_runtimes_address() {
    let source = "public func go() {\n  push(href: \"/a\")\n  replace(href: \"/b\")\n}\n";
    let options = Options { platform: Some(bloom_lang::Platform::Web), ..Default::default() };
    let out = compile(source, "Go.bloom", &options);
    assert!(!out.diagnostics.iter().any(|d| d.code == "B0960"), "{}", rendered(&out));
    assert!(out.code.contains("navigationAddress(\"/a\")"), "{}", out.code);
    assert!(out.code.contains("navigationAddress(\"/b\", true)"), "{}", out.code);
}
