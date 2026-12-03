// The standalone Swift backend must work after the compiler checkout has been removed.
use std::env;
use std::fmt::Write;
use std::fs;
use std::path::Path;

fn collect(root: &Path, path: &Path, files: &mut Vec<String>) {
    if path.is_dir() {
        for entry in fs::read_dir(path).expect("read Swift runtime directory") {
            collect(root, &entry.expect("read runtime entry").path(), files);
        }
    } else if matches!(path.extension().and_then(|ext| ext.to_str()), Some("swift" | "json" | "mjs")) {
        let relative = path.strip_prefix(root).unwrap().to_str().expect("UTF-8 project paths");
        files.push(relative.replace('\\', "/"));
    }
}

fn main() {
    let root = Path::new("runtime/ios");
    let mut files = vec!["Package.swift".to_owned()];
    println!("cargo:rerun-if-changed=runtime/ios/Package.swift");
    for dir in ["Sources", "Tests"] {
        println!("cargo:rerun-if-changed=runtime/ios/{dir}");
        collect(root, &root.join(dir), &mut files);
    }
    files.sort();
    let mut generated = String::from("&[\n");
    for path in files {
        writeln!(
            generated,
            "({path:?}, include_bytes!(concat!(env!(\"CARGO_MANIFEST_DIR\"), \"/runtime/ios/\", {path:?}))),"
        )
        .unwrap();
    }
    generated.push(']');
    fs::write(Path::new(&env::var_os("OUT_DIR").unwrap()).join("swift_runtime.rs"), generated).unwrap();
}
