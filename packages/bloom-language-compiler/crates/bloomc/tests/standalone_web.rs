//! A new app's normal build must run in an empty directory without installing a host.
use std::fs;
use std::path::Path;
use std::process::{Command, Output};

fn bloom(dir: &Path, args: &[&str]) -> Output {
    Command::new(env!("CARGO_BIN_EXE_bloom")).current_dir(dir).args(args).output().unwrap()
}

#[test]
fn standalone_app_builds_a_dom_entry_point_without_installing_a_host() {
    let dir = std::env::temp_dir().join(format!("bloom-default-web-{}", std::process::id()));
    fs::create_dir_all(&dir).unwrap();
    let app = dir.join("OxyStarter");
    if app.exists() {
        fs::remove_dir_all(&app).unwrap();
    }
    let new = bloom(&dir, &["new", "OxyStarter"]);
    assert!(new.status.success(), "{}", String::from_utf8_lossy(&new.stderr));
    let build = bloom(&app, &["build", "web"]);
    assert!(build.status.success(), "{}", String::from_utf8_lossy(&build.stderr));
    let dist = app.join(".bloom/dist/web");
    assert!(fs::read_to_string(dist.join("index.html")).unwrap().contains("entry.js"));
    let js = fs::read_to_string(dist.join("entry.js")).unwrap();
    assert!(js.contains("OxyStarter"));
    for path in ["node_modules", "package.json", ".bloom/build/package.json", ".bloom/build/node_modules"] {
        assert!(!app.join(path).exists(), "{path} leaked into the standalone build");
    }
    let invalid = bloom(&app, &["build", "web", "--with-expo", "--renderer", "dom"]);
    assert!(!invalid.status.success());
    assert!(String::from_utf8_lossy(&invalid.stderr).contains("cannot be combined"));
    fs::remove_dir_all(dir).unwrap();
}
