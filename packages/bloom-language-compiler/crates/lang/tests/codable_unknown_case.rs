//! `@unknownCase(other)` (shared types, ruling 17): a String-raw `Codable` enum's unlisted raw
//! value decodes to that case (logged once per value), and encoding it throws an `EncodingError`.
//! The runtime tests are `test/codable-unknown-case.test.ts` (TS and the DOM's emit) and the JVM's
//! `codable` program.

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
    let root = Path::new(env!("CARGO_TARGET_TMPDIR")).join("unknown-case").join(name);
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
const KINDS: &str = include_str!("../../../test/packages/format-app/Sources/App/UnknownCases.bloom");

#[test]
fn an_unknown_raw_value_decodes_to_the_unknown_case() {
    let root = package("kinds", &[("Sources/Model/UnknownCases.bloom", KINDS)]);
    let path = root.join("Sources/Model/UnknownCases.bloom");
    let dom = Options {
        renderer: bloom_lang::Renderer::Dom,
        platform: Some(bloom_lang::Platform::Web),
        ..Options::default()
    };
    for (options, name) in [(Options::default(), "unknown-case.ts.snap"), (dom, "unknown-case.dom.ts.snap")] {
        let out = compile(KINDS, &path.to_string_lossy(), &options);
        assert!(out.diagnostics.is_empty(), "{}", rendered(&out));
        let golden = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/stdlib").join(name);
        if std::env::var_os("BLOOM_BLESS").is_some() {
            std::fs::write(&golden, &out.code).unwrap();
        }
        assert_eq!(std::fs::read_to_string(&golden).unwrap_or_default(), out.code, "{name}");
    }
}

#[test]
fn the_unknown_case_is_a_payload_free_case_of_a_string_raw_codable_enum() {
    for (index, (source, expected)) in [
        (
            "@unknownCase(other)\npublic enum K: String {\n  case a\n  case other\n}\n",
            "is for a `Codable` enum of `String` raw values",
        ),
        (
            "@unknownCase(other)\npublic enum K: Codable {\n  case a\n  case other\n}\n",
            "is for a `Codable` enum of `String` raw values",
        ),
        (
            "@unknownCase(missing)\npublic enum K: String, Codable {\n  case a\n  case other\n}\n",
            "`K` has no case `missing`",
        ),
        (
            "@unknownCase(other)\npublic enum K: String, Codable {\n  case a = \"other\"\n  case other\n}\n",
            "`a` has the unknown case `other`'s raw value \"other\"",
        ),
        (
            "@unknownCase(other)\npublic struct S: Codable {\n  let a: String\n}\n",
            "`@unknownCase` is an enum's",
        ),
    ]
    .into_iter()
    .enumerate()
    {
        // One package each: the standard library is written into a package once.
        let root = package(&format!("rules-{index}"), &[("Sources/Model/K.bloom", source)]);
        let path = root.join("Sources/Model/K.bloom");
        let out = compile(source, &path.to_string_lossy(), &Options::default());
        assert!(
            out.diagnostics.iter().any(|d| d.code == "B0833" && d.message.contains(expected)),
            "{expected}: {}",
            rendered(&out)
        );
    }
}
