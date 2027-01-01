//! The Swift backend uses the same keyed fetch as the other targets. The
//! original wrapper has no SwiftData meaning and must not drop its value.
fn emit(source: &str, tag: &str) -> String {
    let root = std::env::temp_dir().join(format!("bloom-swift-query-{tag}-{}", std::process::id()));
    let module = root.join("Sources/Feed");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Feed\",\n  platforms: [.iOS(17)],\n  targets: [.module(\"Feed\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("FeedScreen.bloom"), source).expect("source");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::swift::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{problems:?}");
    files.iter().map(|f| f.text.clone()).collect()
}

#[test]
fn the_view_observes_its_checked_fetch_and_shared_optional_spec() {
    let text = emit(
        r#"
func lookup(_ id: String) async throws -> String { id }
func nameSpec(_ id: String) -> QuerySpec<String?> {
  QuerySpec(key: ["name", id], enabled: !id.isEmpty) { _ in try await lookup(id) }
}
public struct FeedScreen: View {
  let id: String
  @State private var live = true
  @Query(key: ["row", id], enabled: !id.isEmpty, refetchInterval: live ? .seconds(5) : none, retry: .never)
  private var row: String = { try await lookup(id) }
  @Query private var name: String? = nameSpec(id)
  func refresh() { QueryCache.shared.invalidate(["row", id]) }
  public var body: some View {
    if let text = row.value { Text(text) }
  }
}
"#,
        "keyed",
    );
    assert!(!text.contains("@Query"), "{text}");
    assert!(text.contains("Bloom.QueryReader<String?>()"), "{text}");
    assert!(text.contains("Bloom.QueryRequest<String?>(nameSpec(id))"), "{text}");
    assert!(text.contains("key: [.string(\"row\"), .string(id)]"), "{text}");
    assert!(text.contains("QueryCache.shared.invalidate([.string(\"row\"), .string(id)])"), "{text}");
    assert!(text.contains("fetch: { _ in try await lookup(id) }"), "{text}");
    assert!(text.contains("retry: .never, refetchInterval:"), "{text}");
    assert_eq!(text.matches(".bloomQuery(").count(), 2, "{text}");
}

#[test]
fn refresh_effect_does_not_erase_scroll_pagination() {
    let text = emit(
        r#"
public struct FeedScreen: View {
  let more: () -> Void
  let reload: () async -> Void
  var body: some View {
    ScrollView { Text("Feed") }.refreshable { await reload() }.onEndReached(more)
  }
}
"#,
        "refresh",
    );
    let refresh = text.find(".refreshable").unwrap();
    let page = text.find(".onEndReached").unwrap();
    assert!(page < refresh, "{text}");
}

#[test]
fn picker_with_no_initial_selection_sends_a_non_optional_choice() {
    let text = emit(
        r#"
public struct FeedScreen: View {
  let selected: String?
  let choose: (String) -> Void
  var body: some View {
    Picker(Binding(get: selected, set: { code in choose(code) })) { Option("one", "One") }
  }
}
"#,
        "picker",
    );
    assert!(text.contains("bloomPickerBinding(get: { selected }, set:"), "{text}");
}
