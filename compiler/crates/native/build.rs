// The standalone Swift backend must work after the compiler checkout has been removed.
use std::env;
use std::fmt::Write;
use std::fs;
use std::path::Path;

// The Swift backend's node table (`nodes.generated.rs`), written from the spec into OUT_DIR, never committed.
include!("../../scripts/generated-tables.rs");

fn collect(root: &Path, path: &Path, files: &mut Vec<String>) {
    if path.is_dir() {
        for entry in fs::read_dir(path).expect("read Swift runtime directory") {
            collect(root, &entry.expect("read runtime entry").path(), files);
        }
    } else if path.extension().is_some_and(|ext| ext == "swift") {
        let relative = path.strip_prefix(root).unwrap().to_str().expect("UTF-8 project paths");
        files.push(relative.replace('\\', "/"));
    }
}

fn main() {
    generate_tables("generate-swift-tokens.mjs");
    // The Swift runtime, `runtime/ios` at the repository root.
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/ios");
    let root = root.as_path();
    let mut files = vec!["Package.swift".to_owned()];
    // Relative to this crate (Cargo reads a relative path from the package's root), never this checkout's absolute path:
    // Cargo gives a workspace member the same build directory whatever its checkout, so an absolute path recorded in one
    // worktree had another worktree on the same target directory check the first one's files. (A target directory shared
    // between worktrees is still unsafe, as their OUT_DIR is one: give each worktree its own.)
    println!("cargo:rerun-if-changed=../../../runtime/ios/Package.swift");
    println!("cargo:rerun-if-changed=../../../runtime/ios/Sources");
    collect(root, &root.join("Sources"), &mut files);
    files.sort();
    let mut generated = String::from("&[\n");
    for path in files {
        writeln!(
            generated,
            "({path:?}, include_bytes!(concat!(env!(\"CARGO_MANIFEST_DIR\"), \"/../../../runtime/ios/\", {path:?}))),"
        )
        .unwrap();
    }
    generated.push(']');
    fs::write(Path::new(&env::var_os("OUT_DIR").unwrap()).join("swift_runtime.rs"), generated).unwrap();
}
