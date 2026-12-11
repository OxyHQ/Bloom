//! `.hoverHighlight` on a stack is its `hoverHighlight` argument on Compose: the value when given (the wash while it is true), and
//! `null` bare, the pointer's wash, which a phone has none of.
#[test]
fn hover_highlight_is_the_stacks_argument_and_null_bare() {
    let root = std::env::temp_dir().join(format!("bloom-native-hover-highlight-{}", std::process::id()));
    let module = root.join("Sources/Rows");
    std::fs::create_dir_all(&module).unwrap();
    std::fs::write(
        root.join("Package.bloom"),
        r#"let package = Package(name: "Rows", platforms: [.android(26)], targets: [.module("Rows")])"#,
    )
    .unwrap();
    std::fs::write(
        module.join("Rows.bloom"),
        r#"public struct Rows: View {
      let lit: Bool
      var body: some View { VStack {
        HStack { Text("Pointer") }.hoverHighlight()
        ZStack { Text("Thread") }.hoverHighlight(lit)
      } }
    }"#,
    )
    .unwrap();
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    std::fs::remove_dir_all(&root).unwrap();
    assert!(
        problems.is_empty(),
        "{}",
        problems.iter().map(|p| p.message.clone()).collect::<Vec<_>>().join("\n")
    );
    let code: String = files.iter().map(|file| file.text.as_str()).collect();
    assert!(code.contains("hoverHighlight = null"), "{code}");
    assert!(code.contains("hoverHighlight = lit"), "{code}");
    assert!(!code.contains("hoverHighlight = true"), "{code}");
}
