//! `.focusSection(false)`: a section entered at its `.defaultFocus()` view every time (a TV's rail, on the destination in front),
//! where `.focusSection()` returns to the view it left. The runtime takes whether it remembers (`bloomFocusSection(remembers)`).

fn emit(source: &str) -> String {
    // One directory per test: they run in threads of the same process.
    let name = std::thread::current().name().unwrap_or("test").replace("::", "-");
    let root = std::env::temp_dir().join(format!("bloom-native-focus-section-{}-{name}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/Rail");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Rail\",\n  platforms: [.android(26)],\n  targets: [.module(\"Rail\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("Rail.bloom"), source).expect("source");
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.into_iter().map(|p| p.message).collect::<Vec<_>>());
    files.iter().map(|f| f.text.clone()).collect()
}

#[test]
fn a_section_that_does_not_remember_is_entered_at_its_default() {
    let text = emit(
        "public struct Rail: View {\n  public var body: some View {\n    VStack(alignment: .leading, spacing: .none) {\n      Text(\"Home\")\n    }\n    .focusSection(false)\n  }\n}\n",
    );
    assert!(text.contains(".bloomFocusSection(false)"), "{text}");
    let runtime = std::fs::read_to_string(
        std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../../runtime/android/so/oxy/bloom/ui/Focus.kt"),
    )
    .expect("Focus.kt");
    assert!(
        runtime.contains("fun Modifier.bloomFocusSection(remembers: Boolean = true)"),
        "the runtime takes it"
    );
}
