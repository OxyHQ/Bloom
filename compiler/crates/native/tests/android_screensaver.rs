//! The app's screensaver on Android (`app.screensaver` in bloom.json, docs/screensaver.mdx): the generated `MainActivity` draws the in-app
//! host around the app's root with the app's `Screensaver` and its idle, and hands every key, touch and pointer to Bloom's input first;
//! with `system: true` the same view is an Android dream, declared for the system alone to bind. Its file is part of the program on every
//! build, the TV bundle's too, and what is wrong with it is said before anything is built (B0870).

use std::path::{Path, PathBuf};

struct Built {
    manifest: String,
    /// `res/values/bloom_screensaver.xml` and `res/values-sw600dp/…`: whether the dream runs on a phone and on a tablet.
    dream_enabled: (Option<String>, Option<String>),
    activity: String,
    dream: Option<String>,
    kotlin: String,
    std_externs: bool,
}

fn png(width: u32, height: u32) -> Vec<u8> {
    let mut bytes = Vec::new();
    {
        let mut encoder = png::Encoder::new(&mut bytes, width, height);
        encoder.set_color(png::ColorType::Rgba);
        encoder.set_depth(png::BitDepth::Eight);
        let mut writer = encoder.write_header().expect("header");
        writer.write_image_data(&vec![200u8; (width * height * 4) as usize]).expect("pixels");
    }
    bytes
}

