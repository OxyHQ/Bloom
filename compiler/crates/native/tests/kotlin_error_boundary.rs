//! `ErrorBoundary` on the Kotlin backend: the runtime's `ErrorBoundary` (`Controls.kt`) takes the default fallback's words (`.title`,
//! `.message`, `.retryLabel`), the app's fallback and `onError`, and its content's effects reach it: `.onAppear` and `effect { }` are
//! the runtime's `BloomEffect`, whose throw goes to the boundary around (`LocalBoundaryFailure`), as the DOM's effect's does; a
//! `.task` stays the task's own (`bloomCatching`). Before, `.message` and `.retryLabel` were "not supported by this backend yet" and
//! the boundary never drew its fallback.

fn emitted(name: &str, source: &str) -> String {
    let root = std::env::temp_dir().join(format!("bloom-native-boundary-{name}-{}", std::process::id()));
    let module = root.join("Sources/Feed");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Feed\",\n  platforms: [.android(26)],\n  targets: [.module(\"Feed\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("Feed.bloom"), source).expect("source");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    files.iter().map(|f| f.text.clone()).collect()
}

#[test]
fn the_boundary_takes_its_words_its_fallback_and_its_report() {
    let text = emitted(
        "words",
        "public struct Feed: View {\n  let id: String\n  var onCrash: (String) -> Void = { _ in }\n  public var body: some View {\n    VStack {\n      ErrorBoundary { Text(\"row\") }\n        .resetKey(id)\n        .title(\"Feed failed\")\n        .message(\"It could not be read.\")\n        .retryLabel(\"Retry\")\n        .onError { error, info in onCrash(id) }\n      ErrorBoundary { Text(\"row\") }\n        .fallback { context in\n          Button(Text(\"Tap to retry\")).onPress(context.retry)\n        }\n    }\n  }\n}\n",
    );
    for part in [
        "resetKey = id",
        "title = \"Feed failed\"",
        "message = \"It could not be read.\"",
        "retryLabel = \"Retry\"",
        "onError = { error, info ->",
        "fallback = { context ->",
        "context.retry",
    ] {
        assert!(text.contains(part), "{part}: {text}");
    }
}

#[test]
fn an_effect_reaches_the_boundary_and_a_task_stays_its_own() {
    let text = emitted(
        "effects",
        "public struct Feed: View {\n  @State private var seen: Int = 0\n  var body: some View {\n    Group { Text(\"row\") }\n      .task { seen += 2 }\n      .onAppear { seen += 1 }\n  }\n}\n",
    );
    assert!(text.contains("BloomEffect(Unit) {"), "{text}");
    assert!(text.contains("LaunchedEffect(Unit) { bloomCatching {"), "{text}");
}

#[test]
fn the_runtime_boundary_reads_what_it_is_given() {
    let params =
        bloom_native::android::runtime_params_of("ErrorBoundary").expect("the runtime's ErrorBoundary");
    for param in ["resetKey", "title", "message", "retryLabel", "onError", "fallback"] {
        assert!(params.contains(param), "{param}");
    }
}
