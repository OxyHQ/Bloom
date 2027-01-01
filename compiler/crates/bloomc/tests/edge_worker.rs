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
    "hostRedirects": { "www.garden.example": "garden.example" },
    "headers": { "/sdk/[...rest]": { "Access-Control-Allow-Origin": "*" } },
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
        r#""hostRedirects":[["www.garden.example","garden.example"]]"#,
        r#""headers":[["/sdk/[...rest]",[["Access-Control-Allow-Origin","*"]]]]"#,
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

/// `web.pages`: the page's scripts are bundled into the build (hashed, with what they import), its HTML is the Worker's and
/// never a file of the build, and it loads none of the app's code. A page at an address a route has fails the build.
#[test]
fn the_web_build_bundles_a_page_of_its_own_into_the_worker() {
    let dir = std::env::temp_dir().join(format!("bloom-edge-pages-{}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    let new = bloom(&dir, &["new", "Accounts"]);
    assert!(new.status.success(), "{}", String::from_utf8_lossy(&new.stderr));
    let app = dir.join("Accounts");
    let manifest = fs::read_to_string(app.join("bloom.json")).unwrap();
    let web = r#"{
  "web": {
    "pages": { "/bridge": "web/bridge.html" },
    "security": { "routes": { "/bridge": { "sensitive": true } } },
  },"#;
    fs::write(app.join("bloom.json"), manifest.replacen('{', web, 1)).unwrap();
    for (file, source) in [
        (
            "web/bridge.html",
            "<!doctype html>\n<html lang=\"en\"><head><meta charset=\"UTF-8\"><meta name=\"robots\" content=\"noindex\"><title>Oxy</title></head>\n<body><script type=\"module\" src=\"./bridge.ts\"></script></body></html>\n",
        ),
        (
            "web/bridge.ts",
            "import { answer } from './answer';\nanswer(window.location.search);\nwindow.close();\n",
        ),
        (
            "web/answer.ts",
            "export function answer(query: string): void {\n  window.opener?.postMessage({ bridgeAnswer: query }, '*');\n}\n",
        ),
    ] {
        let path = app.join(file);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, source).unwrap();
    }

    let build = bloom(&app, &["build", "web"]);
    assert!(build.status.success(), "{}", String::from_utf8_lossy(&build.stderr));
    let dist = app.join(".bloom/dist/web");
    let worker = fs::read_to_string(app.join(".bloom/dist/web-worker/index.js")).expect("the Worker");
    let last = worker.trim_end().lines().last().unwrap();
    assert!(last.contains(r#""pages":[["/bridge","<!doctype html>"#), "{last}");
    assert!(last.contains(r#"["/bridge",{"appSources":false,"sensitive":true"#), "{last}");
    // The page's module is a hashed file of the build, with what it imports and nothing of the app.
    let script = last
        .split("src=\\\"/")
        .nth(1)
        .and_then(|rest| rest.split("\\\"").next())
        .unwrap_or_else(|| panic!("the page names its script: {last}"));
    assert!(script.starts_with("chunk-") && script.ends_with(".js"), "{script}");
    let code = fs::read_to_string(dist.join(script)).expect("the page's script is a file of the build");
    assert!(code.contains("bridgeAnswer"), "{code}");
    let entry = fs::read_to_string(dist.join("entry.js")).unwrap();
    assert!(
        !code.contains("bloom-first-paint") && code.len() < entry.len(),
        "the page carries the app's code"
    );
    assert!(!last.contains("entry.js"), "the page loads the app's entry: {last}");
    // Its HTML is the Worker's alone: no file of the build answers a second address with it.
    for file in ["bridge.html", "web/bridge.html", "web/bridge.ts"] {
        assert!(!dist.join(file).exists(), "{file} is a file of the build");
    }

    // A page at an address a route of the app answers: the build says which.
    fs::write(
        app.join("app/bridge.bloom"),
        "struct BridgeScreen: View {\n  var body: some View { Text(\"b\") }\n}\n",
    )
    .unwrap();
    let build = bloom(&app, &["build", "web"]);
    assert!(!build.status.success());
    let said = String::from_utf8_lossy(&build.stderr);
    assert!(said.contains("a route of the app answers `/bridge`"), "{said}");
    fs::remove_dir_all(dir).unwrap();
}

#[test]
fn the_web_build_embeds_only_valid_public_documents_at_fixed_routes() {
    let dir = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("edge-static-documents");
    fs::create_dir_all(&dir).unwrap();
    let new = bloom(&dir, &["new", "Garden"]);
    assert!(new.status.success(), "{}", String::from_utf8_lossy(&new.stderr));
    let app = dir.join("Garden");
    let manifest = fs::read_to_string(app.join("bloom.json")).unwrap();
    let web = r#"{"web":{"staticDocuments":{"/":"web/home.json"}},"#;
    let settings = manifest.replacen('{', web, 1);
    fs::write(app.join("bloom.json"), &settings).unwrap();
    fs::create_dir_all(app.join("web")).unwrap();
    let file = app.join("web/home.json");
    let valid =
        r#"{"body":"<article>Garden notes</article>","lang":"en","structuredData":{"@type":"WebSite"}}"#;
    fs::write(&file, valid).unwrap();
    let build = bloom(&app, &["build", "web"]);
    assert!(build.status.success(), "{}", String::from_utf8_lossy(&build.stderr));
    let worker = fs::read_to_string(app.join(".bloom/dist/web-worker/index.js")).unwrap();
    assert!(worker.contains(&format!(r#""staticDocuments":[["/",{valid}]]"#)));
    assert!(!app.join(".bloom/dist/web/web/home.json").exists());
    let refused = |why: &str| {
        let build = bloom(&app, &["build", "web"]);
        let said = String::from_utf8_lossy(&build.stderr);
        assert!(
            !build.status.success() && said.contains("web.staticDocuments") && said.contains(why),
            "{said}"
        );
    };
    fs::write(app.join("bloom.json"), settings.replace("\"/\"", "\"/missing\"")).unwrap();
    refused("no fixed app route");
    fs::write(app.join("bloom.json"), settings).unwrap();
    for (body, why) in [
        ("{}", "needs body"),
        (r#"{"body":5}"#, "body"),
        (r#"{"head":"unsafe"}"#, "head"),
        (r#"{"lang":"en us"}"#, "lang"),
        (r#"{"structuredData":["text"]}"#, "structuredData"),
    ] {
        fs::write(&file, body).unwrap();
        refused(why);
    }
    fs::remove_file(&file).unwrap();
    refused("home.json");
    #[cfg(unix)]
    {
        fs::write(dir.join("outside.json"), valid).unwrap();
        std::os::unix::fs::symlink(dir.join("outside.json"), &file).unwrap();
        refused("in the package");
    }
}
