//! The writes and reads of `bloom_lang`'s `dom_writes_and_reads`, on Kotlin: a class's field written through another class's field
//! (`this.inner.count = 3`, never `this.inner = this.inner.copy(…)`, which a class has not), `body` as a closure's parameter, `xs ?? []`
//! typed by its left side, and an optional field of a store compared with `none` read where it draws.

const SOURCE: &str = r#"@Observable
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

public struct Post: Codable, Identifiable {
  public let id: String
}

@Observable
public final class Outer {
  public static let shared = Outer()
  public var inner: Inner = Inner()
  public let fixed: Inner = Inner()
  public var plain: Plain = Plain()
  public var pair: Pair = Pair()
  public var holder: Holder = Holder()
  public private(set) var reporting: Post? = none
  public var pages: [String: [Post]] = [:]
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
  public func page(_ k: String) -> [Post] { pages[k] ?? [] }
  public func isReporting() -> Bool { reporting != none }
}

public func lengths(_ xs: [String]) -> [Int] { xs.map { body in body.count } }

public struct Root: View {
  var body: some View {
    VStack {
      if Outer.shared.reporting != none { Text("open") }
      ForEach(Outer.shared.pages["a"] ?? [], id: \.id) { body in Text(body.id) }
    }
  }
}
"#;

#[test]
fn writes_and_reads_on_kotlin() {
    let root = std::env::temp_dir().join(format!("bloom-native-writes-and-reads-{}", std::process::id()));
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
    // A class's field, written in its object; a struct's, a copy of the struct.
    assert!(text.contains("this.inner.count = 3L"), "{text}");
    assert!(text.contains("this.fixed.count = Math.addExact(this.fixed.count, 1L)"), "{text}");
    assert!(text.contains("this.plain.count = 4L"), "{text}");
    assert!(text.contains("holder.inner.count = 6L"), "{text}");
    assert!(text.contains("local.inner.count = 7L"), "{text}");
    assert!(text.contains("this.pair = this.pair.copy(count = 5L)"), "{text}");
    assert!(!text.contains("inner.copy("), "{text}");
    // `body` names a closure's parameter.
    assert!(text.contains("xs.map({ body -> body.count })"), "{text}");
    // `?? []` takes the left's element type.
    assert!(text.contains("pages[k] ?: listOf<Post>()"), "{text}");
    assert!(text.contains("Outer__shared.pages[\"a\"] ?: listOf<Post>()"), "{text}");
    assert!(!text.contains("listOf<Any?>()"), "{text}");
    // An optional compared with `none`, read where it draws.
    assert!(text.contains("return reporting != null"), "{text}");
    assert!(text.contains("if (Outer__shared.reporting != null) {"), "{text}");
}
