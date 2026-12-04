//! Search on Kotlin: what the backend does not draw yet is reported by name.

/// A search's collapsible presentation, its tokens and its trailing action are not drawn on
/// Kotlin yet: each is a problem naming it, not a parameter kotlinc would reject.
#[test]
fn a_search_reports_what_it_does_not_draw() {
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
    let (_, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    let messages: Vec<&str> = problems.iter().map(|p| p.message.as_str()).collect();
    assert_eq!(
        messages,
        [
            "kotlin-compose: Search's `.collapsible` is not supported by this backend yet",
            "kotlin-compose: Search's `.presented` is not supported by this backend yet",
        ],
    );
}
