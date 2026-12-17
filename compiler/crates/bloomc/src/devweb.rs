//! `bloom dev web` (ADR 0006): the package's page served for development. The page is Bloom's DOM
//! build, as `bloom build web --renderer dom` makes it, with four differences that cost a
//! production build nothing, because they are not in it:
//!
//! - **No bundle.** Every module is its own ES module, served from memory at `/@m/<path>`. A save
//!   compiles the file that changed (and the files that import it, when what they see of it
//!   changed: its interface), and nothing is bundled or written to disk.
//! - **A live channel.** `/@dev/events` is a server-sent-events stream. A save that compiles sends
//!   `update` with the modules to evaluate again (the changed ones, plus their importers for
//!   changes outside view implementations, each under a new `?v=`); the page swaps the views in
//!   place (`dom/dev/dev.ts`), keeping their state, scroll and focus. What cannot be applied in
//!   place (the entry, the manifest, a resource, a string catalog) sends `reload`. A save that
//!   does not compile sends `error`: the page keeps its last good build and shows the problem.
//! - **The page's errors in the terminal.** The page sends its uncaught exceptions, unhandled
//!   rejections and `console.error`s to `/@dev/log`, printed beside the compile problems.
//! - **Origins.** The modules are compiled with [`bloom_lang::Options::devtools`]: each drawn node
//!   carries `data-bloom-src="<file>:<line>:<column>"` and `data-bloom-view`, and each view is a
//!   hot-swappable instance in a tree the inspector reads (`dom/dev/inspector.ts`).
//!
//! The server is `std::net` alone (the workspace takes no new crates). It listens on the loopback
//! and answers only a `Host` that is the loopback's.

use std::collections::{BTreeMap, BTreeSet, HashMap, VecDeque};
use std::io::{BufRead, BufReader, Write};
use std::net::{Ipv4Addr, SocketAddr, TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Condvar, Mutex, RwLock};
use std::time::{Duration, Instant, SystemTime};

use crate::dom;
use crate::project::Package;

/// How often the files are looked at for a save.
const WATCH_EVERY: Duration = Duration::from_millis(25);
/// What an editor that writes a file in two steps is given to finish.
const SETTLE: Duration = Duration::from_millis(10);
/// The stack of the thread that compiles a save: a main thread's, as the build's pool has (`parallel.rs`).
const COMPILE_STACK: usize = 8 * 1024 * 1024;
/// The default port; the next free one when it is taken.
const DEFAULT_PORT: u16 = 8081;

/// `bloom dev web` flags.
pub struct DevOptions {
    pub jobs: usize,
    /// Select the app's release branches while retaining the development runtime.
    pub release: bool,
    /// A phone may forward a different local port to this listener with adb reverse.
    pub device_port: Option<u16>,
    /// `--view Module/View`: the view the page mounts.
    pub view: Option<String>,
    /// `--port N` (`0`: one the system picks, named in the line that says where the page is).
    pub port: Option<u16>,
    /// `--editor <name or URL template>` (`vscode`, `cursor`, `zed`, `idea`, or `myeditor://{file}:{line}`);
    /// `$BLOOM_EDITOR` otherwise.
    pub editor: Option<String>,
}

/// The editor's URL for a file, with `{file}`, `{line}` and `{column}`.
fn editor_template(wanted: Option<&str>) -> String {
    let env = std::env::var("BLOOM_EDITOR").ok();
    match wanted.or(env.as_deref()).unwrap_or("vscode") {
        "vscode" => "vscode://file/{file}:{line}:{column}".into(),
        "vscode-insiders" => "vscode-insiders://file/{file}:{line}:{column}".into(),
        "cursor" => "cursor://file/{file}:{line}:{column}".into(),
        "windsurf" => "windsurf://file/{file}:{line}:{column}".into(),
        "zed" => "zed://file/{file}:{line}:{column}".into(),
        "idea" => "idea://open?file={file}&line={line}&column={column}".into(),
        "sublime" => "subl://open?url=file://{file}&line={line}&column={column}".into(),
        template => template.to_string(),
    }
}

// ---- what a problem looks like on the page ----------------------------------------------------

#[derive(Clone, Debug, PartialEq)]
struct Problem {
    file: String,
    line: u32,
    column: u32,
    code: String,
    /// `error` or `warning`.
    severity: &'static str,
    message: String,
    /// The compiler's frame: the source with the caret, the help and the docs link.
    frame: String,
    /// The fix, as a sentence (`did you mean "md"?`), or empty.
    help: String,
    /// The docs link, or empty.
    docs: String,
}

fn json_string(text: &str) -> String {
    let mut out = String::with_capacity(text.len() + 2);
    out.push('"');
    for c in text.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if (c as u32) < 0x20 => out.push_str(&format!("\\u{:04x}", c as u32)),
            c => out.push(c),
        }
    }
    out.push('"');
    out
}

impl Problem {
    fn json(&self) -> String {
        format!(
            "{{\"file\":{},\"line\":{},\"column\":{},\"code\":{},\"severity\":\"{}\",\"message\":{},\"frame\":{},\"help\":{},\"docs\":{}}}",
            json_string(&self.file),
            self.line,
            self.column,
            json_string(&self.code),
            self.severity,
            json_string(&self.message),
            json_string(&self.frame),
            json_string(&self.help),
            json_string(&self.docs)
        )
    }

    fn plain(file: &str, message: impl Into<String>) -> Problem {
        Problem {
            file: file.to_string(),
            line: 0,
            column: 0,
            code: "dev".into(),
            severity: "error",
            message: message.into(),
            frame: String::new(),
            help: String::new(),
            docs: String::new(),
        }
    }

    /// A compiler diagnostic of `file` (shown relative to the mirror).
    fn of(d: &bloom_lang::Diagnostic, file: String) -> Problem {
        Problem {
            file,
            line: d.line,
            column: d.column,
            code: d.code.to_string(),
            severity: match d.severity {
                bloom_lang::Severity::Error => "error",
                bloom_lang::Severity::Warning => "warning",
            },
            message: d.message.clone(),
            frame: d.rendered.clone(),
            help: d.help.clone().unwrap_or_default(),
            docs: d.docs.clone().unwrap_or_default(),
        }
    }
}

fn problems_json(problems: &[Problem]) -> String {
    format!("[{}]", problems.iter().map(Problem::json).collect::<Vec<_>>().join(","))
}

// ---- the modules ------------------------------------------------------------------------------

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Kind {
    /// A `.bloom` file, compiled for the DOM with the tools.
    Bloom,
    /// A TypeScript or JavaScript file a module imports.
    Source,
    Json,
    /// What the server holds in memory: the entry, the runtime, the tools.
    Virtual,
}

#[derive(Clone, Debug)]
struct Module {
    kind: Kind,
    /// The file it is read from, when it has one.
    file: Option<PathBuf>,
    /// A `.bloom` module's source as last compiled (its interface is read from it).
    source: String,
    /// JavaScript whose specifiers are `/@m/<id>` (a version is added when it is served).
    js: String,
    /// The modules it imports at run time.
    deps: BTreeSet<String>,
    /// The modules its compile read, types included: what a change of its interface recompiles.
    compile_deps: BTreeSet<String>,
    /// What its compile warned of (a `.bloom` module's).
    warnings: Vec<Problem>,
    /// The revision this module (or one it imports) last changed at.
    ver: u64,
}

/// What resolves and loads modules: the package's mirror (`base`), and the modules that are only in memory.
struct Env {
    base: PathBuf,
    virtual_ids: BTreeSet<String>,
    compile: bloom_lang::Options,
}

/// The id of the module `bloom-worker:<path>` resolves to (`Env::worker_module`), before the module's own id.
const WORKER_CALL: &str = "@worker/";
/// The id of a worker module's script, before the module's own id.
const WORKER_SCRIPT: &str = "@worker-script/";

const KNOWN_EXTENSIONS: &[&str] = &[".bloom", ".ts", ".tsx", ".js", ".mjs", ".json"];

/// `a/b/../c` as `a/c`; `None` when it climbs out of the root.
fn normalize(path: &str) -> Option<String> {
    let mut parts: Vec<&str> = Vec::new();
    for part in path.split('/') {
        match part {
            "" | "." => {}
            ".." => {
                parts.pop()?;
            }
            other => parts.push(other),
        }
    }
    Some(parts.join("/"))
}

fn parent_of(id: &str) -> &str {
    id.rsplit_once('/').map_or("", |(dir, _)| dir)
}

impl Env {
    /// The file a module is read from: a `.bloom` module's `.web.bloom` alternative, a TS file's `.web.` fork.
    fn file_of(&self, id: &str) -> PathBuf {
        let path = self.base.join(id);
        if id.ends_with(".bloom") {
            return dom::web_alternative(&path);
        }
        let name = path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
        if let Some((stem, ext)) = name.rsplit_once('.') {
            let web = path.with_file_name(format!("{stem}.web.{ext}"));
            if !stem.ends_with(".web") && web.is_file() {
                return web;
            }
        }
        path
    }

    fn has(&self, id: &str) -> bool {
        self.virtual_ids.contains(id) || self.file_of(id).is_file()
    }

    fn kind_of(&self, id: &str) -> Kind {
        if self.virtual_ids.contains(id) {
            Kind::Virtual
        } else if id.ends_with(".bloom") {
            Kind::Bloom
        } else if id.ends_with(".json") {
            Kind::Json
        } else {
            Kind::Source
        }
    }

