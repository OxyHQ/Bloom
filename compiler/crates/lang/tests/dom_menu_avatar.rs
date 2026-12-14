//! A menu row's picture on the DOM: `Item(…).avatar(DestinationAvatar(…), .squircle)` is the runtime's `m$avatar` with the picture
//! (a getter when it reads state) and the silhouette as its name (a choice between two as that choice); a row's `.subtitle` is the
//! row's own.

use std::path::PathBuf;

use bloom_lang::{Options, compile};

fn package(name: &str, source: &str) -> PathBuf {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("dom_menu_avatar").join(name);
    let _ = std::fs::remove_dir_all(&root);
    std::fs::create_dir_all(root.join("Sources/Shell")).unwrap();
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Bench\",\n  platforms: [.web],\n  targets: [.module(\"Shell\")]\n)\n",
    )
    .unwrap();
    let path = root.join("Sources/Shell/Menu.bloom");
    std::fs::write(&path, source).unwrap();
    path
}

fn web(name: &str, source: &str) -> bloom_lang::Output {
    let path = package(name, source);
    compile(
        source,
        &path.to_string_lossy(),
        &Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() },
    )
}

#[test]
fn a_menu_row_takes_a_picture_and_its_silhouette() {
    let source = r#"public struct Workspaces: View {
  let team: String?
  let kind: String
  @State var current = "me"

  var body: some View {
    Menu(Text("Workspace")) {
      Item("Nate").avatar(DestinationAvatar(url: none, name: "Nate")).subtitle("Personal").checked(current == "me")
      Item("Oxy").avatar(DestinationAvatar(url: team, name: "Oxy"), .squircle).subtitle("Admin")
      Item("Held").avatar(DestinationAvatar(url: none, loading: true), kind == "personal" ? .circle : .squircle)
    }
  }
}
"#;
    let out = web("rows", source);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    assert!(js.contains("m$avatar(Item(\"Nate\")"), "{js}");
    assert!(js.contains("\"squircle\")"), "{js}");
    assert!(js.contains("m$subtitle("), "{js}");
}

#[test]
fn a_silhouette_that_is_not_one_is_refused() {
    let source = r#"public struct Rows: View {
  var body: some View {
    Menu(Text("More")) {
      Item("Oxy").avatar(DestinationAvatar(url: none, name: "Oxy"), .notAShape)
    }
  }
}
"#;
    let out = web("refused", source);
    assert!(!out.diagnostics.is_empty(), "{}", out.code);
}
