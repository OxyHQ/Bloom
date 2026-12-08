//! bloomc's core: the `.bloom` language front end and its emitter.
//!
//! `.bloom` source is lexed and parsed ([`parse`]) into a lossless tree
//! ([`ast`], comments in [`ast::Comments`]), resolved and type-checked
//! ([`check`]), held to the chain rules the embedded language's pass holds
//! too (`bloom_language_compiler::rules`, fed from this tree by [`chains`]),
//! and emitted as typed TypeScript that calls the embedded language
//! (`@oxy.so/bloom-language`), with its static chains already hoisted, so the
//! embedded pass has nothing left to do on it ([`compile`]).

pub mod analysis;
pub mod ast;
mod available;
pub mod backend;
pub mod bindgen;
pub mod bloomui;
mod chains;
mod check;
mod codable;
mod composition;
pub mod conditions;
mod cow;
pub mod diagnostic;
pub mod dom_runtime;
mod emit;
mod extensions;
mod externs;
pub mod file_routes;
pub mod i18n;
#[path = "icons.generated.rs"]
pub mod icons;
pub mod jsonc;
pub mod layout;
mod lexer;
mod memo;
mod model;
pub mod modules;
pub mod native;
pub mod nested;
pub mod package;
mod parser;
pub mod portable_composer;
pub mod preset_pages;
pub mod refresh;
mod retired;
pub mod route;
mod routes;
mod sourcemap;
pub mod stdlib;
#[rustfmt::skip]
#[path = "swift_tokens.generated.rs"]
mod swift_tokens;
mod testing;
mod ts;
mod types;
mod ui;
mod validate;
mod visibility;

use std::collections::BTreeMap;
use std::path::PathBuf;

pub use analysis::{Analysis, Definition, DefinitionKind, DefinitionOrigin, MemberInfo, MemberKind};
pub use ast::{Comments, File as Ast, Span};
pub use conditions::Platform;
pub use diagnostic::{Diagnostic, Label, Severity};

/// The language's keywords (spec section 2), for editors and highlighters.
pub const KEYWORDS: &[&str] = lexer::KEYWORDS;
pub const CONTEXTUAL_KEYWORDS: &[&str] = lexer::CONTEXTUAL_KEYWORDS;

/// What a compile needs from its host. Small on purpose.
#[derive(Debug, Clone, Default)]
pub struct Options {
    /// The project root: where `paths` targets and `node_modules` are looked up.
    pub root: Option<PathBuf>,
    /// TypeScript `paths`: a pattern (`@/*`) to its targets (`packages/frontend/*`),
    /// relative to `root`.
    pub paths: BTreeMap<String, Vec<String>>,
    /// A development build: lists are frozen in dev (spec 4.1), and names are kept readable.
    pub dev: bool,
    /// The app's Expo Router folder (relative to `root`), whose files are the routes
    /// `navigate` is checked against (spec 9). Without it, `app/` or `src/app/` under
    /// `root`; without either, routes are not checked.
    pub app: Option<PathBuf>,
    /// The file is one of a directory module's (2.0): its `internal` names are exported for
    /// the module's other files. Off, a file is its own module.
    pub modules: bool,
    /// The package root (the directory with `Package.bloom`). Without it, the
    /// nearest one above the file; without one, the file is a 0.x file.
    pub package: Option<PathBuf>,
    /// The migration mode: app modules may import TS by path (`--allow-ts-imports`).
    pub allow_ts_imports: bool,
    /// The platform the build is for, what `#if os(web)` tests (spec 2.4): Metro's, Jest's,
    /// `bloom build`'s. Without it, [`check`] checks a file that tests `os(…)` for each
    /// platform, and [`compile`] reports B0112 there.
    pub platform: Option<Platform>,
    /// What `#if DEBUG` tests; without it, `dev`. [`check`] checks a file that tests it both ways.
    pub debug: Option<bool>,
    /// What a view's body draws through (ADR 0004): React (`@oxy.so/bloom-language`, the default)
    /// or the DOM directly (`bloom build web --renderer dom`). Only the views' lowering differs:
    /// a module with no view emits the same TypeScript under either.
    pub renderer: Renderer,
    /// The build is the native backend's (`bloom-native`, Kotlin + Compose): a target's
    /// `nativeExclude:` files are not its module's.
    pub native: bool,
    /// With the DOM renderer, inside a React app (the Metro adapter's per-module renderer, ADR
    /// 0004's migration): each exported view is exported as a React component that mounts it
    /// (`$reactView`, from `@oxy.so/bloom-language/dom/react`), so the module's TS importers do
    /// not change, and as its DOM function `View$dom`, which another DOM module's view calls
    /// (`$dom(View)`). Temporary, as the React host is.
    pub react_exports: bool,
    /// A `bloomc build --lib` module: the language's runtime pieces it uses that a library
    /// compiles in (`@Observable`'s store, [`LIBRARY_OBSERVABLE`]) are imported from their own
    /// file, which the library writes beside the standard library's, and never from a renderer's
    /// entry (`/core` is React's).
    pub library: bool,
    /// Development tools of a standalone DOM page (`bloom dev web`): each node a view draws knows its
    /// origin (`$devAt`), each view is a hot-swappable instance (`$devView`) and each `@State` a
    /// keyed cell the swap keeps (`$devState`). Never set by a build: a production page's output
    /// is the same with or without this field existing.
    pub devtools: Option<DevTools>,
}