    /// The module `spec` names from `importer`, by the rules of the production bundle
    /// (`bloom build web --renderer dom`'s plugins): the runtime's specifiers are the compiler's
    /// copy, React and the router are not in the DOM, and a native module has no web side.
    fn resolve(&self, importer: &str, spec: &str) -> Result<Option<String>, String> {
        let runtime = |file: &str| Ok(Some(format!("@rt/{file}")));
        // `bloom-worker:<path>` (a `@worker extern module`): `call`, the page's side of the module's worker (`worker_modules`).
        if let Some(module) = spec.strip_prefix(bloom_lang::dom_runtime::WORKER_PREFIX) {
            let Some(id) = self.resolve(importer, module)? else {
                return Err(format!("{spec}: a worker's module is a file of the package"));
            };
            return Ok(Some(format!("{WORKER_CALL}{id}")));
        }
        // The specifiers the compiler's DOM build resolves to its copy of the runtime, as it lists them.
        if let Some((_, file)) = bloom_lang::dom_runtime::SPECIFIERS.iter().find(|(s, _)| *s == spec) {
            return runtime(file);
        }
        match spec {
            "@oxy.so/bloom-language/dom/reactive" => return runtime("reactive.ts"),
            "@oxy.so/bloom-language/dom/dev" => return Ok(Some("@dev/dev.ts".into())),
            // The standard library's navigator is the runtime's own on the DOM.
            "./routing"
                if importer.starts_with(".bloom/std/Bloom/") || importer.contains("/.bloom/std/Bloom/") =>
            {
                return runtime("navigator.ts");
            }
            _ => {}
        }
        if spec.starts_with("@oxy.so/bloom-language/router") {
            return Err(format!(
                "imports the React router ({spec}), which the DOM does not draw; a place to go is navigate(\"/path\")"
            ));
        }
        if spec == "@oxy.so/bloom-language"
            || ["react", "react-dom", "react-native"].iter().any(|name| {
                spec == *name || spec.strip_prefix(name).is_some_and(|rest| rest.starts_with('/'))
            })
        {
            return Ok(Some("@dev/no-react.js".into()));
        }
        let last = spec.rsplit('/').next().unwrap_or(spec);
        if last.starts_with("NativeBloom")
            && !last.ends_with("Bridge")
            && last.chars().all(|c| c.is_ascii_alphanumeric())
        {
            return Ok(Some("@dev/null.js".into()));
        }
        if let Some(name) = spec.strip_prefix("/@dev/") {
            return Ok(Some(format!("@dev/{}", name.replace(".js", ".ts"))));
        }
        if ["http:", "https:", "data:", "node:"].iter().any(|scheme| spec.starts_with(scheme)) {
            return Ok(None);
        }
        if !(spec.starts_with("./") || spec.starts_with("../")) {
            return Err(format!("{spec}: a package from node_modules; the DOM build has none"));
        }
        let joined = normalize(&format!("{}/{spec}", parent_of(importer)))
            .ok_or_else(|| format!("{spec}: outside the package's mirror"))?;
        let mut candidates = vec![joined.clone()];
        if KNOWN_EXTENSIONS.iter().any(|ext| joined.ends_with(ext)) {
            // A `.js` specifier of a TypeScript file (the tools' own).
            if let Some(stem) = joined.strip_suffix(".js") {
                candidates.push(format!("{stem}.ts"));
            }
        } else {
            for ext in [".ts", ".tsx", ".js", ".mjs"] {
                candidates.push(format!("{joined}{ext}"));
            }
            // A `.bloom` file that has only platform alternatives (`_layout.web.bloom` and `_layout.native.bloom`), imported by
            // its base name: the module is `X.bloom`, read from its web file.
            candidates.push(format!("{joined}.bloom"));
            for index in ["/index.ts", "/index.js"] {
                candidates.push(format!("{joined}{index}"));
            }
        }
        candidates
            .into_iter()
            .find(|id| self.has(id))
            .map(Some)
            .ok_or_else(|| format!("{spec}: not found (from {importer})"))
    }

    /// TypeScript as the JavaScript the browser runs, its specifiers resolved.
    fn strip(&self, id: &str, ts: &str) -> Result<(String, BTreeSet<String>), String> {
        let mut deps = BTreeSet::new();
        let mut errors = Vec::new();
        let js =
            bloom_language_compiler::strip_types_mapping(ts, id, &mut |spec| match self.resolve(id, spec) {
                Ok(Some(dep)) => {
                    let url = format!("/@m/{dep}");
                    deps.insert(dep);
                    Some(url)
                }
                Ok(None) => None,
                Err(error) => {
                    errors.push(error);
                    None
                }
            })?;
        if let Some(error) = errors.into_iter().next() {
            return Err(format!("{id}: {error}"));
        }
        Ok((js, deps))
    }

    /// A worker module's two generated modules (`resolve`'s `bloom-worker:<path>`): `@worker/<id>` exports `call`, which runs the
    /// module `<id>`'s functions in a worker whose script is `@worker-script/<id>`, the module served by the runtime.
    fn worker_module(&self, id: &str) -> Option<Module> {
        let runtime = bloom_lang::dom_runtime::SPECIFIERS
            .iter()
            .find(|(spec, _)| *spec == bloom_lang::dom_runtime::WORKER)
            .map(|(_, file)| format!("@rt/{file}"))?;
        let (js, deps) = if let Some(module) = id.strip_prefix(WORKER_CALL) {
            let script = format!("{WORKER_SCRIPT}{module}");
            (
                format!(
                    "import {{ workerModule }} from \"/@m/{runtime}\";\nexport const call = workerModule(\"/@m/{script}\");\n"
                ),
                BTreeSet::from([runtime, script]),
            )
        } else {
            let module = id.strip_prefix(WORKER_SCRIPT)?;
            (
                format!(
                    "import * as module from \"/@m/{module}\";\nimport {{ serveWorkerModule }} from \"/@m/{runtime}\";\nserveWorkerModule(module);\n"
                ),
                BTreeSet::from([runtime, module.to_string()]),
            )
        };
        Some(Module {
            kind: Kind::Virtual,
            file: None,
            source: String::new(),
            js,
            deps,
            compile_deps: BTreeSet::new(),
            warnings: Vec::new(),
            ver: 0,
        })
    }

    /// The module `id`, compiled or read.
    fn load(&self, id: &str) -> Result<Module, Vec<Problem>> {
        if let Some(module) = self.worker_module(id) {
            return Ok(module);
        }
        let file = self.file_of(id);
        let shown = id.to_string();
        match self.kind_of(id) {
            Kind::Virtual => unreachable!("a virtual module is made by `virtual_module`"),
            Kind::Bloom => {
                let source = std::fs::read_to_string(&file)
                    .map_err(|e| vec![Problem::plain(&shown, format!("{}: {e}", file.display()))])?;
                let output = bloom_lang::compile(&source, &file.to_string_lossy(), &self.compile);
                let shown_file =
                    file.strip_prefix(&self.base).unwrap_or(&file).to_string_lossy().into_owned();
                if !output.diagnostics.is_empty() {
                    return Err(output
                        .diagnostics
                        .iter()
                        .map(|d| Problem::of(d, shown_file.clone()))
                        .collect());
                }
                let warnings = output.warnings.iter().map(|d| Problem::of(d, shown_file.clone())).collect();
                let (js, deps) = self.strip(id, &output.code).map_err(|e| vec![Problem::plain(&shown, e)])?;
                let compile_deps = output
                    .dependencies
                    .iter()
                    .filter_map(|dep| {
                        let dep = if dep.is_absolute() {
                            dep.clone()
                        } else {
                            std::env::current_dir().unwrap_or_default().join(dep)
                        };
                        let dep = dom::base_of(&crate::files::normalize(&dep));
                        let rel = dep.strip_prefix(&self.base).ok()?.to_string_lossy().replace('\\', "/");
                        (rel.ends_with(".bloom") && !bloom_lang::package::is_manifest(&rel)).then_some(rel)
                    })
                    .collect();
                Ok(Module {
                    kind: Kind::Bloom,
                    file: Some(file),
                    source,
                    js,
                    deps,
                    compile_deps,
                    warnings,
                    ver: 0,
                })
            }
            Kind::Source => {
                let source = std::fs::read_to_string(&file)
                    .map_err(|e| vec![Problem::plain(&shown, format!("{}: {e}", file.display()))])?;
                let (js, deps) = self.strip(id, &source).map_err(|e| vec![Problem::plain(&shown, e)])?;
                Ok(Module {
                    kind: Kind::Source,
                    file: Some(file),
                    source: String::new(),
                    js,
                    deps,
                    compile_deps: BTreeSet::new(),
                    warnings: Vec::new(),
                    ver: 0,
                })
            }
            Kind::Json => {
                let text = std::fs::read_to_string(&file)
                    .map_err(|e| vec![Problem::plain(&shown, format!("{}: {e}", file.display()))])?;
                Ok(Module {
                    kind: Kind::Json,
                    file: Some(file),
                    source: String::new(),
                    js: format!("export default {};\n", text.trim()),
                    deps: BTreeSet::new(),
                    compile_deps: BTreeSet::new(),
                    warnings: Vec::new(),
                    ver: 0,
                })
            }
        }
    }

    /// A module held in memory: TypeScript (stripped) or JSON.
    fn virtual_module(&self, id: &str, text: &str) -> Result<Module, String> {
        let (js, deps) = if id.ends_with(".json") {
            (format!("export default {};\n", text.trim()), BTreeSet::new())
        } else {
            self.strip(id, text)?
        };
        Ok(Module {
            kind: Kind::Virtual,
            file: None,
            source: String::new(),
            js,
            deps,
            compile_deps: BTreeSet::new(),
            warnings: Vec::new(),
            ver: 0,
        })
    }
}

