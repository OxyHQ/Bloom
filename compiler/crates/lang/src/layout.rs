//! `bloom.json`: a package laid out by convention, as an Expo app is (ADR 0012).
//!
//! The manifest says only what the folders cannot: the package's `name`, its `platforms` (a
//! library's too, which builds for them without being an app), the `app` (its id, version, icon,
//! splash, schemes, links, permissions, platforms…), its external `dependencies`
//! (Bloom packages on disk or from npm) and its `bindings`. It is JSON with comments and trailing
//! commas, validated by its published JSON Schema. Everything else is found:
//!
//! - **Modules are folders.** Every top-level folder of the package that holds `.bloom` files is a
//!   source root (`components/`, `lib/`, `state/`, any other), except the folders that mean
//!   something else (`app/`, `assets/`, `locales/`, `public/`, `bindings/`, `node_modules/`,
//!   `android/`, `ios/`, dot folders). Each immediate subfolder of a source root is a module named
//!   after it in PascalCase (`components/Feed` is `Feed`, `lib/post-card` is `PostCard`), its
//!   subfolders included; a source root's loose files are the module named after the root
//!   (`lib/*.bloom` is `Lib`). Two folders that give one name are an error (B0813).
//! - **The app is the package's root.** With an `app` object or an `app/` folder, the package's
//!   app target is named `name` and holds `app/` (its file routes, ADR 0010) and any loose file
//!   beside `bloom.json`. `app/` is the routes folder with no `routes:` to write: the toolchain
//!   writes the `Route` enum into the module `Routes` (`import Routes` anywhere: typed navigation
//!   from every module) and `RouteScreen` with the app's root view `App` into the app.
//! - **Dependencies are imports.** A target depends on what its files import: `import Feed` is a
//!   dependency on the module `Feed`, `import OxyCore` on the package that has that module. A
//!   cycle is B0805, naming the files whose imports close it.
//! - **Platform files** are `X.web.bloom`, `X.native.bloom`, `X.android.bloom`, `X.ios.bloom`.
//! - **Tests sit beside the code**: `Feed.test.bloom` in a module's folder is a test file of the
//!   module's test target, `<Module>Tests`, which the module itself leaves out.
//! - **Native modules** are `modules/<Name>/` folders with `android/` or `ios/` beside the
//!   `extern native` interface, as Expo's local modules are.
//! - **Assets** are `assets/`: its fonts (`.ttf`, `.otf`) and pictures (`.png`, `.jpg`, `.webp`)
//!   are packed (`App(fonts:resources:)`) unless the app names its own. **Translations** are
//!   `locales/<lang>.json`, read as they are (`crate::i18n`).

use std::cell::RefCell;
use std::collections::{BTreeMap, HashMap};
use std::path::{Path, PathBuf};
use std::rc::Rc;

use crate::ast::Span;
use crate::diagnostic::{Diagnostic, closest};
use crate::jsonc::{self, Json, Kind};
use crate::lexer::{self, P, Tok};
use crate::package::{self, InsertAt, Manifest, PERMISSIONS, Target, TargetKind};

/// The module the toolchain writes the app's `Route` enum into.
pub const ROUTES_MODULE: &str = "Routes";
/// Where the toolchain writes what it makes from `app/`, relative to the package root: the module
/// `Routes` and the app's `RouteScreen`.
pub const ROUTES_DIR: &str = ".bloom/routes/Routes";
pub const ROUTE_FILE: &str = ".bloom/routes/Routes/Route.bloom";
pub const SCREEN_FILE: &str = ".bloom/routes/Screens/RouteScreen.bloom";
/// The TV bundle's `RouteScreen` (`app.tv.routes`, docs/tv.mdx §1): the alternative of [`SCREEN_FILE`] a TV build compiles.
pub const SCREEN_TV_FILE: &str = ".bloom/routes/Screens/RouteScreen.tv.bloom";
/// The app's routes folder.
pub const APP_DIR: &str = "app";

/// Folders of the package's root that are not source roots.
const NOT_SOURCES: &[&str] =
    &["app", "assets", "locales", "public", "bindings", "node_modules", "android", "ios"];

const TOP_KEYS: &[&str] =
    &["$schema", "name", "platforms", "app", "dependencies", "bindings", "modules", "web", "config"];
/// What `web` says (ADR 0013).
const WEB_KEYS: &[&str] = &[
    "documents",
    "redirects",
    "hostRedirects",
    "notFound",
    "noindex",
    "headers",
    "security",
    "pages",
    "staticDocuments",
];
const DOCUMENTS_KEYS: &[&str] = &["origin", "host"];
/// What `web.security` says: its flags ([`SECURITY_FLAGS`]), `embeds`, `routes` and each key of [`SECURITY_SOURCES`].
const SECURITY_KEYS: &[&str] = &[
    "sensitive",
    "webAssembly",
    "trustedTypes",
    "embeds",
    "routes",
    "connect",
    "images",
    "media",
    "fonts",
    "scripts",
    "frames",
    "workers",
];
/// What a route of `web.security.routes` says: the flags and the sources, never `embeds` or `routes`.
const ROUTE_SECURITY_KEYS: &[&str] = &[
    "appSources",
    "sensitive",
    "webAssembly",
    "trustedTypes",
    "connect",
    "images",
    "media",
    "fonts",
    "scripts",
    "frames",
    "workers",
];
/// The keys of `web.security` that name where the page reaches beyond itself, and the CSP directive each one widens.
pub const SECURITY_SOURCES: &[(&str, &str)] = &[
    ("connect", "connect-src"),
    ("images", "img-src"),
    ("media", "media-src"),
    ("fonts", "font-src"),
    ("scripts", "script-src"),
    ("frames", "frame-src"),
    ("workers", "worker-src"),
];
/// What `modules` says of a module found in the folders.
const MODULE_KEYS: &[&str] = &["native"];
const DEPENDENCY_KEYS: &[&str] = &["from", "exact", "path", "npm"];

const DOCS: &str = "bloomjson";

/// A manifest error, its help by default the schema's (a call with a better one replaces it).
fn error(code: &'static str, span: Span, message: impl Into<String>) -> Diagnostic {
    Diagnostic::error(code, span, message)
        .help(
            "write it as bloom.json's `$schema` describes (an editor that reads it shows each key and value)",
        )
        .toolchain(DOCS)
}

