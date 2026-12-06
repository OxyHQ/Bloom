//! `bloom dev web` (ADR 0006): the page's modules, the live channel and what a production build leaves out.
use std::fs;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpStream;
use std::path::Path;
use std::process::{Child, Command, Stdio};
use std::time::{Duration, Instant};

fn bloom(dir: &Path, args: &[&str]) -> std::process::Output {
    Command::new(env!("CARGO_BIN_EXE_bloom")).current_dir(dir).args(args).output().unwrap()
}

/// `bloom dev web` on a free port, killed when dropped.
struct Dev {
    child: Child,
    port: u16,
}

impl Drop for Dev {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

fn free_port() -> u16 {
    std::net::TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap().port()
}

fn start(app: &Path) -> Dev {
    let port = free_port();
    let mut child = Command::new(env!("CARGO_BIN_EXE_bloom"))
        .current_dir(app)
        .args(["dev", "web", "--port", &port.to_string()])
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .unwrap();
    let mut lines = BufReader::new(child.stdout.take().unwrap());
    let started = Instant::now();
    loop {
        let mut line = String::new();
        assert!(lines.read_line(&mut line).unwrap() > 0, "the server stopped before it listened");
        if line.contains("the page is at") {
            break;
        }
        assert!(started.elapsed() < Duration::from_secs(60), "the server did not start");
    }
    // The rest of what it prints is not read: its pipe is drained by a thread.
    std::thread::spawn(move || {
        let mut sink = Vec::new();
        let _ = lines.read_to_end(&mut sink);
    });
    Dev { child, port }
}

/// One GET, `Connection: close`: the status line and the body.
fn get(port: u16, path: &str, host: &str) -> (String, String) {
    let mut stream = TcpStream::connect(("127.0.0.1", port)).unwrap();
    stream.set_read_timeout(Some(Duration::from_secs(20))).unwrap();
    write!(stream, "GET {path} HTTP/1.1\r\nHost: {host}\r\nConnection: close\r\n\r\n").unwrap();
    let mut bytes = Vec::new();
    stream.read_to_end(&mut bytes).unwrap();
    let text = String::from_utf8_lossy(&bytes);
    let (head, body) = text.split_once("\r\n\r\n").unwrap_or((&text, ""));
    (head.lines().next().unwrap_or("").to_string(), body.to_string())
}

/// The server's events, one JSON line each.
struct Events {
    reader: BufReader<TcpStream>,
}

impl Events {
    fn open(port: u16) -> Events {
        let mut stream = TcpStream::connect(("127.0.0.1", port)).unwrap();
        stream.set_read_timeout(Some(Duration::from_secs(30))).unwrap();
        write!(stream, "GET /@dev/events HTTP/1.1\r\nHost: localhost:{port}\r\n\r\n").unwrap();
        let mut reader = BufReader::new(stream);
        let mut line = String::new();
        reader.read_line(&mut line).unwrap();
        assert!(line.starts_with("HTTP/1.1 200"), "{line}");
        loop {
            line.clear();
            reader.read_line(&mut line).unwrap();
            if line.trim().is_empty() {
                break;
            }
        }
        Events { reader }
    }

