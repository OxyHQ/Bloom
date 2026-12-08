//! A standalone Activity owns the system reading and the notice above its navigation.
//! Embedded modules (--runtime) inherit the host and do not acquire the network permission.
use std::path::Path;

#[test]
fn only_full_android_applications_own_the_connection_monitor() {
    let fixture = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../examples/NativeBench");
    let program = bloom_native::load(&fixture).expect("NativeBench");
    let project = std::env::temp_dir().join(format!("bloom-native-connection-frame-{}", std::process::id()));
    bloom_native::android::write_project(&project, &program, "org.oxy.example").expect("project");
    let main = project.join("app/src/main");
    let activity = std::fs::read_to_string(main.join("kotlin/org/oxy/example/MainActivity.kt")).unwrap();
    let manifest = std::fs::read_to_string(main.join("AndroidManifest.xml")).unwrap();
    assert_eq!(activity.matches("ConnectionFrame(R.raw.bloom_connection_messages)").count(), 1);
    assert_eq!(manifest.matches("android.permission.ACCESS_NETWORK_STATE").count(), 1);
    assert!(main.join("kotlin/so/oxy/bloom/ui/ConnectionFrame.kt").is_file());
    assert_eq!(
        std::fs::read_to_string(main.join("res/raw/bloom_connection_messages.json")).unwrap(),
        include_str!("../../../../runtime/assets/connection-messages.json"),
    );
    assert!(
        bloom_native::android::runtime_sources(&program)
            .iter()
            .all(|file| !file.path.ends_with("ConnectionFrame.kt")
                && !file.text.contains("registerDefaultNetworkCallback"))
    );
    std::fs::remove_dir_all(project).unwrap();
}

/// Run with Gradle 9.4.1 on PATH and the Android 37 SDK installed:
/// cargo test -p bloom_native --test native_connection_frame -- --ignored
#[test]
#[ignore = "builds a generated Android app and runs Compose on Robolectric (no emulator required)"]
fn the_activity_preserves_the_draft_across_system_network_transitions() {
    use std::{fs, process::Command};
    let root = std::env::temp_dir().join(format!("bloom-compose-connection-{}", std::process::id()));
    let source = root.join("field");
    fs::create_dir_all(source.join("Sources/Field")).unwrap();
    fs::write(
        source.join("Package.bloom"),
        "let package = Package(name: \"Field\", platforms: [.android(26)], targets: [.app(\"Field\")])\n",
    )
    .unwrap();
    fs::write(
        source.join("Sources/Field/App.bloom"),
        "public struct App: View {\n  @State private var draft = \"\"\n\n  var body: some View {\n    VStack {\n      TextField($draft, \"Draft\")\n    }\n  }\n}\n",
    )
    .unwrap();
    let project = root.join("generated");
    let generate = Command::new(env!("CARGO_BIN_EXE_bloom-native"))
        .args(["emit", "--target", "kotlin-compose"])
        .arg(&source)
        .args(["--std", "JSON,Core", "--android-project"])
        .arg(&project)
        .args(["--app-id", "org.oxy.connectioncheck"])
        .status()
        .expect("generate the real field app");
    assert!(generate.success());
    let app = project.join("app");
    let gradle_file = app.join("build.gradle.kts");
    let mut gradle = fs::read_to_string(&gradle_file).unwrap();
    gradle.push_str(
        r#"
android { testOptions.unitTests.isIncludeAndroidResources = true }
dependencies {
  testImplementation("junit:junit:4.13.2")
  testImplementation("org.robolectric:robolectric:4.15.1")
  testImplementation("androidx.compose.ui:ui-test-junit4:1.12.1")
}
"#,
    );
    fs::write(gradle_file, gradle).unwrap();
    let tests = app.join("src/test/kotlin");
    fs::create_dir_all(&tests).unwrap();
    fs::write(tests.join("ConnectionFrameTest.kt"), include_str!("android/ConnectionFrameTest.kt")).unwrap();
    let result = Command::new("gradle")
        .current_dir(&project)
        .args(["--console=plain", ":app:assembleDebug", ":app:testDebugUnitTest"])
        .status()
        .expect("Gradle 9.4.1 on PATH");
    assert!(result.success(), "generated project retained at {}", project.display());
    fs::remove_dir_all(root).unwrap();
}
