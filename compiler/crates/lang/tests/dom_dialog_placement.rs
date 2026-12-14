//! Where a `Dialog` presents on the DOM (`.presentAt(.bottom, { md: .right })`): the modifier is the runtime's own (`dialog-placement.ts`,
//! `nodes.ts`), the base and the map of breakpoints reach it as they are written, and none of it is B0960.

use std::path::PathBuf;

use bloom_lang::{Options, compile};

const MANIFEST: &str = r#"let package = Package(
  name: "Bench",
  platforms: [.web],
  targets: [
    .module("Compose"),
  ]
)
"#;

fn build(name: &str, source: &str) -> bloom_lang::Output {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("dom_dialog_placement").join(name);
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in [("Package.bloom", MANIFEST), ("Sources/Compose/Box.bloom", source)] {
        let path: PathBuf = root.join(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }
    let path = root.join("Sources/Compose/Box.bloom");
    let options = Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    compile(&std::fs::read_to_string(&path).unwrap(), &path.to_string_lossy(), &options)
}

#[test]
fn a_dialog_presents_from_the_bottom_and_as_a_side_sheet_from_md() {
    let source = r#"public struct Box: View {
  @Binding var presented: Bool
  public var body: some View {
    Dialog(Text("Details"))
      .title("Model")
      .presentAt(.bottom, { md: .right })
      .presented($presented)
  }
}
"#;
    let out = build("side", source);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    assert!(js.contains("m$presentAt("), "{js}");
    assert!(js.contains("\"bottom\""), "{js}");
    assert!(js.contains("md: \"right\""), "{js}");
}

#[test]
fn a_dialog_placed_once_is_drawn() {
    let source = r#"public struct Box: View {
  @Binding var presented: Bool
  public var body: some View {
    Dialog(Text("Filters")).presentAt(.start).presented($presented)
  }
}
"#;
    let out = build("once", source);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("m$presentAt("), "{}", out.code);
    assert!(out.code.contains("\"start\""), "{}", out.code);
}

#[test]
fn a_view_presents_a_dialog() {
    let source = r#"public struct Box: View {
  @State private var open = false
  public var body: some View {
    Text("Open")
      .dialog($open, Dialog(Text("Body")).presentAt(.bottom, { md: .center }))
  }
}
"#;
    let out = build("modifier", source);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    assert!(js.contains("m$dialog("), "{js}");
    assert!(js.contains("md: \"center\""), "{js}");
}

#[test]
fn a_placement_the_map_names_is_one_of_the_set() {
    let source = r#"public struct Box: View {
  @Binding var presented: Bool
  public var body: some View {
    Dialog(Text("Details")).presentAt(.bottom, { md: .top }).presented($presented)
  }
}
"#;
    let out = build("unknown", source);
    assert!(out.diagnostics.iter().any(|d| d.message.contains("top")), "{:#?}", out.diagnostics);
}
