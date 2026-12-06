//! What an Android app takes from the standard library's modules it uses, and only then: the camera's permission and feature in
//! the manifest, CameraX and OkHttp in the build file, and the activity's registration of the permission and picker results. An
//! app that uses none of them carries none of it.

use std::path::PathBuf;

struct Project {
    manifest: String,
    gradle: String,
    activity: String,
    files: Vec<String>,
    /// What the program and the standard library's Bloom emit as Kotlin, all in one text.
    std: String,
}

fn project(tag: &str, view: &str, std: &[&str]) -> Project {
    let root: PathBuf = std::env::temp_dir().join(format!("bloom-native-std-{tag}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/Gemies");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Gemies\",\n  platforms: [.android(26)],\n  app: App(id: \"ai.gemies.app\"),\n  targets: [.app(\"Gemies\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("App.bloom"), view).expect("source");
    let program = bloom_native::load_with_std(&root, std).unwrap_or_else(|p| panic!("{}", p[0].message));
    let out = root.join("out");
    bloom_native::android::write_app_project(&out, &program, "ai.gemies.app", 26).expect("project");
    let read = |path: &str| std::fs::read_to_string(out.join(path)).expect(path);
    let mut files = Vec::new();
    for entry in walk(&out.join("app/src/main/kotlin")) {
        files.push(entry.strip_prefix(&out).unwrap().to_string_lossy().into_owned());
    }
    let activity = read("app/src/main/kotlin/ai/gemies/app/MainActivity.kt");
    // The Kotlin the program's own and the standard library's Bloom compile to.
    let (emitted, problems) = bloom_native::kotlin::emit_all(&program);
    assert!(problems.is_empty(), "{}", problems[0].render(None));
    let std = emitted.iter().map(|f| f.text.as_str()).collect::<Vec<_>>().join("\n");
    let project = Project {
        manifest: read("app/src/main/AndroidManifest.xml"),
        gradle: read("app/build.gradle.kts"),
        activity,
        files,
        std,
    };
    let _ = std::fs::remove_dir_all(&root);
    project
}

fn walk(dir: &std::path::Path) -> Vec<PathBuf> {
    let mut out = Vec::new();
    if let Ok(entries) = std::fs::read_dir(dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_dir() {
                out.extend(walk(&path));
            } else {
                out.push(path);
            }
        }
    }
    out
}

const CAMERA: &str = "public struct App: View {\n  @State private var camera = CameraController()\n  public var body: some View {\n    CameraPreview(camera: camera)\n  }\n}\n";
const SOCKET: &str = "public struct App: View {\n  public var body: some View {\n    Text(\"x\").task {\n      let socket = WebSocket.connect(\"wss://example.com\", onOpen: {}, onMessage: { text in }, onBinary: { bytes in }, onClose: { code, reason in }, onError: { message in })\n      let _ = socket.send(\"hi\")\n    }\n  }\n}\n";
const PERMISSIONS: &str = "public struct App: View {\n  public var body: some View {\n    Text(\"x\").task {\n      let answer = await Permissions.request(.notifications)\n      await Permissions.openSettings()\n    }\n  }\n}\n";
const AUDIO: &str = "public struct App: View {\n  @State private var level = 0.0\n  public var body: some View {\n    Text(\"x\").task {\n      let recorder = AudioRecorder(onLevel: { l in level = l })\n      let started = await recorder.start()\n      let clip = await recorder.stop()\n    }\n  }\n}\n";
const PLAIN: &str = "public struct App: View {\n  public var body: some View { Text(\"x\") }\n}\n";

#[test]
fn an_app_that_uses_the_camera_declares_it_and_links_camerax() {
    let p = project("camera", CAMERA, &["Camera"]);
    assert_eq!(p.manifest.matches("android.permission.CAMERA").count(), 1, "{}", p.manifest);
    assert!(
        p.manifest
            .contains("<uses-feature android:name=\"android.hardware.camera\" android:required=\"false\" />"),
        "{}",
        p.manifest
    );
    for artifact in ["camera-core", "camera-camera2", "camera-lifecycle", "camera-view"] {
        assert!(p.gradle.contains(&format!("androidx.camera:{artifact}:")), "{artifact}\n{}", p.gradle);
    }
    assert!(p.activity.contains("so.oxy.bloom.std.BloomResults.register(this)"), "{}", p.activity);
    assert!(p.files.iter().any(|f| f.ends_with("std/CameraExterns.kt")), "{:?}", p.files);
    // A photo's `dataURL` reads the file through `FileData` (Documents.bloom): the camera links it.
    assert!(p.files.iter().any(|f| f.ends_with("std/DocumentsExterns.kt")), "{:?}", p.files);
    assert!(!p.gradle.contains("okhttp"), "{}", p.gradle);
}

