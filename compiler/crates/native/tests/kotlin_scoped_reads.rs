//! What a list or a pager changes recomposes only what reads it, on Kotlin. A `.task(id:)`'s id and a `.documentTitle`'s title are read
//! in scopes of their own (the runtime's `BloomTask` and `BloomDocumentTitle { … }`), so a state they read (a pager's page in front) does
//! not recompose the whole view that declares them (Mention's Clips recomposed its screen, 7 ms on the Pixel, at every page change). A
//! list's rows are handed equal, stable values when their items are equal (`VirtualListRow`, `KeyedRow`), so Compose skips them when the
//! list recomposes (a feed row recomposed with its list, 3.4 ms, 23 times in 20 s), and a pager's page reads whether it is warm through a
//! derived state, not the page in front itself.

use std::path::Path;

fn runtime(name: &str) -> String {
    std::fs::read_to_string(
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/android/so/oxy/bloom/ui").join(name),
    )
    .unwrap_or_else(|e| panic!("{name}: {e}"))
}

fn emit(source: &str) -> String {
    let root = std::env::temp_dir().join(format!("bloom-native-scoped-reads-{}", std::process::id()));
    let module = root.join("Sources/Reels");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Reels\",\n  platforms: [.android(26)],\n  targets: [.module(\"Reels\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("Reels.bloom"), source).expect("source");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    files.iter().map(|f| f.text.clone()).collect()
}

#[test]
fn a_tasks_id_and_a_document_title_are_read_in_scopes_of_their_own() {
    let text = emit(
        "public struct Reels: View {\n  @State private var current: String? = none\n  @State private var seen: Int = 0\n\n  var body: some View {\n    Text(\"Reels\")\n      .documentTitle(current ?? \"Clips\")\n      .task(id: current ?? \"\") {\n        guard current != none else { return }\n        seen += 1\n      }\n      .task {\n        seen = 0\n      }\n  }\n}\n",
    );
    // The id is a lambda `BloomTask` reads; a `return` in the body leaves its lambda.
    assert!(text.contains("BloomTask({ current ?: \"\" }) { bloomCatching {"), "{text}");
    assert!(text.contains("return@BloomTask"), "{text}");
    assert!(!text.contains("LaunchedEffect(current"), "{text}");
    // A task with no id runs once, as before.
    assert!(text.contains("LaunchedEffect(Unit) { bloomCatching {"), "{text}");
    // The title is a lambda too.
    assert!(text.contains("BloomDocumentTitle { current ?: \"Clips\" }"), "{text}");
}

#[test]
fn the_runtime_reads_the_id_and_the_title_where_they_are_handed() {
    let tasks = runtime("Async.kt");
    assert!(tasks.contains("fun BloomTask(id: () -> Any?, block: suspend CoroutineScope.() -> Unit) {"));
    assert!(tasks.contains("androidx.compose.runtime.LaunchedEffect(id(), block = block)"));
    let head = runtime("DocumentHead.kt");
    assert!(
        head.contains("fun BloomDocumentTitle(title: () -> String?) {\n  BloomDocumentTitle(title())\n}")
    );
}

#[test]
fn a_rows_value_is_equal_and_stable_when_its_item_is() {
    let views = runtime("Views.kt");
    assert!(views.contains(
        "@androidx.compose.runtime.Immutable\ndata class KeyedRow<T>(val value: T, override val id: String) : Identifiable"
    ));
    assert!(views.contains(
        "@androidx.compose.runtime.Immutable\ndata class VirtualListRow<T>(val item: T, val index: Long)"
    ));
}

#[test]
fn a_pagers_page_reads_whether_it_is_warm_through_a_derived_state() {
    let paging = runtime("Paging.kt");
    assert!(
        paging.contains(
            "val warm by remember(index) { derivedStateOf { abs(index - state.settledPage) <= 1 } }"
        )
    );
    assert!(!paging.contains("val warm = abs(index - state.settledPage)"));
}
