//! A generic `@Observable` class built with explicit type arguments (`Box<Message>(key: …)`), on the DOM renderer and in plain
//! TypeScript: emitted as the inferred form is (`Box$$init(…)`).

use std::path::PathBuf;

use bloom_lang::{Options, compile};

const MANIFEST: &str = r#"let package = Package(
  name: "Bench",
  platforms: [.web],
  targets: [
    .module("Chat"),
  ]
)
"#;

fn build(name: &str, source: &str) -> bloom_lang::Output {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("dom-generic-observable").join(name);
    let _ = std::fs::remove_dir_all(&root);
    let files: [(&str, &str); 2] = [("Package.bloom", MANIFEST), ("Sources/Chat/View.bloom", source)];
    for (path, text) in files {
        let path: PathBuf = root.join(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }
    let path = root.join("Sources/Chat/View.bloom");
    let options = Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    compile(&std::fs::read_to_string(&path).unwrap(), &path.to_string_lossy(), &options)
}

const MODEL: &str = r#"public struct Message: Equatable {
  public let id: String
  public let text: String
}

@Observable
public final class Box<Item> {
  public private(set) var items: [Item] = []
  @ObservationIgnored private let key: (Item) -> String
  public init(key: (Item) -> String) { self.key = key }
  public func put(_ item: Item) { items = items + [item] }
}
"#;

/// At the module's top level, a class's field, a view's `@State` and a body `let`: each is the class's `init`, its fields
/// observed as the inferred one's are.
#[test]
fn explicit_type_arguments_build_the_class() {
    let source = format!(
        "{MODEL}\nlet explicit = Box<Message>(key: {{ $0.id }})\nlet inferred: Box<Message> = Box(key: {{ $0.id }})\n\n@Observable\npublic final class Room {{\n  public let messages = Box<Message>(key: {{ m in m.id }})\n  public static let shared = Room()\n  public init() {{}}\n}}\n\npublic struct Thread: View {{\n  @State private var list = Box<Message>(key: {{ $0.id }})\n  public var body: some View {{\n    let local = Box<Message>(key: {{ $0.id }})\n    Text(\"\\(list.items.count) \\(local.items.count) \\(Room.shared.messages.items.count)\")\n  }}\n}}\n"
    );
    let out = build("explicit", &source);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("export const explicit = Box$$init(($0: Message) => $0.id);"), "{}", out.code);
    assert!(
        out.code.contains("export const inferred: Box<Message> = Box$$init(($0: Message) => $0.id);"),
        "{}",
        out.code
    );
    assert!(out.code.contains("messages: Box<Message> = Box$$init((m: Message) => m.id);"), "{}", out.code);
    assert!(
        out.code.contains("$state<Box<Message>>(\"list:Box<Message>\", $untrack(() => (Box$$init($fn0))))"),
        "{}",
        out.code
    );
    assert!(out.code.contains("const local = Box$$init($fn2);"), "{}", out.code);
    assert!(out.code.contains("const local$observed = $observed(() => local, [\"items\"]);"), "{}", out.code);
    // Never a struct's literal.
    assert!(!out.code.contains("{ items: []"), "{}", out.code);
}

/// A written type argument the arguments contradict is a mismatch, as Swift's.
#[test]
fn a_contradicted_type_argument_is_an_error() {
    let source = format!("{MODEL}\nlet wrong = Box<Int>(key: {{ (m: Message) in m.id }})\n");
    let out = build("wrong", &source);
    assert!(!out.diagnostics.is_empty(), "{}", out.code);
}

/// The standard library's `LiveList<Item>`, the case that found it.
#[test]
fn a_live_list_with_its_item_written() {
    let source = format!("{MODEL}\nlet thread = LiveList<Message>(key: {{ $0.id }})\n");
    let out = build("live-list", &source);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("export const thread = LiveList$$init(($0: Message) => $0.id"), "{}", out.code);
}
