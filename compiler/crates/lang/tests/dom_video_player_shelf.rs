//! A video's player API on the web (`docs/tv.mdx` §4): the app's actions with their counts and states (`VideoAction(count:on:)`) and the
//! paused TV player's shelf (`.playerShelf { … }`, the app's views), its author's card (`.playerAuthorCard { … }`) and what its chrome says
//! (`VideoNowPlaying(from:text:age:)`) lower to the runtime's `Video` and its own modifiers, refused nowhere.

use std::path::PathBuf;

use bloom_lang::{Options, compile};

fn package(name: &str, files: &[(&str, &str)]) -> PathBuf {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("dom_video_player_shelf").join(name);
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
    .module("Player"),
  ]
)
"#;

fn build(name: &str, source: &str) -> bloom_lang::Output {
    let root = package(name, &[("Package.bloom", MANIFEST), ("Sources/Player/Player.bloom", source)]);
    let path = root.join("Sources/Player/Player.bloom");
    let options = Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    compile(source, &path.to_string_lossy(), &options)
}

#[test]
fn the_actions_counts_and_the_shelf_reach_the_runtime() {
    let source = r#"public struct Watch: View {
  let url: URL
  @State private var liked = false
  @State private var opened = 0
  var body: some View {
    Video(url: url)
    .controls(.automatic)
    .playerActions([
      VideoAction(label: "Like", icon: liked ? .heartFill : .heart, count: "1.2K", on: liked),
      VideoAction(label: "Save", icon: .bookmark),
    ])
    .onPlayerAction { index in opened = index }
    .playerShelf {
      Text("Explore more")
      Button("One") { opened = opened + 1 }
    }
    .playerAuthorCard {
      Text("Nate")
      Button("Follow") { opened = opened + 1 }
    }
    .nowPlaying(VideoNowPlaying(title: "The build", artist: "Nate", from: "For you", text: "The build, start to end", age: "1 day ago"))
  }
}
"#;
    let out = build("shelf", source);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("m$playerActions("), "{}", out.code);
    assert!(out.code.contains("count: \"1.2K\""), "{}", out.code);
    assert!(out.code.contains("m$playerShelf("), "{}", out.code);
    assert!(out.code.contains("m$playerAuthorCard("), "{}", out.code);
    assert!(out.code.contains("from: \"For you\""), "{}", out.code);
    assert!(out.code.contains("age: \"1 day ago\""), "{}", out.code);
}