/// Reads the package at `root` from its `bloom.json` (`source`, shown as `filename`): the manifest
/// and the targets its folders and imports give. Each error is rendered against the file it is in.
pub fn read(source: &str, filename: &str, root: &Path) -> Result<Manifest, Vec<Diagnostic>> {
    let rendered = |mut errors: Vec<Diagnostic>| {
        for d in &mut errors {
            d.render(source, filename);
        }
        Err(errors)
    };
    let json = match jsonc::parse(source) {
        Ok(json) => json,
        Err(e) => {
            return rendered(vec![
                error("B0810", e.span, e.message)
                    .label("bloom.json is JSON, with comments and trailing commas allowed")
                    .help("fix the syntax here; an editor that reads the `$schema` shows it as you type"),
            ]);
        }
    };
    let mut errors = Vec::new();
    let Kind::Object(members) = &json.kind else {
        return rendered(vec![
            error("B0811", json.span, "bloom.json is an object")
                .label(format!("this is {}", json.describe()))
                .help("write `{ \"name\": \"MyApp\", \"app\": { \"id\": \"so.example.app\" } }`"),
        ]);
    };
    unknown_keys(members, TOP_KEYS, "bloom.json", &mut errors);
    let name = match json.get("name") {
        Some(Json { kind: Kind::Str(name), span }) => Some((name.clone(), *span)),
        Some(other) => {
            errors.push(
                error("B0811", other.span, "`name` is a string")
                    .label(format!("this is {}", other.describe())),
            );
            None
        }
        None => {
            errors.push(
                error("B0812", Span::new(json.span.start, json.span.start + 1), "bloom.json has no `name`")
                    .label("the package's name, which is also its app target's")
                    .help("add `\"name\": \"MyApp\"`: a capital letter, then letters and digits"),
            );
            None
        }
    };
    let app = json.get("app");
    if let Some(app) = app {
        match &app.kind {
            Kind::Object(members) => {
                let keys: Vec<&str> = package::APP_LABELS.iter().copied().chain(["platforms"]).collect();
                unknown_keys(members, &keys, "`app`", &mut errors);
            }
            _ => errors.push(
                error("B0811", app.span, "`app` is an object").label(format!("this is {}", app.describe())),
            ),
        }
    }
    // The platforms: the package's (a library's, or an app's), or the app's own `app.platforms`; said once.
    let platforms = match (json.get("platforms"), app.and_then(|a| a.get("platforms"))) {
        (Some(top), Some(inner)) => {
            errors.push(
                error("B0811", inner.span, "the platforms are said twice")
                    .label(format!("bloom.json's `platforms` says them already (line {})", line_of(source, top.span)))
                    .help("keep one: `platforms` at the top (any package's, a library's too) or the app's `app.platforms`"),
            );
            None
        }
        (top, inner) => top.or(inner),
    };
    let dependencies = json.get("dependencies");
    if let Some(deps) = dependencies {
        match &deps.kind {
            Kind::Object(members) => {
                for (dep, _, value) in members {
                    match &value.kind {
                        Kind::Str(_) => {}
                        Kind::Object(fields) => {
                            unknown_keys(fields, DEPENDENCY_KEYS, &format!("the dependency `{dep}`"), &mut errors)
                        }
                        _ => errors.push(
                            error("B0811", value.span, format!("the dependency `{dep}` is a version or an object"))
                                .label(format!("this is {}", value.describe()))
                                .help("write `\"1.2.0\"`, `{ \"path\": \"../Kit\" }` or `{ \"npm\": \"@scope/kit\", \"from\": \"1.2.0\" }`"),
                        ),
                    }
                }
            }
            _ => errors.push(
                error("B0811", deps.span, "`dependencies` is an object of packages by name")
                    .label(format!("this is {}", deps.describe())),
            ),
        }
    }
    let mut bindings: Vec<(String, Span, String)> = Vec::new();
    if let Some(value) = json.get("bindings") {
        match &value.kind {
            Kind::Object(members) => {
                for (binding, key_span, spec) in members {
                    match spec.as_str() {
                        Some(npm) => bindings.push((binding.clone(), *key_span, npm.to_string())),
                        None => errors.push(
                            error(
                                "B0811",
                                spec.span,
                                format!("the binding `{binding}` is an npm package and its version"),
                            )
                            .label(format!("this is {}", spec.describe()))
                            .help("write `\"@sentry/react-native@6.2.0\"`"),
                        ),
                    }
                }
            }
            _ => errors.push(
                error("B0811", value.span, "`bindings` is an object of binding modules by name")
                    .label(format!("this is {}", value.describe())),
            ),
        }
    }
    // `"modules": { "FeedIsland": { "native": "island" } }`: what a folder cannot say of its module.
    let mut islands: Vec<(String, Span)> = Vec::new();
    if let Some(value) = json.get("modules") {
        match &value.kind {
            Kind::Object(members) => {
                for (module, key_span, settings) in members {
                    let Kind::Object(fields) = &settings.kind else {
                        errors.push(
                            error(
                                "B0811",
                                settings.span,
                                format!("the module `{module}`'s settings are an object"),
                            )
                            .label(format!("this is {}", settings.describe()))
                            .help("write `{ \"native\": \"island\" }`"),
                        );
                        continue;
                    };
                    unknown_keys(fields, MODULE_KEYS, &format!("the module `{module}`"), &mut errors);
                    if let Some((_, _, native)) = fields.iter().find(|(k, _, _)| k == "native") {
                        match native.as_str() {
                            Some("island") => islands.push((module.clone(), *key_span)),
                            _ => errors.push(
                                error("B0811", native.span, "a module's `native` is \"island\"")
                                    .label(format!("this is {}", native.describe()))
                                    .help("write `\"native\": \"island\"`: the module is also compiled to the platform's own UI"),
                            ),
                        }
                    }
                }
            }
            _ => errors.push(
                error("B0811", value.span, "`modules` is an object of modules by name")
                    .label(format!("this is {}", value.describe())),
            ),
        }
    }
    if let Some(value) = json.get("web") {
        web_settings_of(value, &mut errors);
    }
    if !errors.is_empty() {
        return rendered(errors);
    }
    let Some((name, name_span)) = name else { return rendered(errors) };

    // The manifest's values, evaluated by Package.bloom's own reader: one set of checks for both forms.
    let mut synth = Synth::default();
    synth.push("let package = Package(name: ");
    synth.mapped(name_span, |s| s.string(&name));
    if let Some(platforms) = platforms {
        synth.push(", platforms: ");
        synth.platforms(platforms);
    }
    if let Some(Json { kind: Kind::Object(deps), .. }) = dependencies {
        synth.push(", dependencies: [");
        for (dep, key_span, value) in deps {
            synth.mapped(*key_span, |s| {
                s.push(".package(");
                s.string(dep);
                match &value.kind {
                    Kind::Str(version) => {
                        s.push(", from: ");
                        s.mapped(value.span, |s| s.string(version));
                    }
                    Kind::Object(fields) => {
                        for key in DEPENDENCY_KEYS {
                            if let Some((_, _, v)) = fields.iter().find(|(k, _, _)| k == key) {
                                s.push(&format!(", {key}: "));
                                s.literal(v);
                            }
                        }
                    }
                    _ => {}
                }
                s.push(")");
            });
            synth.push(", ");
        }
        synth.push("]");
    }
    if let Some(Json { kind: Kind::Object(fields), span }) = app {
        synth.push(", app: ");
        synth.mapped(*span, |s| {
            s.push("App(");
            let mut first = true;
            for (key, key_span, value) in fields {
                if key == "platforms" || matches!(value.kind, Kind::Null) {
                    continue;
                }
                if !first {
                    s.push(", ");
                }
                first = false;
                s.mapped(*key_span, |s| s.push(&format!("{key}: ")));
                match key.as_str() {
                    "permissions" => s.permissions(value),
                    "queries" => s.queries(value),
                    "adaptiveIcon" => s.call("AdaptiveIcon", value),
                    "shareTarget" => s.call("ShareTarget", value),
                    "tv" => s.call("TV", value),
                    "screensaver" => s.call("Screensaver", value),
                    "widgets" => s.calls("Widget", value),
                    _ => s.literal(value),
                }
            }
            s.push(")");
        });
    }
    synth.push(", targets: [])");
    let mut read_errors = Vec::new();
    let manifest = package::read(&synth.out, &mut read_errors);
    for d in &mut read_errors {
        d.span = synth.remap(d.span, json.span);
        for label in &mut d.labels {
            label.span = synth.remap(label.span, json.span);
        }
        d.docs = Some(format!("https://github.com/OxyHQ/Bloom/blob/main/docs/bloom-toolchain.mdx#{DOCS}"));
    }
    let Some(mut manifest) = manifest.filter(|_| read_errors.is_empty()) else {
        return rendered(read_errors);
    };
    manifest.layout = true;
    manifest.insert_dependency_at = InsertAt::Call { close: 0 };
    manifest.config = json.get("config").map(|config| crate::build_config::read(config, &mut errors));

    // The targets the folders give.
    let has_app = app.is_some() || root.join(APP_DIR).is_dir();
    if let (Some(config), false) = (json.get("config"), has_app) {
        // A library is compiled into an app's build, whose configuration it is handed: one `BuildConfig` per build.
        errors.push(
            Diagnostic::error("B0818", config.span, "only an app has a build configuration")
                .label("this package has no `app` and no app/ folder")
                .help("let the app read its `BuildConfig` and hand the library what it needs (a parameter, a host value)")
                .toolchain(DOCS),
        );
        manifest.config = None;
    }
    let mut found = Found::default();
    discover(root, &name, has_app, &bindings, manifest.config.is_some(), &mut found);
    errors.extend(found.errors);
    manifest.targets = found.targets;
    if let Some(app) = app.and_then(|_| manifest.targets.iter_mut().find(|t| t.kind == TargetKind::App)) {
        app.name_span = name_span;
    }
    for (module, span) in &islands {
        match manifest.targets.iter_mut().find(|t| &t.name == module && t.kind == TargetKind::Module) {
            Some(target) => target.island = true,
            None => {
                let modules =
                    manifest.targets.iter().filter(|t| t.kind == TargetKind::Module).map(|t| t.name.as_str());
                let help = closest(module, modules).map(|m| format!("did you mean \"{m}\"?"));
                errors.push(
                    error("B0816", *span, format!("no module `{module}` in the folders"))
                        .label("`modules` names a module a folder gives (`components/Feed` is `Feed`)")
                        .maybe_help(help),
                );
            }
        }
    }
    infer_assets(root, app, &mut manifest);

    // Each target's dependencies, from its files' imports.
    let names = ImportNames::of(root, &manifest);
    let mut cycle_files: HashMap<(usize, usize), PathBuf> = HashMap::new();
    for index in 0..manifest.targets.len() {
        let own = manifest.own_files(root, index, walk(&root.join(manifest.targets[index].dir())));
        let mut deps: Vec<String> = Vec::new();
        let mut add = |dep: String, file: &Path, cycle_files: &mut HashMap<(usize, usize), PathBuf>| {
            if let Some(to) = manifest.targets.iter().position(|t| t.name == dep) {
                cycle_files.entry((index, to)).or_insert_with(|| file.to_path_buf());
            }
            if !deps.contains(&dep) {
                deps.push(dep);
            }
        };
        for file in &own {
            for path in imports(file).iter() {
                if let Some(dep) = names.resolve(path)
                    && dep != manifest.targets[index].name
                {
                    add(dep, file, &mut cycle_files);
                }
            }
        }
        let target = &manifest.targets[index];
        if target.routes.is_some() {
            add(ROUTES_MODULE.to_string(), &root.join(SCREEN_FILE), &mut cycle_files);
        }
        if target.name == ROUTES_MODULE && target.path.as_deref() == Some(ROUTES_DIR) {
            // The enum's own imports: the modules of the route values' types.
            if let Ok(parts) = crate::file_routes::generate_parts(&root.join(APP_DIR), APP_DIR, true) {
                for path in module_imports(&parts.routes) {
                    if let Some(dep) = names.resolve(&path) {
                        add(dep, &root.join(ROUTE_FILE), &mut cycle_files);
                    }
                }
            }
        }
        deps.sort();
        manifest.targets[index].dependencies = deps.into_iter().map(|d| (d, Span::default())).collect();
    }

    if let Some(cycle) = package::find_cycle(&manifest) {
        let names: Vec<&str> = cycle.iter().map(|&i| manifest.targets[i].name.as_str()).collect();
        let steps: Vec<String> = cycle
            .iter()
            .enumerate()
            .map(|(k, &from)| {
                let to = cycle[(k + 1) % cycle.len()];
                let file = cycle_files
                    .get(&(from, to))
                    .map_or(String::new(), |f| format!(" ({})", f.strip_prefix(root).unwrap_or(f).display()));
                format!("`{}` imports `{}`{file}", manifest.targets[from].name, manifest.targets[to].name)
            })
            .collect();
        errors.push(
            error(
                "B0805",
                Span::default(),
                format!("the modules import each other: {} → {}", names.join(" → "), names[0]),
            )
            .label(steps.join("; "))
            .help("modules form a graph without cycles: move what both need into a module they both import"),
        );
    }
    for (_, d) in package::validate(&manifest, false) {
        if d.code == "B0805" && errors.iter().any(|e| e.code == "B0805") {
            continue;
        }
        let mut d = d;
        d.docs = Some(format!("https://github.com/OxyHQ/Bloom/blob/main/docs/bloom-toolchain.mdx#{DOCS}"));
        errors.push(d);
    }
    if errors.is_empty() { Ok(manifest) } else { rendered(errors) }
}

/// The line (from 1) `span` starts on in `source`.
fn line_of(source: &str, span: Span) -> usize {
    source[..(span.start as usize).min(source.len())].matches('\n').count() + 1
}

/// Each key of `members` that `known` does not hold: B0811, with the closest one.
fn unknown_keys(members: &[(String, Span, Json)], known: &[&str], what: &str, errors: &mut Vec<Diagnostic>) {
    for (key, span, _) in members {
        if !known.contains(&key.as_str()) {
            let help = closest(key, known.iter().copied()).map(|k| format!("did you mean \"{k}\"?"));
            errors.push(
                error("B0811", *span, format!("{what} has no key \"{key}\""))
                    .label(format!(
                        "it takes {}",
                        known.iter().map(|k| format!("\"{k}\"")).collect::<Vec<_>>().join(", ")
                    ))
                    .maybe_help(help),
            );
        }
    }
}

/// The text of a `Package(…)` call written from bloom.json's values, each value's range in it mapped
/// to the JSON it came from, so an error of the evaluator points into bloom.json.
#[derive(Default)]
struct Synth {
    out: String,
    map: Vec<(u32, u32, Span)>,
}

impl Synth {
    fn push(&mut self, text: &str) {
        self.out.push_str(text);
    }

    fn mapped(&mut self, span: Span, write: impl FnOnce(&mut Self)) {
        let start = self.out.len() as u32;
        write(self);
        self.map.push((start, self.out.len() as u32, span));
    }

    fn string(&mut self, text: &str) {
        self.out.push('"');
        for c in text.chars() {
            match c {
                '"' => self.out.push_str("\\\""),
                '\\' => self.out.push_str("\\\\"),
                '\n' => self.out.push_str("\\n"),
                c => self.out.push(c),
            }
        }
        self.out.push('"');
    }

    fn literal(&mut self, json: &Json) {
        self.mapped(json.span, |s| match &json.kind {
            Kind::Null => s.push("\"\""),
            Kind::Bool(b) => s.push(if *b { "true" } else { "false" }),
            Kind::Number(n) if n.fract() == 0.0 => s.push(&format!("{}", *n as i64)),
            Kind::Number(n) => s.push(&format!("{n}")),
            Kind::Str(text) => s.string(text),
            Kind::Array(items) => {
                s.push("[");
                for item in items {
                    s.literal(item);
                    s.push(", ");
                }
                s.push("]");
            }
            // Where a value is expected, an object reads as the wrong kind of value.
            Kind::Object(_) => s.push("[]"),
        });
    }

    /// `"camera"` is `.camera`, any other name a string as Android names it.
    fn permissions(&mut self, json: &Json) {
        let Kind::Array(items) = &json.kind else { return self.literal(json) };
        self.mapped(json.span, |s| {
            s.push("[");
            for item in items {
                match item.as_str() {
                    Some(name) if PERMISSIONS.contains(&name) => {
                        s.mapped(item.span, |s| s.push(&format!(".{name}")))
                    }
                    _ => s.literal(item),
                }
                s.push(", ");
            }
            s.push("]");
        });
    }

