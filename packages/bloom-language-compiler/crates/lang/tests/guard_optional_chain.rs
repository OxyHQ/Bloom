//! A `guard` or `if` of several `let`s, each read through an optional chain: one condition, the
//! later ones read only when the earlier hold, and TypeScript the language can parse.

use std::path::{Path, PathBuf};

use bloom_lang::{Options, compile};

const MANIFEST: &str = r#"let package = Package(
  name: "App",
  targets: [
    .app("App", dependencies: ["Model"]),
    .module("Model"),
  ]
)
"#;

fn package(name: &str, files: &[(&str, &str)]) -> PathBuf {
    let root = Path::new(env!("CARGO_TARGET_TMPDIR")).join("guard-optional-chain").join(name);
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in [("Package.bloom", MANIFEST)].iter().chain(files) {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }
    root
}

const SOURCE: &str = r#"public func both(_ payload: JSONValue?) -> String? {
  guard let o = payload?.object else { return none }
  guard let token = o["a"]?.string, let e = o["b"]?.string else { return none }
  return "\(token)\(e)"
}
"#;

#[test]
fn two_optional_chain_bindings_of_one_guard_are_valid_typescript() {
    let root = package("two", &[("Sources/Model/Both.bloom", SOURCE)]);
    let path = root.join("Sources/Model/Both.bloom");
    let options = Options { root: Some(root.clone()), library: true, ..Options::default() };
    let out = compile(SOURCE, &path.to_string_lossy(), &options);
    assert!(
        out.diagnostics.is_empty(),
        "{:?}",
        out.diagnostics.iter().map(|d| &d.rendered).collect::<Vec<_>>()
    );
    // `bloomc build --lib --emit ts` reads the module as TypeScript to map its specifiers.
    let ts = bloom_language_compiler::strip::rewrite_typescript(&out.code, "Both.ts", &mut |s| {
        Some(s.to_string())
    });
    assert!(ts.is_ok(), "{:?}\n{}", ts.err(), out.code);
}

const AWAITING: &str = r#"public func later(_ key: String) async -> String? { key }

public func chain(_ payload: JSONValue?) async -> String? {
  guard let o = payload?.object, let key = o["k"]?.string, let value = await later(key), let tail = o["t"]?.string else { return none }
  return "\(value)\(tail)"
}

public func plain(_ payload: JSONValue?) -> Int {
  if let o = payload?.object, let n = o["n"]?.int, n > 0, let m = o["m"]?.int { return n + m }
  return 0
}
"#;

/// A clause that needs statements of its own (a subscript's optional chain, an await) is computed
/// in place, in a function called there, whose parentheses close once.
#[test]
fn a_clause_with_statements_of_its_own_is_one_balanced_operand() {
    let root = package("awaiting", &[("Sources/Model/Chain.bloom", AWAITING)]);
    let path = root.join("Sources/Model/Chain.bloom");
    let options = Options { root: Some(root.clone()), library: true, ..Options::default() };
    let out = compile(AWAITING, &path.to_string_lossy(), &options);
    assert!(
        out.diagnostics.is_empty(),
        "{:?}",
        out.diagnostics.iter().map(|d| &d.rendered).collect::<Vec<_>>()
    );
    let ts = bloom_language_compiler::strip::rewrite_typescript(&out.code, "Chain.ts", &mut |s| {
        Some(s.to_string())
    });
    assert!(ts.is_ok(), "{:?}\n{}", ts.err(), out.code);
    // The same module for the DOM, which has its own lowering of a condition's clauses.
    let dom = Options { renderer: bloom_lang::Renderer::Dom, ..options };
    let out = compile(AWAITING, &path.to_string_lossy(), &dom);
    assert!(
        out.diagnostics.is_empty(),
        "{:?}",
        out.diagnostics.iter().map(|d| &d.rendered).collect::<Vec<_>>()
    );
    let ts = bloom_language_compiler::strip::rewrite_typescript(&out.code, "Chain.ts", &mut |s| {
        Some(s.to_string())
    });
    assert!(ts.is_ok(), "{:?}\n{}", ts.err(), out.code);
}
