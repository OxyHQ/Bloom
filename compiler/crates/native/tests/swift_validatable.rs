//! `Validatable` (ADR 0007) is the standard library's Bloom, which the Kotlin backend compiles
//! and this one, whose standard library is Swift written by hand, does not yet: a struct that
//! declares it is reported, not emitted as Swift that names a protocol the runtime lacks.

#[test]
fn the_swift_backend_says_it_does_not_cover_validatable() {
    let root = std::env::temp_dir().join(format!("bloom-swift-validatable-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/Forms");
    std::fs::create_dir_all(&module).expect("temp package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Golden\",\n  platforms: [.iOS(17)],\n  targets: [.module(\"Forms\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("Forms.bloom"),
        "public struct Signup: Codable, Validatable {\n  @MinLength(2) public let name: String\n}\n",
    )
    .expect("source");
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::swift::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    assert!(
        problems
            .iter()
            .any(|p| p.message.contains("`Validatable` (ADR 0007) is not supported by this backend yet")),
        "{:?}",
        problems.iter().map(|p| p.message.as_str()).collect::<Vec<_>>()
    );
    // The struct is still written, without a protocol Swift does not have.
    let swift: String = files.iter().map(|f| f.text.as_str()).collect();
    assert!(swift.contains("struct Signup: Codable"), "{swift}");
    assert!(!swift.contains("Validatable"), "{swift}");
}
