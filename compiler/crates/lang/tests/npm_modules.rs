//! A Bloom module an npm package ships (`.package("OxyCore", npm: "@oxy.so/core", from: …)`): the
//! app checks against the module's sources in `node_modules/<npm>/bloom` and imports its names
//! from the package's compiled entry (`<npm>/bloom`), never compiling the module itself.

use std::path::{Path, PathBuf};

use bloom_lang::{Options, compile};

fn package(name: &str, files: &[(&str, &str)]) -> PathBuf {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("npm_modules").join(name);
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in files {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }
    root
}

fn build(root: &Path, file: &str) -> bloom_lang::Output {
    let path = root.join(file);
    let source = std::fs::read_to_string(&path).unwrap();
    compile(&source, &path.to_string_lossy(), &Options::default())
}

const APP: &str = r#"let package = Package(
  name: "Demo",
  dependencies: [
    .package("Kit", npm: "@acme/kit", from: "1.0.0"),
  ],
  targets: [
    .module("Feed", dependencies: ["Kit"]),
  ]
)
"#;

const KIT: &str = r#"let package = Package(
  name: "Kit",
  targets: [
    .module("Kit"),
    .module("KitConformance", dependencies: ["Kit"]),
  ]
)
"#;

const HANDLE: &str = r#"public struct Handle: Equatable {
  public let name: String
}

public func normalized(_ raw: String) -> Handle {
  Handle(name: raw.lowercased())
}
"#;

const USE: &str = r#"import Kit

public func shown(_ raw: String) -> String {
  normalized(raw).name
}
"#;

fn files<'a>(extra: &[(&'a str, &'a str)]) -> Vec<(&'a str, &'a str)> {
    let mut out = vec![
        ("Package.bloom", APP),
        ("node_modules/@acme/kit/bloom/Package.bloom", KIT),
        ("node_modules/@acme/kit/bloom/Sources/Kit/Handle.bloom", HANDLE),
        ("Sources/Feed/Shown.bloom", USE),
    ];
    out.extend_from_slice(extra);
    out
}

#[test]
fn an_npm_packages_module_is_checked_from_its_sources_and_imported_from_its_build() {
    let root = package("checked", &files(&[]));
    let out = build(&root, "Sources/Feed/Shown.bloom");
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    // Its names come from the package's compiled entry, never its `.bloom` sources.
    assert!(out.code.contains("import { normalized } from \"@acme/kit/bloom\";"), "{}", out.code);
    assert!(!out.code.contains("node_modules"), "{}", out.code);
    // Typed from its sources: `.name` of a `Handle`, a `String`.
    assert!(out.code.contains("normalized(raw).name"), "{}", out.code);
}

#[test]
fn an_npm_packages_module_types_what_the_app_writes() {
    let wrong = "import Kit\n\npublic func shown(_ raw: String) -> Int {\n  normalized(raw).name\n}\n";
    let root = package("typed", &files(&[]));
    std::fs::write(root.join("Sources/Feed/Shown.bloom"), wrong).unwrap();
    let out = build(&root, "Sources/Feed/Shown.bloom");
    assert!(out.diagnostics.iter().any(|d| d.code == "B0201"), "{:#?}", out.diagnostics);
}

#[test]
fn an_npm_package_without_the_module_is_reported() {
    let root = package("missing", &[("Package.bloom", APP), ("Sources/Feed/Shown.bloom", USE)]);
    let out = build(&root, "Sources/Feed/Shown.bloom");
    let message: Vec<String> = out.diagnostics.iter().map(|d| d.message.clone()).collect();
    assert!(message.iter().any(|m| m.contains("`@acme/kit` ships no Bloom module `Kit`")), "{message:#?}");
}

#[test]
fn a_standard_library_type_crosses_into_an_npm_packages_module() {
    let link = "public func linkOf(_ url: URL) -> URL { url }\n";
    let app = "import Kit\n\npublic func same(_ url: URL) -> URL {\n  linkOf(url)\n}\n";
    let root = package(
        "std",
        &files(&[
            ("node_modules/@acme/kit/bloom/Sources/Kit/Link.bloom", link),
            ("Sources/Feed/Same.bloom", app),
        ]),
    );
    let out = build(&root, "Sources/Feed/Same.bloom");
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
}
