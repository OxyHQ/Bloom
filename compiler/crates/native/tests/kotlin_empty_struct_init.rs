//! A struct with no fields is a Kotlin `data object`; its explicit `init() {}` returns that one
//! value. The initializer's `self` was declared and never assigned (`var self: Empty`), which
//! kotlinc refuses.

use std::path::PathBuf;

fn emit(tag: &str, source: &str) -> String {
    let root: PathBuf =
        std::env::temp_dir().join(format!("bloom-native-empty-init-{tag}-{}", std::process::id()));
    let module = root.join("Sources/Ports");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Ports\",\n  platforms: [.android(26)],\n  targets: [.module(\"Ports\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("Ports.bloom"), source).expect("source");
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    files.iter().map(|f| f.text.clone()).collect()
}

#[test]
fn an_explicit_init_of_a_struct_with_no_fields_returns_its_object() {
    let source = "public protocol Port {\n  func ask() async -> String\n}\n\n\
        public struct Empty: Port {\n  public init() {}\n  public func ask() async -> String { \"x\" }\n}\n\n\
        public func make() -> Empty {\n  return Empty()\n}\n";
    let text = emit("empty", source);
    assert!(text.contains("data object Empty"), "{text}");
    assert!(text.contains("var self: Empty = Empty\n"), "{text}");
    assert!(!text.contains("var self: Empty\n"), "an unassigned self does not compile: {text}");
    assert!(text.contains("return self"), "{text}");
}

#[test]
fn a_struct_with_fields_still_builds_one_local_per_field() {
    let source = "public struct Counter {\n  public var n: Int\n  public init() {\n    self.n = 0\n  }\n}\n";
    let text = emit("fields", source);
    assert!(text.contains("var n: Long\n") && text.contains("return Counter(n = n)"), "{text}");
    assert!(!text.contains("var self: Counter"), "{text}");
}
