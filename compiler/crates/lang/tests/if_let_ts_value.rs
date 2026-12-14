//! `if let v = value` of a TS value Bloom does not map (a `Readonly<Record<string, T |
//! undefined>>`'s entry, a `?.` read of one): it tests the value for `null`, as it does an
//! optional, and never emits `if (true)` (found in Mention: `state.panels[host]` threw when the
//! key was missing).

use std::path::PathBuf;

use bloom_lang::{Options, compile};

fn package(name: &str, files: &[(&str, &str)]) -> PathBuf {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("if-let-ts-value").join(name);
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in files {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }
    root
}

const PANELS: &str = "export interface Panel {\n  destination: { route: string };\n}\n\nexport interface PanelState {\n  panels: Readonly<Record<string, Panel | undefined>>;\n}\n\nexport const state: PanelState = { panels: {} };\n";

fn build(name: &str, source: &str) -> String {
    let root = package(name, &[("panels.ts", PANELS), ("Use.bloom", source)]);
    let options = Options { allow_ts_imports: true, root: Some(root.clone()), ..Options::default() };
    let path = root.join("Use.bloom");
    let out = compile(source, &path.to_string_lossy(), &options);
    assert!(out.diagnostics.is_empty(), "{:?}", out.diagnostics);
    out.code
}

#[test]
fn an_if_let_of_a_ts_record_entry_tests_it() {
    let code = build(
        "record-entry",
        "import { state } from \"./panels\"\n\npublic func lookup(_ host: String) -> String {\n  let panel = state.panels[host]\n  if let p = panel { return p.destination.route }\n  return \"none\"\n}\n",
    );
    assert!(code.contains("if (panel != null)"), "{code}");
    assert!(!code.contains("if (true)"), "{code}");
}

#[test]
fn a_later_clause_of_a_ts_optional_read_tests_it() {
    let code = build(
        "later-clause",
        "import { state } from \"./panels\"\n\npublic func lookup(_ host: String, _ on: Bool) -> String {\n  let panel = state.panels[host]\n  if on, let d = panel?.destination { return d.route }\n  return \"none\"\n}\n",
    );
    assert!(code.contains("panel?.destination) != null"), "{code}");
    assert!(!code.contains(", true)"), "{code}");
}

/// `if let _ = optional` tests whether it holds a value, alone or after another clause (it was `if (true)`).
#[test]
fn an_if_let_wildcard_tests_the_optional() {
    let source = "func found(_ a: String?, _ b: Int?) -> String {\n  if let _ = a { return \"a\" }\n  if b != none, let _ = a { return \"both\" }\n  return \"none\"\n}\n";
    let out = compile(source, "Wildcard.bloom", &Options::default());
    assert!(out.diagnostics.is_empty(), "{:?}", out.diagnostics);
    assert!(!out.code.contains("if (true)"), "{}", out.code);
    assert!(out.code.contains("a != null"), "{}", out.code);
}
