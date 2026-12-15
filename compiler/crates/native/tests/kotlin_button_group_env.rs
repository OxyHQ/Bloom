//! `@Environment(\.isInButtonGroup)` on Kotlin: the runtime's `Environment.isInButtonGroup`, what `ButtonGroup` provides
//! (`LocalButtonGroup`) to the segments inside it.

#[test]
fn a_view_reads_the_runtimes_value() {
    let root = std::env::temp_dir().join(format!("bloom-native-button-group-env-{}", std::process::id()));
    let module = root.join("Sources/Rows");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Rows\",\n  platforms: [.android(26)],\n  targets: [.module(\"Rows\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("Row.bloom"),
        "public struct Segment: View {\n  @Environment(\\.isInButtonGroup) var grouped\n  public var body: some View {\n    Text(grouped ? \"in\" : \"out\")\n  }\n}\n",
    )
    .expect("source");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert!(problems.is_empty(), "{problems:?}");
    assert!(text.contains("val grouped = Environment.isInButtonGroup"), "{text}");
    let runtime = std::fs::read_to_string(
        std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../../runtime/android/so/oxy/bloom/ui/Modifiers.kt"),
    )
    .expect("Modifiers.kt");
    assert!(runtime.contains("val isInButtonGroup: Boolean"), "the runtime has the value");
}

#[test]
fn one_size_reaches_labelled_and_icon_buttons_across_a_view_boundary() {
    let root = std::env::temp_dir().join(format!("bloom-native-group-size-{}", std::process::id()));
    let module = root.join("Sources/Rows");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Rows\",\n  platforms: [.android(26)],\n  targets: [.module(\"Rows\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("Row.bloom"),
        r#"public struct Share: View {
  @Environment(\.controlSize) var inherited
  public var body: some View {
    Button(Icon(.shareForward)).shape(.circle).label("Share")
  }
}
public struct Actions: View {
  public var body: some View {
    HStack {
      Button("Play")
      Share()
      ButtonGroup {
        Button("Info")
        Button(icon: .more)
      }.size(.sm)
      ButtonGroup { Button("One") }.separated()
      ButtonGroup { Button("Two") }.separated(false)
    }.controlSize(.lg)
  }
}
"#,
    )
    .expect("source");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert!(problems.is_empty(), "{problems:?}");
    assert!(text.contains("LocalBloomControlSize provides ControlSize.lg"), "{text}");
    assert!(text.contains("val inherited = Environment.controlSize"), "{text}");
    assert!(text.contains("ButtonGroup(size = ControlSize.sm"), "{text}");
    assert!(text.contains("ButtonGroup(separated = true"), "{text}");
    assert!(text.contains("ButtonGroup(separated = false"), "{text}");
    assert!(!text.contains("HStack(size ="), "{text}");
}
