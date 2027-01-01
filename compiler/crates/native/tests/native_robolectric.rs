//! The Android runtime's Compose tests on Robolectric (no emulator): one generated app, every test class of `ROBOLECTRIC_TESTS` in
//! it, one Gradle run. CI's Android job runs them (`.github/actions/android-native-check`):
//! cargo test -p bloom_native --test native_robolectric -- --ignored
//! with Gradle 9.4.1 on PATH and the Android 37 SDK installed.

/// The test classes' resources (`src/test/resources/<path>`): the avatar catalogue and the DOM engine's frames `AvatarLiveTest`
/// compares Kotlin's with (`runtime/web/scripts/avatars/live-reference.ts`).
const ROBOLECTRIC_RESOURCES: &[(&str, &[u8])] = &[
    ("avatar-parts/catalog.bac", include_bytes!("../../../../runtime/assets/avatar-parts/catalog.bac")),
    ("avatar-live-reference.bin", include_bytes!("android/avatar-live-reference.bin")),
];

/// The test classes (`tests/android/<name>.kt`, package `org.oxy.robolectric`) the generated app runs.
const ROBOLECTRIC_TESTS: &[(&str, &str)] = &[
    ("AvatarLiveTest.kt", include_str!("android/AvatarLiveTest.kt")),
    ("BottomToolbarModesTest.kt", include_str!("android/BottomToolbarModesTest.kt")),
    ("CallNotificationTest.kt", include_str!("android/CallNotificationTest.kt")),
    ("ChromeGlassLayeringTest.kt", include_str!("android/ChromeGlassLayeringTest.kt")),
    ("ChromeStackTest.kt", include_str!("android/ChromeStackTest.kt")),
    ("ComposerGeometryTest.kt", include_str!("android/ComposerGeometryTest.kt")),
    ("FlexInHelperTest.kt", include_str!("android/FlexInHelperTest.kt")),
    ("FlexOutsideStackScopeTest.kt", include_str!("android/FlexOutsideStackScopeTest.kt")),
    ("GalleryCoverTest.kt", include_str!("android/GalleryCoverTest.kt")),
    ("HandlerTaskTest.kt", include_str!("android/HandlerTaskTest.kt")),
    ("HoldPickerTest.kt", include_str!("android/HoldPickerTest.kt")),
    ("PeerMediaTest.kt", include_str!("android/PeerMediaTest.kt")),
    ("LayoutBoundsTest.kt", include_str!("android/LayoutBoundsTest.kt")),
    ("NestedPressTest.kt", include_str!("android/NestedPressTest.kt")),
    ("PinchGestureTest.kt", include_str!("android/PinchGestureTest.kt")),
    ("RelatedPanelTest.kt", include_str!("android/RelatedPanelTest.kt")),
    ("ScrollToRowTest.kt", include_str!("android/ScrollToRowTest.kt")),
    ("SheetGesturesTest.kt", include_str!("android/SheetGesturesTest.kt")),
];

fn runtime(file: &str) -> String {
    let path = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../../../runtime/android/so/oxy/bloom")
        .join(file);
    std::fs::read_to_string(&path).unwrap_or_else(|e| panic!("{}: {e}", path.display()))
}

/// A view's handler scope (`Task { }` in a view, a press that waits) is never parented by the view's job: the language says a handler's
/// async work completes after its view leaves. Parented, Oxy's "Sign out" and sign-in stopped half way once their sheet closed.
#[test]
fn a_handlers_scope_outlives_its_view() {
    let source = runtime("ui/Async.kt");
    let body = source.split("private class BloomScope(").nth(1).expect("BloomScope");
    let body = body.split("\n}\n").next().unwrap();
    assert!(body.contains("minusKey(Job)"), "the handler scope keeps the view's job again");
    assert!(
        !body.contains("SupervisorJob(parent[Job])"),
        "the handler scope's supervisor is the view's child again"
    );
}

#[test]
#[ignore = "builds a generated Android app and runs Compose on Robolectric (no emulator required)"]
fn the_runtime_compose_tests_pass_on_robolectric() {
    use std::{fs, process::Command};
    let root = std::env::temp_dir().join(format!("bloom-robolectric-{}", std::process::id()));
    let source = root.join("robolectric");
    fs::create_dir_all(source.join("Sources/Robolectric")).unwrap();
    fs::write(
        source.join("Package.bloom"),
        "let package = Package(name: \"Robolectric\", platforms: [.android(26)], targets: [.app(\"Robolectric\")])\n",
    )
    .unwrap();
    fs::write(
        source.join("Sources/Robolectric/App.bloom"),
        // A character built from parts: the app packs the avatar catalogue `AvatarLiveTest` draws from.
        "public struct App: View {\n  var body: some View {\n    VStack {\n      Text(\"Robolectric\")\n      AgentAvatar({ shape: \"circle\", eyes: \"oval\", eyewear: \"none\", accessory: \"none\" }).portrait()\n    }\n    .screenScroll(mode)\n  }\n  let mode: ScreenScroll = .auto\n}\n",
    )
    .unwrap();
    let project = root.join("generated");
    let generate = Command::new(env!("CARGO_BIN_EXE_bloom-native"))
        .args(["emit", "--target", "kotlin-compose"])
        .arg(&source)
        .args(["--std", "JSON,Core,CallNotification,Gallery,PeerMedia,GroupMedia", "--android-project"])
        .arg(&project)
        .args(["--app-id", "org.oxy.robolectric"])
        .status()
        .expect("generate the app");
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
    for (name, text) in ROBOLECTRIC_TESTS {
        fs::write(tests.join(name), text).unwrap();
    }
    let resources = app.join("src/test/resources");
    for (path, bytes) in ROBOLECTRIC_RESOURCES {
        let file = resources.join(path);
        fs::create_dir_all(file.parent().unwrap()).unwrap();
        fs::write(file, bytes).unwrap();
    }
    // `$GRADLE` when set (CI's `gradle-retrying-downloads.sh`, which runs again after a refused download), else `gradle`.
    let launcher = std::env::var("GRADLE").unwrap_or_else(|_| "gradle".to_string());
    let mut words = launcher.split_whitespace();
    let mut gradle = Command::new(words.next().expect("GRADLE names a command"));
    gradle.args(words);
    let result = gradle
        .current_dir(&project)
        .args(["--console=plain", ":app:testDebugUnitTest"])
        .status()
        .expect("Gradle 9.4.1 on PATH");
    assert!(result.success(), "generated project retained at {}", project.display());
    fs::remove_dir_all(root).unwrap();
}
