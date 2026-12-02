//! `@Environment(\.locale)` in a file that doesn't import `Localization`: `locale.identifier` is a
//! `String`, so Kotlin calls `isEmpty()` on it (it was typed as the TS `BloomLocale["identifier"]`,
//! and Kotlin read `isEmpty` as a property, which doesn't compile).

#[test]
fn a_built_in_locales_identifier_is_a_string_on_kotlin() {
    let root = std::env::temp_dir().join(format!("bloom-native-env-locale-{}", std::process::id()));
    let module = root.join("Sources/Tags");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Tags\",\n  platforms: [.android(26)],\n  targets: [.module(\"Tags\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("Tags.bloom"),
        "public struct Tag: View {\n  @Environment(\\.locale) private var locale\n\n  var body: some View {\n    VStack {\n      Text(locale.identifier.isEmpty ? \"none\" : \"some\")\n      Text(\"\\([locale.identifier].filter { !$0.isEmpty }.count)\")\n    }\n  }\n}\n",
    )
    .expect("source");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert!(text.contains("identifier.isEmpty()"), "{text}");
    assert!(text.contains("it.isEmpty()"), "{text}");
    assert!(!text.contains("isEmpty "), "{text}");
}
