//! A `Codable` tuple (shared types, ruling 19): a JSON array of its items, TS's
//! `readonly [number, number]`; its labels are Bloom's alone, and an array of another length does
//! not decode. The runtime test is `test/codable-tuple.test.ts`.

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
    let root = Path::new(env!("CARGO_TARGET_TMPDIR")).join("codable-tuple").join(name);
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

/// format-app's program, which the runtime test runs.
const POINTS: &str = include_str!("../../../test/packages/format-app/Sources/App/CodableTuples.bloom");

#[test]
fn a_codable_tuple_is_a_json_array() {
    let root = package("points", &[("Sources/Model/CodableTuples.bloom", POINTS)]);
    let path = root.join("Sources/Model/CodableTuples.bloom");
    let dom = Options {
        renderer: bloom_lang::Renderer::Dom,
        platform: Some(bloom_lang::Platform::Web),
        ..Options::default()
    };
    for (options, name) in [(Options::default(), "codable-tuple.ts.snap"), (dom, "codable-tuple.dom.ts.snap")]
    {
        let out = compile(POINTS, &path.to_string_lossy(), &options);
        assert!(out.diagnostics.is_empty(), "{}", rendered(&out));
        let golden = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/stdlib").join(name);
        if std::env::var_os("BLOOM_BLESS").is_some() {
            std::fs::write(&golden, &out.code).unwrap();
        }
        assert_eq!(std::fs::read_to_string(&golden).unwrap_or_default(), out.code, "{name}");
    }
}

#[test]
fn a_tuple_of_five_does_not_derive() {
    let source = "public struct Wide: Codable {\n  public let items: (Int, Int, Int, Int, Int)\n}\n";
    let root = package("wide", &[("Sources/Model/Wide.bloom", source)]);
    let path = root.join("Sources/Model/Wide.bloom");
    let out = compile(source, &path.to_string_lossy(), &Options::default());
    let text = rendered(&out);
    assert!(text.contains("B0830") && text.contains("a tuple of 5 (2 to 4 items are coded)"), "{text}");
}
