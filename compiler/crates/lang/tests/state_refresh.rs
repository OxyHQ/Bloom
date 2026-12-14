//! A `@State` instance's callbacks given again on each render (`bloom_lang::refresh`): a class's
//! `@ObservationIgnored var` that its `init` sets from the parameter of the same name is written
//! with `useLatest(state, { field: value })` after the state, when the value reads the render.
//! (Its own file, not `stdlib.rs` or `dom.rs`: tests appended to one shared file made every pair
//! of PRs conflict.)

use std::path::{Path, PathBuf};

use bloom_lang::{Options, compile};

const MANIFEST: &str = r#"let package = Package(
  name: "App",
  targets: [
    .app("App", dependencies: ["Model"]),
    .module("Model"),
  ]
)
"#;

fn package(name: &str, files: &[(&str, &str)]) -> PathBuf {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("state_refresh").join(name);
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in [("Package.bloom", MANIFEST)].iter().chain(files) {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }
    root
}

fn build(root: &Path, file: &str) -> bloom_lang::Output {
    let path = root.join(file);
    let source = std::fs::read_to_string(&path).unwrap();
    let out = compile(&source, &path.to_string_lossy(), &Options::default());
    let errors: Vec<&str> = out.diagnostics.iter().map(|d| d.rendered.as_str()).collect();
    assert!(errors.is_empty(), "{}", errors.join("\n"));
    out
}

/// Closures that read only module values (or none given) are the same on every render: nothing
/// is emitted, and the runtime's helper is not imported.
#[test]
fn a_state_mutation_reading_only_module_values_is_not_refreshed() {
    const SAVE: &str = r#"func log(_ s: String) {}

public struct Save: View {
  @State private var save = Mutation(onError: { _, _ in log("failed") }) { (text: String) in
    text.count
  }
  var body: some View {
    Button("Save") { save.start("a") }
  }
}
"#;
    let root = package("module", &[("Sources/App/Save.bloom", SAVE)]);
    let out = build(&root, "Sources/App/Save.bloom");
    assert!(!out.code.contains("useLatest"), "{}", out.code);
}

/// An imported class keeps what its members say of their fields (the defs it is first read as
/// are merged with the whole declaration): the std's `Mutation.isPending` is `private(set)`, so an
/// app's write of it is reported, as one inside its own module is.
#[test]
fn an_imported_classs_private_set_field_is_assigned_only_inside_it() {
    const SEAL: &str = r#"public struct Seal: View {
  @State private var like = Mutation { (id: String) in id.count }
  var body: some View {
    Button("x") { like.isPending = true }
  }
}
"#;
    let root = package("sealed", &[("Sources/App/Seal.bloom", SEAL)]);
    let path = root.join("Sources/App/Seal.bloom");
    let out = compile(SEAL, &path.to_string_lossy(), &Options::default());
    let codes: Vec<&str> = out.diagnostics.iter().map(|d| d.code).collect();
    assert_eq!(codes, ["B0404"], "{:?}", out.diagnostics.iter().map(|d| &d.rendered).collect::<Vec<_>>());
}