    fn next(&mut self) -> String {
        loop {
            let mut line = String::new();
            let n = self.reader.read_line(&mut line).expect("an event arrives");
            assert!(n > 0, "the channel closed");
            if let Some(data) = line.strip_prefix("data: ") {
                return data.trim().to_string();
            }
        }
    }
}

fn app(name: &str) -> std::path::PathBuf {
    let dir = std::env::temp_dir().join(format!("bloom-dev-web-{name}-{}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    let new = bloom(&dir, &["new", "Probe"]);
    assert!(new.status.success(), "{}", String::from_utf8_lossy(&new.stderr));
    let app = dir.join("Probe");
    fs::remove_dir_all(app.join("Tests")).ok();
    let manifest = fs::read_to_string(app.join("Package.bloom")).unwrap();
    let kept: Vec<&str> = manifest.lines().filter(|l| !l.contains(".tests(")).collect();
    fs::write(app.join("Package.bloom"), kept.join("\n") + "\n").unwrap();
    app
}

const APP: &str = "import Bloom\n\npublic struct App: View {\n  @State private var count = 0\n\n  public var body: some View {\n    VStack {\n      Text(\"TITLE\")\n      Button(\"Add\") { count += 1 }\n    }\n  }\n}\n";

#[test]
fn the_page_is_its_modules_with_their_origins_and_a_live_channel_tells_it_what_a_save_changed() {
    let app = app("live");
    let source = app.join("Sources/Probe/App.bloom");
    fs::write(&source, APP.replace("TITLE", "one")).unwrap();
    let dev = start(&app);
    let host = format!("localhost:{}", dev.port);

    // The page loads its modules one by one, the tools first, and preloads them.
    let (status, page) = get(dev.port, "/", &host);
    assert!(status.contains("200"), "{status}");
    assert!(page.contains("rel=\"modulepreload\"") && page.contains("/@m/entry.ts?v="), "{page}");
    assert!(page.contains("/@m/@dev/client.ts"), "{page}");
    assert!(!page.contains("entry.js"), "no bundle: {page}");
    // A route of the app is the same page; a missing file is not.
    assert!(get(dev.port, "/agents/p2", &host).1.contains("modulepreload"));
    assert!(get(dev.port, "/missing.png", &host).0.contains("404"));
    // Only the loopback's name is answered.
    assert!(get(dev.port, "/", "evil.example").0.contains("421"));

    // A module knows where each node is written, and the view is a hot-swappable one.
    let (_, app_js) = get(dev.port, "/@m/Sources/Probe/App.bloom", &host);
    assert!(app_js.contains("$devView(\"App\", \"Sources/Probe/App.bloom:"), "{app_js}");
    assert!(app_js.contains("\"Sources/Probe/App.bloom:8:7\", \"App\""), "{app_js}");
    assert!(app_js.contains("$devState(\"count:number\", 0)"), "{app_js}");
    // The runtime and the tools are modules too, with no bundler in between.
    let (status, runtime) = get(dev.port, "/@m/@rt/index.ts", &host);
    assert!(status.contains("200") && runtime.contains("export {"), "{status}");

    let mut events = Events::open(dev.port);
    let hello = events.next();
    assert!(hello.contains("\"type\":\"hello\"") && hello.contains("\"problems\":[]"), "{hello}");

    // A save that compiles: the changed module and what imports it are to be evaluated again, the
    // entry (which mounts) is not, and the module is served as it is now.
    fs::write(&source, APP.replace("TITLE", "two")).unwrap();
    let update = events.next();
    assert!(update.contains("\"type\":\"update\""), "{update}");
    assert!(update.contains("/@m/Sources/Probe/App.bloom?v="), "{update}");
    assert!(!update.contains("entry.ts"), "{update}");
    let (_, again) = get(dev.port, "/@m/Sources/Probe/App.bloom", &host);
    assert!(again.contains("\"two\"") && !again.contains("\"one\""), "{again}");

    // A save that does not: the problem, with its file and line; the module is still the last good one.
    fs::write(&source, APP.replace("TITLE", "three").replace("Button(\"Add\")", "Buton(\"Add\")")).unwrap();
    let error = events.next();
    assert!(error.contains("\"type\":\"error\"") && error.contains("Sources/Probe/App.bloom"), "{error}");
    assert!(error.contains("\"line\":9"), "{error}");
    let (_, kept) = get(dev.port, "/@m/Sources/Probe/App.bloom", &host);
    assert!(kept.contains("\"two\""), "the last good build is kept");

    // Fixing it applies the change, though the file it fixed is the only one that changed.
    fs::write(&source, APP.replace("TITLE", "four")).unwrap();
    let fixed = events.next();
    assert!(fixed.contains("\"type\":\"update\"") && fixed.contains("App.bloom?v="), "{fixed}");
    let (_, now) = get(dev.port, "/@m/Sources/Probe/App.bloom", &host);
    assert!(now.contains("\"four\""));

    // What the page cannot take in place asks for a reload.
    let mut manifest = fs::read_to_string(app.join("Package.bloom")).unwrap();
    manifest.push_str("// touched\n");
    fs::write(app.join("Package.bloom"), manifest).unwrap();
    let reload = events.next();
    assert!(reload.contains("\"type\":\"reload\""), "{reload}");
    let _ = fs::remove_dir_all(app.parent().unwrap());
}

#[test]
fn an_importer_is_compiled_again_only_when_what_it_sees_of_a_module_changed() {
    let app = app("interface");
    let page = app.join("Sources/Probe/App.bloom");
    let app_with = |label: &str| {
        format!(
            "import Bloom\n\npublic struct App: View {{\n  public var body: some View {{\n    {label}\n  }}\n}}\n"
        )
    };
    fs::write(&page, app_with("Label(text: \"x\")")).unwrap();
    let label = app.join("Sources/Probe/Label.bloom");
    let label_with = |props: &str, body: &str| {
        format!(
            "import Bloom\n\nstruct Label: View {{\n{props}\n  var body: some View {{\n    {body}\n  }}\n}}\n"
        )
    };
    fs::write(&label, label_with("  let text: String", "Text(text)")).unwrap();
    let dev = start(&app);
    let host = format!("localhost:{}", dev.port);
    let mut events = Events::open(dev.port);
    let hello = events.next();
    assert!(hello.contains("\"problems\":[]"), "{hello}");
    // A body changes: its importer is evaluated again (it holds the binding) but not compiled again.
    fs::write(&label, label_with("  let text: String", "Text(text).font(.title2)")).unwrap();
    let update = events.next();
    assert!(update.contains("Label.bloom?v=") && update.contains("App.bloom?v="), "{update}");
    // What the label's module exports changes: its importer is compiled again, and no longer fits.
    fs::write(&label, label_with("  let text: String\n  let tint: String", "Text(text)")).unwrap();
    let error = events.next();
    assert!(error.contains("\"type\":\"error\"") && error.contains("App.bloom"), "{error}");
    let (_, kept) = get(dev.port, "/@m/Sources/Probe/App.bloom", &host);
    assert!(kept.contains("Label({ text: \"x\" })") || kept.contains("Label("), "{kept}");
    fs::write(&page, app_with("Label(text: \"x\", tint: \"red\")")).unwrap();
    let fixed = events.next();
    assert!(fixed.contains("\"type\":\"update\""), "{fixed}");
    let _ = fs::remove_dir_all(app.parent().unwrap());
}

/// A production build is the page it was: nothing of the tools is in its bundle or its modules.
#[test]
fn a_production_build_has_none_of_the_tools() {
    let app = app("production");
    fs::write(app.join("Sources/Probe/App.bloom"), APP.replace("TITLE", "prod")).unwrap();
    let build = bloom(&app, &["build", "web", "--release"]);
    assert!(build.status.success(), "{}", String::from_utf8_lossy(&build.stderr));
    let js = fs::read_to_string(app.join(".bloom/dist/web/entry.js")).unwrap();
    for tool in [
        "$devAt",
        "$devView",
        "$devState",
        "data-bloom-src",
        "data-bloom-view",
        "__bloomDev",
        "/@dev/",
        "EventSource",
    ] {
        assert!(!js.contains(tool), "{tool} is in the production bundle");
    }
    let html = fs::read_to_string(app.join(".bloom/dist/web/index.html")).unwrap();
    assert!(html.contains("entry.js") && !html.contains("modulepreload") && !html.contains("@dev"), "{html}");
    let module = fs::read_to_string(app.join(".bloom/build-dom/Sources/Probe/App.bloom.ts")).unwrap();
    assert!(!module.contains("$dev"), "{module}");
    let _ = fs::remove_dir_all(app.parent().unwrap());
}

/// `bloom dev web` serves the page's identity as the build writes it: the head, the manifest, the favicon set and `public/`.
#[test]
fn the_dev_page_has_the_head_the_manifest_and_the_icons_of_the_build() {
    let app = app("identity");
    let manifest = fs::read_to_string(app.join("Package.bloom")).unwrap();
    fs::write(
        app.join("Package.bloom"),
        manifest.replace(
            "  dependencies: [",
            "  app: App(displayName: \"Probe App\", description: \"Probing.\", themeColor: \"#004403\", icon: \"icon.png\"),\n  dependencies: [",
        ),
    )
    .unwrap();
    let mut icon = Vec::new();
    {
        let mut encoder = png::Encoder::new(&mut icon, 512, 512);
        encoder.set_color(png::ColorType::Rgba);
        encoder.set_depth(png::BitDepth::Eight);
        encoder.write_header().unwrap().write_image_data(&[200; 512 * 512 * 4]).unwrap();
    }
    fs::write(app.join("icon.png"), icon).unwrap();
    fs::create_dir_all(app.join("public")).unwrap();
    fs::write(app.join("public/robots.txt"), "User-agent: *\n").unwrap();
    fs::write(app.join("Sources/Probe/App.bloom"), APP.replace("TITLE", "one")).unwrap();
    let dev = start(&app);
    let host = format!("localhost:{}", dev.port);
    let (_, page) = get(dev.port, "/", &host);
    for expected in [
        "<title>Probe App</title>",
        "name=\"description\" content=\"Probing.\"",
        "name=\"theme-color\" content=\"#004403\"",
        "<link rel=\"manifest\" href=\"/manifest.webmanifest\">",
        "<link rel=\"icon\" href=\"/favicon.ico\" sizes=\"any\">",
        "<link rel=\"apple-touch-icon\" href=\"/apple-touch-icon.png\">",
    ] {
        assert!(page.contains(expected), "{expected} is not in {page}");
    }
    let (status, manifest) = get(dev.port, "/manifest.webmanifest", &host);
    assert!(status.contains("200") && manifest.contains("\"name\":\"Probe App\""), "{status} {manifest}");
    for file in
        ["/favicon.ico", "/apple-touch-icon.png", "/icons/icon-192.png", "/icons/icon-512.png", "/robots.txt"]
    {
        assert!(get(dev.port, file, &host).0.contains("200"), "{file}");
    }
}
