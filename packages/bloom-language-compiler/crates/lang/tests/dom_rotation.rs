//! The DOM renderer's turns (`.rotationEffect`, `.rotation`, `.anchor`): the runtime's rotation
//! about its anchor.

use std::path::{Path, PathBuf};

use bloom_lang::{Options, Renderer, compile};

fn package(name: &str, files: &[(&str, &str)]) -> PathBuf {
    let root = Path::new(env!("CARGO_TARGET_TMPDIR")).join("dom_rotation").join(name);
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in files {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }
    root
}

const MANIFEST: &str = r#"let package = Package(
  name: "Bench",
  platforms: [.web],
  targets: [
    .module("Settings"),
  ]
)
"#;

fn dom() -> Options {
    Options { renderer: Renderer::Dom, platform: Some(bloom_lang::Platform::Web), ..Options::default() }
}

fn build(root: &Path, file: &str, options: &Options) -> bloom_lang::Output {
    let path = root.join(file);
    let source = std::fs::read_to_string(&path).unwrap();
    compile(&source, &path.to_string_lossy(), options)
}

#[test]
fn a_turn_is_the_runtime_rotation_about_its_anchor() {
    let source = r#"public struct Turns: View {
  let angle: Double
  var body: some View {
    VStack {
      Text("tail").background(.surface).rotationEffect(.degrees(45))
      Text("dial").rotationEffect(.radians(angle), anchor: .topLeading)
      Text("chevron").rotation(.quarter)
    }
  }
}
"#;
    let root = package(
        "a_turn_is_the_runtime_rotation_about_its_anchor",
        &[("Package.bloom", MANIFEST), ("Sources/Settings/Turns.bloom", source)],
    );
    let out = build(&root, "Sources/Settings/Turns.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    assert!(js.contains("m$rotation(") && js.contains("m$anchor("), "{js}");
    assert!(js.contains("\"45\"") && js.contains("\"quarter\"") && js.contains("\"top-leading\""), "{js}");
    assert!(js.contains("57.29577951308232"), "{js}");
}
