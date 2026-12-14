//! A token written by its Swift alias (`.xxs`, the scale's "2xs") as the value a function returns, of a token type (`Corner`): Kotlin
//! names the runtime's own constant (`Corner._2xs`), as it does for the same token written in a modifier.

#[test]
fn a_returned_token_alias_is_the_runtime_constant() {
    let root = std::env::temp_dir().join(format!("bloom-native-alias-{}", std::process::id()));
    let module = root.join("Sources/Alias");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Alias\",\n  platforms: [.android(26)],\n  targets: [.module(\"Alias\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("Alias.bloom"),
        "func finderCorner(_ radius: Double) -> Corner {\n\
         \x20 if radius < 3.0 { return .xxs }\n\
         \x20 return .xl\n\
         }\n\
         public struct Finder: View {\n\
         \x20 var body: some View {\n\
         \x20   Text(\"QR\").corner(finderCorner(2.0))\n\
         \x20 }\n\
         }\n",
    )
    .expect("source");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert!(!text.contains("Corner.xxs"), "{text}");
    assert!(text.contains("Corner._2xs"), "{text}");
}
