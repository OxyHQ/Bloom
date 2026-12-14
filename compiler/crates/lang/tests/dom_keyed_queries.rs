//! A view's keyed queries on the DOM renderer, observed with no React (`$observe` over the std's
//! readers). (Its own file, not `dom.rs`: tests appended to one shared file made every pair of PRs
//! conflict.)

use std::path::{Path, PathBuf};

use bloom_lang::{Options, compile};

fn package(name: &str, files: &[(&str, &str)]) -> PathBuf {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("dom_keyed_queries").join(name);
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
    Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() }
}

fn build(root: &Path, file: &str, options: &Options) -> bloom_lang::Output {
    let path = root.join(file);
    let source = std::fs::read_to_string(&path).unwrap();
    compile(&source, &path.to_string_lossy(), options)
}

/// End to end on the bench (`Settings/Queried`): a page that reads one keyed query whose key
/// reads a state compiles for the DOM with no hook and no React, the query an observation under
/// `$observe` read as a getter. Its bundle (`bloom build web --renderer dom`, which fails on a
/// bundle that reaches React) is 23.3 KiB min / 8.1 KiB gzip, parity 0 with the React path in
/// light and dark, and "Next" moves the key on both paths alike (lang-dom-6, with #1247).
#[test]
fn a_page_reading_a_keyed_query_reaches_no_react() {
    let source = include_str!("../../../bench/noreact/app/Sources/Settings/Queried.bloom");
    let root = package("queried", &[("Package.bloom", MANIFEST), ("Sources/Settings/Queried.bloom", source)]);
    let out = build(&root, "Sources/Settings/Queried.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    assert!(js.contains("const feed = $observe(($prev, $onChange) => "), "{js}");
    assert!(js.contains("observeKeyedQuery("), "{js}");
    // The hook is neither called nor imported: its reader runs in its place.
    assert!(!js.contains("useKeyedQuery"), "{js}");
    assert!(!js.contains("\"react"), "{js}");
    // The key reads the page's state where the observation is made, so a new page re-observes.
    assert!(js.contains("page()"), "{js}");
}
