//! `PhotoLibrary.save` of a remote image or of bytes the app holds (a canvas gallery's "save to device"): Android writes the bytes, or
//! the `https:` address downloaded, into `MediaStore` (`MediaExterns.kt`'s `mediaSaveBytes` and `mediaSave`); iOS adds it through
//! Photos (`Media.swift`) and says why in its Info.plist with the add-only key, written only for an app that saves.
use std::path::PathBuf;

const SAVE: &str = "public struct App: View {\n  @State private var saved = false\n  public var body: some View {\n    VStack {\n      Button(\"Bytes\") { Task { saved = await PhotoLibrary.save(bytes: [137, 80, 78, 71], name: \"drawing.png\", mimeType: \"image/png\") } }\n      Button(\"Remote\") { Task { if let url = URL.parse(\"https://cdn.example/a.jpg\") { saved = await PhotoLibrary.save(url, name: \"a.jpg\", mimeType: \"image/jpeg\") } } }\n    }\n  }\n}\n";
const PLAIN: &str = "public struct App: View {\n  public var body: some View {\n    Text(\"x\")\n  }\n}\n";

fn package(tag: &str, platform: &str, view: &str) -> PathBuf {
    let root: PathBuf =
        std::env::temp_dir().join(format!("bloom-native-photo-save-{tag}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/Gemies");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        format!(
            "let package = Package(\n  name: \"Gemies\",\n  platforms: [{platform}],\n  app: App(id: \"ai.gemies.app\"),\n  targets: [.app(\"Gemies\")]\n)\n"
        ),
    )
    .expect("manifest");
    std::fs::write(module.join("App.bloom"), view).expect("source");
    root
}

#[test]
fn android_saves_bytes_and_a_remote_image_into_the_photos() {
    let root = package("android", ".android(26)", SAVE);
    let program = bloom_native::load_with_std(&root, &["Media", "Documents"])
        .unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let kotlin: String = files.iter().map(|f| f.text.as_str()).collect();
    assert!(kotlin.contains("mediaSaveBytes("), "{kotlin}");
    assert!(kotlin.contains("mediaSave("), "{kotlin}");
    let externs = std::fs::read_to_string(
        std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../../runtime/android/so/oxy/bloom/std/MediaExterns.kt"),
    )
    .expect("MediaExterns.kt");
    assert!(
        externs.contains("fun mediaSaveBytes(bytes: List<Long>, name: String, mimeType: String)"),
        "{externs}"
    );
    assert!(externs.contains("\"http\", \"https\" ->"), "{externs}");
}

fn plist(tag: &str, view: &str) -> (String, String) {
    let root = package(tag, ".iOS(17)", view);
    let program = bloom_native::load_modules_for_target(
        &root,
        &["Media", "Documents"],
        None,
        bloom_native::Target::SwiftUI,
    )
    .unwrap_or_else(|p| panic!("{}", p[0].message));
    // The standard library's `extern module`s are the runtime's own Swift on iOS (`Media.swift`): only the app's code is emitted.
    let (emitted, problems) = bloom_native::swift::emit_all(&program);
    assert!(!problems.iter().any(|p| !p.file.to_string_lossy().contains("/.bloom/std/")), "{problems:?}");
    let swift: String = emitted.iter().map(|f| f.text.as_str()).collect();
    let app = root.join("app");
    bloom_native::swift::project::write_app_project(&app, &program, &emitted, "ai.gemies.app", 17)
        .expect("app");
    let text = std::fs::read_to_string(app.join("App/Info.plist")).expect("Info.plist");
    let _ = std::fs::remove_dir_all(&root);
    (text, swift)
}

#[test]
fn an_ios_app_that_saves_says_why_it_adds_to_the_photos() {
    let (saving, swift) = plist("ios", SAVE);
    assert!(swift.contains("PhotoLibrary.save(bytes: "), "{swift}");
    assert!(saving.contains("<key>NSPhotoLibraryAddUsageDescription</key>"), "{saving}");
    // Saving reads no photos: the read key is not asked for.
    assert!(!saving.contains("<key>NSPhotoLibraryUsageDescription</key>"), "{saving}");
    let (plain, _) = plist("ios-plain", PLAIN);
    assert!(!plain.contains("NSPhotoLibraryAddUsageDescription"), "{plain}");
}
