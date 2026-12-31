mod scratch;

use bloom_native::Target;
use std::collections::BTreeSet;
use std::path::Path;

fn file(path: &Path, content: &str) {
    std::fs::create_dir_all(path.parent().unwrap()).unwrap();
    std::fs::write(path, content).unwrap();
}

fn picked(tag: &str, app: &str, kit: &[(&str, &str)]) -> BTreeSet<String> {
    let swift = linked(tag, app, kit, Target::SwiftUI);
    let android = linked(tag, app, kit, Target::KotlinCompose);
    // The targets ship different standard libraries. They must agree on which
    // of the app's own files and its package dependencies are reachable.
    let package_files = |names: &BTreeSet<String>| {
        names.iter().filter(|file| !file.starts_with("Bloom/")).cloned().collect::<BTreeSet<_>>()
    };
    assert_eq!(package_files(&swift), package_files(&android), "{tag}");
    swift
}

// Match the standalone CLI's entry module and initial standard library.
fn compile_app(
    root: &Path,
    name: &str,
    target: Target,
) -> (bloom_native::Program, Vec<bloom_native::Emitted>) {
    let std: &[&str] = if target == Target::KotlinCompose { &["JSON"] } else { &[] };
    let program = bloom_native::load_program(root, std, Some(&[name.into()]), target, false)
        .unwrap_or_else(|errors| panic!("{}", errors[0].render(None)));
    let files =
        bloom_native::emit(&program, target).unwrap_or_else(|errors| panic!("{}", errors[0].render(None)));
    assert!(!files.is_empty());
    (program, files)
}

