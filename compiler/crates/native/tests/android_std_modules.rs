//! What an Android app takes from the standard library's modules it uses, and only then: the camera's permission and feature in
//! the manifest, CameraX and OkHttp in the build file, and the activity's registration of the permission and picker results. An
//! app that uses none of them carries none of it.

use std::path::PathBuf;

struct Project {
    manifest: String,
    gradle: String,
    settings: String,
    proguard: String,
    activity: String,
    files: Vec<String>,
    /// What the program and the standard library's Bloom emit as Kotlin, all in one text.
    std: String,
    /// The file provider's paths (`res/xml/bloom_files.xml`), empty when the app shares none.
    file_paths: String,
}

fn project(tag: &str, view: &str, std: &[&str]) -> Project {
    project_asking(tag, view, std, "")
}

/// [project] of an app whose `App(…)` also says `asks` (`, permissions: [.approximateLocation]`).
fn project_asking(tag: &str, view: &str, std: &[&str], asks: &str) -> Project {
    let root: PathBuf = std::env::temp_dir().join(format!("bloom-native-std-{tag}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/Gemies");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        format!(
            "let package = Package(\n  name: \"Gemies\",\n  platforms: [.android(26)],\n  app: App(id: \"ai.gemies.app\"{asks}),\n  targets: [.app(\"Gemies\")]\n)\n"
        ),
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
        settings: read("settings.gradle.kts"),
        proguard: read("app/proguard-rules.pro"),
        activity,
        files,
        std,
        file_paths: std::fs::read_to_string(out.join("app/src/main/res/xml/bloom_files.xml"))
            .unwrap_or_default(),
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
const IMAGES: &str = "public struct App: View {\n  @State private var side = 0\n  public var body: some View {\n    Text(\"x\").task {\n      if let url = URL.parse(\"file:///photo.jpg\") {\n        let size = try? await ImageManipulator.size(of: url)\n        let image = try? await ImageManipulator.manipulate(url, [.crop(x: 0, y: 0, width: 10, height: 10), .resize(width: 512), .fit(maxSide: 256), .rotate(degrees: 90), .flip(.horizontal)], format: .webp, quality: 0.8)\n        side = image?.width ?? size?.width ?? 0\n        image?.release()\n      }\n    }\n  }\n}\n";
const LOCATION: &str = "public struct App: View {\n  @State private var here = \"\"\n  public var body: some View {\n    Text(here).task {\n      do {\n        let fix = try await Geolocation.current(highAccuracy: true, timeout: 10)\n        here = \"\\(fix.latitude),\\(fix.longitude) ±\\(fix.accuracy)\"\n      } catch let failure as GeolocationError {\n        here = failure == .denied ? \"denied\" : \"none\"\n      } catch {\n        here = \"none\"\n      }\n    }\n  }\n}\n";
const AUDIO_STREAM: &str = "public struct App: View {\n  @State private var level = 0.0\n  public var body: some View {\n    Text(\"\\(level)\").task {\n      let stream = AudioStream(onFrame: { frame in let _ = frame.count }, onStopped: { reason in level = reason == .routeLost ? 1.0 : 0.0 })\n      let started = await stream.start(cancellation: Task.signal)\n      if started == .blocked { await Permissions.openSettings() }\n      stream.play([0, 0, 1, 0], item: \"a\")\n      let heard = await stream.interrupt()\n      level = stream.inputLevel\n      stream.setInputMuted(true)\n      stream.setRoute(.earpiece)\n      stream.setOutputMuted(stream.stopReason == none)\n      let out = stream.activeRoute == .bluetooth\n      stream.stop()\n    }\n  }\n}\n";
const LIVE_AUDIO: &str = "public struct App: View {\n  @State private var speaking: [String] = []\n  public var body: some View {\n    Text(\"\\(speaking.count)\").task {\n      let room = LiveAudioRoom.join(\"wss://lk.example.com\", token: \"t\", cancellation: Task.signal, onState: { state in if state == .disconnected { speaking = [] } }, onSpeakers: { ids in speaking = ids })\n      let mic = await room.setMicrophone(true)\n      if mic == .blocked { await Permissions.openSettings() }\n      room.leave()\n    }\n  }\n}\n";
const BOTTOM_ACCESSORY: &str = "public struct App: View {\n  @State private var on = false\n  public var body: some View {\n    Text(\"x\").onPress {\n      if on { BottomAccessory.hide(\"call\") } else { BottomAccessory.show(\"call\") { Text(\"On a call\").padding(.sm) } }\n      on = !on\n    }\n  }\n}\n";
const SOUND: &str = "public struct App: View {\n  @State private var ringing = false\n  public var body: some View {\n    Text(\"x\").task {\n      let chime = SoundPlayer(\"voice-connect\")\n      chime.play()\n      let ring = SoundPlayer(\"https://cdn.example.com/ring.mp3\", use: .ringtone, loops: true, onEnded: { ringing = false })\n      ring.play()\n      ringing = ring.isPlaying\n      ring.stop()\n      let reading = SoundPlayer(\"https://api.example.com/media/clip.mp3\", use: .speech, onEnded: { ringing = false })\n      reading.play()\n      reading.pause()\n      ringing = reading.isPaused\n      reading.resume()\n      ringing = reading.failed\n    }\n  }\n}\n";
const HEATMAP: &str = "public struct App: View {\n  @State private var picked = \"\"\n  let days: [ActivityHeatmapDay] = [ActivityHeatmapDay(date: \"2026-12-06\", count: 2)]\n  public var body: some View {\n    ActivityHeatmap(days).onPressDay { day in picked = day.date }\n  }\n}\n";
const HEATMAP_UNNAMED: &str = "public struct App: View {\n  @State private var picked = 0\n  let days: [String] = []\n  public var body: some View {\n    Text(\"x\")\n  }\n}\n";
const IMAGE_SOURCE: &str = "public struct App: View {\n  let frame: [Int] = [255, 216, 255]\n  public var body: some View {\n    VStack {\n      Image(imageSource(bytes: frame, mimeType: \"image/jpeg\"))\n      Image(imageSource(base64: \"/9j/\", mimeType: \"image/jpeg\"))\n    }\n  }\n}\n";
const BLUR_HASH: &str = "public struct App: View {\n  public var body: some View {\n    Image(BlurHash.image(\"LEHV6nWB2yk8pyo0adR*.7kCMdnj\") ?? \"\")\n  }\n}\n";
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
    for artifact in ["camera-core", "camera-camera2", "camera-lifecycle", "camera-view", "camera-video"] {
        assert!(p.gradle.contains(&format!("androidx.camera:{artifact}:")), "{artifact}\n{}", p.gradle);
    }
    assert!(p.activity.contains("so.oxy.bloom.std.BloomResults.register(this)"), "{}", p.activity);
    assert!(p.files.iter().any(|f| f.ends_with("std/CameraExterns.kt")), "{:?}", p.files);
    // The camera uses Documents for both reading and writing. Even a camera-only app
    // needs the encoder referenced by FileWriter.appendText.
    assert!(p.std.contains("fun base64Encoded("), "{}", p.std);
    assert!(!p.manifest.contains("RECORD_AUDIO"), "{}", p.manifest);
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
    assert!(p.std.contains("class PickedDocument("), "{}", p.std);
    assert!(p.std.contains("fun base64Encoded("), "{}", p.std);
    for file in ["std/AudioExterns.kt", "std/PermissionsExterns.kt", "std/DocumentsExterns.kt"] {
        assert!(p.files.iter().any(|f| f.ends_with(file)), "{file} in {:?}", p.files);
    }
    assert!(!p.gradle.contains("androidx.camera"), "{}", p.gradle);
    // An app that does not record does not carry the permission.
    let other = project("no-audio", PERMISSIONS, &["Permissions"]);
    assert!(!other.manifest.contains("RECORD_AUDIO"), "{}", other.manifest);
}

#[test]
fn an_app_that_asks_only_for_the_approximate_location_declares_the_coarse_permission_alone() {
    let p = project_asking(
        "approximate-location",
        LOCATION,
        &["Geolocation"],
        ", permissions: [.approximateLocation]",
    );
    assert_eq!(p.manifest.matches("android.permission.ACCESS_COARSE_LOCATION").count(), 1, "{}", p.manifest);
    assert!(!p.manifest.contains("ACCESS_FINE_LOCATION"), "{}", p.manifest);
    // Asked with the precise one too, `.location` wins: both are declared.
    let both = project_asking(
        "both-locations",
        LOCATION,
        &["Geolocation"],
        ", permissions: [.approximateLocation, .location]",
    );
    assert!(both.manifest.contains("ACCESS_FINE_LOCATION"), "{}", both.manifest);
}

#[test]
fn an_app_that_reads_its_location_declares_both_location_permissions_and_links_its_externs() {
    let p = project("location", LOCATION, &["Geolocation"]);
    for name in ["android.permission.ACCESS_COARSE_LOCATION", "android.permission.ACCESS_FINE_LOCATION"] {
        assert_eq!(p.manifest.matches(name).count(), 1, "{name}\n{}", p.manifest);
    }
    assert!(p.activity.contains("so.oxy.bloom.std.BloomResults.register(this)"), "{}", p.activity);
    for file in ["std/GeolocationExterns.kt", "std/PermissionsExterns.kt"] {
        assert!(p.files.iter().any(|f| f.ends_with(file)), "{file} in {:?}", p.files);
    }
    assert!(p.std.contains("locationCurrent("), "{}", p.std);
    // An app that does not read it does not carry the permission.
    let other = project("no-location", PERMISSIONS, &["Permissions"]);
    assert!(!other.manifest.contains("LOCATION"), "{}", other.manifest);
}

#[test]
fn an_app_that_opens_a_socket_links_okhttp_only_then() {
    let p = project("socket", SOCKET, &["WebSocket"]);
    assert!(p.gradle.contains("com.squareup.okhttp3:okhttp:"), "{}", p.gradle);
    assert!(p.files.iter().any(|f| f.ends_with("std/WebSocketExterns.kt")), "{:?}", p.files);
    assert!(!p.gradle.contains("androidx.camera") && !p.activity.contains("BloomResults"), "{}", p.gradle);
}

#[test]
fn an_app_that_joins_a_live_audio_room_links_its_externs_and_permissions_only_then() {
    let p = project("live-audio", LIVE_AUDIO, &["LiveAudio"]);
    for file in ["std/LiveAudioExterns.kt", "std/PermissionsExterns.kt"] {
        assert!(p.files.iter().any(|f| f.ends_with(file)), "{file} in {:?}", p.files);
    }
    assert!(p.activity.contains("so.oxy.bloom.std.BloomResults.register(this)"), "{}", p.activity);
    // LiveKit's Android SDK is linked, its audio routing read from JitPack for that group alone, and nothing the room does not use.
    assert!(p.gradle.contains("implementation(\"io.livekit:livekit-android:"), "{}", p.gradle);
    assert!(!p.gradle.contains("androidx.camera"), "{}", p.gradle);
    assert!(
        p.settings.contains("maven(\"https://jitpack.io\")")
            && p.settings.contains("includeGroup(\"com.github.davidliu\")"),
        "{}",
        p.settings
    );
    // The microphone is declared (a listener never opens it); the SDK's camera and screen capture are taken out.
    for line in [
        "android.permission.RECORD_AUDIO\"",
        "android.permission.MODIFY_AUDIO_SETTINGS\"",
        "android.permission.CAMERA\" tools:node=\"remove\"",
        "android.permission.FOREGROUND_SERVICE_MEDIA_PROJECTION\" tools:node=\"remove\"",
        "io.livekit.android.room.track.screencapture.ScreenCaptureService\" tools:node=\"remove\"",
        "android.hardware.microphone\" android:required=\"false\"",
    ] {
        assert!(p.manifest.contains(line), "{line} in {}", p.manifest);
    }
    // R8 keeps the JNI glue WebRTC loads by name, or the release app aborts as it starts.
    assert!(p.proguard.contains("-keep class livekit.org.jni_zero.** { *; }"), "{}", p.proguard);
    // The class JniZero names and the AAR does not ship: R8 is told it is missing on purpose, or a shrunk build fails.
    assert!(p.proguard.contains("-dontwarn livekit.org.jni_zero.JniZeroJni"), "{}", p.proguard);
    assert!(p.std.contains("liveAudioOpen("), "{}", p.std);
    let plain = project("no-live-audio", PLAIN, &[]);
    assert!(!plain.files.iter().any(|f| f.contains("LiveAudio")), "{:?}", plain.files);
    assert!(
        !plain.gradle.contains("livekit")
            && !plain.settings.contains("jitpack")
            && !plain.proguard.contains("livekit"),
        "{}",
        plain.settings
    );
    assert!(
        !plain.manifest.contains("RECORD_AUDIO") && !plain.manifest.contains("tools:node"),
        "{}",
        plain.manifest
    );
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

#[test]
fn an_app_that_changes_images_links_the_image_manipulator_only_then() {
    let p = project("images", IMAGES, &["ImageManipulator"]);
    for file in ["std/ImageManipulatorExterns.kt", "std/ImageGeometry.kt"] {
        assert!(p.files.iter().any(|f| f.ends_with(file)), "{file} in {:?}", p.files);
    }
    // The Bloom side flattens the actions for the externs it calls.
    for call in ["imageManipulate(", "imageSize(", "imageRelease("] {
        assert!(p.std.contains(call), "{call}");
    }
    // It asks for nothing: no permission, no results registered, no dependency.
    assert!(!p.activity.contains("BloomResults"), "{}", p.activity);
    for permission in ["CAMERA", "RECORD_AUDIO", "READ_MEDIA_IMAGES", "READ_EXTERNAL_STORAGE"] {
        assert!(!p.manifest.contains(permission), "{permission}\n{}", p.manifest);
    }
    let plain = project("no-images", PLAIN, &[]);
    assert!(!plain.files.iter().any(|f| f.ends_with("std/ImageManipulatorExterns.kt")), "{:?}", plain.files);
}

const FILE_BYTES: &str = "public struct App: View {\n  @State private var hash = \"\"\n  public var body: some View {\n    Text(hash).task {\n      if let url = URL.parse(\"https://cdn.example.com/blob\") {\n        let fetched = try? await FileBytes.fetch(url, headers: [\"Authorization\": \"Bearer t\"], name: \"a.bin\", mimeType: \"application/octet-stream\", cancellation: Task.signal, onProgress: { received in })\n        if let file = fetched {\n          let size = (try? await FileBytes.size(of: file.url)) ?? 0\n          let slice = (try? await FileBytes.read(file.url, offset: 0, length: size)) ?? \"\"\n          var written: PickedDocument? = none\n          if let writer = try? await FileWriter.create(name: \"b.bin\", mimeType: \"image/jpeg\") {\n            try? await writer.append(slice)\n            written = try? await writer.finish()\n            await writer.discard()\n          }\n          let _ = try? await FileBytes.save(file.url, name: \"a.bin\", mimeType: \"application/octet-stream\")\n          let next = (try? await BlurHash.encode(written?.url ?? url, componentsX: 4, componentsY: 3)) ?? \"\"\n          hash = BlurHash.image(next, width: 32, height: 32) ?? \"\"\n          file.release()\n        }\n      }\n    }\n  }\n}\n";

#[test]
fn an_app_that_reads_and_writes_file_bytes_links_the_documents_and_image_externs() {
    let p = project("file-bytes", FILE_BYTES, &["Documents", "BlurHash"]);
    for file in ["std/DocumentsExterns.kt", "std/ImageManipulatorExterns.kt", "std/ImageGeometry.kt"] {
        assert!(p.files.iter().any(|f| f.ends_with(file)), "{file} in {:?}", p.files);
    }
    // The Bloom side calls the externs with plain strings, numbers and lists; the hash and its picture are Bloom's.
    for call in [
        "fileBytesFetch(",
        "fileBytesSize(",
        "fileBytesRead(",
        "fileWriterCreate(",
        "fileWriterAppend(",
        "fileWriterFinish(",
        "fileWriterDiscard(",
        "fileBytesSave(",
        "imagePixels(",
        "fun blurHashOf(",
        "fun bmpBytes(",
    ] {
        assert!(p.std.contains(call), "{call}");
    }
    let plain = project("no-file-bytes", PLAIN, &[]);
    assert!(!plain.files.iter().any(|f| f.ends_with("std/ImageManipulatorExterns.kt")), "{:?}", plain.files);
}

const CAPTURE: &str = "public struct App: View {\n  @State var name: String = \"\"\n  public var body: some View {\n    Button(\"Camera\") { Task { name = (await PhotoPicker.pick(source: .camera)).first?.name ?? \"\" } }\n  }\n}\n";

#[test]
fn an_app_that_takes_a_photo_with_the_system_camera_shares_its_cache_with_it() {
    let p = project("capture", CAPTURE, &["Media", "Documents"]);
    for want in [
        "android:name=\"androidx.core.content.FileProvider\"",
        "android:authorities=\"${applicationId}.bloom-files\"",
        "android:grantUriPermissions=\"true\"",
        "android:resource=\"@xml/bloom_files\"",
    ] {
        assert!(p.manifest.contains(want), "{want}\n{}", p.manifest);
    }
    assert!(p.activity.contains("BloomResults.register(this)"), "{}", p.activity);
    assert!(p.files.iter().any(|f| f.ends_with("std/MediaExterns.kt")), "{:?}", p.files);
    assert!(p.std.contains("mediaCapture("), "{}", p.std);
    // An app that picks no media shares nothing.
    let plain = project("capture-none", PLAIN, &[]);
    assert!(!plain.manifest.contains("FileProvider"), "{}", plain.manifest);
}

const SHARE_FILE: &str = "public struct App: View {\n  @State private var outcome = \"\"\n  public var body: some View {\n    Text(outcome).task {\n      if let writer = try? await FileWriter.create(name: \"lease.pdf\", mimeType: \"application/pdf\") {\n        if let file = try? await writer.finish() {\n          outcome = (await FileBytes.share(file.url, name: file.name, mimeType: \"application/pdf\", title: \"Lease\")).rawValue\n          file.release()\n        }\n      }\n    }\n  }\n}\n";

#[test]
fn an_app_that_shares_a_file_of_its_own_lets_the_receiving_app_read_it() {
    let p = project("share-file", SHARE_FILE, &["Documents"]);
    for want in [
        "android:name=\"androidx.core.content.FileProvider\"",
        "android:authorities=\"${applicationId}.bloom-files\"",
        "android:grantUriPermissions=\"true\"",
        "android:resource=\"@xml/bloom_files\"",
    ] {
        assert!(p.manifest.contains(want), "{want}\n{}", p.manifest);
    }
    // The app's files (`FileWriter`, `FileBytes.fetch`) are shared from `cacheDir/bloom-files`; the camera's path is not there.
    assert!(p.file_paths.contains("<cache-path name=\"files\" path=\"bloom-files/\" />"), "{}", p.file_paths);
    assert!(!p.file_paths.contains("bloom-capture/"), "{}", p.file_paths);
    assert!(p.std.contains("fileBytesShare("), "{}", p.std);
    // An app that takes a photo with the camera and keeps files shares both folders.
    let both = project("share-file-capture", CAPTURE, &["Media", "Documents"]);
    assert!(
        both.file_paths.contains("bloom-capture/") && both.file_paths.contains("bloom-files/"),
        "{}",
        both.file_paths
    );
}

const PICK_IMAGES: &str = "public struct App: View {\n  @State var count = 0\n  public var body: some View {\n    Button(\"Photos\") { Task { count = (await PhotoPicker.pick(limit: none, filter: .images)).count } }\n  }\n}\n";

#[test]
fn an_app_picks_only_pictures_with_no_limit() {
    // `PhotoPicker.pick(limit: none, filter: .images)` (a chat's attachments): the library's photos only, as many as the person picks;
    // the extern is asked for 0 (no limit) and pictures without videos, which the runtime turns into `PickVisualMedia.ImageOnly`.
    let p = project("pick-images", PICK_IMAGES, &["Media", "Documents"]);
    assert!(p.std.contains("mediaPick("), "{}", p.std);
    assert!(p.std.contains("enum class MediaFilter"), "{}", p.std);
    let externs = std::fs::read_to_string(
        std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../../runtime/android/so/oxy/bloom/std/MediaExterns.kt"),
    )
    .expect("MediaExterns.kt");
    assert!(externs.contains("fun mediaPick(limit: Long, images: Boolean, videos: Boolean)"), "{externs}");
    assert!(externs.contains("PickVisualMedia.ImageOnly"), "{externs}");
}

const WEB: &str = "public struct App: View {\n  @State private var line = WebContentChannel()\n  @State private var height = 200.0\n  public var body: some View {\n    VStack {\n      if let url = URL.parse(\"https://js.provider.example/fields\") {\n        WebContent(url: url, channel: line, permissions: [.payment], title: \"Card\", onMessage: { message in height = message.data[\"height\"]?.number ?? height })\n          .frame(height: height)\n      }\n      Button(\"Pay\") { _ = line.post(message: jsonObject([\"type\": String.encode(\"confirm\")])) }\n    }\n  }\n}\n";

#[test]
fn an_app_that_hosts_a_page_links_the_web_view_and_nothing_else() {
    let p = project("web-content", WEB, &["WebContent"]);
    assert!(p.files.iter().any(|f| f.ends_with("std/WebContentExterns.kt")), "{:?}", p.files);
    assert!(p.std.contains("webContentSurface("), "{}", p.std);
    assert!(p.std.contains("webContentPost("), "{}", p.std);
    // The platform's WebView only: no dependency, no permission beyond the network every app has, no JavaScript interface.
    assert!(!p.gradle.contains("androidx.webkit"), "{}", p.gradle);
    assert!(!p.activity.contains("BloomResults"), "{}", p.activity);
    assert!(
        !include_str!("../../../../runtime/android/so/oxy/bloom/std/WebContentExterns.kt")
            .contains("addJavascriptInterface(")
    );
    let plain = project("web-content-none", PLAIN, &[]);
    assert!(!plain.files.iter().any(|f| f.ends_with("std/WebContentExterns.kt")), "{:?}", plain.files);
}

const SESSION: &str = "public struct App: View {\n  @State private var seen = false\n  public var body: some View {\n    Text(\"x\").task {\n      let visit = SessionStore(name: \"checkout\")\n      visit.setBool(true, for: \"seen\")\n      seen = visit.bool(\"seen\") ?? false\n      if EmbeddingPage.isEmbedded, let url = URL.parse(\"https://merchant.example/done\") { _ = Browser.open(url, target: .sameTab) }\n      if OpenerPage.hasOpener, OpenerPage.answer(JSONValue.null, to: \"https://merchant.example\") { OpenerPage.close() }\n    }\n  }\n}\n";

#[test]
fn a_session_store_and_the_browser_s_same_tab_compile_on_android() {
    let p = project("session", SESSION, &["Storage", "Browser"]);
    assert!(p.files.iter().any(|f| f.ends_with("std/StorageExterns.kt")), "{:?}", p.files);
    assert!(p.files.iter().any(|f| f.ends_with("std/BrowserExterns.kt")), "{:?}", p.files);
    // Where a URL opens (`tel:` the dialer, `sms:` a SENDTO, a page the Custom Tab), linked with the externs that call it.
    assert!(p.files.iter().any(|f| f.ends_with("std/UrlOpener.kt")), "{:?}", p.files);
    assert!(p.std.contains("\"session\""), "{}", p.std);
    assert!(p.std.contains("browserNavigate("), "{}", p.std);
    assert!(p.std.contains("openerAnswer(") && p.std.contains("pageCloseWindow("), "{}", p.std);
}

const BIG: &str = "public struct App: View {\n  @State private var shown = \"\"\n  public var body: some View {\n    Text(shown).task {\n      let total = (BigInt.parse(\"1999\") ?? BigInt.zero) * BigInt(3) + BigInt(500)\n      let rate = total.multiplied(byDecimal: \"0.0912\", rounding: .halfEven) ?? total\n      shown = \"\\(rate.formatted(scale: 2, locale: \"es-ES\")) \\(total.decimalText(scale: 2)) \\(total < rate)\"\n    }\n  }\n}\n";

#[test]
fn an_app_that_counts_big_integers_links_big_integer_only_then() {
    let p = project("big-int", BIG, &["BigInt"]);
    assert!(p.files.iter().any(|f| f.ends_with("std/BigIntExterns.kt")), "{:?}", p.files);
    assert!(p.std.contains("bigMul("), "{}", p.std);
    assert!(p.std.contains("bigFormat("), "{}", p.std);
    let plain = project("big-int-none", PLAIN, &[]);
    assert!(!plain.files.iter().any(|f| f.ends_with("std/BigIntExterns.kt")), "{:?}", plain.files);
}

const SOCKET_IO: &str = "public struct App: View {\n  @State private var status = \"\"\n  public var body: some View {\n    Text(status).task {\n      let socket = SocketIOClient(\"https://api.example.com\", path: \"/realtime/socket.io\")\n      socket.onConnect = { socket.emit(\"subscribe\", JSONValue.null, ack: { ack in status = \"ok\" }) }\n      socket.on(\"intent.updated\") { data in status = data[\"status\"]?.string ?? \"\" }\n      socket.connect()\n    }\n  }\n}\n";

#[test]
fn an_app_that_speaks_socket_io_links_the_web_socket_under_it() {
    let p = project("socket-io", SOCKET_IO, &["SocketIO"]);
    assert!(p.files.iter().any(|f| f.ends_with("std/WebSocketExterns.kt")), "{:?}", p.files);
    assert!(p.gradle.contains("okhttp"), "{}", p.gradle);
    assert!(p.std.contains("class SocketIOClient"), "{}", p.std);
    // Engine.IO's polling fallback rides along, over the HTTP client's externs.
    assert!(p.std.contains("class EngineIOSession"), "{}", p.std);
    assert!(p.files.iter().any(|f| f.ends_with("std/HttpExterns.kt")), "{:?}", p.files);
}

const DOWNLOAD: &str = "public struct App: View {\n  public var body: some View {\n    Button(\"PDF\") { Task { _ = try? await HTTPClient(baseURL: URL.parse(\"https://api.example\")!).download(\"q.pdf\", name: \"q.pdf\", type: \"application/pdf\") } }\n  }\n}\n";

#[test]
fn an_app_that_downloads_asks_where_to_save_through_the_activity() {
    let p = project("download", DOWNLOAD, &["HTTP"]);
    // `HTTPClient.download` saves through the activity's create-document launcher, registered as it is created.
    assert!(p.activity.contains("so.oxy.bloom.std.BloomResults.register(this)"), "{}", p.activity);
    for file in ["std/HttpExterns.kt", "std/BloomResults.kt", "std/Files.kt"] {
        assert!(p.files.iter().any(|f| f.ends_with(file)), "{file} in {:?}", p.files);
    }
    assert!(p.std.contains("requestDownload("), "requestDownload");
}

const RENDER: &str = "public struct App: View {\n  @State private var snapshot = ViewSnapshot()\n  @State private var made = \"\"\n  public var body: some View {\n    SnapshotView(snapshot: snapshot) {\n      Placed(layout: MediaLayout(x: 0.4, scale: 2.0)) { Filtered(matrix: ColorMatrix.saturation(0.0)) { Text(\"x\") } }\n    }\n    .task {\n      let overlay = await snapshot.image(width: 1080.0, height: 1920.0)\n      let photo = await ViewSnapshot.render(VStack { Text(\"photo\") }, width: 640.0, height: 640.0)\n      if let url = URL.parse(\"file:///a.mp4\") {\n        let story = await MediaRender.compose(url, video: true, overlay: overlay?.url)\n        let loop = await MediaRender.boomerang(url)\n        let clip = await MediaRender.join([MediaClip(url: url, speed: 2.0)])\n        let read = await MediaRender.probe(url, video: true)\n        let small = await MediaRender.transcode(url, maxShortSide: 720, bitrate: 2500000)\n        made = photo?.name ?? story?.name ?? loop?.name ?? clip?.name ?? small?.name ?? read?.top ?? \"\"\n      }\n    }\n  }\n}\n";

#[test]
fn an_app_that_renders_media_links_media3_transformer_only_then() {
    let p = project("render", RENDER, &["MediaRender"]);
    assert!(p.files.iter().any(|f| f.ends_with("std/MediaRenderExterns.kt")), "{:?}", p.files);
    for artifact in ["media3-transformer", "media3-effect"] {
        assert!(p.gradle.contains(&format!("androidx.media3:{artifact}:")), "{artifact}\n{}", p.gradle);
    }
    for call in [
        "snapshotSurface(",
        "snapshotCapture(",
        "snapshotRender(",
        "filteredSurface(",
        "placedSurface(",
        "mediaCompose(",
        "mediaBoomerang(",
        "mediaJoin(",
        "mediaProbe(",
        "mediaTranscode(",
    ] {
        assert!(p.std.contains(call), "{call}");
    }
    // It asks for no permission.
    for permission in ["CAMERA", "RECORD_AUDIO"] {
        assert!(!p.manifest.contains(permission), "{permission}\n{}", p.manifest);
    }
    // The views it draws off screen (`ViewSnapshot.render`) are composed in the host at its root, which takes no room.
    assert!(p.activity.contains("so.oxy.bloom.std.BloomSnapshotHost()"), "{}", p.activity);
    let plain = project("no-render", PLAIN, &[]);
    assert!(!plain.activity.contains("BloomSnapshotHost"), "{}", plain.activity);
    assert!(!plain.gradle.contains("media3-transformer"), "{}", plain.gradle);
    assert!(!plain.files.iter().any(|f| f.ends_with("std/MediaRenderExterns.kt")), "{:?}", plain.files);
}

const VAULT: &str = "public struct App: View {\n  @State private var shown = \"\"\n  public var body: some View {\n    Text(shown).task {\n      let vault = SecretVault(name: \"allo.account\")\n      do {\n        try await vault.put(SecureRandom.bytes(32), for: \"instance-signing\", policy: .thisDeviceOnly)\n        let key = try await vault.get(\"instance-signing\") ?? []\n        let names = try await vault.keys()\n        try await vault.delete(\"instance-signing\")\n        try await vault.wipe()\n        shown = \"\\(key.count) \\(names.count)\"\n      } catch let failure as SecretVaultError {\n        shown = failure == SecretVaultError.unreadable ? \"unreadable\" : \"failed\"\n      } catch {\n        shown = \"failed\"\n      }\n    }\n  }\n}\n";

#[test]
fn an_app_that_keeps_secrets_links_the_keystore_vault_only_then() {
    let p = project("secret-vault", VAULT, &["SecretVault", "SecureRandom"]);
    assert!(p.files.iter().any(|f| f.ends_with("std/SecretVaultExterns.kt")), "{:?}", p.files);
    for call in
        ["secretVaultPut(", "secretVaultGet(", "secretVaultDelete(", "secretVaultWipe(", "secretVaultKeys("]
    {
        assert!(p.std.contains(call), "{call}\n{}", p.std);
    }
    // Nothing of the vault reaches the manifest or the build: the Keystore and `noBackupFilesDir` need no permission or library.
    let plain = project("secret-vault-none", PLAIN, &[]);
    assert_eq!(p.manifest, plain.manifest);
    assert_eq!(p.gradle, plain.gradle);
    assert!(!plain.files.iter().any(|f| f.ends_with("std/SecretVaultExterns.kt")), "{:?}", plain.files);
}

const ISOLATED: &str = "public struct App: View {\n  @State private var shown = \"\"\n  public var body: some View {\n    Text(shown).task {\n      let key = IsolatedKey(name: \"allo.state\")\n      do {\n        try await key.create()\n        let sealed = try await key.seal([1, 2, 3], context: \"state\")\n        let opened = try await key.open(sealed, context: \"state\")\n        let kept = try await key.exists()\n        try await IsolatedKey(name: \"allo.moved\").importKey(SecureRandom.bytes(32))\n        try await key.delete()\n        shown = \"\\(opened.count) \\(kept)\"\n      } catch IsolatedKeyError.wrongKey {\n        shown = \"wrong key\"\n      } catch {\n        shown = \"failed\"\n      }\n    }\n  }\n}\n";

#[test]
fn an_app_that_seals_with_an_isolated_key_links_the_keystore_keys_only_then() {
    let p = project("isolated-key", ISOLATED, &["IsolatedKey", "SecureRandom"]);
    assert!(p.files.iter().any(|f| f.ends_with("std/IsolatedKeyExterns.kt")), "{:?}", p.files);
    for call in [
        "isolatedKeyState(",
        "isolatedKeyCreate(",
        "isolatedKeyImport(",
        "isolatedKeySeal(",
        "isolatedKeyOpen(",
        "isolatedKeyDelete(",
    ] {
        assert!(p.std.contains(call), "{call}\n{}", p.std);
    }
    // The Keystore needs no permission or library.
    let plain = project("isolated-key-none", PLAIN, &[]);
    assert_eq!(p.manifest, plain.manifest);
    assert_eq!(p.gradle, plain.gradle);
    assert!(!plain.files.iter().any(|f| f.ends_with("std/IsolatedKeyExterns.kt")), "{:?}", plain.files);
}

const INSTALLED: &str = "public struct App: View {\n  @State private var shown = \"\"\n  public var body: some View {\n    Text(shown).task {\n      shown = InstalledApps.isInstalled(android: \"so.oxy.allo\", ios: \"allo\") ? \"Allo\" : \"here\"\n    }\n  }\n}\n";

#[test]
fn an_app_that_asks_for_another_app_links_the_package_manager_only_then() {
    let p = project("installed-apps", INSTALLED, &["InstalledApps"]);
    assert!(p.files.iter().any(|f| f.ends_with("std/InstalledAppsExterns.kt")), "{:?}", p.files);
    assert!(p.std.contains("installedAppsHas("), "{}", p.std);
    // It asks for no permission and no library (the app names the package in `queries:`), and an app that never names it
    // links no Kotlin for it.
    let plain = project("installed-apps-none", PLAIN, &[]);
    assert_eq!(p.manifest, plain.manifest);
    assert_eq!(p.gradle, plain.gradle);
    assert!(!plain.files.iter().any(|f| f.ends_with("std/InstalledAppsExterns.kt")), "{:?}", plain.files);
}

const DEVICE: &str = "public struct App: View {\n  @State private var shown = \"\"\n  public var body: some View {\n    Text(shown).task {\n      let device = Device.current\n      if let browser = device.browser {\n        shown = \"\\(browser.family.displayName) on \\(device.os.displayName)\"\n      } else {\n        shown = device.name ?? device.model ?? \"\\(device.os.displayName) \\(device.osVersion ?? \"\")\"\n      }\n    }\n  }\n}\n";

#[test]
fn an_app_that_reads_its_device_links_the_build_reading_only_then() {
    let p = project("device", DEVICE, &["Device"]);
    assert!(p.files.iter().any(|f| f.ends_with("std/DeviceExterns.kt")), "{:?}", p.files);
    for read in ["deviceOS(", "deviceOSVersion(", "deviceModel(", "deviceName(", "deviceBrowser("] {
        assert!(p.std.contains(read), "{read}\n{}", p.std);
    }
    // No permission and no library: `Build` is the platform's. An app that never names it links no Kotlin for it.
    let plain = project("device-none", PLAIN, &[]);
    assert_eq!(p.manifest, plain.manifest);
    assert_eq!(p.gradle, plain.gradle);
    assert!(!plain.files.iter().any(|f| f.ends_with("std/DeviceExterns.kt")), "{:?}", plain.files);
}

const PUSH: &str = "public struct App: View {\n  @State private var shown = \"\"\n  public var body: some View {\n    Text(shown).task {\n      let stop = Notifications.onOpen { data in shown = data[\"url\"] ?? \"\" }\n      defer { stop() }\n      let quiet = Notifications.onForeground { data in data[\"url\"] != shown }\n      defer { quiet() }\n      if let token = await Notifications.pushToken() {\n        shown = token.value\n      }\n      await Notifications.setBadge(2)\n    }\n  }\n}\n";

#[test]
fn an_app_that_takes_push_links_firebase_messaging_only_then() {
    let p = project("notifications", PUSH, &["Notifications"]);
    assert!(p.files.iter().any(|f| f.ends_with("std/NotificationsExterns.kt")), "{:?}", p.files);
    for call in ["pushTokenNow(", "observePushOpens(", "observePushArrivals(", "setAppBadge("] {
        assert!(p.std.contains(call), "{call}\n{}", p.std);
    }
    // The badge is the count on the app's notifications in the shade, posted again silently: no launcher's private broadcast.
    let externs = std::fs::read_to_string(
        std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../../runtime/android/so/oxy/bloom/std/NotificationsExterns.kt"),
    )
    .expect("NotificationsExterns.kt");
    assert!(externs.contains("BloomNotifications.badge(") && externs.contains("FLAG_ONLY_ALERT_ONCE"));
    // A push in front asks the app's `onForeground` deciders first, all of them, on the main thread; with none it is shown at once.
    assert!(
        externs.contains("arrivalDeciders.map { decide -> decide(data) }")
            && externs.contains("if (arrivalDeciders.isEmpty())")
    );
    assert!(!externs.contains("BADGE_COUNT_UPDATE") && !p.gradle.contains("shortcutbadger"), "{}", p.gradle);
    assert!(p.gradle.contains("com.google.firebase:firebase-messaging:"), "{}", p.gradle);
    assert!(p.manifest.contains("android.permission.POST_NOTIFICATIONS"), "{}", p.manifest);
    assert!(p.manifest.contains("so.oxy.bloom.std.BloomMessagingService"), "{}", p.manifest);
    assert!(p.manifest.contains("com.google.firebase.MESSAGING_EVENT"), "{}", p.manifest);
    // The activity hands the intent it starts with and each new one to the module: a tapped notification's data.
    assert_eq!(p.activity.matches("BloomNotifications.opened(intent)").count(), 2, "{}", p.activity);
    // An app that never names it links neither the library nor its Kotlin, and asks for nothing.
    let plain = project("notifications-none", PLAIN, &[]);
    assert!(!plain.gradle.contains("firebase"), "{}", plain.gradle);
    assert!(!plain.manifest.contains("POST_NOTIFICATIONS"), "{}", plain.manifest);
    assert!(!plain.activity.contains("BloomNotifications"), "{}", plain.activity);
    assert!(!plain.files.iter().any(|f| f.ends_with("std/NotificationsExterns.kt")), "{:?}", plain.files);
}

const LOCAL: &str = "public struct App: View {\n  @State private var shown = \"\"\n  public var body: some View {\n    Text(shown).task {\n      let later = await Notifications.schedule(title: \"Viewing\", body: \"At 10:00\", data: [\"path\": \"/v/1\"], trigger: .after(.hours(1)))\n      let daily = await Notifications.schedule(title: \"Daily\", body: \"New homes\", trigger: .every(.days(1)))\n      for upcoming in await Notifications.scheduled() {\n        shown = upcoming.title\n      }\n      if let later { await Notifications.cancel(later) }\n      if daily != none { await Notifications.cancelAll() }\n    }\n  }\n}\n";

#[test]
fn an_app_that_schedules_local_notifications_sets_alarms_without_asking_for_exact_ones() {
    let p = project("local-notifications", LOCAL, &["Notifications"]);
    for call in [
        "localNotificationSchedule(",
        "localNotificationsPending(",
        "localNotificationCancel(",
        "localNotificationsCancelAll(",
    ] {
        assert!(p.std.contains(call), "{call}\n{}", p.std);
    }
    // The alarm's receiver, and the boot one declared disabled: the runtime enables it only while a notification is scheduled.
    assert!(
        p.manifest.contains(
            "<receiver android:name=\"so.oxy.bloom.std.BloomNotificationAlarm\" android:exported=\"false\" />"
        ),
        "{}",
        p.manifest
    );
    assert!(
        p.manifest.contains("<receiver android:name=\"so.oxy.bloom.std.BloomNotificationReschedule\" android:enabled=\"false\" android:exported=\"false\">"),
        "{}",
        p.manifest
    );
    assert!(p.manifest.contains("android.intent.action.BOOT_COMPLETED"), "{}", p.manifest);
    assert!(p.manifest.contains("android.permission.RECEIVE_BOOT_COMPLETED"), "{}", p.manifest);
    // No exact alarms asked for: the person would grant them in the system's settings, and the store restricts USE_EXACT_ALARM.
    assert!(
        !p.manifest.contains("SCHEDULE_EXACT_ALARM") && !p.manifest.contains("USE_EXACT_ALARM"),
        "{}",
        p.manifest
    );
    let externs = std::fs::read_to_string(
        std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../../runtime/android/so/oxy/bloom/std/NotificationsExterns.kt"),
    )
    .expect("NotificationsExterns.kt");
    for needed in [
        "canScheduleExactAlarms()",
        "setAndAllowWhileIdle(",
        "COMPONENT_ENABLED_STATE_DISABLED",
        "BloomLocalNotifications.restore(",
    ] {
        assert!(externs.contains(needed), "{needed}");
    }
    // An app that never names Notifications declares neither receiver nor the boot permission.
    let plain = project("local-notifications-none", PLAIN, &[]);
    assert!(
        !plain.manifest.contains("BloomNotificationAlarm")
            && !plain.manifest.contains("RECEIVE_BOOT_COMPLETED"),
        "{}",
        plain.manifest
    );
}

/// `app.googleServices`: the client of the app's id is the release build's Firebase resources, `<id>.dev`'s the development
/// build's; a file without the id's client, or no file, builds without them.
#[test]
fn the_firebase_config_of_the_apps_id_is_its_resources() {
    let root: PathBuf = std::env::temp_dir().join(format!("bloom-native-firebase-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/Gemies");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Gemies\",\n  platforms: [.android(26)],\n  app: App(id: \"ai.gemies.app\", googleServices: \"google-services.json\"),\n  targets: [.app(\"Gemies\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("App.bloom"), PUSH).expect("source");
    let client = |package: &str, app: &str| {
        format!(
            "{{ \"client_info\": {{ \"mobilesdk_app_id\": \"{app}\", \"android_client_info\": {{ \"package_name\": \"{package}\" }} }}, \"api_key\": [{{ \"current_key\": \"key-{app}\" }}] }}"
        )
    };
    let config = |clients: &[String]| {
        format!(
            "{{ \"project_info\": {{ \"project_number\": \"42\", \"project_id\": \"gemies\", \"storage_bucket\": \"gemies.appspot.com\" }}, \"client\": [{}] }}",
            clients.join(", ")
        )
    };
    let release = "app/src/release/res/values/bloom_firebase.xml";
    let debug = "app/src/debug/res/values/bloom_firebase.xml";
    let build = || {
        let program = bloom_native::load_with_std(&root, &["Notifications"])
            .unwrap_or_else(|p| panic!("{}", p[0].message));
        let out = root.join("out");
        bloom_native::android::write_app_project(&out, &program, "ai.gemies.app", 26).expect("project");
        let read = |path: &str| std::fs::read_to_string(out.join(path)).ok();
        (read(release), read(debug))
    };
    // What a release or store build says (`bloom build android --store`): the project just written, read back.
    let without_firebase =
        || bloom_native::android::release_push_without_firebase(&root.join("out"), "ai.gemies.app");

    std::fs::write(
        root.join("google-services.json"),
        config(&[client("ai.gemies.app", "1:42:android:aa"), client("ai.gemies.app.dev", "1:42:android:dd")]),
    )
    .expect("config");
    let (Some(store), Some(dev)) = build() else { panic!("no Firebase resources") };
    assert!(
        store.contains("<string name=\"google_app_id\" translatable=\"false\">1:42:android:aa</string>"),
        "{store}"
    );
    assert!(
        store.contains("<string name=\"google_api_key\" translatable=\"false\">key-1:42:android:aa</string>"),
        "{store}"
    );
    assert!(
        store.contains("<string name=\"gcm_defaultSenderId\" translatable=\"false\">42</string>"),
        "{store}"
    );
    assert!(store.contains("<string name=\"project_id\" translatable=\"false\">gemies</string>"), "{store}");
    assert!(dev.contains("1:42:android:dd"), "{dev}");
    assert_eq!(without_firebase(), None);

    // Another app's config (the id has no client): no Firebase, and the earlier build's resources are gone.
    std::fs::write(
        root.join("google-services.json"),
        config(&[client("earth.gemies.app", "1:42:android:ee")]),
    )
    .expect("config");
    assert_eq!(build(), (None, None));
    // Its release takes no push (Mention#2930: Play's `org.mention.app` built from `earth.mention.app`'s config), and says why.
    let why = without_firebase().expect("a release without Firebase is named");
    assert!(why.contains("`ai.gemies.app`") && why.contains("app.googleServices"), "{why}");

    // No file at all builds the same way.
    std::fs::remove_file(root.join("google-services.json")).expect("removed");
    assert_eq!(build(), (None, None));
    assert!(without_firebase().is_some());
    let _ = std::fs::remove_dir_all(&root);
}

/// An app that never names `Notifications` takes no push, so its release is not short of Firebase.
#[test]
fn an_app_without_push_needs_no_firebase() {
    let root: PathBuf = std::env::temp_dir().join(format!("bloom-native-no-push-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/Gemies");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Gemies\",\n  platforms: [.android(26)],\n  app: App(id: \"ai.gemies.app\"),\n  targets: [.app(\"Gemies\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("App.bloom"), PLAIN).expect("source");
    let program = bloom_native::load_with_std(&root, &[]).unwrap_or_else(|p| panic!("{}", p[0].message));
    let out = root.join("out");
    bloom_native::android::write_app_project(&out, &program, "ai.gemies.app", 26).expect("project");
    assert_eq!(bloom_native::android::release_push_without_firebase(&out, "ai.gemies.app"), None);
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn a_store_release_carries_its_native_symbols_in_the_bundle() {
    let p = project("native-symbols", PLAIN, &[]);
    // The release bundle carries the native libraries' symbol tables (Play symbolicates native crashes from them), with the
    // newest NDK the SDK holds stripping the libraries the APKs carry.
    let release = &p.gradle[p.gradle.find("    release {").expect("release")..];
    assert!(release.contains("ndk { debugSymbolLevel = \"SYMBOL_TABLE\" }"), "{}", p.gradle);
    assert!(
        p.gradle.contains("File(it, \"ndk\").listFiles()") && p.gradle.contains("ndkVersion = it.name"),
        "{}",
        p.gradle
    );
}

#[test]
fn an_app_that_streams_audio_declares_the_microphone_and_its_routing_and_links_them_only_then() {
    let p = project("audio-stream", AUDIO_STREAM, &["AudioStream"]);
    for permission in ["android.permission.RECORD_AUDIO\"", "android.permission.MODIFY_AUDIO_SETTINGS\""] {
        assert_eq!(p.manifest.matches(permission).count(), 1, "{permission} in {}", p.manifest);
    }
    assert!(
        p.manifest.contains(
            "<uses-feature android:name=\"android.hardware.microphone\" android:required=\"false\" />"
        ),
        "{}",
        p.manifest
    );
    for file in ["std/AudioStreamExterns.kt", "std/PcmStream.kt", "std/PermissionsExterns.kt"] {
        assert!(p.files.iter().any(|f| f.ends_with(file)), "{file} in {:?}", p.files);
    }
    assert!(p.std.contains("audioStreamOpen("), "{}", p.std);
    // The stream says why it ended, and mutes the call's sound, through the runtime's own externs.
    assert!(p.std.contains("audioStreamMuteOutput("), "{}", p.std);
    assert!(p.std.contains("AudioStreamStopReason"), "{}", p.std);
    // Nothing of LiveKit: the stream is the platform's own audio.
    assert!(!p.gradle.contains("livekit"), "{}", p.gradle);
    let plain = project("no-audio-stream", PERMISSIONS, &["Permissions"]);
    assert!(
        !plain.files.iter().any(|f| f.contains("AudioStream") || f.contains("PcmStream")),
        "{:?}",
        plain.files
    );
    assert!(
        !plain.manifest.contains("RECORD_AUDIO") && !plain.manifest.contains("MODIFY_AUDIO_SETTINGS"),
        "{}",
        plain.manifest
    );
}

const MAP: &str = "public struct App: View {\n  @State private var map = MapController()\n  @State private var picked: String? = none\n  public var body: some View {\n    MapView(\n      style: \"https://tiles.example/style.json\",\n      camera: .center(GeoCoordinate(latitude: 41.4, longitude: 2.17), zoom: 15),\n      controller: map,\n      markers: [MapMarker(id: \"a\", coordinate: GeoCoordinate(latitude: 41.4, longitude: 2.17), label: \"€950\")],\n      selectedId: picked,\n      clustering: MapClustering(),\n      overlay: Text(\"©\"),\n      leadingOverlay: Text(\"Mark\"),\n      onCameraChanged: { change in if change.isFinal && change.source == .user { picked = none } },\n      onPress: { at in picked = \"\\(at.latitude)\" },\n      onMarkerPress: { m in picked = m.id },\n    )\n    .task { map.zoom(by: 1) }\n  }\n}\n";

#[test]
fn an_app_that_draws_a_map_links_maplibre_and_its_externs_only_then() {
    let p = project("map", MAP, &["Map"]);
    assert!(p.gradle.contains("implementation(\"org.maplibre.gl:android-sdk:"), "{}", p.gradle);
    assert!(p.files.iter().any(|f| f.ends_with("std/MapExterns.kt")), "{:?}", p.files);
    // The markers are Bloom's own nodes, drawn by the runtime every app carries.
    assert!(p.files.iter().any(|f| f.ends_with("ui/MapMarkers.kt")), "{:?}", p.files);
    for call in
        ["mapSurface(", "mapAnchor(", "mapOpen(", "mapCamera(", "MapPriceMarker(", "MapClusterMarker("]
    {
        assert!(p.std.contains(call), "{call}\n{}", p.std);
    }
    // `leadingOverlay` is a layer of the map's stack at its bottom leading corner: a press outside its view reaches the map.
    assert!(p.std.contains("leadingOverlay"), "{}", p.std);
    assert!(
        p.std.contains("bloomLayerAlignment(0.0, 1.0)")
            || p.std.contains("bloomLayerAlignment(x = 0.0, y = 1.0)"),
        "{}",
        p.std
    );
    // A map asks for no permission: the device's location is the app's own `Geolocation`.
    assert!(!p.manifest.contains("LOCATION"), "{}", p.manifest);
    // An app that draws no map links none of it.
    let other = project("no-map", PLAIN, &[]);
    assert!(!other.gradle.contains("maplibre"), "{}", other.gradle);
    assert!(!other.files.iter().any(|f| f.ends_with("std/MapExterns.kt")), "{:?}", other.files);
}

#[test]
fn an_app_that_plays_sounds_links_the_media_player_only_then() {
    let p = project("sound", SOUND, &["Sound"]);
    assert!(p.files.iter().any(|f| f.ends_with("std/SoundPlayerExterns.kt")), "{:?}", p.files);
    assert!(p.std.contains("soundPlay("), "{}", p.std);
    assert!(p.std.contains("soundStop("), "{}", p.std);
    // Speech read aloud: held where it is and on from there, and whether its source would not play.
    for call in ["soundPause(", "soundResume(", "soundFailed("] {
        assert!(p.std.contains(call), "{call} in {}", p.std);
    }
    let plain = project("no-sound", PLAIN, &[]);
    assert!(!plain.files.iter().any(|f| f.contains("SoundPlayer")), "{:?}", plain.files);
}

#[test]
fn a_view_shown_above_the_bottom_toolbar_from_anywhere_reaches_the_toolbars_channel() {
    let p = project("bottom-accessory", BOTTOM_ACCESSORY, &["BottomAccessory"]);
    assert!(p.files.iter().any(|f| f.ends_with("std/BottomAccessoryExterns.kt")), "{:?}", p.files);
    // The view is handed over as a composable, drawn by the toolbar (`ShellAccessories`), not where it was written.
    assert!(p.std.contains("bottomAccessoryShow("), "{}", p.std);
    // The builder is a composable the toolbar draws, never a view built where `show` is called.
    assert!(
        p.std.contains("fun BottomAccessory__show(id: String, content: @Composable () -> Unit)"),
        "{}",
        p.std
    );
    assert!(p.std.contains("bottomAccessoryHide("), "{}", p.std);
    let plain = project("no-bottom-accessory", PLAIN, &[]);
    assert!(!plain.files.iter().any(|f| f.contains("BottomAccessory")), "{:?}", plain.files);
}

#[test]
fn an_app_that_draws_an_activity_heatmap_links_its_typed_day() {
    // The day `.onPressDay` gives is the standard library's `ActivityHeatmapDay`, linked with the node (an app's build always compiles
    // `JSON` of the standard library) into `so.oxy.bloom.std`, where
    // the Kotlin backend's wrapper of the press names it.
    let p = project("heatmap", HEATMAP, &["JSON"]);
    assert!(p.std.contains("package so.oxy.bloom.std"), "{}", p.std);
    assert!(p.std.contains("class ActivityHeatmapDay"), "{}", p.std);
    assert!(
        p.std.contains("so.oxy.bloom.std.ActivityHeatmapDay(date = d__.date, count = d__.count)"),
        "{}",
        p.std
    );
    // An app with no graph links none of it.
    let plain = project("no-heatmap", HEATMAP_UNNAMED, &["JSON"]);
    assert!(!plain.std.contains("class ActivityHeatmapDay"), "{}", plain.std);
}

#[test]
fn an_app_that_makes_an_image_source_from_bytes_links_it_and_its_encoder() {
    // `imageSource(bytes:mimeType:)` is Bloom of its own module (`ImageSource.bloom`), over `SecureRandom`'s `base64Encoded`: both are
    // compiled into the app that calls it, never `Image.bloom`'s native view, and an overloaded function's import (`imageSource$0$bytes…`)
    // links its module as any name the app wrote. Before, the call was an unresolved reference in kotlinc.
    let p = project("image-source", IMAGE_SOURCE, &["JSON"]);
    // Each overload by its labels, as the backend names them.
    assert!(p.std.contains("fun imageSource_0_bytes_mimeType("), "{}", p.std);
    assert!(p.std.contains("fun imageSource_0_base64_mimeType("), "{}", p.std);
    assert!(p.std.contains("fun base64Encoded("), "{}", p.std);
}

#[test]
fn an_app_that_draws_a_blur_hash_links_the_encoder_it_calls() {
    // BlurHash's BMP `data:` URL is `SecureRandom`'s `base64Encoded` (the library's one standard encoder).
    let p = project("blur-hash", BLUR_HASH, &["JSON"]);
    assert!(p.std.contains("fun base64Encoded("), "{}", p.std);
}

const CAN_OPEN: &str = "public struct App: View {\n  @State private var calls = false\n  public var body: some View {\n    Text(calls ? \"call\" : \"no phone\").task {\n      if let tel = URL.parse(\"tel:+34600000000\") { calls = Browser.canOpen(tel) }\n    }\n  }\n}\n";

/// `Browser.canOpen` (React Native's `Linking.canOpenURL`): the package manager's answer for the intents the manifest names, which
/// `queries: [.scheme("tel")]` writes (a view and the dialer's `DIAL`), so a tablet with no phone app is not offered calls.
#[test]
fn an_app_that_asks_whether_it_can_call_names_the_dialer_s_intents() {
    let p =
        project_asking("can-open", CAN_OPEN, &["Browser"], ", queries: [.scheme(\"tel\"), .scheme(\"sms\")]");
    assert!(p.std.contains("browserCanOpen("), "{}", p.std);
    for (action, scheme) in [("VIEW", "tel"), ("DIAL", "tel"), ("VIEW", "sms"), ("SENDTO", "sms")] {
        let intent = format!(
            "<action android:name=\"android.intent.action.{action}\" />\n      <data android:scheme=\"{scheme}\" />"
        );
        assert!(p.manifest.contains(&intent), "{intent}\n{}", p.manifest);
    }
    // The runtime asks for exactly those intents.
    let externs = std::fs::read_to_string(
        std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../../runtime/android/so/oxy/bloom/std/BrowserExterns.kt"),
    )
    .expect("BrowserExterns.kt");
    for ask in
        ["Intent(Intent.ACTION_DIAL, uri)", "Intent(Intent.ACTION_SENDTO, uri)", "manager.resolveActivity("]
    {
        assert!(externs.contains(ask), "{ask}");
    }
}

const AVATAR_FLIGHT: &str = "public struct App: View {\n  @State private var flights = AvatarFlights()\n  @State private var started = false\n  public var body: some View {\n    ZStack {\n      VStack {\n        AvatarAnchor(flights: flights, key: \"participants\") { Text(\"P\") }\n        if !started {\n          AvatarAnchor(flights: flights, key: \"lead:welcome\") { Text(\"L\") }\n        }\n        Button(\"Begin\") {\n          task {\n            _ = await flights.launch([AvatarFlightSpec(key: \"lead\", from: \"lead:welcome\", to: \"participants\")])\n            _ = await flights.launch(avatarJoinFlights([\"a\", \"b\"], from: { k in \"reply:\\(k)\" }, to: \"participants\"))\n            started = true\n          }\n        }\n      }\n      AvatarFlightLayer(flights: flights)\n    }\n  }\n}\n";

#[test]
fn gallery_shares_the_activity_surface_only_when_linked() {
    let app = r#"public struct App: View {
  @State private var open = false
  public var body: some View {
    Text("Photo").fullScreenCover($open, Gallery([GalleryMedia(uri: "photo")]))
  }
}
"#;
    let gallery = project("gallery-cover", app, &["Gallery"]);
    assert!(gallery.std.contains("GalleryCover("));
    assert!(gallery.files.iter().any(|f| f.ends_with("so/oxy/bloom/ui/CoverHost.kt")));
    assert_eq!(gallery.activity.matches("BloomCoverHost {").count(), 1);
    let plain = project("no-gallery-cover", PLAIN, &["JSON"]);
    assert!(!plain.files.iter().any(|f| f.ends_with("so/oxy/bloom/ui/CoverHost.kt")));
    assert!(!plain.activity.contains("BloomCoverHost"));
}

#[test]
fn an_app_that_flies_avatars_links_the_flight_runtime() {
    // `AvatarFlight.bloom`: the anchors, the layer and the launch are the runtime's (`AvatarFlightExterns.kt`), linked with the module.
    let p = project("avatar-flight", AVATAR_FLIGHT, &["AvatarFlight"]);
    assert!(p.files.iter().any(|f| f.ends_with("so/oxy/bloom/std/AvatarFlightExterns.kt")), "{:?}", p.files);
    assert!(p.std.contains("class AvatarFlights"), "{}", p.std);
    assert!(p.std.contains("avatarAnchorSurface("), "{}", p.std);
    assert!(p.std.contains("avatarFlightSurface("), "{}", p.std);
    assert!(p.std.contains("avatarFlightsLaunch("), "{}", p.std);
    // An app with no flights links none of it.
    let plain = project("no-avatar-flight", PLAIN, &["JSON"]);
    assert!(!plain.files.iter().any(|f| f.contains("AvatarFlightExterns")), "{:?}", plain.files);
}

#[test]
fn an_ongoing_call_links_only_local_notification_controls() {
    let source = r#"public struct App: View {
  public var body: some View {
    Text("Demo").onPress {
      if CallNotification.isSupported {
        let id = CallNotification.show(
          title: "Test", channel: "Demo", startedAt: Date.now,
          returnToCall: "Open", endCall: "Hang up",
          onReturn: {}, onEnd: {},
        )
        if let id { CallNotification.hide(id) }
      }
    }
  }
}
"#;
    let call = project("local-call", source, &["CallNotification"]);
    let plain = project("local-call-none", PLAIN, &[]);
    assert_eq!(call.gradle, plain.gradle, "a local call does not link messaging or Telecom");
    assert!(call.manifest.contains("android.permission.POST_NOTIFICATIONS"));
    assert!(
        call.manifest
            .contains(r#"<receiver android:name="so.oxy.bloom.std.BloomCallEnd" android:exported="false""#)
    );
    for name in [
        "MANAGE_OWN_CALLS",
        "CALL_PHONE",
        "READ_CONTACTS",
        "READ_CALL_LOG",
        "WRITE_CALL_LOG",
        "USE_FULL_SCREEN_INTENT",
        "RECEIVE_BOOT_COMPLETED",
        "FOREGROUND_SERVICE_SPECIAL_USE",
        "BloomMessagingService",
    ] {
        assert!(!call.manifest.contains(name), "{name}\n{}", call.manifest);
    }
    assert!(call.activity.contains("BloomCallNotifications.attach(this)"));
    assert!(call.files.iter().any(|f| f.ends_with("std/CallNotificationExterns.kt")));
    for function in ["callNotificationSupported(", "callNotificationShow(", "callNotificationHide("] {
        assert!(call.std.contains(function), "{function}\n{}", call.std);
    }
    assert!(!plain.activity.contains("BloomCallNotifications"));
    assert!(!plain.manifest.contains("BloomCallEnd"));
    assert!(!plain.manifest.contains("POST_NOTIFICATIONS"));
    assert!(!plain.files.iter().any(|f| f.ends_with("std/CallNotificationExterns.kt")));
}

#[test]
fn the_media_modules_only_link_capture_and_the_sdk_for_apps_that_call() {
    let source = r#"public struct App: View {
  public var body: some View {
    if PeerMedia.supported {
      PeerVideo("")
    }
  }
}
"#;
    let direct = project("peer-media", source, &["PeerMedia"]);
    let group =
        project("group-media", &source.replace("PeerMedia", "GroupMedia"), &["PeerMedia", "GroupMedia"]);
    let plain = project("no-media", PLAIN, &[]);
    for app in [&direct, &group] {
        assert!(app.gradle.contains("livekit-android"));
        for permission in ["RECORD_AUDIO", "CAMERA", "MODIFY_AUDIO_SETTINGS"] {
            assert_eq!(app.manifest.matches(&format!("android.permission.{permission}\"")).count(), 1);
            assert!(!plain.manifest.contains(permission));
        }
        for file in ["PeerMediaExterns.kt", "PeerVideo.kt", "PermissionsExterns.kt"] {
            assert!(app.files.iter().any(|name| name.ends_with(file)), "{file} in {:?}", app.files);
        }
        assert!(!app.manifest.contains("CALL_PHONE"));
        assert!(!app.files.iter().any(|file| file.ends_with("LiveAudioExterns.kt")));
    }
    assert!(group.gradle.contains("protobuf-javalite"));
    assert!(group.files.iter().any(|file| file.ends_with("GroupMediaExterns.kt")));
    assert!(!direct.files.iter().any(|file| file.ends_with("GroupMediaExterns.kt")));
    assert!(!plain.gradle.contains("livekit"));
    assert!(!plain.files.iter().any(|file| file.ends_with("MediaExterns.kt")));
}
