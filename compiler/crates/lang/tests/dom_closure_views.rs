//! The DOM renderer (ADR 0004) and closures that build or compute what a view draws.
//!
//! - A closure that returns a view, written outside any view (a row's `icon: { _, size in Icon(glyph).size(size) }` built by a plain
//!   function, as BloomUI's `SidebarNavItem` takes it), draws its nodes with the runtime's own: it once imported the kit's `Icon` from
//!   the language's `/core` beside the runtime's `Icon`, a duplicate import, a SyntaxError that stopped the page (Peable's Orbit).
//! - A `let` in a view's body computed by a closure called where it stands (`let loading: Bool = { if case .loading = load { … } }()`)
//!   reads what the closure reads: it once was a constant read while the view was built, so the figures it fed never followed a load
//!   (Orbit's Home stayed on its skeletons).

use std::path::{Path, PathBuf};

use bloom_lang::{Options, compile};

fn package(name: &str, files: &[(&str, &str)]) -> PathBuf {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("dom_closure_views").join(name);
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
    .module("Shell"),
  ]
)
"#;

fn build(root: &Path, file: &str) -> bloom_lang::Output {
    let path = root.join(file);
    let source = std::fs::read_to_string(&path).unwrap();
    let options = Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    compile(&source, &path.to_string_lossy(), &options)
}

#[test]
fn a_view_built_in_a_closure_outside_any_view_is_the_runtimes() {
    let root = package(
        "closure_view",
        &[
            ("Package.bloom", MANIFEST),
            (
                "Sources/Shell/Rows.bloom",
                r#"public struct Row {
  public let id: String
  public let icon: (Bool, IconSize) -> View
}

public func rowOf(_ id: String, _ glyph: Glyph) -> Row {
  return Row(id: id, icon: { _, size in Icon(glyph).size(size) })
}

public struct Rows: View {
  var body: some View {
    let rows = [rowOf("a", .home5), rowOf("b", .bank)]
    VStack {
      Icon(.bank)
      for row in rows { row.icon(false, .md) }
    }
  }
}
"#,
            ),
        ],
    );
    let out = build(&root, "Sources/Shell/Rows.bloom");
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    // The closure's node is the runtime's, its modifier the runtime's function.
    assert!(js.contains("=> m$size(Icon(glyph), size)"), "{js}");
    // `Icon` is imported once, from the runtime: never again from the language's `/core`.
    assert!(!js.contains("@oxy.so/bloom-language/core"), "{js}");
    let imports = js.lines().filter(|l| l.starts_with("import {") && l.contains(" Icon,")).count();
    assert_eq!(imports, 1, "{js}");
}

#[test]
fn a_let_computed_by_a_called_closure_follows_what_it_reads() {
    let root = package(
        "called_closure",
        &[
            ("Package.bloom", MANIFEST),
            (
                "Sources/Shell/Home.bloom",
                r#"enum Load {
  case loading
  case ready(Int)
}

public struct Home: View {
  @State private var load: Load = .loading

  var body: some View {
    let loading: Bool = { if case .loading = load { return true } else { return false } }()
    let value: Int = { if case let .ready(n) = load { return n } else { return 0 } }()
    let fixed: Int = { 1 + 2 }()
    VStack {
      Text(loading ? "…" : "\(value + fixed)")
    }
    .task { load = .ready(3) }
  }
}
"#,
            ),
        ],
    );
    let out = build(&root, "Sources/Shell/Home.bloom");
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    // Each reads `load`: a derived value the text reads again when it changes.
    assert!(js.contains("const loading = $derive("), "{js}");
    assert!(js.contains("const value = $derive("), "{js}");
    assert!(js.contains("loading() ?"), "{js}");
    // A closure that reads nothing that changes is still computed once.
    assert!(js.contains("const fixed = "), "{js}");
    assert!(!js.contains("const fixed = $derive("), "{js}");
}
