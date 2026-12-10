//! The modules `bloom dev web` serves link: every name a module imports is a name the module it comes from exports.
//!
//! A browser links a module graph before it runs any of it, and a named import the target does not export is a `SyntaxError` that stops
//! the whole page, with a blank screen and one line in the console. Nothing in the compiler sees it: a generated module imports `toast`
//! from the language's `/core` entry (which the DOM answers with its token table), or `Avatar` from where a node is not, and every test
//! that reads the generated text passes. This test is the browser's link step, run on the modules the server serves: it loads the page of a
//! small app that calls what the DOM runtime must provide, follows every static import and export-from, and fails with the importer, the
//! name and the target of each import that would not link.
//!
//! The check is `link_errors`, over any set of modules, so a page that cannot be built here can still be checked with it: save its modules
//! (`curl` every `/@m/…` the page names) and give them to it. See `docs/bloom-toolchain.mdx`, "Linking the served modules".
mod common;

use std::collections::{BTreeMap, BTreeSet, VecDeque};
use std::fs;

use common::{app, get, start};
use oxc_allocator::Allocator;
use oxc_parser::Parser;
use oxc_span::SourceType;
use oxc_syntax::module_record::{ExportExportName, ExportImportName, ImportImportName};

/// What a module offers and what it asks of others, from the parser's module record (the ECMAScript module record: requested modules and
/// the import, export and re-export entries). A declaration may bind several names (`export const a = 1, b = 2`, `export const { a, b } =
/// x`), which no pattern match over the text sees.
#[derive(Default)]
struct Interface {
    /// Names it exports itself, `default` among them, and the one `export * as ns from` makes.
    own: BTreeSet<String>,
    /// Names it re-exports from another module (`export { a as b } from`): (module as written, name asked of it); `b` is in `own`.
    asks: Vec<(String, String)>,
    /// What it imports by name, `default` for a default import: (module as written, name).
    imports: Vec<(String, String)>,
    /// The modules it re-exports every name of (`export * from`), as written.
    stars: Vec<String>,
    /// Every module it requests statically, as written: what the page loads when it loads this.
    requests: Vec<String>,
}

/// The interface of one served module (JavaScript), or why it does not parse.
fn interface(url: &str, source: &str) -> Result<Interface, String> {
    let allocator = Allocator::default();
    let parsed = Parser::new(&allocator, source, SourceType::mjs()).parse();
    if !parsed.diagnostics.is_empty() {
        let errors: Vec<String> = parsed.diagnostics.iter().map(|e| e.to_string()).collect();
        return Err(format!("{url} does not parse: {}", errors.join("; ")));
    }
    let record = &parsed.module_record;
    let mut face = Interface {
        requests: record.requested_modules.keys().map(|name| name.to_string()).collect(),
        ..Interface::default()
    };
    for entry in &record.import_entries {
        let from = entry.module_request.name.to_string();
        match &entry.import_name {
            ImportImportName::Name(name) => face.imports.push((from, name.name.to_string())),
            ImportImportName::Default(_) => face.imports.push((from, "default".to_string())),
            // A namespace import asks for no name.
            ImportImportName::NamespaceObject => {}
        }
    }
    for entry in &record.local_export_entries {
        match &entry.export_name {
            ExportExportName::Name(name) => {
                face.own.insert(name.name.to_string());
            }
            ExportExportName::Default(_) => {
                face.own.insert("default".to_string());
            }
            ExportExportName::Null => {}
        }
    }
    for entry in record.indirect_export_entries.iter().chain(&record.star_export_entries) {
        let Some(request) = &entry.module_request else { continue };
        let from = request.name.to_string();
        let exported = match &entry.export_name {
            ExportExportName::Name(name) => Some(name.name.to_string()),
            ExportExportName::Default(_) => Some("default".to_string()),
            ExportExportName::Null => None,
        };
        match (&entry.import_name, exported) {
            // `export { a as b } from`: `b` is offered, and the target must have `a`.
            (ExportImportName::Name(asked), Some(name)) => {
                face.own.insert(name);
                face.asks.push((from, asked.name.to_string()));
            }
            // `export * as ns from`: the namespace is one name, and asks for none.
            (ExportImportName::All | ExportImportName::AllButDefault, Some(name)) => {
                face.own.insert(name);
            }
            // `export * from`: every name but the default.
            (ExportImportName::All | ExportImportName::AllButDefault, None) => face.stars.push(from),
            _ => {}
        }
    }
    Ok(face)
}

