//! `Deferred(after: p) { … } placeholder: { … }` on the Kotlin backend: the content is a static
//! call (one APK), but the placeholder stays until `p` has finished, run once in a
//! `LaunchedEffect`. A value with no Kotlin form (a TS promise) is reported.

fn emit(name: &str, host: &str) -> (String, Vec<String>) {
    let root =
        std::env::temp_dir().join(format!("bloom-native-deferred-after-{}-{name}", std::process::id()));
    for (path, text) in [
        (
            "Package.bloom",
            "let package = Package(\n  name: \"Lazy\",\n  platforms: [.android(26)],\n  targets: [.module(\"Screens\")]\n)\n",
        ),
        (
            "Sources/Screens/Panel.bloom",
            "public struct Panel: View {\n  let title: String\n  var body: some View { Text(title) }\n}\n",
        ),
        ("Sources/Screens/Host.bloom", host),
    ] {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().expect("dir")).expect("package");
        std::fs::write(path, text).expect("source");
    }
    let program = bloom_native::load(&root);
    let _ = std::fs::remove_dir_all(&root);
    let program =
        program.unwrap_or_else(|p| panic!("{:?}", p.iter().map(|p| &p.message).collect::<Vec<_>>()));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    let host = files.iter().find(|f| f.text.contains("fun Host(")).expect("Host's file").text.clone();
    (host, problems.iter().map(|p| p.message.clone()).collect())
}

/// A Bloom `async` call: a suspend call in a `LaunchedEffect`, the placeholder drawn until it is
/// done (a failure too, `bloomTry`), then the content.
#[test]
fn the_placeholder_stays_until_the_async_call_is_done() {
    let (host, problems) = emit(
        "async",
        "import lazy { Panel } from \"./Panel\"\n\nfunc warm() async -> Int { 1 }\n\npublic struct Host: View {\n  var body: some View {\n    VStack {\n      Deferred(after: warm()) { Panel(title: \"Hi\") } placeholder: { Text(\"Loading\") }\n    }\n  }\n}\n",
    );
    assert!(problems.is_empty(), "{problems:?}");
    assert!(host.contains("var settled1 by remember { mutableStateOf(false) }"), "{host}");
    assert!(host.contains("LaunchedEffect(Unit) {\n"), "{host}");
    assert!(host.contains("bloomTry { warm() }\n"), "{host}");
    assert!(host.contains("settled1 = true\n"), "{host}");
    let (content, placeholder) =
        (host.find("Panel(\"Hi\")").expect("content"), host.find("Text(\"Loading\")").expect("placeholder"));
    let (open, otherwise) = (host.find("if (settled1) {").expect("if"), host.find("} else {").expect("else"));
    assert!(open < content && content < otherwise && otherwise < placeholder, "{host}");
    assert!(!host.contains("Deferred"), "{host}");
}

/// A TS promise (here a `Promise` prop) has no Kotlin form: reported, and the content drawn at
/// once so the file still compiles.
#[test]
fn a_ts_promise_is_reported() {
    let (host, problems) = emit(
        "ts",
        "import lazy { Panel } from \"./Panel\"\n\npublic struct Host: View {\n  let load: () -> Promise<Unit>\n\n  var body: some View {\n    Deferred(after: load()) { Panel(title: \"Hi\") } placeholder: { Text(\"Loading\") }\n  }\n}\n",
    );
    assert!(problems.iter().any(|p| p.contains("`Deferred(after:)`")), "{problems:?}");
    assert!(host.contains("Panel(\"Hi\""), "{host}");
    assert!(!host.contains("LaunchedEffect"), "{host}");
}

/// A view whose root is a `Deferred(after:)` holds state and an effect: never an inline composable.
#[test]
fn a_root_deferred_after_is_not_inlined() {
    let (host, problems) = emit(
        "root",
        "import lazy { Panel } from \"./Panel\"\n\nfunc warm() async -> Int { 1 }\n\npublic struct Host: View {\n  var body: some View {\n    Deferred(after: warm()) { Panel(title: \"Hi\") }\n  }\n}\n",
    );
    assert!(problems.is_empty(), "{problems:?}");
    assert!(host.contains("\nfun Host("), "{host}");
    assert!(host.contains("bloomTry { warm() }"), "{host}");
}
