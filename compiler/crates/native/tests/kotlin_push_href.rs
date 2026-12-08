//! `push(href:)` and `replace(href:)` on the Kotlin backend: the runtime navigator's moves
//! (`Environment.navigator`, read where the view draws), a web URL opened outside the app through
//! `\.openURL`'s opener (`Environment.openUri`).

fn emitted(name: &str, source: &str) -> (String, Vec<String>) {
    let root = std::env::temp_dir().join(format!("bloom-native-push-href-{name}-{}", std::process::id()));
    let module = root.join("Sources/Rows");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Rows\",\n  platforms: [.android(26)],\n  targets: [.module(\"Rows\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("Row.bloom"), source).expect("source");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    (files.iter().map(|f| f.text.clone()).collect(), problems.iter().map(|p| p.message.clone()).collect())
}

#[test]
fn a_move_to_a_path_is_the_navigators() {
    let (text, problems) = emitted(
        "view",
        "public struct Row: View {\n  let id: String\n  var body: some View {\n    VStack {\n      Button(\"Open\") { push(href: \"/post/\\(id)\") }\n      Button(\"Home\") { replace(href: \"https://mention.org\") }\n    }\n  }\n}\n",
    );
    assert!(problems.is_empty(), "{problems:?}");
    assert!(
        text.contains(
            "  val bloomNavigator = Environment.navigator\n  val bloomOpenUri = Environment.openUri\n"
        ),
        "{text}"
    );
    assert!(text.contains("bloomNavigator.push(bloomHref)"), "{text}");
    assert!(text.contains("bloomNavigator.replace(bloomHref)"), "{text}");
    assert!(
        text.contains("if (bloomHref.startsWith(\"http://\") || bloomHref.startsWith(\"https://\")) { bloomOpenUri(bloomHref) }"),
        "{text}"
    );
}

/// Outside a view there is no navigator to read: reported, never an unresolved name.
#[test]
fn a_move_outside_a_view_is_reported() {
    let (_, problems) = emitted("free", "public func go() {\n  push(href: \"/a\")\n}\n");
    assert!(problems.iter().any(|p| p.contains("`push(href:)` outside a view")), "{problems:?}");
}

/// A view that does not move reads no navigator.
#[test]
fn a_view_that_does_not_move_reads_none() {
    let (text, problems) =
        emitted("still", "public struct Row: View {\n  var body: some View { Text(\"a\") }\n}\n");
    assert!(problems.is_empty(), "{problems:?}");
    assert!(!text.contains("bloomNavigator"), "{text}");
}