    /// `{ "provider": "so.oxy.commons.identity" }` is `.provider("…")`.
    fn queries(&mut self, json: &Json) {
        let Kind::Array(items) = &json.kind else { return self.literal(json) };
        self.mapped(json.span, |s| {
            s.push("[");
            for item in items {
                match &item.kind {
                    Kind::Object(fields) if fields.len() == 1 => {
                        let (kind, key_span, value) = &fields[0];
                        s.mapped(item.span, |s| {
                            s.mapped(*key_span, |s| s.push(&format!(".{kind}(")));
                            s.literal(value);
                            s.push(")");
                        });
                    }
                    _ => s.literal(item),
                }
                s.push(", ");
            }
            s.push("]");
        });
    }

    /// An object as a call of `name` with its members as labelled arguments.
    fn call(&mut self, name: &str, json: &Json) {
        let Kind::Object(fields) = &json.kind else { return self.literal(json) };
        self.mapped(json.span, |s| {
            s.push(&format!("{name}("));
            for (k, (key, key_span, value)) in fields.iter().enumerate() {
                if k > 0 {
                    s.push(", ");
                }
                s.mapped(*key_span, |s| s.push(&format!("{key}: ")));
                s.literal(value);
            }
            s.push(")");
        });
    }

    /// An array of objects as an array of calls of `name` (`"widgets": [{ … }]` is `[Widget(…)]`).
    fn calls(&mut self, name: &str, json: &Json) {
        let Kind::Array(items) = &json.kind else { return self.literal(json) };
        self.mapped(json.span, |s| {
            s.push("[");
            for item in items {
                s.call(name, item);
                s.push(", ");
            }
            s.push("]");
        });
    }

    /// `{ "android": 26, "ios": 17, "web": true }` or `["android", "web"]`.
    fn platforms(&mut self, json: &Json) {
        self.mapped(json.span, |s| {
            s.push("[");
            match &json.kind {
                Kind::Object(fields) => {
                    for (key, key_span, value) in fields {
                        let member = if key == "ios" { "iOS" } else { key.as_str() };
                        match &value.kind {
                            Kind::Bool(false) | Kind::Null => continue,
                            Kind::Bool(true) => s.mapped(*key_span, |s| s.push(&format!(".{member}"))),
                            _ => s.mapped(*key_span, |s| {
                                s.push(&format!(".{member}("));
                                s.literal(value);
                                s.push(")");
                            }),
                        }
                        s.push(", ");
                    }
                }
                Kind::Array(items) => {
                    for item in items {
                        match item.as_str() {
                            Some(name) => {
                                let member = if name == "ios" { "iOS" } else { name };
                                s.mapped(item.span, |s| s.push(&format!(".{member}")));
                            }
                            None => s.literal(item),
                        }
                        s.push(", ");
                    }
                }
                _ => s.literal(json),
            }
            s.push("]");
        });
    }

    /// The JSON span of the narrowest value whose text holds `span`; else `whole`.
    fn remap(&self, span: Span, whole: Span) -> Span {
        self.map
            .iter()
            .filter(|(start, end, _)| *start <= span.start && span.start < (*end).max(*start + 1))
            .min_by_key(|(start, end, _)| end - start)
            .map_or(Span::new(whole.start, whole.start + 1), |(_, _, json)| *json)
    }
}

#[derive(Default)]
struct Found {
    targets: Vec<Target>,
    errors: Vec<Diagnostic>,
    /// Each module name and the folder that gave it.
    names: BTreeMap<String, String>,
}

impl Found {
    fn add(&mut self, kind: TargetKind, name: String, path: &str, folder: &str) {
        if let Some(other) = self.names.get(&name) {
            self.errors.push(
                error(
                    "B0813",
                    Span::default(),
                    format!("two folders are the module `{name}`: {other} and {folder}"),
                )
                .label("a module is named after its folder")
                .help("rename one of the folders: module names are imported as written, `import Feed`"),
            );
            return;
        }
        let valid = name.chars().next().is_some_and(|c| c.is_ascii_uppercase())
            && name.chars().all(|c| c.is_ascii_alphanumeric() || c == '_');
        if !valid {
            self.errors.push(
                error("B0813", Span::default(), format!("the folder {folder} is no module name (`{name}`)"))
                    .label("a module is its folder's name in PascalCase: letters and digits, starting with a letter")
                    .help("rename the folder, such as `components/feed` (module `Feed`)"),
            );
            return;
        }
        self.names.insert(name.clone(), folder.to_string());
        self.targets.push(target(kind, name, path));
    }
}

fn target(kind: TargetKind, name: String, path: &str) -> Target {
    Target {
        kind,
        name,
        name_span: Span::default(),
        dependencies: Vec::new(),
        path: Some(path.to_string()),
        island: false,
        native_exclude: Vec::new(),
        routes: None,
        span: Span::default(),
        insert_dependency_at: InsertAt::Call { close: 0 },
        every_module: None,
        declared_in: None,
        beside_tests: false,
        extra_files: Vec::new(),
    }
}

/// A folder's name as a module's: `feed` is `Feed`, `post-card` and `post_card` are `PostCard`.
pub fn module_name(folder: &str) -> String {
    folder
        .split(['-', '_', ' ', '.'])
        .filter(|part| !part.is_empty())
        .map(|part| {
            let mut chars = part.chars();
            chars.next().map_or_else(String::new, |c| c.to_ascii_uppercase().to_string() + chars.as_str())
        })
        .collect()
}

fn sorted_dir(dir: &Path) -> Vec<PathBuf> {
    let mut entries: Vec<PathBuf> =
        std::fs::read_dir(dir).into_iter().flatten().flatten().map(|e| e.path()).collect();
    entries.sort();
    entries
}

fn hidden(path: &Path) -> bool {
    path.file_name().is_some_and(|n| {
        let n = n.to_string_lossy();
        n.starts_with('.') || n == "node_modules"
    })
}

/// The `.bloom` files under `dir`, its dot folders and `node_modules` aside, sorted.
pub fn walk(dir: &Path) -> Vec<PathBuf> {
    fn go(dir: &Path, out: &mut Vec<PathBuf>) {
        for path in sorted_dir(dir) {
            if hidden(&path) {
                continue;
            }
            if path.is_dir() {
                go(&path, out);
            } else if path.extension().is_some_and(|e| e == "bloom")
                && !path.file_name().is_some_and(|n| package::is_manifest(&n.to_string_lossy()))
            {
                out.push(path);
            }
        }
    }
    let mut out = Vec::new();
    go(dir, &mut out);
    out
}

fn has_bloom(dir: &Path) -> bool {
    !walk(dir).is_empty()
}

fn loose(dir: &Path) -> Vec<PathBuf> {
    sorted_dir(dir)
        .into_iter()
        .filter(|p| p.is_file() && p.extension().is_some_and(|e| e == "bloom"))
        .collect()
}

/// The package's targets from its folders: the app (or the package's own module), the source
/// roots' modules, the native modules, the bindings, the test targets beside them and `Routes`.
fn discover(
    root: &Path,
    name: &str,
    has_app: bool,
    bindings: &[(String, Span, String)],
    config: bool,
    found: &mut Found,
) {
    let routes = has_app && root.join(APP_DIR).is_dir();
    if has_app {
        let mut app = target(TargetKind::App, name.to_string(), ".");
        if routes {
            app.routes = Some(APP_DIR.to_string());
            app.extra_files = vec![SCREEN_FILE.to_string(), SCREEN_TV_FILE.to_string()];
        }
        found.names.insert(name.to_string(), "the package's root".into());
        found.targets.push(app);
    } else if !loose(root).is_empty() {
        found.add(TargetKind::Module, name.to_string(), ".", "the package's root");
    }
    if routes {
        found.add(
            TargetKind::Module,
            ROUTES_MODULE.to_string(),
            ROUTES_DIR,
            "app/ (the module bloom writes the `Route` enum into)",
        );
    }
    if config {
        found.add(
            TargetKind::Module,
            crate::build_config::MODULE.to_string(),
            crate::build_config::DIR,
            "bloom.json's `config` (the module bloom writes `BuildConfig` into)",
        );
    }
    for (binding, _, npm) in bindings {
        let mut t = target(
            TargetKind::Bindings { npm: npm.clone() },
            binding.clone(),
            &format!("bindings/{binding}"),
        );
        t.path = Some(format!("bindings/{binding}"));
        found.names.insert(binding.clone(), format!("bindings/{binding}"));
        found.targets.push(t);
    }
    for dir in sorted_dir(root) {
        if !dir.is_dir() || hidden(&dir) {
            continue;
        }
        let folder = dir.file_name().unwrap_or_default().to_string_lossy().into_owned();
        if NOT_SOURCES.contains(&folder.as_str()) {
            continue;
        }
        for sub in sorted_dir(&dir) {
            if !sub.is_dir() || hidden(&sub) || !has_bloom(&sub) {
                continue;
            }
            let sub_name = sub.file_name().unwrap_or_default().to_string_lossy().into_owned();
            let path = format!("{folder}/{sub_name}");
            let native = folder == "modules" && (sub.join("android").is_dir() || sub.join("ios").is_dir());
            let kind = if native {
                TargetKind::Native {
                    kotlin: sub.join("android").is_dir().then(|| format!("{path}/android")),
                    swift: sub.join("ios").is_dir().then(|| format!("{path}/ios")),
                }
            } else {
                TargetKind::Module
            };
            found.add(kind, module_name(&sub_name), &path, &format!("{path}/"));
        }
        if loose(&dir).iter().any(|f| !package::is_test_file(f)) {
            found.add(TargetKind::Module, module_name(&folder), &folder, &format!("{folder}/"));
        }
    }
    // A test target beside each target that has test files.
    let mut tests = Vec::new();
    for t in &found.targets {
        if matches!(t.kind, TargetKind::Bindings { .. })
            || t.path.as_deref() == Some(ROUTES_DIR)
            || t.path.as_deref() == Some(crate::build_config::DIR)
        {
            continue;
        }
        let dir = root.join(t.dir());
        let own_dir = crate::modules::absolute(&dir);
        let nested: Vec<PathBuf> = found
            .targets
            .iter()
            .map(|o| crate::modules::absolute(&root.join(o.dir())))
            .filter(|d| *d != own_dir && d.starts_with(&own_dir))
            .collect();
        let has_tests = walk(&dir).iter().any(|f| {
            let f = crate::modules::absolute(f);
            package::is_test_file(&f) && !nested.iter().any(|n| f.starts_with(n))
        });
        if has_tests {
            let mut test =
                target(TargetKind::Tests, format!("{}Tests", t.name), t.path.as_deref().unwrap_or("."));
            test.beside_tests = true;
            tests.push((test, t.path.clone().unwrap_or_default()));
        }
    }
    for (test, path) in tests {
        let name = test.name.clone();
        if let Some(other) = found.names.get(&name) {
            found.errors.push(
                error(
                    "B0813",
                    Span::default(),
                    format!("`{name}` is both the test target of {path}/ and the module of {other}"),
                )
                .help("rename the folder: a module's tests are its name with `Tests`"),
            );
            continue;
        }
        found.names.insert(name, format!("{path}/ (tests)"));
        found.targets.push(test);
    }
}

