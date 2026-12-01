//! `JSONValue.null` (JSON's `null` as a value) kept through `??`: an untyped foreign value is no
//! optional, so the default is not read as `none`.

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
    let root = Path::new(env!("CARGO_TARGET_TMPDIR")).join("json-null").join(name);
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
const JSON_NULLS: &str = r#"public func lastKey(_ id: String?) -> [JSONValue] {
  [String.encode("metrics"), id.map { String.encode($0) } ?? JSONValue.null]
}

public func orNull(_ a: JSONValue?) -> JSONValue { a ?? JSONValue.null }
"#;

#[test]
fn json_null_is_a_value_kept_through_a_default() {
    // `JSONValue.null` on the right of `??` is JSON's `null`, not read as `none` (`?? undefined`):
    // an untyped foreign value is no optional. React's TS and the DOM's alike.
    let root = package("json-null", &[("Sources/Model/Keys.bloom", JSON_NULLS)]);
    let path = root.join("Sources/Model/Keys.bloom");
    let dom = Options {
        renderer: bloom_lang::Renderer::Dom,
        platform: Some(bloom_lang::Platform::Web),
        ..Options::default()
    };
    for (options, name) in [(Options::default(), "json-null.ts.snap"), (dom, "json-null.dom.ts.snap")] {
        let out = compile(JSON_NULLS, &path.to_string_lossy(), &options);
        assert!(out.diagnostics.is_empty(), "{}", rendered(&out));
        assert!(out.code.contains("?? JSONValue$$null"), "{}", out.code);
        assert!(!out.code.contains("JSONValue$$null) ?? undefined"), "{}", out.code);
        let golden = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/stdlib").join(name);
        if std::env::var_os("BLOOM_BLESS").is_some() {
            std::fs::write(&golden, &out.code).unwrap();
        }
        assert_eq!(std::fs::read_to_string(&golden).unwrap_or_default(), out.code, "{name}");
    }
}
