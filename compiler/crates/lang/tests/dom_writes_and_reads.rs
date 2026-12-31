//! Writes and reads the reactivity work found wrong on the web, each held here (Kotlin's twin is `bloom_native`'s
//! `kotlin_writes_and_reads`):
//!
//! - `self.inner.count = 3` with `inner` a class: written in that object (through its store when it is observable), never a value
//!   copy of it put back in the field, which replaced the object with a plain one and lost the write; a `let` holding a class is
//!   written through, as Swift's is.
//! - `{ body in … }`: `body` (a keyword that never starts an expression) names a closure's parameter.
//! - A `private` class's members are its file's: another file's `self.send(…)` of its own type no longer imports the private
//!   class's `send` (B0603 when the standard library compiled).
//! - A free function that reads `Store.shared.x`, called in a view's body, is read in a reactive region.
//! - An optional field of an `@Observable` store compared with `none` is read where it changes, in a body, a modifier and a function.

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
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("dom-writes-and-reads").join(name);
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in files {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }
    root
}

/// `source` as `Sources/Live/View.bloom`, with `others` beside it in the module.
fn build(name: &str, source: &str, others: &[(&str, &str)]) -> String {
    let mut files = vec![("Package.bloom", MANIFEST), ("Sources/Live/View.bloom", source)];
    files.extend_from_slice(others);
    let root = package(name, &files);
    let path = root.join("Sources/Live/View.bloom");
    let options = Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    let out = compile(source, &path.to_string_lossy(), &options);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    out.code
}

const MODELS: &str = r#"@Observable
public final class Inner {
  public var count: Int = 0
  public init() {}
}

public final class Plain {
  public var count: Int = 0
  public init() {}
}

public struct Pair {
  public var count: Int = 0
}

public struct Holder {
  public var inner: Inner = Inner()
}
"#;

