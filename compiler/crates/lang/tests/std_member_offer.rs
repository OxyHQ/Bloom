//! A standard library file that reads a member of its own type (`part.field`, `parts.map { $0.field }`) where another file of the
//! library has a member of that name (Time.bloom's internal `DateFormat.field(_:_:)`, lowered to `DateFormat$field`): the read is
//! its own type's member, and the other type's is never imported. It was offered by its member name and refused as B0603
//! ("./Time.bloom" has no `pub` item `DateFormat$field`), so no stdlib type could name a member `field` (Homiio, 2026-12-17).

use bloom_lang::{Options, compile, stdlib};

const MANIFEST: &str = r#"let package = Package(
  name: "App",
  targets: [
    .app("App", dependencies: ["Model"]),
    .module("Model"),
  ]
)
"#;

const PROBE: &str = r#"public struct UploadPart: Equatable {
  public let name: String
  public var field: String = "file"
}

public func fieldsOf(_ parts: [UploadPart]) -> [String] {
  var out: [String] = []
  for part in parts { out.append(part.field) }
  return out + parts.map { $0.field }
}
"#;

#[test]
fn a_member_named_like_another_files_internal_member_is_its_own() {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("std-member-offer");
    let _ = std::fs::remove_dir_all(&root);
    std::fs::create_dir_all(&root).unwrap();
    std::fs::write(root.join("Package.bloom"), MANIFEST).unwrap();
    let files = stdlib::ensure(&root);
    // A file of the standard library's own folder: it sees its sibling files' names, as the library's files do.
    let path = files[0].parent().unwrap().join("MemberProbe.bloom");
    std::fs::write(&path, PROBE).unwrap();
    let out = compile(PROBE, &path.to_string_lossy(), &Options::default());
    let _ = std::fs::remove_file(&path);
    let rendered: Vec<&str> = out.diagnostics.iter().map(|d| d.rendered.as_str()).collect();
    assert!(out.diagnostics.is_empty(), "{}", rendered.join("\n"));
    assert!(!out.code.contains("DateFormat$field"), "{}", out.code);
}
