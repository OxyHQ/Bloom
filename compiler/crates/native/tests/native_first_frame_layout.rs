//! The first frame on Android is laid out as the last: nothing the runtime measures after a layout reaches the layout a frame later
//! (a bottom toolbar's room, a scroll's pinned view), a list and its skeleton are their column's width in the first pass that measures
//! them, and `Viewport` answers for the window the app is in from the first composition and again when the window is resized.

fn runtime(file: &str) -> String {
    let path = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../../../runtime/android/so/oxy/bloom")
        .join(file);
    std::fs::read_to_string(&path).unwrap_or_else(|e| panic!("{}: {e}", path.display()))
}

/// A room the layout needs is read in the pass that needs it: the pinned views are measured first, never told by `onSizeChanged`.
#[test]
fn a_pinned_views_room_is_never_told_after_layout() {
    let chrome = runtime("ui/Chrome.kt");
    let body = chrome.split("private fun ScreenChromeLayers(").nth(1).expect("ScreenChromeLayers");
    let body = body.split("\n}\n").next().unwrap();
    assert!(
        !body.contains("onSizeChanged { bottomToolbarRoom"),
        "the bottom toolbar's room is told after layout again"
    );
    assert!(
        body.contains("layoutId == BottomToolbarSlot"),
        "the bottom toolbar is not measured before the content"
    );
    let views = runtime("ui/Views.kt");
    let scroll = views.split("fun ScrollView(").nth(1).expect("ScrollView");
    let scroll = scroll.split("\n}\n").next().unwrap();
    assert!(!scroll.contains("onSizeChanged"), "a scroll's pinned view tells its height after layout again");
    assert!(
        scroll.contains("layoutId == ScrollInsetSlot"),
        "a scroll's pinned view is not measured before its content"
    );
}

/// What a top toolbar measures below its band (a stacked title, a page's tabs in its accessory) is the content's room in the pass that
/// measures it: the screen measures its toolbar before its content, the toolbar writes the room as it is measured, and the content reads
/// it as it is laid out ([ChromeInsets.topReserve]), never told by `onSizeChanged` for the next frame.
#[test]
fn a_top_toolbars_title_and_tabs_are_the_contents_room_in_the_first_pass() {
    let chrome = runtime("ui/Chrome.kt");
    let body = chrome.split("private fun ScreenChromeLayers(").nth(1).expect("ScreenChromeLayers");
    let body = body.split("\n}\n").next().unwrap();
    assert!(
        body.contains("layoutId == TopToolbarSlot"),
        "the top toolbar is not measured before the content"
    );
    assert!(
        body.contains("topReserve = if (separateHeader) outerReserve else topReserve,")
            && body.contains("val origin = if (separateHeader) head?.height ?: 0 else 0"),
        "an inset header must consume its measured height exactly once, with other toolbars reserving it at layout"
    );
    let toolbar = chrome.split("\nfun TopToolbar(").nth(1).expect("TopToolbar");
    let toolbar = toolbar.split("\n}\n").next().unwrap();
    assert!(
        !toolbar.contains("onSizeChanged { size -> titleRoom"),
        "a stacked title tells its height after layout again"
    );
    assert!(
        !toolbar.contains("onSizeChanged { size -> accessoryRoom"),
        "an accessory tells its room after layout again"
    );
    let views = runtime("ui/Views.kt");
    assert!(
        views.contains(
            "override fun calculateTopPadding() = top + with(units) { chrome.topReservePx().toDp() }"
        ),
        "a list does not read the toolbar's room as it measures"
    );
}

/// The toast stack's rows behind are the front one's height in the pass that measures them, on Android and on SwiftUI: the front row
/// is measured first by the stack's layout, never told by `onSizeChanged` or `onGeometryChange` for the next frame.
#[test]
fn the_toast_stack_hands_the_front_rows_height_over_in_one_pass() {
    let toast = runtime("ui/Toast.kt");
    assert!(!toast.contains("onSizeChanged"), "a toast row tells its height after layout again");
    assert!(!toast.contains("BoxWithConstraints"), "the toast stack subcomposes for its width again");
    assert!(
        toast.contains("measurables.lastOrNull()?.measure(loose)"),
        "the front toast is not measured first"
    );
    let path = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../../../runtime/ios/Sources/BloomUI/Nodes/Toast.swift");
    let swift = std::fs::read_to_string(&path).unwrap_or_else(|e| panic!("{}: {e}", path.display()));
    assert!(!swift.contains("front = size"), "a SwiftUI toast row tells its height after layout again");
    assert!(
        swift.contains("struct BloomToastStackLayout: Layout"),
        "the SwiftUI toast stack is not its own layout"
    );
}

/// `Viewport` reads the window's width, and a `.window(_)` length its height (the activity's configuration the root composes with), and
/// both follow it.
#[test]
fn the_viewport_follows_the_window() {
    let externs = runtime("std/ViewportExterns.kt");
    assert!(
        !externs.contains("resources.configuration"),
        "Viewport reads the application's configuration again"
    );
    assert!(externs.contains("BloomWindow.observe(onChange)"), "Viewport no longer follows the window");
    let tokens = runtime("ui/Tokens.kt");
    assert!(tokens.contains("val window = androidx.compose.ui.platform.LocalConfiguration.current"));
    assert!(tokens.contains("BloomWindow.follow(window.screenWidthDp, window.screenHeightDp)"));
    // The height a `.window(_)` length reads is Compose state: a composition that read it is drawn again when it changes.
    let platform = runtime("std/Platform.kt");
    assert!(
        platform.contains("private val givenHeight = androidx.compose.runtime.mutableIntStateOf(-1)"),
        "{platform}"
    );
}

/// Run with Gradle 9.4.1 on PATH and the Android 37 SDK installed:
/// cargo test -p bloom_native --test native_first_frame_layout -- --ignored
#[test]
#[ignore = "builds a generated Android app and runs Compose on Robolectric (no emulator required)"]
fn the_first_frame_is_laid_out_as_the_last() {
    use std::{fs, process::Command};
    let root = std::env::temp_dir().join(format!("bloom-first-frame-{}", std::process::id()));
    let source = root.join("frame");
    fs::create_dir_all(source.join("Sources/Frame")).unwrap();
    fs::write(
        source.join("Package.bloom"),
        "let package = Package(name: \"Frame\", platforms: [.android(26)], targets: [.app(\"Frame\")])\n",
    )
    .unwrap();
    fs::write(
        source.join("Sources/Frame/App.bloom"),
        "public struct App: View {\n  private let viewport = Viewport.shared\n\n  var body: some View {\n    VStack {\n      Text(viewport.wide ? \"wide\" : \"narrow\")\n      Text(viewport.regular ? \"regular\" : \"compact\")\n    }\n  }\n}\n",
    )
    .unwrap();
    let project = root.join("generated");
    let generate = Command::new(env!("CARGO_BIN_EXE_bloom-native"))
        .args(["emit", "--target", "kotlin-compose"])
        .arg(&source)
        .args(["--std", "JSON,Core,Viewport,Animation", "--android-project"])
        .arg(&project)
        .args(["--app-id", "org.oxy.firstframe"])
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
    fs::write(tests.join("FirstFrameLayoutTest.kt"), include_str!("android/FirstFrameLayoutTest.kt"))
        .unwrap();
    let result = Command::new("gradle")
        .current_dir(&project)
        .args(["--console=plain", ":app:testDebugUnitTest"])
        .status()
        .expect("Gradle 9.4.1 on PATH");
    assert!(result.success(), "generated project retained at {}", project.display());
    fs::remove_dir_all(root).unwrap();
}
