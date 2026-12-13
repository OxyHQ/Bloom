//! File routes (ADR 0010) through `bloom`: a new app starts on them (a welcome `index`, `+not-found`, `_layout`), the DOM's route table is the
//! generated enum's (catch-all and redirect included), a mistake in the folder fails the check with its code, each route's page asks for its
//! own chunks, and every chunk of a build runs when it is the first one a page loads.

use std::fs;
use std::path::Path;
use std::process::{Command, Output};

fn bloom(dir: &Path, args: &[&str]) -> Output {
    Command::new(env!("CARGO_BIN_EXE_bloom")).current_dir(dir).args(args).output().unwrap()
}

fn copy(from: &Path, to: &Path) {
    fs::create_dir_all(to).unwrap();
    for entry in fs::read_dir(from).unwrap().flatten() {
        let name = entry.file_name();
        if name.to_string_lossy().starts_with('.') {
            continue;
        }
        let path = entry.path();
        if path.is_dir() {
            copy(&path, &to.join(&name))
        } else {
            fs::copy(&path, to.join(&name)).map(|_| ()).unwrap()
        }
    }
}

/// The build's JavaScript: the entry, and every chunk (each route's screen is a chunk of its own).
fn all_js(dist: &Path) -> String {
    let mut js = String::new();
    for entry in fs::read_dir(dist).unwrap().flatten() {
        if entry.path().extension().is_some_and(|e| e == "js") {
            js.push_str(&fs::read_to_string(entry.path()).unwrap());
        }
    }
    js
}

/// The chunk of the build whose text holds `needle` (a screen's words).
fn chunk_with(dist: &Path, needle: &str) -> Option<String> {
    fs::read_dir(dist).unwrap().flatten().map(|e| e.file_name().to_string_lossy().into_owned()).find(|name| {
        name.starts_with("chunk-") && fs::read_to_string(dist.join(name)).is_ok_and(|js| js.contains(needle))
    })
}

