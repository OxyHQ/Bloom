//! `.textAlign`'s type written as a value's (`-> TextAlign`, a story overlay's caption lined up by where it sits) is the runtime's
//! `TextAlignment` on Kotlin, the enum `.textAlign(…)` takes: written as `TextAlign`, kotlinc found no such type and the Android build failed.

#[test]
fn a_text_align_value_is_the_runtimes_text_alignment() {
    let root = std::env::temp_dir().join(format!("bloom-native-text-align-{}", std::process::id()));
    let module = root.join("Sources/Caption");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Caption\",\n  platforms: [.android(26)],\n  targets: [.module(\"Caption\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("Caption.bloom"),
        "public func lineUp(_ x: Double) -> TextAlign {\n  if x < 0.5 { return .start }\n  return .end\n}\n\npublic struct Caption: View {\n  let x: Double\n\n  var body: some View {\n    Text(\"Hi\").textAlign(lineUp(x))\n  }\n}\n",
    )
    .expect("source");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert!(text.contains("fun lineUp(x: Double): TextAlignment {"), "{text}");
    assert!(text.contains("return TextAlignment.start"), "{text}");
    assert!(!text.contains(": TextAlign "), "{text}");
}
