//! A file's top-level `let`s are read in any order, as Swift reads a file's globals: one may read another declared below it, and a
//! function may read one declared below it. The emitted module declares each `const` after the ones it reads (a JS `const` read before
//! its line throws); a cycle is still an error.

use std::path::Path;

use bloom_lang::{Options, compile};

fn build(name: &str, source: &str) -> bloom_lang::Output {
    let root = Path::new(env!("CARGO_TARGET_TMPDIR")).join("top-level-order").join(name);
    let _ = std::fs::remove_dir_all(&root);
    std::fs::create_dir_all(root.join("Sources/Model")).unwrap();
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Bench\",\n  platforms: [.web],\n  targets: [.module(\"Model\")]\n)\n",
    )
    .unwrap();
    let path = root.join("Sources/Model/Order.bloom");
    std::fs::write(&path, source).unwrap();
    compile(source, &path.to_string_lossy(), &Options::default())
}

#[test]
fn a_let_reads_one_declared_below_it_and_is_emitted_after_it() {
    let source = "public let doubled = base * 2\npublic func total() -> Int { helper() + later }\nlet base = 4\nfunc helper() -> Int { 1 }\nlet later = doubled + 1\n";
    let out = build("order", source);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let at = |needle: &str| out.code.find(needle).unwrap_or_else(|| panic!("{needle}: {}", out.code));
    assert!(at("const base") < at("const doubled"), "{}", out.code);
    assert!(at("const doubled") < at("const later"), "{}", out.code);
}

#[test]
fn two_lets_that_read_each_other_are_still_an_error() {
    let out = build("cycle", "let a: Int = b + 1\nlet b: Int = a + 1\n");
    assert!(!out.diagnostics.is_empty(), "a cycle has no order");
}
