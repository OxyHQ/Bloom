//! Exercises hardware glass and window lifetime in a generated Compose application.
use std::{fs, path::Path, process::Command};

/// Set ANDROID_SERIAL to an Android 13+ emulator. Gradle 9.4.1 must be on PATH.
/// cargo test -p bloom_native --test native_detached_sheet -- --ignored
/// (BLOOM_ANDROID_TEST_CLASS=<a test class> runs only that class)
#[test]
#[ignore = "requires an Android device or emulator with hardware rendering"]
fn nested_sheets_keep_controls_and_glass_in_the_presenting_window() {
    let fixture = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../examples/NativeBench");
    let program = bloom_native::load(&fixture).expect("NativeBench");
    let project = std::env::temp_dir().join(format!("bloom-native-sheets-{}", std::process::id()));
    bloom_native::android::write_project(&project, &program, "so.oxy.test.standalonesheets")
        .expect("generate Android app");
    let app = project.join("app");
    let file = app.join("build.gradle.kts");
    let mut build = fs::read_to_string(&file).unwrap();
    build.push_str(
        r#"
android.defaultConfig.testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
dependencies {
  androidTestImplementation("androidx.test.ext:junit:1.2.1")
  androidTestImplementation("androidx.test:runner:1.7.0")
  androidTestImplementation("androidx.test.espresso:espresso-core:3.7.0")
  androidTestImplementation("androidx.compose.ui:ui-test-junit4:1.12.1")
}
"#,
    );
    fs::write(file, build).unwrap();
    let tests = app.join("src/androidTest/kotlin");
    fs::create_dir_all(&tests).unwrap();
    fs::write(tests.join("DetachedSheetTest.kt"), include_str!("android/DetachedSheetTest.kt")).unwrap();
    fs::write(tests.join("ButtonDecorationTest.kt"), include_str!("android/ButtonDecorationTest.kt"))
        .unwrap();
    fs::write(tests.join("PresentationWindowTest.kt"), include_str!("android/PresentationWindowTest.kt"))
        .unwrap();
    let mut gradle = Command::new("gradle");
    gradle.current_dir(&project).args(["--console=plain", ":app:connectedDebugAndroidTest"]);
    // BLOOM_ANDROID_TEST_CLASS=so.oxy.presentationtest.PresentationWindowTest runs one class.
    if let Ok(class) = std::env::var("BLOOM_ANDROID_TEST_CLASS") {
        gradle.arg(format!("-Pandroid.testInstrumentationRunnerArguments.class={class}"));
    }
    let result = gradle.status().expect("Gradle 9.4.1 on PATH");
    assert!(result.success(), "test project retained at {}", project.display());
    fs::remove_dir_all(project).unwrap();
}
