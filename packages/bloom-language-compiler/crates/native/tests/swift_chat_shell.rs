#[test]
fn the_sidebar_is_a_real_view_bound_to_the_owners_open_state() {
    let root = std::env::temp_dir().join(format!("bloom-swift-chat-shell-{}", std::process::id()));
    let module = root.join("Sources/Screen");
    std::fs::create_dir_all(&module).unwrap();
    std::fs::write(
        root.join("Package.bloom"),
        r#"let package = Package(name: "App", platforms: [.iOS(17)], targets: [.module("Screen")])"#,
    )
    .unwrap();
    std::fs::write(
        module.join("Screen.bloom"),
        r#"public struct SidebarScreen: View {
      @State private var open = false
      var body: some View {
        AiChatShell(Button("Open").onPress { open = true }, {
          mobileSidebar: Text("Mobile"),
          sidebar: Button("Choose").onPress { open = false },
          sidebarWidth: 276, labels: { closeNavigation: "Close chats" }
        }).navOpen($open)
      }
    }"#,
    )
    .unwrap();
    let app = bloom_native::load(&root).unwrap_or_else(|e| panic!("{}", e[0].message));
    let (files, diagnostics) = bloom_native::swift::emit_all(&app);
    std::fs::remove_dir_all(&root).unwrap();
    assert!(diagnostics.is_empty(), "{diagnostics:?}");
    let out = files.iter().map(|f| f.text.as_str()).collect::<String>();
    for needle in [
        "BloomUI.AiChatShell(Button(",
        "`open` = true",
        "sidebar: { AnyView(Button(",
        "`open` = false",
        "mobileSidebar: { AnyView(Text(",
        "sidebarWidth: 276",
        "closeLabel: \"Close chats\"",
        ".navOpen($open)",
    ] {
        assert!(out.contains(needle), "{out}");
    }
}