/// A bloom.json app whose screensaver is `screen` with `extra` beside it in its object, and the screensaver's file `source`.
fn package(tag: &str, extra: &str, source: Option<&str>) -> PathBuf {
    let root = std::env::temp_dir().join(format!("bloom-native-screensaver-{tag}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    std::fs::create_dir_all(root.join("app")).expect("app");
    std::fs::create_dir_all(root.join("screensaver")).expect("screensaver");
    std::fs::create_dir_all(root.join("assets")).expect("assets");
    std::fs::write(root.join("assets/tv-banner.png"), png(320, 180)).expect("banner");
    std::fs::write(
        root.join("bloom.json"),
        format!(
            "{{\n  \"name\": \"Watch\",\n  \"platforms\": [\"android\", \"web\"],\n  \"app\": {{\n    \"id\": \"org.mention.app\",\n    \"tv\": {{ \"banner\": \"assets/tv-banner.png\", \"routes\": [\"index\"] }},\n    \"screensaver\": {{ \"screen\": \"screensaver/index.bloom\"{extra} }}\n  }}\n}}\n"
        ),
    )
    .expect("manifest");
    std::fs::write(
        root.join("app/index.bloom"),
        "public struct Home: View {\n  public var body: some View { Text(\"home\") }\n}\n",
    )
    .expect("index");
    if let Some(source) = source {
        std::fs::write(root.join("screensaver/index.bloom"), source).expect("screensaver");
    }
    root
}

const SCREENSAVER: &str = "public struct Screensaver: View {\n  @Environment(\\.screensaver) private var screensaver\n  private let settings = ScreensaverSettings.shared\n  public var body: some View {\n    VStack {\n      Text(screensaver?.host == .system ? \"system\" : \"app\")\n      Text(settings.isEnabled ? \"on\" : \"off\").onPress { settings.setEnabled(!settings.isEnabled) }\n    }\n    .burnInDrift()\n    .keepAwake()\n  }\n}\n";

fn walk(dir: &Path) -> Vec<PathBuf> {
    let mut out = Vec::new();
    for entry in std::fs::read_dir(dir).into_iter().flatten().flatten() {
        let path = entry.path();
        if path.is_dir() { out.extend(walk(&path)) } else { out.push(path) }
    }
    out
}

fn build(root: &Path, tv: bool) -> Built {
    build_modules(root, tv, None)
}

/// `bloom build android` names the app's modules (`only`): the program is those and what they import.
fn build_modules(root: &Path, tv: bool, only: Option<&[String]>) -> Built {
    let program = bloom_native::load_program(root, &["JSON"], only, bloom_native::Target::KotlinCompose, tv)
        .unwrap_or_else(|p| panic!("{}", p[0].message));
    let out = root.join(if tv { "out-tv" } else { "out-phone" });
    bloom_native::android::write_app_project(&out, &program, "org.mention.app", 26).expect("project");
    let file = |name: &str| {
        walk(&out.join("app/src/main/kotlin"))
            .into_iter()
            .find(|p| p.ends_with(name))
            .map(|p| std::fs::read_to_string(p).expect(name))
    };
    let kotlin = bloom_native::emit(&program, bloom_native::Target::KotlinCompose)
        .unwrap_or_else(|p| panic!("{}", p[0].message))
        .into_iter()
        .map(|f| f.text)
        .collect();
    Built {
        manifest: std::fs::read_to_string(out.join("app/src/main/AndroidManifest.xml")).expect("manifest"),
        dream_enabled: (
            std::fs::read_to_string(out.join("app/src/main/res/values/bloom_screensaver.xml")).ok(),
            std::fs::read_to_string(out.join("app/src/main/res/values-sw600dp/bloom_screensaver.xml")).ok(),
        ),
        activity: file("MainActivity.kt").expect("MainActivity.kt"),
        dream: file("ScreensaverDream.kt"),
        std_externs: file("ScreensaverSettingsExterns.kt").is_some(),
        kotlin,
    }
}

#[test]
fn the_activity_hosts_the_screensaver_and_hands_every_input_to_bloom_first() {
    let root = package("host", ", \"idle\": 120", Some(SCREENSAVER));
    let phone = build(&root, false);
    let tv = build(&root, true);
    let _ = std::fs::remove_dir_all(&root);

    for built in [&phone, &tv] {
        // The host around the root, with the app's idle and its `Screensaver`, the toasts inside it.
        assert!(
            built.activity.contains(
                "so.oxy.bloom.ui.BloomScreensaverHost(120, screensaver = { bloom.watch.screensaver.Screensaver() }) { App(); so.oxy.bloom.ui.BloomToastStack() }"
            ),
            "{}",
            built.activity
        );
        // One input entry point: keys, touches and pointers go to Bloom's input before the views.
        assert!(
            built
                .activity
                .contains("so.oxy.bloom.ui.BloomInput.key(this, event) || super.dispatchKeyEvent(event)"),
            "{}",
            built.activity
        );
        assert!(
            built
                .activity
                .contains("so.oxy.bloom.ui.BloomInput.motion(event) || super.dispatchTouchEvent(event)"),
            "{}",
            built.activity
        );
        assert!(
            built.activity.contains(
                "so.oxy.bloom.ui.BloomInput.motion(event) || super.dispatchGenericMotionEvent(event)"
            ),
            "{}",
            built.activity
        );
        // A development build's intent shows it now.
        assert!(
            built.activity.contains("so.oxy.bloom.ui.BloomScreensaver.debugIntent(this, intent)"),
            "{}",
            built.activity
        );
        // Not a system screensaver: no dream.
        assert!(built.dream.is_none());
        assert!(!built.manifest.contains("DreamService"), "{}", built.manifest);
        // Its view is compiled with the app, the TV bundle's too, its environment and modifiers the runtime's.
        assert!(built.kotlin.contains("fun Screensaver("), "{}", built.kotlin);
        assert!(built.kotlin.contains("Environment.screensaver?.let { ScreensaverContext(host = if (it == \"system\") ScreensaverHost.system else ScreensaverHost.app) }"), "{}", built.kotlin);
        assert!(built.kotlin.contains(".bloomBurnInDrift()"), "{}", built.kotlin);
        assert!(built.kotlin.contains(".bloomKeepAwake()"), "{}", built.kotlin);
        // The person's setting (`ScreensaverSettings`): the std's class over the runtime's, linked with its externs.
        assert!(built.kotlin.contains("val settings = ScreensaverSettings__shared"), "{}", built.kotlin);
        assert!(built.std_externs, "ScreensaverSettingsExterns.kt is written");
    }
}

#[test]
fn a_system_screensaver_is_an_android_dream_only_the_system_binds() {
    let root = package("dream", ", \"system\": true", Some(SCREENSAVER));
    let phone = build(&root, false);
    let tv = build(&root, true);
    let _ = std::fs::remove_dir_all(&root);

    for built in [&phone, &tv] {
        assert!(
            built.manifest.contains(
                "<service android:name=\".ScreensaverDream\" android:exported=\"true\" android:label=\"@string/app_name\" android:permission=\"android.permission.BIND_DREAM_SERVICE\">"
            ),
            "{}",
            built.manifest
        );
        assert!(
            built.manifest.contains("<action android:name=\"android.service.dreams.DreamService\" />"),
            "{}",
            built.manifest
        );
        // The default idle when bloom.json says none.
        assert!(built.activity.contains("BloomScreensaverHost(300, "), "{}", built.activity);
    }
    let dream = phone.dream.expect("ScreensaverDream.kt");
    assert!(dream.contains("class ScreensaverDream : so.oxy.bloom.ui.BloomDreamService()"), "{dream}");
    assert!(dream.contains("BloomThemeProvider { bloom.watch.screensaver.Screensaver() }"), "{dream}");
    // On a TV it is drawn in the TV host, dark, as the app is.
    let dream = tv.dream.expect("the TV's ScreensaverDream.kt");
    assert!(
        dream.contains("BloomThemeProvider(dark = true) { so.oxy.bloom.ui.BloomTvHost { bloom.watch.screensaver.Screensaver() } }"),
        "{dream}"
    );
}

#[test]
fn an_app_without_a_screensaver_has_no_host_and_still_one_input_entry() {
    let root = std::env::temp_dir().join(format!("bloom-native-screensaver-none-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    std::fs::create_dir_all(root.join("app")).expect("app");
    std::fs::write(
        root.join("bloom.json"),
        "{ \"name\": \"Watch\", \"platforms\": [\"android\"], \"app\": { \"id\": \"org.mention.app\" } }\n",
    )
    .expect("manifest");
    std::fs::write(
        root.join("app/index.bloom"),
        "public struct Home: View {\n  public var body: some View { Text(\"home\") }\n}\n",
    )
    .expect("index");
    let built = build(&root, false);
    let _ = std::fs::remove_dir_all(&root);
    assert!(!built.activity.contains("BloomScreensaverHost"), "{}", built.activity);
    assert!(built.activity.contains("{ App(); so.oxy.bloom.ui.BloomToastStack() }"), "{}", built.activity);
    assert!(built.activity.contains("so.oxy.bloom.ui.BloomInput.key(this, event)"), "{}", built.activity);
    assert!(!built.activity.contains("debugIntent"), "{}", built.activity);
}

#[test]
fn what_is_wrong_with_the_screensaver_is_said_before_the_build() {
    let problems = |tag: &str, source: Option<&str>| {
        let root = package(tag, "", source);
        let found =
            match bloom_native::load_program(&root, &[], None, bloom_native::Target::KotlinCompose, false) {
                Ok(_) => Vec::new(),
                Err(problems) => problems.into_iter().map(|p| p.message).collect::<Vec<_>>(),
            };
        let _ = std::fs::remove_dir_all(&root);
        found.join("\n")
    };
    let missing = problems("missing", None);
    assert!(missing.contains("B0870") && missing.contains("is not a file of the package"), "{missing}");
    let no_view = problems(
        "no-view",
        Some("public struct Clock: View {\n  public var body: some View { Text(\"12:00\") }\n}\n"),
    );
    assert!(no_view.contains("B0870") && no_view.contains("declares no `Screensaver` view"), "{no_view}");
    let props = problems(
        "props",
        Some(
            "public struct Screensaver: View {\n  let title: String\n  public var body: some View { Text(title) }\n}\n",
        ),
    );
    assert!(props.contains("B0870") && props.contains("takes `title`"), "{props}");
}

#[test]
fn on_tv_alone_the_tv_bundle_has_the_host_and_the_dream_and_the_phone_build_neither() {
    let root = package("on-tv", ", \"system\": true, \"on\": [\"tv\"]", Some(SCREENSAVER));
    let phone = build(&root, false);
    let tv = build(&root, true);
    let _ = std::fs::remove_dir_all(&root);

    assert!(
        tv.activity.contains("so.oxy.bloom.ui.BloomScreensaverHost(300, screensaver = "),
        "{}",
        tv.activity
    );
    assert!(
        tv.manifest
            .contains("<service android:name=\".ScreensaverDream\" android:exported=\"true\" android:label="),
        "{}",
        tv.manifest
    );
    assert!(tv.dream.is_some());
    assert_eq!(tv.dream_enabled, (None, None));

    assert!(
        !phone.activity.contains("BloomScreensaverHost") && !phone.activity.contains("debugIntent"),
        "{}",
        phone.activity
    );
    assert!(!phone.manifest.contains("DreamService"), "{}", phone.manifest);
    assert!(phone.dream.is_none());
    // Its input still goes through Bloom's one entry.
    assert!(phone.activity.contains("so.oxy.bloom.ui.BloomInput.key(this, event)"), "{}", phone.activity);
}

#[test]
fn on_tablets_alone_the_phone_build_tells_them_apart_by_the_smallest_width() {
    let root = package("on-tablet", ", \"system\": true, \"on\": [\"tablet\", \"web\"]", Some(SCREENSAVER));
    let phone = build(&root, false);
    let tv = build(&root, true);
    let _ = std::fs::remove_dir_all(&root);

    // The host runs on a tablet only (600 dp and over), and so does the dream (enabled by `values-sw600dp`).
    assert!(
        phone.activity.contains("BloomScreensaverHost(300, formFactor = \"tablet\", screensaver = "),
        "{}",
        phone.activity
    );
    assert!(
        phone.manifest.contains("android:enabled=\"@bool/bloom_screensaver_dream\""),
        "{}",
        phone.manifest
    );
    let (phones, tablets) = phone.dream_enabled;
    assert!(phones.is_some_and(|v| v.contains(">false<")) && tablets.is_some_and(|v| v.contains(">true<")));
    // Not on a TV.
    assert!(
        !tv.activity.contains("BloomScreensaverHost") && !tv.manifest.contains("DreamService"),
        "{}",
        tv.activity
    );
}

#[test]
fn a_build_that_names_the_app_s_modules_compiles_the_screensaver_s_beside_them() {
    // `bloom build android [--tv]` loads the app's modules and what they import; nothing imports the screensaver's, an entry of its own.
    let root = package("named", ", \"system\": true, \"on\": [\"tv\"]", Some(SCREENSAVER));
    let apps = vec!["Watch".to_string()];
    let tv = build_modules(&root, true, Some(&apps));
    let phone = build_modules(&root, false, Some(&apps));
    let _ = std::fs::remove_dir_all(&root);

    assert!(
        tv.activity.contains("so.oxy.bloom.ui.BloomScreensaverHost(300, screensaver = "),
        "{}",
        tv.activity
    );
    assert!(tv.dream.is_some());
    assert!(tv.kotlin.contains("fun Screensaver("), "the screensaver's view is compiled");
    // Off its form factors it is compiled and not hosted.
    assert!(!phone.activity.contains("BloomScreensaverHost"), "{}", phone.activity);
}
