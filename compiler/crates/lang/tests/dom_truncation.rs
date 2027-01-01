//! Both text nodes draw their line limit and the cut independently of modifier order.

use bloom_lang::{Options, compile};

#[test]
fn web_renders_text_truncation() {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("dom-truncation");
    let view = root.join("Sources/Lines/View.bloom");
    std::fs::create_dir_all(view.parent().unwrap()).unwrap();
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(name: \"Bench\", platforms: [.web], targets: [.module(\"Lines\")])\n",
    )
    .unwrap();
    let source = r#"public struct Sample: View {
  public var body: some View {
    VStack {
      Text("Live").lines(1).truncation(.clip)
      RawText("File").truncation(.middle).lines(1)
      Text("Start").truncation(.head)
      Text("End").truncation(.tail)
    }
  }
}
"#;
    std::fs::write(&view, source).unwrap();
    let options = Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    let out = compile(source, &view.to_string_lossy(), &options);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("m$truncation(m$lines(Text(\"Live\")"), "{}", out.code);
    assert!(out.code.contains("m$lines(m$truncation(RawText(\"File\")"), "{}", out.code);
    for mode in ["clip", "middle", "head", "tail"] {
        assert!(out.code.contains(&format!("\"{mode}\"")), "{}", out.code);
    }
}
