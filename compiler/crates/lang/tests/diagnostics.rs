//! Diagnostics at Rust and Swift quality (main's priority 3): every error and warning says how to
//! fix it, a `help` line, and a fix-it where one is certain. This gate counts the diagnostics built
//! without a `.help(…)` in the compiler's source and fails when the count grows: a new diagnostic
//! comes with its help. Lower `WITHOUT_HELP` as help lines are added; it never rises.

use std::path::Path;

/// The diagnostics built without a help line: 18 when this gate was written (2026-11-29), 13 once it read each
/// builder's whole chain (2026-12-10).
const WITHOUT_HELP: usize = 13;

/// The `Diagnostic::error(…)` / `::warning(…)` builders of `source` that never call `.help(`
/// (or `maybe_help(`) in their builder chain: the call and every `.method(…)` chained on it.
fn without_help(source: &str) -> usize {
    let mut count = 0;
    let mut rest = source;
    while let Some(at) =
        rest.find("Diagnostic::error(").into_iter().chain(rest.find("Diagnostic::warning(")).min()
    {
        let tail = &rest[at..];
        let chain = &tail[..builder_chain(tail)];
        let quoted = chain.contains("\"B0");
        if quoted && !chain.contains(".help(") && !chain.contains("maybe_help(") {
            count += 1;
        }
        rest = &tail[20..];
    }
    count
}

/// The length of the builder chain at the start of `code` (`Diagnostic::error(…)`): its call, then
/// each `.method(…)` chained on it, across lines. A first argument that spans lines (`Span::new(…),`
/// or `format!(…),`) no longer ends it early.
fn builder_chain(code: &str) -> usize {
    let bytes = code.as_bytes();
    let Some(open) = code.find('(') else { return code.len() };
    let mut end = match closing(bytes, open) {
        Some(end) => end,
        None => return code.len(),
    };
    loop {
        let mut at = end;
        while at < bytes.len() && bytes[at].is_ascii_whitespace() {
            at += 1;
        }
        if bytes.get(at) != Some(&b'.') {
            return end;
        }
        at += 1;
        while at < bytes.len() && (bytes[at].is_ascii_alphanumeric() || bytes[at] == b'_') {
            at += 1;
        }
        if bytes.get(at) != Some(&b'(') {
            return at;
        }
        end = match closing(bytes, at) {
            Some(end) => end,
            None => return code.len(),
        };
    }
}

/// The index just past the `)` that closes the `(` at `open`, skipping string literals.
fn closing(bytes: &[u8], open: usize) -> Option<usize> {
    let mut depth = 0usize;
    let mut at = open;
    while at < bytes.len() {
        match bytes[at] {
            b'"' => {
                at += 1;
                while at < bytes.len() && bytes[at] != b'"' {
                    if bytes[at] == b'\\' {
                        at += 1;
                    }
                    at += 1;
                }
            }
            b'(' => depth += 1,
            b')' => {
                depth -= 1;
                if depth == 0 {
                    return Some(at + 1);
                }
            }
            _ => {}
        }
        at += 1;
    }
    None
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
