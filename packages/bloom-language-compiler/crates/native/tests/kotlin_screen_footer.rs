//! A screen's own chrome on Kotlin: `.footer`, `.replacesBottomBar` and `.headerPlacement`.

#[test]
fn a_screens_footer_replaces_the_bar_and_its_header_overlays_the_content() {
    let root = std::env::temp_dir().join(format!("bloom-native-footer-{}", std::process::id()));
    let module = root.join("Sources/Footer");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Footer\",\n  platforms: [.android(26)],\n  targets: [.module(\"Footer\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("Footer.bloom"),
        "public struct Home: View {\n\
         \x20 let signedIn: Bool\n\
         \x20 var body: some View {\n\
         \x20   Text(\"Feed\")\n\
         \x20     .footer {\n\
         \x20       Text(\"Sign in\")\n\
         \x20     }\n\
         \x20     .replacesBottomBar(!signedIn)\n\
         \x20 }\n\
         }\n\
         public struct Conversation: View {\n\
         \x20 @State var draft: String = \"\"\n\
         \x20 var body: some View {\n\
         \x20   ScrollView { Text(\"Body\") }\n\
         \x20     .footer(Composer($draft).layout(\"chat\"), { keyboard: \"follow\", placement: \"overlay\", scrollEdge: \"none\" })\n\
         \x20 }\n\
         }\n\
         public struct Profile: View {\n\
         \x20 let banner: Bool\n\
         \x20 var body: some View {\n\
         \x20   Text(\"Profile\")\n\
         \x20     .title(\"Nate\")\n\
         \x20     .headerPlacement(banner ? .overlay : .inset)\n\
         \x20 }\n\
         }\n",
    )
    .expect("source");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let (apple, _) = bloom_native::swift::emit_all(&app);
    let apple: String = apple.iter().map(|file| file.text.as_str()).collect();
    assert!(apple.contains(".bloomScreenFooter(placement: .overlay, keyboard: .follow, scrollEdge: .none)"), "{apple}");
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    // A footer alone draws no header; it is the screen's own argument, as is its bar's replacement.
    assert!(text.contains("ScreenChrome(header = null, footer = {"), "{text}");
    assert!(text.contains("footerKeyboard = FooterKeyboard.follow"), "{text}");
    assert!(text.contains("footerPlacement = ChromePlacement.overlay"), "{text}");
    assert!(text.contains("footerScrollEdge = ScrollEdge.none"), "{text}");
    assert!(text.contains("PortableComposer(draft = Binding("), "{text}");
    assert!(text.contains("replacesBottomBar = !signedIn"), "{text}");
    assert!(
        text.contains("headerPlacement = (if (banner) ChromePlacement.overlay else ChromePlacement.inset)"),
        "{text}"
    );
}

#[test]
fn a_floating_page_footer_groups_live_actions_in_the_screen_dock() {
    let root = std::env::temp_dir().join(format!("bloom-floating-page-footer-{}", std::process::id()));
    let module = root.join("Sources/Footer");
    std::fs::create_dir_all(&module).unwrap();
    std::fs::write(root.join("Package.bloom"),
        "let package = Package(name: \"Footer\", platforms: [.iOS(17), .android(26)], targets: [.module(\"Footer\")])").unwrap();
    std::fs::write(module.join("Actions.bloom"), r#"public struct Actions: View {
        @State var selected = "Ready"
        var body: some View {
            Text(selected).footer {
                PageFooter(Button("New").onPress { selected = "New" },
                    ToolbarGroup(Button("Search"), Button("Account"))).presentation(.floating)
            }
        }
    }"#).unwrap();
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (android, errors) = bloom_native::kotlin::emit_all(&app);
    assert!(errors.is_empty(), "{errors:?}");
    let kotlin = android.iter().map(|f| f.text.as_str()).collect::<String>();
    assert!(kotlin.contains("PageFooter(presentation = HeaderPresentation.floating"), "{kotlin}");
    assert!(kotlin.contains("ButtonGroup(content ="), "{kotlin}");
    let (apple, errors) = bloom_native::swift::emit_all(&app);
    assert!(errors.is_empty(), "{errors:?}");
    let swift = apple.iter().map(|f| f.text.as_str()).collect::<String>();
    assert!(swift.contains(".bloomScreenFooter(placement: .inset"), "{swift}");
    assert!(swift.contains("BloomUI.PageFooter {"), "{swift}");
    assert!(swift.contains("BloomUI.ToolbarGroup {"), "{swift}");
    std::fs::remove_dir_all(root).unwrap();
}
