//! `Sparkline(…).activeIndex($index)` is the line's `activeIndex` binding on Compose: the point a finger scrubs across.
#[test]
fn a_sparklines_active_index_is_its_binding() {
    let root = std::env::temp_dir().join(format!("bloom-native-sparkline-active-{}", std::process::id()));
    let module = root.join("Sources/Lines");
    std::fs::create_dir_all(&module).unwrap();
    std::fs::write(
        root.join("Package.bloom"),
        r#"let package = Package(name: "Lines", platforms: [.android(26)], targets: [.module("Lines")])"#,
    )
    .unwrap();
    std::fs::write(
        module.join("Lines.bloom"),
        r#"public struct Lines: View {
      @State private var hovered: Int? = none
      var body: some View { Sparkline([1.0, 3.0, 2.0]).activeIndex($hovered) }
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
    let call = &code[code.find("Sparkline(").expect("a Sparkline call")..];
    let call = &call[..call.find('\n').unwrap_or(call.len())];
    assert!(call.contains("activeIndex = Binding("), "{call}");
}
