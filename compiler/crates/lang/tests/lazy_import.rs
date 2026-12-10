//! `import lazy { X } from "./X"`, `Deferred { X(…) } placeholder: { … }` and `preload(X)`: a view
//! whose module loads when it is first drawn or preloaded, one `lazyView` per name with a plain
//! `import()` (no catch handler), drawn in React's `Suspense`.

use bloom_lang::{Options, compile};

/// A folder with a lazily loaded view (`Panel.bloom`), a model that is not a view
/// (`Model.bloom`) and the file under test, compiled at `Host.bloom`.
struct App(std::path::PathBuf);

impl App {
    fn new(name: &str) -> App {
        let root = std::env::temp_dir().join(format!("bloom-lazy-import-{}-{name}", std::process::id()));
        std::fs::create_dir_all(&root).expect("a temporary app");
        std::fs::write(
            root.join("Panel.bloom"),
            "public struct Panel: View {\n  let title: String\n  var body: some View { Text(title) }\n}\n",
        )
        .expect("a view");
        std::fs::write(
            root.join("Model.bloom"),
            "public struct Model {\n  let id: String\n}\n\npublic func load() -> Int { 1 }\n",
        )
        .expect("a model");
        App(root)
    }

    fn compile_with(&self, source: &str) -> bloom_lang::Output {
        let options = Options {
            root: Some(self.0.clone()),
            platform: Some(bloom_lang::Platform::Web),
            ..Default::default()
        };
        compile(source, &self.0.join("Host.bloom").to_string_lossy(), &options)
    }

    fn compile(&self, source: &str) -> bloom_lang::Output {
        self.compile_with(source)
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

const HOST: &str = "import lazy { Panel } from \"./Panel\"\n\npublic struct Host: View {\n  var body: some View {\n    VStack {\n      Deferred { Panel(title: \"Hi\") } placeholder: { Text(\"Loading\") }\n    }\n    .onAppear { preload(Panel) }\n  }\n}\n";

#[test]
fn a_lazy_view_drawn_outside_a_deferred_is_an_error() {
    let app = App::new("outside");
    let out = app.compile(
        "import lazy { Panel } from \"./Panel\"\n\npublic struct Host: View {\n  var body: some View {\n    Panel(title: \"Hi\")\n  }\n}\n",
    );
    assert_eq!(codes(&out), ["B0612"], "{:?}", out.diagnostics);
}

#[test]
fn a_lazy_view_in_a_deferreds_placeholder_is_an_error() {
    let app = App::new("placeholder");
    let out = app.compile(
        "import lazy { Panel } from \"./Panel\"\n\npublic struct Host: View {\n  var body: some View {\n    Deferred { Text(\"a\") } placeholder: { Panel(title: \"b\") }\n  }\n}\n",
    );
    assert_eq!(codes(&out), ["B0612"], "{:?}", out.diagnostics);
}

#[test]
fn a_lazy_view_used_as_a_value_is_an_error() {
    let app = App::new("value");
    let out = app.compile(
        "import lazy { Panel } from \"./Panel\"\n\npublic struct Host: View {\n  var body: some View {\n    let p = Panel\n    Text(\"x\")\n  }\n}\n",
    );
    assert!(codes(&out).iter().any(|c| c == "B0612"), "{:?}", out.diagnostics);
}

#[test]
fn only_a_view_loads_lazily() {
    let app = App::new("non-view");
    let out = app.compile(
        "import lazy { Model, load } from \"./Model\"\n\npublic struct Host: View {\n  var body: some View { Text(\"x\") }\n}\n",
    );
    assert_eq!(codes(&out), ["B0611", "B0611"], "{:?}", out.diagnostics);
}

#[test]
fn preload_takes_a_lazy_view() {
    let app = App::new("preload");
    let out = app.compile(
        "import { Panel } from \"./Panel\"\n\npublic struct Host: View {\n  var body: some View {\n    Panel(title: \"x\").onAppear { preload(Panel) }\n  }\n}\n",
    );
    assert_eq!(codes(&out), ["B0613"], "{:?}", out.diagnostics);
}

#[test]
fn the_dom_renderer_loads_a_lazy_view_when_it_is_drawn() {
    let app = App::new("dom");
    let out = app.compile_with(HOST);
    assert!(out.diagnostics.is_empty(), "{:?}", out.diagnostics);
    // The view's module is imported when it is drawn, never with this file's (the bundler splits it out).
    assert!(
        out.code.contains("const Panel = $lazy(\"Panel\", () => import(\"./Panel.bloom\"));"),
        "{}",
        out.code
    );
    assert!(!out.code.contains("from \"./Panel"), "{}", out.code);
    // The content is shown once the lazy view has loaded, the placeholder until then, and `preload` asks for it.
    assert!(out.code.contains("$deferred(() => "), "{}", out.code);
    assert!(out.code.contains("$preload(Panel)"), "{}", out.code);
}

#[test]
fn import_lazy_parses() {
    let source = "import lazy { Panel, Other as Second } from \"./Panel\"\n";
    let (file, _, diagnostics) = bloom_lang::parse(source, "Host.bloom");
    assert!(diagnostics.is_empty(), "{diagnostics:?}");
    assert!(file.imports[0].lazy);
    // `import lazy` alone is still a module of that name.
    let (file, _, _) = bloom_lang::parse("import lazy\n", "Host.bloom");
    assert!(!file.imports[0].lazy);
}
