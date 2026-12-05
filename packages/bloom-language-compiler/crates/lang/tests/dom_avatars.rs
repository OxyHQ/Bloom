//! The avatar nodes on the DOM: `AgentAvatar`'s character and its keys, `AvatarGroup` with the conversation layout
//! over a struct of characters, and `AgentAvatarSelection` over a binding. Each lowers to the runtime's node and
//! its own modifiers (`m$…`), none to B0960.

use std::path::{Path, PathBuf};

use bloom_lang::{Options, Renderer, compile};

fn package(name: &str, files: &[(&str, &str)]) -> PathBuf {
    let root = Path::new(env!("CARGO_TARGET_TMPDIR")).join("dom_avatars").join(name);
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
    .module("Team"),
  ]
)
"#;

fn dom() -> Options {
    Options { renderer: Renderer::Dom, platform: Some(bloom_lang::Platform::Web), ..Options::default() }
}

#[test]
fn the_avatar_nodes_lower_to_the_dom_runtime() {
    let source = r#"public struct Gemie {
  public var id: String
  public var name: String
  public var preset: String
  public var color: String
}

public struct Roster: View {
  let gemies: [Gemie]
  @State private var selected = false
  @State private var selecting = false
  @State private var pings = 0

  var body: some View {
    VStack {
      AgentAvatar({ preset: "blue_beret", color: "violet", accessory: "none" }, { reactionKey: pings }).size(.xl).label("Pepe").interactive()
      AvatarGroup(gemies).layout(.conversation).size(.xl).motion(.always).ringColor(.card).max(4).overflow(.count).total(9)
      AvatarGroup(gemies).layout(.row).spacing(.sm).initials()
      AgentAvatarSelection({ preset: "purple_heart", color: "pink" }, $selected, "Select Mira")
        .size(.lg).selecting(selecting).revealOnHover().onToggle { next in pings += 1 }
    }
  }
}
"#;
    let root = package("roster", &[("Package.bloom", MANIFEST), ("Sources/Team/Roster.bloom", source)]);
    let path = root.join("Sources/Team/Roster.bloom");
    let out = compile(source, &path.to_string_lossy(), &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    assert!(
        js.contains("AgentAvatar({ preset: \"blue_beret\", color: \"violet\", accessory: \"none\" }"),
        "{js}"
    );
    assert!(js.contains("m$interactive("), "{js}");
    assert!(js.contains("m$layout(") && js.contains("\"conversation\""), "{js}");
    assert!(js.contains("m$ringColor(") && js.contains("m$overflow(") && js.contains("m$total("), "{js}");
    assert!(js.contains("m$initials("), "{js}");
    assert!(
        js.contains("AgentAvatarSelection({ preset: \"purple_heart\", color: \"pink\" }, [selected"),
        "{js}"
    );
    assert!(
        js.contains("m$revealOnHover(") && js.contains("m$onToggle(") && js.contains("m$selecting("),
        "{js}"
    );
    assert!(js.contains("AvatarGroup") && js.contains("import {"), "{js}");
}
