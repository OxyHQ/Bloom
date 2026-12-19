//! The launch window of a Compose build (`App(splash:splashImage:splashImageWidth:)`, expo-splash-screen's `backgroundColor`, `image` and
//! `imageWidth`): Gemies' green with its 212 dp mark. Before Android 12 the activity's launch theme (`BloomLaunch`) draws the colour and
//! the centred image as its window; on 12 and later the system's splash takes the colour and the image as its icon. The activity sets the
//! app's theme back before its window is made. An app that names no splash keeps the plain window and writes none of these files.

use std::path::{Path, PathBuf};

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

fn package(tag: &str, app: &str) -> PathBuf {
    let root = std::env::temp_dir().join(format!("bloom-native-splash-{tag}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/Splashy");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::create_dir_all(root.join("assets")).expect("assets");
    std::fs::write(root.join("assets/mark.png"), png(432, 216)).expect("mark");
    std::fs::write(
        root.join("Package.bloom"),
        format!("let package = Package(\n  name: \"Splashy\",\n  platforms: [.android(26)],\n  app: App({app}),\n  targets: [.app(\"Splashy\")]\n)\n"),
    )
    .expect("manifest");
    std::fs::write(
        module.join("App.bloom"),
        "public struct App: View {\n  public var body: some View { Text(\"hi\") }\n}\n",
    )
    .expect("app");
    root
}

fn activity(out: &Path) -> String {
    fn walk(dir: &Path) -> Vec<PathBuf> {
        let mut found = Vec::new();
        for entry in std::fs::read_dir(dir).into_iter().flatten().flatten() {
            let path = entry.path();
            if path.is_dir() { found.extend(walk(&path)) } else { found.push(path) }
        }
        found
    }
    walk(&out.join("app/src/main/kotlin"))
        .into_iter()
        .find(|p| p.ends_with("MainActivity.kt"))
        .map(|p| std::fs::read_to_string(p).expect("activity"))
        .expect("MainActivity.kt")
}

fn build(root: &Path) -> PathBuf {
    let program = bloom_native::load_program(root, &[], None, bloom_native::Target::KotlinCompose, false)
        .unwrap_or_else(|p| panic!("{}", p[0].message));
    let out = root.join("android");
    bloom_native::android::write_app_project(&out, &program, "ai.gemies.app", 26).expect("project");
    out
}

#[test]
fn the_splash_colour_and_its_image_at_their_width() {
    let root = package(
        "gemies",
        "id: \"ai.gemies.app\", splash: \"#004403\", splashImage: \"assets/mark.png\", splashImageWidth: 212",
    );
    let out = build(&root);
    let res = out.join("app/src/main/res");
    let read = |path: &str| std::fs::read_to_string(res.join(path)).unwrap_or_else(|e| panic!("{path}: {e}"));
    let manifest = std::fs::read_to_string(out.join("app/src/main/AndroidManifest.xml")).expect("manifest");
    let activity = activity(&out);
    let colour = read("values/bloom_splash.xml");
    let window = read("drawable/bloom_splash.xml");
    let icon = read("drawable/bloom_splash_icon.xml");
    let v31 = read("values-v31/bloom_splash.xml");
    let styles = read("values/styles.xml");
    let image = std::fs::read(res.join("drawable-nodpi/bloom_splash_image.png")).expect("image");
    let night = res.join("values-night/bloom_splash.xml").exists();
    let _ = std::fs::remove_dir_all(&root);

    assert!(colour.contains("<color name=\"bloom_splash\">#004403</color>"), "{colour}");
    // `splash:` is the colour in both schemes.
    assert!(!night);
    // The image as it is, 212 dp wide and in proportion (432 × 216 is 212 × 106), centred on the colour.
    assert_eq!(image, png(432, 216));
    assert!(window.contains("<item android:drawable=\"@color/bloom_splash\" />"), "{window}");
    let logo = "<item android:width=\"212dp\" android:height=\"106dp\" android:gravity=\"center\" android:drawable=\"@drawable/bloom_splash_image\" />";
    assert!(window.contains(logo), "{window}");
    // Android 12's icon: the image at its width on the system's 288 dp canvas.
    assert!(icon.contains("android:width=\"288dp\" android:height=\"288dp\""), "{icon}");
    assert!(icon.contains(logo), "{icon}");
    assert!(
        v31.contains("<item name=\"android:windowSplashScreenBackground\">@color/bloom_splash</item>"),
        "{v31}"
    );
    assert!(
        v31.contains(
            "<item name=\"android:windowSplashScreenAnimatedIcon\">@drawable/bloom_splash_icon</item>"
        ),
        "{v31}"
    );
    // The activity launches in the splash's theme and takes the app's before its window is made.
    assert!(styles.contains("<style name=\"BloomLaunch\" parent=\"AppTheme\">"), "{styles}");
    assert!(styles.contains("@drawable/bloom_splash</item>"), "{styles}");
    assert!(
        manifest.contains("<activity android:name=\".MainActivity\" android:theme=\"@style/BloomLaunch\""),
        "{manifest}"
    );
    let set = activity.find("setTheme(R.style.AppTheme)").expect("setTheme");
    assert!(set < activity.find("super.onCreate(").expect("onCreate"), "{activity}");
}

#[test]
fn a_preset_paints_each_scheme_and_the_image_has_its_default_width() {
    let root =
        package("preset", "id: \"ai.gemies.app\", colorPreset: .gemies, splashImage: \"assets/mark.png\"");
    let out = build(&root);
    let res = out.join("app/src/main/res");
    let light = std::fs::read_to_string(res.join("values/bloom_splash.xml")).expect("light");
    let night = std::fs::read_to_string(res.join("values-night/bloom_splash.xml")).expect("night");
    let window = std::fs::read_to_string(res.join("drawable/bloom_splash.xml")).expect("window");
    let _ = std::fs::remove_dir_all(&root);
    let page = bloom_lang::preset_pages::page("gemies").expect("the gemies preset");
    assert!(light.contains(&format!(">{}</color>", page.background[0])), "{light}");
    assert!(night.contains(&format!(">{}</color>", page.background[1])), "{night}");
    assert!(window.contains("android:width=\"100dp\" android:height=\"50dp\""), "{window}");
}

#[test]
fn no_splash_keeps_the_plain_window() {
    let root = package("plain", "id: \"ai.gemies.app\"");
    let out = build(&root);
    let res = out.join("app/src/main/res");
    let manifest = std::fs::read_to_string(out.join("app/src/main/AndroidManifest.xml")).expect("manifest");
    let styles = std::fs::read_to_string(res.join("values/styles.xml")).expect("styles");
    let activity = activity(&out);
    let written =
        res.join("values/bloom_splash.xml").exists() || res.join("drawable/bloom_splash.xml").exists();
    let _ = std::fs::remove_dir_all(&root);
    assert!(!written);
    assert!(styles.contains("@android:color/white") && !styles.contains("BloomLaunch"), "{styles}");
    assert!(!manifest.contains("BloomLaunch"), "{manifest}");
    assert!(!activity.contains("setTheme("), "{activity}");
}
