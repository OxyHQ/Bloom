//! A generic `@Observable` class built with explicit type arguments (`Box<Message>(key: …)`) on Kotlin: the class's constructor,
//! as the inferred `Box(key: …)` is. The DOM's twin is `bloom_lang`'s `dom_generic_observable`.

const SOURCE: &str = r#"public struct Message: Equatable {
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

let explicit = Box<Message>(key: { $0.id })
let inferred: Box<Message> = Box(key: { $0.id })

@Observable
public final class Room {
  public let messages = Box<Message>(key: { m in m.id })
  public static let shared = Room()
  public init() {}
}

public struct Thread: View {
  @State private var list = Box<Message>(key: { $0.id })
  var body: some View {
    let local = Box<Message>(key: { $0.id })
    Text("\(list.items.count) \(local.items.count) \(Room.shared.messages.items.count)")
  }
}
"#;

#[test]
fn explicit_type_arguments_build_the_class_on_kotlin() {
    let root = std::env::temp_dir().join(format!("bloom-native-generic-observable-{}", std::process::id()));
    let module = root.join("Sources/Chat");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Chat\",\n  platforms: [.android(26)],\n  targets: [.module(\"Chat\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("Chat.bloom"), SOURCE).expect("source");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert!(problems.is_empty(), "{:?}\n{text}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    assert!(text.contains("val explicit = Box<Message>(key = { it.id })"), "{text}");
    assert!(text.contains("val inferred: Box<Message> = Box(key = { it.id })"), "{text}");
    assert!(text.contains("val messages = Box<Message>(key = { m -> m.id })"), "{text}");
    assert!(text.contains("mutableStateOf<Box<Message>>(Box<Message>(key = { it.id }))"), "{text}");
    assert!(text.contains("val local = Box<Message>(key = { it.id })"), "{text}");
}
