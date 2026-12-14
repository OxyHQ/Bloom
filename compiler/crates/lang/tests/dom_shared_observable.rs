//! An `@Observable` singleton read inline in a view's body (`Store.shared.unread`), on the DOM renderer: the read is
//! `$get`, so it must sit in a reactive region (`$r`) to draw again when the field changes, exactly as
//! `let store = Store.shared; store.unread` does. Before, the region was decided only by the view's own locals, so an inline
//! `Store.shared.field` was drawn once and never again (Mention's Activity badge, Gemies' unread dot).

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
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("dom-shared-observable").join(name);
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in files {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }
    root
}

fn build(name: &str, view: &str) -> bloom_lang::Output {
    let source = format!("{STORE}\n{view}");
    let root = package(name, &[("Package.bloom", MANIFEST), ("Sources/Live/View.bloom", &source)]);
    let path = root.join("Sources/Live/View.bloom");
    let options = Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    let out = compile(&std::fs::read_to_string(&path).unwrap(), &path.to_string_lossy(), &options);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    out
}

const STORE: &str = r#"@Observable
public final class Inbox {
  public var unread: Int = 0
  public let name: String = "inbox"
  public static let shared = Inbox()
  public init() {}
  public var hasUnread: Bool { unread > 0 }
  public func label(_ prefix: String) -> String { "\(prefix) \(unread)" }
  public func plus(_ n: Int) -> Int { unread + n }
}

@Observable
public final class Live {
  public let inbox = Inbox()
  public var other: Inbox = Inbox()
  public static let shared = Live()
  public init() {}
}
"#;

/// `Text("\(Inbox.shared.unread)")`: the read is `$get` inside a region.
#[test]
fn a_shared_field_read_inline_is_a_reactive_region() {
    let out = build(
        "field",
        "public struct Badge: View {\n  public var body: some View {\n    Text(\"\\(Inbox.shared.unread)\")\n  }\n}\n",
    );
    assert!(out.code.contains("$r(() => `${Inbox$$shared.$get(\"unread\")}`)"), "{}", out.code);
}

/// `Live.shared.inbox.unread` and `Live.shared.other.unread`: a model reached through another, its field `$get` in a region.
#[test]
fn a_nested_shared_field_is_a_reactive_region() {
    let out = build(
        "nested",
        "public struct Badge: View {\n  public var body: some View {\n    VStack {\n      Text(\"\\(Live.shared.inbox.unread)\")\n      Text(\"\\(Live.shared.other.unread)\")\n    }\n  }\n}\n",
    );
    assert!(out.code.contains("$r(() => `${Live$$shared.inbox.$get(\"unread\")}`)"), "{}", out.code);
    assert!(
        out.code.contains("$r(() => `${Live$$shared.$get(\"other\").$get(\"unread\")}`)"),
        "{}",
        out.code
    );
}

/// A method and a computed property of the singleton read its fields where they run (`self.$get`): the call is a region.
#[test]
fn a_shared_method_or_computed_property_is_a_reactive_region() {
    let out = build(
        "members",
        "public struct Badge: View {\n  public var body: some View {\n    VStack {\n      Text(Inbox.shared.label(\"n\"))\n      Text(\"\\(Inbox.shared.plus(1))\")\n      if Inbox.shared.hasUnread {\n        Text(\"new\")\n      }\n    }\n  }\n}\n",
    );
    assert!(out.code.contains("$r(() => Inbox$label(Inbox$$shared, \"n\"))"), "{}", out.code);
    assert!(out.code.contains("$r(() => `${Inbox$plus(Inbox$$shared, 1)}`)"), "{}", out.code);
    assert!(out.code.contains("return self.$get(\"unread\") > 0;"), "{}", out.code);
    assert!(out.code.contains("$switch(() => (Inbox$hasUnread(Inbox$$shared)) ? 0 : 1"), "{}", out.code);
}

/// A modifier's argument (`.padding(Inbox.shared.unread > 0 ? 8 : 0)`): a getter, as a `let store = Inbox.shared` read is.
#[test]
fn a_shared_field_in_a_modifier_is_a_getter() {
    let out = build(
        "modifier",
        "public struct Badge: View {\n  public var body: some View {\n    Text(\"a\").padding(Inbox.shared.unread > 0 ? 8 : 0)\n  }\n}\n",
    );
    assert!(
        out.code.contains("m$padding(Text(\"a\"), $r(() => (Inbox$$shared.$get(\"unread\") > 0) ? 8 : 0))"),
        "{}",
        out.code
    );
}

/// A body `let` of the field is a getter, read again as the field changes.
#[test]
fn a_body_let_of_a_shared_field_is_a_getter() {
    let out = build(
        "body-let",
        "public struct Badge: View {\n  public var body: some View {\n    let n = Inbox.shared.unread\n    Text(\"\\(n)\")\n  }\n}\n",
    );
    assert!(out.code.contains("const n = $derive(() => Inbox$$shared.$get(\"unread\"));"), "{}", out.code);
    assert!(out.code.contains("Text($r(() => `${n()}`))"), "{}", out.code);
}

/// A `let` of the model is never `$set`: reading it is no region (nothing to draw again).
#[test]
fn a_shared_constant_is_read_once() {
    let out = build(
        "constant",
        "public struct Badge: View {\n  public var body: some View {\n    Text(Inbox.shared.name)\n  }\n}\n",
    );
    assert!(out.code.contains("Text(Inbox$$shared.name)"), "{}", out.code);
}

/// The view-property form it now matches: unchanged.
#[test]
fn a_member_holding_the_singleton_is_still_observed() {
    let out = build(
        "member",
        "public struct Badge: View {\n  private let inbox = Inbox.shared\n  public var body: some View {\n    Text(\"\\(inbox.unread)\")\n  }\n}\n",
    );
    assert!(out.code.contains("$observed(() => inbox, [\"unread\"])"), "{}", out.code);
}