/// What the development tools of a DOM page (`Options::devtools`) need to know of the build.
#[derive(Debug, Clone)]
pub struct DevTools {
    /// The directory a module's origin (`Sources/Shell/WelcomeHome.bloom:14:7`) is relative to:
    /// where the page's modules are mirrored, so an origin names the file as the page's modules do.
    pub root: PathBuf,
}

/// The specifier a library module (`Options::library`) imports `Observable` from: no package
/// export, only what `bloomc build --lib` rewrites to its own copy of the React-free store
/// (`src/dom/observable.ts`, `std/Bloom/language/observable.js`).
pub const LIBRARY_OBSERVABLE: &str = "@oxy.so/bloom-language/observable";

/// What a view's body draws through (ADR 0004, "The web without React").
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub enum Renderer {
    /// A view is a React component over the language's nodes (`@oxy.so/bloom-language`).
    #[default]
    React,
    /// A view is a function called once that builds the DOM, over signals: its state reads are
    /// bound where the body places them, so a write updates those nodes and nothing else.
    Dom,
}

impl Renderer {
    /// `react` or `dom`, as `--renderer` writes it.
    pub fn parse(text: &str) -> Option<Renderer> {
        match text {
            "react" => Some(Renderer::React),
            "dom" => Some(Renderer::Dom),
            _ => None,
        }
    }
}

/// A compiled `.bloom` module.
#[derive(Debug, Clone)]
pub struct Output {
    /// The TypeScript module (empty when there are errors).
    pub code: String,
    /// Source map (JSON, v3) from `code` back to the `.bloom` source.
    pub map: Option<String>,
    /// The text of `Name.d.bloom.ts`: what TypeScript importers see.
    pub dts: Option<String>,
    /// Errors: the module does not compile.
    pub diagnostics: Vec<Diagnostic>,
    /// Warnings: reported, and the module compiles.
    pub warnings: Vec<Diagnostic>,
    /// Every file the compile read (imported `.bloom` modules, TS declarations
    /// through re-exports, the `tsconfig.json` that resolved them): a cache key.
    pub dependencies: Vec<PathBuf>,
}

/// The types the checker found, by span (for hover), and its diagnostics.
#[derive(Debug, Clone, Default)]
pub struct Checked {
    /// Each expression's and binding's span with its type, as Bloom writes it.
    pub types: Vec<(Span, String)>,
    pub diagnostics: Vec<Diagnostic>,
    pub warnings: Vec<Diagnostic>,
    /// Every file the check read (see [`Output::dependencies`]).
    pub dependencies: Vec<PathBuf>,
}

/// Parses `source`: the tree, the comments and the syntax errors (rendered).
/// Parsing recovers at item, statement and closing-brace boundaries, so the
/// tree is complete even with errors (unreadable parts are `ExprKind::Error`).
/// The internal and private types of `source` that its `public` declarations name (B0108).
pub fn exposed_types(source: &str) -> Vec<String> {
    let (file, _, _) = parser::parse(source);
    visibility::exposed(&file, source)
}

/// Whether `token` is a token of the set `set` (`"300"` of `length`): what the checker accepts
/// for a string token, so `bloom migrate` writes only what checks (`.frame(maxHeight: "300")`).
pub fn is_token(set: &str, token: &str) -> bool {
    ui::token_set(set).is_some_and(|tokens| tokens.contains(&token))
}

