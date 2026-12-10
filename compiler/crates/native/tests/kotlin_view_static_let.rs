//! A view's `static let` is one value for the program: Kotlin emits it once at the top level,
//! never as a local the composable rebuilds on every recomposition.

#[test]
fn a_views_static_let_is_built_once_on_kotlin() {
    let root = std::env::temp_dir().join(format!("bloom-native-view-static-let-{}", std::process::id()));
    let module = root.join("Sources/Art");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Art\",\n  platforms: [.android(26)],\n  targets: [.module(\"Art\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("Art.bloom"),
        "public struct Badge: View {\n  static let shades = [\"a\", \"b\", \"c\"].map { $0.uppercased() }\n  let index: Int\n\n  var body: some View {\n    Text(shades[index] + Badge.shades[0])\n  }\n}\n",
    )
    .expect("source");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    // Built once, at the top level.
    assert_eq!(text.matches("listOf(\"a\", \"b\", \"c\")").count(), 1, "{text}");
    assert!(text.contains("val Badge__shades = listOf("), "{text}");
    // The composable names it; it never rebuilds it.
    assert!(text.contains("val shades = Badge__shades"), "{text}");
}
