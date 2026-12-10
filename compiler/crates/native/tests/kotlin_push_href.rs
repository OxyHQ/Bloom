//! `push(href:)` and `replace(href:)` on the Kotlin backend: the runtime's `navigationAddress`, from a view or any function (the route the
//! path and its query name, a URL with a scheme opened outside the app), and the route table that reads the query.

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
fn a_move_to_a_path_is_the_runtimes_address() {
    let (text, problems) = emitted(
        "view",
        "public struct Row: View {\n  let id: String\n  var body: some View {\n    VStack {\n      Button(\"Open\") { push(href: \"/post/\\(id)\") }\n      Button(\"Home\") { replace(href: \"https://mention.org\") }\n    }\n  }\n}\n",
    );
    assert!(problems.is_empty(), "{problems:?}");
    assert!(text.contains("so.oxy.bloom.ui.navigationAddress(\"/post/${id}\")"), "{text}");
    assert!(
        text.contains("so.oxy.bloom.ui.navigationAddress(\"https://mention.org\", replacing = true)"),
        "{text}"
    );
    assert!(!text.contains("Environment.navigator"), "{text}");
}

/// A free function moves too: the stack a bare `push(route)` goes to, no navigator read where a view draws.
#[test]
fn a_move_outside_a_view_is_the_same_call() {
    let (text, problems) =
        emitted("free", "public func go(_ to: String) {\n  push(href: to)\n  replace(href: \"/a\")\n}\n");
    assert!(problems.is_empty(), "{problems:?}");
    assert!(text.contains("so.oxy.bloom.ui.navigationAddress(to)"), "{text}");
    assert!(text.contains("so.oxy.bloom.ui.navigationAddress(\"/a\", replacing = true)"), "{text}");
}

/// A case's value the path does not name comes from the address's query: an Optional one may be absent, a required one must be there.
#[test]
fn the_route_table_reads_the_query() {
    let (text, problems) = emitted(
        "query",
        "public enum Route: Routable {\n  case home\n  @route(\"/search\")\n  case search(q: String?)\n  @route(\"/feeds/view\")\n  case feedView(descriptor: String)\n}\n",
    );
    assert!(problems.is_empty(), "{problems:?}");
    assert!(
        text.contains("override fun route(segments: List<String>): Any? = route(segments, emptyMap())"),
        "{text}"
    );
    assert!(
        text.contains("override fun route(segments: List<String>, query: Map<String, String>): Any? {"),
        "{text}"
    );
    assert!(text.contains("val v0 = query[\"q\"]"), "{text}");
    assert!(text.contains("val v0 = query[\"descriptor\"]"), "{text}");
    assert!(text.contains("if (v0 != null) return FeedView(v0)"), "{text}");
}
