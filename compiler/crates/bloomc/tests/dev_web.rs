//! `bloom dev web` (ADR 0006): the page's modules, the live channel and what a production build leaves out.
mod common;

use std::fs;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpStream;
use std::time::Duration;

use common::{app, bloom, get, start};

/// One navigation: a GET that asks for a page, as a browser does when the address is typed or reloaded.
fn navigate(port: u16, path: &str, host: &str) -> (String, String) {
    let mut stream = TcpStream::connect(("127.0.0.1", port)).unwrap();
    stream.set_read_timeout(Some(Duration::from_secs(20))).unwrap();
    write!(stream, "GET {path} HTTP/1.1\r\nHost: {host}\r\nAccept: text/html,application/xhtml+xml\r\nConnection: close\r\n\r\n").unwrap();
    let mut bytes = Vec::new();
    stream.read_to_end(&mut bytes).unwrap();
    let text = String::from_utf8_lossy(&bytes);
    let (head, body) = text.split_once("\r\n\r\n").unwrap_or((&text, ""));
    (head.lines().next().unwrap_or("").to_string(), body.to_string())
}

/// A save as an editor makes one: the whole file at once (written beside the package, then renamed over it). `fs::write` truncates
/// and then writes, and a watcher that looks between the two sees a save of an empty file, then a second one.
fn save(path: &std::path::Path, text: impl AsRef<[u8]>) {
    let package =
        path.ancestors().find(|dir| dir.join("Package.bloom").is_file()).expect("a file of the package");
    let draft = package.parent().expect("the package's folder").join(".saving");
    fs::write(&draft, text).unwrap();
    fs::rename(&draft, path).unwrap();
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

const APP: &str = "import Bloom\n\npublic struct App: View {\n  @State private var count = 0\n\n  public var body: some View {\n    VStack {\n      Text(\"TITLE\")\n      Button(\"Add\") { count += 1 }\n    }\n  }\n}\n";

#[test]
fn release_conditions_follow_edits_and_package_rebuilds_without_losing_hot_reload() {
    let app = app("release");
    let api = app.join("Sources/Probe/API.bloom");
    let endpoint = |url: &str| {
        format!(
            "#if DEBUG\npublic let endpoint = \"local\"\n#else\npublic let endpoint = \"{url}\"\n#endif\n"
        )
    };
    save(&api, endpoint("production-one"));
    save(&app.join("Sources/Probe/App.bloom"), APP.replace("\"TITLE\"", "endpoint"));
    let served = |port: u16| get(port, "/@m/Sources/Probe/API.bloom", &format!("localhost:{port}")).1;
    {
        let dev = start(&app);
        let module = served(dev.port);
        assert!(module.contains("\"local\"") && !module.contains("production-one"), "{module}");
    }
    let dev = common::start_with(&app, &["--release", "--device-port", "8080"]);
    assert!(get(dev.port, "/", "localhost:8080").0.contains("200"));
    assert!(get(dev.port, "/", "other.example:8080").0.contains("421"));
    assert!(get(dev.port, "/", "localhost:8082").0.contains("421"));
    let mut events = Events::open(dev.port);
    let hello = events.next();
    assert!(hello.contains("\"problems\":[]"), "{hello}");
    let module = served(dev.port);
    assert!(module.contains("production-one") && !module.contains("\"local\""), "{module}");
    save(&api, endpoint("production-two"));
    let update = events.next();
    assert!(update.contains("\"type\":\"update\"") && update.contains("API.bloom?v="), "{update}");
    assert!(update.contains("App.bloom?v="), "{update}");
    assert!(served(dev.port).contains("production-two"));
    let manifest = app.join("Package.bloom");
    save(&manifest, fs::read_to_string(&manifest).unwrap() + "// package updated\n");
    let reload = events.next();
    assert!(reload.contains("\"type\":\"reload\""), "{reload}");
    assert!(served(dev.port).contains("production-two"));
    let _ = fs::remove_dir_all(app.parent().unwrap());
}

#[test]
fn the_page_is_its_modules_with_their_origins_and_a_live_channel_tells_it_what_a_save_changed() {
    let app = app("live");
    let source = app.join("Sources/Probe/App.bloom");
    save(&source, APP.replace("TITLE", "one"));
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
    // A route whose last segment has a dot (`/@ana@mastodon.social`) is a route when the browser navigates to it, and a missing file when
    // something loads it.
    let (status, page) = navigate(dev.port, "/@ana%40mastodon.social", &host);
    assert!(status.contains("200") && page.contains("modulepreload"), "{status}");
    assert!(get(dev.port, "/@ana@mastodon.social", &host).0.contains("404"));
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
    save(&source, APP.replace("TITLE", "two"));
    let update = events.next();
    assert!(update.contains("\"type\":\"update\""), "{update}");
    assert!(update.contains("/@m/Sources/Probe/App.bloom?v="), "{update}");
    assert!(!update.contains("entry.ts"), "{update}");
    let (_, again) = get(dev.port, "/@m/Sources/Probe/App.bloom", &host);
    assert!(again.contains("\"two\"") && !again.contains("\"one\""), "{again}");

    // A save that does not: the problem, with its file and line; the module is still the last good one.
    save(&source, APP.replace("TITLE", "three").replace("Button(\"Add\")", "Buton(\"Add\")"));
    let error = events.next();
    assert!(error.contains("\"type\":\"error\"") && error.contains("Sources/Probe/App.bloom"), "{error}");
    assert!(error.contains("\"line\":9"), "{error}");
    let (_, kept) = get(dev.port, "/@m/Sources/Probe/App.bloom", &host);
    assert!(kept.contains("\"two\""), "the last good build is kept");

    // Fixing it applies the change, though the file it fixed is the only one that changed.
    save(&source, APP.replace("TITLE", "four"));
    let fixed = events.next();
    assert!(fixed.contains("\"type\":\"update\"") && fixed.contains("App.bloom?v="), "{fixed}");
    let (_, now) = get(dev.port, "/@m/Sources/Probe/App.bloom", &host);
    assert!(now.contains("\"four\""));

    // What the page cannot take in place asks for a reload.
    let mut manifest = fs::read_to_string(app.join("Package.bloom")).unwrap();
    manifest.push_str("// touched\n");
    save(&app.join("Package.bloom"), manifest);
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
    save(&page, app_with("Label(text: \"x\")"));
    let label = app.join("Sources/Probe/Label.bloom");
    let label_with = |props: &str, body: &str| {
        format!(
            "import Bloom\n\nstruct Label: View {{\n{props}\n  var body: some View {{\n    {body}\n  }}\n}}\n"
        )
    };
    save(&label, label_with("  let text: String", "Text(text)"));
    let dev = start(&app);
    let host = format!("localhost:{}", dev.port);
    let mut events = Events::open(dev.port);
    let hello = events.next();
    assert!(hello.contains("\"problems\":[]"), "{hello}");
    // A view body changes: the live importer already has its hot wrapper. A fresh page must
    // still import the new version through the re-versioned parent.
    save(&label, label_with("  let text: String", "Text(text).font(.title2)"));
    let update = events.next();
    assert!(update.contains("Label.bloom?v=") && !update.contains("App.bloom?v="), "{update}");
    assert!(update.contains("\"views\":[\"Label\"]"), "{update}");
    let (_, fresh) = get(dev.port, "/@m/Sources/Probe/App.bloom", &host);
    let child = update.split("Label.bloom?v=").nth(1).unwrap().split('"').next().unwrap();
    assert!(fresh.contains(&format!("Label.bloom?v={child}")), "{fresh}");
    // What the label's module exports changes: its importer is compiled again, and no longer fits.
    save(&label, label_with("  let text: String\n  let tint: String", "Text(tint)"));
    let error = events.next();
    assert!(error.contains("\"type\":\"error\"") && error.contains("App.bloom"), "{error}");
    let (_, kept) = get(dev.port, "/@m/Sources/Probe/App.bloom", &host);
    assert!(kept.contains("Label({ text: \"x\" })") || kept.contains("Label("), "{kept}");
    let (_, old_label) = get(dev.port, "/@m/Sources/Probe/Label.bloom", &host);
    assert!(old_label.contains("props.text"), "the failed save keeps both modules intact: {old_label}");
    // Only the importer is saved again. Its successful dependency from the failed batch must come with it.
    save(&page, app_with("Label(text: \"x\", tint: \"red\")"));
    let fixed = events.next();
    assert!(fixed.contains("\"type\":\"update\""), "{fixed}");
    assert!(fixed.contains("Label.bloom?v=") && fixed.contains("App.bloom?v="), "{fixed}");
    let (_, new_label) = get(dev.port, "/@m/Sources/Probe/Label.bloom", &host);
    assert!(new_label.contains("props.tint"), "the next good save includes the new label: {new_label}");
    let _ = fs::remove_dir_all(app.parent().unwrap());
}

/// A production build is the page it was: nothing of the tools is in its bundle or its modules.
#[test]
fn a_production_build_has_none_of_the_tools() {
    let app = app("production");
    fs::write(app.join("Sources/Probe/App.bloom"), APP.replace("TITLE", "prod")).unwrap();
    let build = bloom(&app, &["build", "web", "--release"]);
    assert!(build.status.success(), "{}", String::from_utf8_lossy(&build.stderr));
    // The entry and every chunk it splits off (the runtime's lazy parts, as the paint engine's seed solving, leave the shared code
    // in a chunk of its own).
    let dist = app.join(".bloom/dist/web");
    let js: String = fs::read_dir(&dist)
        .unwrap()
        .flatten()
        .filter(|e| e.path().extension().is_some_and(|x| x == "js"))
        .map(|e| fs::read_to_string(e.path()).unwrap())
        .collect();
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
    assert!(html.contains("entry.js") && !html.contains("@dev"), "{html}");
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
    let _ = fs::remove_dir_all(app.parent().unwrap());
}

/// A module that did not compile when the server started is watched: its first good save brings the page up.
#[test]
fn a_module_that_never_compiled_is_watched_and_its_fix_reloads_the_page() {
    let app = app("never");
    let page = app.join("Sources/Probe/App.bloom");
    save(&page, APP.replace("TITLE", "x").replace("Button(\"Add\")", "Buton(\"Add\")"));
    let dev = start(&app);
    let mut events = Events::open(dev.port);
    let hello = events.next();
    assert!(hello.contains("\"problems\":[{"), "{hello}");
    save(&page, APP.replace("TITLE", "x"));
    let reload = events.next();
    assert!(reload.contains("\"type\":\"reload\""), "{reload}");
    let _ = fs::remove_dir_all(app.parent().unwrap());
}

#[test]
fn a_page_in_an_editors_preview_loads_the_preview_bridge() {
    let app = app("preview");
    fs::write(app.join("Sources/Probe/App.bloom"), APP.replace("TITLE", "one")).unwrap();
    let dev = start(&app);
    let host = format!("localhost:{}", dev.port);
    // The client loads the bridge only in a frame, by the served module's address.
    let (_, client) = get(dev.port, "/@m/@dev/client.ts", &host);
    assert!(client.contains("window.parent !== window"), "{client}");
    assert!(client.contains("/@m/@dev/preview.ts"), "{client}");
    // The bridge speaks `bloomPreview` messages, and the inspector's open-in-editor asks it.
    let (status, bridge) = get(dev.port, "/@m/@dev/preview.ts", &host);
    assert!(status.contains("200"), "{status}");
    assert!(bridge.contains("bloomPreview") && bridge.contains("data-bloom-src"), "{bridge}");
    let (_, info) = get(dev.port, "/@m/@dev/info.ts", &host);
    assert!(info.contains("__bloomPreview"), "{info}");
}

/// One GET's whole head (status line and headers), `Connection: close`.
fn head_of(port: u16, path: &str, host: &str) -> String {
    let mut stream = TcpStream::connect(("127.0.0.1", port)).unwrap();
    stream.set_read_timeout(Some(Duration::from_secs(20))).unwrap();
    write!(stream, "GET {path} HTTP/1.1\r\nHost: {host}\r\nAccept: */*\r\nConnection: close\r\n\r\n")
        .unwrap();
    let mut bytes = Vec::new();
    stream.read_to_end(&mut bytes).unwrap();
    let text = String::from_utf8_lossy(&bytes);
    text.split_once("\r\n\r\n").map_or(text.to_string(), |(head, _)| head.to_string())
}

/// `web.headers`: `bloom dev web` adds a file's headers at its address as the Worker does (CORS, a year's cache), the more
/// specific route's value of a header over the less specific one's, and a file at no address of it is as it was.
#[test]
fn the_dev_server_adds_the_headers_of_web_headers_to_the_files_at_their_addresses() {
    let dir = std::env::temp_dir().join(format!("bloom-dev-web-headers-{}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    let new = bloom(&dir, &["new", "Garden"]);
    assert!(new.status.success(), "{}", String::from_utf8_lossy(&new.stderr));
    let app = dir.join("Garden");
    let manifest = fs::read_to_string(app.join("bloom.json")).unwrap();
    let web = r#"{
  "web": {
    "headers": {
      "/sdk/voice-worklets/[...rest]": { "Cache-Control": "public, max-age=31536000, immutable" },
      "/sdk/[...rest]": { "Access-Control-Allow-Origin": "*", "Cache-Control": "no-cache" },
    },
  },"#;
    fs::write(app.join("bloom.json"), manifest.replacen('{', web, 1)).unwrap();
    fs::create_dir_all(app.join("public/sdk/voice-worklets")).unwrap();
    fs::write(app.join("public/sdk/voice-worklets/0123456789abcdef.js"), "registerProcessor()\n").unwrap();
    fs::write(app.join("public/robots.txt"), "User-agent: *\n").unwrap();
    let dev = start(&app);
    let host = format!("localhost:{}", dev.port);
    let worklet = head_of(dev.port, "/sdk/voice-worklets/0123456789abcdef.js", &host).to_lowercase();
    assert!(worklet.starts_with("http/1.1 200"), "{worklet}");
    assert!(worklet.contains("\r\naccess-control-allow-origin: *"), "{worklet}");
    assert!(worklet.contains("\r\ncache-control: public, max-age=31536000, immutable"), "{worklet}");
    assert_eq!(worklet.matches("cache-control").count(), 1, "{worklet}");
    let robots = head_of(dev.port, "/robots.txt", &host).to_lowercase();
    assert!(robots.contains("cache-control: no-cache") && !robots.contains("access-control"), "{robots}");
    let gone = head_of(dev.port, "/sdk/voice-worklets/ffffffffffffffff.js", &host).to_lowercase();
    assert!(gone.starts_with("http/1.1 404") && !gone.contains("access-control"), "{gone}");
    drop(dev);
    let _ = fs::remove_dir_all(&dir);
}