#[test]
fn a_class_field_written_through_another_class_field_is_written_in_that_object() {
    let code = build(
        "class-through-class",
        &format!(
            "{MODELS}\n{}",
            r#"@Observable
public final class Outer {
  public var inner: Inner = Inner()
  public let fixed: Inner = Inner()
  public var plain: Plain = Plain()
  public var pair: Pair = Pair()
  public var holder: Holder = Holder()
  public init() {}
  public func bump() {
    self.inner.count = 3
    self.fixed.count += 1
    self.plain.count = 4
    self.pair.count = 5
    self.holder.inner.count = 6
    var local = Holder()
    local.inner.count = 7
  }
}
"#
        ),
        &[],
    );
    assert!(code.contains(r#"self.inner.$set("count", 3);"#), "{code}");
    assert!(code.contains(r#"self.fixed.$set("count", self.fixed.count + (1));"#), "{code}");
    assert!(code.contains("self.plain.count = 4;"), "{code}");
    assert!(code.contains(r#"self.holder.inner.$set("count", 6);"#), "{code}");
    assert!(code.contains(r#"local.inner.$set("count", 7);"#), "{code}");
    // A struct's field is still a copy of the struct, set in the class.
    assert!(code.contains(r#"self.$set("pair", { ...self.pair, count: 5 });"#), "{code}");
    assert!(!code.contains("...self.inner"), "{code}");
}

#[test]
fn body_names_a_closures_parameter() {
    let code = build(
        "body-param",
        r#"public func lengths(_ xs: [String]) -> [Int] {
  let typed = xs.map { (body: String) in body.count }
  return xs.map { body in body.count } + typed
}

public struct Bodies: View {
  let xs: [String]
  var body: some View {
    VStack {
      ForEach(xs, id: \.self) { body in Text(body) }
    }
  }
}
"#,
        &[],
    );
    assert!(code.contains("xs.map((body: string) => $characterCount(body))"), "{code}");
    assert!(code.contains("(body, $index) => Text($r(() => body()))"), "{code}");
}

#[test]
fn a_private_classs_members_stay_in_its_file() {
    let code = build(
        "private-members",
        r#"public final class Client {
  public init() {}
  public func send(_ text: String) -> Int { text.count }
  public func twice(_ text: String) -> Int { self.send(text) + self.send(text) }
}
"#,
        &[(
            "Sources/Live/Session.bloom",
            r#"private final class Session {
  init() {}
  func send(_ text: String) -> Bool { !text.isEmpty }
}

public func opened() -> Bool { Session().send("x") }
"#,
        )],
    );
    assert!(code.contains("Client$send(self, text) + Client$send(self, text)"), "{code}");
    assert!(!code.contains("Session$send"), "{code}");
}

const STORE: &str = r#"public struct Post: Codable, Identifiable {
  public let id: String
}

@Observable
public final class Menu {
  public static let shared = Menu()
  public private(set) var reporting: Post? = none
  public var unread: Int = 0
  public init() {}
  public func report(_ post: Post) { reporting = post }
  public func dismiss() { reporting = none }
  public func isReporting() -> Bool { reporting != none }
}

public func unreadLabel() -> String { "\(Menu.shared.unread)" }
public func hasUnread() -> Bool { Menu.shared.unread > 0 }
public func reportingNow() -> Bool { hasUnread() && Menu.shared.reporting != none }
"#;

#[test]
fn a_free_function_that_reads_a_shared_model_is_read_in_a_region() {
    let code = build(
        "model-fn",
        &format!(
            "{STORE}\n{}",
            r#"public struct Badge: View {
  var body: some View {
    VStack {
      Text(hasUnread() ? "new" : "")
      if reportingNow() { Text("reporting") }
      Text("plain").hidden(hasUnread())
    }
  }
}
"#
        ),
        &[],
    );
    assert!(code.contains(r#"Text($r(() => hasUnread() ? "new" : ""))"#), "{code}");
    assert!(code.contains("$switch(() => (reportingNow()) ? 0 : 1"), "{code}");
    assert!(code.contains("$r(() => hasUnread())"), "{code}");
}

#[test]
fn a_model_reading_function_of_another_file_is_read_in_a_region() {
    let code = build(
        "model-fn-other-file",
        r#"public struct Badge: View {
  var body: some View {
    Text(hasUnread() ? "new" : "")
  }
}
"#,
        &[("Sources/Live/Store.bloom", STORE)],
    );
    assert!(code.contains(r#"Text($r(() => hasUnread() ? "new" : ""))"#), "{code}");
}

#[test]
fn an_optional_store_field_compared_with_none_follows_it() {
    let code = build(
        "optional-none",
        &format!(
            "{STORE}\n{}",
            r#"public struct Root: View {
  let menu = Menu.shared
  var body: some View {
    VStack {
      if Menu.shared.reporting != none { Text("open") }
      if menu.reporting == none { Text("closed") }
    }
    .sheet(Menu.shared.reporting != none, { Text("report") }, { onDismiss: { Menu.shared.dismiss() } })
  }
}
"#
        ),
        &[],
    );
    assert!(code.contains(r#"return self.$get("reporting") != null;"#), "{code}");
    assert!(code.contains(r#"$switch(() => (Menu$$shared.$get("reporting") != null) ? 0 : 1"#), "{code}");
    assert!(code.contains(r#"$switch(() => (menu$observed().reporting == null) ? 0 : 1"#), "{code}");
    assert!(code.contains(r#"$r(() => Menu$$shared.$get("reporting") != null)"#), "{code}");
}

/// A store, its factory and the view which sends an action can live in
/// three files. A nested observable's methods are free functions on the DOM.
#[test]
fn a_nested_model_from_a_sibling_factory_keeps_its_method() {
    let manifest =
        MANIFEST.replace(".module(\"Live\")", ".module(\"Kit\"), .module(\"Live\", dependencies: [\"Kit\"])");
    let library = r#"@Observable
public final class Journal {
  public var entry = ""
  public init() {}
  public func record(_ text: String) { entry = text }
}
"#;
    let store = r#"import Kit
@Observable
final class Board {
  static let shared = Board()
  let journal = makeJournal()
}
"#;
    let factory = r#"import Kit
func makeJournal() -> Journal { Journal() }
struct Detail: View {
  private let board = Board.shared
  var body: some View { Text(board.journal.entry) }
}
"#;
    let view = r#"import Kit
public struct Home: View {
  private let board = Board.shared
  public var body: some View {
    Text("Today").onPress { board.journal.record("Morning") }
  }
}
"#;
    let root = package(
        "nested-factory",
        &[
            ("Package.bloom", &manifest),
            ("Sources/Kit/Journal.bloom", library),
            ("Sources/Live/Factory.bloom", factory),
            ("Sources/Live/Board.bloom", store),
            ("Sources/Live/Home.bloom", view),
        ],
    );
    let path = root.join("Sources/Live/Home.bloom");
    let options = Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    let out = compile(view, &path.to_string_lossy(), &options);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("Journal$record("), "{}", out.code);
    assert!(!out.code.contains(".journal.record("), "{}", out.code);
}

#[test]
fn an_immutable_child_model_uses_the_parent_identity_instead_of_its_redraw_version() {
    let code = build(
        "immutable-child",
        r#"@Observable
public final class Drawer {
  public var open = false
  public init() {}
}

@Observable
public final class Library {
  public let drawer = Drawer()
  public var page = "Home"
  public init() {}
}

public struct Workspace: View {
  public let library: Library
  public var body: some View {
    VStack {
      if library.drawer.open { Text("Close") }
      Text(library.page)
    }
  }
}
"#,
        &[],
    );
    assert!(code.contains(r#"library$observed.identity().drawer.$get("open")"#), "{code}");
    assert!(code.contains("library$observed().page"), "{code}");
}
