//! Fixtures, copied: loading a package writes its standard library cache into it.

#![allow(dead_code)]

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};

pub fn compiler_dir() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../..")
}

fn copy_dir(from: &Path, to: &Path) {
    std::fs::create_dir_all(to).unwrap();
    for e in std::fs::read_dir(from).unwrap().flatten() {
        let name = e.file_name();
        if name == ".bloom" {
            continue;
        }
        let p = e.path();
        if p.is_dir() {
            copy_dir(&p, &to.join(&name));
        } else {
            std::fs::copy(&p, to.join(&name)).unwrap();
        }
    }
}

static COUNTER: AtomicUsize = AtomicUsize::new(0);

/// A fresh copy of the package at `rel` (from the compiler's directory).
pub fn copy(rel: &str) -> PathBuf {
    let n = COUNTER.fetch_add(1, Ordering::SeqCst);
    let name = rel.replace('/', "_");
    let to = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR"))
        .join(format!("bloom-ir-{}-{n}-{name}", std::process::id()));
    let _ = std::fs::remove_dir_all(&to);
    copy_dir(&compiler_dir().join(rel), &to);
    to
}

pub fn load(dir: &Path) -> bloom_ir::program::Program {
    match bloom_ir::program::load(dir, bloom_lang::Platform::Android) {
        Ok(p) => p,
        Err(errors) => panic!("{}", errors.iter().map(|e| e.to_string()).collect::<Vec<_>>().join("\n")),
    }
}

/// Replaces `from` with `to` in the package's file `rel`, once.
pub fn edit(dir: &Path, rel: &str, from: &str, to: &str) {
    let path = dir.join(rel);
    let text = std::fs::read_to_string(&path).unwrap();
    assert!(text.contains(from), "{rel} has no `{from}`");
    std::fs::write(&path, text.replacen(from, to, 1)).unwrap();
}

pub const CORPORA: &[&str] = &[
    "crates/ir/tests/fixtures/VMBench",
    "crates/ir/tests/fixtures/Shop",
    "../examples/Demo",
    "../examples/Mention",
    "../examples/MentionPort",
];
