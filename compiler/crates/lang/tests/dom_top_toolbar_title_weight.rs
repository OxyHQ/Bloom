//! `TopToolbar(…).titleWeight(.bold)` on the DOM: the token reaches the runtime's `m$titleWeight` as Text's `.weight` names it
//! (`top-toolbar.ts` turns it into the title name's weight), written or computed.

use std::path::Path;

use bloom_lang::{Options, compile};

const SOURCE: &str = r#"public struct Composer: View {
  @State private var strong: Bool = false
  var body: some View {
    VStack {
      Text("Hoy")
        .topToolbar(TopToolbar("New post").titleWeight(.bold))
      Text("Pepe")
        .topToolbar(TopToolbar("Pepe").titleWeight(strong ? .semibold : .regular))
    }
  }
}
"#;

#[test]
fn a_top_toolbar_title_weight_reaches_the_dom_runtime() {
    let root = Path::new(env!("CARGO_TARGET_TMPDIR")).join("dom-top-toolbar-title-weight");
    let _ = std::fs::remove_dir_all(&root);
    std::fs::create_dir_all(root.join("Sources/Composer")).unwrap();
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Bench\",\n  platforms: [.web],\n  targets: [.module(\"Composer\")]\n)\n",
    )
    .unwrap();
    let path = root.join("Sources/Composer/Composer.bloom");
    std::fs::write(&path, SOURCE).unwrap();
    let options = Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    let out = compile(SOURCE, &path.to_string_lossy(), &options);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    // (Each toolbar names its back button first, in Bloom's words: `m$backLabel(TopToolbar(…), …)`.)
    assert!(out.code.contains("m$titleWeight(m$backLabel(TopToolbar(\"New post\"), "), "{}", out.code);
    assert!(out.code.contains("\"bold\")"), "{}", out.code);
    assert!(out.code.contains("m$titleWeight(m$backLabel(TopToolbar(\"Pepe\"), "), "{}", out.code);
    assert!(out.code.contains("\"semibold\"") && out.code.contains("\"regular\""), "{}", out.code);
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn a_title_weight_outside_the_weight_set_is_refused() {
    let source = SOURCE.replace(".titleWeight(.bold)", ".titleWeight(.heavy)");
    let options = Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    let out = compile(&source, "Composer.bloom", &options);
    assert!(!out.diagnostics.is_empty(), "{}", out.code);
}