#[test]
fn a_new_app_starts_on_file_routes() {
    let dir = std::env::temp_dir().join(format!("bloom-file-routes-new-{}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    let new = bloom(&dir, &["new", "Garden"]);
    assert!(new.status.success(), "{}", String::from_utf8_lossy(&new.stderr));
    let app = dir.join("Garden");
    let read = |p: &str| fs::read_to_string(app.join(p)).unwrap_or_else(|_| panic!("no {p}"));
    // bloom.json and an Expo app's layout (ADR 0012): `app/` is the routes with nothing to declare.
    assert!(read("bloom.json").contains("\"name\": \"Garden\""));
    assert!(read("app/index.bloom").contains("Open app/index.bloom to start working on your app."));
    assert!(read("app/+not-found.bloom").contains("struct NotFoundScreen: View"));
    assert!(read("app/_layout.bloom").contains("let content: View"));
    assert!(read(".gitignore").contains(".bloom/"));
    let build = bloom(&app, &["build", "web"]);
    assert!(build.status.success(), "{}", String::from_utf8_lossy(&build.stderr));
    assert!(read(".bloom/routes/Routes/Route.bloom").contains("case notFound(path: [String])"));
    let js = read(".bloom/dist/web/entry.js");
    assert!(js.contains("paths:{notFound:\"/*path\"}"), "the route table has no catch-all");
    // The welcome screen is the root route's chunk, which the page asks for with its entry.
    let dist = app.join(".bloom/dist/web");
    assert!(all_js(&dist).contains("to start working on your app"));
    let welcome =
        chunk_with(&dist, "to start working on your app").expect("the welcome screen is a chunk of its own");
    assert!(
        read(".bloom/dist/web/index.html")
            .contains(&format!("<link rel=\"modulepreload\" href=\"/{welcome}\" data-bloom-route>"))
    );
    assert!(js.contains("import(\"./chunk-"), "the entry imports each route's screen when it is drawn");
    // A path value the screen does not take: the check says so, with its code and the fix.
    let post = app.join("app/post/[id].bloom");
    fs::create_dir_all(post.parent().unwrap()).unwrap();
    fs::write(&post, "struct PostScreen: View {\n  var body: some View { Text(\"Post\") }\n}\n").unwrap();
    let check = bloom(&app, &["check"]);
    assert!(!check.status.success());
    let said = String::from_utf8_lossy(&check.stderr);
    assert!(said.contains("B0852") && said.contains("add `let id: String` to `PostScreen`"), "{said}");
    fs::remove_dir_all(dir).unwrap();
}

#[test]
fn the_dom_table_is_the_generated_enum() {
    let dir = std::env::temp_dir().join(format!("bloom-file-routes-web-{}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    copy(&Path::new(env!("CARGO_MANIFEST_DIR")).join("../lang/tests/fixtures/file-routes"), &dir);
    let build = bloom(&dir, &["build", "web"]);
    assert!(build.status.success(), "{}", String::from_utf8_lossy(&build.stderr));
    let js = fs::read_to_string(dir.join(".bloom/dist/web/entry.js")).unwrap();
    for part in [
        "docs:\"/docs/*rest\"",
        "notFound:\"/*path\"",
        "p:\"/p/:id\"",
        "profile:\"/@:handle\"",
        "redirects:{deck:\"/\"}",
    ] {
        assert!(js.contains(part), "{part} is not in the route table");
    }
    // The web's alternative of `search` is the one drawn, in a chunk of its own, and the DOM draws `Redirect(to:)`.
    let dist = dir.join(".bloom/dist/web");
    assert!(all_js(&dist).contains("Search the web"), "the web alternative was not chosen");
    assert!(!js.contains("Search the web"), "a screen that is not at the address is not in the entry");
    assert!(all_js(&dist).contains("bl-redirect"));
    fs::remove_dir_all(dir).unwrap();
}

/// Each chunk of the build loaded alone, as the first file a page runs after the entry (a route opened first, a lazy view, an idle
/// preload), in a fresh browser realm (jsdom): every chunk it needs it imports, and nothing it reads at load is another chunk's to have
/// set up first. A chunk that leans on another's having run (a compiler temp, a registry, an import cycle between chunks) throws here.
const RUN_ALONE: &str = r#"
const [modules, dist, chunk] = process.argv.slice(2);
const { createRequire } = await import('node:module');
const { pathToFileURL } = await import('node:url');
const { JSDOM } = createRequire(`${modules}/`)('jsdom');
const dom = new JSDOM('<!doctype html><html><head></head><body><div id="root"></div></body></html>', { url: 'https://shop.example/', pretendToBeVisual: true });
for (const key of Object.getOwnPropertyNames(dom.window)) if (!(key in globalThis)) globalThis[key] = dom.window[key];
globalThis.window = globalThis;
globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
for (const name of ['IntersectionObserver', 'ResizeObserver']) globalThis[name] ??= class { observe() {} unobserve() {} disconnect() {} };
try {
  await import(pathToFileURL(`${dist}/${chunk}`).href);
} catch (error) {
  console.error(`${chunk}: ${error?.stack ?? error}`);
  process.exit(1);
}
process.exit(0);
"#;

#[test]
fn each_route_s_page_asks_for_its_chunks_and_every_chunk_runs_alone() {
    let dir = std::env::temp_dir().join(format!("bloom-file-routes-chunks-{}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    copy(&Path::new(env!("CARGO_MANIFEST_DIR")).join("../lang/tests/fixtures/file-routes"), &dir);
    let build = bloom(&dir, &["build", "web"]);
    assert!(build.status.success(), "{}", String::from_utf8_lossy(&build.stderr));
    let dist = dir.join(".bloom/dist/web");
    // The root route's chunks are the page's, marked for the Worker; the post's are the Worker's to name on its page, and every route's are
    // in the file the runtime reads before an address is opened.
    let page = fs::read_to_string(dist.join("index.html")).unwrap();
    let home = chunk_with(&dist, "guides").expect("the home screen is a chunk of its own");
    assert!(
        page.contains(&format!("<link rel=\"modulepreload\" href=\"/{home}\" data-bloom-route>")),
        "{page}"
    );
    let worker = fs::read_to_string(dir.join(".bloom/dist/web-worker/index.js")).unwrap();
    assert!(worker.contains("[\"/p/:id\",[\"/chunk-"), "{}", &worker[worker.len().saturating_sub(800)..]);
    let manifest = fs::read_dir(&dist)
        .unwrap()
        .flatten()
        .map(|e| e.file_name().to_string_lossy().into_owned())
        .find(|name| name.starts_with("route-chunks.") && name.ends_with(".json"))
        .expect("the routes' chunks are a file of the build");
    assert!(page.contains(&format!("<meta name=\"bloom-route-chunks\" content=\"/{manifest}\">")), "{page}");
    assert!(fs::read_to_string(dist.join(&manifest)).unwrap().contains("\"p\":[\"chunk-"));
    // Every chunk, alone.
    let modules = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../node_modules");
    assert!(modules.join("jsdom").is_dir(), "bun install at the repository's root (jsdom)");
    let script = dir.join("run-alone.mjs");
    fs::write(&script, RUN_ALONE).unwrap();
    let mut chunks = 0;
    for entry in fs::read_dir(&dist).unwrap().flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        if !(name.starts_with("chunk-") && name.ends_with(".js")) {
            continue;
        }
        chunks += 1;
        let run = Command::new(std::env::var("BLOOM_BUN").unwrap_or_else(|_| "bun".into()))
            .arg(&script)
            .arg(&modules)
            .arg(&dist)
            .arg(&name)
            .output()
            .unwrap();
        assert!(run.status.success(), "{name} does not run alone: {}", String::from_utf8_lossy(&run.stderr));
    }
    assert!(chunks > 3, "the routes are chunks of their own");
    fs::remove_dir_all(dir).unwrap();
}

/// A routed build's strings, split by the chunks that show them: the first load's file has the shell's strings and a key no chunk names,
/// each screen's string is in its chunk's part, which that chunk waits for before it runs, and the page's head says where the parts are
/// (and asks for the root screen's with the page).
#[test]
fn a_route_s_strings_come_with_its_chunk() {
    let dir = std::env::temp_dir().join(format!("bloom-file-routes-strings-{}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    copy(&Path::new(env!("CARGO_MANIFEST_DIR")).join("../lang/tests/fixtures/file-routes"), &dir);
    let strings = dir.join("Resources/Localizable");
    fs::create_dir_all(&strings).unwrap();
    fs::write(
        strings.join("en.json"),
        r#"{"home.welcome": "Welcome home", "settings.heading": "Your settings", "server.status": "From the server"}"#,
    )
    .unwrap();
    fs::write(
        strings.join("es.json"),
        r#"{"home.welcome": "Bienvenida", "settings.heading": "Tus ajustes", "server.status": "Del servidor"}"#,
    )
    .unwrap();
    let app = dir.join("Sources/Shop/app");
    let home = fs::read_to_string(app.join("index.bloom")).unwrap();
    fs::write(
        app.join("index.bloom"),
        home.replacen("Text(\"Home\")", "Text(String(localized: \"home.welcome\"))", 1),
    )
    .unwrap();
    fs::write(
        app.join("settings.bloom"),
        "struct SettingsScreen: View {\n  var body: some View {\n    Text(String(localized: \"settings.heading\"))\n  }\n}\n",
    )
    .unwrap();
    let build = bloom(&dir, &["build", "web"]);
    assert!(build.status.success(), "{}", String::from_utf8_lossy(&build.stderr));
    let dist = dir.join(".bloom/dist/web");
    let first = |locale: &str| {
        let name = fs::read_dir(dist.join("locales"))
            .unwrap()
            .flatten()
            .map(|e| e.file_name().to_string_lossy().into_owned())
            .find(|n| n.starts_with(&format!("{locale}.")) && n.ends_with(".json"))
            .unwrap_or_else(|| panic!("no first-load strings of {locale}"));
        fs::read_to_string(dist.join("locales").join(name)).unwrap()
    };
    let en = first("en");
    assert!(en.contains("From the server") && en.contains("\"bloom.back\""), "{en}");
    assert!(!en.contains("Your settings") && !en.contains("Welcome home"), "{en}");
    // The settings screen's chunk waits for its strings, which are a part of their own in each locale.
    let settings = chunk_with(&dist, "settings.heading").expect("the settings screen is a chunk of its own");
    let code = fs::read_to_string(dist.join(&settings)).unwrap();
    let stem = settings.trim_start_matches("chunk-").trim_end_matches(".js");
    assert!(code.starts_with(&format!("await globalThis.__bloomStrings?.(\"{stem}\");\n")), "{code}");
    let page = fs::read_to_string(dist.join("index.html")).unwrap();
    let folder = page
        .split("\"d\":\"")
        .nth(1)
        .and_then(|r| r.split('"').next())
        .expect("the head names the parts' folder");
    assert!(page.contains(&format!("\"{stem}\"")), "the head lists the chunk with strings");
    let part = |locale: &str| {
        fs::read_to_string(dist.join(folder).join(locale).join(format!("{stem}.json"))).unwrap()
    };
    assert_eq!(part("en"), r#"{"settings.heading":"Your settings"}"#);
    assert_eq!(part("es"), r#"{"settings.heading":"Tus ajustes"}"#);
    // The root screen's strings are its chunk's, asked for by the head with the page (`data-bloom-route`).
    let home = chunk_with(&dist, "home.welcome").expect("the home screen is a chunk of its own");
    let home_stem = home.trim_start_matches("chunk-").trim_end_matches(".js");
    assert!(page.contains(&format!("href=\"/{home}\" data-bloom-route")), "{page}");
    let home_part =
        fs::read_to_string(dist.join(folder).join("en").join(format!("{home_stem}.json"))).unwrap();
    assert_eq!(home_part, r#"{"home.welcome":"Welcome home"}"#);
    assert!(
        page.contains("querySelectorAll('link[data-bloom-route]')"),
        "the head asks for the route's parts"
    );
    // The shell's chunks wait for nothing.
    let entry = fs::read_to_string(dist.join("entry.js")).unwrap();
    assert!(!entry.contains("__bloomStrings?.("), "the entry waits for no part");
    fs::remove_dir_all(dir).unwrap();
}
