//! `.when(.lg) { v in … }` on the Kotlin backend: a breakpoint is the window's width in dp (the web's min-width media
//! query at the same rung), and a variant's `v.hidden()` decides the one `.bloomHidden(…)` of the view, the last
//! variant that holds deciding, as the variant overrides the chain before it.

mod scratch;

fn emit(source: &str) -> (String, Vec<String>) {
    // One directory per test: they run in threads of the same process.
    let name = std::thread::current().name().unwrap_or("test").replace("::", "-");
    let root = std::env::temp_dir().join(format!("bloom-native-when-width-{}-{name}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/Shell");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Shell\",\n  platforms: [.android(26)],\n  targets: [.module(\"Shell\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("Shell.bloom"), source).expect("source");
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    (files.iter().map(|f| f.text.clone()).collect(), problems.into_iter().map(|p| p.message).collect())
}

#[test]
fn a_view_hidden_from_a_width_reads_the_windows_width() {
    let (text, problems) = emit(
        "public struct Shell: View {\n  public var body: some View {\n    HStack {\n      Text(\"bar\").when(.lg) { v in v.hidden() }\n    }\n  }\n}\n",
    );
    assert!(problems.is_empty(), "{problems:?}");
    assert!(
        text.contains(".bloomHidden(if (Environment.windowWidthDp >= 1024) true else (false))"),
        "{text}"
    );
}

#[test]
fn a_variant_that_shows_overrides_the_hidden_before_it() {
    let (text, problems) = emit(
        "public struct Shell: View {\n  public var body: some View {\n    HStack {\n      Text(\"side\").hidden().when(.lg) { v in v.hidden(false) }\n    }\n  }\n}\n",
    );
    assert!(problems.is_empty(), "{problems:?}");
    assert!(
        text.contains(".bloomHidden(if (Environment.windowWidthDp >= 1024) false else (true))"),
        "{text}"
    );
}

#[test]
fn a_width_variant_changes_layout_too() {
    let (text, problems) = emit(
        "public struct Shell: View {\n  public var body: some View {\n    VStack { Text(\"main\") }.when(.xl) { v in v.padding(.horizontal, .lg) }\n  }\n}\n",
    );
    assert!(problems.is_empty(), "{problems:?}");
    assert!(text.contains("if (Environment.windowWidthDp >= 1280) Modifier"), "{text}");
}

/// BloomUI's `AppShell` (docs/adr/0008) is this one source on Android too: its sidebar and context are hidden below `lg`,
/// its bar from it. It is read in its package (`ui/`, with the `Deck` and the `Sidebar` it draws), copied under `target/`.
#[test]
fn the_app_shell_emits_for_android() {
    let ui = scratch::fixture("../../../../ui");
    let program = bloom_native::load(&ui).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    // The Deck's own nodes (`DeckHandle`, `DeckPanel`, `DeckRow`) are not on Android yet: nothing else may be missing.
    let problems: Vec<String> =
        problems.into_iter().map(|p| p.message).filter(|m| !m.contains("the `Deck")).collect();
    assert!(problems.is_empty(), "{problems:?}");
    let shell = files.iter().find(|f| f.text.contains("fun AppShell(")).map(|f| f.text.as_str());
    let shell = shell.unwrap_or_else(|| panic!("no AppShell among {} files", files.len()));
    assert!(shell.contains("Environment.windowWidthDp >= 1024"), "{shell}");
    assert!(shell.contains(".bloomHidden("), "{shell}");
    // `menuButton`: the main screen's root toolbars lead with the sidebar's menu button (`LocalRootToolbarLeading`, `Chrome.kt`), which is hidden from the
    // width the sidebar docks at (768 under the reveal drawer, `lg` under the overlay one): the window's width, read as it composes.
    assert!(shell.contains("LocalRootToolbarLeading provides"), "{shell}");
    assert!(shell.contains("SidebarMenuButton("), "{shell}");
    let button = files.iter().find(|f| f.text.contains("fun SidebarMenuButton(")).map(|f| f.text.as_str());
    let button = button.unwrap_or_else(|| panic!("no SidebarMenuButton among {} files", files.len()));
    assert!(button.contains("Environment.windowWidthDp >= 768"), "{button}");
    assert!(button.contains("Environment.windowWidthDp >= 1024"), "{button}");
}

/// `.rootToolbarLeading { view }` on any view: Compose's `LocalRootToolbarLeading` around it, the composable that draws the view; `none` is `null`.
#[test]
fn a_root_toolbar_leading_is_a_composition_local() {
    let (text, problems) = emit(
        "public struct Shell: View {\n  let menu: Bool\n  public var body: some View {\n    VStack {\n      Text(\"main\")\n      VStack { Text(\"player\") }.rootToolbarLeading(none)\n      VStack { Text(\"tab\") }.rootToolbarLeading { Text(\"own\") }\n    }\n    .rootToolbarLeading(menu ? { Text(\"menu\") } : none)\n  }\n}\n",
    );
    assert!(problems.is_empty(), "{problems:?}");
    assert!(text.contains("LocalRootToolbarLeading provides (if (menu) ({"), "{text}");
    assert!(text.contains("LocalRootToolbarLeading provides null"), "{text}");
    // A trailing builder too.
    assert_eq!(text.matches("LocalRootToolbarLeading provides").count(), 3, "{text}");
    let chrome = std::fs::read_to_string(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../../runtime/android/so/oxy/bloom/ui/Chrome.kt"
    ))
    .unwrap();
    assert!(chrome.contains(
        "val LocalRootToolbarLeading = staticCompositionLocalOf<(@Composable () -> Unit)?> { null }"
    ));
    // A root screen's toolbar (no Back, no sheet's close) draws it first, where Back is.
    assert!(chrome.contains(
        "val rootLeading = if (back == null && sheetClose == null) LocalRootToolbarLeading.current else null"
    ));
    let sheets = std::fs::read_to_string(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../../runtime/android/so/oxy/bloom/ui/Sheets.kt"
    ))
    .unwrap();
    assert_eq!(sheets.matches("LocalRootToolbarLeading provides null").count(), 2);
}

