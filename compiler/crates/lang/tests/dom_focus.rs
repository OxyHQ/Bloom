//! The D-pad's focus on the DOM (`docs/tv.mdx` §2): each focus modifier is the runtime's own (`focus.ts`), and `.onMoveCommand`'s
//! direction compares with its set's tokens (`direction == .left` is the string `"left"`).

use std::path::PathBuf;

use bloom_lang::{Options, compile};

fn package(name: &str, files: &[(&str, &str)]) -> PathBuf {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("dom_focus").join(name);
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
    .module("Rows"),
  ]
)
"#;

#[test]
fn the_focus_modifiers_are_the_runtimes() {
    let source = "public struct Row: View {\n  @State private var seen = \"\"\n  var body: some View {\n    HStack {\n      Text(\"a\").focusable().defaultFocus()\n      Text(seen)\n        .focusable(false)\n        .onMoveCommand { direction in\n          if direction == .left { seen = \"left\" }\n        }\n        .onPlayPauseCommand { seen = \"play\" }\n        .onExitCommand { seen = \"\" }\n    }\n    .focusSection()\n    .onFocusChange { focused in seen = focused ? \"in\" : \"out\" }\n  }\n}\n";
    let root = package("modifiers", &[("Package.bloom", MANIFEST), ("Sources/Rows/Row.bloom", source)]);
    let path = root.join("Sources/Rows/Row.bloom");
    let options = Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    let out = compile(source, &path.to_string_lossy(), &options);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    for call in [
        "m$focusable(",
        "m$defaultFocus(",
        "m$focusSection(",
        "m$onMoveCommand(",
        "m$onPlayPauseCommand(",
        "m$onExitCommand(",
        "m$onFocusChange(",
    ] {
        assert!(js.contains(call), "{call} in {js}");
    }
    assert!(js.contains("\"left\""), "{js}");
}

/// `.focused($on)` on any view is the runtime's `m$focused`, handed the binding as `[get, set]` (a field takes it as its own, any other
/// view binds its keyboard focus).
#[test]
fn focused_binds_any_view_s_focus() {
    let source = "public struct Row: View {\n  @State private var first = false\n  var body: some View {\n    HStack {\n      Button(\"a\").onPress {}.focused($first)\n      Text(\"b\").focusable()\n    }\n  }\n}\n";
    let root = package("focused", &[("Package.bloom", MANIFEST), ("Sources/Rows/Row.bloom", source)]);
    let path = root.join("Sources/Rows/Row.bloom");
    let options = Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    let out = compile(source, &path.to_string_lossy(), &options);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("m$focused("), "{}", out.code);
}