/// The app's fonts and pictures from `assets/`, unless it names its own.
fn infer_assets(root: &Path, app: Option<&Json>, manifest: &mut Manifest) {
    let assets = root.join("assets");
    if !assets.is_dir() {
        return;
    }
    let named = |key: &str| app.and_then(|a| a.get(key)).is_some();
    let settings = &mut manifest.app;
    let mut taken: Vec<String> = [&settings.icon, &settings.splash_image, &settings.social_image]
        .into_iter()
        .flatten()
        .cloned()
        .collect();
    if let Some(icon) = &settings.adaptive_icon {
        taken.push(icon.foreground.clone());
        taken.extend(icon.background.clone());
        taken.extend(icon.monochrome.clone());
    }
    let mut files = Vec::new();
    fn go(dir: &Path, out: &mut Vec<PathBuf>) {
        for path in sorted_dir(dir) {
            if hidden(&path) {
                continue;
            }
            if path.is_dir() {
                go(&path, out);
            } else {
                out.push(path);
            }
        }
    }
    go(&assets, &mut files);
    let mut stems: Vec<String> = Vec::new();
    for file in files {
        let relative = file.strip_prefix(root).unwrap_or(&file).to_string_lossy().replace('\\', "/");
        let extension =
            file.extension().map(|e| e.to_string_lossy().to_ascii_lowercase()).unwrap_or_default();
        if ["ttf", "otf"].contains(&extension.as_str()) && !named("fonts") {
            settings.fonts.push(relative);
        } else if ["png", "jpg", "jpeg", "webp", "mp3", "m4a", "aac", "wav", "ogg"]
            .contains(&extension.as_str())
            && !named("resources")
            && !taken.contains(&relative)
        {
            // `Image("pepe")` draws a picture by its name, `SoundPlayer("ding")` plays a sound by its: the first of a name is the one.
            let stem = file.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();
            if !stems.contains(&stem) {
                stems.push(stem);
                settings.resources.push(relative);
            }
        }
    }
}

/// What an import's name is a dependency on: a target of the package, a package dependency, or the
/// package dependency that has a module of that name.
struct ImportNames {
    package: String,
    /// Module name → the dependency entry it is.
    names: HashMap<String, String>,
}

impl ImportNames {
    fn of(root: &Path, manifest: &Manifest) -> ImportNames {
        let mut names = HashMap::new();
        for known in package::KNOWN_PACKAGES {
            names.insert(known.name.to_string(), known.name.to_string());
        }
        for dependency in &manifest.dependencies {
            names.insert(dependency.name.clone(), dependency.name.clone());
            for module in dependency_modules(root, dependency) {
                names.entry(module).or_insert_with(|| dependency.name.clone());
            }
        }
        for t in &manifest.targets {
            if !matches!(t.kind, TargetKind::App | TargetKind::Tests) {
                names.insert(t.name.clone(), t.name.clone());
            }
        }
        ImportNames { package: manifest.name.clone(), names }
    }

    /// `import Feed`, `import Mention.Feed`, `import OxyCore.OxyClient`.
    fn resolve(&self, path: &[String]) -> Option<String> {
        let path = match path {
            [package, rest @ ..] if *package == self.package && !rest.is_empty() => rest,
            other => other,
        };
        path.iter().rev().find_map(|segment| self.names.get(segment).cloned())
    }
}

/// The module names of a package dependency: a package on disk's, or the Bloom package an npm
/// package ships at `bloom/`.
fn dependency_modules(root: &Path, dependency: &package::PackageDependency) -> Vec<String> {
    let dir = match &dependency.requirement {
        package::Requirement::Path(_) => crate::modules::dependency_root(root, dependency),
        _ => dependency.npm_name().and_then(|npm| {
            root.ancestors()
                .map(|dir| dir.join("node_modules").join(&npm).join("bloom"))
                .find(|dir| package::is_package_dir(dir))
        }),
    };
    let Some(dir) = dir else { return Vec::new() };
    let loaded = crate::modules::load(&dir);
    let Ok(graph) = loaded.as_ref() else { return Vec::new() };
    graph
        .manifest
        .targets
        .iter()
        .filter(|t| matches!(t.kind, TargetKind::Module))
        .map(|t| t.name.clone())
        .collect()
}

type Imports = Rc<Vec<Vec<String>>>;
/// A file's modification time and length when it was read: a change to either reads it again.
type Stamp = Option<(Option<std::time::SystemTime>, u64)>;

thread_local! {
    static IMPORTS: RefCell<HashMap<PathBuf, (Stamp, Imports)>> =
        RefCell::new(HashMap::new());
}

/// The module imports of the file at `path` (each a dotted path), read once per change.
pub fn imports(path: &Path) -> Imports {
    let stamp = std::fs::metadata(path).ok().map(|m| (m.modified().ok(), m.len()));
    if let Some(found) =
        IMPORTS.with(|c| c.borrow().get(path).filter(|(s, _)| *s == stamp).map(|(_, i)| i.clone()))
    {
        return found;
    }
    let source = std::fs::read_to_string(path).unwrap_or_default();
    let found = Rc::new(module_imports(&source));
    IMPORTS.with(|c| c.borrow_mut().insert(path.to_path_buf(), (stamp, found.clone())));
    found
}

/// The module imports of `source`: `import Feed`, `public import Mention.Feed` (not `import { x }
/// from "…"`, `import lazy …` or `import(…)`). Every import is read, under any `#if`: a module's
/// dependencies are what any platform's build of it imports.
pub fn module_imports(source: &str) -> Vec<Vec<String>> {
    let tokens = lexer::lex(source, 0, source.len()).tokens;
    let mut out = Vec::new();
    let mut i = 0;
    while i < tokens.len() {
        if matches!(&tokens[i].tok, Tok::Kw(kw) if kw.word() == "import") {
            let mut path = Vec::new();
            let mut j = i + 1;
            while let Some(Tok::Ident(segment)) = tokens.get(j).map(|t| &t.tok) {
                path.push(segment.clone());
                j += 1;
                if matches!(tokens.get(j).map(|t| &t.tok), Some(Tok::P(P::Dot))) {
                    j += 1;
                } else {
                    break;
                }
            }
            let ends = matches!(
                tokens.get(j).map(|t| &t.tok),
                None | Some(Tok::Newline | Tok::Eof | Tok::P(P::Semi))
            );
            if !path.is_empty() && ends {
                out.push(path);
            }
            i = j;
            continue;
        }
        i += 1;
    }
    out
}

/// Forgets every file's imports this thread read.
pub fn clear() {
    IMPORTS.with(|c| c.borrow_mut().clear());
}

/// What a read of the package at `root` depends on beyond its manifest: every `.bloom` file of a
/// package laid out by convention (its folders are its modules, its imports their dependencies).
pub fn watched(root: &Path) -> Vec<PathBuf> {
    walk(root)
}

/// `web` (ADR 0013): what the Worker `bloom build web` writes adds to the build's page.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct WebSettings {
    /// The document origin, asked for each address that is no file of the build.
    pub documents: Option<Documents>,
    /// Fixed app addresses with public content known at build time (address, package-relative JSON file).
    /// The Worker uses these with the app's shell and headers when there is no document origin.
    pub static_documents: Vec<(String, String)>,
    /// Addresses that moved: (from, to), in file-route syntax (`/post/[id]` → `/p/[id]`), in the order written.
    pub redirects: Vec<(String, String)>,
    /// Addresses a route of the app draws that are still no page (`/clips`, which the app sends on to a clip): the Worker answers them
    /// 404 and `noindex`, the body still the app. In file-route syntax, in the order written.
    pub not_found: Vec<String>,
    /// Addresses whose page the app keeps out of search results (`["/[...rest]"]`: every page but `/`): the Worker answers the
    /// page there with `X-Robots-Tag: noindex, follow`, its links still followed. Only where the Worker writes the page's own
    /// headers: a document origin's answer says its own. In file-route syntax, in the order written.
    pub noindex: Vec<String>,
    /// The person publishing the app has asked crawlers to avoid following links from these pages.
    pub noindex_nofollow: bool,
    /// The security headers the Worker sends on every answer (a Content Security Policy with the hashes of the page's own
    /// inline scripts, HSTS, framing, sniffing and referrer rules); none when `web.security` is not written.
    pub security: Option<WebSecurity>,
    /// Pages of their own, not the app (a sign-in bridge a popup opens, which must not load the app): (address, the HTML file
    /// of the package it is built from), in the order written. `bloom build web` bundles each file's scripts and styles and the
    /// Worker answers its address with it, under the security settings of that address.
    pub pages: Vec<(String, String)>,
    /// Hosts the Worker answers only with a permanent redirect to another host, the path and the query kept (`www.gemies.ai` →
    /// `gemies.ai`): (from, to), lowercase host names, in the order written.
    pub host_redirects: Vec<(String, String)>,
    /// Response headers by address (`/sdk/voice-worklets/[...rest]` → CORS `*`, a year's cache): (address in file-route syntax,
    /// its headers as written), in the order written. The Worker and `bloom dev web` add them to each file of the build served at a
    /// matching address with a 2xx or a 304 (never a page), the less specific route's first ([`WebSettings::headers_at`]).
    pub headers: Vec<(String, Vec<(String, String)>)>,
}

impl WebSettings {
    /// The headers of `web.headers` for the answer at `path` (a decoded path, `/sdk/voice-worklets/a.js`): every route that matches
    /// it, the less specific first so a more specific one's value of the same header replaces it (the written order among
    /// equals), each name once, as the last route that wrote it says.
    pub fn headers_at(&self, path: &str) -> Vec<(String, String)> {
        let mut matching: Vec<usize> =
            (0..self.headers.len()).filter(|&at| address_matches(&self.headers[at].0, path)).collect();
        matching.sort_by_key(|&at| (address_specificity(&self.headers[at].0), at));
        let mut out: Vec<(String, String)> = Vec::new();
        for headers in matching.into_iter().map(|at| &self.headers[at].1) {
            for (name, value) in headers {
                out.retain(|(seen, _)| !seen.eq_ignore_ascii_case(name));
                out.push((name.clone(), value.clone()));
            }
        }
        out
    }
}

/// Whether `path` (decoded, a trailing slash the same address) is an address of `pattern`, in file-route syntax: a fixed segment
/// itself, `[id]` one segment, `[...rest]` one or more, as the Worker's `redirectRule` reads it.
pub fn address_matches(pattern: &str, path: &str) -> bool {
    let want: Vec<&str> = pattern.split('/').filter(|s| !s.is_empty()).collect();
    let have: Vec<&str> = path.split('/').filter(|s| !s.is_empty()).collect();
    for (at, segment) in want.iter().enumerate() {
        if segment.starts_with("[...") {
            return have.len() > at;
        }
        let Some(value) = have.get(at) else { return false };
        if !(segment.starts_with('[') || segment == value) {
            return false;
        }
    }
    have.len() == want.len()
}

/// How specific an address in file-route syntax is: its fixed segments, then its one-segment values (`[id]` before `[...rest]`).
fn address_specificity(address: &str) -> (usize, usize) {
    let segments: Vec<&str> = address.split('/').filter(|s| !s.is_empty()).collect();
    let values = segments.iter().filter(|s| s.starts_with('[')).count();
    let one = segments.iter().filter(|s| s.starts_with('[') && !s.starts_with("[...")).count();
    (segments.len() - values, one)
}

/// Headers `web.headers` may not set: the connection's own and the body's (the server writes them), a redirect's and a cookie
/// (a header file never signs anyone in or sends anyone away), and those `web.security` decides.
const OWNED_HEADERS: &[&str] = &[
    "connection",
    "keep-alive",
    "transfer-encoding",
    "content-length",
    "content-encoding",
    "content-type",
    "location",
    "set-cookie",
    "content-security-policy",
    "x-frame-options",
    "strict-transport-security",
    "x-content-type-options",
    "referrer-policy",
    "permissions-policy",
    "cross-origin-resource-policy",
];

