//! `.onBack(action)` on the Kotlin backend: the platform's BACK (Android's button and gesture).

use std::path::PathBuf;

fn package(tag: &str, source: &str) -> PathBuf {
    let root = std::env::temp_dir().join(format!("bloom-native-onback-{tag}-{}", std::process::id()));
    let module = root.join("Sources/Back");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Back\",\n  platforms: [.android(26)],\n  targets: [.module(\"Back\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("Back.bloom"), source).expect("source");
    root
}

fn emit(tag: &str, source: &str, islands: Option<&[String]>) -> String {
    let root = package(tag, source);
    let app = bloom_native::load_modules(&root, &[], islands).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    files.iter().map(|f| f.text.clone()).collect()
}

const STEPS: &str = "public final class Flow {\n  public private(set) var step = 0\n  public var canGoBack: Bool {\n    return step > 0\n  }\n  public func back() {\n    step -= 1\n  }\n}\n";

/// The sign-in's use (oxy-services-bloom): a step back while there is one, else `none`, which
/// leaves BACK to the navigation host and then the activity. The action is the runtime's
/// `OnBack`, given once per composition, before the view it is on.
#[test]
fn on_back_is_the_platforms_back_while_set() {
    let source = format!(
        "{STEPS}public struct SignIn: View {{\n  let flow: Flow\n  var body: some View {{\n    VStack {{ Text(\"Password\") }}\n    .onBack(flow.canGoBack ? {{ flow.back() }} : none)\n  }}\n}}\n"
    );
    let text = emit("set", &source, None);
    let back = text
        .find("OnBack((if (flow.canGoBack) ({ flow.back() }) else null))")
        .unwrap_or_else(|| panic!("{text}"));
    let stack = text.find("VStack(").unwrap_or_else(|| panic!("{text}"));
    assert!(back < stack, "the handler registers before the view's content: {text}");
}

/// Inner wins: an outer view's `OnBack` is drawn before its content, so a view inside registers
/// later, and Compose's back dispatcher runs the handler registered last. A view's own `func`
/// is called from a lambda; an `async` one in the view's scope.
#[test]
fn the_innermost_on_back_registers_last() {
    let source = "public struct Screen: View {\n  @State var open = false\n  let close: () -> Unit\n  func shut() async {\n    open = false\n  }\n  var body: some View {\n    VStack {\n      if open {\n        Text(\"Menu\").onBack(shut)\n      }\n    }\n    .onBack { close() }\n  }\n}\n";
    let text = emit("inner", source, None);
    let outer = text.find("OnBack({ close() })").unwrap_or_else(|| panic!("{text}"));
    let inner = text.find("OnBack({ scope.launch { shut() } })").unwrap_or_else(|| panic!("{text}"));
    assert!(outer < inner, "{text}");
}

/// In an island the host's screen (React Native's) handles BACK, as it draws the rest of the
/// screen's chrome: nothing is emitted and nothing is reported.
#[test]
fn an_island_leaves_back_to_its_host() {
    let source = "public struct Back: View {\n  let close: () -> Unit\n  var body: some View {\n    Text(\"Hi\").onBack { close() }\n  }\n}\n";
    let text = emit("island", source, Some(&["Back".to_string()]));
    assert!(!text.contains("OnBack("), "{text}");
}

/// On the native host the screen's root view's `.onBack` is also the top toolbar's back arrow
/// (`ScreenChrome`'s `TopToolbar`), beside the platform's BACK.
#[test]
fn the_root_views_on_back_is_the_top_toolbars_back_arrow() {
    let source = "public struct Screen: View {\n  let close: () -> Unit\n  var body: some View {\n    VStack { Text(\"Hi\") }\n    .onBack { close() }\n  }\n}\n";
    let text = emit("root", source, None);
    assert!(text.contains("OnBack({ close() })"), "{text}");
    assert!(text.contains("TopToolbar(onBack = { close() }"), "{text}");
    assert_eq!(text.matches("ScreenChrome(").count(), 1, "{text}");
}

/// An inner view's `.onBack` (a "Leave?" confirmation box) is only the platform's BACK: no
/// top toolbar of its own inside the screen, and the screen's root keeps its arrow.
#[test]
fn an_inner_views_on_back_is_only_the_platforms_back() {
    let source = "public struct Screen: View {\n  @State var confirming = false\n  let close: () -> Unit\n  func dismiss() {\n    confirming = false\n  }\n  var body: some View {\n    VStack {\n      if confirming {\n        VStack { Text(\"Leave?\") }\n        .onBack(dismiss)\n      }\n    }\n    .onBack { close() }\n  }\n}\n";
    let text = emit("inner-box", source, None);
    assert!(text.contains("OnBack({ dismiss() })"), "{text}");
    assert!(!text.contains("TopToolbar(onBack = { dismiss() }"), "{text}");
    assert!(text.contains("TopToolbar(onBack = { close() }"), "{text}");
    assert_eq!(text.matches("ScreenChrome(").count(), 1, "{text}");
}