/// What every page gets of the tools and the runtime: its modules, by id.
fn fixed_sources() -> Vec<(String, String)> {
    let mut out: Vec<(String, String)> = Vec::new();
    for (name, text) in bloom_lang::dom_runtime::SOURCES {
        out.push((format!("@rt/{name}"), (*text).to_string()));
    }
    for (name, text) in bloom_lang::stdlib::LANGUAGE_TEXT {
        out.push((format!("@rt/text/{name}"), (*text).to_string()));
    }
    for (name, text) in [
        ("dev.ts", include_str!("dom/dev/dev.ts")),
        ("client.ts", include_str!("dom/dev/client.ts")),
        ("inspector.ts", include_str!("dom/dev/inspector.ts")),
        ("info.ts", include_str!("dom/dev/info.ts")),
        ("logbox.ts", include_str!("dom/dev/logbox.ts")),
        ("keys.ts", include_str!("dom/dev/keys.ts")),
        ("place.ts", include_str!("dom/dev/place.ts")),
        ("preview.ts", include_str!("dom/dev/preview.ts")),
        ("null.js", "export default null;\n"),
        (
            "no-react.js",
            "const no = () => { throw new Error(\"React reached the DOM build\"); };\nexport const useSyncExternalStore = no, useState = no, useEffect = no, useLayoutEffect = no, useRef = no, createElement = no, Embed = no, codegenNativeComponent = no, TurboModuleRegistry = { get: no, getEnforcing: no }, NativeModules = {}, requireNativeComponent = no, Platform = { OS: \"web\" };\nexport default {};\n",
        ),
    ] {
        out.push((format!("@dev/{name}"), text.to_string()));
    }
    out
}

// ---- the site ---------------------------------------------------------------------------------

type Stamp = (Option<SystemTime>, u64);
type Stamps = BTreeMap<PathBuf, Option<Stamp>>;

fn stamp(path: &Path) -> Option<Stamp> {
    let meta = std::fs::metadata(path).ok()?;
    Some((meta.modified().ok(), meta.len()))
}

/// Keep the stamps the watcher actually saw before compiling. Sampling a watched file again here
/// would acknowledge a save that arrived during the compile without ever compiling it.
fn watch_stamps(files: Vec<PathBuf>, seen: &Stamps) -> Stamps {
    files
        .into_iter()
        .map(|path| {
            let observed = seen.get(&path).copied().unwrap_or_else(|| stamp(&path));
            (path, observed)
        })
        .collect()
}

struct Site {
    package: Package,
    options: dom::DomOptions,
    env: Env,
    entry_file: PathBuf,
    view: String,
    modules: BTreeMap<String, Module>,
    /// The page's own files (manifest, string catalogs, resources, fonts): a change of one reloads.
    page_files: Vec<PathBuf>,
    stamps: Stamps,
    /// The modules of a failed batch, compiled again with the next save.
    dirty: BTreeSet<String>,
    problems: Vec<Problem>,
    /// What the page says about the app: its head, its manifest and its icons, as the build writes them.
    page: crate::site::Site,
    /// Static files of the page (`bloom.css`, fonts, pictures, the manifest and icons, `public/`), by route.
    public: BTreeMap<String, PathBuf>,
    /// bloom.json's `web`: the headers `web.headers` gives the files at some addresses, as the Worker adds them.
    web: bloom_lang::layout::WebSettings,
    rev: u64,
    /// Rendered JavaScript by module, valid for the version it was rendered at.
    rendered: Mutex<HashMap<String, (u64, Arc<String>)>>,
}

const ENTRY: &str = "entry.ts";

impl Site {
    fn version(&self, session: &str, id: &str) -> String {
        format!("{session}.{}", self.modules.get(id).map_or(0, |m| m.ver))
    }

    /// The module's JavaScript with each import at its version.
    fn render(&self, session: &str, id: &str) -> Option<Arc<String>> {
        let module = self.modules.get(id)?;
        if let Some((ver, text)) = self.rendered.lock().expect("the render cache").get(id)
            && *ver == module.ver
        {
            return Some(text.clone());
        }
        let mut js = module.js.clone();
        for dep in &module.deps {
            let from = format!("/@m/{dep}");
            let to = format!("/@m/{dep}?v={}", self.version(session, dep));
            js = js
                .replace(&format!("\"{from}\""), &format!("\"{to}\""))
                .replace(&format!("'{from}'"), &format!("'{to}'"));
        }
        let text = Arc::new(js);
        self.rendered.lock().expect("the render cache").insert(id.to_string(), (module.ver, text.clone()));
        Some(text)
    }

    /// The modules `ids` and every module that imports one of them, at run time.
    fn importers_of(&self, ids: &BTreeSet<String>) -> BTreeSet<String> {
        let mut all: BTreeSet<String> = ids.clone();
        loop {
            let more: Vec<String> = self
                .modules
                .iter()
                .filter(|(id, m)| !all.contains(*id) && m.deps.iter().any(|d| all.contains(d)))
                .map(|(id, _)| id.clone())
                .collect();
            if more.is_empty() {
                return all;
            }
            all.extend(more);
        }
    }

    /// What the entry reaches, for `modulepreload`.
    fn closure(&self, id: &str) -> Vec<String> {
        let mut seen = BTreeSet::new();
        let mut order = Vec::new();
        let mut queue = VecDeque::from([id.to_string()]);
        while let Some(at) = queue.pop_front() {
            if !seen.insert(at.clone()) {
                continue;
            }
            if let Some(module) = self.modules.get(&at) {
                queue.extend(module.deps.iter().cloned());
            }
            order.push(at);
        }
        order
    }

    /// The paths this site watches: each module's file and the page's own.
    fn watch_list(&self) -> Vec<PathBuf> {
        // A module that has not compiled yet is watched too: its next save is what brings it in.
        let failed =
            self.dirty.iter().filter(|id| !self.modules.contains_key(*id)).map(|id| self.env.file_of(id));
        self.modules
            .values()
            .filter_map(|m| m.file.clone())
            .chain(failed)
            .chain(self.page_files.iter().cloned())
            .collect()
    }

    /// The app's `.bloom` modules the page runs (the problems panel's build line).
    fn files(&self) -> usize {
        self.modules.values().filter(|m| m.kind == Kind::Bloom).count()
    }

    /// What the compiles of the modules the page runs warned of, as JSON.
    fn warnings_json(&self) -> String {
        let warnings: Vec<Problem> = self.modules.values().flat_map(|m| m.warnings.iter().cloned()).collect();
        problems_json(&warnings)
    }
}

/// The manifest's file name, for a problem that is the manifest's (`bloom.json` or `Package.bloom`).
fn manifest_name(root: &Path) -> String {
    bloom_lang::modules::manifest_path(root)
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default()
}

fn page_watch(package: &Package) -> Vec<PathBuf> {
    let root = &package.root;
    let mut files = vec![bloom_lang::modules::manifest_path(root)];
    files.extend(bloom_lang::i18n::build_catalog_paths(root));
    let app = &package.manifest.app;
    files.extend(app.fonts.iter().map(|file| root.join(file)));
    files.extend(bloom_lang::modules::build_pictures(root, &app.resources));
    // The pictures the head and the manifest are made of.
    files.extend(app.icon.iter().chain(&app.social_image).map(|file| root.join(file)));
    files.extend(
        app.adaptive_icon
            .iter()
            .flat_map(|a| [Some(&a.foreground), a.background.as_ref()])
            .flatten()
            .map(|file| root.join(file)),
    );
    files
}

/// Everything the page needs of the package, compiled: `None` problems when it all compiles.
fn build_site(package: &Package, options: &DevOptions, seen: &Stamps) -> Result<Site, String> {
    package.require_platform("web")?;
    bloom_lang::stdlib::ensure(&package.root);
    let dom_options =
        dom::DomOptions { jobs: options.jobs, view: options.view.clone(), dev: true, base: "/".into() };
    let (entry_file, view) = dom::entry_view(package, options.view.as_deref())?;
    let base = dom::mirror_base(package)?;
    let compile = bloom_lang::Options {
        platform: Some(bloom_lang::Platform::Web),
        dev: true,
        debug: Some(!options.release),
        devtools: Some(bloom_lang::DevTools { root: base.clone() }),
        ..package.options(false)
    };
    let mut virtual_sources = fixed_sources();
    for (id, text) in dom::page_files(package, &dom_options, &entry_file, &view, None, None)? {
        virtual_sources.push((id, text));
    }
    let virtual_ids: BTreeSet<String> = virtual_sources.iter().map(|(id, _)| id.clone()).collect();
    let env = Env { base: base.clone(), virtual_ids, compile };
    let mut modules: BTreeMap<String, Module> = BTreeMap::new();
    // The runtime's modules and the page's generated ones, in parallel.
    let made = crate::parallel::map(&virtual_sources, options.jobs, |(id, text)| {
        env.virtual_module(id, text).map(|m| (id.clone(), m))
    });
    for result in made {
        let (id, module) = result?;
        modules.insert(id, module);
    }
    // The whole stylesheet: a page in development may draw any node next.
    let mut page = crate::site::Site::of(
        &package.root,
        &package.manifest.name,
        &package.manifest.app,
        &dom_options.base,
        bloom_lang::dom_runtime::stylesheet(),
    )?;
    page.web_push = crate::site::web_push_key(package.manifest.config.as_deref(), dom_options.dev)?;
    let mut site = Site {
        package: package.clone(),
        options: dom_options,
        env,
        entry_file: entry_file.clone(),
        view,
        modules,
        page_files: page_watch(package),
        stamps: BTreeMap::new(),
        dirty: BTreeSet::new(),
        problems: Vec::new(),
        page,
        public: BTreeMap::new(),
        web: web_settings(package)?,
        rev: 0,
        rendered: Mutex::new(HashMap::new()),
    };
    // The app's modules, level by level from the entry's view.
    let entry_id = entry_file.strip_prefix(&base).unwrap_or(&entry_file).to_string_lossy().replace('\\', "/");
    let mut level: Vec<String> = vec![entry_id];
    // The app's screensaver, its own entry (docs/screensaver.mdx).
    if let Some(file) = dom::screensaver_entry(package, &site.options) {
        level.push(file.strip_prefix(&base).unwrap_or(&file).to_string_lossy().replace('\\', "/"));
    }
    while !level.is_empty() {
        level.retain(|id| !site.modules.contains_key(id));
        level.sort();
        level.dedup();
        let results = crate::parallel::map(&level, options.jobs, |id| site.env.load(id));
        let mut next = Vec::new();
        for (id, result) in level.iter().zip(results) {
            match result {
                Ok(module) => {
                    next.extend(module.deps.iter().filter(|d| !site.env.virtual_ids.contains(*d)).cloned());
                    site.modules.insert(id.clone(), module);
                }
                Err(problems) => {
                    site.dirty.insert(id.clone());
                    site.problems.extend(problems);
                }
            }
        }
        level = next;
    }
    site.public = publish_files(&site)?;
    site.stamps = watch_stamps(site.watch_list(), seen);
    Ok(site)
}

