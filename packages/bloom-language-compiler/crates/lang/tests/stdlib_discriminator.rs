//! `@discriminator("type")`'s Codable on TS: a flat tagged union, decoded by its tag and encoded
//! with the case's struct fields beside the tag (`jsonTagged`). (Its own file, not `stdlib.rs`:
//! tests appended to one shared file made every pair of PRs conflict.)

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
    let root = Path::new(env!("CARGO_TARGET_TMPDIR")).join("stdlib-discriminator").join(name);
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

const DISCRIMINATED: &str = r#"public struct ImageMedia: Codable, Equatable {
  public let url: String
  public var width: Int? = none
}

public struct VideoMedia: Codable, Equatable {
  public let url: String
  public let seconds: Double
}

@discriminator("type")
public enum Media: Codable, Equatable {
  case image(ImageMedia)
  case video(VideoMedia)
}
"#;

#[test]
fn a_discriminated_enum_is_coded_flat() {
    // Ruling 4 (shared types): `@discriminator("type")` decodes by the tag, the case's struct from
    // the same object, and encodes the struct's fields with the tag (`jsonTagged`), on React's TS
    // and the DOM's alike.
    let root = package("discriminated", &[("Sources/Model/Media.bloom", DISCRIMINATED)]);
    let path = root.join("Sources/Model/Media.bloom");
    let dom = Options {
        renderer: bloom_lang::Renderer::Dom,
        platform: Some(bloom_lang::Platform::Web),
        ..Options::default()
    };
    for (options, name) in [(Options::default(), "discriminated.ts.snap"), (dom, "discriminated.dom.ts.snap")]
    {
        let out = compile(DISCRIMINATED, &path.to_string_lossy(), &options);
        assert!(out.diagnostics.is_empty(), "{}", rendered(&out));
        let golden = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/stdlib").join(name);
        if std::env::var_os("BLOOM_BLESS").is_some() {
            std::fs::write(&golden, &out.code).unwrap();
        }
        assert_eq!(std::fs::read_to_string(&golden).unwrap_or_default(), out.code, "{name}");
    }
}

