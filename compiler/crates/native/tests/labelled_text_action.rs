//! A visible text label, its accessibility name, and a sibling ornament have separate semantics.

#[test]
fn a_text_action_names_only_its_control() {
    let root = std::env::temp_dir().join(format!("bloom-labelled-action-{}", std::process::id()));
    let module = root.join("Sources/Controls");
    std::fs::create_dir_all(&module).unwrap();
    std::fs::write(root.join("Package.bloom"), r#"let package = Package(name: "Controls", platforms: [.android(26)], targets: [.module("Controls")])"#).unwrap();
    std::fs::write(
        module.join("Action.bloom"),
        r#"public struct ActionView: View {
      let hidden: Bool
      let select: () -> Void
      var body: some View { VStack {
        Text("Title").role(.header)
        Text("Ornament").accessibilityHidden(hidden)
        Button("Go").label("Open details").onPress { select() }
      } }
    }"#,
    )
    .unwrap();
    let app = bloom_native::load(&root).unwrap_or_else(|errors| panic!("{}", errors[0].message));
    let (files, diagnostics) = bloom_native::kotlin::emit_all(&app);
    std::fs::remove_dir_all(&root).unwrap();
    assert!(diagnostics.is_empty());
    let kt: String = files.iter().map(|f| f.text.as_str()).collect();
    assert!(kt.contains(r#"Text("Ornament", modifier = Modifier.bloomAccessibilityHidden(hidden))"#), "{kt}");
    // A heading, in Bloom's display face.
    assert!(
        kt.contains(r#"Text("Title", font = Font.body.inFace(TextFace.display), modifier = Modifier.bloomRole(AccessibilityRole.header))"#),
        "{kt}"
    );
    assert!(kt.contains(r#"bloomLabel("Open details")"#), "{kt}");
    assert!(!kt.contains("label = \"Open details\""), "{kt}");
    assert!(kt.contains("onPress = { select() }"), "{kt}");
}