/// The page's stylesheet, fonts and pictures in `.bloom/dev-web/public/`, and their routes.
/// bloom.json's `web` of `package` (the default when it says none).
fn web_settings(package: &Package) -> Result<bloom_lang::layout::WebSettings, String> {
    let manifest = package.root.join("bloom.json");
    match std::fs::read_to_string(&manifest) {
        Ok(source) => {
            bloom_lang::layout::web_settings(&source).map_err(|e| format!("{}: web: {e}", manifest.display()))
        }
        Err(_) => Ok(bloom_lang::layout::WebSettings::default()),
    }
}

fn publish_files(site: &Site) -> Result<BTreeMap<String, PathBuf>, String> {
    let package = &site.package;
    let dir = package.dot().join("dev-web").join("public");
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).map_err(|e| format!("{}: {e}", dir.display()))?;
    let app = &package.manifest.app;
    // The whole stylesheet: a build prunes what its bundle does not name; a page in development
    // may draw any node next.
    let css = bloom_lang::dom_runtime::stylesheet();
    let faces = dom::font_faces(&package.root, &app.fonts, css, &dir, None)?;
    // The pictures, the app's and its packages' (`build_pictures`).
    let pictures = bloom_lang::modules::build_pictures(&package.root, &app.resources);
    if !pictures.is_empty() {
        std::fs::create_dir_all(dir.join("resources")).map_err(|e| e.to_string())?;
    }
    for from in &pictures {
        let name = from.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
        std::fs::copy(from, dir.join("resources").join(&name))
            .map_err(|e| format!("the picture {}: {e}", from.display()))?;
    }
    std::fs::write(dir.join("bloom.css"), format!("{faces}{css}{}", dom::APPLICATION_CSS))
        .map_err(|e| e.to_string())?;
    // `AudioStream`'s worklets, which a page loads from its own origin: a page in development may start a stream next.
    std::fs::write(
        dir.join(bloom_lang::dom_runtime::AUDIO_STREAM_WORKLET),
        bloom_lang::dom_runtime::audio_stream_worklet(),
    )
    .map_err(|e| e.to_string())?;
    site.page.write(&package.root, &dir)?;
    let mut routes = BTreeMap::new();
    fn walk(root: &Path, at: &Path, routes: &mut BTreeMap<String, PathBuf>) {
        let Ok(entries) = std::fs::read_dir(at) else { return };
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_dir() {
                walk(root, &path, routes);
            } else if let Ok(rel) = path.strip_prefix(root) {
                routes.insert(format!("/{}", rel.to_string_lossy().replace('\\', "/")), path);
            }
        }
    }
    walk(&dir, &dir, &mut routes);
    Ok(routes)
}

// ---- a save -----------------------------------------------------------------------------------

/// What a save changes: the modules to replace, or the reason the page must reload.
enum Outcome {
    /// Nothing the page draws.
    Nothing,
    Update {
        modules: Vec<String>,
        views: Option<Vec<String>>,
        ms: u128,
    },
    Reload(String),
    Error,
}

/// The interface other modules see of a `.bloom` module (what recompiles its importers).
fn interface(env: &Env, module: &Module, id: &str) -> String {
    match &module.file {
        Some(file) if module.kind == Kind::Bloom => {
            let _ = id;
            bloom_lang::interface(&module.source, &file.to_string_lossy(), &env.compile)
        }
        _ => String::new(),
    }
}

struct Staged {
    modules: BTreeMap<String, Module>,
    /// Modules whose only changes are to the implementations of existing hot views.
    views: BTreeMap<String, Vec<String>>,
    problems: Vec<Problem>,
    failed: BTreeSet<String>,
}

/// A hot view has a stable wrapper, so its callers do not need to run again. In particular, restarting
/// a parent's loading task can temporarily remove its children, destroying their just-restored state.
/// Compare declarations, not lines: a change to a helper in the same file needs its importers too.
fn changed_views(before: &str, after: &str) -> Option<Vec<String>> {
    use bloom_lang::ast::{ItemKind, ViewKind};

    fn parts(source: &str) -> Option<(String, Vec<(String, &str)>)> {
        let (file, _, errors) = bloom_lang::parse(source, "update.bloom");
        if !errors.is_empty() {
            return None;
        }
        let mut outside = String::new();
        let mut views = Vec::new();
        let mut start = 0;
        for item in file.items {
            let ItemKind::View(view) = item.kind else { continue };
            if view.kind != ViewKind::View
                || view.surface.is_some_and(|s| s.members.iter().any(|m| m.modifiers.is_static))
            {
                continue;
            }
            let at = item.span.start as usize;
            outside.push_str(&source[start..at]);
            start = item.span.end as usize;
            views.push((view.name.name, &source[at..start]));
        }
        outside.push_str(&source[start..]);
        Some((outside, views))
    }

    let (old_rest, old) = parts(before)?;
    let (new_rest, new) = parts(after)?;
    if old_rest != new_rest || old.len() != new.len() {
        return None;
    }
    let mut changes = Vec::new();
    for ((name, a), (next, b)) in old.into_iter().zip(new) {
        if name != next {
            return None;
        }
        if a != b {
            changes.push(name);
        }
    }
    (!changes.is_empty()).then_some(changes)
}

/// Compiles the modules a save changed, and those whose imports' interface it changed, without
/// touching the site: a save that fails changes nothing the page runs.
fn stage(site: &Site, changed: &BTreeSet<PathBuf>) -> Staged {
    let mut queue: VecDeque<String> = site
        .modules
        .iter()
        .filter(|(id, m)| {
            site.dirty.contains(*id) || m.file.as_ref().is_some_and(|file| changed.contains(file))
        })
        .map(|(id, _)| id.clone())
        .chain(site.dirty.iter().cloned())
        .collect();
    let mut staged = Staged {
        modules: BTreeMap::new(),
        views: BTreeMap::new(),
        problems: Vec::new(),
        failed: BTreeSet::new(),
    };
    let mut done: BTreeSet<String> = BTreeSet::new();
    while let Some(id) = queue.pop_front() {
        if !done.insert(id.clone()) {
            continue;
        }
        match site.env.load(&id) {
            Ok(module) => {
                // A module it imports that the page has not drawn yet.
                for dep in &module.deps {
                    if !site.env.virtual_ids.contains(dep)
                        && !site.modules.contains_key(dep)
                        && !done.contains(dep)
                    {
                        queue.push_back(dep.clone());
                    }
                }
                // Its importers are compiled again when what they see of it changed.
                let old = site.modules.get(&id);
                let same = old.is_some_and(|old| {
                    module.kind != Kind::Bloom
                        || interface(&site.env, old, &id) == interface(&site.env, &module, &id)
                });
                if same
                    && module.kind == Kind::Bloom
                    && let Some(old) = old
                    && let Some(changes) = changed_views(&old.source, &module.source)
                {
                    staged.views.insert(id.clone(), changes);
                }
                if !same {
                    for (other, m) in site.modules.iter().chain(staged.modules.iter()) {
                        if m.compile_deps.contains(&id) && !done.contains(other) {
                            queue.push_back(other.clone());
                        }
                    }
                }
                staged.modules.insert(id, module);
            }
            Err(problems) => {
                staged.problems.extend(problems);
                staged.failed.insert(id);
            }
        }
    }
    staged
}

/// Applies a staged save to the site; the modules to evaluate again, or why the page reloads.
fn commit(site: &mut Site, session: &str, mut staged: Staged, started: Instant) -> Outcome {
    if !staged.problems.is_empty() {
        // The whole batch is discarded. Retry its successful changes too, even if only the
        // broken importer is saved next. A new dependency comes back through its importer.
        site.dirty.extend(staged.modules.into_keys().filter(|id| site.modules.contains_key(id)));
        site.dirty.extend(staged.failed);
        site.problems = staged.problems;
        return Outcome::Error;
    }
    // A module the page needed and never had (it did not compile when the server started): the
    // page that imported it did not start, and a swap cannot bring it up.
    let was_broken =
        staged.modules.keys().any(|id| site.dirty.contains(id) && !site.modules.contains_key(id))
            || (!site.problems.is_empty() && site.modules.get(ENTRY).is_none_or(|e| e.deps.is_empty()));
    // The page shows the last save's problems: whatever compiles now is news, even what it already runs.
    let showed_problems = !site.problems.is_empty();
    site.problems.clear();
    site.dirty.clear();
    // A module compiled to what the page already runs (the file was written again as it was, or written in two steps and seen
    // between them): the site keeps the new source, at the version it had, and the page is told nothing of it.
    let mut ids: BTreeSet<String> = BTreeSet::new();
    for (id, module) in &mut staged.modules {
        match site.modules.get(id) {
            Some(old) if !showed_problems && old.js == module.js && old.deps == module.deps => {
                module.ver = old.ver
            }
            _ => {
                ids.insert(id.clone());
            }
        }
    }
    site.modules.extend(staged.modules);
    if ids.is_empty() {
        return Outcome::Nothing;
    }
    site.rev += 1;
    let rev = site.rev;
    // The entry (the routes, the catalogs, the app's info) is the page's own: one that changed reloads.
    let mut reason = None;
    match dom::page_files(&site.package, &site.options, &site.entry_file, &site.view, None, None) {
        Ok(files) => {
            for (id, text) in files {
                let unchanged = site.modules.get(&id).is_some_and(|m| m.js_source_is(&site.env, &id, &text));
                if unchanged {
                    continue;
                }
                match site.env.virtual_module(&id, &text) {
                    Ok(module) => {
                        site.modules.insert(id.clone(), module);
                        site.modules.get_mut(&id).expect("just inserted").ver = rev;
                        reason = Some(format!("{id} changed"));
                    }
                    Err(error) => {
                        site.problems = vec![Problem::plain(&id, error)];
                        return Outcome::Error;
                    }
                }
            }
        }
        Err(error) => {
            site.problems = vec![Problem::plain(&manifest_name(&site.package.root), error)];
            return Outcome::Error;
        }
    }
    // Always version the whole chain for a fresh load. A live page already holds the stable
    // wrappers: only evaluate the defining modules if the entire batch is a view edit.
    let views = ids
        .iter()
        .map(|id| staged.views.get(id))
        .collect::<Option<Vec<_>>>()
        .map(|groups| groups.into_iter().flatten().cloned().collect());
    let updated = site.importers_of(&ids);
    for id in &updated {
        if let Some(module) = site.modules.get_mut(id) {
            module.ver = rev;
        }
    }
    let ms = started.elapsed().as_millis();
    if let Some(reason) = reason {
        return Outcome::Reload(reason);
    }
    if was_broken {
        return Outcome::Reload("the page could not start before".into());
    }
    let _ = session;
    let evaluate = if views.is_some() { ids } else { updated };
    let modules = evaluate.into_iter().filter(|id| id != ENTRY && !id.starts_with(".bloom/dom/")).collect();
    Outcome::Update { modules, views, ms }
}

