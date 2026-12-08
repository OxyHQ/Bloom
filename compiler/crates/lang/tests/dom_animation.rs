//! `.animation(_:_:)` with an `Animation` of the app's own (the standard library's timing) beside Bloom's motion tokens.

use std::path::{Path, PathBuf};

use bloom_lang::{Options, compile};

fn package(name: &str, files: &[(&str, &str)]) -> PathBuf {
    let root = Path::new(env!("CARGO_TARGET_TMPDIR")).join("dom_animation").join(name);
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

fn build(name: &str, source: &str) -> bloom_lang::Output {
    let root = package(name, &[("Package.bloom", MANIFEST), ("Sources/Settings/Line.bloom", source)]);
    let path = root.join("Sources/Settings/Line.bloom");
    let options = Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    compile(source, &path.to_string_lossy(), &options)
}

/// SwiftUI's `timingCurve`, `linear`, `easeIn` and `delay`: an `Animation` value the runtime plays as a transition;
/// a timing of no length plays the change at once.
#[test]
fn an_animation_of_the_apps_own_plays_its_timing() {
    let source = r#"public struct Line: View {
  @State private var fading = false
  @State private var x = 0.0
  let travel: Double
  var body: some View {
    VStack {
      Text("a").opacity(fading ? .transparent : .opaque).animation(.easeIn(duration: 150), fading)
      Text("b").animation(.linear(duration: travel).delay(1300), x)
      Text("c").animation(.timingCurve(0.3, 0, 0.38, 1, duration: 770), x)
      Text("d").animation(.fade, x)
      Text("e").animation(fading ? .linear(duration: 20) : .linear(duration: 0), x)
      Text("f").animation(Animation.easeOut(duration: travel), x)
    }
  }
}
"#;
    let out = build("timing", source);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("m$animation("), "{}", out.code);
}