/// A token's Swift name in token set `set` (`"2xl"` in `space` → `xxl`), from the generated
/// table: what `bloom migrate` writes for a string token (`.padding(.xxl)`).
pub fn swift_token_name(set: &str, token: &str) -> Option<&'static str> {
    swift_tokens::SWIFT_TOKENS
        .iter()
        .find(|(name, _)| *name == set)
        .and_then(|(_, pairs)| pairs.iter().find(|(_, t)| *t == token))
        .map(|(name, _)| *name)
}

/// Every Swift name of token set `set` and the token each compiles to (`(xxl, "2xl")`, the
/// aliases too: `leading` is `start`), in the set's order: what an editor offers after `.`.
pub fn swift_tokens(set: &str) -> &'static [(&'static str, &'static str)] {
    swift_tokens::SWIFT_TOKENS.iter().find(|(name, _)| *name == set).map_or(&[], |(_, pairs)| *pairs)
}

pub fn parse(source: &str, filename: &str) -> (Ast, Comments, Vec<Diagnostic>) {
    let (file, comments, mut diagnostics) = parser::parse(source);
    // The syntax errors; a 0.x form's deprecation (a warning) is the checker's to report.
    diagnostics.retain(|d| d.severity == Severity::Error);
    for diagnostic in &mut diagnostics {
        codable::anchor(diagnostic);
        diagnostic.render(source, filename);
    }
    (file, comments, diagnostics)
}

/// Parses and checks `source`, without emitting.
pub fn check(source: &str, filename: &str, options: &Options) -> Checked {
    let configurations = configurations(source, options);
    if configurations.len() > 1 {
        // Each platform's (and configuration's) build checked, its findings once each: a type
        // error in the Android branch is one whichever platform is being edited for.
        let mut all = Checked::default();
        for (i, options) in configurations.iter().enumerate() {
            let one = check(source, filename, options);
            if i == 0 {
                all.types = one.types;
            }
            for (into, from) in [(&mut all.diagnostics, one.diagnostics), (&mut all.warnings, one.warnings)] {
                for d in from {
                    if !into.iter().any(|e| e.code == d.code && e.span == d.span && e.message == d.message) {
                        into.push(d);
                    }
                }
            }
            for path in one.dependencies {
                if !all.dependencies.contains(&path) {
                    all.dependencies.push(path);
                }
            }
        }
        return all;
    }
    let Front { mut checked, mut errors, mut warnings, .. } = check_source(source, filename, options, true);
    for diagnostic in errors.iter_mut().chain(warnings.iter_mut()) {
        codable::anchor(diagnostic);
        diagnostic.render(source, filename);
    }
    let dependencies = std::mem::take(&mut checked.dependencies).into_iter().collect();
    Checked { types: checked.types(source), diagnostics: errors, warnings, dependencies }
}

/// The builds [`check`] checks `source` as: each platform when it tests `os(…)` and none is
/// named, each configuration when it tests `DEBUG` and none is set; else `options` itself.
fn configurations(source: &str, options: &Options) -> Vec<Options> {
    let usage = conditions::usage(source);
    let platforms: Vec<Option<Platform>> = match options.platform {
        None if usage.os => Platform::ALL.iter().copied().map(Some).collect(),
        platform => vec![platform],
    };
    let debugs: Vec<Option<bool>> = match options.debug {
        None if usage.debug => vec![Some(true), Some(false)],
        debug => vec![debug],
    };
    if platforms.len() * debugs.len() == 1 {
        return vec![options.clone()];
    }
    let mut out = Vec::new();
    for &platform in &platforms {
        for &debug in &debugs {
            out.push(Options { platform, debug, ..options.clone() });
        }
    }
    out
}

/// What a compile's `#if`s test (`crate::conditions`): `DEBUG` is `dev` unless set.
pub(crate) fn build_conditions(options: &Options) -> conditions::Conditions {
    conditions::Conditions { platform: options.platform, debug: Some(options.debug.unwrap_or(options.dev)) }
}

/// What an editor's reads (definitions, an outline) see when no platform is named: the web's
/// branches; [`check`]'s diagnostics are every platform's.
fn editor_conditions(options: &Options) -> conditions::Conditions {
    conditions::Conditions { platform: options.platform.or(Some(Platform::Web)), ..build_conditions(options) }
}

