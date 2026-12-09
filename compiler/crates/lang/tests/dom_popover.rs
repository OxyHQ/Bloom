//! `.popover($open, Popover { … })` on the DOM: the modifier and the node are the runtime's own (`popover.ts`), the binding reaches it as
//! its getter and setter, and none of it is B0960.

use std::path::{Path, PathBuf};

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
    let root = Path::new(env!("CARGO_TARGET_TMPDIR")).join("dom_popover").join(name);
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
fn a_suggestion_list_hangs_over_its_text() {
    let source = r#"public struct Box: View {
  @State private var text = ""
  @State private var suggesting = false
  let names: [String]
  public var body: some View {
    TextEditor($text, "What's new?")
      .popover($suggesting, Popover {
        for name in names { Text(name).id(name) }
      }
      .side(.top, .start)
      .sideOffset(.xs)
      .alignOffset(.sm)
      .label("Suggestions")
      .testID("mentions"))
  }
}
"#;
    let out = build("suggestions", source);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    for call in
        ["m$popover(", "Popover(", "m$side(", "m$sideOffset(", "m$alignOffset(", "m$label(", "m$testID("]
    {
        assert!(js.contains(call), "Missing {call}: {js}");
    }
    // The binding: what it holds and what writes it.
    assert!(js.contains("[suggesting, setSuggesting] as const, m$testID("), "{js}");
    assert!(!js.contains("\"react"), "{js}");
}