impl Module {
    /// Whether this generated module was made from `text`.
    fn js_source_is(&self, env: &Env, id: &str, text: &str) -> bool {
        env.virtual_module(id, text).is_ok_and(|m| m.js == self.js)
    }
}

// ---- a stack's lines, at their source --------------------------------------------------------

/// The `[to line, to column, from line, from column]` whose `to` is the nearest at or before
/// (`line`, `column`) on the same line: its `from`. A line with none is code the compiler wrote on
/// its own (a helper such as `$unwrap`), which no source line wrote.
fn nearest(points: &[[u32; 4]], line: u32, column: u32) -> Option<(u32, u32)> {
    let at = points.partition_point(|p| (p[0], p[1]) <= (line, column));
    let point = points.get(at.checked_sub(1)?).filter(|p| p[0] == line)?;
    Some((point[2], point[3]))
}

/// What a module needs to be read back: its kind, its file and its source as compiled.
struct Origin {
    kind: Kind,
    id: String,
    file: PathBuf,
    shown: String,
    source: String,
}

/// Where 1-based `line`:`column` of the JavaScript the page runs for a module was written, as
/// `{"file","line","column","frame"}`: the `.bloom` line (through the compiler's map and the type
/// strip's), or a TypeScript file's. The module is compiled again here, never on the save's path.
fn original(origin: &Origin, compile: &bloom_lang::Options, line: u32, column: u32) -> Option<String> {
    let (js_line, js_column) = (line.checked_sub(1)?, column.saturating_sub(1));
    let (text, src_line, src_column) = match origin.kind {
        Kind::Bloom => {
            let output = bloom_lang::compile(&origin.source, &origin.file.to_string_lossy(), compile);
            let map = oxc_sourcemap::SourceMap::from_json_string(output.map.as_deref()?).ok()?;
            let (_, to_ts) =
                bloom_language_compiler::strip_types_positions(&output.code, &origin.id, &mut |_| None)
                    .ok()?;
            let (ts_line, ts_column) = nearest(&to_ts, js_line, js_column)?;
            let to_bloom: Vec<[u32; 4]> = map
                .get_tokens()
                .filter(|t| t.get_source_id().is_some())
                .map(|t| [t.get_dst_line(), t.get_dst_col(), t.get_src_line(), t.get_src_col()])
                .collect();
            let (l, c) = nearest(&to_bloom, ts_line, ts_column)?;
            (origin.source.clone(), l, c)
        }
        Kind::Source => {
            let text = std::fs::read_to_string(&origin.file).ok()?;
            let (_, to_ts) =
                bloom_language_compiler::strip_types_positions(&text, &origin.id, &mut |_| None).ok()?;
            let (l, c) = nearest(&to_ts, js_line, js_column)?;
            (text, l, c)
        }
        Kind::Json | Kind::Virtual => return None,
    };
    let at = crate::text::offset(&text, src_line, src_column) as usize;
    let start = text[..at].rfind('\n').map_or(0, |i| i + 1);
    let column = text[start..at].chars().count() as u32 + 1;
    let line = src_line + 1;
    Some(format!(
        "{{\"file\":{},\"line\":{line},\"column\":{column},\"frame\":{}}}",
        json_string(&origin.shown),
        json_string(&code_frame(&text, line, column))
    ))
}

/// The line `line` with the one before and after it, and a caret under `column` (both 1-based).
fn code_frame(text: &str, line: u32, column: u32) -> String {
    let lines: Vec<&str> = text.lines().collect();
    let first = line.saturating_sub(2).max(1);
    let last = (line + 1).min(lines.len() as u32);
    let gutter = last.to_string().len();
    let mut out = String::new();
    for number in first..=last {
        let Some(code) = lines.get(number as usize - 1) else { break };
        let mark = if number == line { '>' } else { ' ' };
        out.push_str(&format!("{mark} {number:>gutter$} | {code}\n"));
        if number == line {
            let indent: String =
                code.chars().take(column as usize - 1).map(|c| if c == '\t' { '\t' } else { ' ' }).collect();
            out.push_str(&format!("  {:>gutter$} | {indent}^\n", ""));
        }
    }
    out.trim_end().to_string()
}

/// A query's `name=value`, decoded.
fn query_value(query: &str, name: &str) -> Option<String> {
    query.split('&').find_map(|pair| {
        let (key, value) = pair.split_once('=')?;
        (key == name).then(|| percent_decode(&value.replace('+', " ")))
    })
}

// ---- the live channel -------------------------------------------------------------------------

#[derive(Default)]
struct Hub {
    log: Mutex<Vec<(u64, String)>>,
    wake: Condvar,
}

impl Hub {
    fn publish(&self, json: String) {
        let mut log = self.log.lock().expect("the event log");
        let seq = log.last().map_or(1, |(seq, _)| seq + 1);
        log.push((seq, json));
        if log.len() > 64 {
            log.remove(0);
        }
        self.wake.notify_all();
    }

    fn latest(&self) -> u64 {
        self.log.lock().expect("the event log").last().map_or(0, |(seq, _)| *seq)
    }
}

struct Shared {
    site: RwLock<Site>,
    hub: Hub,
    session: String,
    port: u16,
    editor: String,
    /// What a cold rebuild needs.
    options: DevOptions,
}

fn url_of(shared: &Shared, site: &Site, id: &str) -> String {
    format!("/@m/{id}?v={}", site.version(&shared.session, id))
}

/// A save that came in: compile it, apply it, and tell the pages.
fn on_change(shared: &Shared, changed: BTreeSet<PathBuf>) {
    // The save's compiles read each file once, the save on disk already.
    bloom_lang::freeze_files();
    on_save(shared, changed);
    bloom_lang::thaw_files();
}

fn on_save(shared: &Shared, changed: BTreeSet<PathBuf>) {
    let started = Instant::now();
    // A save in a routes folder writes the generated routes again (ADR 0010); the watcher then brings that file's change.
    {
        let site = shared.site.read().expect("the site");
        let package = &site.package;
        if changed.iter().any(|f| bloom_lang::file_routes::in_routes(&package.root, &package.manifest, f)) {
            for problem in bloom_lang::file_routes::sync(&package.root, &package.manifest) {
                eprintln!("{problem}");
            }
        }
    }
    let page_changed = {
        let site = shared.site.read().expect("the site");
        changed.iter().any(|file| site.page_files.contains(file))
    };
    if page_changed {
        // The manifest, a catalog, a picture or a font: the page is built again from the package.
        let rebuilt = {
            let site = shared.site.read().expect("the site");
            Package::load(&site.package.root).and_then(|p| build_site(&p, &shared.options, &site.stamps))
        };
        match rebuilt {
            Ok(mut next) => {
                let mut site = shared.site.write().expect("the site");
                next.rev = site.rev + 1;
                for module in next.modules.values_mut() {
                    module.ver = next.rev;
                }
                let problems = next.problems.clone();
                let warnings = next.warnings_json();
                *site = next;
                drop(site);
                if problems.is_empty() {
                    shared.hub.publish(format!(
                        "{{\"type\":\"reload\",\"rev\":{},\"reason\":\"the package changed\"}}",
                        shared.site.read().expect("the site").rev
                    ));
                } else {
                    shared.hub.publish(format!(
                        "{{\"type\":\"error\",\"rev\":0,\"problems\":{},\"warnings\":{warnings},\"files\":{}}}",
                        problems_json(&problems),
                        shared.site.read().expect("the site").files()
                    ));
                }
                eprintln!("bloom dev: the package changed, rebuilt in {} ms", started.elapsed().as_millis());
            }
            Err(error) => {
                let root = shared.site.read().expect("the site").package.root.clone();
                let problems = vec![Problem::plain(&manifest_name(&root), error)];
                shared.hub.publish(format!(
                    "{{\"type\":\"error\",\"rev\":0,\"problems\":{}}}",
                    problems_json(&problems)
                ));
                shared.site.write().expect("the site").problems = problems;
            }
        }
        return;
    }
    let staged = {
        let site = shared.site.read().expect("the site");
        stage(&site, &changed)
    };
    let mut site = shared.site.write().expect("the site");
    let outcome = commit(&mut site, &shared.session, staged, started);
    site.stamps = watch_stamps(site.watch_list(), &site.stamps);
    let rev = site.rev;
    match outcome {
        Outcome::Nothing => {}
        Outcome::Error => {
            eprintln!("bloom dev: {} problem(s); the page keeps its last good build", site.problems.len());
            for problem in &site.problems {
                eprintln!("{}", if problem.frame.is_empty() { &problem.message } else { &problem.frame });
            }
            shared.hub.publish(format!(
                "{{\"type\":\"error\",\"rev\":{rev},\"problems\":{},\"warnings\":{},\"files\":{}}}",
                problems_json(&site.problems),
                site.warnings_json(),
                site.files()
            ));
        }
        Outcome::Reload(reason) => {
            eprintln!("bloom dev: reload ({reason}), {} ms", started.elapsed().as_millis());
            shared.hub.publish(format!(
                "{{\"type\":\"reload\",\"rev\":{rev},\"reason\":{}}}",
                json_string(&reason)
            ));
        }
        Outcome::Update { modules, views, ms } => {
            let urls: Vec<String> =
                modules.iter().map(|id| json_string(&url_of(shared, &site, id))).collect();
            let views = views.map_or_else(String::new, |names| {
                let names: Vec<_> = names.iter().map(|n| json_string(n)).collect();
                format!("\"views\":[{}],", names.join(","))
            });
            eprintln!("bloom dev: {} module(s) to update, compiled in {ms} ms", modules.len());
            shared.hub.publish(format!(
                "{{\"type\":\"update\",\"rev\":{rev},\"ms\":{ms},\"modules\":[{}],{views}\"warnings\":{},\"files\":{}}}",
                urls.join(","),
                site.warnings_json(),
                site.files()
            ));
        }
    }
}

