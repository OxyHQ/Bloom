//! The package's string catalogs in the Kotlin backend's Android project.

/// The package's string catalogs reach the Android build: each `Resources/Localizable/<locale>.json`
/// in the app's assets, registered in the activity before the first frame (as `bloom build`
/// registers them on TypeScript), so a key without a `defaultValue` draws its text, not the key.
#[test]
fn the_android_project_registers_the_packages_catalogs() {
    let root = std::env::temp_dir().join(format!("bloom-native-catalogs-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in [
        (
            "Package.bloom",
            "let package = Package(\n  name: \"Joined\",\n  platforms: [.android(26)],\n  targets: [.module(\"Joined\")]\n)\n",
        ),
        (
            "Sources/Joined/Joined.bloom",
            "public struct App: View {\n  var body: some View {\n    Text(String(localized: \"profile.joined\"))\n  }\n}\n",
        ),
        ("Resources/Localizable/en.json", "{ \"profile.joined\": \"Joined\" }\n"),
        ("Resources/Localizable/es.json", "{ \"profile.joined\": \"Se unió\" }\n"),
    ] {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().expect("dir")).expect("package");
        std::fs::write(path, text).expect("source");
    }
    let program = bloom_native::load_with_std(&root, &["Localization"])
        .unwrap_or_else(|p| panic!("{:?}", p.iter().map(|p| &p.message).collect::<Vec<_>>()));
    let dir = root.join("project");
    bloom_native::android::write_project(&dir, &program, "so.bloom.joined").expect("project");
    let read = |p: &str| std::fs::read_to_string(dir.join(p)).unwrap_or_default();
    let activity = read("app/src/main/kotlin/so/bloom/joined/MainActivity.kt");
    let (en, es) = (
        read("app/src/main/assets/bloom/localizable/en.json"),
        read("app/src/main/assets/bloom/localizable/es.json"),
    );
    let _ = std::fs::remove_dir_all(&root);
    assert!(
        activity.contains("so.oxy.bloom.std.registerBundledCatalogs(assets)\n    enableEdgeToEdge()"),
        "{activity}"
    );
    assert!(en.contains("\"Joined\"") && es.contains("Se unió"), "{en} {es}");
}
