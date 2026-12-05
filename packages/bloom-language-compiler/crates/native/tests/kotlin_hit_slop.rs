//! `.hitSlop` on the Kotlin backend: a view's press already reaches the 48 dp Compose gives every pressed
//! view (a minimum touch target that moves no layout), so the modifier adds no parameter and no wrapper, and
//! is not left as a parameter the runtime has no name for (it was `hitSlop = Tokens.lg`).

fn emit(source: &str) -> (String, Vec<String>) {
    let root = std::env::temp_dir().join(format!("bloom-native-hit-slop-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/Hit");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Hit\",\n  platforms: [.android(26)],\n  targets: [.module(\"Hit\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("Hit.bloom"), source).expect("source");
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    (files.iter().map(|f| f.text.clone()).collect(), problems.into_iter().map(|p| p.message).collect())
}

#[test]
fn a_slop_on_a_pressed_view_adds_no_parameter() {
    let (text, problems) = emit(
        "public struct Hit: View {\n  @State private var n = 0\n  public var body: some View {\n    VStack { Icon(.close) }.onPress { n += 1 }.hitSlop(.lg).hitSlop(.top, .none)\n  }\n}\n",
    );
    assert!(problems.is_empty(), "{problems:?}");
    assert!(!text.contains("hitSlop") && !text.contains("Tokens.lg"), "{text}");
    assert!(text.contains("bloomOnPress"), "{text}");
}
