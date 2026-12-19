//! `TextEditor(…).showCount()` on the Kotlin backend: the runtime's `TextEditor(showCount = true)`, its counter under the field
//! (`count/maxLength`, or the count alone), as the DOM's `.bl-tf-count`. Gemies' skill description (`.maxLength(1024).showCount()`).

#[test]
fn a_counted_editor_hands_its_count_to_the_runtime() {
    let root = std::env::temp_dir().join(format!("bloom-native-editor-count-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/Edit");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Edit\",\n  platforms: [.android(26)],\n  targets: [.module(\"Edit\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("Edit.bloom"),
        "public struct Edit: View {\n  @State private var about = \"\"\n  var body: some View {\n    VStack {\n      TextEditor($about, \"About\").maxLength(1024).showCount()\n      TextEditor($about, \"Notes\")\n    }\n  }\n}\n",
    )
    .expect("source");
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let kotlin: String = files.iter().map(|f| f.text.as_str()).collect();
    assert_eq!(kotlin.matches("showCount = true").count(), 1, "{kotlin}");
    assert!(kotlin.contains("maxLength = 1024L"), "{kotlin}");
}
