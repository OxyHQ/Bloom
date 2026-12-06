//! `ErrorBoundary` on the DOM: the compiler gives the content to the runtime as one function (so the boundary builds it, catches an
//! error thrown while it is built and builds it again on a retry), its modifiers are the runtime's own `m$…`, and the fallback's closure
//! is a closure of the failure.

use std::path::{Path, PathBuf};

use bloom_lang::{Options, Renderer, compile};

const MANIFEST: &str = r#"let package = Package(
  name: "Bench",
  platforms: [.web],
  targets: [
    .module("Settings"),
  ]
)
"#;

fn package(name: &str, files: &[(&str, &str)]) -> PathBuf {
    let root = Path::new(env!("CARGO_TARGET_TMPDIR")).join("dom-error-boundary").join(name);
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in files {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }
    root
}

fn build(name: &str, source: &str) -> bloom_lang::Output {
    let root = package(name, &[("Package.bloom", MANIFEST), ("Sources/Settings/View.bloom", source)]);
    let path = root.join("Sources/Settings/View.bloom");
    let options =
        Options { renderer: Renderer::Dom, platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    compile(&std::fs::read_to_string(&path).unwrap(), &path.to_string_lossy(), &options)
}

#[test]
fn the_content_is_one_function_the_boundary_builds() {
    let source = "public struct Feed: View {\n  @State private var account = \"a\"\n  public var body: some View {\n    ErrorBoundary {\n      Text(\"feed\")\n      Text(account)\n    }\n    .resetKey(account)\n    .title(\"Feed failed\")\n    .message(\"Try again\")\n    .retryLabel(\"Retry\")\n  }\n}\n";
    let out = build("content", source);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    // The children are inside the function the boundary is given, not built before it.
    assert!(js.contains("ErrorBoundary(() => ["), "{js}");
    assert!(js.contains("] as const)"), "{js}");
    for modifier in ["m$resetKey(", "m$title(", "m$message(", "m$retryLabel("] {
        assert!(js.contains(modifier), "{modifier}: {js}");
    }
    assert!(!js.contains("\"react"), "{js}");
}

#[test]
fn the_fallback_and_the_error_report_are_closures_of_the_failure() {
    let source = "public struct Row: View {\n  var onCrash: (String) -> Void = { _ in }\n  public var body: some View {\n    ErrorBoundary { Text(\"row\") }\n      .onError { error, info in onCrash(error.message) }\n      .fallback { context in\n        Button(Text(\"Tap to retry\")).onPress(context.retry)\n      }\n  }\n}\n";
    let out = build("fallback", source);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    assert!(js.contains("m$onError("), "{js}");
    assert!(js.contains("m$fallback("), "{js}");
    assert!(js.contains("(context) =>") || js.contains("context =>"), "{js}");
    assert!(js.contains("context.retry"), "{js}");
}

#[test]
fn a_static_view_is_a_fallback_too() {
    let source = "public struct Row: View {\n  public var body: some View {\n    ErrorBoundary { Text(\"row\") }.fallback(Text(\"gone\"))\n  }\n}\n";
    let out = build("static", source);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("m$fallback("), "{}", out.code);
}
