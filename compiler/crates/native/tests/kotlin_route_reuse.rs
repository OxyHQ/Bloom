//! A screen's route values on Android (`docs/panel-navigation.md`): `@reuse` is the case's `routeReuses`, so the navigator draws another address of the
//! case pushed over its screen with that same screen (the entry's route is state, and Compose passes the new values to the same composables); a replace
//! with the same case does it for any case. Several Optional values at the end of a path are left off from the last one (`[[postId]]/[[mediaIndex]]`).

use std::path::Path;

fn emitted(name: &str, source: &str) -> String {
    let root = std::env::temp_dir().join(format!("bloom-native-reuse-{name}-{}", std::process::id()));
    let module = root.join("Sources/Reuse");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Reuse\",\n  platforms: [.android(26)],\n  targets: [.module(\"Reuse\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("App.bloom"), source).expect("source");
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    files.iter().map(|f| f.text.clone()).collect()
}

const ROUTES: &str = "public enum Route: Routable {\n  case home\n  @route(\"/clips/:postId/:mediaIndex\")\n  case clips(postId: String?, mediaIndex: Int?)\n  @route(\"/watch/:id\")\n  @reuse\n  case watch(id: String)\n}\n\n\
public struct App: View {\n  var body: some View {\n    NavigationStack(root: Route.home) { route in\n      Text(\"Hi\")\n    }\n  }\n}\n";

#[test]
fn a_reuse_case_says_so_and_the_others_do_not() {
    let kt = emitted("flag", ROUTES);
    assert!(
        kt.contains("data class Watch(val id: String) : Route { override val routeSegments: List<String> get() = listOf(\"watch\", \"${id}\"); override val routeReuses: Boolean get() = true }"),
        "{kt}"
    );
    assert!(!kt.contains("data class Clips(val postId: String?, val mediaIndex: Long?) : Route { override val routeSegments: List<String> get() = listOf(\"clips\") + listOf<String?>(postId?.let { \"${it}\" }, mediaIndex?.let { \"${it}\" }).dropLastWhile { it == null }.map { it.orEmpty() }; override val routeReuses"), "{kt}");
}

#[test]
fn optional_values_at_the_end_are_left_off_from_the_last() {
    let kt = emitted("optional", ROUTES);
    // Written: each value while it or one after it holds one (`/clips`, `/clips/42`, `/clips/42/1`).
    assert!(
        kt.contains("listOf(\"clips\") + listOf<String?>(postId?.let { \"${it}\" }, mediaIndex?.let { \"${it}\" }).dropLastWhile { it == null }.map { it.orEmpty() }"),
        "{kt}"
    );
    // Read: one, two or three segments, each value absent when its segment is.
    assert!(kt.contains("if ((segments.size == 1 || segments.size == 2 || segments.size == 3) && segments[0] == \"clips\") {"), "{kt}");
    assert!(kt.contains("val v0 = if (segments.size < 2) null else segments[1]"), "{kt}");
    assert!(kt.contains("val v1 = if (segments.size < 3) null else segments[2].toLongOrNull()"), "{kt}");
}

#[test]
fn the_navigator_keeps_the_screen_for_another_address_of_its_case() {
    let n = std::fs::read_to_string(
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/android/so/oxy/bloom/ui/Navigation.kt"),
    )
    .unwrap();
    assert!(n.contains("val routeReuses: Boolean get() = false"));
    assert!(n.contains("internal fun sameCase(a: Any, b: Any): Boolean = a.javaClass == b.javaClass"));
    // A push of a `@reuse` case over its screen: the entry's route changes, the one before kept for Back.
    assert!(n.contains("if (top != null && !top.sheet && (route as? Routable)?.routeReuses == true && sameCase(top.route, route)) {"));
    assert!(n.contains("top.routesBefore.add(top.route)"));
    // A replace with the same case: the same entry, its route changed.
    assert!(n.contains("if (!top.sheet && sameCase(top.route, route)) {\n      top.route = route"));
}

/// Changing a shell's scroll owner changes its enclosing key. A cached lambda
/// alone forgets the navigator in that case, sending a pushed route home.
#[test]
fn the_retained_screen_keeps_its_navigator_when_its_shell_moves() {
    let source = r#"
public enum Page: Routable {
  case home
  case results(query: String?)
}
public struct App: View {
  @State private var bounded = false
  @State private var kept: View = VStack {
    NavigationStack(root: Page.home) { page in
      Text("Page")
    }
  }.grow()
  var body: some View {
    VStack { kept }.id(bounded ? "bounded" : "document")
  }
}
"#;
    let kt = emitted("retained", source);
    let at = kt.find("androidx.compose.runtime.movableContentOf {").unwrap_or_else(|| panic!("{kt}"));
    assert!(kt[..at].contains("var kept by remember { mutableStateOf<@Composable () -> Unit>("), "{kt}");
    assert!(kt[at..].contains("NavigationStack<Page>(root = Page.Home)"), "{kt}");
    assert!(kt.contains("key((if (bounded) \"bounded\" else \"document\"))"), "{kt}");
    assert_eq!(kt.matches("movableContentOf").count(), 1, "{kt}");
    assert!(kt.contains("var bounded by remember { mutableStateOf(false) }"), "{kt}");
}
