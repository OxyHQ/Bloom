//! `bloom check` in a package whose modules are declared beside their files
//! (`.modules(in: "Sources")`, `Sources/<Name>/Module.bloom`): the modules are the package's
//! targets, a `Module.bloom` is never checked as a module source, and its mistakes are reported
//! in it.

use std::path::{Path, PathBuf};
use std::process::{Command, Output};

fn package(name: &str, files: &[(&str, &str)]) -> PathBuf {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("check-module-manifests").join(name);
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in files {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }
    root
}

fn check(root: &Path) -> Output {
    Command::new(env!("CARGO_BIN_EXE_bloom")).arg("check").current_dir(root).output().expect("bloom runs")
}

const MANIFEST: &str = r#"let package = Package(
  name: "Demo",
  targets: [
    .app("Demo", path: "App", dependencies: .everyModule),
    .modules(in: "Sources"),
  ]
)
"#;

fn files(posts_manifest: &str) -> Vec<(&str, &str)> {
    vec![
        ("Package.bloom", MANIFEST),
        ("Sources/Posts/Module.bloom", posts_manifest),
        ("Sources/Posts/Post.bloom", "public struct Post {\n  public let title: String\n}\n"),
        (
            "App/Shown.bloom",
            "import Posts\n\npublic func shown() -> String {\n  Post(title: \"a\").title\n}\n",
        ),
    ]
}

#[test]
fn a_package_of_module_manifests_checks() {
    let root = package("checks", &files("let module = Module()\n"));
    let run = check(&root);
    let err = String::from_utf8_lossy(&run.stderr);
    assert!(run.status.success(), "{err}{}", String::from_utf8_lossy(&run.stdout));
    assert!(!err.contains("Module.bloom"), "{err}");
}

#[test]
fn a_module_manifests_mistake_is_reported_in_it() {
    let root = package("mistake", &files("let module = Module(dependencies: [\"Missing\"])\n"));
    let run = check(&root);
    let err = String::from_utf8_lossy(&run.stderr);
    assert!(!run.status.success(), "{err}");
    assert!(err.contains("error[B0816]: no target or package `Missing`"), "{err}");
    assert!(err.contains("Sources/Posts/Module.bloom:1:"), "{err}");
}
