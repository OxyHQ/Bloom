//! Bloom's `Menu` on the Kotlin backend.

fn emit(tag: &str, source: &str) -> (String, Vec<String>) {
    let root = std::env::temp_dir().join(format!("bloom-native-menu-{tag}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/Menus");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Menus\",\n  platforms: [.android(26)],\n  targets: [.module(\"Menus\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("Menus.bloom"), source).expect("source");
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    (files.iter().map(|f| f.text.clone()).collect(), problems.into_iter().map(|p| p.message).collect())
}

/// A row's key chord and a menu's own actions are not drawn on Kotlin yet: each is a problem naming
/// it, not a parameter kotlinc would reject. A row's `.subtitle` and `.keepOpen` and the menu's
/// `.presented` are the runtime's own (the subtitle is not the screen's chrome).
#[test]
fn a_menu_reports_what_it_does_not_draw() {
    let source = "public struct Menus: View {\n  @State var open = false\n  var body: some View {\n    Menu(Text(\"More\")) {\n      Item(\"Copy\").subtitle(\"The link\").keepOpen().shortcut(\"c\")\n    }\n    .presented($open)\n    .actions { }\n  }\n}\n";
    let (text, problems) = emit("report", source);
    assert_eq!(
        problems,
        [
            "kotlin-compose: a menu's `.actions` is not supported by this backend yet",
            "kotlin-compose: a menu row's `.shortcut` is not supported by this backend yet",
        ],
    );
    assert!(text.contains("subtitle = \"The link\""), "{text}");
    assert!(!text.contains("ScreenChrome("), "{text}");
}

/// `.label(title)` names the menu (its trigger's accessibility name), beside the trigger itself.
#[test]
fn a_menus_label_is_its_name() {
    let source = "public struct Menus: View {\n  let title: String\n  var body: some View {\n    Menu(Text(\"More\")) {\n      Item(\"Copy\")\n    }\n    .menuStyle(.prominent).label(title)\n  }\n}\n";
    let (text, problems) = emit("label", source);
    assert!(problems.is_empty(), "{problems:?}");
    assert!(text.contains("label = title"), "{text}");
    assert!(text.contains("menuStyle = MenuStyle.prominent"), "{text}");
}

/// The menu and its actions must be composed inside the owning sheet, including on dismissal.
#[test]
fn a_menu_is_scoped_to_the_sheet_that_displays_it() {
    let source = r#"public struct Menus: View {
  @State var open = false
  var body: some View {
    VStack { Button("Open").onPress { open = true } }
      .sheet(open, {
        BottomSheet {
          Menu(Button("Actions")) { Item("Close").keepOpen().onPress { open = false } }
        }.material(.flat).dragIndicator(.hidden).detached().label("Actions")
      }, { onDismiss: { open = false } })
  }
}"#;
    let (text, problems) = emit("sheet", source);
    assert!(problems.is_empty(), "{problems:?}");
    let (_, sheet) = text.split_once("BloomSheet(open = open, ").expect("native sheet");
    assert!(sheet.contains("onOpenChange = ") && sheet.contains("open = false"), "{text}");
    assert!(sheet.contains("detached = true") && sheet.contains("label = \"Actions\""), "{text}");
    assert!(
        sheet.contains("material = SheetMaterial.flat") && sheet.contains("showDragIndicator = false"),
        "{text}"
    );
    assert!(sheet.contains("\"Actions\"") && sheet.contains("\"Close\""), "{text}");
}

/// A sheet that is a camera's panel: attached, no handle, its top corners 34 and its content to the edges.
#[test]
fn a_sheet_takes_its_corner_and_bleeds() {
    let source = r#"public struct Menus: View {
  @State var open = false
  var body: some View {
    VStack { Text("x") }
      .sheet(open, {
        BottomSheet { Text("panel").safeAreaPadding(.bottom) }
          .material(.flat).detached(false).dragIndicator(.hidden).presentationCornerRadius(34).bleed().backdrop(.clear)
      }, { onDismiss: { open = false } })
  }
}"#;
    let (text, problems) = emit("bleed", source);
    assert!(problems.is_empty(), "{problems:?}");
    let (_, sheet) = text.split_once("BloomSheet(open = open, ").expect("native sheet");
    assert!(sheet.contains("detached = false") && sheet.contains("showDragIndicator = false"), "{text}");
    assert!(sheet.contains("cornerRadius = androidx.compose.ui.unit.Dp((34L).toFloat())"), "{text}");
    assert!(sheet.contains("bleed = true"), "{text}");
    assert!(sheet.contains("backdrop = Colors.transparent"), "{text}");
    // The controls over a bleeding panel keep clear of the gesture bar.
    assert!(sheet.contains(".bloomSafeAreaPadding(\"bottom\")"), "{text}");
}

/// A full-screen editor's sheet the keyboard rises over: it keeps its height (a story's card stays put).
#[test]
fn a_sheet_can_let_the_keyboard_rise_over_it() {
    let source = r#"public struct Menus: View {
  @State var open = false
  var body: some View {
    VStack { Text("x") }
      .sheet(open, {
        BottomSheet { Text("editor") }.sizing(.fullScreen).keyboardAvoiding(false)
      }, { onDismiss: { open = false } })
  }
}"#;
    let (text, problems) = emit("keyboard", source);
    assert!(problems.is_empty(), "{problems:?}");
    let (_, sheet) = text.split_once("BloomSheet(open = open, ").expect("native sheet");
    assert!(sheet.contains("keyboardAvoiding = false"), "{text}");
    // Unsaid, the sheet avoids the keyboard as before.
    let (plain, _) = emit("keyboard-default", &source.replace(".keyboardAvoiding(false)", ""));
    assert!(!plain.contains("keyboardAvoiding"), "{plain}");
}