/// The module `spec` names from the module at `url`, as a key of the graph: the page's modules are `/@m/…`, a module names another with
/// its absolute path (`/@m/@rt/index.ts?v=…`) or a path relative to itself; a query is a version, not a file. Anything else (`https:`)
/// is not served here and not linked.
fn resolve(url: &str, spec: &str) -> Option<String> {
    let path = spec.split('?').next().unwrap_or(spec);
    if path.starts_with("/@m/") {
        return Some(path.to_string());
    }
    if !(path.starts_with("./") || path.starts_with("../")) {
        return None;
    }
    let mut parts: Vec<&str> = url.split('/').collect();
    parts.pop();
    for part in path.split('/') {
        match part {
            "." => {}
            ".." => {
                parts.pop();
            }
            other => parts.push(other),
        }
    }
    Some(parts.join("/"))
}

/// Every name a module of `modules` (keyed by its `/@m/…` path) imports by name from another module of the set that does not export it,
/// as `importer imports `name` from target`. A module that does not parse is an error of its own.
fn link_errors(modules: &BTreeMap<String, String>) -> Vec<String> {
    let mut faces = BTreeMap::new();
    let mut errors = Vec::new();
    for (url, source) in modules {
        match interface(url, source) {
            Ok(face) => {
                faces.insert(url.clone(), face);
            }
            Err(error) => errors.push(error),
        }
    }
    // Every name a module offers, through its `export *`s (a cycle offers what it has met).
    fn offered(
        url: &str,
        faces: &BTreeMap<String, Interface>,
        seen: &mut BTreeSet<String>,
        out: &mut BTreeSet<String>,
    ) {
        if !seen.insert(url.to_string()) {
            return;
        }
        let Some(face) = faces.get(url) else { return };
        out.extend(face.own.iter().cloned());
        for star in &face.stars {
            if let Some(target) = resolve(url, star) {
                // `export *` never re-exports a default.
                let mut inner = BTreeSet::new();
                offered(&target, faces, seen, &mut inner);
                inner.remove("default");
                out.extend(inner);
            }
        }
    }
    for (url, face) in &faces {
        for (from, name) in face.imports.iter().chain(&face.asks) {
            let Some(target) = resolve(url, from) else { continue };
            if !faces.contains_key(&target) {
                continue;
            }
            let mut names = BTreeSet::new();
            offered(&target, &faces, &mut BTreeSet::new(), &mut names);
            if !names.contains(name) {
                errors.push(format!("{url} imports `{name}` from {target}, which does not export it"));
            }
        }
    }
    errors
}

/// The modules the page at `port` loads: its own `/@m/…` references, then every static import of each.
fn load_graph(port: u16) -> BTreeMap<String, String> {
    let host = format!("localhost:{port}");
    let (status, page) = get(port, "/", &host);
    assert!(status.contains("200"), "{status}");
    let mut queue: VecDeque<String> = VecDeque::new();
    let mut rest = page.as_str();
    while let Some(at) = rest.find("/@m/") {
        let tail = &rest[at..];
        let end = tail.find(['"', '\'', ' ', '<', '>']).unwrap_or(tail.len());
        queue.push_back(tail[..end].split('?').next().unwrap().to_string());
        rest = &tail[end..];
    }
    let mut modules = BTreeMap::new();
    while let Some(url) = queue.pop_front() {
        if modules.contains_key(&url) {
            continue;
        }
        let (status, source) = get(port, &url, &host);
        assert!(status.contains("200"), "{url}: {status}");
        if let Ok(face) = interface(&url, &source) {
            for from in &face.requests {
                if let Some(next) = resolve(&url, from) {
                    queue.push_back(next);
                }
            }
        }
        modules.insert(url, source);
    }
    modules
}

