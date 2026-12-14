//! `.presentationDetents([.medium, .large, .fraction(0.3), .height(240)], selection: $detent)` on a `BottomSheet`: the standard
//! library's `PresentationDetent`, checked as a list of it, and the selection a binding, as SwiftUI's.

use std::path::PathBuf;

use bloom_lang::{Options, compile};

const MANIFEST: &str = r#"let package = Package(
  name: "Bench",
  platforms: [.web],
  targets: [
    .module("Sheets"),
  ]
)
"#;

fn package(name: &str, files: &[(&str, &str)]) -> PathBuf {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("dom-sheet-detents").join(name);
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in files {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }
    root
}

fn build(name: &str, source: &str) -> bloom_lang::Output {
    let root = package(name, &[("Package.bloom", MANIFEST), ("Sources/Sheets/View.bloom", source)]);
    let path = root.join("Sources/Sheets/View.bloom");
    let options = Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    compile(&std::fs::read_to_string(&path).unwrap(), &path.to_string_lossy(), &options)
}

#[test]
fn a_bottom_sheet_takes_its_detents_and_their_selection() {
    let source = "public struct Comments: View {\n  @State private var open = false\n  @State private var detent: PresentationDetent = .medium\n  public var body: some View {\n    Text(\"Post\")\n    .sheet(open, {\n      BottomSheet { Text(\"Replies\") }\n      .presentationDetents([.fraction(0.3), .medium, .large, .height(240)], selection: $detent)\n    })\n  }\n}\n";
    let out = build("selection", source);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("m$presentationDetents("), "{}", out.code);
    assert!(out.code.contains("selection: "), "{}", out.code);
    assert!(out.code.contains("Presentation.bloom\""), "{}", out.code);
}

#[test]
fn detents_need_no_selection() {
    let source = "public struct Share: View {\n  @State private var open = false\n  public var body: some View {\n    Text(\"Post\")\n    .sheet(open, {\n      BottomSheet { Text(\"Share\") }\n      .presentationDetents([.medium, .large])\n    })\n  }\n}\n";
    let out = build("plain", source);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("m$presentationDetents("), "{}", out.code);
}

#[test]
fn a_detent_is_a_presentation_detent() {
    let source = "public struct Wrong: View {\n  @State private var open = false\n  public var body: some View {\n    Text(\"Post\")\n    .sheet(open, {\n      BottomSheet { Text(\"Share\") }\n      .presentationDetents([.half])\n    })\n  }\n}\n";
    let out = build("wrong", source);
    assert!(!out.diagnostics.is_empty(), "{}", out.code);
}