/// Whether `host` is a host name `web.hostRedirects` takes: lowercase labels of letters, digits and `-`, at least two, no scheme,
/// port or path.
fn host_name(host: &str) -> bool {
    let labels: Vec<&str> = host.split('.').collect();
    labels.len() >= 2
        && labels.iter().all(|l| {
            !l.is_empty()
                && !l.starts_with('-')
                && !l.ends_with('-')
                && l.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
        })
}

/// `web.security`.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct WebSecurity {
    /// An origin that holds a sign-in (an identity provider): no referrer, no form posts, every powerful feature off and
    /// its files kept to itself (`Cross-Origin-Resource-Policy: same-origin`).
    pub sensitive: bool,
    /// The page compiles WebAssembly (an engine shipped as wasm, Allo's): `'wasm-unsafe-eval'` in `script-src`, which lets
    /// `WebAssembly.instantiate` run and never JavaScript's `eval`.
    pub web_assembly: bool,
    /// The page requires Trusted Types (`require-trusted-types-for 'script'`), and only the runtime's own policy
    /// (`trusted-types bloom-structured-data`, JSON-LD) may be made: a string never reaches an HTML or script sink.
    pub trusted_types: bool,
    /// Addresses other sites may frame (an embeddable post, `/embed/[id]`), in file-route syntax: their pages say
    /// `frame-ancestors *` and send no `X-Frame-Options`; every other page stays unframable.
    pub embeds: Vec<String>,
    /// The sources each directive adds to the page's own (`connect-src` → `https://api.example.com`), in
    /// [`SECURITY_SOURCES`]' order, only the directives written.
    pub sources: Vec<(String, Vec<String>)>,
    /// What the pages at some addresses change of all this (`/login` sensitive, `/authorize` reaching one more API), in
    /// file-route syntax (`/device`, `/p/[id]`, `/docs/[...rest]`), in the order written. The Worker takes the most specific
    /// route that matches an address (the most fixed segments, then the most one-segment values) over the app's settings.
    pub routes: Vec<(String, RouteSecurity)>,
}

/// A route of `web.security.routes`: what its pages change of the app's `web.security`. A flag written replaces the app's;
/// its sources are added to the app's, directive by directive, or are its pages' only ones (`appSources`).
#[derive(Debug, Clone, Default, PartialEq)]
pub struct RouteSecurity {
    pub sensitive: Option<bool>,
    pub web_assembly: Option<bool>,
    pub trusted_types: Option<bool>,
    /// As [`WebSecurity::sources`]: what each directive adds, only the directives written.
    pub sources: Vec<(String, Vec<String>)>,
    /// `appSources`: whether the app's sources apply to the route's pages too (`true`), or only the route's own and the page's
    /// (`false`). Unwritten, [`RouteSecurity::takes_app_sources`] decides.
    pub app_sources: Option<bool>,
}

impl RouteSecurity {
    /// Whether the route's pages take the app's sources as well as their own: as `appSources` says, else unless the route makes
    /// them sensitive in an app that is not (an identity provider's sign-in pages never reach the app's beacon or third parties).
    pub fn takes_app_sources(&self, app_sensitive: bool) -> bool {
        self.app_sources.unwrap_or(!(self.sensitive == Some(true) && !app_sensitive))
    }
}

/// Whether `source` is one a page may name in `web.security`: a scheme alone (`data:`, `blob:`, `https:`, `wss:`), or
/// `https://` / `wss://` (`http://` / `ws://` only for `localhost`) with a host (its first label may be `*`) and a port.
/// No keyword (`'unsafe-inline'`, `'unsafe-eval'`, a nonce): the Worker writes the page's own sources itself.
fn security_source(source: &str) -> Result<(), String> {
    if matches!(source, "data:" | "blob:" | "https:" | "wss:") {
        return Ok(());
    }
    if source.contains('\'') {
        return Err(format!(
            "`{source}` is a keyword: the Worker allows the page's own scripts by their hashes, and nothing else"
        ));
    }
    let (scheme, rest) = source.split_once("://").ok_or_else(|| format!("`{source}` is no source"))?;
    let (host, port) = match rest.rsplit_once(':') {
        Some((host, port)) => (host, Some(port)),
        None => (rest, None),
    };
    let local = host == "localhost" || host == "127.0.0.1";
    if !matches!(scheme, "https" | "wss") && !(local && matches!(scheme, "http" | "ws")) {
        return Err(format!("`{source}`: a source is `https://` or `wss://` (`http://` only for localhost)"));
    }
    let label_ok = |l: &str| {
        !l.is_empty() && l.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
    };
    let labels: Vec<&str> = host.split('.').collect();
    let host_ok =
        labels.iter().enumerate().all(|(at, l)| label_ok(l) || (at == 0 && *l == "*" && labels.len() > 2));
    let port_ok = port.is_none_or(|p| !p.is_empty() && p.len() <= 5 && p.chars().all(|c| c.is_ascii_digit()));
    if !host_ok || !port_ok {
        return Err(format!("`{source}`: a source is a scheme, a lowercase host and a port, with no path"));
    }
    Ok(())
}

/// `web.documents`.
#[derive(Debug, Clone, PartialEq)]
pub struct Documents {
    /// `https://api.mention.org`: a scheme and a host.
    pub origin: String,
    /// `mention.org`: the host whose pages are asked for; none is the request's own.
    pub host: Option<String>,
}

/// The `web` settings of a `bloom.json` (`source`); the default when it says none. An error is the first problem, in words.
pub fn web_settings(source: &str) -> Result<WebSettings, String> {
    let json = jsonc::parse(source).map_err(|e| e.message)?;
    let Some(value) = json.get("web") else { return Ok(WebSettings::default()) };
    let mut errors = Vec::new();
    let settings = web_settings_of(value, &mut errors);
    match errors.first() {
        Some(e) => Err(e.message.clone()),
        None => Ok(settings),
    }
}

/// The values of a route pattern written as the file routes are: `[id]` one segment, `[...rest]` the rest.
fn pattern_values(pattern: &str) -> Result<Vec<String>, String> {
    let mut values = Vec::new();
    let segments: Vec<&str> = pattern.trim_start_matches('/').split('/').collect();
    for (at, segment) in segments.iter().enumerate() {
        if let Some(inner) = segment.strip_prefix('[').and_then(|s| s.strip_suffix(']')) {
            let (rest, name) = match inner.strip_prefix("...") {
                Some(name) => (true, name),
                None => (false, inner),
            };
            if name.is_empty() || !name.chars().all(|c| c.is_ascii_alphanumeric() || c == '_') {
                return Err(format!("`{segment}` is not a value: write `[id]` or `[...rest]`"));
            }
            if rest && at + 1 != segments.len() {
                return Err(format!("`{segment}` takes the rest of the address: it is the last segment"));
            }
            values.push(name.to_string());
        } else if segment.contains('[') || segment.contains(']') {
            return Err(format!("`{segment}`: a value is a whole segment, `[id]`"));
        }
    }
    Ok(values)
}

