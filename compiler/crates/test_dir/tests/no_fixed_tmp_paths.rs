//! Guard: no test writes a fixed path under `CARGO_TARGET_TMPDIR`. Every `env!("CARGO_TARGET_TMPDIR")`
//! in the compiler's crates is the first argument of `bloom_test_dir::run_dir(…)`, the test run's own
//! directory, or of `bloom_test_dir::publish(…)`, which replaces what a later step reads whole. Why: a fixed path races every other run of the test on a shared target directory or a
//! CI machine running jobs side by side (see `src/lib.rs`).

use std::fs;
use std::path::{Path, PathBuf};

const NEEDLE: &str = "env!(\"CARGO_TARGET_TMPDIR\")";

fn rust_files(dir: &Path, out: &mut Vec<PathBuf>) {
    let Ok(entries) = fs::read_dir(dir) else { return };
    for entry in entries.flatten() {
        let path = entry.path();
        let name = entry.file_name();
        if path.is_dir() {
            if name != "target" && name != "node_modules" && name != ".bloom" {
                rust_files(&path, out);
            }
        } else if path.extension().is_some_and(|e| e == "rs") {
            out.push(path);
        }
    }
}

/// The offending lines of `source`: each `env!("CARGO_TARGET_TMPDIR")` not passed straight to `run_dir(` or `publish(`.
fn fixed_paths(source: &str) -> Vec<usize> {
    let mut lines = Vec::new();
    for (at, _) in source.match_indices(NEEDLE) {
        let before = source[..at].trim_end();
        if !before.ends_with("run_dir(") && !before.ends_with("publish(") {
            lines.push(source[..at].matches('\n').count() + 1);
        }
    }
    lines
}

#[test]
fn every_test_writes_under_its_run_directory() {
    let crates = Path::new(env!("CARGO_MANIFEST_DIR")).parent().unwrap();
    let own = Path::new(env!("CARGO_MANIFEST_DIR"));
    let mut files = Vec::new();
    rust_files(crates, &mut files);
    assert!(files.len() > 100, "the compiler's sources were not found under {}", crates.display());
    let mut offenders = Vec::new();
    for file in files.iter().filter(|f| !f.starts_with(own)) {
        let Ok(source) = fs::read_to_string(file) else { continue };
        for line in fixed_paths(&source) {
            offenders.push(format!("{}:{line}", file.strip_prefix(crates).unwrap_or(file).display()));
        }
    }
    assert!(
        offenders.is_empty(),
        "these write under CARGO_TARGET_TMPDIR at a fixed path, which races any other run of the test (a shared \
         CARGO_TARGET_DIR, CI jobs side by side); use `bloom_test_dir::run_dir(env!(\"CARGO_TARGET_TMPDIR\"))` \
         instead of `Path::new(env!(\"CARGO_TARGET_TMPDIR\"))`:\n{}",
        offenders.join("\n")
    );
}

#[test]
fn the_guard_tells_a_fixed_path_from_the_run_directory() {
    assert_eq!(fixed_paths("let a = Path::new(env!(\"CARGO_TARGET_TMPDIR\")).join(\"x\");"), vec![1]);
    assert_eq!(
        fixed_paths("let a = bloom_test_dir::run_dir(env!(\"CARGO_TARGET_TMPDIR\")).join(\"x\");"),
        vec![]
    );
    assert_eq!(fixed_paths("let a = run_dir(\n    env!(\"CARGO_TARGET_TMPDIR\"),\n);"), vec![]);
    assert_eq!(fixed_paths("bloom_test_dir::publish(env!(\"CARGO_TARGET_TMPDIR\"), \"x\", &dir);"), vec![]);
}

#[test]
fn a_run_directory_is_this_process_own_and_lasts() {
    let tmp = env!("CARGO_TARGET_TMPDIR");
    let dir = bloom_test_dir::run_dir(tmp);
    assert!(dir.starts_with(Path::new(tmp).join("runs")));
    assert!(dir.file_name().unwrap().to_string_lossy().starts_with(&format!("{}-", std::process::id())));
    assert_eq!(dir, bloom_test_dir::run_dir(tmp), "one directory per process");
    assert!(dir.is_dir());
}

#[test]
fn a_published_directory_replaces_the_last_one_whole() {
    let tmp = env!("CARGO_TARGET_TMPDIR");
    let from = bloom_test_dir::run_dir(tmp).join("to-publish");
    for (file, text) in [("a.ts", "one"), ("b.ts", "two")] {
        fs::create_dir_all(&from).unwrap();
        fs::write(from.join(file), text).unwrap();
    }
    let published = bloom_test_dir::publish(tmp, "guard-published", &from);
    assert_eq!(fs::read_to_string(published.join("b.ts")).unwrap(), "two");
    fs::remove_file(from.join("b.ts")).unwrap();
    fs::write(from.join("a.ts"), "three").unwrap();
    let published = bloom_test_dir::publish(tmp, "guard-published", &from);
    assert_eq!(fs::read_to_string(published.join("a.ts")).unwrap(), "three");
    assert!(!published.join("b.ts").exists(), "the last run's files are gone with it");
    fs::remove_dir_all(published).unwrap();
}