fn watch(shared: Arc<Shared>) {
    // The compiler keeps what it read of each module on the thread that read it, and the first
    // build read them on the pool's: compile the entry's module here once, before the first save, so
    // that save does not pay for reading the modules it imports.
    {
        let site = shared.site.read().expect("the site");
        let id = site
            .entry_file
            .strip_prefix(&site.env.base)
            .unwrap_or(&site.entry_file)
            .to_string_lossy()
            .replace('\\', "/");
        let _ = site.env.load(&id);
    }
    loop {
        std::thread::sleep(WATCH_EVERY);
        let changed = detect(&shared);
        if changed.is_empty() {
            continue;
        }
        // An editor that writes in two steps: let it finish, and take what else changed.
        std::thread::sleep(SETTLE);
        let mut all = changed;
        all.extend(detect(&shared));
        on_change(&shared, all);
    }
}

/// The watched files whose stamp is not the one last seen (and now are).
fn detect(shared: &Shared) -> BTreeSet<PathBuf> {
    changed_files(&mut shared.site.write().expect("the site").stamps)
}

fn changed_files(stamps: &mut Stamps) -> BTreeSet<PathBuf> {
    let mut changed = BTreeSet::new();
    for (path, was) in stamps {
        let now = stamp(path);
        if now != *was {
            *was = now;
            changed.insert(path.clone());
        }
    }
    changed
}

// ---- HTTP -------------------------------------------------------------------------------------

struct Request {
    method: String,
    path: String,
    query: String,
    host: Option<String>,
    /// The browser is navigating (it asks for a page: `Accept` names `text/html`), not loading a file.
    navigates: bool,
    /// `Connection: close`: the connection ends with the response.
    close: bool,
}

fn read_request(reader: &mut BufReader<TcpStream>) -> Option<Request> {
    let mut line = String::new();
    if reader.read_line(&mut line).ok()? == 0 {
        return None;
    }
    let mut parts = line.split_whitespace();
    let method = parts.next()?.to_string();
    let target = parts.next()?.to_string();
    let mut host = None;
    let mut navigates = false;
    let mut close = line.contains("HTTP/1.0");
    let mut seen = 0;
    loop {
        let mut header = String::new();
        if reader.read_line(&mut header).ok()? == 0 {
            return None;
        }
        seen += header.len();
        if seen > 16 * 1024 {
            return None;
        }
        let header = header.trim_end();
        if header.is_empty() {
            break;
        }
        if let Some((name, value)) = header.split_once(':') {
            if name.eq_ignore_ascii_case("host") {
                host = Some(value.trim().to_string());
            } else if name.eq_ignore_ascii_case("accept") {
                navigates = value.contains("text/html");
            } else if name.eq_ignore_ascii_case("connection") && value.trim().eq_ignore_ascii_case("close") {
                close = true;
            }
        }
    }
    let (path, query) = target.split_once('?').map_or((target.as_str(), ""), |(p, q)| (p, q));
    Some(Request { method, path: percent_decode(path), query: query.to_string(), host, navigates, close })
}

fn percent_decode(text: &str) -> String {
    let bytes = text.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%'
            && i + 2 < bytes.len()
            && let Ok(byte) = u8::from_str_radix(&text[i + 1..i + 3], 16)
        {
            out.push(byte);
            i += 3;
        } else {
            out.push(bytes[i]);
            i += 1;
        }
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn respond(
    stream: &mut TcpStream,
    status: &str,
    content_type: &str,
    cache: &str,
    body: &[u8],
    head_only: bool,
) -> std::io::Result<()> {
    respond_with(stream, status, content_type, cache, &[], body, head_only)
}

/// [`respond`] with `extra` headers (`web.headers`'), a `Cache-Control` among them in place of `cache`.
fn respond_with(
    stream: &mut TcpStream,
    status: &str,
    content_type: &str,
    cache: &str,
    extra: &[(String, String)],
    body: &[u8],
    head_only: bool,
) -> std::io::Result<()> {
    let cache = extra
        .iter()
        .find(|(name, _)| name.eq_ignore_ascii_case("cache-control"))
        .map_or(cache, |(_, value)| value.as_str());
    let mut more = String::new();
    for (name, value) in extra.iter().filter(|(name, _)| !name.eq_ignore_ascii_case("cache-control")) {
        more.push_str(&format!("{name}: {value}\r\n"));
    }
    let head = format!(
        "HTTP/1.1 {status}\r\nContent-Type: {content_type}\r\nContent-Length: {}\r\nCache-Control: {cache}\r\nX-Content-Type-Options: nosniff\r\n{more}\r\n",
        body.len()
    );
    stream.write_all(head.as_bytes())?;
    if !head_only {
        stream.write_all(body)?;
    }
    stream.flush()
}

fn content_type(path: &str) -> &'static str {
    match path.rsplit('.').next().unwrap_or("") {
        "css" => "text/css; charset=utf-8",
        "woff2" => "font/woff2",
        "woff" => "font/woff",
        "ttf" => "font/ttf",
        "otf" => "font/otf",
        "png" => "image/png",
        "ico" => "image/x-icon",
        "webmanifest" => "application/manifest+json",
        "webp" => "image/webp",
        "jpg" | "jpeg" => "image/jpeg",
        "svg" => "image/svg+xml",
        "gif" => "image/gif",
        // A sound the app packs (`SoundPlayer("ding")`): an `<audio>` element plays it only under its own type.
        "mp3" => "audio/mpeg",
        "m4a" => "audio/mp4",
        "aac" => "audio/aac",
        "wav" => "audio/wav",
        "ogg" => "audio/ogg",
        "json" => "application/json",
        "html" => "text/html; charset=utf-8",
        // A script of `public/` (an app's own `sw.js`, a page it frames): served with `nosniff`, the browser runs it only
        // under a JavaScript type.
        "js" | "mjs" => "text/javascript; charset=utf-8",
        "txt" => "text/plain; charset=utf-8",
        "xml" => "application/xml",
        // A library's WebAssembly (the engine a binding module loads): `instantiateStreaming` needs this type.
        "wasm" => "application/wasm",
        _ => "application/octet-stream",
    }
}

fn index_page(shared: &Shared, site: &Site) -> String {
    let mut scripts = String::new();
    for id in site.closure(ENTRY) {
        scripts.push_str(&format!("<link rel=\"modulepreload\" href=\"{}\">", url_of(shared, site, &id)));
    }
    scripts.push_str(&format!(
        "<script type=\"module\" src=\"{}\"></script><script type=\"module\" src=\"{}\"></script>",
        url_of(shared, site, "@dev/client.ts"),
        url_of(shared, site, ENTRY)
    ));
    let stylesheet =
        std::fs::read_to_string(site.package.dot().join("dev-web").join("public").join("bloom.css"))
            .unwrap_or_default();
    scripts.insert_str(0, &dom::text_face_preload(&site.page.base, &stylesheet, None));
    dom::index_html_with(&site.page, &scripts)
}

