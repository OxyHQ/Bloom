//! A newly scaffolded package runs its tests without installing a JavaScript host.
use std::{
    fs,
    path::Path,
    process::{Command, Output},
};

fn bloom(dir: &Path, args: &[&str]) -> Output {
    Command::new(env!("CARGO_BIN_EXE_bloom")).args(args).current_dir(dir).output().unwrap()
}

fn log(output: &Output) -> String {
    format!("{}{}", String::from_utf8_lossy(&output.stdout), String::from_utf8_lossy(&output.stderr))
}

#[test]
fn scaffold_runs_filtered_tests_and_reports_failures_without_installing_a_host() {
    if Command::new("bun").arg("--version").output().is_err() {
        eprintln!("Bun is unavailable; skipping the standalone runner integration");
        return;
    }
    let root = std::env::temp_dir().join(format!("bloom-standalone-tests-{}", std::process::id()));
    fs::create_dir_all(&root).unwrap();
    let new = bloom(&root, &["new", "Notes"]);
    assert!(new.status.success(), "{}", log(&new));
    let app = root.join("Notes");
    let original = bloom(&app, &["test"]);
    assert!(original.status.success() && log(&original).contains("1 pass"), "{}", log(&original));

    let tests = app.join("Tests/NotesKitTests/MoreTests.bloom");
    fs::write(&tests, "import NotesKit\n\ntest(\"a failing assertion\") {\n  #expect(greeting(name: \"Ada\") == \"Bye\")\n}\n").unwrap();
    let filtered = bloom(&app, &["test", "greet"]);
    assert!(filtered.status.success() && log(&filtered).contains("1 pass"), "{}", log(&filtered));

    let failing = bloom(&app, &["test"]);
    let report = log(&failing);
    assert!(
        !failing.status.success()
            && report.contains("Hello, Ada!")
            && report.contains("Bye")
            && report.contains("1 fail"),
        "{report}"
    );
    assert!(!app.join("node_modules").exists());
    assert!(!app.join(".bloom/build").exists());
    fs::remove_dir_all(&root).unwrap();
}
