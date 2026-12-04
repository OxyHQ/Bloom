//! Each stack can be an independently named, actionable element on Compose.
#[test]
fn a_stack_uses_a_semantics_label_and_keeps_its_action() {
    let root = std::env::temp_dir().join(format!("bloom-native-stack-label-{}", std::process::id()));
    let module = root.join("Sources/Controls");
    std::fs::create_dir_all(&module).unwrap();
    std::fs::write(root.join("Package.bloom"), r#"let package = Package(name: "Controls", platforms: [.android(26)], targets: [.module("Controls")])"#).unwrap();
    std::fs::write(module.join("Card.bloom"), r#"
public struct Place: View {
  let name: String
  let open: () -> Void
  var body: some View {
    VStack { Text(name).testID("name"); HStack { ZStack { Icon(.mapPin2Fill).testID("pin") }.testID("map").label(name).role(.button).onPress { open() } }.label(name) }.label(name)
  }
}
"#).unwrap();
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    std::fs::remove_dir_all(&root).unwrap();
    assert!(
        problems.is_empty(),
        "{}",
        problems.iter().map(|p| p.message.as_str()).collect::<Vec<_>>().join("\n")
    );
    let text: String = files.iter().map(|file| file.text.as_str()).collect();
    assert_eq!(text.matches(".bloomLabel(name").count(), 3, "{text}");
    // The pressed stack with a role is one accessible element, its children merged into it.
    assert_eq!(text.matches(".bloomLabel(name, group = true)").count(), 1, "{text}");
    assert!(text.contains(".bloomTestID(\"map\")") && text.contains(".bloomTestID(\"pin\")"), "{text}");
    assert!(text.contains(".bloomTestID(\"name\")"), "{text}");
    assert!(text.contains(".bloomOnPress(") && text.contains("Icons.mapPin2Fill"), "{text}");
}
