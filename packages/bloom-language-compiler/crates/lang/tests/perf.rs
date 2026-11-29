//! The performance gate: what `bloom check` reads, counted (wall time on a shared machine is
//! noise). Each imported `.bloom` module's signatures are read once however many files, in however
//! many directories, import it: a check of Mention's 264 files read the standard library's JSON,
//! Core and Concurrency about 1500 times each (7570 reads) until `signatures` normalized its keys
//! and kept the reads made in an import cycle; 226 after.

use std::path::Path;

use bloom_lang::{Options, compile, signature_reads, stdlib};

const MANIFEST: &str =
    "let package = Package(\n  name: \"Perf\",\n  targets: [\n    .app(\"App\"),\n  ]\n)\n";

/// A file that reads the standard library's JSON (which imports Core, which imports it back).
fn file(n: usize) -> String {
    format!("public func field{n}(_ v: JSONValue) -> String? {{ v.object?[\"k\"]?.string }}\n")
}

#[test]
fn a_module_is_read_once_however_many_directories_import_it() {
    let root = Path::new(env!("CARGO_TARGET_TMPDIR")).join("perf").join("once");
    let _ = std::fs::remove_dir_all(&root);
    std::fs::create_dir_all(&root).unwrap();
    std::fs::write(root.join("Package.bloom"), MANIFEST).unwrap();
    let modules = stdlib::ensure(&root).len() as u64;
    // Six files, each a directory deeper: each reaches the standard library by its own `../…`.
    let mut paths = Vec::new();
    let mut dir = root.join("Sources/App");
    for n in 0..6 {
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join(format!("F{n}.bloom"));
        std::fs::write(&path, file(n)).unwrap();
        paths.push(path);
        dir = dir.join(format!("d{n}"));
    }
    let before = signature_reads();
    for path in &paths {
        let source = std::fs::read_to_string(path).unwrap();
        let out = compile(&source, &path.to_string_lossy(), &Options::default());
        assert!(out.diagnostics.is_empty(), "{}", out.diagnostics[0].rendered);
    }
    let reads = signature_reads() - before;
    // Each module once, its cycle reads once each, the package's own files: never per directory.
    assert!(
        reads <= 3 * modules + paths.len() as u64,
        "{reads} signature reads for {modules} standard modules"
    );
}
