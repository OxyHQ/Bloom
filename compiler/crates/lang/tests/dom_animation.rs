//! `.animation(_:_:)` with an `Animation` of the app's own (the standard library's timing) beside Bloom's motion tokens.

use std::path::PathBuf;

use bloom_lang::{Options, compile};

fn package(name: &str, files: &[(&str, &str)]) -> PathBuf {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("dom_animation").join(name);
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
      Text("g").animation(fading ? Animation.easeIn(duration: 150) : Animation.linear(duration: 0), x)
    }
  }
}
"#;
    let out = build("timing", source);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("m$animation("), "{}", out.code);
}

/// `.offset(x:)` and `.mask(LinearGradient(stops:…))`: drawn by the runtime, the gradient's own frame and offset placing the
/// mask, so the `.animation()` in scope plays a reveal that sweeps.
#[test]
fn a_mask_that_moves_plays_under_the_animation() {
    let source = r#"public struct Line: View {
  @State private var shift = 0.0
  let width: Double
  var body: some View {
    Text("b")
      .offset(x: shift)
      .mask(
        LinearGradient(
          stops: [Gradient.Stop(color: .black, location: 0.34), Gradient.Stop(color: .clear, location: 0.66)],
          startPoint: .leading,
          endPoint: .trailing,
        )
        .frame(width: width * 3.0)
        .offset(x: shift),
      )
      .animation(.timingCurve(0.3, 0, 0.38, 1, duration: 770), shift)
  }
}
"#;
    let out = build("mask", source);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    for call in ["m$mask(", "m$offset(", "LinearGradient([{ color: \"black\", location: 0.34 }"] {
        assert!(out.code.contains(call), "{call}: {}", out.code);
    }
}

/// `.onLayout { e in … }`: the view's frame as the runtime measures it, read to time what plays (a phrase's overflow).
#[test]
fn a_layout_is_read_on_the_dom() {
    let source = r#"public struct Line: View {
  @State private var w = 0.0
  var body: some View {
    Text("b").onLayout { e in w = e.nativeEvent.layout.width }
  }
}
"#;
    let out = build("layout", source);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("m$onLayout(Text(\"b\"), (e) =>"), "{}", out.code);
}

/// `.keyframes(KeyframeTrack…, trigger)`: one track, each keyframe its own duration and curve; and `.onToolbarRoom`.
#[test]
fn a_keyframe_track_and_a_toolbar_room_are_drawn() {
    let source = r#"public struct Line: View {
  @State private var resolve = 0
  @State private var room: Double? = none
  var body: some View {
    Text("b")
      .keyframes(
        KeyframeTrack.opacity(from: 0.0, [Keyframe.linear(0.55, duration: 130.9), Keyframe.linear(0.22, duration: 392.7), Keyframe.linear(0.0, duration: 246.4)]),
        resolve,
      )
      .onToolbarRoom { width in room = width }
  }
}
"#;
    let out = build("keyframes", source);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    for call in ["m$keyframes(", "KeyframeTrack$$opacity(", "m$onToolbarRoom("] {
        assert!(out.code.contains(call), "{call}: {}", out.code);
    }
}
