//! A flat shell's page (BloomUI's `AppShell(presentation: .flat)`) is the window's own colour: `AiChatShell`'s `plain` reaches Android's
//! shell (its page in the theme's background) and iOS's (whose page is always the background), as the DOM's `data-plain`.
#[test]
fn a_plain_page_reaches_each_native_shell() {
    let root = std::env::temp_dir().join(format!("bloom-chat-shell-plain-{}", std::process::id()));
    let module = root.join("Sources/Screen");
    std::fs::create_dir_all(&module).unwrap();
    std::fs::write(
        root.join("Package.bloom"),
        r#"let package = Package(name: "App", platforms: [.android(26), .iOS(17)], targets: [.module("Screen")])"#,
    )
    .unwrap();
    std::fs::write(
        module.join("Screen.bloom"),
        r#"public struct FlatScreen: View {
      @State private var open = false
      let flat: Bool
      var body: some View {
        AiChatShell(Text("Page"), { sidebar: Text("Menu"), plain: flat }).navOpen($open)
      }
    }"#,
    )
    .unwrap();
    let app = bloom_native::load(&root).unwrap_or_else(|e| panic!("{}", e[0].message));
    let (kotlin, issues) = bloom_native::kotlin::emit_all(&app);
    let (swift, diagnostics) = bloom_native::swift::emit_all(&app);
    std::fs::remove_dir_all(&root).unwrap();
    assert!(issues.is_empty(), "{issues:?}");
    assert!(diagnostics.is_empty(), "{diagnostics:?}");
    let kotlin = kotlin.iter().map(|f| f.text.as_str()).collect::<String>();
    assert!(kotlin.contains("plain = flat"), "{kotlin}");
    let swift = swift.iter().map(|f| f.text.as_str()).collect::<String>();
    assert!(swift.contains("plain: flat"), "{swift}");
}
