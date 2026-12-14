//! The DOM renderer (ADR 0004): a closure given to a call is read by that call now, so what it reads is what the call's value reads.
//! `["/compose"].contains(where: { $0 == pathname })` as a view's prop is a getter, as the trailing `contains { … }` is: an eager prop
//! would read `pathname` while the parent builds the view, and the parent's region would build the whole view again at each change of
//! it (Mention's shell, built again at each navigation, which disposes the stack and writes the pathname again: a loop).

use std::path::PathBuf;

use bloom_lang::{Options, compile};

fn package(name: &str, files: &[(&str, &str)]) -> PathBuf {
    let root =
        bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("dom_closure_argument_reads").join(name);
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

#[test]
fn a_prop_whose_closure_argument_reads_state_is_a_getter() {
    let root = package(
        "closure_argument",
        &[
            ("Package.bloom", MANIFEST),
            (
                "Sources/Shell/Shell.bloom",
                r#"struct Frame: View {
  let fullScreen: Bool
  let immersive: Bool
  let onGo: (String) -> Void

  var body: some View { Text(fullScreen ? "full" : "framed") }
}

public struct Root: View {
  @Environment(\.pathname) private var pathname

  var body: some View {
    Frame(
      fullScreen: ["/compose", "/welcome"].contains(where: { route in pathname == route || pathname.hasPrefix("\(route)/") }),
      immersive: ["/videos"].contains { route in pathname == route },
      onGo: { id in print(id) },
    )
  }
}
"#,
            ),
        ],
    );
    let path = root.join("Sources/Shell/Shell.bloom");
    let source = std::fs::read_to_string(&path).unwrap();
    let out = compile(
        &source,
        &path.to_string_lossy(),
        &Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() },
    );
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    // The closure argument's reads make the prop a getter, read where the view uses it, as the trailing closure's do.
    assert!(js.contains("get fullScreen() {"), "{js}");
    assert!(js.contains("get immersive() {"), "{js}");
    // A closure that is the prop's value is a function the view calls later: given as it is.
    assert!(js.contains("onGo: $fn0"), "{js}");
}
