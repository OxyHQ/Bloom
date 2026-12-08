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

/// The table's feature families, as a module imports each one for its effect.
fn family_imports(code: &str) -> Vec<&str> {
    code.lines()
        .filter_map(|l| l.strip_prefix("import \"@oxy.so/bloom-language/")?.strip_suffix("\";"))
        .collect()
}

#[test]
fn the_modifier_families_table_is_sorted_by_kind() {
    let table = bloom_language_compiler::spec::MODIFIER_FAMILIES;
    assert!(table.windows(2).all(|w| w[0].0 < w[1].0), "{table:?}");
}

/// Every emitted module that calls a modifier of the table imports the modifier's family.
#[test]
fn every_emitted_module_imports_the_families_of_its_modifiers() {
    let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures");
    let table = bloom_language_compiler::spec::MODIFIER_FAMILIES;
    let mut offenders = Vec::new();
    let mut seen = 0;
    for sub in ["emit", "stdlib"] {
        let Ok(entries) = std::fs::read_dir(dir.join(sub)) else { continue };
        for entry in entries.flatten() {
            let path = entry.path();
            let name = path.file_name().unwrap().to_string_lossy().to_string();
            if !name.ends_with(".ts.snap") || name.ends_with(".d.bloom.ts.snap") {
                continue;
            }
            let text = std::fs::read_to_string(&path).unwrap();
            let families = family_imports(&text);
            let body: String =
                text.lines().filter(|l| !l.starts_with("import ")).collect::<Vec<_>>().join("\n");
            for (kind, family) in table {
                // A modifier call is a chain's link, `.kind(` (`Text("a").scale(…)`, `$view0.animation(…)`).
                if body.contains(&format!(".{kind}(")) {
                    seen += 1;
                    if !families.contains(family) {
                        offenders.push(format!("{sub}/{name}: .{kind} without {family}"));
                    }
                }
            }
        }
    }
    assert!(seen >= 4, "the fixtures call {seen} of the table's modifiers");
    assert!(offenders.is_empty(), "modifiers without their family:\n{}", offenders.join("\n"));
}
