//! Search on Kotlin: what the backend draws, and what it does not draw yet and reports by name
//! (a search's tokens, its trigger and its trailing action).

/// A search's collapsible presentation is drawn. Its tokens, trigger and trailing action are not
/// drawn on Kotlin yet: each is a problem naming it, not a parameter kotlinc would reject.
#[test]
fn a_collapsible_search_is_drawn() {
    let root = std::env::temp_dir().join(format!("bloom-native-search-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/Finder");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Finder\",\n  platforms: [.android(26)],\n  targets: [.module(\"Finder\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("Finder.bloom"),
        "public struct Finder: View {\n  @State var q = \"\"\n  @State var open = false\n  var body: some View {\n    Search($q).collapsible().presented($open).label(\"Find\")\n  }\n}\n",
    )
    .expect("source");
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (emitted, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    // A collapsible search with its `.presented` binding is drawn: the toolbar's button until the
    // field is opened, then the field (`Search`'s `collapsible` and `presented`).
    let text: String = emitted.iter().map(|f| f.text.clone()).collect();
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    assert!(text.contains("collapsible = true") && text.contains("presented = "), "{text}");
}
