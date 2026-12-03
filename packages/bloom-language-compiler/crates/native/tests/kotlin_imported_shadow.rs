//! A name of an imported module that a type's own member shadows, in the Kotlin backend.

/// Emits a package of `files` (paths under the package root) and returns each emitted file as
/// `// <path>\n<text>`.
fn emit(case: &str, files: &[(&str, &str)]) -> String {
    let root = std::env::temp_dir().join(format!("bloom-native-shadow-{case}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in files {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().expect("dir")).expect("package");
        std::fs::write(path, text).expect("source");
    }
    let program = bloom_native::load(&root)
        .unwrap_or_else(|p| panic!("{:?}", p.iter().map(|p| &p.message).collect::<Vec<_>>()));
    let (out, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    out.iter().map(|f| format!("// {}\n{}", f.path.display(), f.text)).collect()
}

const MANIFEST: &str = "let package = Package(\n  name: \"Xmod\",\n  platforms: [.android(26)],\n  targets: [.module(\"App\", dependencies: [\"Core\"]), .module(\"Core\")]\n)\n";

/// A class's field named like a function the file imports is the field in the class's methods
/// (`settled[key] = v` beside `Core`'s `settled(_:)`), never a function reference (`::settled`).
#[test]
fn a_field_shadows_an_imported_function() {
    let kt = emit(
        "field",
        &[
            ("Package.bloom", MANIFEST),
            ("Sources/Core/Settle.bloom", "public func settled(_ value: Bool) -> Bool {\n  value\n}\n"),
            (
                "Sources/App/Budget.bloom",
                "import Core\n\nclass Budget {\n  var settled: [String: Bool] = [:]\n  var count: Int = 0\n\n  func settle(_ key: String, _ value: Bool) {\n    settled[key] = value\n    count = settled.count\n  }\n}\n",
            ),
        ],
    );
    assert!(!kt.contains("::settled"), "{kt}");
    assert!(kt.contains("settled = settled + (key to value)"), "{kt}");
}