fn modules(files: &[(&str, &str)]) -> BTreeMap<String, String> {
    files.iter().map(|(url, source)| (url.to_string(), source.to_string())).collect()
}

#[test]
fn a_name_the_target_does_not_export_is_found() {
    let graph = modules(&[
        (
            "/@m/a.js",
            "import { toast, ok } from \"/@m/core.js?v=1\";\nimport def, { alias } from \"./lib.js\";\nimport * as all from \"./lib.js\";\n",
        ),
        ("/@m/core.js", "export function defineTokens() {}\nexport const ok = 1;\n"),
        (
            "/@m/lib.js",
            "export { x as alias } from \"./deep.js\";\nexport * from \"./deep.js\";\nexport default 1;\n",
        ),
        (
            "/@m/deep.js",
            "export const x = 1, y = 2;\nexport const { p, q: [r] } = { p: 1, q: [2] };\nexport class K {}\n",
        ),
    ]);
    assert_eq!(
        link_errors(&graph),
        vec!["/@m/a.js imports `toast` from /@m/core.js, which does not export it".to_string()]
    );
}

#[test]
fn every_name_of_a_declaration_a_star_or_a_default_is_exported() {
    let graph = modules(&[
        ("/@m/a.js", "import { a, b, c, d, e, K } from \"./b.js\";\nimport z from \"./b.js\";\n"),
        (
            "/@m/b.js",
            "export const a = 1, b = 2;\nexport * from \"./c.js\";\nexport { e };\nexport * as d from \"./c.js\";\nexport class K {}\nexport default function () {}\nconst e = 5;\n",
        ),
        ("/@m/c.js", "export const { c } = { c: 1 };\nexport default 3;\n"),
    ]);
    assert_eq!(link_errors(&graph), Vec::<String>::new());
    // A star does not carry the target's default.
    let graph = modules(&[
        ("/@m/a.js", "import q from \"./b.js\";\n"),
        ("/@m/b.js", "export * from \"./c.js\";\n"),
        ("/@m/c.js", "export default 3;\n"),
    ]);
    assert_eq!(link_errors(&graph).len(), 1);
}

const APP: &str = "import Bloom

func mark(_ name: String) -> View { Avatar(nil, { name: name }).size(.md) }

public struct App: View {
  public var body: some View {
    VStack {
      mark(\"Ana\")
      Button(\"Save\") { toast(\"Saved\") }
      Button(\"Fail\") { toast(\"Failed\", type: \"error\") }
      Button(\"Dismiss\") { toast.dismiss() }
      Button(\"Go\") { navigate(\"/settings\") }
    }
  }
}
";

#[test]
fn the_modules_of_a_page_that_calls_the_runtime_link() {
    let app = app("links");
    fs::write(app.join("Sources/Probe/App.bloom"), APP).unwrap();
    let dev = start(&app);
    let graph = load_graph(dev.port);
    // The app's module and the runtime are in the graph, and no bundler stands between them.
    assert!(graph.contains_key("/@m/Sources/Probe/App.bloom"), "{:?}", graph.keys().collect::<Vec<_>>());
    assert!(
        graph.contains_key("/@m/@rt/index.ts") && graph.contains_key("/@m/@rt/toast.ts"),
        "{:?}",
        graph.keys().collect::<Vec<_>>()
    );
    let errors = link_errors(&graph);
    assert!(errors.is_empty(), "the page would not load:\n{}", errors.join("\n"));
    let _ = fs::remove_dir_all(app.parent().unwrap());
}

/// The page of a `bloom dev web` already running (an app too large to build in a test): `BLOOM_DEV_PORT=4350 cargo test -p bloomc --test
/// dev_web_links -- --ignored`.
#[test]
#[ignore = "needs a running server: BLOOM_DEV_PORT"]
fn a_running_servers_modules_link() {
    let port: u16 = std::env::var("BLOOM_DEV_PORT").expect("BLOOM_DEV_PORT").parse().expect("a port");
    let graph = load_graph(port);
    let errors = link_errors(&graph);
    assert!(errors.is_empty(), "{} modules; the page would not load:\n{}", graph.len(), errors.join("\n"));
}
