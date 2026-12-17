//! A `JSONValue?` held in a local, tested against `none` and then read with `?.` (`input != none &&
//! input?.object == none`): the test narrows it to the bare JSON value, and the `?.` still reads the
//! stdlib's extension property, as `input.object` and `body["input"]?.object` do. Gemies' SDK
//! (2026-12-17) read it as the TS field `.object`, always `undefined`, so every host action with an
//! input was refused.

use std::path::PathBuf;

use bloom_lang::{Options, compile};

const MANIFEST: &str = r#"let package = Package(
  name: "App",
  targets: [
    .app("App", dependencies: ["Model"]),
    .module("Model"),
  ]
)
"#;

fn package(files: &[(&str, &str)]) -> PathBuf {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("json-optional-member");
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in [("Package.bloom", MANIFEST)].iter().chain(files) {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }
    root
}

const SOURCE: &str = r#"public func hasObject(_ body: JSONValue) -> Bool {
  let input = body["input"]
  return input != none && input?.object != none
}

public func flag(_ body: JSONValue) -> Bool {
  let awaits = body["awaitsResult"]
  if awaits != none { return awaits?.bool == true }
  return false
}

public func text(_ value: JSONValue?) -> String? {
  if value != none { return value?.string }
  return none
}
"#;

#[test]
fn an_optional_json_value_reads_its_extension_properties() {
    let root = package(&[("Sources/Model/Read.bloom", SOURCE)]);
    let path = root.join("Sources/Model/Read.bloom");
    for options in
        [Options::default(), Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() }]
    {
        let out = compile(SOURCE, &path.to_string_lossy(), &options);
        let errors: Vec<_> =
            out.diagnostics.iter().filter(|d| d.severity == bloom_lang::Severity::Error).collect();
        assert!(errors.is_empty(), "{errors:#?}");
        for (raw, lowered) in [
            ("?.object", "JSONValue$object("),
            ("?.bool", "JSONValue$bool("),
            ("?.string", "JSONValue$string("),
        ] {
            assert!(!out.code.contains(raw), "`{raw}` read as a TS field:\n{}", out.code);
            assert!(out.code.contains(lowered), "`{lowered}` missing:\n{}", out.code);
        }
    }
}
