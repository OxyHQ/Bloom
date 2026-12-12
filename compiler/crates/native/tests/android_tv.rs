//! The TV bundle (`bloom build android --tv`, `docs/tv.mdx` §1): the same package built for Android TV and Google TV. Its manifest is a TV
//! launcher's (`LEANBACK_LAUNCHER`, the banner, Leanback required, no touch screen required), its `versionCode` the phone's plus the TV
//! offset, its activity draws the TV host, and of a file's platform alternatives it compiles `X.tv.bloom` first, which no other build sees.

use std::path::{Path, PathBuf};

struct Built {
    manifest: String,
    gradle: String,
    activity: String,
    styles: String,
    kotlin: String,
    banner: bool,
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

fn package(tag: &str, banner: (u32, u32)) -> PathBuf {
    let root = std::env::temp_dir().join(format!("bloom-native-tv-{tag}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/Watch");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::create_dir_all(root.join("assets")).expect("assets");
    std::fs::write(root.join("assets/tv-banner.png"), png(banner.0, banner.1)).expect("banner");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Watch\",\n  platforms: [.android(26)],\n  app: App(id: \"org.mention.app\", build: 42, tv: TV(banner: \"assets/tv-banner.png\")),\n  targets: [.app(\"Watch\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("App.bloom"),
        "public struct App: View {\n  public var body: some View { Shelf() }\n}\n",
    )
    .expect("app");
    std::fs::write(
        module.join("Shelf.bloom"),
        "struct Shelf: View {\n  var body: some View { Text(\"phone shelf\") }\n}\n",
    )
    .expect("shelf");
    std::fs::write(
        module.join("Shelf.tv.bloom"),
        "struct Shelf: View {\n  var body: some View { Text(\"tv shelf\") }\n}\n",
    )
    .expect("tv shelf");
    root
}

fn walk(dir: &Path) -> Vec<PathBuf> {
    let mut out = Vec::new();
    for entry in std::fs::read_dir(dir).into_iter().flatten().flatten() {
        let path = entry.path();
        if path.is_dir() { out.extend(walk(&path)) } else { out.push(path) }
    }
    out
}

fn build(root: &Path, tv: bool) -> Result<Built, String> {
    let program = bloom_native::load_program(root, &[], None, bloom_native::Target::KotlinCompose, tv)
        .unwrap_or_else(|p| panic!("{}", p[0].message));
    let out = root.join(if tv { "tv" } else { "phone" });
    bloom_native::android::write_app_project(&out, &program, "org.mention.app", 26)?;
    let read = |path: &str| std::fs::read_to_string(out.join(path)).unwrap_or_else(|e| panic!("{path}: {e}"));
    let activity = walk(&out.join("app/src/main/kotlin"))
        .into_iter()
        .find(|p| p.ends_with("MainActivity.kt"))
        .map(|p| std::fs::read_to_string(p).expect("activity"))
        .expect("MainActivity.kt");
    let kotlin = bloom_native::emit(&program, bloom_native::Target::KotlinCompose)
        .unwrap_or_else(|p| panic!("{}", p[0].message))
        .into_iter()
        .map(|f| f.text)
        .collect();
    Ok(Built {
        manifest: read("app/src/main/AndroidManifest.xml"),
        gradle: read("app/build.gradle.kts"),
        activity,
        styles: read("app/src/main/res/values/styles.xml"),
        kotlin,
        banner: out.join("app/src/main/res/drawable-xhdpi/tv_banner.png").is_file(),
    })
}

#[test]
fn the_tv_bundle_is_a_tv_launchers_app_with_the_tv_host() {
    let root = package("bundle", (320, 180));
    let tv = build(&root, true).expect("tv");
    let phone = build(&root, false).expect("phone");
    let _ = std::fs::remove_dir_all(&root);

    // The TV launcher lists it by its banner; only TVs install it, and none needs a touch screen.
    assert!(
        tv.manifest.contains("<category android:name=\"android.intent.category.LEANBACK_LAUNCHER\" />"),
        "{}",
        tv.manifest
    );
    assert!(!tv.manifest.contains("android.intent.category.LAUNCHER\""), "{}", tv.manifest);
    assert!(tv.manifest.contains(" android:banner=\"@drawable/tv_banner\""), "{}", tv.manifest);
    assert!(
        tv.manifest.contains(
            "<uses-feature android:name=\"android.software.leanback\" android:required=\"true\" />"
        ),
        "{}",
        tv.manifest
    );
    assert!(
        tv.manifest.contains(
            "<uses-feature android:name=\"android.hardware.touchscreen\" android:required=\"false\" />"
        ),
        "{}",
        tv.manifest
    );
    assert!(tv.banner, "the banner is in drawable-xhdpi");
    // One package on two Play tracks: the TV's code is the phone's plus the offset.
    assert!(tv.gradle.contains("versionCode = 1000000042"), "{}", tv.gradle);
    assert!(tv.gradle.contains("applicationId = \"org.mention.app\""), "{}", tv.gradle);
    // The TV host: the overscan as the safe area before the first frame, the dark scheme, the page's colour to the edges.
    assert!(tv.activity.contains("so.oxy.bloom.ui.BloomTv.install(this)"), "{}", tv.activity);
    assert!(
        tv.activity.contains("BloomThemeProvider(dark = true) { so.oxy.bloom.ui.BloomTvHost { "),
        "{}",
        tv.activity
    );
    assert!(
        tv.styles.contains("android:Theme.Material.NoActionBar")
            && tv.styles.contains("@android:color/black"),
        "{}",
        tv.styles
    );
    // `Shelf.tv.bloom` in the TV bundle, `Shelf.bloom` in the phone's.
    assert!(tv.kotlin.contains("tv shelf") && !tv.kotlin.contains("phone shelf"));
    assert!(phone.kotlin.contains("phone shelf") && !phone.kotlin.contains("tv shelf"));

    // The phone's build is as it was.
    assert!(phone.manifest.contains("<category android:name=\"android.intent.category.LAUNCHER\" />"));
    assert!(!phone.manifest.contains("LEANBACK") && !phone.manifest.contains("android:banner"));
    assert!(phone.gradle.contains("versionCode = 42\n"), "{}", phone.gradle);
    assert!(
        !phone.activity.contains("BloomTv")
            && phone.activity.contains("BloomThemeProvider { so.oxy.bloom.ui.BloomLinkHost")
    );
    assert!(!phone.banner);
    assert!(phone.styles.contains("@android:color/white"));
}

#[test]
fn a_banner_of_another_size_is_refused() {
    let root = package("banner", (400, 400));
    let error = build(&root, true).err().expect("a 400 × 400 banner is refused");
    let _ = std::fs::remove_dir_all(&root);
    assert!(error.contains("is 400 × 400: the TV launcher's banner is 320 × 180 pixels"), "{error}");
}
