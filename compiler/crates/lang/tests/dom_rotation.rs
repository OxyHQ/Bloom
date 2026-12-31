//! The DOM renderer's turns (`.rotationEffect`, `.rotation`, `.rotation3DEffect`, `.anchor`) and scales: the runtime's
//! rotation about its anchor.

use std::path::{Path, PathBuf};

use bloom_lang::{Options, compile};

fn package(name: &str, files: &[(&str, &str)]) -> PathBuf {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("dom_rotation").join(name);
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
    Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() }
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

#[test]
fn a_turn_in_depth_is_the_runtime_rotation3d_about_its_anchor() {
    let source = r#"public struct Drum: View {
  let turn: Double
  var body: some View {
    VStack {
      Text("card").rotation3DEffect(.degrees(turn), axis: (x: 0, y: 1, z: 0), anchor: .leading, perspective: 850)
      Text("flip").rotation3DEffect(.radians(turn), axis: (x: 1, y: 0, z: 0))
      Text("still").rotation3DEffect(.zero, axis: (x: 0, y: 1, z: 0), perspective: 850).offset(x: turn)
    }
  }
}
"#;
    let root = package(
        "a_turn_in_depth_is_the_runtime_rotation3d_about_its_anchor",
        &[("Package.bloom", MANIFEST), ("Sources/Settings/Drum.bloom", source)],
    );
    let out = build(&root, "Sources/Settings/Drum.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    assert!(js.contains("m$rotation3DEffect(") && js.contains("m$anchor("), "{js}");
    assert!(js.contains("\"leading\""), "{js}");
    assert!(js.contains("850"), "{js}");
    // Radians are degrees times 180/π; a turn in depth has no token, so `.zero` is the number.
    assert!(js.contains("57.29577951308232"), "{js}");
    assert!(!js.contains("\"none\""), "{js}");
}

#[test]
fn a_turn_in_depth_not_written_as_swiftui_writes_it_is_named() {
    let source = r#"public struct Drum: View {
  var body: some View {
    Text("card").rotation3DEffect(.degrees(48), axis: (0, 1, 0))
  }
}
"#;
    let root = package(
        "a_turn_in_depth_not_written_as_swiftui_writes_it_is_named",
        &[("Package.bloom", MANIFEST), ("Sources/Settings/Drum.bloom", source)],
    );
    let out = build(&root, "Sources/Settings/Drum.bloom", &dom());
    assert!(!out.diagnostics.is_empty(), "an axis that is not (x:y:z:) is refused: {}", out.code);
}

#[test]
fn a_scale_and_a_turn_the_view_computes_are_numbers() {
    let source = r#"public struct Sticker: View {
  let zoom: Double
  let turn: Double
  var body: some View {
    VStack {
      Text("sticker").scale(zoom * 2.0).rotation(turn)
      Text("pressed").scale(.swell)
    }
  }
}
"#;
    let root = package(
        "a_scale_and_a_turn_the_view_computes_are_numbers",
        &[("Package.bloom", MANIFEST), ("Sources/Settings/Sticker.bloom", source)],
    );
    let out = build(&root, "Sources/Settings/Sticker.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    assert!(js.contains("m$scale(") && js.contains("m$rotation("), "{js}");
    assert!(js.contains("\"swell\""), "{js}");
}

#[test]
fn a_drag_tells_where_it_began_and_a_pinch_its_turn() {
    let source = r#"public struct Canvas: View {
  @State var pen: Double = 0
  @State var turn: Double = 0
  @State var developed: Bool = false
  var body: some View {
    VStack {
      Text("canvas").drag { d in pen = d.startX + d.startY }
      Text("sticker")
        .onPinchBegan { point in pen = point.x + point.y }
        .pinch { p in turn = p.rotation }
        .onPinchEnded { p in turn = p.rotation }
      Text("frame").onShake { developed = true }
    }
  }
}
"#;
    let root = package(
        "a_drag_tells_where_it_began_and_a_pinch_its_turn",
        &[("Package.bloom", MANIFEST), ("Sources/Settings/Canvas.bloom", source)],
    );
    let out = build(&root, "Sources/Settings/Canvas.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    // A labelled tuple is the runtime's array: startX and startY are its fifth and sixth, rotation a pinch's third.
    assert!(js.contains("[4]") && js.contains("[5]") && js.contains("[2]"), "{js}");
    assert!(js.contains("m$onPinchBegan(") && js.contains("point[0]") && js.contains("point[1]"), "{js}");
    assert!(js.contains("m$onShake("), "{js}");
}
