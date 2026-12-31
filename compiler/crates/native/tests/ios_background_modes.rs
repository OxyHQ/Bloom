//! iOS's `UIBackgroundModes`, derived from what the app uses as Android's manifest permissions are: `audio` for a call
//! (`AudioStream`) or a live room (`LiveAudio`), `remote-notification` for an app that registers for pushes, and no key at all for an
//! app that needs none (App Review refuses a mode the app never uses). `voip` is PushKit's, which no Bloom API receives yet.
use std::path::PathBuf;

const CALL: &str = "public struct App: View {\n  @State private var level = 0.0\n  public var body: some View {\n    Text(\"\\(level)\").task {\n      let stream = AudioStream(onFrame: { frame in let _ = frame.count }, onStopped: { reason in level = 0.0 })\n      let _ = await stream.start(cancellation: Task.signal)\n      stream.stop()\n    }\n  }\n}\n";
const PUSH: &str = "public struct App: View {\n  @State private var shown = \"\"\n  public var body: some View {\n    Text(shown).task {\n      if let token = await Notifications.pushToken() {\n        shown = token.value\n      }\n    }\n  }\n}\n";
const LOCAL_ONLY: &str = "public struct App: View {\n  @State private var shown = \"\"\n  public var body: some View {\n    Text(shown).task {\n      let stop = Notifications.onOpen { data in shown = data[\"url\"] ?? \"\" }\n      defer { stop() }\n    }\n  }\n}\n";
const PLAIN: &str = "public struct App: View {\n  public var body: some View {\n    Text(\"x\")\n  }\n}\n";

fn plist(tag: &str, view: &str) -> String {
    let root: PathBuf =
        std::env::temp_dir().join(format!("bloom-native-ios-background-{tag}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/Gemies");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Gemies\",\n  platforms: [.iOS(17)],\n  app: App(id: \"ai.gemies.app\"),\n  targets: [.app(\"Gemies\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("App.bloom"), view).expect("source");
    // As `bloom build ios` loads it: no standard-library module compiled, the runtime's Swift is the standard library.
    let program = bloom_native::load_modules_for_target(&root, &[], None, bloom_native::Target::SwiftUI)
        .unwrap_or_else(|p| panic!("{}", p[0].message));
    let (emitted, problems) = bloom_native::swift::emit_all(&program);
    assert!(!problems.iter().any(|p| !p.file.to_string_lossy().contains("/.bloom/std/")), "{problems:?}");
    let app = root.join("app");
    bloom_native::swift::project::write_app_project(&app, &program, &emitted, "ai.gemies.app", 17)
        .expect("app");
    let text = std::fs::read_to_string(app.join("App/Info.plist")).expect("Info.plist");
    let _ = std::fs::remove_dir_all(&root);
    text
}

#[test]
fn a_call_keeps_its_audio_in_the_background() {
    let text = plist("call", CALL);
    assert!(
        text.contains("\t<key>UIBackgroundModes</key>\n\t<array>\n\t\t<string>audio</string>\n\t</array>\n"),
        "{text}"
    );
    assert!(!text.contains("remote-notification"), "{text}");
    assert!(!text.contains("voip"), "{text}");
}

#[test]
fn an_app_that_registers_for_pushes_is_woken_by_them() {
    let text = plist("push", PUSH);
    assert!(
        text.contains(
            "\t<key>UIBackgroundModes</key>\n\t<array>\n\t\t<string>remote-notification</string>\n\t</array>\n"
        ),
        "{text}"
    );
}

#[test]
fn an_app_that_needs_no_background_declares_no_mode() {
    for (tag, view) in [("plain", PLAIN), ("local", LOCAL_ONLY)] {
        let text = plist(tag, view);
        assert!(!text.contains("UIBackgroundModes"), "{tag}: {text}");
    }
}

#[test]
fn camera_states_do_not_request_background_audio() {
    let app = r#"public struct App: View {
  @State private var camera = CameraController()
  public var body: some View {
    if camera.state == .starting || camera.state == .unavailable { Text("Wait") }
    else { CameraPreview(camera: camera) }
  }
}
"#;
    let text = plist("camera", app);
    assert!(text.contains("NSCameraUsageDescription"), "{text}");
    assert!(!text.contains("NSMicrophoneUsageDescription"), "{text}");
    assert!(!text.contains("UIBackgroundModes"), "{text}");
}
