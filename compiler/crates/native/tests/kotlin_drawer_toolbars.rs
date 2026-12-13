//! A drawer with a bar of its own at each end (`tests/drawer-toolbars`): the header is a view of the app's in a `content` top toolbar, the foot a view
//! of the app's in `.bottomToolbar`, both fading the list behind them (`softToolbar`), and a root stack that holds a scroll of its own is the canvas.

mod scratch;

fn emit(root: &str) -> String {
    let root = scratch::fixture(root.trim_start_matches("tests/"));
    let app = bloom_native::load(&root).unwrap_or_else(|problems| panic!("{}", problems[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    files.iter().map(|file| file.text.as_str()).collect()
}

/// `TopToolbar(Header()).presentation(.content)`: the view is the bar, drawn across the row with no capsule and no title.
#[test]
fn a_content_top_toolbar_is_the_view_across_the_row() {
    let text = emit("tests/drawer-toolbars");
    assert!(
        text.contains("TopToolbar(titleView = {\n        Header()\n      }, presentation = TopToolbarPresentation.content, backLabel = String__common(CommonString.back), scrollEdge = ScrollEdge.softToolbar)"),
        "{text}"
    );
    // The foot asks for the same fade.
    assert!(text.contains("bottomToolbarScrollEdge = ScrollEdge.softToolbar"), "{text}");
}

/// A root stack with a list that grows is not wrapped in a second vertical scroll (the list would get no height); a stack without one still is (a list
/// under other views is the screen's scroll, `virtual_list_in_screen`), and `.screenScroll(.auto)` asks for the wrapper by name.
#[test]
fn a_root_stack_that_holds_its_own_scroll_is_the_canvas() {
    let text = emit("tests/drawer-toolbars");
    let stacked =
        text.split("fun StackedDrawer").nth(1).expect("StackedDrawer").split("\n}\n").next().unwrap();
    assert!(!stacked.contains("ScrollView {"), "the stack was wrapped in a scroll: {stacked}");
    assert!(stacked.contains("ScrollView(modifier = Modifier.weight(1f))"), "{stacked}");
    let source = "public struct Plain: View {\n  public var body: some View {\n    VStack {\n      Text(\"a\")\n    }.bottomToolbar(Text(\"foot\"), { placement: \"overlay\" })\n  }\n}\n";
    let root = std::env::temp_dir().join(format!("bloom-native-drawer-{}", std::process::id()));
    std::fs::create_dir_all(root.join("Sources/Plain")).unwrap();
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Plain\",\n  platforms: [.android(26)],\n  targets: [.module(\"Plain\")]\n)\n",
    )
    .unwrap();
    std::fs::write(root.join("Sources/Plain/Plain.bloom"), source).unwrap();
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let plain: String = files.iter().map(|file| file.text.as_str()).collect();
    assert!(plain.contains("ScrollView {"), "a stack with no scroll of its own keeps its wrapper: {plain}");
}

/// The runtime holds what the emitted code names: the `content`, `section` and `media` presentations, the bottom fade's hold, and the room a content bar measures.
#[test]
fn the_runtime_has_the_content_bar_and_the_bottom_fade() {
    let chrome = std::fs::read_to_string(
        std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../../runtime/android/so/oxy/bloom/ui/Chrome.kt"),
    )
    .expect("Chrome.kt");
    assert!(chrome.contains(
        "enum class TopToolbarPresentation { floating, bar, navigation, content, section, media }"
    ));
    assert!(chrome.contains("bottomHold: Dp = 0.dp"));
    assert!(chrome.contains("LocalTopToolbarContentHeight"));
}
