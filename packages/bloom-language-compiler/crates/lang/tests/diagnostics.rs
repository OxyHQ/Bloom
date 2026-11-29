//! Diagnostics at Rust and Swift quality (main's priority 3): every error and warning says how to
//! fix it, a `help` line, and a fix-it where one is certain. This gate counts the diagnostics built
//! without a `.help(…)` in the compiler's source and fails when the count grows: a new diagnostic
//! comes with its help. Lower `WITHOUT_HELP` as help lines are added; it never rises.

use std::path::Path;

/// The diagnostics built without a help line, counted when this gate was written (2026-11-29).
const WITHOUT_HELP: usize = 19;

/// The `Diagnostic::error(…)` / `::warning(…)` builders of `source` that never call `.help(`
/// before the statement that builds them ends.
fn without_help(source: &str) -> usize {
    let mut count = 0;
    let mut rest = source;
    while let Some(at) =
        rest.find("Diagnostic::error(").into_iter().chain(rest.find("Diagnostic::warning(")).min()
    {
        let tail = &rest[at..];
        // The builder chain: up to its statement's end (`;`) or the argument list it is in (`),`).
        let end = [tail.find(");\n"), tail.find("),\n")].into_iter().flatten().min().unwrap_or(tail.len());
        let mut cut = (end + 200).min(tail.len());
        while !tail.is_char_boundary(cut) {
            cut += 1;
        }
        let chain = &tail[..cut];
        let quoted = chain.contains("\"B0");
        if quoted && !chain.contains(".help(") && !chain.contains("maybe_help(") {
            count += 1;
        }
        rest = &tail[20..];
    }
    count
}

#[test]
fn every_new_diagnostic_says_how_to_fix_it() {
    let src = Path::new(env!("CARGO_MANIFEST_DIR")).join("src");
    let mut total = 0;
    let mut files = vec![src.clone(), src.join("check")];
    while let Some(dir) = files.pop() {
        for entry in std::fs::read_dir(&dir).unwrap().flatten() {
            let path = entry.path();
            if path.extension().is_some_and(|e| e == "rs") {
                total += without_help(&std::fs::read_to_string(&path).unwrap());
            }
        }
    }
    assert!(
        total <= WITHOUT_HELP,
        "{total} diagnostics are built without a `.help(…)`, more than {WITHOUT_HELP}: give the new one its help line"
    );
    eprintln!("diagnostics without help: {total} (WITHOUT_HELP {WITHOUT_HELP})");
}
