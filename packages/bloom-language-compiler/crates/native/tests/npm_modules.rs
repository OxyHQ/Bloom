//! A Bloom module an npm package ships (`.package("OxyCore", npm: "@oxy.so/core", from: …)`) on
//! Kotlin: React Native imports its compiled names from the package (`@oxy.so/core/bloom`), but a
//! native build has no such build to import, so the module's files compile into the app as a module
//! of its own, against the app's one standard library; modules it reaches come along.

use std::path::{Path, PathBuf};

fn package(name: &str, files: &[(&str, &str)]) -> PathBuf {
    let root = Path::new(env!("CARGO_TARGET_TMPDIR")).join("native_npm_modules").join(name);
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in files {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }
    root
}

fn kotlin(program: &bloom_native::Program) -> Vec<bloom_native::Emitted> {
    let (files, problems) = bloom_native::kotlin::emit_all(program);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    files
}

fn text_of(files: &[bloom_native::Emitted], path: &str) -> String {
    files
        .iter()
        .find(|f| f.path == Path::new(path))
        .unwrap_or_else(|| panic!("no {path} in {:?}", files.iter().map(|f| &f.path).collect::<Vec<_>>()))
        .text
        .clone()
}

const APP: &str = r#"let package = Package(
  name: "Demo",
  platforms: [.android(26)],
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
  platforms: [.android(26)],
  targets: [
    .module("Kit", nativeExclude: ["Web.bloom"]),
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

fn app(extra: &[(&'static str, &'static str)]) -> Vec<(&'static str, &'static str)> {
    let mut out = vec![
        ("Package.bloom", APP),
        ("node_modules/@acme/kit/bloom/Package.bloom", KIT),
        ("node_modules/@acme/kit/bloom/Sources/Kit/Handle.bloom", HANDLE),
        // React Native's file only: the native build leaves it out (`nativeExclude:`).
        ("node_modules/@acme/kit/bloom/Sources/Kit/Web.bloom", "public let onlyOnTheWeb: Int = undeclared\n"),
        ("node_modules/@acme/kit/bloom/Sources/KitConformance/Main.bloom", "import Kit\n\nlet x = 1\n"),
        ("Sources/Feed/Shown.bloom", USE),
    ];
    out.extend_from_slice(extra);
    out
}

#[test]
fn an_npm_packages_module_compiles_into_the_app_as_a_module_of_its_own() {
    let root = package("own", &app(&[]));
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let names: Vec<&str> = program.modules.iter().map(|m| m.name.as_str()).collect();
    // The module the app imports, never the package's other targets (its conformance program).
    assert_eq!(names, ["Feed", "Kit"]);
    let kit = program.modules.iter().find(|m| m.name == "Kit").unwrap();
    let kit_files: Vec<_> = kit.files.iter().map(|f| f.path.file_name().unwrap().to_owned()).collect();
    assert_eq!(kit_files, ["Handle.bloom"], "nativeExclude: leaves Web.bloom out");
    let files = kotlin(&program);
    let handle = text_of(&files, "bloom/demo/kit/Handle.kt");
    assert!(handle.contains("package bloom.demo.kit"), "{handle}");
    assert!(handle.contains("data class Handle("), "{handle}");
    let shown = text_of(&files, "bloom/demo/feed/Shown.kt");
    assert!(shown.contains("normalized(raw).name"), "{shown}");
    assert!(!files.iter().any(|f| f.text.contains("node_modules")));
}

#[test]
fn an_island_build_brings_the_npm_module_its_modules_import() {
    let root = package("closure", &app(&[]));
    let only = ["Feed".to_string()];
    let program =
        bloom_native::load_modules(&root, &[], Some(&only)).unwrap_or_else(|p| panic!("{}", p[0].message));
    let names: Vec<&str> = program.modules.iter().map(|m| m.name.as_str()).collect();
    assert_eq!(names, ["Feed", "Kit"]);
}

const UI: &str = r#"let package = Package(
  name: "KitUI",
  platforms: [.android(26)],
  dependencies: [
    .package("Kit", npm: "@acme/kit", from: "1.0.0"),
  ],
  targets: [
    .module("KitUI", dependencies: ["KitStrings", "Kit"]),
    .module("KitStrings"),
  ]
)
"#;

#[test]
fn a_module_of_an_npm_package_brings_its_own_packages_and_other_packages_modules() {
    // The app → @acme/kit-ui's KitUI → its own KitStrings and @acme/kit's Kit (hoisted beside it).
    let root = package(
        "transitive",
        &[
            (
                "Package.bloom",
                "let package = Package(\n  name: \"Demo\",\n  platforms: [.android(26)],\n  dependencies: [\n    .package(\"KitUI\", npm: \"@acme/kit-ui\", from: \"1.0.0\"),\n  ],\n  targets: [\n    .module(\"Feed\", dependencies: [\"KitUI\"]),\n  ]\n)\n",
            ),
            ("node_modules/@acme/kit/bloom/Package.bloom", KIT),
            ("node_modules/@acme/kit/bloom/Sources/Kit/Handle.bloom", HANDLE),
            ("node_modules/@acme/kit-ui/bloom/Package.bloom", UI),
            (
                "node_modules/@acme/kit-ui/bloom/Sources/KitStrings/Strings.bloom",
                "public let greeting: String = \"Hi\"\n",
            ),
            (
                "node_modules/@acme/kit-ui/bloom/Sources/KitUI/Greeting.bloom",
                "import Kit\nimport KitStrings\n\npublic func greet(_ raw: String) -> String {\n  greeting + \" \" + normalized(raw).name\n}\n",
            ),
            (
                "Sources/Feed/Hello.bloom",
                "import KitUI\n\npublic func hello() -> String {\n  greet(\"Ada\")\n}\n",
            ),
        ],
    );
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let names: Vec<&str> = program.modules.iter().map(|m| m.name.as_str()).collect();
    assert_eq!(names, ["Feed", "Kit", "KitStrings", "KitUI"]);
    let files = kotlin(&program);
    let greeting = text_of(&files, "bloom/demo/kitui/Greeting.kt");
    assert!(greeting.contains("normalized(raw).name"), "{greeting}");
}

#[test]
fn an_npm_module_named_as_one_of_the_apps_is_an_error() {
    let root = package("clash", &app(&[("Sources/Kit/Own.bloom", "public let own: Int = 1\n")]));
    let problems = bloom_native::load(&root).err().expect("a clash");
    assert!(
        problems.iter().any(|p| p
            .message
            .contains("`Kit` (from `@acme/kit`) has the name of one of this package's modules")),
        "{:?}",
        problems.iter().map(|p| &p.message).collect::<Vec<_>>()
    );
}

#[test]
fn a_package_not_installed_is_the_checkers_missing_module() {
    let root = package("missing", &[("Package.bloom", APP), ("Sources/Feed/Shown.bloom", USE)]);
    let problems = bloom_native::load(&root).err().expect("not installed");
    assert!(
        problems.iter().any(|p| p.message.contains("`@acme/kit` ships no Bloom module `Kit`")),
        "{:?}",
        problems.iter().map(|p| &p.message).collect::<Vec<_>>()
    );
}