#[test]
fn an_app_that_asks_permissions_registers_them_and_declares_nothing_it_did_not_say() {
    let p = project("permissions", PERMISSIONS, &["Permissions"]);
    assert!(p.activity.contains("BloomResults.register(this)"), "{}", p.activity);
    assert!(p.files.iter().any(|f| f.ends_with("std/PermissionsExterns.kt")), "{:?}", p.files);
    assert!(
        !p.manifest.contains("android.permission.CAMERA") && !p.gradle.contains("androidx.camera"),
        "{}",
        p.manifest
    );
}

#[test]
fn an_app_that_records_declares_the_microphone_and_links_it_only_then() {
    let p = project("audio", AUDIO, &["Audio"]);
    assert_eq!(p.manifest.matches("android.permission.RECORD_AUDIO").count(), 1, "{}", p.manifest);
    assert!(
        p.manifest.contains(
            "<uses-feature android:name=\"android.hardware.microphone\" android:required=\"false\" />"
        ),
        "{}",
        p.manifest
    );
    assert!(!p.manifest.contains("android.permission.CAMERA"), "{}", p.manifest);
    assert!(p.activity.contains("so.oxy.bloom.std.BloomResults.register(this)"), "{}", p.activity);
    for file in ["std/AudioExterns.kt", "std/PermissionsExterns.kt"] {
        assert!(p.files.iter().any(|f| f.ends_with(file)), "{file} in {:?}", p.files);
    }
    assert!(!p.gradle.contains("androidx.camera"), "{}", p.gradle);
    // An app that does not record does not carry the permission.
    let other = project("no-audio", PERMISSIONS, &["Permissions"]);
    assert!(!other.manifest.contains("RECORD_AUDIO"), "{}", other.manifest);
}

#[test]
fn an_app_that_opens_a_socket_links_okhttp_only_then() {
    let p = project("socket", SOCKET, &["WebSocket"]);
    assert!(p.gradle.contains("com.squareup.okhttp3:okhttp:"), "{}", p.gradle);
    assert!(p.files.iter().any(|f| f.ends_with("std/WebSocketExterns.kt")), "{:?}", p.files);
    assert!(!p.gradle.contains("androidx.camera") && !p.activity.contains("BloomResults"), "{}", p.gradle);
}

#[test]
fn an_app_that_uses_none_carries_none() {
    let p = project("plain", PLAIN, &[]);
    for absent in ["okhttp", "androidx.camera", "exifinterface"] {
        assert!(!p.gradle.contains(absent), "{absent}\n{}", p.gradle);
    }
    assert!(!p.activity.contains("BloomResults"), "{}", p.activity);
    assert!(
        !p.manifest.contains("hardware.camera") && !p.manifest.contains("permission.CAMERA"),
        "{}",
        p.manifest
    );
    assert!(
        !p.files
            .iter()
            .any(|f| f.contains("Camera") || f.contains("WebSocket") || f.contains("BloomResults")),
        "{:?}",
        p.files
    );
}

const VALIDATING: &str = "public struct Signup: Codable, Validatable {\n  @MinLength(2) public let name: String\n  @Email public let email: String\n}\n\npublic struct App: View {\n  public var body: some View {\n    Text(Signup.validate(Signup(name: \"a\", email: \"b\")).isEmpty ? \"ok\" : \"bad\")\n  }\n}\n";

#[test]
fn an_app_that_validates_links_the_validation_module_and_what_it_reads() {
    let p = project("validating", VALIDATING, &["JSON"]);
    for declared in [
        "class ValidationReport",
        "fun <T> decodeValidating",
        "data class Regex",
        "fun jsonIsObject",
        "fun String__localized",
    ] {
        assert!(p.std.contains(declared), "{declared} in the std Kotlin");
    }
    // No camera, socket or sockets library for a check of strings.
    assert!(!p.gradle.contains("okhttp") && !p.gradle.contains("androidx.camera"), "{}", p.gradle);
}
