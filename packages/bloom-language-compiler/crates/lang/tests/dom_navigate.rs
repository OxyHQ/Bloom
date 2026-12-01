//! `navigate(…)` on the DOM and on React: a press takes it, and called (`navigate(…)()`) it goes
//! there now, through the view's router on React. (Its own file, not `dom.rs`: tests appended to
//! one shared file made every pair of PRs conflict.)

use std::path::{Path, PathBuf};

use bloom_lang::{Options, Renderer, compile};

fn package(name: &str, files: &[(&str, &str)]) -> PathBuf {
    let root = Path::new(env!("CARGO_TARGET_TMPDIR")).join("dom_navigate").join(name);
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
    Options { renderer: Renderer::Dom, platform: Some(bloom_lang::Platform::Web), ..Options::default() }
}

fn build(root: &Path, file: &str, options: &Options) -> bloom_lang::Output {
    let path = root.join(file);
    let source = std::fs::read_to_string(&path).unwrap();
    compile(&source, &path.to_string_lossy(), options)
}

/// `navigate(…)` on the DOM is the DOM runtime's `$navigate` (no expo-router, no React): a press takes it, and
/// called (`navigate(…)()`) it is a handler's line that goes there now. On React it is the router
/// entry's, called the same way. Called with arguments it is B0207; as a builder line, B0201.
#[test]
fn a_called_navigate_goes_there_on_the_dom_and_on_react() {
    let source = "public struct Trends: View {\n  let term: String\n  @State private var opened = 0\n  var body: some View {\n    VStack {\n      Button(\"Open\") { opened += 1; navigate(\"/t/[name]\", name: term)() }\n      Button(\"Home\").onPress(navigate(\"/\"))\n    }\n  }\n}\n";
    let root =
        package("navigate-called", &[("Package.bloom", MANIFEST), ("Sources/Settings/Trends.bloom", source)]);
    let out = build(&root, "Sources/Settings/Trends.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    // The DOM runtime's `$navigate` (#1323): a press thunk, so called it goes there now.
    assert!(js.contains("$navigate(() => [\"/t/[name]\", { name: props.term }] as const)();"), "{js}");
    assert!(js.contains("m$onPress(Button(\"Home\"), $navigate(() => [\"/\"] as const))"), "{js}");
    assert!(!js.contains("bloom-language/router") && !js.contains("\"react"), "{js}");

    let react = Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    let out = build(&root, "Sources/Settings/Trends.bloom", &react);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("import { navigate } from \"@oxy.so/bloom-language/router\";"), "{}", out.code);
    assert!(out.code.contains("navigate(\"/t/[name]\", { name: term })();"), "{}", out.code);

    let bad = "public struct Bad: View {\n  var body: some View {\n    VStack {\n      Button(\"A\") { navigate(\"/x\")(1) }\n      VStack { navigate(\"/y\")() }\n    }\n  }\n}\n";
    let root =
        package("navigate-called-bad", &[("Package.bloom", MANIFEST), ("Sources/Settings/Bad.bloom", bad)]);
    let out = build(&root, "Sources/Settings/Bad.bloom", &dom());
    let codes: Vec<&str> = out.diagnostics.iter().map(|d| d.code).collect();
    assert!(codes.contains(&"B0207"), "{:#?}", out.diagnostics);
    assert!(codes.contains(&"B0201"), "{:#?}", out.diagnostics);
}

/// `navigate(…, replace: true)`: in place of the screen in front. `replace` is a Bool option, not a
/// route parameter (never B0702), passed as the runtime's third argument on the DOM and React.
#[test]
fn navigate_replace_is_an_option() {
    let source = "public struct Find: View {\n  let q: String\n  var body: some View {\n    VStack {\n      Button(\"Go\") { navigate(\"/search\", q: q, replace: true)() }\n      Button(\"Home\").onPress(navigate(\"/\", replace: true))\n    }\n  }\n}\n";
    let root =
        package("navigate-replace", &[("Package.bloom", MANIFEST), ("Sources/Settings/Find.bloom", source)]);
    let out = build(&root, "Sources/Settings/Find.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(
        out.code.contains("$navigate(() => [\"/search\", { q: props.q }, { replace: true }] as const)()"),
        "{}",
        out.code
    );
    assert!(
        out.code.contains("$navigate(() => [\"/\", undefined, { replace: true }] as const)"),
        "{}",
        out.code
    );
    let react = Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    let out = build(&root, "Sources/Settings/Find.bloom", &react);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("navigate(\"/search\", { q: q }, { replace: true })()"), "{}", out.code);

    let bad = "public struct Bad: View {\n  var body: some View {\n    Button(\"Go\") { navigate(\"/x\", replace: \"yes\")() }\n  }\n}\n";
    let root =
        package("navigate-replace-bad", &[("Package.bloom", MANIFEST), ("Sources/Settings/Bad.bloom", bad)]);
    let out = build(&root, "Sources/Settings/Bad.bloom", &dom());
    assert!(out.diagnostics.iter().any(|d| d.code == "B0201"), "{:#?}", out.diagnostics);
}
