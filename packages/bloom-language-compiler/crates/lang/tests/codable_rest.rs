//! `@rest let extra: [String: JSONValue]` (shared types, ruling 18): a `Codable` struct's other
//! keys. TS: `{ …named } & { readonly [key: string]: unknown }`, the keys the object's own; decode
//! collects the keys no field is coded as, and encode writes the named fields, then the others
//! without overriding them. The runtime test is `test/codable-rest.test.ts`.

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
    let root = Path::new(env!("CARGO_TARGET_TMPDIR")).join("codable-rest").join(name);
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
const NAMES: &str = include_str!("../../../test/packages/format-app/Sources/App/CodableRest.bloom");

/// A module that reads the struct from another: the field read and construction are lowered there too.
const USE: &str = r#"public func nickname(_ name: PersonName) -> String? { name.extra["nickname"]?.string }

public func same(_ a: PersonName, _ b: PersonName) -> Bool { a.first == b.first && a.extra.count == b.extra.count }

public func copied(_ name: PersonName?) -> [String: JSONValue]? { name?.extra }
"#;

#[test]
fn a_rest_field_holds_the_other_keys() {
    let root =
        package("names", &[("Sources/Model/CodableRest.bloom", NAMES), ("Sources/Model/Use.bloom", USE)]);
    let dom = Options {
        renderer: bloom_lang::Renderer::Dom,
        platform: Some(bloom_lang::Platform::Web),
        ..Options::default()
    };
    for (file, source, stem) in [("CodableRest", NAMES, "codable-rest"), ("Use", USE, "codable-rest-use")] {
        let path = root.join(format!("Sources/Model/{file}.bloom"));
        for (options, suffix) in [(Options::default(), "ts.snap"), (dom.clone(), "dom.ts.snap")] {
            let name = format!("{stem}.{suffix}");
            let out = compile(source, &path.to_string_lossy(), &options);
            assert!(out.diagnostics.is_empty(), "{}", rendered(&out));
            let golden = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/stdlib").join(&name);
            if std::env::var_os("BLOOM_BLESS").is_some() {
                std::fs::write(&golden, &out.code).unwrap();
            }
            assert_eq!(std::fs::read_to_string(&golden).unwrap_or_default(), out.code, "{name}");
        }
    }
}

#[test]
fn a_rest_field_is_one_let_of_json_values() {
    for (index, (source, expected)) in [
        (
            "public struct A: Codable {\n  @rest public let a: [String: JSONValue]\n  @rest public let b: [String: JSONValue]\n}\n",
            "a struct has one `@rest` field",
        ),
        ("public struct A: Codable {\n  @rest public let a: [String: String]\n}\n", "`@rest` is for a `[String: JSONValue]` field"),
        ("public struct A: Codable {\n  @rest public var a: [String: JSONValue]\n}\n", "a `@rest` field is a `let`"),
    ]
    .into_iter()
    .enumerate()
    {
        // One package each: the standard library is written into a package once.
        let root = package(&format!("rules-{index}"), &[("Sources/Model/A.bloom", source)]);
        let path = root.join("Sources/Model/A.bloom");
        let out = compile(source, &path.to_string_lossy(), &Options::default());
        assert!(
            out.diagnostics.iter().any(|d| d.code == "B0832" && d.message.contains(expected)),
            "{expected}: {}",
            rendered(&out)
        );
    }
}
