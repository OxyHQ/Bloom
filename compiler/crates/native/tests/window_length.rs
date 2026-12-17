//! `.frame(height: .window(0.75))`: a height that is a share of the window's (the web's `75dvh`, SwiftUI's `containerRelativeFrame` of the
//! window). Android: the runtime's `LengthWindow`, which `bloomFrame` reads at the window's height in dp, given by the root before the first
//! frame. Swift: `Tokens.Length.window`, the screen's height. Homiio's evictions board draws its map at three quarters of the window.

use std::path::PathBuf;

const SOURCE: &str = r#"public struct Board: View {
  let share: Double

  public var body: some View {
    VStack {
      Text("Map").frame(height: .window(0.75))
      Text("List").frame(minHeight: .window(share), maxHeight: .window(1))
    }
  }
}
"#;

fn program(tag: &str) -> (PathBuf, bloom_native::Program) {
    let root: PathBuf =
        std::env::temp_dir().join(format!("bloom-native-window-length-{tag}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/App");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"App\",\n  platforms: [.android(26)],\n  app: App(id: \"so.oxy.window\"),\n  targets: [.app(\"App\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("App.bloom"), SOURCE).expect("source");
    let program = bloom_native::load_with_std(&root, &[]).unwrap_or_else(|p| panic!("{}", p[0].message));
    (root, program)
}

#[test]
fn a_window_height_is_the_runtime_s_window_length_on_android() {
    let (root, program) = program("kotlin");
    let (emitted, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{}", problems[0].render(None));
    let text = &emitted.iter().find(|f| f.text.contains("fun Board(")).expect("Board").text;
    assert!(text.contains("height = LengthWindow((0.75).toFloat())"), "{text}");
    assert!(text.contains("minHeight = LengthWindow((share).toFloat())"), "{text}");
    assert!(text.contains("maxHeight = LengthWindow((1.0).toFloat())"), "{text}");
}

#[test]
fn a_window_height_is_a_share_of_the_screen_on_ios() {
    let (root, program) = program("swift");
    let (emitted, problems) = bloom_native::swift::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{problems:?}");
    let text = &emitted.iter().find(|f| f.text.contains("struct Board:")).expect("Board").text;
    assert!(text.contains("Tokens.Length.window(Double(0.75))"), "{text}");
    assert!(text.contains("Tokens.Length.window(Double(share))"), "{text}");
}
