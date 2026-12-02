//! Names one module declares and another reads, in the Kotlin backend.

/// Emits a package of `files` (paths under the package root) and returns each emitted file as
/// `// <path>\n<text>`.
fn emit(case: &str, files: &[(&str, &str)]) -> String {
    let root = std::env::temp_dir().join(format!("bloom-native-xmod-{case}-{}", std::process::id()));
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

/// An `EnvironmentKey` another module declares is read from that module's package, not the
/// reader's (`@Environment(\.auth)` in `App` of `Core`'s `auth`).
#[test]
fn an_environment_key_is_read_from_its_own_module() {
    let kt = emit(
        "env",
        &[
            ("Package.bloom", MANIFEST),
            (
                "Sources/Core/Auth.bloom",
                "public let auth = EnvironmentKey(\"auth\", default: \"signed out\")\n",
            ),
            (
                "Sources/App/App.bloom",
                "import Core\n\npublic struct App: View {\n  @Environment(\\.auth) private var auth\n\n  var body: some View {\n    Text(auth)\n  }\n}\n",
            ),
        ],
    );
    assert!(kt.contains("val auth = bloom.xmod.core.auth.current"), "{kt}");
}
