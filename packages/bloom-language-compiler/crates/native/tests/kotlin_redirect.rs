//! `Redirect(to: href)` on the Kotlin backend: once it appears, the runtime's navigator replaces
//! the route in front with the path (the runtime's side is core41's `redirect-kotlin-spec.md`).

#[test]
fn a_redirect_replaces_the_route_once_it_appears() {
    let root = std::env::temp_dir().join(format!("bloom-native-redirect-{}", std::process::id()));
    let module = root.join("Sources/Gates");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Gates\",\n  platforms: [.android(26)],\n  targets: [.module(\"Gates\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("Gate.bloom"),
        "public struct Gate: View {\n  let signedIn: Bool\n  var body: some View {\n    if signedIn {\n      Redirect(to: \"/home\")\n    } else {\n      Text(\"Sign in\")\n    }\n  }\n}\n",
    )
    .expect("source");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert!(text.contains("val bloomRedirectNavigator = Environment.navigator\n"), "{text}");
    assert!(text.contains("val bloomRedirectTo = \"/home\"\n"), "{text}");
    assert!(
        text.contains("LaunchedEffect(Unit) { bloomRedirectNavigator.replace(bloomRedirectTo) }\n"),
        "{text}"
    );
}
