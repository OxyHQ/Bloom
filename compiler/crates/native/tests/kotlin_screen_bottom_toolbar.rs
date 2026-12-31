//! A screen's own chrome on Kotlin: `.bottomToolbar` (its own bar, in the tabs' place unless `{ tabs: … }` keeps them under it) and
//! `.topToolbarPlacement`.

#[test]
fn a_screens_bottom_toolbar_replaces_the_bar_and_its_top_toolbar_overlays_the_content() {
    let root = std::env::temp_dir().join(format!("bloom-native-bottom-toolbar-{}", std::process::id()));
    let module = root.join("Sources/BottomToolbar");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"BottomToolbar\",\n  platforms: [.android(26)],\n  targets: [.module(\"BottomToolbar\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("BottomToolbar.bloom"),
        "public struct Home: View {\n\
         \x20 let signedIn: Bool\n\
         \x20 var body: some View {\n\
         \x20   Text(\"Feed\")\n\
         \x20     .bottomToolbar(Text(\"Sign in\"), { tabs: signedIn })\n\
         \x20 }\n\
         }\n\
         public struct Banner: View {\n\
         \x20 var body: some View {\n\
         \x20   Text(\"Compose\")\n\
         \x20     .bottomToolbar {\n\
         \x20       Text(\"Publish\")\n\
         \x20     }\n\
         \x20 }\n\
         }\n\
         public struct Conversation: View {\n\
         \x20 @State var draft: String = \"\"\n\
         \x20 var body: some View {\n\
         \x20   ScrollView { Text(\"Body\") }\n\
         \x20     .bottomToolbar(Composer($draft).layout(\"chat\"), { keyboard: \"follow\", placement: \"overlay\", scrollEdge: \"none\" })\n\
         \x20 }\n\
         }\n\
         public struct Panel: View {\n\
         \x20 var body: some View {\n\
         \x20   Text(\"Reader\").bottomToolbar(Text(\"Controls\"), { placement: \"overlay\", scope: \"panel\", keyboard: \"follow\", scrollEdge: \"soft\" })\n\
         \x20 }\n\
         }\n\
         public struct Welcome: View {\n\
         \x20 let empty: Bool\n\
         \x20 let compact: Bool\n\
         \x20 let behavior: String\n\
         \x20 var body: some View {\n\
         \x20   Text(\"Message\").bottomToolbar(Text(\"Composer\"), { placement: (empty ? \"inset\" : compact ? \"overlay\" : \"inline\"), scrollEdge: empty ? \"soft\" : \"none\", keyboard: behavior, tabs: true })\n\
         \x20 }\n\
         }\n\
         public struct Profile: View {\n\
         \x20 let banner: Bool\n\
         \x20 var body: some View {\n\
         \x20   Text(\"Profile\")\n\
         \x20     .title(\"Nate\")\n\
         \x20     .topToolbarPlacement(banner ? .overlay : .inset)\n\
         \x20 }\n\
         }\n",
    )
    .expect("source");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let (apple, swift_problems) = bloom_native::swift::emit_all(&app);
    assert!(swift_problems.is_empty(), "{:?}", swift_problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let apple: String = apple.iter().map(|file| file.text.as_str()).collect();
    assert!(
        apple
            .contains(".bloomScreenBottomToolbar(placement: .overlay, keyboard: .follow, scrollEdge: .soft)"),
        "{apple}"
    );
    assert!(
        apple
            .contains(".bloomScreenBottomToolbar(placement: .overlay, keyboard: .follow, scrollEdge: .none)"),
        "{apple}"
    );
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    // A bottom toolbar alone draws no top toolbar; it is the screen's own argument (in the tabs' place), as is whether the tabs stay under it.
    assert!(text.contains("ScreenChrome(topToolbar = null, bottomToolbar = {"), "{text}");
    assert!(
        text.contains("ScreenChrome(topToolbar = null, bottomToolbarTabs = signedIn, bottomToolbar = {"),
        "{text}"
    );
    assert!(text.contains("bottomToolbarKeyboard = BottomToolbarKeyboard.follow"), "{text}");
    assert!(text.contains("bottomToolbarPlacement = ChromePlacement.overlay"), "{text}");
    assert!(text.contains("bottomToolbarScrollEdge = ScrollEdge.none"), "{text}");
    assert!(apple.contains("placement: (empty ? .inset : (compact ? .overlay : .inset))"), "{apple}");
    assert!(apple.contains("keyboard: (BloomBottomToolbarKeyboard(rawValue: behavior) ?? .hide)"), "{apple}");
    assert!(apple.contains("scrollEdge: (empty ? .soft : .none), tabs: true"), "{apple}");
    assert!(text.contains("bottomToolbarPlacement = (if (empty) ChromePlacement.inset else (if (compact) ChromePlacement.overlay else ChromePlacement.inset))"), "{text}");
    assert!(
        text.contains("bottomToolbarScrollEdge = (if (empty) ScrollEdge.soft else ScrollEdge.none)"),
        "{text}"
    );
    assert!(text.contains("bottomToolbarKeyboard = ((behavior).let { token -> BottomToolbarKeyboard.entries.firstOrNull { it.name == token } ?: BottomToolbarKeyboard.hide })"), "{text}");
    assert!(text.contains("PortableComposer(draft = Binding("), "{text}");
    assert!(!text.contains("replacesBottomBar"), "{text}");
    assert!(
        text.contains(
            "topToolbarPlacement = (if (banner) ChromePlacement.overlay else ChromePlacement.inset)"
        ),
        "{text}"
    );
}

#[test]
fn a_floating_bottom_toolbar_groups_live_actions_in_the_screen_dock() {
    let root = std::env::temp_dir().join(format!("bloom-floating-bottom-toolbar-{}", std::process::id()));
    let module = root.join("Sources/BottomToolbar");
    std::fs::create_dir_all(&module).unwrap();
    std::fs::write(root.join("Package.bloom"),
        "let package = Package(name: \"BottomToolbar\", platforms: [.iOS(17), .android(26)], targets: [.module(\"BottomToolbar\")])").unwrap();
    std::fs::write(
        module.join("Actions.bloom"),
        r#"public struct Actions: View {
        @State var selected = "Ready"
        var body: some View {
            Text(selected).bottomToolbar {
                BottomToolbar(Button("New").onPress { selected = "New" },
                    ToolbarGroup(Button("Search"), Button("Account"))).presentation(.floating)
            }
        }
    }"#,
    )
    .unwrap();
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (android, errors) = bloom_native::kotlin::emit_all(&app);
    assert!(errors.is_empty(), "{errors:?}");
    let kotlin = android.iter().map(|f| f.text.as_str()).collect::<String>();
    assert!(kotlin.contains("BottomToolbar(presentation = TopToolbarPresentation.floating"), "{kotlin}");
    assert!(kotlin.contains("ButtonGroup(content ="), "{kotlin}");
    let (apple, errors) = bloom_native::swift::emit_all(&app);
    assert!(errors.is_empty(), "{errors:?}");
    let swift = apple.iter().map(|f| f.text.as_str()).collect::<String>();
    assert!(swift.contains(".bloomScreenBottomToolbar(placement: .inset"), "{swift}");
    assert!(swift.contains("BloomUI.BottomToolbar {"), "{swift}");
    assert!(swift.contains("BloomUI.ToolbarGroup {"), "{swift}");
    std::fs::remove_dir_all(root).unwrap();
}
