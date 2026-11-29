//! Each language value a module imports comes from the entry that exports it (`/core`, a
//! family's), never the root, which re-exports every family: a `.bloom` module carries what it
//! draws, on native too, where nothing is tree-shaken (lang-runtime-split-1).

use std::path::Path;

#[test]
fn no_emitted_module_imports_a_value_from_the_languages_root() {
    let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures");
    let mut offenders = Vec::new();
    for sub in ["emit", "stdlib"] {
        let Ok(entries) = std::fs::read_dir(dir.join(sub)) else { continue };
        for entry in entries.flatten() {
            let path = entry.path();
            let name = path.file_name().unwrap().to_string_lossy().to_string();
            // The modules (`.ts.snap`, `.dev.ts.snap`), not their declarations.
            if !name.ends_with(".ts.snap") || name.ends_with(".d.bloom.ts.snap") {
                continue;
            }
            let text = std::fs::read_to_string(&path).unwrap();
            for line in text.lines() {
                if line.starts_with("import {") && line.ends_with("from \"@oxy.so/bloom-language\";") {
                    offenders.push(format!("{sub}/{name}: {line}"));
                }
            }
        }
    }
    assert!(offenders.is_empty(), "value imports from the root:\n{}", offenders.join("\n"));
}

#[test]
fn a_view_imports_the_entries_of_what_it_draws() {
    let plain = "public struct Plain: View {\n  let title: String\n  var body: some View { VStack { Text(title) } }\n}\n";
    let out = bloom_lang::compile(plain, "Plain.bloom", &bloom_lang::Options::default());
    assert!(out.diagnostics.is_empty(), "{:?}", out.diagnostics);
    let imports: Vec<&str> = out.code.lines().filter(|l| l.starts_with("import {")).collect();
    assert!(imports.iter().any(|l| l.ends_with("from \"@oxy.so/bloom-language/core\";")), "{imports:?}");
    assert!(!imports.iter().any(|l| l.contains("bloom-language/command")), "{imports:?}");
    let command = "public struct Palette: View {\n  var body: some View { Command { Text(\"a\") } }\n}\n";
    let out = bloom_lang::compile(command, "Palette.bloom", &bloom_lang::Options::default());
    let imports: Vec<&str> = out.code.lines().filter(|l| l.starts_with("import {")).collect();
    assert!(
        imports.iter().any(|l| l.ends_with("from \"@oxy.so/bloom-language/command\";")),
        "{imports:?} {:?}",
        out.diagnostics
    );
}