fn linked(tag: &str, app: &str, kit: &[(&str, &str)], target: Target) -> BTreeSet<String> {
    let platform = if target == Target::KotlinCompose { "android" } else { "ios" };
    let root =
        std::env::temp_dir().join(format!("bloom-native-deps-{platform}-{tag}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    file(&root.join("Kit/bloom.json"), r#"{"name":"SampleKit","dependencies":{"Bloom":"3.0.0"}}"#);
    for (name, content) in kit {
        file(&root.join("Kit/components").join(name), content);
    }
    file(
        &root.join("App/bloom.json"),
        r#"{"name":"Sample","app":{"id":"org.oxy.sample","platforms":{"ios":18,"android":26}},"dependencies":{"Bloom":"3.0.0","SampleKit":{"path":"../Kit"}}}"#,
    );
    file(&root.join("App/app/index.bloom"), app);
    file(
        &root.join("App/app/Own.bloom"),
        "struct OwnScreen: View { var body: some View { Text(\"Own\") } }\n",
    );
    let (program, _) = compile_app(&root.join("App"), "Sample", target);
    let names = program
        .modules
        .iter()
        .flat_map(|m| {
            m.files.iter().map(|f| format!("{}/{}", m.name, f.path.file_name().unwrap().to_string_lossy()))
        })
        .collect();
    let _ = std::fs::remove_dir_all(root);
    names
}

const CONTENT: &[(&str, &str)] = &[
    ("Screens/Light.bloom", "public struct Light: View { public var body: some View { Text(\"Light\") } }\n"),
    (
        "Screens/Heavy.bloom",
        "import Delivery\npublic struct Heavy: View { public var body: some View { Text(deliver()) } }\n",
    ),
    ("Delivery/Send.bloom", "public func deliver() -> String { \"Sent\" }\n"),
    ("Effects/First.bloom", "public func firstEffect() -> String { \"First\" }\n"),
    ("Effects/Second.bloom", "public func secondEffect() -> String { \"Second\" }\n"),
];

#[test]
fn application_and_effect_imports_stay_whole() {
    let names = picked(
        "plain",
        "import Screens\nimport Effects\nstruct Home: View { var body: some View { Light() } }",
        CONTENT,
    );
    assert!(names.contains("Sample/Own.bloom"), "{names:?}");
    assert!(names.contains("Screens/Light.bloom"));
    assert!(names.contains("Effects/First.bloom"));
    assert!(names.contains("Effects/Second.bloom"));
    assert!(!names.contains("Screens/Heavy.bloom"));
    assert!(!names.contains("Delivery/Send.bloom"));
}

#[test]
fn deferred_import_retains_transitive_files() {
    let names = picked(
        "deferred",
        "import Screens\nimport lazy { Heavy } from \"Screens\"\nstruct Home: View { var body: some View { Deferred { Heavy() } placeholder: { Light() } } }",
        CONTENT,
    );
    for name in ["Screens/Light.bloom", "Screens/Heavy.bloom", "Delivery/Send.bloom"] {
        assert!(names.contains(name), "{names:?}");
    }
}

#[test]
fn only_the_selected_shared_member_links() {
    let names = picked(
        "shared",
        "import Models\nstruct Home: View { var body: some View { Text(Reader.shared) } }",
        &[
            ("Models/Reader.bloom", "public struct Reader { public static var shared: String { \"Me\" } }\n"),
            (
                "Models/Device.bloom",
                "import Delivery\npublic struct Device { public static var shared: String { deliver() } }\n",
            ),
            ("Delivery/Send.bloom", "public func deliver() -> String { \"Sent\" }\n"),
        ],
    );
    assert!(names.contains("Models/Reader.bloom"), "{names:?}");
    assert!(!names.contains("Models/Device.bloom"), "{names:?}");
    assert!(!names.contains("Delivery/Send.bloom"));
}

#[test]
fn native_alternatives_and_overloads() {
    let names = picked(
        "native",
        "import Names\nstruct Home: View { var body: some View { Text(label(id: 1)) } }",
        &[
            (
                "Names/Label.native.bloom",
                "public func label(id: Int) -> String { \"native\" }\npublic func label(word: String) -> String { word }\n",
            ),
            ("Names/Label.bloom", "public func label(id: Int) -> String { \"default\" }\n"),
            ("Names/Other.bloom", "public func unused() -> String { \"other\" }\n"),
        ],
    );
    assert!(names.contains("Names/Label.native.bloom"), "{names:?}");
    assert!(!names.contains("Names/Label.bloom"));
    assert!(!names.contains("Names/Other.bloom"), "{names:?}");
}

#[test]
fn sibling_method_keeps_separate_extension() {
    let names = picked(
        "extension",
        "import Models\nstruct Home: View { var body: some View { Text(Reader().headline()) } }",
        &[
            ("Models/Reader.bloom", "public struct Reader { public init() {} }\n"),
            (
                "Models/Headline.bloom",
                "import CopyTrust\nextension Reader { public func headline() -> String { statusTitle() } }\n",
            ),
            ("CopyTrust/Status.bloom", "public func statusTitle() -> String { \"Ready\" }\n"),
            ("Models/Unrelated.bloom", "public struct Other { public init() {} }\n"),
        ],
    );
    assert!(names.contains("Models/Reader.bloom"), "{names:?}");
    assert!(names.contains("Models/Headline.bloom"), "{names:?}");
    assert!(names.contains("CopyTrust/Status.bloom"), "{names:?}");
    assert!(!names.contains("Models/Unrelated.bloom"));
}

#[test]
fn effect_only_import_keeps_dependencies() {
    let names = picked(
        "trigger",
        "import Screens\nstruct Home: View { var body: some View { Text(\"Start\") } }",
        CONTENT,
    );
    for name in ["Screens/Light.bloom", "Screens/Heavy.bloom", "Delivery/Send.bloom"] {
        assert!(names.contains(name), "{names:?}");
    }
}

#[test]
fn callable_registration_with_a_named_sibling_stays() {
    let names = picked(
        "registration",
        "import Models\nstruct Home: View { var body: some View { Text(hello()) } }",
        &[
            ("Models/Hello.bloom", "public func hello() -> String { \"OK\" }\n"),
            ("Models/Register.bloom", "import Actions\nprivate let registration = register()\n"),
            ("Actions/Registry.bloom", "public func register() -> Int { 0 }\n"),
            ("Models/Unrelated.bloom", "public struct Other { public init() {} }\n"),
        ],
    );
    assert!(names.contains("Models/Register.bloom"), "{names:?}");
    assert!(names.contains("Actions/Registry.bloom"));
    assert!(!names.contains("Models/Unrelated.bloom"));
}

#[test]
fn literal_configuration_can_be_omitted_but_a_default_that_calls_code_stays() {
    let names = picked(
        "defaults",
        "import Models\nstruct Home: View { var body: some View { Text(hello()) } }",
        &[
            ("Models/Hello.bloom", "public func hello() -> String { \"OK\" }\n"),
            (
                "Models/Options.bloom",
                "struct Options { var on: Bool = false\n var values: [String] = [] }\nlet choice = Options(on: true)\n",
            ),
            ("Models/Routing.bloom", "struct Routing { var token: Int = register() }\n"),
            ("Models/Register.bloom", "let routing = Routing()\n"),
            ("Models/Registry.bloom", "func register() -> Int { 0 }\n"),
        ],
    );
    assert!(names.contains("Models/Register.bloom"), "{names:?}");
    assert!(names.contains("Models/Registry.bloom"));
    assert!(!names.contains("Models/Options.bloom"), "{names:?}");
}

#[test]
fn temporary_values_and_token_tables_are_not_registry_calls() {
    let names = picked(
        "builtins",
        "import Models\nstruct Home: View { var body: some View { Text(hello()) } }",
        &[
            ("Models/Hello.bloom", "public func hello() -> String { \"OK\" }\n"),
            (
                "Models/Timings.bloom",
                "private let delay: Duration = .milliseconds(500)\nprivate let metrics = defineTokens({ space: { bookmark: 40 } })\n",
            ),
            ("Models/Register.bloom", "private let start = Registry.register()\n"),
            ("Models/Registry.bloom", "struct Registry { static func register() -> String { \"Done\" } }\n"),
        ],
    );
    assert!(names.contains("Models/Register.bloom"), "{names:?}");
    assert!(names.contains("Models/Registry.bloom"));
    assert!(!names.contains("Models/Timings.bloom"), "{names:?}");
}

#[test]
fn standalone_only_keeps_every_file_for_a_possible_host() {
    let root = std::env::temp_dir().join(format!("bloom-native-host-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    file(&root.join("Kit/bloom.json"), r#"{"name":"SampleKit","dependencies":{"Bloom":"3.0.0"}}"#);
    for (name, content) in CONTENT {
        file(&root.join("Kit/components").join(name), content);
    }
    file(
        &root.join("App/bloom.json"),
        r#"{"name":"Sample","app":{"id":"org.oxy.sample","platforms":{"ios":18,"android":26}},"modules":{"Host":{"native":"island"}},"dependencies":{"Bloom":"3.0.0","SampleKit":{"path":"../Kit"}}}"#,
    );
    file(
        &root.join("App/app/index.bloom"),
        "import Host\nstruct Hello: View { var body: some View { Host() } }\n",
    );
    file(
        &root.join("App/components/Host/Host.bloom"),
        "import Screens\npublic struct Host: View { public var body: some View { Light() } }\n",
    );
    for selection in [None, Some(&["Sample".into()][..]), Some(&["Host".into()][..])] {
        for target in [Target::SwiftUI, Target::KotlinCompose] {
            let program = bloom_native::load_program(&root.join("App"), &[], selection, target, false)
                .unwrap_or_else(|errors| panic!("{}", errors[0].render(None)));
            assert!(program.modules.iter().any(|m| m.name == "Delivery"));
            assert!(program.modules.iter().any(|m| m.files.iter().any(|f| f.path.ends_with("Heavy.bloom"))));
        }
    }
    let _ = std::fs::remove_dir_all(root);
}

#[test]
fn private_environment_keys_and_checked_local_movies() {
    let root = std::env::temp_dir().join(format!("bloom-ios-resources-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    file(
        &root.join("bloom.json"),
        r#"{"name":"Sample","app":{"id":"org.oxy.sample","platforms":{"ios":18,"android":26}},"dependencies":{"Bloom":"3.0.0"}}"#,
    );
    file(
        &root.join("app/index.bloom"),
        r#"// "/unused.mp4"
private let localKey = EnvironmentKey("localKey", default: "here")
let internalKey = EnvironmentKey("internalKey", default: "here")
public let publicKey = EnvironmentKey("publicKey", default: "here")
let films = ["/one.mp4", "/one.mp4", "https://example.org/two.mp4", "/nested/three.mp4", "/absent.mp4"]
struct Hello: View { var body: some View { Text(films.first ?? "") } }
"#,
    );
    for name in ["one.mp4", "two.mp4", "unused.mp4", "nested/three.mp4"] {
        file(&root.join("public").join(name), name);
    }
    let program = bloom_native::load_program(&root, &[], Some(&["Sample".into()]), Target::SwiftUI, false)
        .unwrap_or_else(|e| panic!("{}", e[0].render(None)));
    let emitted =
        bloom_native::emit(&program, Target::SwiftUI).unwrap_or_else(|e| panic!("{}", e[0].render(None)));
    let all = emitted.iter().map(|e| e.text.as_str()).collect::<String>();
    assert!(all.contains("fileprivate var localKey:"), "{all}");
    assert!(all.contains("public var publicKey:"));
    assert!(all.contains("  var internalKey:"));
    assert!(!all.contains("public var internalKey:"));
    let output = root.join(".bloom/ios");
    bloom_native::swift::project::write_app_project(&output, &program, &emitted, "org.oxy.sample", 18)
        .unwrap();
    let resources = output.join("App/Resources");
    let paths = std::fs::read_dir(&resources)
        .unwrap()
        .flatten()
        .map(|e| e.file_name().to_string_lossy().into_owned())
        .collect::<Vec<_>>();
    assert_eq!(paths, ["one.mp4"]);

    let (android, _) = compile_app(&root, "Sample", Target::KotlinCompose);
    let output = root.join(".bloom/android");
    bloom_native::android::write_app_project(&output, &android, "org.oxy.sample", 26).unwrap();
    let files = output.join("app/src/main/assets/resources");
    assert_eq!(std::fs::read_dir(&files).unwrap().count(), 1);
    assert_eq!(std::fs::read_to_string(files.join("one.mp4")).unwrap(), "one.mp4");
    let _ = std::fs::remove_dir_all(root);
}

// Use the real public package in a consumer with no chat, media library or
// audio imports. A larger app can mask missing dependencies and extra permissions.
#[test]
fn the_camera_sheet_links_on_its_own_without_a_microphone() {
    let root = scratch::fixture("../../../../ui").join("PhotoNote");
    file(
        &root.join("bloom.json"),
        r#"{"name":"PhotoNote","app":{"id":"org.oxy.note","platforms":{"ios":18,"android":26}},"dependencies":{"Bloom":"3.0.0","BloomUI":{"path":".."}}}"#,
    );
    file(
        &root.join("app/index.bloom"),
        r#"import CameraUI
struct Note: View {
  @State private var open = false
  @State private var name = ""
  var body: some View {
    CameraSheet(presented: $open, onCapture: { photo in name = photo.name }) {
      Menu(Button("Attach")) {
        Item("Camera").onPress { open = true }
      }.menuStyle(.prominent).label("Attach")
    }
  }
}"#,
    );
    for target in [Target::KotlinCompose, Target::SwiftUI] {
        let (program, files) = compile_app(&root, "PhotoNote", target);
        let sheet =
            files.iter().find(|f| f.path.file_stem().is_some_and(|s| s == "CameraSheet")).expect("sheet");
        assert!(sheet.text.contains(".matchedGeometry") && sheet.text.contains("PanelAccessoryDialog("));
        let out = root.join("out");
        let (manifest, camera, microphone) = match target {
            Target::KotlinCompose => {
                bloom_native::android::write_app_project(&out, &program, "org.oxy.note", 26).unwrap();
                (
                    "app/src/main/AndroidManifest.xml",
                    "android.permission.CAMERA",
                    "android.permission.RECORD_AUDIO",
                )
            }
            Target::SwiftUI => {
                bloom_native::swift::project::write_app_project(&out, &program, &files, "org.oxy.note", 18)
                    .unwrap();
                ("App/Info.plist", "NSCameraUsageDescription", "NSMicrophoneUsageDescription")
            }
        };
        let text = std::fs::read_to_string(out.join(manifest)).unwrap();
        assert!(text.contains(camera) && !text.contains(microphone), "{text}");
    }
}

#[test]
fn an_unused_recorder_neither_requests_audio_nor_shadows_a_native_node() {
    let media = [
        (
            "Media/Photo.bloom",
            "public struct Photo: View { public var body: some View { Text(\"Photo\") } }\n",
        ),
        (
            "Media/Voice.bloom",
            r#"public struct Voice: View {
  public var body: some View {
    Text("Voice").task {
      let recorder = AudioRecorder(onLevel: { _ in })
      let active = await recorder.start()
    }
  }
}
struct ProgressBar: View { var body: some View { Text("Custom") } }
"#,
        ),
    ];
    let photo = linked(
        "photo",
        "import Media\nstruct Home: View { var body: some View { VStack { Photo()\n ProgressBar(0.5, 1.0).thickness(.sm) } } }\n",
        &media,
        Target::KotlinCompose,
    );
    assert!(photo.contains("Media/Photo.bloom"));
    assert!(!photo.contains("Media/Voice.bloom"), "{photo:?}");
    assert!(!photo.contains("Bloom/Audio.bloom"), "{photo:?}");
    let voice = linked(
        "voice",
        "import Media\nstruct Home: View { var body: some View { Voice() } }\n",
        &media,
        Target::KotlinCompose,
    );
    assert!(voice.contains("Media/Voice.bloom") && voice.contains("Bloom/Audio.bloom"), "{voice:?}");
}
