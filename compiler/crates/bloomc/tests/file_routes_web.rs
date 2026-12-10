//! File routes (ADR 0010) through `bloom`: a new app starts on them (a welcome `index`, `+not-found`, `_layout`), the DOM's route table is the
//! generated enum's (catch-all and redirect included), and a mistake in the folder fails the check with its code.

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
            .contains(&format!("<link rel=\"modulepreload\" href=\"/{welcome}\">"))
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