/// What other files see of the `.bloom` file `source`, as text (see [`check::interface`]):
/// its visible declarations' types and signatures, one per line, each starting with
/// `public` (other modules see it) or `internal` (only its own module's other files do).
/// A build that keys a file's importers on the lines they see rechecks them only when
/// those change: a body, a comment or a private item changes none.
pub fn interface(source: &str, filename: &str, options: &Options) -> String {
    let _conditions = conditions::enter(editor_conditions(options));
    ts::next_epoch();
    // Lowered as for a build (overloads mangled, `describe$0$count`, extensions and
    // compositions), so an overload added beside a declaration changes its importers' lines.
    let (mut file, _, _) = lowered(source);
    let resolution = modules::prepare(&mut file, source, filename, options);
    let module_options = for_module(&resolution, options);
    let options = module_options.as_ref().unwrap_or(options);
    let path = match resolution.in_module {
        true => modules::absolute(std::path::Path::new(filename)),
        false => PathBuf::from(filename),
    };
    check::interface(&file, source, &path, options)
}

/// Parses and checks `source` for an editor: its definitions and references,
/// scopes, members and expected types, with the diagnostics of [`check`].
pub fn analyze(source: &str, filename: &str, options: &Options) -> Analysis {
    let _conditions = conditions::enter(editor_conditions(options));
    ts::next_epoch();
    codable::reset();
    let t0 = std::time::Instant::now();
    let (mut file, syntax, lowering) = lowered(source);
    let t1 = std::time::Instant::now();
    let resolution = modules::prepare(&mut file, source, filename, options);
    let t2 = std::time::Instant::now();
    let module_options = for_module(&resolution, options);
    let options = module_options.as_ref().unwrap_or(options);
    // A module's file is read by its absolute path: its root is the build directory.
    let absolute = resolution.in_module.then(|| modules::absolute(std::path::Path::new(filename)));
    let at = absolute.as_ref().map(|p| p.to_string_lossy().into_owned());
    let at = at.as_deref().unwrap_or(filename);
    let (mut result, expected, path) = check::check_recording(&file, source, at, options);
    if std::env::var_os("BLOOM_PHASES").is_some() {
        let t3 = std::time::Instant::now();
        let ms = |a: std::time::Instant, b: std::time::Instant| (b - a).as_secs_f64() * 1e3;
        eprintln!(
            "analyze: parse+lower {:.1} prepare {:.1} check {:.1} ms",
            ms(t0, t1),
            ms(t1, t2),
            ms(t2, t3)
        );
    }
    result.diagnostics.extend(lowering);
    rules(&file, source, &mut result);
    let (mut errors, mut warnings) = merge(syntax, std::mem::take(&mut result.diagnostics));
    resolved(resolution, &mut errors, &mut warnings, &mut result.dependencies, options);
    for diagnostic in errors.iter_mut().chain(warnings.iter_mut()) {
        codable::anchor(diagnostic);
        diagnostic.render(source, filename);
    }
    let mut analysis = analysis::build(&file, source, &result, expected, &path, options);
    // The other platforms' and configurations' findings too (`check`), when it tests them.
    let configurations = configurations(source, options);
    if configurations.len() > 1 {
        drop(_conditions);
        let all = check(source, filename, options);
        for (into, from) in [(&mut errors, all.diagnostics), (&mut warnings, all.warnings)] {
            for d in from {
                if !into.iter().any(|e| e.code == d.code && e.span == d.span && e.message == d.message) {
                    into.push(d);
                }
            }
        }
    }
    analysis.diagnostics = errors;
    analysis.warnings = warnings;
    analysis.dependencies = std::mem::take(&mut result.dependencies).into_iter().collect();
    analysis
}

/// The files compiling `source` reads (see [`Output::dependencies`]), without emitting.
pub fn dependencies(source: &str, filename: &str, options: &Options) -> Vec<PathBuf> {
    check(source, filename, options).dependencies
}

/// Forgets what was read from `path` (a TS file or `tsconfig.json` an editor changed).
/// Files are also checked against the disk (modified time and length) once per compile.
pub fn invalidate(path: &std::path::Path) {
    ts::invalidate(path);
    check::forget(Some(path));
}

/// Forgets every TS summary this thread has read.
pub fn clear_caches() {
    ts::clear_caches();
    routes::clear();
    i18n::clear();
    modules::clear();
    check::forget(None);
}

