//! `@Environment(\.pathname)` on the Kotlin backend: the runtime's `Environment.pathname`, the
//! path of the route in front (the runtime's side is core41's `pathname-kotlin-spec.md`).

#[test]
fn the_pathname_is_the_runtimes_path_of_the_route_in_front() {
    let root = std::env::temp_dir().join(format!("bloom-native-pathname-{}", std::process::id()));
    let module = root.join("Sources/Crumbs");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Crumbs\",\n  platforms: [.android(26)],\n  targets: [.module(\"Crumbs\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("Crumb.bloom"),
        "public struct Crumb: View {\n  @Environment(\\.pathname) private var pathname\n  var body: some View {\n    Text(pathname == \"/\" ? \"Home\" : pathname)\n  }\n}\n",
    )
    .expect("source");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert!(text.contains("val pathname = Environment.pathname\n"), "{text}");
}
