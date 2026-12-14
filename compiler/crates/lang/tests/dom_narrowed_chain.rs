//! A member chain narrowed present (`if a?.id != none { … a?.id == b … }`) is written with TS's `!` closing the chain
//! (`a()?.id! === b()`), compared on either side, with `==` and `!=`, and through two optional links (`a?.next?.code`).
//! `bloom dev web` serves the page through the compiler's own type eraser (`strip_types`), which once left a `!` that closes
//! an optional chain where it was (`a?.id! === b`): a browser stopped at it, and the page never drew (Mention's dev server).

use std::path::PathBuf;

use bloom_lang::{Options, compile};

fn package(name: &str, files: &[(&str, &str)]) -> PathBuf {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("dom_narrowed_chain").join(name);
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

const SOURCE: &str = r#"struct Item: Equatable {
  let id: String?
  let next: Next?
}

struct Next: Equatable {
  let code: String?
}

public struct Home: View {
  @State private var a: Item? = none
  @State private var b = "x"

  var body: some View {
    VStack {
      if a?.id != none {
        if a?.id == b { Text("eq") }
        if a?.id != b { Text("ne") }
        if b == a?.id { Text("eq, the other side") }
        if b != a?.id { Text("ne, the other side") }
      }
      if a?.next?.code != none, a?.next?.code == b { Text("two links") }
    }
  }
}
"#;

#[test]
fn a_narrowed_chain_compared_either_way_is_javascript_once_erased() {
    let root = package("narrowed", &[("Package.bloom", MANIFEST), ("Sources/Shell/Home.bloom", SOURCE)]);
    let path = root.join("Sources/Shell/Home.bloom");
    let options = Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    let out = compile(SOURCE, &path.to_string_lossy(), &options);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let ts = out.code;
    for written in [
        "a()?.id! === b()",
        "a()?.id! !== b()",
        "b() === a()?.id!",
        "b() !== a()?.id!",
        "a()?.next?.code! === b()",
    ] {
        assert!(ts.contains(written), "{written} in {ts}");
    }
    // What the dev server serves: the same comparisons, with no `!` left but the operators'.
    let js = bloom_language_compiler::strip_types(&ts, "Home.bloom.ts").expect("erased");
    for served in [
        "a()?.id === b()",
        "a()?.id !== b()",
        "b() === a()?.id",
        "b() !== a()?.id",
        "a()?.next?.code === b()",
    ] {
        assert!(js.contains(served), "{served} in {js}");
    }
    assert!(!js.replace("!==", "").replace("!=", "").contains("?.id!"), "{js}");
    assert!(!js.contains("code!"), "{js}");
}
