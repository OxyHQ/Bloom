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

/// A package whose app draws views of another module (`Sheets`), compiled at the app's `Root.bloom` for the web.
fn package_root(name: &str, root_file: &str) -> (std::path::PathBuf, bloom_lang::Output) {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("lazy-import").join(name);
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in [
        (
            "Package.bloom",
            "let package = Package(\n  name: \"Demo\",\n  targets: [\n    .app(\"Demo\", dependencies: [\"Sheets\"]),\n    .module(\"Sheets\"),\n  ]\n)\n",
        ),
        (
            "Sources/Sheets/Insights.bloom",
            "public struct InsightsSheet: View {\n  var body: some View { Text(\"Insights\") }\n}\n\npublic struct Opener {\n  public var open: Bool = false\n}\n",
        ),
        (
            "Sources/Sheets/Lists.bloom",
            "public struct ListsSheet: View {\n  var body: some View { Text(\"Lists\") }\n}\n\nstruct Hidden: View {\n  var body: some View { Text(\"no\") }\n}\n",
        ),
        ("Sources/Demo/Root.bloom", root_file),
    ] {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }
    let path = root.join("Sources/Demo/Root.bloom");
    let options = Options { platform: Some(bloom_lang::Platform::Web), ..Default::default() };
    let out = compile(root_file, &path.to_string_lossy(), &options);
    (root, out)
}

/// `import lazy { X } from "Module"`: views of another module, named by the module (a string path is for a file of the importer's own
/// module): each is imported lazily from the file that declares it, so the module's sheets leave the importing file's chunk, while a
/// name of the same module used as usual (`Opener`, a type here) stays a plain import.
#[test]
fn a_lazy_view_of_another_module_is_named_by_its_module() {
    let (root, out) = package_root(
        "module",
        "import Sheets\nimport lazy { InsightsSheet, ListsSheet } from \"Sheets\"\n\npublic struct Root: View {\n  @State private var opener = Opener()\n\n  var body: some View {\n    Text(\"Home\")\n    .sheet(opener.open, { Deferred { InsightsSheet() } placeholder: { Text(\"Loading\") } })\n    .sheet(opener.open, { Deferred { ListsSheet() } })\n  }\n}\n",
    );
    let _ = std::fs::remove_dir_all(&root);
    assert!(out.diagnostics.is_empty(), "{:?}", out.diagnostics);
    assert!(
        out.code.contains(
            "const InsightsSheet = $lazy(\"InsightsSheet\", () => import(\"../Sheets/Insights.bloom\"));"
        ),
        "{}",
        out.code
    );
    assert!(
        out.code
            .contains("const ListsSheet = $lazy(\"ListsSheet\", () => import(\"../Sheets/Lists.bloom\"));"),
        "{}",
        out.code
    );
    assert!(!out.code.contains("from \"../Sheets/Lists.bloom\""), "{}", out.code);
    assert!(out.code.contains("import { type Opener } from \"../Sheets/Insights.bloom\";"), "{}", out.code);
}

/// A name the module does not declare public (or does not declare) is B0611, said where it is named.
#[test]
fn a_lazy_import_from_a_module_names_its_public_views() {
    let (root, out) = package_root(
        "module-names",
        "import lazy { Hidden, Missing } from \"Sheets\"\n\npublic struct Root: View {\n  var body: some View { Text(\"Home\") }\n}\n",
    );
    let _ = std::fs::remove_dir_all(&root);
    assert_eq!(codes(&out), ["B0611", "B0611"], "{:?}", out.diagnostics);
    assert!(
        out.diagnostics[0].message.contains("`Hidden` is not a public view of `Sheets`"),
        "{:?}",
        out.diagnostics
    );
}

/// A view in a file written for one platform (`Shortcuts.web.bloom`, `Card.web.bloom`), imported lazily by its module or as a sibling: the
/// import names the module the build writes for it, under its base name (`Shortcuts.bloom`), as every import of a platform file does. It
/// named the platform's file itself, which the web build's bundle has no module for (Mention's `KeyboardShortcutsHost`, 2026-12-11).
#[test]
fn a_lazy_view_of_a_platform_file_is_imported_by_its_built_module() {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("lazy-import").join("platform");
    let _ = std::fs::remove_dir_all(&root);
    let host = "import lazy { ShortcutsHost } from \"Sheets\"\nimport lazy { Card } from \"./Card\"\n\npublic struct Root: View {\n  var body: some View {\n    VStack {\n      Deferred { ShortcutsHost() }\n      Deferred { Card() }\n    }\n  }\n}\n";
    for (path, text) in [
        (
            "Package.bloom",
            "let package = Package(\n  name: \"Demo\",\n  targets: [\n    .app(\"Demo\", dependencies: [\"Sheets\"]),\n    .module(\"Sheets\"),\n  ]\n)\n",
        ),
        (
            "Sources/Sheets/Shortcuts.web.bloom",
            "public struct ShortcutsHost: View {\n  var body: some View { Text(\"?\") }\n}\n",
        ),
        (
            "Sources/Demo/Card.web.bloom",
            "public struct Card: View {\n  var body: some View { Text(\"card\") }\n}\n",
        ),
        ("Sources/Demo/Root.bloom", host),
    ] {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }
    let options = Options { platform: Some(bloom_lang::Platform::Web), ..Default::default() };
    let out = compile(host, &root.join("Sources/Demo/Root.bloom").to_string_lossy(), &options);
    let _ = std::fs::remove_dir_all(&root);
    assert!(out.diagnostics.is_empty(), "{:?}", out.diagnostics);
    assert!(
        out.code.contains(
            "const ShortcutsHost = $lazy(\"ShortcutsHost\", () => import(\"../Sheets/Shortcuts.bloom\"));"
        ),
        "{}",
        out.code
    );
    assert!(
        out.code.contains("const Card = $lazy(\"Card\", () => import(\"./Card.bloom\"));"),
        "{}",
        out.code
    );
}
