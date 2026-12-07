//! Mention's `.environment(\.profileClient, client)`: `\.k` is the environment key `k` the file declares
//! or imports, as `@Environment(\.k)` reads it, so it asks for no struct (it was B0212, "which struct is
//! this key path into?"). The value is checked against the type the key holds, and a name that is no key
//! is B0202 with the way out. The same on TS and on the DOM renderer.

use std::path::{Path, PathBuf};

use bloom_lang::{Options, Platform, Renderer, compile};

fn package(name: &str, files: &[(&str, &str)]) -> PathBuf {
    let root = Path::new(env!("CARGO_TARGET_TMPDIR")).join("env-key-path").join(name);
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in files {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }
    root
}

const MANIFEST: &str = "let package = Package(\n  name: \"Bench\",\n  platforms: [.web],\n  targets: [\n    .module(\"Settings\"),\n  ]\n)\n";

fn view(body: &str) -> String {
    format!(
        "public let density = EnvironmentKey(\"density\", default: \"regular\")\n\nstruct Label: View {{\n  @Environment(\\.density) private var density\n  var body: some View {{ Text(density) }}\n}}\n\npublic struct Review: View {{\n  var body: some View {{\n    {body}\n  }}\n}}\n"
    )
}

fn build(name: &str, body: &str, renderer: Renderer) -> bloom_lang::Output {
    let source = view(body);
    let root = package(name, &[("Package.bloom", MANIFEST), ("Sources/Settings/Review.bloom", &source)]);
    let options = Options { renderer, platform: Some(Platform::Web), ..Options::default() };
    let path = root.join("Sources/Settings/Review.bloom");
    compile(&source, &path.to_string_lossy(), &options)
}

#[test]
fn a_key_path_is_the_environment_key_on_ts() {
    let out = build("ts", "Label().environment(\\.density, \"compact\")", Renderer::default());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains(".environment(density, \"compact\")"), "{}", out.code);
}

#[test]
fn a_key_path_is_the_environment_key_on_the_dom() {
    let out = build("dom", "VStack { Label() }.environment(\\.density, \"compact\")", Renderer::Dom);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("[density, \"compact\"]"), "{}", out.code);
}

#[test]
fn the_name_of_a_key_still_works_and_both_check_the_value() {
    let out = build("name", "Label().environment(density, \"compact\")", Renderer::default());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    for body in ["Label().environment(\\.density, 3)", "Label().environment(density, 3)"] {
        let out = build("typed", body, Renderer::default());
        assert!(out.diagnostics.iter().any(|d| d.code == "B0201"), "{body}: {:#?}", out.diagnostics);
    }
}

#[test]
fn a_key_path_that_is_no_key_says_what_to_import() {
    let out = build("missing", "Label().environment(\\.profileClient, \"x\")", Renderer::default());
    let [d] = out.diagnostics.as_slice() else { panic!("{:#?}", out.diagnostics) };
    assert_eq!(d.code, "B0202");
    assert!(d.help.as_deref().is_some_and(|h| h.contains("import the module that declares it")), "{d:#?}");
}
