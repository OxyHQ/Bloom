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
    let inner = text.find("OnBack({ bloomScope.launch { shut() } })").unwrap_or_else(|| panic!("{text}"));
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

/// A screen pushed over another draws Back by itself, the stack's, unless `.navigationBarBackButtonHidden()`
/// takes it away: the language had no way to say either, so a screen wrote its own button.
#[test]
fn a_pushed_screen_draws_back_unless_it_hides_it() {
    let source = "public enum Route: Routable {\n  case home\n  case about\n}\n\n\
        public struct App: View {\n  public var body: some View {\n    NavigationStack(root: Route.home) { route in\n      switch route {\n      case .home: Text(\"Home\").title(\"Home\")\n      case .about: Text(\"About\").title(\"About\").navigationBarBackButtonHidden()\n      }\n    }\n  }\n}\n";
    let text = emit("hidden", source, None);
    assert!(text.contains("TopToolbar(title = \"Home\")"), "{text}");
    assert!(text.contains("TopToolbar(title = \"About\", backHidden = true)"), "{text}");
}

fn runtime(file: &str) -> String {
    let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../../../runtime/android/so/oxy/bloom/ui")
        .join(file);
    std::fs::read_to_string(&path).unwrap_or_else(|e| panic!("{}: {e}", path.display()))
}

/// The contract the runtime holds for `.onBack` on a stack (Android's predictive back): on a screen
/// of a `NavigationStack` the gesture is a `PredictiveBackHandler` that moves the screen and then
/// runs the action, never a plain `BackHandler` that takes the gesture from the stack (the app left
/// instead of going back); the stack says which screen is in front, so a covered screen's `.onBack`
/// is out of the way; and a pushed screen's top toolbar draws Back by itself.
#[test]
fn on_back_follows_the_stacks_predictive_gesture() {
    let back = runtime("Back.kt");
    assert!(back.contains("PredictiveBackHandler(enabled = enabled) { progress -> screen.follow("), "{back}");
    assert!(
        back.contains("BackHandler(enabled = enabled)"),
        "outside a stack it stays the platform's: {back}"
    );
    let navigation = runtime("Navigation.kt");
    assert!(
        navigation.contains("LocalBackInFront provides (parentInFront && nav.top() === entry)"),
        "{navigation}"
    );
    assert!(
        navigation.contains("LocalBackInFront provides (parentInFront && nav.top() == null)"),
        "{navigation}"
    );
    assert!(
        navigation.contains("LocalScreenBack provides null"),
        "a child stack at its root must not drag its parent"
    );
    assert!(
        navigation.contains("host.active = { latestFront.value &&"),
        "covered panels must leave Back to the foreground"
    );
    assert!(navigation.contains("LocalScreenBack provides back"), "{navigation}");
    let follow = &navigation[navigation.find("suspend fun follow(").expect("follow")..];
    let follow = &follow[..follow.find("\n  }\n}").expect("end")];
    // The screen follows the finger as the stack's own handler does, then the action decides.
    assert!(follow.contains("if (nav.depthMotion && !entry.sheet) PREVIEW else 0.9f"), "{follow}");
    assert!(follow.contains("!entry.leaving && !nav.reducedMotion"), "{follow}");
    assert!(follow.contains("entry.out.snapTo(event.progress.coerceIn(0f, 1f) * limit)"), "{follow}");
    let depth = &navigation[navigation
        .find("fun androidx.compose.ui.graphics.GraphicsLayerScope.depthOfPage(")
        .expect("depth")..];
    let depth = &depth[..depth.find("\n}").expect("end")];
    assert!(depth.contains("translationX = 0f") && depth.contains("scaleY = scaleX"), "{depth}");
    assert!(follow.contains("action()"), "{follow}");
    assert!(
        follow.contains("if (!entry.leaving)"),
        "an action that does not take the screen away brings it back: {follow}"
    );
    let chrome = runtime("Chrome.kt");
    // The stack's Back, unless the toolbar or the screen around it hides it (`.navigationBarBackButtonHidden`).
    assert!(chrome.contains("val hidden = backHidden || LocalBackHidden.current"), "{chrome}");
    assert!(chrome.contains("onBack ?: if (pushed && !hidden) ::dismiss else null"), "{chrome}");
}

/// A depth preview only retains the immediate predecessor of a push. A restored
/// history, a TV and the split view have no such hidden gesture surface.
#[test]
fn a_covered_back_preview_has_no_input_or_accessibility_region() {
    let nav = runtime("Navigation.kt");
    assert!(nav.contains("val pushedOverPage = !shown && !sheet"));
    assert!(nav.contains("depthMotion && !split && !nav.tv && !nav.reducedMotion"));
    assert!(nav.contains("nav.entries.lastOrNull()?.pushedOverPage == true"));
    assert!(nav.contains("nav.entries.lastIndex - 1"));
    assert!(nav.contains("preview = preview == -1"));
    assert!(nav.contains("preview = preview == index && !entry.sheet"));
    let layer = nav.split_once("private fun Layer(").expect("layer").1;
    let layer = layer.split_once("\n}").expect("end of layer").0;
    assert!(layer.contains("preview && !inFront") && layer.contains("clearAndSetSemantics"));
    assert!(layer.contains("if (!preview && !shown())"));
    assert!(layer.contains("clip = covered") && layer.contains("if (covered) CoveredPage"));
    assert!(nav.contains("Outline.Rectangle(Rect.Zero)"));
}
