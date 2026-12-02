//! `JSONValue` is `Codable`: the standard library's pass-through codec for free-form JSON (shared
//! types, ruling 7).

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
    let root = Path::new(env!("CARGO_TARGET_TMPDIR")).join("codable-json-value").join(name);
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in [("Package.bloom", MANIFEST)].iter().chain(files) {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }
    root
}

fn rendered(output: &bloom_lang::Output) -> String {
    output.diagnostics.iter().map(|d| d.rendered.as_str()).collect::<Vec<_>>().join("\n")
}
/// `actual` against the golden `tests/fixtures/stdlib/<name>` (`BLOOM_BLESS=1` rewrites it).
fn stdlib_golden(name: &str, actual: &str) {
    let golden = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/stdlib").join(name);
    if std::env::var_os("BLOOM_BLESS").is_some() {
        std::fs::write(&golden, actual).unwrap();
    }
    assert_eq!(std::fs::read_to_string(&golden).unwrap_or_default(), actual, "{name}");
}

const JSON_VALUE_FIELDS: &str = r#"public struct ModuleRef: Codable, Equatable {
  public let id: String
  public let params: [String: JSONValue]? = none
  public let raw: JSONValue
  public let items: [JSONValue]
}
"#;

#[test]
fn a_json_value_field_is_coded_as_it_is() {
    // `JSONValue`'s codec is the standard library's pass-through (`JSONValue.decode`/`encode`),
    // composed like any other type's, on React's TS and on the DOM's alike.
    let root = package("json-value", &[("Sources/Model/ModuleRef.bloom", JSON_VALUE_FIELDS)]);
    let path = root.join("Sources/Model/ModuleRef.bloom");
    let react = compile(JSON_VALUE_FIELDS, &path.to_string_lossy(), &Options::default());
    assert!(react.diagnostics.is_empty(), "{}", rendered(&react));
    stdlib_golden("json-value.ts.snap", &react.code);
    stdlib_golden("json-value.d.ts.snap", react.dts.as_deref().unwrap_or_default());
    let dom = Options {
        renderer: bloom_lang::Renderer::Dom,
        platform: Some(bloom_lang::Platform::Web),
        ..Options::default()
    };
    let dom = compile(JSON_VALUE_FIELDS, &path.to_string_lossy(), &dom);
    assert!(dom.diagnostics.is_empty(), "{}", rendered(&dom));
    stdlib_golden("json-value.dom.ts.snap", &dom.code);
}
