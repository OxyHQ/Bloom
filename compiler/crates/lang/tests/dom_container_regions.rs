//! A function that draws a view, called with what changes (`NavigationStack(root:, tabs: [… .badge(Inbox.shared.unread > 0 ? .dot : none)])`), on
//! the DOM renderer: the call is a region, and a module function of the package's (a live view function) is handed each argument of its data that
//! reads what changes as a getter (`$r(() => …)`), which its body reads where it uses it (`$v(tabs)`). A read by a node, a modifier or a closure is
//! theirs, so the region is built again only for what the body reads as it builds. Before, the arguments were read in the region, so a tab's
//! badge built the whole stack again: its screens, a composer's text, the kept tabs.

use std::path::PathBuf;

use bloom_lang::{Options, compile};

const MANIFEST: &str = r#"let package = Package(
  name: "Bench",
  platforms: [.web],
  targets: [
    .module("Live"),
  ]
)
"#;

fn package(name: &str, files: &[(&str, &str)]) -> PathBuf {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("dom-container-regions").join(name);
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in files {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }
    root
}

fn build(name: &str, source: &str) -> bloom_lang::Output {
    let root = package(name, &[("Package.bloom", MANIFEST), ("Sources/Live/View.bloom", source)]);
    let path = root.join("Sources/Live/View.bloom");
    let options = Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    let out = compile(&std::fs::read_to_string(&path).unwrap(), &path.to_string_lossy(), &options);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    out
}

const STORE: &str = r#"@Observable
public final class Inbox {
  public var unread: Int = 0
  public static let shared = Inbox()
  public init() {}
}

public enum Route: Routable {
  case home
  case activity
}

public struct Screen: View {
  public let route: Route
  public var body: some View { Text("x") }
}
"#;

fn view(name: &str, source: &str) -> String {
    build(name, &format!("{STORE}\n{source}")).code
}

/// The stack's tabs read `Inbox.shared.unread`: handed as a getter, so the region reads nothing and is never built again.
#[test]
fn a_stacks_reactive_tabs_are_a_getter_not_read_by_its_region() {
    let code = view(
        "stack",
        r#"public struct Stack: View {
  public var body: some View {
    NavigationStack(
      root: Route.home,
      tabs: [
        Tab(route: Route.home, title: "Home", icon: "home"),
        Tab(route: Route.activity, title: "Activity", icon: "bell").badge(Inbox.shared.unread > 0 ? TabBadge.dot : none),
      ],
    ) { route in Screen(route: route) }
    .tabBarStyle(.bare)
  }
}
"#,
    );
    assert!(
        code.contains(r#"$r(() => m$tabBarStyle(NavigationStack("home", $r(() => [{ route: "home", title: "Home", icon: "home" }, Tab$badge({ route: "activity", title: "Activity", icon: "bell" }, (Inbox$$shared.$get("unread") > 0) ? TabBadge$$get$dot() : undefined)]), undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, $fn0), "bare"))"#),
        "{code}"
    );
}

/// A live view function of the module: its data parameters are `Value<T>` read through `$v`, a closure is the closure; a view hands it each
/// reactive argument as a getter, a constant as it is.
#[test]
fn a_live_view_functions_data_is_read_where_it_is_used() {
    let code = view(
        "chip",
        r#"public func Chip(_ label: String, count: Int, tap: () -> Void) -> View {
  HStack {
    Text(label)
    Button("\(count)") { tap() }
  }
}

public struct Use: View {
  @State private var n: Int = 0
  public var body: some View {
    Chip("a", count: n) { n += 1 }
  }
}
"#,
    );
    assert!(
        code.contains(
            "export function Chip(label: Value<string>, count: Value<number>, tap: () => void): Node {"
        ),
        "{code}"
    );
    assert!(code.contains("Text($r(() => $v(label)))"), "{code}");
    assert!(code.contains("Button(Text($r(() => `${$v(count)}`)))"), "{code}");
    assert!(code.contains(r#"$r(() => Chip("a", $r(() => n()), () => {"#), "{code}");
}

/// What a live view function's body reads as it builds (a `let`, an `if`) is read in the call's region, which is built again for it, as before.
#[test]
fn what_a_live_view_function_reads_as_it_builds_is_its_regions() {
    let code = view(
        "branch",
        r#"public func Count(_ count: Int) -> View {
  let shown = "\(count)"
  if count > 0 {
    Text(shown)
  } else {
    Text("none")
  }
}

public struct Use: View {
  @State private var n: Int = 0
  public var body: some View {
    Count(n)
  }
}
"#,
    );
    assert!(code.contains("const shown = `${$v(count)}`;"), "{code}");
    assert!(code.contains("$r(() => Count($r(() => n())))"), "{code}");
}

/// The foot of a conversation reads a draft. Wrapping the helper in a region which reads the draft eagerly
/// removes the focused editor on its first input. A member must have the same live arguments as a module function.
#[test]
fn typing_does_not_replace_a_member_built_bottom_toolbar() {
    let code = view(
        "typing",
        r#"struct Foot {
  let text: String
}
struct Dock: View {
  let editor: () -> View
  var body: some View { VStack { editor() } }
}
public struct Thread: View {
  @State private var draft: String = ""
  func bar(_ foot: Foot, hint: String = "Write") -> some View {
    HStack {
      TextField($draft, hint)
      Button(foot.text.isEmpty ? "Speak" : "Send") { draft = "" }
    }
  }
  public var body: some View {
    let info = Foot(text: draft)
    VStack {
      Text("Start").bottomToolbar(bar(info), { placement: "overlay" })
      Text("Chat").bottomToolbar(Dock(editor: { bar(info) }), { placement: "overlay" })
    }
  }
}
"#,
    );
    assert_eq!(code.matches("bar($r(() => info()))").count(), 2, "{code}");
    assert!(code.contains("foot: Value<Foot>"), "{code}");
    assert!(code.contains("$v(foot).text"), "{code}");
}
