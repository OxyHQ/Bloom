//! `@Environment(\.isInButtonGroup)`: a `ButtonGroup` tells what it holds that it is one, on the DOM through the compiler's
//! `$provide` around the group's content, read as every built-in value is.

use std::path::PathBuf;

use bloom_lang::{Options, compile};

const MANIFEST: &str = "let package = Package(\n  name: \"Bench\",\n  platforms: [.web],\n  targets: [\n    .module(\"Grouped\"),\n  ]\n)\n";

const SOURCE: &str = r#"struct Segment: View {
  let title: String
  @Environment(\.isInButtonGroup) var grouped

  var body: some View {
    Text(grouped ? "segment \\(title)" : title)
  }
}

public struct Sample: View {
  public var body: some View {
    VStack {
      ButtonGroup {
        Segment(title: "Day")
        Segment(title: "Week")
      }
      Segment(title: "Alone")
    }
  }
}
"#;

fn build(name: &str, source: &str) -> bloom_lang::Output {
    let root: PathBuf =
        bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("environment-button-group").join(name);
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in [("Package.bloom", MANIFEST), ("Sources/Grouped/View.bloom", source)] {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }
    let path = root.join("Sources/Grouped/View.bloom");
    let options = Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    compile(&std::fs::read_to_string(&path).unwrap(), &path.to_string_lossy(), &options)
}

#[test]
fn a_button_group_provides_it_and_a_view_reads_it() {
    let out = build("dom", SOURCE);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("[environmentValues.isInButtonGroup, true]"), "{}", out.code);
    assert!(out.code.contains("$env(environmentValues.isInButtonGroup)"), "{}", out.code);
}

#[test]
fn it_is_a_bool() {
    let source = "struct Segment: View {\n  @Environment(\\.isInButtonGroup) var grouped\n  var body: some View { Text(grouped + 1) }\n}\n";
    let out = build("typed", source);
    assert!(!out.diagnostics.is_empty(), "a Bool plus 1 is reported: {}", out.code);
}
