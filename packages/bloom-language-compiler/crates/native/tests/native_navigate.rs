//! `navigate(path, params)` on Kotlin: the runtime's action over the stack's routes, and
//! `--std Navigation` is the runtime's.

/// `navigate("/t/[name]", name: term)` on Kotlin is the runtime's action over the stack's routes,
/// and `--std Navigation` brings no second `NavigationStack`: the runtime is it.
#[test]
fn navigate_is_the_runtimes_action_and_the_std_navigation_is_the_runtime() {
    let root = std::env::temp_dir().join(format!("bloom-native-navigate-{}", std::process::id()));
    let module = root.join("Sources/Trends");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Trends\",\n  platforms: [.android(26)],\n  targets: [.module(\"Trends\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("Trends.bloom"),
        "public struct Trends: View {\n  let term: String\n  var body: some View {\n    VStack {\n      Button(\"Open\") { navigate(\"/t/[name]\", name: term)() }\n      Button(\"Home\") { navigate(\"/\")() }\n    }\n  }\n}\n",
    )
    .expect("source");
    let program = bloom_native::load_with_std(&root, &["Navigation", "Core"])
        .unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let kt: String = files.iter().map(|f| f.text.clone()).collect();
    assert!(kt.contains("navigate(\"/t/[name]\", mapOf(\"name\" to (term)))()"), "{kt}");
    assert!(kt.contains("navigate(\"/\")()"), "{kt}");
    assert!(!kt.contains("navigationRoot") && !kt.contains("navigationPush"), "{kt}");
}