fn handle(shared: &Shared, mut stream: TcpStream) {
    let _ = stream.set_nodelay(true);
    let Ok(clone) = stream.try_clone() else { return };
    let mut reader = BufReader::new(clone);
    while let Some(request) = read_request(&mut reader) {
        let loopback = [
            format!("127.0.0.1:{}", shared.port),
            format!("localhost:{}", shared.port),
            format!("[::1]:{}", shared.port),
        ];
        let device = shared.options.device_port.map(|port| format!("localhost:{port}"));
        if request.host.as_ref().is_none_or(|host| !loopback.contains(host) && Some(host) != device.as_ref())
        {
            let _ = respond(
                &mut stream,
                "421 Misdirected Request",
                "text/plain",
                "no-store",
                b"Not this host",
                false,
            );
            return;
        }
        let head_only = request.method == "HEAD";
        if request.method != "GET" && !head_only {
            let _ =
                respond(&mut stream, "405 Method Not Allowed", "text/plain", "no-store", b"GET only", false);
            return;
        }
        let path = request.path.as_str();
        let sent = if path == "/@dev/events" {
            events(shared, &mut stream);
            return;
        } else if path == "/@dev/log" {
            // The page's error (`dom/dev/client.ts`), printed where the compile problems are.
            eprintln!("bloom dev: page {}", percent_decode(&request.query));
            respond(&mut stream, "204 No Content", "text/plain", "no-store", b"", head_only)
        } else if path == "/@dev/origin" {
            // A stack line of the page's (`/@m/<id>`, line, column), at its source (`dom/dev/logbox.ts`).
            let found = {
                let site = shared.site.read().expect("the site");
                let id = query_value(&request.query, "m").unwrap_or_default();
                site.modules.get(&id).and_then(|m| {
                    let file = m.file.clone()?;
                    let shown =
                        file.strip_prefix(&site.env.base).unwrap_or(&file).to_string_lossy().into_owned();
                    Some((
                        Origin { kind: m.kind, id: id.clone(), file, shown, source: m.source.clone() },
                        site.env.compile.clone(),
                    ))
                })
            };
            let line = query_value(&request.query, "l").and_then(|v| v.parse().ok()).unwrap_or(0);
            let column = query_value(&request.query, "c").and_then(|v| v.parse().ok()).unwrap_or(0);
            // A compile recurses deep: on a thread with the save's stack.
            let body = found.and_then(|(origin, compile)| {
                std::thread::Builder::new()
                    .stack_size(COMPILE_STACK)
                    .spawn(move || original(&origin, &compile, line, column))
                    .ok()?
                    .join()
                    .ok()
                    .flatten()
            });
            match body {
                Some(body) => {
                    respond(&mut stream, "200 OK", "application/json", "no-store", body.as_bytes(), head_only)
                }
                None => {
                    respond(&mut stream, "404 Not Found", "text/plain", "no-store", b"Not found", head_only)
                }
            }
        } else if path == "/@dev/info" {
            let site = shared.site.read().expect("the site");
            let body = format!(
                "{{\"root\":{},\"editor\":{}}}",
                json_string(&site.env.base.to_string_lossy()),
                json_string(&shared.editor)
            );
            respond(&mut stream, "200 OK", "application/json", "no-store", body.as_bytes(), head_only)
        } else if let Some(id) = path.strip_prefix("/@m/") {
            let site = shared.site.read().expect("the site");
            match site.render(&shared.session, id) {
                Some(js) => {
                    let cache = if request.query.starts_with("v=") {
                        "public, max-age=31536000, immutable"
                    } else {
                        "no-cache"
                    };
                    respond(
                        &mut stream,
                        "200 OK",
                        "text/javascript; charset=utf-8",
                        cache,
                        js.as_bytes(),
                        head_only,
                    )
                }
                None => {
                    respond(&mut stream, "404 Not Found", "text/plain", "no-store", b"Not found", head_only)
                }
            }
        } else {
            let site = shared.site.read().expect("the site");
            if let Some(file) = site.public.get(path) {
                match std::fs::read(file) {
                    // With the headers `web.headers` gives this address, as the Worker serves the file.
                    Ok(bytes) => respond_with(
                        &mut stream,
                        "200 OK",
                        content_type(path),
                        "no-cache",
                        &site.web.headers_at(path),
                        &bytes,
                        head_only,
                    ),
                    Err(_) => respond(
                        &mut stream,
                        "404 Not Found",
                        "text/plain",
                        "no-store",
                        b"Not found",
                        head_only,
                    ),
                }
            } else if !request.navigates && path.rsplit('/').next().is_some_and(|name| name.contains('.')) {
                // A file the page asks for (a script, an image) that is not there. A page a browser navigates to is
                // a route of the app even when its last segment has a dot (`/@ana@mastodon.social`), as in production.
                respond(&mut stream, "404 Not Found", "text/plain", "no-store", b"Not found", head_only)
            } else {
                // A route of the app is the app's page.
                let page = index_page(shared, &site);
                respond(
                    &mut stream,
                    "200 OK",
                    "text/html; charset=utf-8",
                    "no-store",
                    page.as_bytes(),
                    head_only,
                )
            }
        };
        if sent.is_err() || request.close {
            return;
        }
    }
}

/// The live channel of one page, until it goes away.
fn events(shared: &Shared, stream: &mut TcpStream) {
    let head = "HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nCache-Control: no-store\r\nConnection: keep-alive\r\nX-Accel-Buffering: no\r\n\r\n";
    if stream.write_all(head.as_bytes()).is_err() {
        return;
    }
    let mut last = shared.hub.latest();
    let hello = {
        let site = shared.site.read().expect("the site");
        format!(
            "{{\"type\":\"hello\",\"session\":{},\"rev\":{},\"problems\":{},\"warnings\":{},\"files\":{}}}",
            json_string(&shared.session),
            site.rev,
            problems_json(&site.problems),
            site.warnings_json(),
            site.files()
        )
    };
    if write!(stream, "data: {hello}\n\n").and_then(|()| stream.flush()).is_err() {
        return;
    }
    loop {
        let pending: Vec<String> = {
            let mut log = shared.hub.log.lock().expect("the event log");
            loop {
                let fresh: Vec<String> =
                    log.iter().filter(|(seq, _)| *seq > last).map(|(_, json)| json.clone()).collect();
                if !fresh.is_empty() {
                    last = log.last().map_or(last, |(seq, _)| *seq);
                    break fresh;
                }
                let (guard, timeout) =
                    shared.hub.wake.wait_timeout(log, Duration::from_secs(15)).expect("the event log");
                log = guard;
                if timeout.timed_out() {
                    break Vec::new();
                }
            }
        };
        let result = if pending.is_empty() {
            stream.write_all(b": ping\n\n")
        } else {
            pending.iter().try_for_each(|json| write!(stream, "data: {json}\n\n"))
        };
        if result.and_then(|()| stream.flush()).is_err() {
            return;
        }
    }
}

/// The listener, on `port` (`--port 0`: one the system picks, which the line saying where the page is names), else on the
/// default or the next free one.
fn listen(port: Option<u16>) -> Result<(TcpListener, u16), String> {
    let first = port.unwrap_or(DEFAULT_PORT);
    let tries = if port.is_some() { 1 } else { 20 };
    for offset in 0..tries {
        let candidate = first.saturating_add(offset);
        if let Ok(listener) = TcpListener::bind(SocketAddr::from((Ipv4Addr::LOCALHOST, candidate))) {
            let bound = listener.local_addr().map_or(candidate, |address| address.port());
            return Ok((listener, bound));
        }
    }
    Err(format!("port {first} is taken: --port N names another"))
}