fn web_settings_of(value: &Json, errors: &mut Vec<Diagnostic>) -> WebSettings {
    let mut settings = WebSettings::default();
    let Kind::Object(members) = &value.kind else {
        errors.push(
            error("B0811", value.span, "`web` is an object").label(format!("this is {}", value.describe())),
        );
        return settings;
    };
    unknown_keys(members, WEB_KEYS, "`web`", errors);
    if let Some(documents) = value.get("documents") {
        match &documents.kind {
            Kind::Object(fields) => {
                unknown_keys(fields, DOCUMENTS_KEYS, "`web.documents`", errors);
                let origin = match documents.get("origin") {
                    Some(o) => match o.as_str() {
                        Some(text)
                            if (text.starts_with("https://") || text.starts_with("http://"))
                                && !text.split_once("://").map_or("", |(_, h)| h).is_empty()
                                && !text.split_once("://").map_or("", |(_, h)| h).contains('/') =>
                        {
                            Some(text.to_string())
                        }
                        _ => {
                            errors.push(
                                error("B0811", o.span, "`web.documents.origin` is a scheme and a host")
                                    .label(format!("this is {}", o.describe()))
                                    .help("write `\"https://api.example.com\"`, with no path"),
                            );
                            None
                        }
                    },
                    None => {
                        errors.push(
                            error("B0812", documents.span, "`web.documents` has no `origin`")
                                .label("where each page's document is asked for")
                                .help("add `\"origin\": \"https://api.example.com\"`"),
                        );
                        None
                    }
                };
                let host = match documents.get("host") {
                    Some(h) => match h.as_str() {
                        Some(text)
                            if !text.is_empty()
                                && text.chars().all(|c| {
                                    c.is_ascii_lowercase() || c.is_ascii_digit() || ".-:".contains(c)
                                }) =>
                        {
                            Some(text.to_string())
                        }
                        _ => {
                            errors.push(
                                error("B0811", h.span, "`web.documents.host` is a host name")
                                    .label(format!("this is {}", h.describe()))
                                    .help("write `\"example.com\"`, lowercase, with no scheme"),
                            );
                            None
                        }
                    },
                    None => None,
                };
                if let Some(origin) = origin {
                    settings.documents = Some(Documents { origin, host });
                }
            }
            _ => errors.push(
                error("B0811", documents.span, "`web.documents` is an object")
                    .label(format!("this is {}", documents.describe()))
                    .help("write `{ \"origin\": \"https://api.example.com\", \"host\": \"example.com\" }`"),
            ),
        }
    }
    if let Some(redirects) = value.get("redirects") {
        match &redirects.kind {
            Kind::Object(entries) => {
                for (from, span, to) in entries {
                    let Some(target) = to.as_str() else {
                        errors.push(
                            error("B0811", to.span, format!("the redirect of `{from}` is an address"))
                                .label(format!("this is {}", to.describe())),
                        );
                        continue;
                    };
                    let problem = if !from.starts_with('/') {
                        Some("an address that moved starts with `/`".to_string())
                    } else if !(target.starts_with('/') || target.starts_with("https://")) {
                        Some(format!("`{target}` is where `{from}` is now: it starts with `/` or `https://`"))
                    } else {
                        match (pattern_values(from), pattern_values(target)) {
                            (Err(e), _) | (_, Err(e)) => Some(e),
                            (Ok(have), Ok(want)) => want
                                .iter()
                                .find(|v| !have.contains(v))
                                .map(|v| format!("`{target}` names `{v}`, which `{from}` has not")),
                        }
                    };
                    match problem {
                        Some(message) => errors.push(error("B0811", *span, message).label("this redirect")),
                        None => settings.redirects.push((from.clone(), target.to_string())),
                    }
                }
            }
            _ => errors.push(
                error("B0811", redirects.span, "`web.redirects` is an object of addresses")
                    .label(format!("this is {}", redirects.describe()))
                    .help("write `{ \"/old\": \"/new\", \"/post/[id]\": \"/p/[id]\" }`"),
            ),
        }
    }
    if let Some(hosts) = value.get("hostRedirects") {
        match &hosts.kind {
            Kind::Object(entries) => {
                for (from, span, to) in entries {
                    let Some(target) = to.as_str() else {
                        errors.push(
                            error(
                                "B0811",
                                to.span,
                                format!("the redirect of the host `{from}` is a host name"),
                            )
                            .label(format!("this is {}", to.describe()))
                            .help("write `{ \"www.example.com\": \"example.com\" }`"),
                        );
                        continue;
                    };
                    let problem = if !host_name(from) || !host_name(target) {
                        Some(format!(
                            "`{from}` → `{target}`: a host redirect names two host names, lowercase, with no scheme, port or path"
                        ))
                    } else if from == target {
                        Some(format!("`{from}` redirects to itself"))
                    } else if entries.iter().any(|(other, _, _)| other == target) {
                        Some(format!("`{target}` redirects too: `{from}` names the host it ends at"))
                    } else if settings.host_redirects.iter().any(|(other, _)| other == from) {
                        Some(format!("`{from}` is written twice"))
                    } else {
                        None
                    };
                    match problem {
                        Some(message) => errors.push(error("B0811", *span, message).label("this host")),
                        None => settings.host_redirects.push((from.clone(), target.to_string())),
                    }
                }
            }
            _ => errors.push(
                error("B0811", hosts.span, "`web.hostRedirects` is an object of host names")
                    .label(format!("this is {}", hosts.describe()))
                    .help("write `{ \"www.example.com\": \"example.com\" }`"),
            ),
        }
    }
    if let Some(headers) = value.get("headers") {
        match &headers.kind {
            Kind::Object(entries) => {
                for (address, span, fields) in entries {
                    let problem = if !address.starts_with('/') {
                        Some(format!("`{address}`: an address starts with `/`"))
                    } else if settings.headers.iter().any(|(other, _)| other == address) {
                        Some(format!("`{address}` is written twice"))
                    } else {
                        pattern_values(address).err()
                    };
                    if let Some(message) = problem {
                        errors.push(error("B0811", *span, message).label("this address"));
                        continue;
                    }
                    let Kind::Object(pairs) = &fields.kind else {
                        errors.push(
                            error("B0811", fields.span, format!("the headers of `{address}` are an object"))
                                .label(format!("this is {}", fields.describe()))
                                .help("write `{ \"Access-Control-Allow-Origin\": \"*\" }`"),
                        );
                        continue;
                    };
                    let mut said = Vec::new();
                    for (name, name_span, value) in pairs {
                        let problem = if name.is_empty()
                            || !name.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
                        {
                            Some(format!("`{name}` is no header name"))
                        } else if OWNED_HEADERS.contains(&name.to_ascii_lowercase().as_str()) {
                            Some(format!(
                                "`{name}` is not the app's to set: the server writes it, or `web.security` decides it"
                            ))
                        } else if said
                            .iter()
                            .any(|(other, _): &(String, String)| other.eq_ignore_ascii_case(name))
                        {
                            Some(format!("`{name}` is written twice"))
                        } else {
                            match value.as_str() {
                                Some(text)
                                    if !text.is_empty() && text.chars().all(|c| (' '..='~').contains(&c)) =>
                                {
                                    said.push((name.clone(), text.to_string()));
                                    None
                                }
                                _ => Some(format!(
                                    "the value of `{name}` is text on one line, printable ASCII"
                                )),
                            }
                        };
                        if let Some(message) = problem {
                            errors.push(error("B0811", *name_span, message).label("this header"));
                        }
                    }
                    settings.headers.push((address.clone(), said));
                }
            }
            _ => errors.push(
                error("B0811", headers.span, "`web.headers` is an object of addresses")
                    .label(format!("this is {}", headers.describe()))
                    .help("write `{ \"/sdk/[...rest]\": { \"Access-Control-Allow-Origin\": \"*\" } }`"),
            ),
        }
    }
    if let Some(not_found) = value.get("notFound") {
        match &not_found.kind {
            Kind::Array(items) => {
                for item in items {
                    let problem = match item.as_str() {
                        None => Some(format!("an address is a string, this is {}", item.describe())),
                        Some(address) if !address.starts_with('/') => {
                            Some("an address that is no page starts with `/`".to_string())
                        }
                        Some(address) => pattern_values(address).err(),
                    };
                    match problem {
                        Some(message) => {
                            errors.push(error("B0811", item.span, message).label("this address"))
                        }
                        None => settings.not_found.push(item.as_str().unwrap_or_default().to_string()),
                    }
                }
            }
            _ => errors.push(
                error("B0811", not_found.span, "`web.notFound` is a list of addresses")
                    .label(format!("this is {}", not_found.describe()))
                    .help("write `[\"/clips\", \"/clips/[id]/[index]\"]`"),
            ),
        }
    }
    if let Some(noindex) = value.get("noindex") {
        let paths = if let Kind::Object(fields) = &noindex.kind {
            unknown_keys(fields, &["paths", "follow"], "`web.noindex`", errors);
            if let Some(follow) = noindex.get("follow") {
                if let Kind::Bool(enabled) = follow.kind {
                    settings.noindex_nofollow = !enabled;
                } else {
                    errors.push(error("B0811", follow.span, "`web.noindex.follow` is true or false"));
                }
            }
            noindex.get("paths").unwrap_or(noindex)
        } else {
            noindex
        };
        match &paths.kind {
            Kind::Array(items) => {
                for item in items {
                    let problem = match item.as_str() {
                        None => Some(format!("an address is a string, this is {}", item.describe())),
                        Some(address) if !address.starts_with('/') => {
                            Some("an address kept out of search results starts with `/`".to_string())
                        }
                        Some(address) => pattern_values(address).err(),
                    };
                    match problem {
                        Some(message) => {
                            errors.push(error("B0811", item.span, message).label("this address"))
                        }
                        None => settings.noindex.push(item.as_str().unwrap_or_default().to_string()),
                    }
                }
            }
            _ => errors.push(
                error(
                    "B0811",
                    paths.span,
                    "`web.noindex` is a list of addresses or an object with a `paths` list of addresses",
                )
                .label(format!("this is {}", paths.describe()))
                .help("write `[\"/[...rest]\"]` (every page but `/`)"),
            ),
        }
    }
    if let Some(security) = value.get("security") {
        settings.security = web_security_of(security, errors);
    }
    if let Some(pages) = value.get("pages") {
        settings.pages = web_files(pages, false, errors);
    }
    if let Some(files) = value.get("staticDocuments") {
        if settings.documents.is_some() {
            errors.push(
                error(
                    "B0811",
                    files.span,
                    "`web.staticDocuments` and `web.documents` cannot both own the page",
                )
                .help("choose public files of the build or the document origin"),
            );
        }
        settings.static_documents = web_files(files, true, errors);
        for (address, _) in &settings.static_documents {
            if settings.pages.iter().any(|(page, _)| page == address) {
                errors.push(
                    error(
                        "B0811",
                        files.span,
                        format!("`{address}` is already a page of its own (`web.pages`)"),
                    )
                    .help("a static document adds to an app route"),
                );
            }
        }
    }
    settings
}

/// Files embedded into the Worker, indexed by a fixed address. A page of its own takes a
/// non-root address away from the app. A static document adds content to an app address, including /.
fn web_files(value: &Json, documents: bool, errors: &mut Vec<Diagnostic>) -> Vec<(String, String)> {
    let (key, kind, example, extension) = if documents {
        ("staticDocuments", "a JSON file", "web/home.json", ".json")
    } else {
        ("pages", "an HTML file", "web/bridge.html", ".html")
    };
    let mut files = Vec::new();
    let Kind::Object(entries) = &value.kind else {
        errors.push(
            error("B0811", value.span, format!("`web.{key}` is an object of addresses"))
                .label(format!("this is {}", value.describe()))
                .help(format!("write `{{ \"/bridge\": \"{example}\" }}`")),
        );
        return files;
    };
    for (address, span, file) in entries {
        let Some(path) = file.as_str() else {
            errors.push(
                error("B0811", file.span, format!("the page of `{address}` is {kind} of the package"))
                    .label(format!("this is {}", file.describe()))
                    .help(format!("write `\"{example}\"`")),
            );
            continue;
        };
        let problem = if !address.starts_with('/') || (!documents && address == "/") {
            let rule = if documents { "" } else { " and is not the whole site" };
            Some(format!("`{address}`: a page's address starts with `/`{rule}"))
        } else if address.contains(['[', ']'])
            || (address != "/" && address.split('/').skip(1).any(str::is_empty))
            || (documents
                && (address.contains(['?', '#', '\\', ':', '*'])
                    || address.split('/').any(|s| s == "." || s == "..")))
        {
            Some(format!("`{address}`: a page's address is fixed, with no values and no empty segment"))
        } else if files.iter().any(|(other, _)| other == address) {
            Some(format!("`{address}` is written twice"))
        } else if !path.ends_with(extension) {
            Some(format!("`{path}`: expected an `{extension}` file"))
        } else if path.contains('\\') || path.split('/').any(|s| s.is_empty() || s == "." || s == "..") {
            Some(format!("`{path}`: a file of the package, a path from its root (`{example}`)"))
        } else if path.starts_with("public/") {
            Some(format!(
                "`{path}`: `public/` is copied into the build as it is; put the file elsewhere (`{example}`)"
            ))
        } else {
            None
        };
        match problem {
            Some(message) => errors.push(error("B0811", *span, message).label("this page")),
            None => files.push((address.clone(), path.to_string())),
        }
    }
    files
}

/// `web.security`, or none after naming its first mistake.
fn web_security_of(value: &Json, errors: &mut Vec<Diagnostic>) -> Option<WebSecurity> {
    let Kind::Object(members) = &value.kind else {
        errors.push(
            error("B0811", value.span, "`web.security` is an object")
                .label(format!("this is {}", value.describe()))
                .help("write `{ \"connect\": [\"https://api.example.com\"] }`"),
        );
        return None;
    };
    unknown_keys(members, SECURITY_KEYS, "`web.security`", errors);
    let own = security_of(value, "web.security", errors);
    let mut security = WebSecurity {
        sensitive: own.sensitive.unwrap_or_default(),
        web_assembly: own.web_assembly.unwrap_or_default(),
        trusted_types: own.trusted_types.unwrap_or_default(),
        sources: own.sources,
        ..WebSecurity::default()
    };
    if let Some(embeds) = value.get("embeds") {
        match &embeds.kind {
            Kind::Array(items) => {
                for item in items {
                    let problem = match item.as_str() {
                        None => Some(format!("an address is a string, this is {}", item.describe())),
                        Some(address) if !address.starts_with('/') || address == "/" => Some(
                            "an embeddable address starts with `/` and is not the whole site".to_string(),
                        ),
                        Some(address) => pattern_values(address).err(),
                    };
                    match problem {
                        Some(message) => {
                            errors.push(error("B0811", item.span, message).label("this address"))
                        }
                        None => security.embeds.push(item.as_str().unwrap_or_default().to_string()),
                    }
                }
            }
            _ => errors.push(
                error("B0811", embeds.span, "`web.security.embeds` is a list of addresses")
                    .label(format!("this is {}", embeds.describe()))
                    .help("write `[\"/embed/[id]\"]`"),
            ),
        }
    }
    if let Some(routes) = value.get("routes") {
        match &routes.kind {
            Kind::Object(entries) => {
                for (address, span, settings) in entries {
                    let problem = if !address.starts_with('/') {
                        Some(format!("`{address}`: a route's address starts with `/`"))
                    } else if security.routes.iter().any(|(other, _)| other == address) {
                        Some(format!("`{address}` is written twice"))
                    } else {
                        pattern_values(address).err()
                    };
                    if let Some(message) = problem {
                        errors.push(
                            error("B0811", *span, message).label("this route").help(
                                "write it as the file routes are: `/login`, `/p/[id]`, `/docs/[...rest]`",
                            ),
                        );
                        continue;
                    }
                    let what = format!("web.security.routes[\"{address}\"]");
                    let Kind::Object(fields) = &settings.kind else {
                        errors.push(
                            error("B0811", settings.span, format!("`{what}` is an object"))
                                .label(format!("this is {}", settings.describe()))
                                .help("write `{ \"sensitive\": true, \"connect\": [\"https://api.example.com\"] }`"),
                        );
                        continue;
                    };
                    unknown_keys(fields, ROUTE_SECURITY_KEYS, &format!("`{what}`"), errors);
                    let mut route = security_of(settings, &what, errors);
                    if let Some(flag) = settings.get("appSources") {
                        match flag.kind {
                            Kind::Bool(on) => route.app_sources = Some(on),
                            _ => errors.push(
                                error("B0811", flag.span, format!("`{what}.appSources` is true or false"))
                                    .label(format!("this is {}", flag.describe())),
                            ),
                        }
                    }
                    security.routes.push((address.clone(), route));
                }
            }
            _ => errors.push(
                error("B0811", routes.span, "`web.security.routes` is an object of addresses")
                    .label(format!("this is {}", routes.describe()))
                    .help("write `{ \"/login\": { \"sensitive\": true } }`"),
            ),
        }
    }
    Some(security)
}

