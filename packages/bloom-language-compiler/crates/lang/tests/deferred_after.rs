//! `Deferred(after: p) { X(…) } placeholder: { … }`: the placeholder stays until the lazy views in
//! the content have loaded and the pending value `p` (a TS promise, a Bloom `async` call) has
//! settled. On TS it is the runtime's `DeferredAfter`, which calls `after` once per mount.

use bloom_lang::{Options, Renderer, compile};

/// A folder with a lazily loaded view (`Panel.bloom`) and a TS module of promises
/// (`tagField.ts`), the file under test compiled at `Host.bloom`.
struct App(std::path::PathBuf);

impl App {
    fn new(name: &str) -> App {
        let root = std::env::temp_dir().join(format!("bloom-deferred-after-{}-{name}", std::process::id()));
        std::fs::create_dir_all(&root).expect("a temporary app");
        std::fs::write(
            root.join("Panel.bloom"),
            "public struct Panel: View {\n  let title: String\n  var body: some View { Text(title) }\n}\n",
        )
        .expect("a view");
        std::fs::write(
            root.join("tagField.ts"),
            "export declare function preloadTagField(): Promise<void>;\nexport declare function count(): number;\n",
        )
        .expect("a TS module");
        App(root)
    }

    fn compile_with(&self, source: &str, renderer: Renderer) -> bloom_lang::Output {
        let options =
            Options { root: Some(self.0.clone()), renderer, allow_ts_imports: true, ..Default::default() };
        compile(source, &self.0.join("Host.bloom").to_string_lossy(), &options)
    }

    fn compile(&self, source: &str) -> bloom_lang::Output {
        self.compile_with(source, Renderer::default())
    }
}

impl Drop for App {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

fn codes(out: &bloom_lang::Output) -> Vec<String> {
    out.diagnostics.iter().map(|d| d.code.to_string()).collect::<Vec<_>>()
}

/// A host drawing `Panel` lazily, `deferred` being its `Deferred` line.
fn host(deferred: &str) -> String {
    format!(
        "import lazy {{ Panel }} from \"./Panel\"\nimport {{ preloadTagField, count }} from \"./tagField\"\n\nfunc warm() async -> Int {{ 1 }}\n\npublic struct Host: View {{\n  let title: String\n\n  var body: some View {{\n    VStack {{\n      {deferred}\n    }}\n  }}\n}}\n"
    )
}

#[test]
fn a_ts_promise_is_waited_for_by_the_runtimes_deferred_after() {
    let app = App::new("ts");
    let out = app.compile(&host(
        "Deferred(after: preloadTagField()) { Panel(title: title) } placeholder: { Text(\"Loading\") }",
    ));
    assert!(out.diagnostics.is_empty(), "{:?}", out.diagnostics);
    // A thunk, so the runtime calls it once per mount (a state initialiser), never per render.
    assert!(
        out.code.contains(
            "$jsx(DeferredAfter, { after: () => preloadTagField(), fallback: $render($view0), children: $render(Embed($jsx(Panel, { title: title }"
        ),
        "{}",
        out.code
    );
    assert!(out.code.contains("DeferredAfter"), "{}", out.code);
    let core =
        out.code.lines().find(|l| l.contains("from \"@oxy.so/bloom-language/core\"")).expect("core import");
    assert!(core.contains("DeferredAfter"), "{core}");
    // No `Suspense` of its own: `DeferredAfter` holds it.
    assert!(!out.code.contains("Suspense"), "{}", out.code);
}

#[test]
fn a_bloom_async_call_is_waited_for_too() {
    let app = App::new("bloom-async");
    let out = app.compile(&host("Deferred(after: warm()) { Panel(title: \"Hi\") }"));
    assert!(out.diagnostics.is_empty(), "{:?}", out.diagnostics);
    assert!(
        out.code.contains("$jsx(DeferredAfter, { after: () => warm(), fallback: null, children: $render("),
        "{}",
        out.code
    );
}

#[test]
fn a_deferred_without_after_is_still_suspense() {
    let app = App::new("plain");
    let out = app.compile(&host("Deferred { Panel(title: \"Hi\") } placeholder: { Text(\"Loading\") }"));
    assert!(out.diagnostics.is_empty(), "{:?}", out.diagnostics);
    assert!(out.code.contains("$jsx(Suspense, { fallback: $render("), "{}", out.code);
    assert!(!out.code.contains("DeferredAfter"), "{}", out.code);
}

#[test]
fn after_takes_a_pending_value() {
    let app = App::new("not-pending");
    for value in ["count()", "title", "1"] {
        let out = app.compile(&host(&format!("Deferred(after: {value}) {{ Panel(title: \"Hi\") }}")));
        assert!(codes(&out).iter().any(|c| c == "B0614"), "{value}: {:?}", out.diagnostics);
        let refused = out.diagnostics.iter().find(|d| d.code == "B0614").expect("B0614");
        assert!(refused.rendered.contains("without `await`"), "{}", refused.rendered);
    }
}

#[test]
fn deferred_takes_one_after_in_its_parentheses() {
    let app = App::new("one-after");
    let twice =
        app.compile(&host("Deferred(after: warm(), after: preloadTagField()) { Panel(title: \"Hi\") }"));
    assert_eq!(codes(&twice), ["B0207"], "{:?}", twice.diagnostics);
    let other = app.compile(&host("Deferred(until: warm()) { Panel(title: \"Hi\") }"));
    assert_eq!(codes(&other), ["B0207"], "{:?}", other.diagnostics);
    // The placeholder is written after the content, not in the parentheses.
    let inside =
        app.compile(&host("Deferred(after: warm(), placeholder: { Text(\"a\") }) { Panel(title: \"Hi\") }"));
    assert_eq!(codes(&inside), ["B0207"], "{:?}", inside.diagnostics);
}

#[test]
fn the_dom_renderer_reports_deferred_after() {
    let app = App::new("dom");
    let out = app.compile_with(
        &host("Deferred(after: preloadTagField()) { Panel(title: \"Hi\") } placeholder: { Text(\"…\") }"),
        Renderer::Dom,
    );
    assert!(codes(&out).iter().any(|c| c == "B0960"), "{:?}", out.diagnostics);
}
