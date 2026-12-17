//! Arguments the Kotlin backend must write as kotlinc takes them: a view passed to a node that takes one is drawn (one whose
//! runtime takes none is reported, `android.rs`'s `view_argument_tests`), and a conditional count widens to the lookup's `Double?`.

fn emit(source: &str) -> Vec<String> {
    let root =
        std::env::temp_dir().join(format!("bloom-native-view-arg-{}-{}", std::process::id(), source.len()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/Titles");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Titles\",\n  platforms: [.android(26)],\n  targets: [.module(\"Titles\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("Titles.bloom"), source).expect("source");
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (_, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    problems.iter().map(|p| p.message.clone()).collect()
}

#[test]
fn a_view_a_node_takes_is_drawn() {
    let problems = emit(
        "public struct Titles: View {\n  var body: some View {\n    Button(HStack { Icon(.sparkling); Text(\"Summary\") })\n  }\n}\n",
    );
    assert!(problems.is_empty(), "{problems:?}");
}

/// `String(localized:count:)` with a conditional count (`isFailed ? failed.count : pending.count`): its `Int` widens to the lookup's
/// `Double?`, as a plain `Int` does, not a `Long` kotlinc refuses ("actual type is 'Long', but 'Double?' was expected").
#[test]
fn a_conditional_int_count_widens() {
    let root = std::env::temp_dir().join(format!("bloom-native-count-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/Counts");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Counts\",\n  platforms: [.android(26)],\n  targets: [.module(\"Counts\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("Counts.bloom"),
        "public struct Counts: View {\n  let failed: [String]\n  let pending: [String]\n  var body: some View {\n    Text(String(localized: \"a\", count: failed.isEmpty ? pending.count : failed.count))\n  }\n}\n",
    )
    .expect("source");
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{problems:?}");
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert!(
        text.contains("count = ((if (") && text.contains(".count)).toDouble()"),
        "the count is not widened: {text}"
    );
}
