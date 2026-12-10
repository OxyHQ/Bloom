//! The package's string catalogs in the native backends' projects (Android and iOS), merged with those
//! of the packages it depends on by `path:`.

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

/// A dependency's catalogs (an account package's sign-in strings) reach both native projects with the
/// app's, merged by key, the app's entry winning; the iOS app carries them as resources and registers
/// them at launch.
#[test]
fn the_native_projects_register_the_dependencies_catalogs_under_the_apps() {
    let base = std::env::temp_dir().join(format!("bloom-native-dep-catalogs-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&base);
    let root = base.join("app");
    for (path, text) in [
        (
            "app/Package.bloom",
            "let package = Package(\n  name: \"Joined\",\n  platforms: [.iOS(17), .android(26)],\n  dependencies: [.package(\"AccountKit\", path: \"../account\")],\n  targets: [.module(\"Joined\")]\n)\n",
        ),
        (
            "app/Sources/Joined/Joined.bloom",
            "public struct App: View {\n  var body: some View {\n    Text(String(localized: \"profile.joined\"))\n  }\n}\n",
        ),
        (
            "app/Resources/Localizable/es.json",
            "{ \"profile.joined\": \"Se unió\", \"account.title\": \"Entrar\" }\n",
        ),
        (
            "account/Package.bloom",
            "let package = Package(\n  name: \"AccountKit\",\n  targets: [.module(\"Account\")]\n)\n",
        ),
        ("account/Sources/Account/Account.bloom", "public func signedIn() -> Bool { false }\n"),
        (
            "account/Resources/Localizable/es.json",
            "{ \"account.title\": \"Iniciar sesión\", \"account.next\": \"Siguiente\" }\n",
        ),
    ] {
        let path = base.join(path);
        std::fs::create_dir_all(path.parent().expect("dir")).expect("package");
        std::fs::write(path, text).expect("source");
    }
    let program = bloom_native::load_with_std(&root, &["Localization"])
        .unwrap_or_else(|p| panic!("{:?}", p.iter().map(|p| &p.message).collect::<Vec<_>>()));
    let android = root.join("android");
    bloom_native::android::write_project(&android, &program, "so.bloom.joined").expect("android project");
    // The catalogs are the project's, whatever the modules emit to (the SwiftUI backend does not draw the
    // standard library's `Localization` yet), so the project is written around no modules.
    let ios = root.join("ios");
    bloom_native::swift::project::write_project(&ios, &program, &[], "so.bloom.joined").expect("ios project");
    let read = |p: std::path::PathBuf| std::fs::read_to_string(p).unwrap_or_default();
    let android_es = read(android.join("app/src/main/assets/bloom/localizable/es.json"));
    let ios_es = read(ios.join("App/bloom-localizable-es.json"));
    let entry = read(ios.join("App/JoinedApp.swift"));
    let register = read(ios.join("App/BloomCatalogs.swift"));
    let _ = std::fs::remove_dir_all(&base);
    for es in [&android_es, &ios_es] {
        assert!(es.contains("Se unió") && es.contains("Siguiente"), "{es}");
        // The app's entry wins under the key; the package's replaced one is kept under its name, which the package's own lookups read first.
        assert!(es.contains("\"account.title\": \"Entrar\""), "the app's entry wins: {es}");
        assert!(
            es.contains("\"AccountKit::account.title\": \"Iniciar sesión\""),
            "the package keeps its own: {es}"
        );
    }
    assert_eq!(android_es, ios_es);
    assert!(entry.contains("  init() { registerBundledCatalogs() }\n"), "{entry}");
    assert!(register.contains("registerLocalizations(") && register.contains("import Bloom"), "{register}");
}
