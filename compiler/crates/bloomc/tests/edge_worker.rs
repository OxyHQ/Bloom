//! The Worker of a web build (ADR 0013): `bloom build web` writes `.bloom/dist/web-worker/index.js` beside the assets,
//! with bloom.json's `web` (the document origin, the redirects) and the app's routes written in; the not-found route is
//! none of them, an Optional value's segment is optional, and a mistake in `web` fails the build naming it.
//! What the Worker answers is `compiler/test/edge-worker.test.mjs`'s.

use std::fs;
use std::path::Path;
use std::process::{Command, Output};

fn bloom(dir: &Path, args: &[&str]) -> Output {
    Command::new(env!("CARGO_BIN_EXE_bloom")).current_dir(dir).args(args).output().unwrap()
}

#[test]
fn the_web_build_writes_the_apps_worker() {
    let dir = std::env::temp_dir().join(format!("bloom-edge-worker-{}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    let new = bloom(&dir, &["new", "Garden"]);
    assert!(new.status.success(), "{}", String::from_utf8_lossy(&new.stderr));
    let app = dir.join("Garden");
    let manifest = fs::read_to_string(app.join("bloom.json")).unwrap();
    let web = r#"{
  "web": {
    "documents": { "origin": "https://api.garden.example", "host": "garden.example" },
    "redirects": { "/post/[id]": "/p/[id]", "/old": "/" },
  },"#;
    fs::write(app.join("bloom.json"), manifest.replacen('{', web, 1)).unwrap();
    for (file, source) in [
        (
            "app/p/[id].bloom",
            "struct PostScreen: View {\n  let id: String\n  var body: some View { Text(id) }\n}\n",
        ),
        (
            "app/search/[[query]].bloom",
            "struct SearchScreen: View {\n  let query: String?\n  var body: some View { Text(query ?? \"\") }\n}\n",
        ),
    ] {
        let path = app.join(file);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, source).unwrap();
    }

    let build = bloom(&app, &["build", "web"]);
    assert!(build.status.success(), "{}", String::from_utf8_lossy(&build.stderr));
    assert!(!app.join(".bloom/dist/web/web-worker").exists(), "the Worker is not an asset");
    let worker = fs::read_to_string(app.join(".bloom/dist/web-worker/index.js")).expect("the Worker");
    let last = worker.trim_end().lines().last().unwrap();
    assert!(last.starts_with("export default createWorker({"), "{last}");
    for part in [
        r#""documents":{"host":"garden.example","origin":"https://api.garden.example"}"#,
        r#""redirects":[["/post/[id]","/p/[id]"],["/old","/"]]"#,
        r#""/p/:id""#,
        r#""/search/:query?""#,
        r#""/""#,
    ] {
        assert!(last.contains(part), "{part} is not in {last}");
    }
    assert!(!last.contains("/*path"), "the not-found route answers no address: {last}");
    assert!(!worker.contains("bloom:test-only"));

    // A redirect that names a value its address has not: the build says which.
    let manifest = fs::read_to_string(app.join("bloom.json")).unwrap();
    fs::write(app.join("bloom.json"), manifest.replace("\"/old\": \"/\"", "\"/old\": \"/p/[id]\"")).unwrap();
    let build = bloom(&app, &["build", "web"]);
    assert!(!build.status.success());
    let said = String::from_utf8_lossy(&build.stderr);
    assert!(said.contains("names `id`, which `/old` has not"), "{said}");
    fs::remove_dir_all(dir).unwrap();
}
