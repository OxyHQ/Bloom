//! One source for the top toolbar's fill, edge and dock on Android (ADR 0020): the screen's top chrome stack (`ChromeStack.kt`, its
//! derivation, and `ChromeStackLive.kt`, the live stack). The copies it replaced each decided again: `ScreenScroll.docked()` from the first
//! list composed (`SpeakForScreen`: a kept tab behind the one in front went on speaking for the screen), the list's own dock ramp (opaque at
//! rest under a strip at the toolbar's foot, opaque again with the strip folded), and the floating line's own geometry (`floatingLineTop`).
//! A runtime file that computes one of them again fails here.

use std::path::{Path, PathBuf};

/// The stack's own files.
const STACK: &[&str] = &["ChromeStack.kt", "ChromeStackLive.kt"];

/// What only the stack may do, and what it was.
const STACK_ONLY: &[(&str, &str)] = &[
    ("docked()", "a dock read from a list of its own"),
    ("SpeakForScreen", "the first list composed claiming the screen"),
    ("ScreenScroll", "the screen's scroll and dock beside the stack"),
    ("class PullStretch", "a pull's stretch drawn by the toolbar alone"),
    ("LocalPullStretch", "a pull's stretch drawn by the toolbar alone"),
    ("floatingLineTop", "the floating line's own geometry"),
    ("chromeStackState(", "the derivation, called past the stack"),
    ("STACK_RAMP", "the stack's ramp, run again"),
    ("memberDraws(", "which member is live, decided again"),
    ("(ramp - ", "a dock ramp run from a row's place"),
];

fn kotlin_files(dir: &Path, out: &mut Vec<PathBuf>) {
    for entry in std::fs::read_dir(dir).unwrap() {
        let path = entry.unwrap().path();
        if path.is_dir() {
            kotlin_files(&path, out);
        } else if path.extension().is_some_and(|e| e == "kt") {
            out.push(path);
        }
    }
}

#[test]
fn only_the_stack_computes_the_dock() {
    let runtime = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/android");
    let mut files = Vec::new();
    kotlin_files(&runtime, &mut files);
    for name in STACK {
        assert!(files.iter().any(|f| f.ends_with(name)), "the runtime has no {name}");
    }
    let mut found = Vec::new();
    for file in &files {
        if file.file_name().is_some_and(|n| STACK.iter().any(|s| n == *s)) {
            continue;
        }
        let text = std::fs::read_to_string(file).unwrap();
        for (number, line) in text.lines().enumerate() {
            let code = line.split("//").next().unwrap_or("");
            if code.trim_start().starts_with('*') {
                continue;
            }
            for (pattern, what) in STACK_ONLY {
                if code.contains(pattern) {
                    found.push(format!(
                        "{}:{}: `{pattern}` ({what}) belongs to the screen's top chrome stack: read `LocalChromeStack`'s state",
                        file.strip_prefix(&runtime).unwrap_or(file).display(),
                        number + 1
                    ));
                }
            }
        }
    }
    assert!(found.is_empty(), "\n{}", found.join("\n"));
}

/// Every scroller that can be the screen's page joins the stack; none claims the screen by itself.
#[test]
fn the_scrollers_join_the_stack() {
    let views = std::fs::read_to_string(
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/android/so/oxy/bloom/ui/Views.kt"),
    )
    .unwrap();
    assert_eq!(
        views.matches("rememberStackSource(offset)").count(),
        3,
        "ScrollArea, ScrollView and the lazy list"
    );
    assert!(views.contains("FloatingOverList(floatingContent, state, source)"));
    let floating = views.split("private fun FloatingOverList(").nth(1).unwrap();
    let floating = floating.split("\n}\n").next().unwrap();
    assert!(
        floating.contains("stackState(stack, source, this).line"),
        "the pill hangs at the stack's line: {floating}"
    );
}
