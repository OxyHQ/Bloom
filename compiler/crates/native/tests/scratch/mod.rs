//! A fixture package copied under Cargo's temporary directory for one test: loading a package writes its `.bloom/` (the
//! standard library, the generated routes) beside it, and that belongs in `target/`, not in the fixture.

use std::path::{Path, PathBuf};

/// `tests/<name>` (its `.bloom/` aside; `name` may climb out to another crate's fixture), copied to a directory of its own
/// under `target/`.
pub fn fixture(name: &str) -> PathBuf {
    static NEXT: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);
    let next = NEXT.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    let from = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests").join(name);
    let to = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("fixtures").join(format!(
        "{}-{}-{next}",
        name.rsplit('/').next().unwrap_or(name),
        std::process::id()
    ));
    let _ = std::fs::remove_dir_all(&to);
    copy(&from, &to);
    to
}

fn copy(from: &Path, to: &Path) {
    std::fs::create_dir_all(to).expect("the fixture's copy");
    for entry in std::fs::read_dir(from).expect("the fixture").flatten() {
        if entry.file_name() == ".bloom" {
            continue;
        }
        let target = to.join(entry.file_name());
        if entry.path().is_dir() {
            copy(&entry.path(), &target);
        } else {
            std::fs::copy(entry.path(), target).expect("a fixture file");
        }
    }
}