/// `bloom dev web`.
pub fn serve(package: &Package, options: DevOptions) -> Result<bool, String> {
    let started = Instant::now();
    println!("bloom dev: compiling {} for the web...", package.manifest.name);
    if options.release {
        println!("bloom dev: release conditions (DEBUG off), hot reload and inspector on");
    }
    // The first compile reads each file once (`bloom_lang::freeze_files`); between saves every read asks the disk.
    bloom_lang::freeze_files();
    let site = build_site(package, &options, &Stamps::new());
    bloom_lang::thaw_files();
    let site = site?;
    let (listener, port) = listen(options.port)?;
    let session = {
        let mut bytes = [0u8; 6];
        getrandom::fill(&mut bytes).map_err(|e| format!("no randomness: {e}"))?;
        bytes.iter().map(|b| format!("{b:02x}")).collect::<String>()
    };
    println!(
        "bloom dev: {} modules compiled in {} ms{}",
        site.modules.len(),
        started.elapsed().as_millis(),
        if site.problems.is_empty() {
            String::new()
        } else {
            format!(", with {} problem(s)", site.problems.len())
        }
    );
    for problem in &site.problems {
        eprintln!("{}", if problem.frame.is_empty() { &problem.message } else { &problem.frame });
    }
    let editor = editor_template(options.editor.as_deref());
    let shared =
        Arc::new(Shared { site: RwLock::new(site), hub: Hub::default(), session, port, editor, options });
    let watcher = shared.clone();
    // A save compiles on this thread: the checker recurses deep on a long file, and a default thread's 2 MiB overflows where the build's pool (8 MiB) does not.
    std::thread::Builder::new()
        .name("bloom-dev-watch".into())
        .stack_size(COMPILE_STACK)
        .spawn(move || watch(watcher))
        .map_err(|e| format!("the watcher: {e}"))?;
    println!(
        "bloom dev: the page is at http://localhost:{port}/  ({}: inspector, {}: open the source, {}: problems)",
        crate::text::keys("Alt+Shift+I"),
        crate::text::keys("Alt+click"),
        crate::text::keys("Alt+Shift+E"),
    );
    for stream in listener.incoming() {
        let Ok(stream) = stream else { continue };
        let shared = shared.clone();
        std::thread::spawn(move || handle(&shared, stream));
    }
    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_view_only_edit_keeps_its_importers_and_unchanged_views_in_the_same_module() {
        let source = r#"import Bloom
func label() -> String { "hello" }
struct Parent: View {
  var body: some View { Child() }
}
struct Child: View {
  @State private var count = 0
  var body: some View { Text("Test A") }
}
"#;
        let edited = source.replace("Test A", "Test B");
        assert_eq!(changed_views(source, &edited), Some(vec!["Child".into()]));
        assert_eq!(changed_views(source, &edited.replace("hello", "world")), None);
        assert_eq!(changed_views(source, &edited.replace("Child", "Other")), None);
        assert_eq!(changed_views(source, &edited.replace("Child: View", "Child: Screen")), None);
        assert_eq!(changed_views(source, source), None);
    }

    /// A script of `public/` runs: the server sends `nosniff`, so a script under `application/octet-stream` is refused.
    #[test]
    fn a_public_script_is_served_as_javascript() {
        assert_eq!(content_type("/card-fields/fields.js"), "text/javascript; charset=utf-8");
        assert_eq!(content_type("/sw.mjs"), "text/javascript; charset=utf-8");
        assert_eq!(content_type("/robots.txt"), "text/plain; charset=utf-8");
        assert_eq!(content_type("/sitemap.xml"), "application/xml");
        assert_eq!(content_type("/blob.bin"), "application/octet-stream");
    }

    /// A sound the app packs plays: an `<audio>` element under `nosniff` takes it only under an audio type.
    #[test]
    fn a_packed_sound_is_served_as_audio() {
        assert_eq!(content_type("/resources/voice-connect.mp3"), "audio/mpeg");
        assert_eq!(content_type("/resources/ring.m4a"), "audio/mp4");
        assert_eq!(content_type("/resources/tick.wav"), "audio/wav");
        assert_eq!(content_type("/resources/tick.ogg"), "audio/ogg");
    }

    fn env(name: &str, files: &[(&str, &str)]) -> (Env, PathBuf) {
        let base = std::env::temp_dir().join(format!("bloom-devweb-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&base);
        for (path, text) in files {
            let path = base.join(path);
            std::fs::create_dir_all(path.parent().unwrap()).unwrap();
            std::fs::write(path, text).unwrap();
        }
        let virtual_ids = fixed_sources().into_iter().map(|(id, _)| id).collect();
        (Env { base: base.clone(), virtual_ids, compile: bloom_lang::Options::default() }, base)
    }

    #[test]
    fn a_save_during_a_compile_survives_refreshing_the_watch_list() {
        let (_, base) = env("save-during-compile", &[("Api.bloom", "one"), ("Added.bloom", "new")]);
        let api = base.join("Api.bloom");
        let added = base.join("Added.bloom");
        let removed = base.join("Removed.bloom");
        let mut seen = watch_stamps(vec![api.clone(), removed.clone()], &Stamps::new());
        // Poll, then simulate another write before the first save's compile is committed.
        // Different lengths make this deterministic even on a coarse filesystem clock.
        std::fs::write(&api, "second").unwrap();
        assert_eq!(changed_files(&mut seen), BTreeSet::from([api.clone()]));
        std::fs::write(&api, "third").unwrap();
        std::fs::write(&removed, "gone from the graph").unwrap();
        let mut next = watch_stamps(vec![api.clone(), added], &seen);
        assert_eq!(changed_files(&mut next), BTreeSet::from([api]));
        assert!(changed_files(&mut next).is_empty());
        std::fs::remove_dir_all(base).unwrap();
    }

    #[test]
    fn specifiers_resolve_as_the_production_bundle_does() {
        let (env, base) = env(
            "specifiers",
            &[
                ("Sources/A/View.bloom", "x"),
                ("Sources/A/helper.ts", "export const a = 1;"),
                ("Sources/A/data.json", "{}"),
                (".bloom/std/Bloom/runtime.ts", "export {}"),
            ],
        );
        let id = "Sources/B/Page.bloom";
        assert_eq!(env.resolve(id, "../A/View.bloom"), Ok(Some("Sources/A/View.bloom".into())));
        assert_eq!(env.resolve(id, "../A/helper"), Ok(Some("Sources/A/helper.ts".into())));
        assert_eq!(env.resolve(id, "../A/data.json"), Ok(Some("Sources/A/data.json".into())));
        assert_eq!(
            env.resolve("Sources/B/Page.bloom", "@oxy.so/bloom-language/dom"),
            Ok(Some("@rt/index.ts".into()))
        );
        assert_eq!(env.resolve(id, "react"), Ok(Some("@dev/no-react.js".into())));
        assert_eq!(env.resolve(id, "@oxy.so/bloom-language"), Ok(Some("@dev/no-react.js".into())));
        assert_eq!(env.resolve(id, "@oxy.so/bloom-language/video-view"), Ok(Some("@rt/video.ts".into())));
        assert_eq!(env.resolve(id, "@oxy.so/bloom-language/core"), Ok(Some("@rt/app-tokens.ts".into())));
        assert_eq!(env.resolve(id, "react-native/Libraries/x"), Ok(Some("@dev/no-react.js".into())));
        assert_eq!(env.resolve(id, "../NativeBloomStorage"), Ok(Some("@dev/null.js".into())));
        assert!(env.resolve(id, "@oxy.so/bloom-language/router").unwrap_err().contains("React router"));
        assert!(env.resolve(id, "lodash").unwrap_err().contains("node_modules"));
        // The standard library of a package at the mirror's root, and of one nested in it.
        for importer in
            [".bloom/std/Bloom/Navigation.bloom", "App/packages/x/.bloom/std/Bloom/Navigation.bloom"]
        {
            assert_eq!(env.resolve(importer, "./routing"), Ok(Some("@rt/navigator.ts".into())), "{importer}");
        }
        // The runtime's own imports stay inside it.
        assert_eq!(env.resolve("@rt/index.ts", "./core"), Ok(Some("@rt/core.ts".into())));
        assert_eq!(env.resolve("@dev/client.ts", "./info.js"), Ok(Some("@dev/info.ts".into())));
        let _ = std::fs::remove_dir_all(base);
    }

    /// `bloom-worker:<path>` (a `@worker extern module`) is `call` over the module's worker, whose script imports the module and
    /// serves it, as the production bundle makes them; the graph reaches the module through the script.
    #[test]
    fn a_worker_module_is_served_with_its_worker_script() {
        let (env, base) = env(
            "worker",
            &[("Bindings/Pool/Pool.bloom", "x"), ("Bindings/Pool/pool.ts", "export async function a() {}")],
        );
        let call = env.resolve("Bindings/Pool/Pool.bloom", "bloom-worker:./pool").unwrap().unwrap();
        assert_eq!(call, "@worker/Bindings/Pool/pool.ts");
        let page = env.load(&call).unwrap();
        assert!(
            page.js.contains("workerModule(\"/@m/@worker-script/Bindings/Pool/pool.ts\")"),
            "{}",
            page.js
        );
        assert!(
            page.deps.contains("@worker-script/Bindings/Pool/pool.ts")
                && page.deps.contains("@rt/worker-module.ts")
        );
        let script = env.load("@worker-script/Bindings/Pool/pool.ts").unwrap();
        assert!(script.js.contains("import * as module from \"/@m/Bindings/Pool/pool.ts\""), "{}", script.js);
        assert!(script.js.contains("serveWorkerModule(module)"), "{}", script.js);
        assert!(script.deps.contains("Bindings/Pool/pool.ts"));
        assert!(env.resolve("Bindings/Pool/Pool.bloom", "bloom-worker:./missing").is_err());
        let _ = std::fs::remove_dir_all(base);
    }

    #[test]
    fn a_web_fork_is_the_file_the_page_reads() {
        let (env, base) = env(
            "fork",
            &[("a.ts", "1"), ("a.web.ts", "2"), ("Sources/V.bloom", "x"), ("Sources/V.web.bloom", "y")],
        );
        assert!(env.file_of("a.ts").ends_with("a.web.ts"));
        assert!(env.file_of("Sources/V.bloom").ends_with("V.web.bloom"));
        let _ = std::fs::remove_dir_all(base);
    }

    #[test]
    fn the_editor_has_a_template() {
        assert_eq!(editor_template(Some("cursor")), "cursor://file/{file}:{line}:{column}");
        assert_eq!(editor_template(Some("my://{file}")), "my://{file}");
    }

    #[test]
    fn paths_normalize_and_cannot_climb_out() {
        assert_eq!(normalize("a/b/../c/./d"), Some("a/c/d".into()));
        assert_eq!(normalize("a/../../x"), None);
    }

    #[test]
    fn a_line_of_the_javascript_is_read_back_to_its_bloom_line() {
        let source = "import Bloom\n\npublic struct App: View {\n  @State private var count = 0\n\n  public var body: some View {\n    VStack {\n      Text(\"Marker\")\n      Text(\"\\(count)\")\n    }\n  }\n}\n";
        let options = bloom_lang::Options::default();
        let output = bloom_lang::compile(source, "Sources/A/App.bloom", &options);
        assert!(output.diagnostics.is_empty(), "{:?}", output.diagnostics);
        let js = bloom_language_compiler::strip_types_mapping(&output.code, "a", &mut |_| None).unwrap();
        let (index, text) = js.lines().enumerate().find(|(_, l)| l.contains("\"Marker\"")).expect("the text");
        let column = text.find("\"Marker\"").unwrap() as u32 + 1;
        let origin = Origin {
            kind: Kind::Bloom,
            id: "Sources/A/App.bloom".into(),
            file: PathBuf::from("Sources/A/App.bloom"),
            shown: "Sources/A/App.bloom".into(),
            source: source.into(),
        };
        let found = original(&origin, &options, index as u32 + 1, column).expect("a source line");
        assert!(found.starts_with("{\"file\":\"Sources/A/App.bloom\",\"line\":8,"), "{found}");
        assert!(found.contains("> 8 |       Text(\\\"Marker\\\")"), "{found}");
        // A line the module does not have, or one the compiler wrote on its own (a helper), is no line of the source.
        assert!(original(&origin, &options, 100_000, 1).is_none());
        assert!(original(&origin, &options, 0, 0).is_none());
        let helper = js.lines().position(|l| l.contains("function $")).map(|i| i as u32 + 1);
        if let Some(helper) = helper {
            assert!(original(&origin, &options, helper, 1).is_none(), "line {helper} of\n{js}");
        }
    }

    #[test]
    fn a_code_frame_marks_its_column() {
        assert_eq!(code_frame("a\nbcd\ne", 2, 3), "  1 | a\n> 2 | bcd\n    |   ^\n  3 | e");
        assert_eq!(query_value("m=a%2Fb.bloom&l=3", "m").as_deref(), Some("a/b.bloom"));
        assert_eq!(query_value("m=a&l=3", "l").as_deref(), Some("3"));
    }

    #[test]
    fn a_problem_is_json() {
        let p = Problem {
            file: "a\"b".into(),
            line: 1,
            column: 2,
            code: "B1".into(),
            severity: "warning",
            message: "m\n".into(),
            frame: String::new(),
            help: "h".into(),
            docs: String::new(),
        };
        assert_eq!(
            p.json(),
            "{\"file\":\"a\\\"b\",\"line\":1,\"column\":2,\"code\":\"B1\",\"severity\":\"warning\",\"message\":\"m\\n\",\"frame\":\"\",\"help\":\"h\",\"docs\":\"\"}"
        );
    }
}