/// Compiles one `.bloom` module to TypeScript.
/// Each function declared without `-> T` whose result the checker inferred (a hook's: `func
/// useIdentity() { … return { name, press } }`): the span of its name and the type as Bloom
/// text, `{ name: String, press: (() -> Void)? }`, which a tool writes back as `-> T` (Swift
/// requires it). A type no source can write (unsolved, unknown) is left out.
pub fn inferred_returns(source: &str, filename: &str, options: &Options) -> Vec<(Span, String)> {
    let front = check_source(source, filename, options, false);
    let mut out = Vec::new();
    for item in &front.file.items {
        let ast::ItemKind::Fn(f) = &item.kind else { continue };
        if f.ret.is_some() {
            continue;
        }
        let Some(ty) = front.checked.fn_rets.get(&f.span) else { continue };
        if matches!(ty, types::Ty::Unit) {
            continue;
        }
        if let Some(text) = check::bloom_type_text(ty, &front.checked.defs) {
            out.push((f.name.span, text));
        }
    }
    out
}

pub fn compile(source: &str, filename: &str, options: &Options) -> Output {
    let Front { file, mut checked, mut errors, mut warnings, at, options: module_options } =
        check_source(source, filename, options, false);
    let options = module_options.as_ref().unwrap_or(options);
    let dependencies = std::mem::take(&mut checked.dependencies).into_iter().collect();
    let mut output = Output {
        code: String::new(),
        map: None,
        dts: None,
        diagnostics: Vec::new(),
        warnings: Vec::new(),
        dependencies,
    };
    if errors.is_empty() {
        // An npm package's Bloom module is imported from the package's build (`@oxy.so/core/bloom`).
        let mut file = file;
        modules::npm_imports(&mut file, &at);
        let emitted = emit::emit(&file, &checked, source, &at, options);
        errors.extend(emitted.diagnostics);
        if errors.is_empty() {
            output.map = Some(emitted.map.to_json(filename, source, &emitted.code));
            output.code = emitted.code;
            output.dts = Some(emitted.dts);
        }
    }
    render_all(&mut errors, &mut warnings, source, filename);
    output.diagnostics = errors;
    output.warnings = warnings;
    output
}

/// A file parsed, lowered and checked, before any backend emits it: what [`compile`] emits
/// TypeScript from, [`check`] reports and [`backend::checked`] hands a native backend.
pub(crate) struct Front {
    pub file: Ast,
    pub checked: check::CheckResult,
    pub errors: Vec<Diagnostic>,
    pub warnings: Vec<Diagnostic>,
    /// The path the file is checked at (a module's file: its absolute path).
    pub at: String,
    /// The module's own options (its package's), when it is in one.
    pub options: Option<Options>,
}

/// The front end every backend shares: parse, lower, resolve the module, check, and the
/// file's rules. `spans`: keep every typed span (an analysis reads them; an emit does not).
pub(crate) fn check_source(source: &str, filename: &str, options: &Options, spans: bool) -> Front {
    let _conditions = conditions::enter(build_conditions(options));
    ts::next_epoch();
    codable::reset();
    let t0 = std::time::Instant::now();
    let (mut file, syntax, lowering) = lowered(source);
    let t1 = std::time::Instant::now();
    let mut resolution = modules::prepare(&mut file, source, filename, options);
    let t2 = std::time::Instant::now();
    let module_options = for_module(&resolution, options);
    let effective = module_options.as_ref().unwrap_or(options);
    // A module's file is read by its absolute path: its root is the build directory.
    let absolute = resolution.in_module.then(|| modules::absolute(std::path::Path::new(filename)));
    let at = absolute.as_ref().map_or_else(|| filename.to_string(), |p| p.to_string_lossy().into_owned());
    let mut checked = if spans {
        check::check(&file, source, &at, effective)
    } else {
        check::check_for_emit(&file, source, &at, effective)
    };
    if std::env::var_os("BLOOM_PHASES").is_some() {
        let t3 = std::time::Instant::now();
        let ms = |a: std::time::Instant, b: std::time::Instant| (b - a).as_secs_f64() * 1e3;
        eprintln!(
            "phases: parse+lower {:.1} prepare {:.1} check {:.1} ms",
            ms(t0, t1),
            ms(t1, t2),
            ms(t2, t3)
        );
    }
    checked.diagnostics.extend(lowering);
    checked.ui_forms = resolution.ui_forms.drain(..).collect();
    rules(&file, source, &mut checked);
    let (mut errors, mut warnings) = merge(syntax, std::mem::take(&mut checked.diagnostics));
    resolved(resolution, &mut errors, &mut warnings, &mut checked.dependencies, effective);
    Front { file, checked, errors, warnings, at, options: module_options }
}

