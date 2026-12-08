//! Each shape of the canonical button has a typed argument on the Compose renderer.
#[test]
fn button_shapes_are_control_tokens() {
    let root = std::env::temp_dir().join(format!("bloom-native-button-shape-{}", std::process::id()));
    let module = root.join("Sources/Controls");
    std::fs::create_dir_all(&module).unwrap();
    std::fs::write(root.join("Package.bloom"), r#"let package = Package(name: "Controls", platforms: [.android(26)], targets: [.module("Controls")])"#).unwrap();
    std::fs::write(
        module.join("Controls.bloom"),
        r#"public struct Controls: View {
      var body: some View { VStack {
        Button(Icon(.check)).shape(.circle).label("Check")
        Button(Text("Save")).shape(.pill)
        Button(Text("Count")).shape(.fit).decoration(Text("Light"))
      } }
    }"#,
    )
    .unwrap();
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let (swift, swift_problems) = bloom_native::swift::emit_all(&app);
    assert!(swift_problems.is_empty());
    let swift: String = swift.iter().map(|file| file.text.as_str()).collect();
    assert_eq!(swift.matches(r#".decoration(Text("Light"))"#).count(), 1, "{swift}");
    std::fs::remove_dir_all(&root).unwrap();
    assert!(problems.is_empty());
    let code: String = files.iter().map(|file| file.text.as_str()).collect();
    let start = code.find("decoration = {").expect("decoration slot");
    assert!(
        code[start..].trim_start_matches("decoration = {").trim_start().starts_with(r#"Text("Light")"#),
        "{code}"
    );
    for shape in ["circle", "pill", "fit"] {
        assert!(code.contains(&format!("shape = ButtonShape.{shape}")), "{code}");
    }
}
