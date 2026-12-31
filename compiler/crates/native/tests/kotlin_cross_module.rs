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

#[test]
fn same_named_types_keep_the_protocols_of_their_module() {
    let kt = emit(
        "protocol_scope",
        &[
            ("Package.bloom", MANIFEST),
            (
                "Sources/Core/Rows.bloom",
                "public struct SwipeAction: Identifiable { public let id: String }\npublic struct Item { public let id: String }\n",
            ),
            (
                "Sources/App/Preferences.bloom",
                "public enum SwipeAction: String, Equatable { case archive, markRead }\npublic struct Item: Identifiable { public let id: String }\n",
            ),
        ],
    );
    let declaration = |needle: &str| kt.lines().find(|line| line.contains(needle)).expect("declaration");
    assert!(!declaration("enum class SwipeAction").contains("Identifiable"), "{kt}");
    let rows = kt.split("data class SwipeAction(").nth(1).expect("row");
    assert!(rows.trim_start().starts_with("override val id:"), "{}", &rows[..rows.len().min(130)]);
    let items = kt.split("data class Item(").skip(1).collect::<Vec<_>>();
    assert_eq!(items.len(), 2);
    assert_eq!(items.iter().filter(|item| item.trim_start().starts_with("override val id:")).count(), 1);
}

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

#[test]
fn navigation_controls_use_the_same_environment_key_in_a_child_module() {
    let kt = emit(
        "adaptive-controls",
        &[
            ("Package.bloom", MANIFEST),
            (
                "Sources/Core/Actions.bloom",
                "public struct Actions: View {\n  @Environment(\\.adaptiveControls) private var adaptive\n  public var body: some View { Text(adaptive ? \"Touch\" : \"Default\") }\n}\n",
            ),
            (
                "Sources/App/App.bloom",
                "import Core\npublic struct App: View {\n  public var body: some View { Actions().environment(adaptiveControls, true).environment(adaptiveGalleries, true) }\n}\n",
            ),
        ],
    );
    assert!(kt.contains("val adaptive = so.oxy.bloom.ui.adaptiveControls.current"), "{kt}");
    assert!(kt.contains("so.oxy.bloom.ui.adaptiveControls.local provides true"), "{kt}");
    assert!(kt.contains("so.oxy.bloom.ui.adaptiveGalleries.local provides true"), "{kt}");
}

#[test]
fn environment_provides_the_whole_boolean_expression() {
    let kt = emit(
        "env-condition",
        &[
            ("Package.bloom", MANIFEST),
            (
                "Sources/Core/Controls.bloom",
                "public let expanded = EnvironmentKey(\"expanded\", default: false)\n",
            ),
            (
                "Sources/App/App.bloom",
                "import Core\npublic struct App: View {\n  let wide: Bool\n  let folded: Bool\n  public var body: some View { Text(\"Column\").environment(expanded, wide && !folded) }\n}\n",
            ),
        ],
    );
    assert!(kt.contains("bloom.xmod.core.expanded.local provides (wide && !folded)"), "{kt}");
}
