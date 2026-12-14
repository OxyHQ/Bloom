use bloom_lang::{Options, Platform, compile};
use std::{
    fs,
    path::{Path, PathBuf},
};

/// The package at `package` (relative to this crate) copied under `target/`, and its file `file`: compiling a file of a
/// package writes the package's `.bloom/` beside it, which belongs in `target/`, not in the fixture.
fn fixture(package: &str, file: &str) -> PathBuf {
    fn copy(from: &Path, to: &Path) {
        fs::create_dir_all(to).unwrap();
        for entry in fs::read_dir(from).unwrap().flatten() {
            if entry.file_name() == ".bloom" {
                continue;
            }
            if entry.path().is_dir() {
                copy(&entry.path(), &to.join(entry.file_name()));
            } else {
                fs::copy(entry.path(), to.join(entry.file_name())).unwrap();
            }
        }
    }
    let from = Path::new(env!("CARGO_MANIFEST_DIR")).join(package);
    let name = package.rsplit('/').next().unwrap_or(package);
    let to =
        bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join(format!("{name}-{}", std::process::id()));
    let _ = fs::remove_dir_all(&to);
    copy(&from, &to);
    to.join(file)
}

#[test]
fn inline_search_and_the_optional_leading_control_reach_both_web_hosts() {
    let fixture = fixture("../native/tests/top-toolbar-search", "Sources/Screen/Find.bloom");
    let source = fs::read_to_string(&fixture).unwrap();
    {
        let opts = Options { platform: Some(Platform::Web), ..Options::default() };
        let compiled = compile(&source, &fixture.to_string_lossy(), &opts);
        assert!(compiled.diagnostics.is_empty(), "{:?}", compiled.diagnostics);
        for name in ["Search(", "toolbarLeading", "search", "collapsible", "Find"] {
            assert!(compiled.code.contains(name), "missing {name}: {}", compiled.code);
        }
    }
}

#[test]
fn a_bound_bottom_bar_uses_its_own_action_slot_for_each_destination() {
    let fixture = fixture("tests/fixtures/chrome/fab", "Sources/Screen/ContextBar.bloom");
    let source = fs::read_to_string(&fixture).unwrap();
    {
        let opts = Options { platform: Some(Platform::Web), ..Options::default() };
        let compiled = compile(&source, &fixture.to_string_lossy(), &opts);
        assert!(compiled.diagnostics.is_empty(), "{:?}", compiled.diagnostics);
        for node in ["BottomBar(", "selection", "action", "Create", "Mark read", "markRead()", "create()"] {
            assert!(compiled.code.contains(node), "missing {node}: {}", compiled.code);
        }
        assert_eq!(compiled.code.matches("BottomBar(").count(), 1);
    }
}
