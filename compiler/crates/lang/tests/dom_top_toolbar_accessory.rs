//! `TopToolbar(…).accessory { … }` on the DOM: the row under the bar's row (a page's tabs) reaches the runtime's `m$accessory` with its views
//! (`top-toolbar.ts` draws it in the toolbar's box), written as a trailing block, with an optional view in it, and is not B0960.

use std::path::Path;

use bloom_lang::{Options, compile};

const SOURCE: &str = r#"public struct Clarity: View {
  @State private var tab: String = "jobs"
  @State private var filters: Bool = false
  var body: some View {
    VStack {
      Text("Jobs")
        .topToolbar(
          TopToolbar("Clarity").accessory {
            Tabs($tab) {
              TabItem("jobs", "Jobs")
              TabItem("reports", "Reports")
            }
            .style(.underline)
          },
        )
      Text("Rows")
        .topToolbar(TopToolbar("Usage").accessory { if filters { Text("Filtered") } })
    }
  }
}
"#;

#[test]
fn a_top_toolbar_accessory_reaches_the_dom_runtime() {
    let root = Path::new(env!("CARGO_TARGET_TMPDIR")).join("dom-top-toolbar-accessory");
    let _ = std::fs::remove_dir_all(&root);
    std::fs::create_dir_all(root.join("Sources/Clarity")).unwrap();
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Bench\",\n  platforms: [.web],\n  targets: [.module(\"Clarity\")]\n)\n",
    )
    .unwrap();
    let path = root.join("Sources/Clarity/Clarity.bloom");
    std::fs::write(&path, SOURCE).unwrap();
    let options = Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    let out = compile(SOURCE, &path.to_string_lossy(), &options);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("m$accessory(m$backLabel(TopToolbar(\"Clarity\"), "), "{}", out.code);
    assert!(out.code.contains("Tabs("), "{}", out.code);
    assert!(out.code.contains("m$accessory(m$backLabel(TopToolbar(\"Usage\"), "), "{}", out.code);
    let _ = std::fs::remove_dir_all(&root);
}
