//! The document's head on the DOM (`document-head.ts`): `.documentTitle`, `.documentMeta`, `.documentLink`, `.documentLanguage` and
//! `.documentStructuredData` are the runtime's `m$…`, each taking what the view says (a value or a getter of state).

use std::path::{Path, PathBuf};

use bloom_lang::{Options, Renderer, compile};

const MANIFEST: &str = r#"let package = Package(
  name: "Bench",
  platforms: [.web],
  targets: [
    .module("Settings"),
  ]
)
"#;

fn package(name: &str, files: &[(&str, &str)]) -> PathBuf {
    let root = Path::new(env!("CARGO_TARGET_TMPDIR")).join("dom-document-head").join(name);
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in files {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }
    root
}

fn build(name: &str, source: &str) -> bloom_lang::Output {
    let root = package(name, &[("Package.bloom", MANIFEST), ("Sources/Settings/View.bloom", source)]);
    let path = root.join("Sources/Settings/View.bloom");
    let options =
        Options { renderer: Renderer::Dom, platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    compile(&std::fs::read_to_string(&path).unwrap(), &path.to_string_lossy(), &options)
}

#[test]
fn a_screen_claims_its_head_with_what_it_reads() {
    let source = "public struct Profile: View {\n  let name: String\n  let bio: String?\n  public var body: some View {\n    VStack { Text(name) }\n      .documentTitle(\"\\(name) · Mention\")\n      .documentMeta(\"description\", bio)\n      .documentMeta(\"og:title\", name)\n      .documentLink(\"canonical\", \"https://mention.earth/@pepe\")\n      .documentLanguage(\"es\")\n      .documentStructuredData(\"{\\\"@type\\\":\\\"Person\\\"}\")\n  }\n}\n";
    let out = build("profile", source);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    // A value that reads a prop is a getter the runtime follows; one that does not is as written.
    assert!(js.contains("m$documentTitle("), "{js}");
    assert!(js.contains("`${props.name} · Mention`"), "{js}");
    assert!(js.contains("m$documentMeta(") && js.contains("\"description\", $r(() => props.bio)"), "{js}");
    assert!(js.contains("\"og:title\", $r(() => props.name)"), "{js}");
    assert!(js.contains("\"canonical\", \"https://mention.earth/@pepe\""), "{js}");
    assert!(js.contains("m$documentLanguage(") && js.contains("\"es\")"), "{js}");
    assert!(js.contains("m$documentStructuredData("), "{js}");
    assert!(!js.contains("\"react"), "{js}");
}

#[test]
fn a_head_modifier_needs_its_name_and_its_value() {
    let source = "public struct Bad: View {\n  public var body: some View {\n    Text(\"x\").documentMeta(\"description\")\n  }\n}\n";
    let out = build("missing", source);
    assert!(!out.diagnostics.is_empty(), "a meta with no content is an error");
}