/// The flags and the sources of `value` (`web.security`, or one of its routes, named `what`): each flag written, the
/// sources of each directive written ([`SECURITY_SOURCES`]' order, each once).
fn security_of(value: &Json, what: &str, errors: &mut Vec<Diagnostic>) -> RouteSecurity {
    let mut security = RouteSecurity::default();
    for (key, slot) in [
        ("sensitive", &mut security.sensitive),
        ("webAssembly", &mut security.web_assembly),
        ("trustedTypes", &mut security.trusted_types),
    ] {
        if let Some(flag) = value.get(key) {
            match flag.kind {
                Kind::Bool(on) => *slot = Some(on),
                _ => errors.push(
                    error("B0811", flag.span, format!("`{what}.{key}` is true or false"))
                        .label(format!("this is {}", flag.describe())),
                ),
            }
        }
    }
    for (key, directive) in SECURITY_SOURCES {
        let Some(list) = value.get(key) else { continue };
        let Kind::Array(items) = &list.kind else {
            errors.push(
                error("B0811", list.span, format!("`{what}.{key}` is a list of sources"))
                    .label(format!("this is {}", list.describe()))
                    .help("write `[\"https://api.example.com\"]`"),
            );
            continue;
        };
        let mut sources = Vec::new();
        for item in items {
            match item.as_str().map(|s| (s, security_source(s))) {
                Some((source, Ok(()))) => {
                    if !sources.iter().any(|s| s == source) {
                        sources.push(source.to_string());
                    }
                }
                Some((_, Err(message))) => {
                    errors.push(error("B0811", item.span, message).label("this source"))
                }
                None => errors.push(
                    error("B0811", item.span, format!("a source is a string, this is {}", item.describe()))
                        .label("this source"),
                ),
            }
        }
        if !sources.is_empty() {
            security.sources.push((directive.to_string(), sources));
        }
    }
    security
}

#[cfg(test)]
mod web_tests {
    use super::*;