/// Renders each diagnostic not yet rendered, at its Codable anchor.
pub(crate) fn render_all(
    errors: &mut [Diagnostic],
    warnings: &mut [Diagnostic],
    source: &str,
    filename: &str,
) {
    for diagnostic in errors.iter_mut().chain(warnings.iter_mut()) {
        if diagnostic.rendered.is_empty() {
            codable::anchor(diagnostic);
            diagnostic.render(source, filename);
        }
    }
}

/// `source` parsed, with its 2.0 type members lowered for the checker (`extensions`): its
/// syntax errors, and what lowering found (nested types', reported beside the checker's).
fn lowered(source: &str) -> (Ast, Vec<Diagnostic>, Vec<Diagnostic>) {
    let (mut file, _, syntax) = parser::parse(source);
    let lowering = extensions::lower(&mut file);
    memo::lower(&mut file);
    composition::lower(&mut file);
    (file, syntax, lowering)
}

/// The tree [`lowered`] checks, its type members kept in their bodies
/// (`backend::native_tree`'s `file`): the same lowerings but `lower_members`, so each member
/// expression keeps the id the checker typed.
pub(crate) fn lowered_in_place(source: &str) -> Ast {
    let (mut file, _, _) = parser::parse(source);
    extensions::lower_in_place(&mut file);
    memo::lower(&mut file);
    composition::lower(&mut file);
    file
}

/// The chain rules (glass, toolbars, labels, choices), once the module checks:
/// on a module with type errors they would be about what failed to resolve.
fn rules(file: &Ast, source: &str, result: &mut check::CheckResult) {
    result.diagnostics.extend(visibility::check(file, source));
    if result.diagnostics.iter().all(|d| d.severity != Severity::Error) {
        let found = chains::check(file, result);
        result.diagnostics.extend(found);
    }
}

/// A directory module's options: `internal` names exported for the module's
/// other files, and TS imports (binding modules, runtime packages) resolved in
/// the package's generated build directory once it is installed.
fn for_module(resolution: &modules::Resolution, options: &Options) -> Option<Options> {
    if !resolution.in_module {
        return None;
    }
    let build = resolution.reads.first().and_then(|m| m.parent()).map(|r| r.join(".bloom/build"));
    let root = build.filter(|b| b.join("node_modules").is_dir()).or_else(|| options.root.clone());
    Some(Options { modules: true, root, ..options.clone() })
}

/// The module resolution's findings beside the checker's: its errors, why a
/// name the checker could not find is not visible, and the files it read.
fn resolved(
    resolution: modules::Resolution,
    errors: &mut Vec<Diagnostic>,
    warnings: &mut Vec<Diagnostic>,
    dependencies: &mut std::collections::BTreeSet<PathBuf>,
    options: &Options,
) {
    let root = options
        .package
        .clone()
        .or_else(|| resolution.reads.first().and_then(|m| m.parent().map(PathBuf::from)));
    modules::explain(&resolution, errors, root.as_deref());
    for diagnostic in resolution.diagnostics.iter().cloned() {
        if diagnostic.severity == Severity::Error {
            errors.push(diagnostic)
        } else {
            warnings.push(diagnostic)
        }
    }
    if !resolution.diagnostics.is_empty() {
        errors.sort_by_key(|d| d.span.start);
    }
    // The test runtime has no declarations to read: its names are `Foreign` on purpose.
    warnings.retain(|w| !(w.code == "B0602" && w.message.contains(testing::RUNTIME)));
    dependencies.extend(resolution.reads.iter().cloned());
}

/// Syntax errors and the checker's findings, as errors and warnings. With a
/// syntax error the checker's errors are left out: they would be about the
/// parser's recovery, and one typo is one error.
fn merge(syntax: Vec<Diagnostic>, checked: Vec<Diagnostic>) -> (Vec<Diagnostic>, Vec<Diagnostic>) {
    let (syntax, deprecations): (Vec<_>, Vec<_>) =
        syntax.into_iter().partition(|d| d.severity == Severity::Error);
    let has_syntax = !syntax.is_empty();
    let (errors, mut warnings): (Vec<_>, Vec<_>) =
        checked.into_iter().partition(|d| d.severity == Severity::Error);
    warnings.splice(0..0, deprecations);
    if has_syntax { (syntax, warnings) } else { (errors, warnings) }
}

/// How many imported `.bloom` modules' signatures have been read so far (each read once while it
/// is unchanged, however many files import it): the performance gate's measure.
pub fn signature_reads() -> u64 {
    check::SIGNATURE_READS.load(std::sync::atomic::Ordering::Relaxed)
}
