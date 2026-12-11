//! What the web build says about the app before it runs: the page's head, the manifest, the icons,
//! `public/`, and a test server that answers a file that is not there with a real 404.
use std::fs;
use std::io::{Read, Write};
use std::net::TcpStream;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Output, Stdio};

fn bloom(dir: &Path, args: &[&str]) -> Output {
    Command::new(env!("CARGO_BIN_EXE_bloom")).current_dir(dir).args(args).output().unwrap()
}

/// A square PNG of `side` pixels: a green disc on a transparent ground.
fn png(side: u32) -> Vec<u8> {
    let mut out = Vec::new();
    {
        let mut encoder = png::Encoder::new(&mut out, side, side);
        encoder.set_color(png::ColorType::Rgba);
        encoder.set_depth(png::BitDepth::Eight);
        let mut writer = encoder.write_header().unwrap();
        let (c, r) = (side as f32 / 2.0, side as f32 * 0.4);
        let data: Vec<u8> = (0..side * side)
            .flat_map(|i| {
                let (x, y) = ((i % side) as f32 - c, (i / side) as f32 - c);
                if x * x + y * y <= r * r { [0, 68, 3, 255] } else { [0, 0, 0, 0] }
            })
            .collect();
        writer.write_image_data(&data).unwrap();
    }
    out
}

/// The width and height of a PNG file.
fn size_of(file: &Path) -> (u32, u32) {
    let bytes = fs::read(file).unwrap_or_else(|e| panic!("{}: {e}", file.display()));
    let word = |at: usize| u32::from_be_bytes(bytes[at..at + 4].try_into().unwrap());
    assert_eq!(&bytes[1..4], b"PNG", "{}", file.display());
    (word(16), word(20))
}

