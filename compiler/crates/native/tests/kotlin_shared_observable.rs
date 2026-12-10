//! An `@Observable` singleton read inline in a view's body (`Inbox.shared.unread`) on Kotlin: the field is snapshot state, and the
//! composable reads it where it draws (never a copy remembered once), so Compose's snapshot tracking recomposes it when the field
//! changes, exactly as `let inbox = Inbox.shared; inbox.unread` does. The DOM's twin is `bloom_lang`'s `dom_shared_observable`.

const SOURCE: &str = r#"@Observable
public final class Inbox {
  public var unread: Int = 0
  public static let shared = Inbox()
  public init() {}
  public var hasUnread: Bool { unread > 0 }
  public func plus(_ n: Int) -> Int { unread + n }
}

@Observable
public final class Live {
  public let inbox = Inbox()
  public static let shared = Live()
  public init() {}
}

public struct Badge: View {
  var body: some View {
    VStack {
      Text("\(Inbox.shared.unread)")
      Text("\(Live.shared.inbox.unread)")
      Text("\(Inbox.shared.plus(1))")
      if Inbox.shared.hasUnread {
        Text("new")
      }
    }
  }
}
"#;

#[test]
fn a_shared_field_read_inline_is_a_snapshot_read_on_kotlin() {
    let root = std::env::temp_dir().join(format!("bloom-native-shared-observable-{}", std::process::id()));
    let module = root.join("Sources/Live");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Live\",\n  platforms: [.android(26)],\n  targets: [.module(\"Live\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("Live.bloom"), SOURCE).expect("source");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    // The field is snapshot state: a write recomposes whoever read it.
    assert!(text.contains("var unread: Long by mutableStateOf<Long>(0L)"), "{text}");
    // Read where it draws, through the singleton, the nested model, a method and a computed property alike.
    assert!(text.contains("Text(\"${Inbox__shared.unread}\")"), "{text}");
    assert!(text.contains("Text(\"${Live__shared.inbox.unread}\")"), "{text}");
    assert!(text.contains("Text(\"${Inbox__shared.plus(1L)}\")"), "{text}");
    assert!(text.contains("if (Inbox__shared.hasUnread) {"), "{text}");
    // Never a copy remembered once.
    assert!(!text.contains("remember { Inbox__shared"), "{text}");
}
