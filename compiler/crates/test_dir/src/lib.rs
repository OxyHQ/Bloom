//! Where an integration test writes its files: a directory of this test run's own under Cargo's
//! `CARGO_TARGET_TMPDIR`, never a fixed path there; what a later step reads is [`publish`]ed whole.
//!
//! Why: the machines share one `CARGO_TARGET_DIR` between worktrees (one `target/` per worktree
//! filled the disk), and CI runs jobs side by side. A test that wrote `<tmp>/stdlib/<name>`
//! raced every other run of it: one branch's fixture was compiled with another branch's files
//! (`no such method`, `Expected 12 arguments, but got 11` in a pre-push of Bloom#2088 that passes
//! alone). The guard in `tests/no_fixed_tmp_paths.rs` fails a test that writes under
//! `CARGO_TARGET_TMPDIR` without going through [`run_dir`].

use std::fs::{self, File};
use std::path::{Path, PathBuf};
use std::sync::OnceLock;
use std::time::{SystemTime, UNIX_EPOCH};

/// The lock file each run holds for as long as its process lives.
const LOCK: &str = ".run.lock";

/// This test process's own directory under `target_tmpdir` (pass `env!("CARGO_TARGET_TMPDIR")`):
/// `<target_tmpdir>/runs/<pid>-<nanos>`, made once per process. Tests join their own names to it as
/// they did to `CARGO_TARGET_TMPDIR`.
///
/// It is cleaned up when the next run starts: the run holds a lock on a file in it until its process
/// ends, and a run's first call removes every sibling whose lock nobody holds (a finished run's).
pub fn run_dir(target_tmpdir: &str) -> &'static Path {
    static DIR: OnceLock<(PathBuf, File)> = OnceLock::new();
    let (dir, _held) = DIR.get_or_init(|| {
        let runs = Path::new(target_tmpdir).join("runs");
        fs::create_dir_all(&runs).expect("the test runs' directory");
        let nanos = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0);
        let dir = runs.join(format!("{}-{nanos}", std::process::id()));
        fs::create_dir_all(&dir).expect("this test run's directory");
        let lock = File::create(dir.join(LOCK)).expect("this test run's lock");
        lock.lock().expect("this test run's lock");
        sweep(&runs, &dir);
        (dir, lock)
    });
    dir
}

/// Publishes `dir`, a test's output that a later step reads (the emitted standard library `tests/tsc/check-stdlib.sh`
/// type-checks), as `<target_tmpdir>/<name>`, replacing what was there whole: it is copied beside it under a name of
/// this run's own and renamed into place, so a reader never sees part of one run and part of another.
pub fn publish(target_tmpdir: &str, name: &str, dir: &Path) -> PathBuf {
    let tmp = Path::new(target_tmpdir);
    let published = tmp.join(name);
    let run = run_dir(target_tmpdir).file_name().unwrap().to_string_lossy().into_owned();
    let staged = tmp.join(format!(".{name}.{run}"));
    let _ = fs::remove_dir_all(&staged);
    copy(dir, &staged);
    let replaced = tmp.join(format!(".{name}.{run}.old"));
    // Another run may publish between the two renames: then this run's copy goes in after it.
    for _ in 0..10 {
        let _ = fs::remove_dir_all(&replaced);
        let _ = fs::rename(&published, &replaced);
        if fs::rename(&staged, &published).is_ok() {
            break;
        }
    }
    let _ = fs::remove_dir_all(&replaced);
    let _ = fs::remove_dir_all(&staged);
    published
}

fn copy(from: &Path, to: &Path) {
    fs::create_dir_all(to).expect("the published copy");
    for entry in fs::read_dir(from).expect("the directory to publish").flatten() {
        let target = to.join(entry.file_name());
        if entry.path().is_dir() {
            copy(&entry.path(), &target);
        } else {
            fs::copy(entry.path(), target).expect("the published copy");
        }
    }
}

/// Removes the runs under `runs` that ended: older than a minute (a run starting now makes its
/// directory a moment before it takes its lock) and with their lock free, or never taken.
fn sweep(runs: &Path, own: &Path) {
    let Ok(entries) = fs::read_dir(runs) else { return };
    for entry in entries.flatten() {
        let path = entry.path();
        if path == own || !path.is_dir() {
            continue;
        }
        let old = entry
            .metadata()
            .and_then(|m| m.modified())
            .ok()
            .and_then(|t| t.elapsed().ok())
            .is_some_and(|age| age.as_secs() > 60);
        if !old {
            continue;
        }
        let ended = match File::options().write(true).open(path.join(LOCK)) {
            Ok(lock) => lock.try_lock().is_ok(),
            Err(_) => true,
        };
        if ended {
            let _ = fs::remove_dir_all(&path);
        }
    }
}