fn new_app(name: &str) -> (PathBuf, PathBuf) {
    let dir = std::env::temp_dir().join(format!("bloom-site-{name}-{}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    let new = bloom(&dir, &["new", "Demo", "--template", "package-app"]);
    assert!(new.status.success(), "{}", String::from_utf8_lossy(&new.stderr));
    let app = dir.join("Demo");
    fs::remove_dir_all(app.join("Tests")).ok();
    let manifest = fs::read_to_string(app.join("Package.bloom")).unwrap();
    let kept: Vec<&str> = manifest.lines().filter(|l| !l.contains(".tests(")).collect();
    fs::write(app.join("Package.bloom"), kept.join("\n") + "\n").unwrap();
    (dir, app)
}

fn build(app: &Path) -> PathBuf {
    let build = bloom(app, &["build", "web", "--renderer", "dom"]);
    assert!(build.status.success(), "{}", String::from_utf8_lossy(&build.stderr));
    app.join(".bloom/dist/web")
}

/// A JPEG header of 1200 by 630 (only the header is read).
const CARD: &[u8] = &[
    0xFF, 0xD8, 0xFF, 0xC0, 0, 17, 8, 0x02, 0x76, 0x04, 0xB0, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1, 0xFF,
    0xD9,
];

/// An app that says nothing of itself still has a head a browser can use: the theme's own colours for
/// the browser's chrome, a manifest, the name as the title, and no icon, address or card image it was not given.
#[test]
fn an_app_that_says_nothing_still_gets_theme_colours_and_a_manifest() {
    let (dir, app) = new_app("plain");
    let dist = build(&app);
    let html = fs::read_to_string(dist.join("index.html")).unwrap();
    assert!(html.contains("<html lang=\"en\">") && html.contains("<title>Demo</title>"), "{html}");
    let light =
        html.split("name=\"theme-color\" content=\"").nth(1).and_then(|s| s.split('"').next()).unwrap_or("");
    assert!(
        html.contains("media=\"(prefers-color-scheme: light)\"")
            && html.contains("media=\"(prefers-color-scheme: dark)\"")
            && light.starts_with('#')
            && light.len() == 7,
        "{html}"
    );
    assert!(html.contains("<link rel=\"manifest\" href=\"/manifest.webmanifest\">"), "{html}");
    for absent in ["rel=\"icon\"", "og:image", "canonical", "serviceWorker"] {
        assert!(!html.contains(absent), "{absent}: {html}");
    }
    let manifest = fs::read_to_string(dist.join("manifest.webmanifest")).unwrap();
    assert!(
        manifest.contains("\"name\":\"Demo\"") && manifest.contains("\"display\":\"standalone\""),
        "{manifest}"
    );
    assert!(!manifest.contains("\"icons\""), "{manifest}");
    // No service worker unless the app brings one.
    assert!(!dist.join("sw.js").exists());
    fs::remove_dir_all(dir).unwrap();
}

/// `App(colorPreset:)` is the page's colour before the app runs: the browser's chrome, the manifest and what the page paints on a first visit are the preset's.
#[test]
fn the_apps_own_colour_is_painted_before_the_app_runs() {
    let (dir, app) = new_app("preset");
    let manifest = fs::read_to_string(app.join("Package.bloom")).unwrap();
    let with =
        manifest.replacen("  dependencies: [", "  app: App(colorPreset: .gemies),\n  dependencies: [", 1);
    assert_ne!(with, manifest);
    fs::write(app.join("Package.bloom"), with).unwrap();
    let dist = build(&app);
    let html = fs::read_to_string(dist.join("index.html")).unwrap();
    assert!(
        html.contains("name=\"theme-color\" content=\"#d5f8c6\" media=\"(prefers-color-scheme: light)\""),
        "{html}"
    );
    assert!(
        html.contains("name=\"theme-color\" content=\"#001200\" media=\"(prefers-color-scheme: dark)\""),
        "{html}"
    );
    assert!(
        html.contains(
            r##"||'{"recipe":{"preset":"gemies"},"bg":["#d5f8c6","#001200"],"fg":["#062103","#d5f8c6"],"vars":{"--surface":["##
        ),
        "{html}"
    );
    let webmanifest = fs::read_to_string(dist.join("manifest.webmanifest")).unwrap();
    assert!(webmanifest.contains("#d5f8c6"), "{webmanifest}");
    fs::remove_dir_all(dir).unwrap();
}

/// `App(…)` and `public/` give the page its head, its manifest, its icons and its files, as they are.
#[test]
fn the_head_the_manifest_the_icons_and_public_come_from_the_package() {
    let (dir, app) = new_app("full");
    fs::create_dir_all(app.join("Resources")).unwrap();
    fs::write(app.join("Resources/AppIcon.png"), png(1024)).unwrap();
    fs::write(app.join("Resources/Fg.png"), png(432)).unwrap();
    fs::write(app.join("Resources/card.jpg"), CARD).unwrap();
    let manifest = fs::read_to_string(app.join("Package.bloom")).unwrap();
    fs::write(
        app.join("Package.bloom"),
        manifest.replace(
            "  dependencies: [",
            "  app: App(id: \"so.oxy.demo\", displayName: \"Demo & Co\", title: \"Demo: gemies\", description: \"Create gemies.\", lang: \"pt-BR\", themeColor: \"#112233\", themeColorDark: \"#000011\", splash: \"#223344\", url: \"https://demo.example\", icon: \"Resources/AppIcon.png\", adaptiveIcon: AdaptiveIcon(foreground: \"Resources/Fg.png\", background: \"#004403\"), socialImage: \"Resources/card.jpg\", socialImageAlt: \"Two gemies\"),\n  dependencies: [",
        ),
    )
    .unwrap();
    fs::create_dir_all(app.join("public/.well-known")).unwrap();
    fs::write(app.join("public/robots.txt"), "User-agent: *\n").unwrap();
    fs::write(app.join("public/.well-known/assetlinks.json"), "[]").unwrap();
    // The app's own service worker is its own file: nothing registers it.
    fs::write(app.join("public/sw.js"), "self.addEventListener('fetch', () => {});\n").unwrap();
    let dist = build(&app);
    let html = fs::read_to_string(dist.join("index.html")).unwrap();
    for expected in [
        "<html lang=\"pt-BR\">",
        "<title>Demo: gemies</title>",
        "<meta property=\"og:site_name\" content=\"Demo &amp; Co\">",
        "<meta name=\"application-name\" content=\"Demo &amp; Co\">",
        "<meta name=\"apple-mobile-web-app-title\" content=\"Demo &amp; Co\">",
        "name=\"description\" content=\"Create gemies.\"",
        "<meta name=\"theme-color\" content=\"#112233\" media=\"(prefers-color-scheme: light)\">",
        "<meta name=\"theme-color\" content=\"#000011\" media=\"(prefers-color-scheme: dark)\">",
        "<link rel=\"icon\" href=\"/favicon.ico\" sizes=\"any\">",
        "<link rel=\"icon\" type=\"image/png\" sizes=\"32x32\" href=\"/icons/icon-32.png\">",
        "<link rel=\"icon\" type=\"image/png\" sizes=\"192x192\" href=\"/icons/icon-192.png\">",
        "<link rel=\"apple-touch-icon\" href=\"/apple-touch-icon.png\">",
        "<link rel=\"canonical\" href=\"https://demo.example/\">",
        "og:image\" content=\"https://demo.example/card.jpg\"",
        "og:image:width\" content=\"1200\"",
        "og:image:alt\" content=\"Two gemies\"",
        "twitter:card\" content=\"summary_large_image\"",
    ] {
        assert!(html.contains(expected), "{expected} is not in {html}");
    }
    assert!(
        !html.contains("serviceWorker")
            && !fs::read_to_string(dist.join("entry.js")).unwrap().contains("serviceWorker.register")
    );
    let manifest = fs::read_to_string(dist.join("manifest.webmanifest")).unwrap();
    for expected in [
        "\"lang\":\"pt-BR\"",
        "\"background_color\":\"#223344\"",
        "\"theme_color\":\"#112233\"",
        "\"name\":\"Demo & Co\"",
        "\"src\":\"/icons/icon-192.png\"",
        "\"src\":\"/icons/icon-512.png\"",
        "\"src\":\"/icons/maskable-512.png\"",
        "\"purpose\":\"maskable\"",
    ] {
        assert!(manifest.contains(expected), "{expected} is not in {manifest}");
    }
    // The favicon set, scaled from the 1024-pixel icon, and the card's picture as it is.
    for (file, side) in [
        ("icons/icon-32.png", 32),
        ("icons/icon-192.png", 192),
        ("icons/icon-512.png", 512),
        ("icons/maskable-512.png", 512),
        ("apple-touch-icon.png", 180),
    ] {
        assert_eq!(size_of(&dist.join(file)), (side, side), "{file}");
    }
    assert_eq!(fs::read(dist.join("card.jpg")).unwrap(), CARD);
    // An ICO of 16, 32 and 48: a browser asks for `/favicon.ico` whatever the page links.
    let ico = fs::read(dist.join("favicon.ico")).unwrap();
    assert_eq!(&ico[..6], &[0, 0, 1, 0, 3, 0]);
    assert_eq!((ico[6], ico[22], ico[38]), (16, 32, 48));
    assert_eq!(fs::read_to_string(dist.join("robots.txt")).unwrap(), "User-agent: *\n");
    assert!(dist.join(".well-known/assetlinks.json").is_file() && dist.join("sw.js").is_file());
    fs::remove_dir_all(dir).unwrap();
}

/// A file of `public/` may not take the name of one the build writes for the page, and a wrong
/// `App(…)` field is a diagnostic, not a page with a broken head.
#[test]
fn a_public_file_cannot_replace_the_page_and_a_bad_field_is_an_error() {
    let (dir, app) = new_app("errors");
    fs::create_dir_all(app.join("public")).unwrap();
    fs::write(app.join("public/index.html"), "mine").unwrap();
    let blocked = bloom(&app, &["build", "web", "--renderer", "dom"]);
    assert!(!blocked.status.success());
    let stderr = String::from_utf8_lossy(&blocked.stderr);
    assert!(stderr.contains("public/") && stderr.contains("index.html"), "{stderr}");
    fs::remove_dir_all(app.join("public")).unwrap();
    let manifest = fs::read_to_string(app.join("Package.bloom")).unwrap();
    fs::write(
        app.join("Package.bloom"),
        manifest.replace(
            "  dependencies: [",
            "  app: App(id: \"so.oxy.demo\", themeColor: \"blue\", url: \"http://x.y\"),\n  dependencies: [",
        ),
    )
    .unwrap();
    let bad = bloom(&app, &["build", "web", "--renderer", "dom"]);
    assert!(!bad.status.success());
    let stderr = String::from_utf8_lossy(&bad.stderr);
    assert!(stderr.contains("themeColor") && stderr.contains("not a colour"), "{stderr}");
    assert!(stderr.contains("url:") && stderr.contains("https"), "{stderr}");
    fs::remove_dir_all(dir).unwrap();
}

fn get(port: u16, path: &str) -> (u16, String, String) {
    let mut stream = TcpStream::connect(("127.0.0.1", port)).unwrap();
    write!(stream, "GET {path} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n").unwrap();
    let mut text = String::new();
    stream.read_to_string(&mut text).unwrap();
    let status = text.split(' ').nth(1).and_then(|s| s.parse().ok()).unwrap_or(0);
    let (head, body) = text.split_once("\r\n\r\n").unwrap_or((&text, ""));
    let kind = head
        .lines()
        .find_map(|l| l.to_ascii_lowercase().strip_prefix("content-type:").map(|v| v.trim().to_string()))
        .unwrap_or_default();
    (status, kind, body.to_string())
}

struct Server(Child);
impl Drop for Server {
    fn drop(&mut self) {
        let _ = self.0.kill();
        let _ = self.0.wait();
    }
}

/// The test server answers a file that is there with it (a folder's too), an address of the app with the page, and an asset that
/// is not there (`/sw.js`, `/favicon.ico`, `/manifest.json`) with a real 404, never the page.
#[test]
fn the_test_server_answers_a_missing_asset_with_a_404_not_the_page() {
    let (dir, app) = new_app("serve");
    fs::create_dir_all(app.join("public/.well-known")).unwrap();
    fs::write(app.join("public/.well-known/assetlinks.json"), "[]").unwrap();
    let dist = build(&app);
    let port = {
        let listener = std::net::TcpListener::bind(("127.0.0.1", 0)).unwrap();
        listener.local_addr().unwrap().port()
    };
    let server = Command::new("bun")
        .current_dir(&dist)
        .env("PORT", port.to_string())
        .args(["-e", include_str!("../src/dom/serve.js")])
        .stdout(Stdio::null())
        .spawn()
        .unwrap();
    let _server = Server(server);
    let mut up = false;
    for _ in 0..100 {
        if TcpStream::connect(("127.0.0.1", port)).is_ok() {
            up = true;
            break;
        }
        std::thread::sleep(std::time::Duration::from_millis(50));
    }
    assert!(up, "the server did not start");
    let (status, kind, body) = get(port, "/");
    assert_eq!((status, kind.starts_with("text/html")), (200, true));
    assert!(body.contains("<div id=\"root\""));
    let (status, kind, _) = get(port, "/manifest.webmanifest");
    assert_eq!((status, kind.as_str()), (200, "application/manifest+json"));
    assert_eq!(get(port, "/.well-known/assetlinks.json").0, 200);
    // A route of the app is the page.
    assert!(get(port, "/agents/p2").2.contains("<div id=\"root\""));
    // A file that is not there is not the page.
    for missing in ["/sw.js", "/favicon.ico", "/manifest.json", "/apple-touch-icon.png", "/nope/x.png"] {
        let (status, kind, body) = get(port, missing);
        assert_eq!(status, 404, "{missing}");
        assert!(
            !body.contains("<div id=\"root\"") && kind.starts_with("text/plain"),
            "{missing}: {kind} {body}"
        );
    }
    drop(_server);
    fs::remove_dir_all(dir).unwrap();
}
