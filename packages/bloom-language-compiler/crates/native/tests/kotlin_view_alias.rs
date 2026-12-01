//! A view exported under a node's name (`public let EmptyState = EmptyStateView`) on the Kotlin
//! backend.

/// A view exported under a node's name (Mention's `public let EmptyState = EmptyStateView`): in its
/// own module's file, the checker's `EmptyState(…)` is the language's node, drawn by the runtime's
/// `EmptyState` with its modifiers; in another file the name is the app's view.
#[test]
fn a_view_alias_under_a_node_name_draws_the_node_where_the_checker_reads_one() {
    let root = std::env::temp_dir().join(format!("bloom-native-alias-node-{}", std::process::id()));
    let module = root.join("Sources/App");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"AliasPkg\",\n  platforms: [.android(26)],\n  targets: [.module(\"App\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("EmptyStateView.bloom"),
        include_str!("../../lang/tests/fixtures/emit/view_alias_node_name.bloom"),
    )
    .expect("source");
    std::fs::write(
        module.join("Other.bloom"),
        "public struct Other: View {\n  var body: some View {\n    EmptyState(title: \"Nothing\")\n  }\n}\n",
    )
    .expect("source");
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text = |name: &str| -> String {
        files.iter().filter(|f| f.path.ends_with(name)).map(|f| f.text.clone()).collect()
    };
    let own = text("EmptyStateView.kt");
    assert!(
        own.contains("EmptyState(title = title!!, style = EmptyStateStyle.compact, modifier = modifier)"),
        "{own}"
    );
    assert!(!own.contains("EmptyStateView(title!!"), "{own}");
    let other = text("Other.kt");
    assert!(other.contains("EmptyStateView(\"Nothing\""), "{other}");
}