#[test]
fn a_state_is_still_reported() {
    let (_, problems) = emit(
        "public struct Shell: View {\n  public var body: some View {\n    Text(\"x\").when(.pressed) { v in v.opacity(.half) }\n  }\n}\n",
    );
    assert!(problems.iter().any(|p| p.contains("pressed")), "{problems:?}");
}

/// `SVGIcon("M…", "0 0 24 24")`: a vector mark of path data in a view box, as large as its frame, filled with the foreground.
#[test]
fn a_vector_mark_emits_for_android() {
    let (text, problems) = emit(
        "public struct Shell: View {\n  public var body: some View {\n    SVGIcon(\"M0 0H10V4Z\", \"0 0 10 4\").foreground(.primary).frame(height: \"3xl\")\n  }\n}\n",
    );
    assert!(problems.is_empty(), "{problems:?}");
    assert!(text.contains("SVGIcon(\"M0 0H10V4Z\", \"0 0 10 4\""), "{text}");
}

/// `.replacesRootToolbarLeading(active) { view }`: while `active`, the view in place of the shell's control within; otherwise the control
/// around, read where the value is provided (`LocalRootToolbarLeading.current`), so the shell's comes back as it was.
#[test]
fn a_state_replaces_the_root_toolbar_leading_while_it_lasts() {
    let (text, problems) = emit(
        "public struct Chats: View {\n  @State private var selecting = false\n  public var body: some View {\n    VStack { Text(\"chats\") }\n    .replacesRootToolbarLeading(selecting) { Text(\"close\").onPress { selecting = false } }\n  }\n}\n",
    );
    assert!(problems.is_empty(), "{problems:?}");
    assert!(text.contains("LocalRootToolbarLeading provides (if (selecting) ({"), "{text}");
    assert!(text.contains("}) else LocalRootToolbarLeading.current)"), "{text}");
}