    #[test]
    fn web_says_the_document_origin_and_the_redirects() {
        let settings = web_settings(
            r#"{ "name": "Shop", "web": { "documents": { "origin": "https://api.shop.example", "host": "shop.example" },
                 "redirects": { "/post/[id]": "/p/[id]", "/docs/[...rest]": "https://docs.shop.example/[rest]" } } }"#,
        )
        .unwrap();
        assert_eq!(
            settings.documents,
            Some(Documents { origin: "https://api.shop.example".into(), host: Some("shop.example".into()) })
        );
        assert_eq!(settings.redirects[0], ("/post/[id]".into(), "/p/[id]".into()));
        let settings =
            web_settings(r#"{ "web": { "notFound": ["/clips", "/clips/[id]/[index]"] } }"#).unwrap();
        assert_eq!(settings.not_found, vec!["/clips".to_string(), "/clips/[id]/[index]".to_string()]);
        assert_eq!(web_settings(r#"{ "name": "Shop" }"#).unwrap(), WebSettings::default());
    }

    #[test]
    fn web_noindex_names_the_pages_kept_out_of_search_results() {
        let settings = web_settings(r#"{ "web": { "noindex": ["/[...rest]", "/c/[id]"] } }"#).unwrap();
        assert_eq!(settings.noindex, vec!["/[...rest]".to_string(), "/c/[id]".to_string()]);
        let said = |json: &str| web_settings(json).unwrap_err();
        assert!(said(r#"{ "web": { "noindex": ["sent"] } }"#).contains("starts with `/`"));
        assert!(said(r#"{ "web": { "noindex": [1] } }"#).contains("an address is a string"));
        assert!(said(r#"{ "web": { "noindex": "/[...rest]" } }"#).contains("list of addresses"));
        assert!(web_settings(r#"{ "name": "Shop" }"#).unwrap().noindex.is_empty());
        assert!(!settings.noindex_nofollow);
        let private = web_settings(
            r#"{ "web": { "noindex": { "paths": ["/saved", "/saved/[...rest]"], "follow": false } } }"#,
        )
        .unwrap();
        assert!(private.noindex_nofollow);
        assert_eq!(private.noindex, ["/saved", "/saved/[...rest]"]);
        assert!(!web_settings(r#"{"web":{"noindex":{"paths":["/"]}}}"#).unwrap().noindex_nofollow);
        assert!(said(r#"{"web":{"noindex":{"follow":false}}}"#).contains("paths"));
        assert!(said(r#"{"web":{"noindex":{"paths":["/"], "follow":"false"}}}"#).contains("true or false"));
        assert!(said(r#"{"web":{"noindex":{"paths":["/"], "folow":false}}}"#).contains("folow"));
    }

    #[test]
    fn web_host_redirects_send_a_whole_host_to_another() {
        let settings =
            web_settings(r#"{ "web": { "hostRedirects": { "www.gemies.ai": "gemies.ai" } } }"#).unwrap();
        assert_eq!(settings.host_redirects, vec![("www.gemies.ai".to_string(), "gemies.ai".to_string())]);
        let said = |json: &str| web_settings(json).unwrap_err();
        assert!(
            said(r#"{ "web": { "hostRedirects": { "https://www.a.com": "a.com" } } }"#)
                .contains("two host names")
        );
        assert!(
            said(r#"{ "web": { "hostRedirects": { "www.a.com": "a.com/home" } } }"#)
                .contains("two host names")
        );
        assert!(
            said(r#"{ "web": { "hostRedirects": { "WWW.a.com": "a.com" } } }"#).contains("two host names")
        );
        assert!(said(r#"{ "web": { "hostRedirects": { "a.com": "a.com" } } }"#).contains("to itself"));
        assert!(
            said(r#"{ "web": { "hostRedirects": { "www.a.com": "b.a.com", "b.a.com": "a.com" } } }"#)
                .contains("redirects too")
        );
        assert!(said(r#"{ "web": { "hostRedirects": { "www.a.com": 1 } } }"#).contains("is a host name"));
        assert!(said(r#"{ "web": { "hostRedirects": ["www.a.com"] } }"#).contains("object of host names"));
    }

    #[test]
    fn web_headers_are_added_at_their_addresses_the_most_specific_last() {
        let settings = web_settings(
            r#"{ "web": { "headers": {
                 "/sdk/voice-worklets/[...rest]": { "Cache-Control": "public, max-age=31536000, immutable" },
                 "/sdk/[...rest]": { "Access-Control-Allow-Origin": "*", "Cache-Control": "no-cache" },
                 "/p/[id]": { "X-Robots-Tag": "noindex" } } } }"#,
        )
        .unwrap();
        assert_eq!(settings.headers.len(), 3);
        assert_eq!(
            settings.headers_at("/sdk/voice-worklets/0123456789abcdef.js"),
            vec![
                ("Access-Control-Allow-Origin".to_string(), "*".to_string()),
                ("Cache-Control".to_string(), "public, max-age=31536000, immutable".to_string()),
            ]
        );
        assert_eq!(
            settings.headers_at("/sdk/other.js"),
            vec![
                ("Access-Control-Allow-Origin".to_string(), "*".to_string()),
                ("Cache-Control".to_string(), "no-cache".to_string()),
            ]
        );
        assert_eq!(settings.headers_at("/p/1/"), vec![("X-Robots-Tag".to_string(), "noindex".to_string())]);
        assert!(settings.headers_at("/sdk").is_empty(), "a catch-all takes one segment or more");
        assert!(settings.headers_at("/p/1/likes").is_empty());
        assert!(settings.headers_at("/").is_empty());
        let said = |json: &str| web_settings(json).unwrap_err();
        assert!(
            said(r#"{ "web": { "headers": { "sdk/[...rest]": { "A": "b" } } } }"#)
                .contains("starts with `/`")
        );
        assert!(said(r#"{ "web": { "headers": { "/a[b]": { "A": "b" } } } }"#).contains("whole segment"));
        assert!(said(r#"{ "web": { "headers": { "/a": "b" } } }"#).contains("are an object"));
        assert!(
            said(r#"{ "web": { "headers": { "/a": { "Set-Cookie": "x=1" } } } }"#).contains("not the app's")
        );
        assert!(
            said(r#"{ "web": { "headers": { "/a": { "content-security-policy": "x" } } } }"#)
                .contains("not the app's")
        );
        assert!(said(r#"{ "web": { "headers": { "/a": { "X Y": "1" } } } }"#).contains("no header name"));
        assert!(said(r#"{ "web": { "headers": { "/a": { "X-A": "1\n2" } } } }"#).contains("one line"));
        assert!(
            said(r#"{ "web": { "headers": { "/a": { "X-A": "1", "x-a": "2" } } } }"#)
                .contains("written twice")
        );
        assert!(said(r#"{ "web": { "headers": ["/a"] } }"#).contains("object of addresses"));
    }

    #[test]
    fn an_address_matches_as_the_worker_reads_it() {
        assert!(address_matches("/", "/"));
        assert!(address_matches("/", ""));
        assert!(!address_matches("/", "/a"));
        assert!(address_matches("/a/[id]", "/a/1"));
        assert!(address_matches("/a/[id]", "/a/1/"));
        assert!(!address_matches("/a/[id]", "/a"));
        assert!(address_matches("/a/[...rest]", "/a/b/c"));
        assert!(!address_matches("/a/[...rest]", "/a"));
        assert!(!address_matches("/a/[...rest]", "/ab/c"));
    }

    #[test]
    fn web_security_says_the_sources_beyond_the_page() {
        let said_of = |json: &str| web_settings(json).unwrap_err();
        let settings = web_settings(
            r#"{ "web": { "security": { "sensitive": true,
                 "connect": ["https://api.oxy.so", "wss://api.oxy.so", "https://api.oxy.so"],
                 "images": ["data:", "https://*.oxy.so"], "fonts": [] } } }"#,
        )
        .unwrap();
        assert_eq!(
            settings.security,
            Some(WebSecurity {
                sensitive: true,
                sources: vec![
                    ("connect-src".into(), vec!["https://api.oxy.so".into(), "wss://api.oxy.so".into()]),
                    ("img-src".into(), vec!["data:".into(), "https://*.oxy.so".into()]),
                ],
                ..WebSecurity::default()
            })
        );
        let wasm = web_settings(
            r#"{ "web": { "security": { "webAssembly": true, "trustedTypes": true, "embeds": ["/embed/[id]"] } } }"#,
        )
        .unwrap()
        .security
        .unwrap();
        assert!(wasm.web_assembly && wasm.trusted_types);
        assert_eq!(wasm.embeds, vec!["/embed/[id]".to_string()]);
        assert!(said_of(r#"{ "web": { "security": { "webAssembly": "yes" } } }"#).contains("true or false"));
        assert!(said_of(r#"{ "web": { "security": { "embeds": ["/"] } } }"#).contains("not the whole site"));
        assert!(said_of(r#"{ "web": { "security": { "embeds": ["embed"] } } }"#).contains("starts with `/`"));
        assert_eq!(web_settings(r#"{ "web": {} }"#).unwrap().security, None);
        let said = |json: &str| web_settings(json).unwrap_err();
        assert!(
            said(r#"{ "web": { "security": { "scripts": ["'unsafe-eval'"] } } }"#).contains("is a keyword")
        );
        assert!(
            said(r#"{ "web": { "security": { "connect": ["http://api.oxy.so"] } } }"#)
                .contains("`https://` or `wss://`")
        );
        assert!(
            said(r#"{ "web": { "security": { "connect": ["https://api.oxy.so/v1"] } } }"#)
                .contains("with no path")
        );
        assert!(
            said(r#"{ "web": { "security": { "connect": ["https://a.b; script-src *"] } } }"#)
                .contains("with no path")
        );
        assert!(
            said(r#"{ "web": { "security": { "images": ["https://*.so"] } } }"#).contains("with no path")
        );
        assert!(said(r#"{ "web": { "security": { "sensitive": "yes" } } }"#).contains("true or false"));
        assert!(said(r#"{ "web": { "security": { "style": [] } } }"#).contains("has no key \"style\""));
        assert!(web_settings(r#"{ "web": { "security": { "connect": ["http://localhost:4100", "ws://localhost:4100"] } } }"#).is_ok());
    }

    #[test]
    fn web_security_routes_change_the_apps_settings_at_their_addresses() {
        let security = web_settings(
            r#"{ "web": { "security": { "connect": ["https://api.oxy.so"],
                 "routes": {
                   "/login": { "sensitive": true },
                   "/authorize": { "sensitive": true, "connect": ["https://auth.example.com", "https://auth.example.com"] },
                   "/devices/[id]": { "webAssembly": false },
                   "/docs/[...rest]": {}
                 } } } }"#,
        )
        .unwrap()
        .security
        .unwrap();
        assert_eq!(security.sources, vec![("connect-src".into(), vec!["https://api.oxy.so".into()])]);
        assert_eq!(
            security.routes,
            vec![
                ("/login".into(), RouteSecurity { sensitive: Some(true), ..RouteSecurity::default() }),
                (
                    "/authorize".into(),
                    RouteSecurity {
                        sensitive: Some(true),
                        sources: vec![("connect-src".into(), vec!["https://auth.example.com".into()])],
                        ..RouteSecurity::default()
                    }
                ),
                (
                    "/devices/[id]".into(),
                    RouteSecurity { web_assembly: Some(false), ..RouteSecurity::default() }
                ),
                ("/docs/[...rest]".into(), RouteSecurity::default()),
            ]
        );
        let said = |json: &str| web_settings(json).unwrap_err();
        assert!(
            said(r#"{ "web": { "security": { "routes": ["/login"] } } }"#).contains("an object of addresses")
        );
        assert!(
            said(r#"{ "web": { "security": { "routes": { "login": {} } } } }"#).contains("starts with `/`")
        );
        assert!(
            said(r#"{ "web": { "security": { "routes": { "/a/[...r]/b": {} } } } }"#)
                .contains("the last segment")
        );
        assert!(
            said(r#"{ "web": { "security": { "routes": { "/login": true } } } }"#)
                .contains("`web.security.routes[\"/login\"]` is an object")
        );
        assert!(
            said(r#"{ "web": { "security": { "routes": { "/login": { "sensitive": "yes" } } } } }"#)
                .contains("`web.security.routes[\"/login\"].sensitive` is true or false")
        );
        assert!(
            said(r#"{ "web": { "security": { "routes": { "/login": { "embeds": [] } } } } }"#)
                .contains("has no key \"embeds\"")
        );
        assert!(
            said(r#"{ "web": { "security": { "routes": { "/login": { "connect": ["'self'"] } } } } }"#)
                .contains("is a keyword")
        );
        assert!(
            said(r#"{ "web": { "security": { "routes": { "/login": {}, "/login": {} } } } }"#)
                .contains("written twice")
        );
    }

    #[test]
    fn web_static_documents_are_fixed_addresses_of_the_app_including_root() {
        let settings = web_settings(
            r#"{ "web": { "staticDocuments": { "/": "web/home.json", "/about": "web/about.json" } } }"#,
        )
        .unwrap();
        assert_eq!(
            settings.static_documents,
            [("/".into(), "web/home.json".into()), ("/about".into(), "web/about.json".into())]
        );
        assert!(WebSettings::default().static_documents.is_empty());
        let said = |text| web_settings(text).unwrap_err();
        for bad in ["about", "/p/[id]", "/p/:id", "/a/", "/../about", "/abc?x=1", "/a//b"] {
            assert!(
                web_settings(&format!(r#"{{"web":{{"staticDocuments":{{"{bad}":"a.json"}}}}}}"#)).is_err(),
                "{bad}"
            );
        }
        for bad in ["../other.json", "/root.json", "public/a.json", "web/a.html"] {
            assert!(
                web_settings(&format!(r#"{{"web":{{"staticDocuments":{{"/":"{bad}"}}}}}}"#)).is_err(),
                "{bad}"
            );
        }
        assert!(said(r#"{"web":{"staticDocuments":[]}}"#).contains("an object of addresses"));
        assert!(said(r#"{"web":{"staticDocuments":{"/":1}}}"#).contains("a JSON file"));
        assert!(said(r#"{"web":{"staticDocuments":{"/":"a.json","/":"b.json"}}}"#).contains("written twice"));
        assert!(
            said(r#"{"web":{"staticDocuments":{"/a":"a.json"},"pages":{"/a":"a.html"}}}"#)
                .contains("already a page")
        );
        assert!(
            said(
                r#"{"web":{"staticDocuments":{"/":"a.json"},"documents":{"origin":"https://example.org"}}}"#
            )
            .contains("cannot both own")
        );
    }

    #[test]
    fn web_pages_are_html_files_of_the_package_at_fixed_addresses() {
        let settings = web_settings(
            r#"{ "web": { "pages": { "/bridge": "web/bridge.html", "/mcp/link": "web/mcp/link.html" } } }"#,
        )
        .unwrap();
        assert_eq!(
            settings.pages,
            vec![
                ("/bridge".to_string(), "web/bridge.html".to_string()),
                ("/mcp/link".to_string(), "web/mcp/link.html".to_string())
            ]
        );
        let said = |json: &str| web_settings(json).unwrap_err();
        assert!(said(r#"{ "web": { "pages": ["/bridge"] } }"#).contains("an object of addresses"));
        assert!(said(r#"{ "web": { "pages": { "/bridge": 1 } } }"#).contains("an HTML file of the package"));
        assert!(said(r#"{ "web": { "pages": { "bridge": "web/b.html" } } }"#).contains("starts with `/`"));
        assert!(said(r#"{ "web": { "pages": { "/": "web/b.html" } } }"#).contains("not the whole site"));
        assert!(said(r#"{ "web": { "pages": { "/b/[id]": "web/b.html" } } }"#).contains("is fixed"));
        assert!(said(r#"{ "web": { "pages": { "/b//c": "web/b.html" } } }"#).contains("is fixed"));
        assert!(said(r#"{ "web": { "pages": { "/b": "web/b.ts" } } }"#).contains("an `.html` file"));
        assert!(said(r#"{ "web": { "pages": { "/b": "../b.html" } } }"#).contains("a path from its root"));
        assert!(said(r#"{ "web": { "pages": { "/b": "/web/b.html" } } }"#).contains("a path from its root"));
        assert!(
            said(r#"{ "web": { "pages": { "/b": "public/b.html" } } }"#)
                .contains("copied into the build as it is")
        );
        assert!(
            said(r#"{ "web": { "pages": { "/b": "a.html", "/b": "c.html" } } }"#).contains("written twice")
        );
    }

    #[test]
    fn a_route_takes_the_apps_sources_unless_it_turns_sensitive_on_or_says_so() {
        let security = web_settings(
            r#"{ "web": { "security": { "connect": ["https://beacon.example.com"],
                 "routes": {
                   "/login": { "sensitive": true, "connect": ["https://api.oxy.so"] },
                   "/authorize": { "sensitive": true, "appSources": true },
                   "/embed/[id]": { "appSources": false, "images": ["https://cdn.example.com"] },
                   "/help": {}
                 } } } }"#,
        )
        .unwrap()
        .security
        .unwrap();
        let route = |address: &str| security.routes.iter().find(|(a, _)| a == address).unwrap().1.clone();
        assert_eq!(route("/login").app_sources, None);
        assert!(!route("/login").takes_app_sources(false));
        // In an app that is sensitive already, a sensitive route keeps the app's sources (they were chosen for sensitive pages).
        assert!(route("/login").takes_app_sources(true));
        assert!(route("/authorize").takes_app_sources(false));
        assert!(!route("/embed/[id]").takes_app_sources(false));
        assert!(route("/help").takes_app_sources(false));
        assert!(
            web_settings(r#"{ "web": { "security": { "routes": { "/login": { "appSources": "no" } } } } }"#)
                .unwrap_err()
                .contains("`web.security.routes[\"/login\"].appSources` is true or false")
        );
        assert!(
            web_settings(r#"{ "web": { "security": { "appSources": false } } }"#)
                .unwrap_err()
                .contains("has no key \"appSources\"")
        );
    }

    #[test]
    fn a_mistake_in_web_is_named() {
        let said = |json: &str| web_settings(json).unwrap_err();
        assert!(
            said(r#"{ "web": { "documents": { "origin": "https://api.shop.example/v1" } } }"#)
                .contains("a scheme and a host")
        );
        assert!(said(r#"{ "web": { "documents": {} } }"#).contains("has no `origin`"));
        assert!(said(r#"{ "web": { "redirects": { "/a": "/p/[id]" } } }"#).contains("names `id`"));
        assert!(said(r#"{ "web": { "redirects": { "/a/[...r]/b": "/" } } }"#).contains("the last segment"));
        assert!(said(r#"{ "web": { "redirect": {} } }"#).contains("has no key \"redirect\""));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_schema_names_every_key_the_manifest_takes() {
        let schema = include_str!("../../../schema/bloom.schema.json");
        for key in package::APP_LABELS
            .iter()
            .chain(TOP_KEYS)
            .chain(DEPENDENCY_KEYS)
            .chain(MODULE_KEYS)
            .chain(&["platforms"])
        {
            assert!(schema.contains(&format!("\"{key}\": {{")), "the schema has no `{key}`");
        }
    }

    #[test]
    fn folder_names_are_module_names() {
        assert_eq!(module_name("feed"), "Feed");
        assert_eq!(module_name("post-card"), "PostCard");
        assert_eq!(module_name("post_card"), "PostCard");
        assert_eq!(module_name("Feed"), "Feed");
    }

    #[test]
    fn imports_are_module_imports_only() {
        let source = "import Feed\npublic import Mention.Posts\nimport { x } from \"./x\"\nimport lazy { Y } from \"./y\"\n#if os(android)\nimport OxyHost\n#endif\nlet a = 1\n";
        let found = module_imports(source);
        assert_eq!(
            found,
            vec![
                vec!["Feed".to_string()],
                vec!["Mention".into(), "Posts".into()],
                vec!["OxyHost".to_string()]
            ]
        );
    }
}
