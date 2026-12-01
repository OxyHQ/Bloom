//! `@jsNull` on a `Codable` struct's field (shared types, ruling 11): `none` is the wire's `null`
//! (written, not left out), and `null` or an absent key decodes as `none`. The runtime test is
//! `test/js-null-codable.test.ts`.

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
    let root = Path::new(env!("CARGO_TARGET_TMPDIR")).join("codable-js-null").join(name);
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

const JS_NULL_FIELDS: &str = r#"public struct Note: Codable {
  public let id: String
  @jsNull public let deletedAt: Date?
  @jsNull public var editedBy: String? = none
  public var tags: [String]? = none
}
"#;

#[test]
fn a_js_null_codable_field_is_null_on_the_wire() {
    // Ruling 11 (shared types): a `@jsNull` field encodes `none` as `null` (`Optional.encodeNull`,
    // its `T | null` read as `none` first) and decodes `null` or absent as `none` (TS's `null`),
    // on React's TS and on the DOM's alike.
    let root = package("js-null", &[("Sources/Model/Note.bloom", JS_NULL_FIELDS)]);
    let path = root.join("Sources/Model/Note.bloom");
    let dom = Options {
        renderer: bloom_lang::Renderer::Dom,
        platform: Some(bloom_lang::Platform::Web),
        ..Options::default()
    };
    for (options, name) in [(Options::default(), "js-null.ts.snap"), (dom, "js-null.dom.ts.snap")] {
        let out = compile(JS_NULL_FIELDS, &path.to_string_lossy(), &options);
        assert!(out.diagnostics.is_empty(), "{}", rendered(&out));
        let golden = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/stdlib").join(name);
        if std::env::var_os("BLOOM_BLESS").is_some() {
            std::fs::write(&golden, &out.code).unwrap();
        }
        assert_eq!(std::fs::read_to_string(&golden).unwrap_or_default(), out.code, "{name}");
    }
}
