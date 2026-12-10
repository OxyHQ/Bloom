//! Bloom draws no shadow the owner did not ask for (ADR 0015): no glass, surface, panel, toolbar,
//! card, toast, field, switch, slider or button of the Android or iOS runtime casts one. A raised
//! card or a toast is set off by the theme's hairline. This reads the runtimes' sources as text and
//! fails on any way Compose or SwiftUI draws a shadow; a text's own `.textShadow(…)` (a language
//! modifier the app writes) is the one shadow left, and it is the glyphs', not a surface's.

use std::path::{Path, PathBuf};

fn sources(dir: &Path, ext: &str, out: &mut Vec<PathBuf>) {
    for entry in std::fs::read_dir(dir).unwrap() {
        let path = entry.unwrap().path();
        if path.is_dir() {
            sources(&path, ext, out);
        } else if path.extension().is_some_and(|e| e == ext) {
            out.push(path);
        }
    }
}

/// The lines of `ext` files under `runtime/<dir>` that hold one of `patterns`, as `file:line: text`.
fn offenders(dir: &str, ext: &str, patterns: &[&str], allowed: &[&str]) -> Vec<String> {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime");
    let mut files = Vec::new();
    sources(&root.join(dir), ext, &mut files);
    let mut found = Vec::new();
    for file in files {
        let text = std::fs::read_to_string(&file).unwrap();
        for (n, line) in text.lines().enumerate() {
            let code = line.split("//").next().unwrap_or("");
            if allowed.iter().any(|a| code.contains(a)) {
                continue;
            }
            if patterns.iter().any(|p| code.contains(p)) {
                let rel = file.strip_prefix(&root).unwrap().display();
                found.push(format!("{rel}:{}: {}", n + 1, line.trim()));
            }
        }
    }
    found
}

#[test]
fn the_android_runtime_draws_no_shadow() {
    let found = offenders(
        "android",
        "kt",
        &[
            ".shadow(",
            "dropShadow",
            "innerShadow",
            "shadowElevation",
            "bloomElevation",
            "setShadowLayer",
            "tonalElevation",
            "ambientShadowColor",
            "spotShadowColor",
        ],
        // A text's own shadow (`.textShadow(…)`, the app's) is the glyphs'.
        &["textShadow.shadow("],
    );
    assert!(found.is_empty(), "a shadow on Android (ADR 0015: Bloom draws none):\n{}", found.join("\n"));
}

#[test]
fn the_ios_runtime_draws_no_shadow() {
    // A text's own shadow (`.textShadow`, legibility over a picture) is the one allowed, as on Android.
    let found = offenders("ios", "swift", &[".shadow("], &["textShadow.shadow("]);
    assert!(found.is_empty(), "a shadow on iOS (ADR 0015: Bloom draws none):\n{}", found.join("\n"));
}
