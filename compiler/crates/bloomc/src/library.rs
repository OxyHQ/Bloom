//! `bloomc build <package> --out <dir> --lib`: a Bloom package as a plain npm library. Each
//! module is JavaScript (`X.js`, its types erased) beside its declarations (`X.d.ts`), the
//! standard library files it reaches are compiled in (`std/Bloom/`), and every relative
//! specifier names the `.js` file Node resolves: tsc and Node consume `out/` as any package,
//! with no Bloom plugin (ADR 0004 G2).

use std::collections::{BTreeMap, BTreeSet};
use std::path::{Path, PathBuf};
use std::time::Instant;

use crate::build::{BuildOptions, report};
use crate::files::{bloom_files, normalize};

/// Where the standard library's compiled files go in the output.
const STD_OUT: &str = "std/Bloom";

/// Where the modules of the packages a library depends on by `path:` go in the output, each package
/// under its name (`deps/OxyCore/Sources/OxyCore/Session.js`), unless it is also an npm package.
const DEPS_OUT: &str = "deps";

/// The files a library reaches outside its own directory: the standard library (its own cache, or a
/// dependency's), and the packages it depends on by `path:`.
struct Places {
    std_dir: PathBuf,
    /// Each `path:` dependency: its root, its name, and the npm package that ships it (`.package("OxyCore",
    /// path: "../core/bloom", npm: "@oxy.so/core")`), whose compiled entry (`@oxy.so/core/bloom`) is imported
    /// in place of its modules.
    deps: Vec<(PathBuf, String, Option<String>)>,
}

impl Places {
    fn of(dir: &Path, std_dir: PathBuf) -> Result<Places, String> {
        let mut deps = Vec::new();
        if let Ok(graph) = bloom_lang::modules::load(dir).as_ref() {
            let npm_of = |name: &str| {
                graph.manifest.dependencies.iter().find(|d| d.name == name).and_then(|d| d.npm.clone())
            };
            for package in bloom_lang::modules::dependency_packages(graph)? {
                let npm = npm_of(&package.name);
                deps.push((normalize(&bloom_lang::modules::absolute(&package.root)), package.name, npm));
            }
        }
        Ok(Places { std_dir, deps })
    }

    /// The dependency `file` is a module of: its root, name and npm package.
    fn dependency(&self, file: &Path) -> Option<&(PathBuf, String, Option<String>)> {
        self.deps.iter().find(|(root, _, _)| file.starts_with(root))
    }
}

/// `file`'s path under a standard library cache (`<any package>/.bloom/std/Bloom/<rel>`), the same
/// toolchain's files whichever package's cache it is.
fn std_relative(file: &Path) -> Option<PathBuf> {
    let parts: Vec<_> = file.components().collect();
    let at = parts.windows(3).position(|w| {
        w[0].as_os_str() == ".bloom" && w[1].as_os_str() == "std" && w[2].as_os_str() == "Bloom"
    })?;
    Some(parts[at + 3..].iter().collect())
}

/// The language's types as a library's declarations name them (`import type { Binding } from
/// "@oxy.so/bloom-language"` in a standard library `.d.ts`), declared as TS reads them.
const LANGUAGE_TYPES: &str =
    "// The language's types a Bloom library's declarations name (`@oxy.so/bloom-language`'s).
export type Binding<T> = readonly [value: T, set: (value: T) => void];
export type Child = unknown;
export type ComposedView = unknown;
export type IconComponent = unknown;
";

/// What `--lib` writes: JavaScript beside its declarations, or TypeScript (`--emit ts`) with the
/// same `.js` specifiers, for a package whose own tsc builds it (its CommonJS and ES builds).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Emit {
    Js,
    Ts,
}

pub fn build(dir: &Path, out: &Path, options: &BuildOptions, emit: Emit) -> Result<bool, String> {
    let started = Instant::now();
    // Normalized as each source is (`../Lib` from a sibling directory): a module's output path
    // is its path under the package's.
    let dir = normalize(&std::path::absolute(dir).map_err(|e| format!("{}: {e}", dir.display()))?);
    let out = normalize(&std::path::absolute(out).map_err(|e| format!("{}: {e}", out.display()))?);
    // The output is ES modules: a manifest already there that reads `.js` as CommonJS is refused
    // before anything is written.
    let manifest = out.join("package.json");
    if emit == Emit::Js && manifest.exists() {
        let text = std::fs::read_to_string(&manifest).map_err(|e| format!("{}: {e}", manifest.display()))?;
        let module = crate::json::parse(&text).is_ok_and(|m| m.get("type").as_str() == Some("module"));
        if !module {
            return Err(format!(
                "{}: the library's `.js` files are ES modules, and this manifest reads them as CommonJS: set `\"type\": \"module\"` in it, or build with `--emit ts` for the package's own tsc",
                manifest.display()
            ));
        }
    }
    // A library that says its platforms (`platforms` in its bloom.json) builds for those only.
    if let Some(platform) = options.platform
        && let Ok(graph) = bloom_lang::modules::load(&dir).as_ref()
    {
        let name = platform_name(platform);
        if !graph.manifest.builds_for(name) {
            return Err(format!(
                "{}: the package builds for {} (its platforms), not {name}",
                dir.display(),
                graph.manifest.platform_names()
            ));
        }
    }
    let std_dir = bloom_lang::stdlib::dir(&dir);
    let places = Places::of(&dir, std_dir.clone())?;
    let compile_options = bloom_lang::Options {
        root: Some(dir.clone()),
        platform: options.platform,
        dev: options.dev,
        library: true,
        ..bloom_lang::Options::default()
    };
    // The package's own modules, then each standard library file they reach.
    // Another platform's alternative (`X.native.bloom` in a web build) is not the library's, nor
    // is a test: a `*.test.bloom` file beside its module, or a test target's files.
    // Of a module's alternatives, the build takes one (`X.android.bloom`, else `X.native.bloom`,
    // else `X.bloom` on Android), as `resolve` and Metro pick them.
    let tests = test_files(&dir);
    let own: Vec<PathBuf> = bloom_files(std::slice::from_ref(&dir))?
        .into_iter()
        .filter(|p| !p.starts_with(&std_dir))
        .filter(|p| !tests.contains(&normalize(p)))
        .collect();
    let mut queue: Vec<PathBuf> = match options.platform {
        Some(platform) => bloom_lang::modules::for_platform(own, platform_name(platform)),
        None => own.into_iter().filter(|p| platform_of(p).is_none()).collect(),
    };
    if queue.is_empty() {
        return Err(format!("{}: no .bloom files", dir.display()));
    }
    // The language's string helpers (`@oxy.so/bloom-language/text`), compiled in: the library
    // needs no `@oxy.so/bloom-language`, which brings React's peers.
    let text_dir = out.join(STD_OUT).join("language");
    // `@Observable`'s store too (`Options::library`), which a renderer's entry would bring with
    // React (`/core`) or the DOM runtime (`/dom`).
    let language = bloom_lang::stdlib::LANGUAGE_TEXT.iter().chain([&bloom_lang::stdlib::LANGUAGE_OBSERVABLE]);
    for (name, source) in language {
        let target = text_dir.join(name.strip_suffix(".ts").unwrap_or(name));
        let mut map = |specifier: &str| js_extension(specifier);
        match emit {
            Emit::Js => {
                let js = bloom_language_compiler::strip_types_mapping(source, name, &mut map)?;
                write(&with_suffix(&target, ".js"), &js)?;
                write(&with_suffix(&target, ".d.ts"), &runtime_declarations(source, name, &mut map))?;
            }
            Emit::Ts => {
                let ts = bloom_language_compiler::strip::rewrite_typescript(source, name, &mut map)?;
                write(&with_suffix(&target, ".ts"), &ts)?;
            }
        }
    }
    // The language's types a standard library declaration names (`Binding`): the library's own
    // declarations of them, so a TS consumer needs no `@oxy.so/bloom-language` either.
    match emit {
        Emit::Js => {
            write(&text_dir.join("types.d.ts"), LANGUAGE_TYPES)?;
            write(&text_dir.join("types.js"), "export {};\n")?;
        }
        Emit::Ts => write(&text_dir.join("types.ts"), LANGUAGE_TYPES)?,
    }
    let mut seen: BTreeSet<PathBuf> = BTreeSet::new();
    let mut written: BTreeMap<PathBuf, ()> = BTreeMap::new();
    // Each `extern native` module's bridge, as its importer names it beside itself
    // (`modules/OxyPlatform/NativeOxyPlatformBridge`): the library's stub of it.
    let mut stubs: BTreeSet<PathBuf> = BTreeSet::new();
    let (mut errors, mut warnings, mut modules) = (0, 0, 0);
    while let Some(file) = queue.pop() {
        let file = normalize(&file);
        if !seen.insert(file.clone()) {
            continue;
        }
        let target = target_of(&file, &dir, &places, &out)?;
        let source = std::fs::read_to_string(&file).map_err(|e| format!("{}: {e}", file.display()))?;
        let (mut code, dts) = if file.extension().is_some_and(|e| e == "bloom") {
            let output = bloom_lang::compile(&source, &file.to_string_lossy(), &compile_options);
            report(&output.warnings);
            report(&output.diagnostics);
            warnings += output.warnings.len();
            errors += output.diagnostics.len();
            if !output.diagnostics.is_empty() {
                continue;
            }
            modules += 1;
            (output.code, output.dts)
        } else {
            // A standard library runtime file (`runtime.ts`): erased as it is, typed by its own
            // declarations where a module's names them (`declarations`).
            (source.clone(), None)
        };
        if file == std_dir.join("runtime.ts") {
            // The package's string catalogs, registered where `localize` reads them: what an app
            // build's entry does, here at the end of the library's own runtime.
            code.push_str(&catalogs(&dir)?);
        }
        // A package's `extern native` module (an Android or iOS module, `modules/<Name>/`): no React
        // Native links it in a TypeScript library, so its bridge is a stub that says so when called.
        if !file.starts_with(&std_dir) && source.contains("extern native") {
            for (name, text) in bloom_lang::native::library_bridges(&source) {
                let bridge = bloom_lang::native::bridge_file(&name);
                let stem = bridge.trim_end_matches(".ts");
                let at = target.parent().unwrap_or(&out).join(stem);
                let mut keep = |_: &str| None;
                match emit {
                    Emit::Ts => write(&with_suffix(&at, ".ts"), &text)?,
                    Emit::Js => {
                        let js = bloom_language_compiler::strip_types_mapping(&text, &bridge, &mut keep)?;
                        write(&with_suffix(&at, ".js"), &js)?;
                        write(&with_suffix(&at, ".d.ts"), &runtime_declarations(&text, &bridge, &mut keep))?;
                    }
                }
                stubs.insert(file.parent().unwrap_or(&dir).join(stem));
            }
        }
        let mut reached = Vec::new();
        let mut missing = Vec::new();
        // TypeScript keeps its type imports: the language's types are the library's own there.
        let ts = emit == Emit::Ts;
        let mut map = |specifier: &str| {
            mapped(
                specifier,
                &file,
                &dir,
                &places,
                &out,
                &target,
                options,
                &stubs,
                &mut reached,
                &mut missing,
                ts,
            )
        };
        if emit == Emit::Ts {
            // TypeScript as it is, its specifiers the output's (`./Session.js`): the package's
            // own tsc reads `./Session.ts` for it and writes the declarations.
            let ts = bloom_language_compiler::strip::rewrite_typescript(
                &code,
                &format!("{}.ts", target.display()),
                &mut map,
            )?;
            if let Some(missing) = missing.first() {
                return Err(format!("{}: {missing}", file.display()));
            }
            write(&with_suffix(&target, ".ts"), &ts)?;
            written.insert(target, ());
            queue.extend(reached);
            continue;
        }
        let js = bloom_language_compiler::strip_types_mapping(
            &code,
            &format!("{}.ts", target.display()),
            &mut map,
        )?;
        // What only the declarations name (a type's module) is compiled in too.
        let mut typed = Vec::new();
        let mut map = |specifier: &str| {
            mapped(
                specifier,
                &file,
                &dir,
                &places,
                &out,
                &target,
                options,
                &stubs,
                &mut typed,
                &mut Vec::new(),
                true,
            )
        };
        let dts = match dts {
            Some(dts) => bloom_language_compiler::strip::rewrite_declarations(
                &dts,
                &format!("{}.d.ts", target.display()),
                &mut map,
            )?,
            None => runtime_declarations(&source, &file.to_string_lossy(), &mut map),
        };
        if let Some(missing) = missing.first() {
            return Err(format!("{}: {missing}", file.display()));
        }
        write(&with_suffix(&target, ".js"), &js)?;
        write(&with_suffix(&target, ".d.ts"), &dts)?;
        written.insert(target, ());
        queue.extend(reached);
        queue.extend(typed);
    }
    // The output is ES modules: a package that has no manifest of its own reads them so.
    if !manifest.exists() {
        write(&manifest, "{\n  \"type\": \"module\",\n  \"sideEffects\": false\n}\n")?;
    }
    eprintln!(
        "bloomc: built a library of {modules} modules and {} runtime files ({errors} errors, {warnings} warnings) in {} ms",
        written.len().saturating_sub(modules),
        started.elapsed().as_millis()
    );
    Ok(errors == 0)
}

/// The package's test files, normalized: what its test targets hold (`Tests/<Name>/`, or a `bloom.json`
/// package's `*.test.bloom` files beside their modules). A library ships none of them.
fn test_files(dir: &Path) -> BTreeSet<PathBuf> {
    let loaded = bloom_lang::modules::load(dir);
    let Ok(graph) = loaded.as_ref() else { return BTreeSet::new() };
    let mut out = BTreeSet::new();
    for (index, target) in graph.manifest.targets.iter().enumerate() {
        if target.kind == bloom_lang::package::TargetKind::Tests {
            out.extend(graph.files(index).iter().map(|f| normalize(f)));
        }
    }
    if graph.manifest.layout {
        let all = bloom_files(std::slice::from_ref(&dir.to_path_buf())).unwrap_or_default();
        out.extend(all.into_iter().filter(|f| bloom_lang::package::is_test_file(f)).map(|f| normalize(&f)));
    }
    out
}

/// The output path of `file`, without its extension: the package's own under its relative
/// path, the standard library's under `std/Bloom/`, a `path:` dependency's under `deps/<its name>/`.
/// Any other file outside the package has no place in its output: an error, never its own path
/// (which `out.join` would write beside the source).
fn target_of(file: &Path, dir: &Path, places: &Places, out: &Path) -> Result<PathBuf, String> {
    let std_rel =
        file.strip_prefix(&places.std_dir).ok().map(Path::to_path_buf).or_else(|| std_relative(file));
    let (base, rel) = match (std_rel, file.strip_prefix(dir), places.dependency(file)) {
        (Some(rel), _, _) => (out.join(STD_OUT), rel),
        (None, Ok(rel), _) => (out.to_path_buf(), rel.to_path_buf()),
        (None, Err(_), Some((root, name, _))) => {
            (out.join(DEPS_OUT).join(name), file.strip_prefix(root).unwrap_or(file).to_path_buf())
        }
        (None, Err(_), None) => {
            return Err(format!(
                "{} is outside the package {}: a library's modules are its own, its standard library's and those of the packages it depends on by `path:`",
                file.display(),
                dir.display()
            ));
        }
    };
    let name = rel.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    let stem = name.strip_suffix(".bloom").or_else(|| name.strip_suffix(".ts")).unwrap_or(&name).to_string();
    Ok(base.join(rel).with_file_name(stem))
}

/// What a module specifier becomes in the output: a relative one names the output's `.js` file
/// (`./Session.bloom` → `./Session.js`, `../../.bloom/std/Bloom/Core.bloom` →
/// `../../std/Bloom/Core.js`), its source pushed to `reached`; the language's strings
/// (`@oxy.so/bloom-language/text`) are the library's own copy; any other package is kept.
#[allow(clippy::too_many_arguments)]
fn mapped(
    specifier: &str,
    file: &Path,
    dir: &Path,
    places: &Places,
    out: &Path,
    target: &Path,
    options: &BuildOptions,
    stubs: &BTreeSet<PathBuf>,
    reached: &mut Vec<PathBuf>,
    missing: &mut Vec<String>,
    declaration: bool,
) -> Option<String> {
    if specifier == "@oxy.so/bloom-language/text" {
        let to = out.join(STD_OUT).join("language/text");
        return Some(format!("{}.js", specifier_from(target, &to, out)));
    }
    if specifier == bloom_lang::LIBRARY_OBSERVABLE {
        let to = out.join(STD_OUT).join("language/observable");
        return Some(format!("{}.js", specifier_from(target, &to, out)));
    }
    // The root's types, in a declaration (its values are a view's: kept, and tests refuse them).
    if specifier == "@oxy.so/bloom-language" && declaration {
        let to = out.join(STD_OUT).join("language/types");
        return Some(format!("{}.js", specifier_from(target, &to, out)));
    }
    if !specifier.starts_with("./") && !specifier.starts_with("../") {
        return None;
    }
    let from = file.parent().unwrap_or(dir);
    // A native module's bridge: the library's stub, written beside the module's output.
    if stubs.contains(&normalize(&from.join(specifier))) {
        return Some(format!("{specifier}.js"));
    }
    let Some(source) = resolve(&from.join(specifier), options.platform) else {
        let hint =
            if options.platform.is_none() { " (a platform's alternative needs `--platform`)" } else { "" };
        missing.push(format!("cannot find the module {specifier}{hint}"));
        return None;
    };
    // A dependency's standard library cache holds the same toolchain's files: the library's own are read.
    let source = match std_relative(&source) {
        Some(rel) if !source.starts_with(&places.std_dir) && places.std_dir.join(&rel).is_file() => {
            places.std_dir.join(rel)
        }
        _ => source,
    };
    // A module of a `path:` dependency that is also an npm package is that package's compiled entry
    // (`@oxy.so/core/bloom`, what `.package(…, npm:)` imports): never compiled in a second time.
    if !source.starts_with(dir)
        && std_relative(&source).is_none()
        && let Some((_, _, Some(npm))) = places.dependency(&source)
    {
        return Some(format!("{npm}/bloom"));
    }
    let to = match target_of(&source, dir, places, out) {
        Ok(to) => to,
        Err(error) => {
            missing.push(error);
            return None;
        }
    };
    reached.push(source);
    Some(format!("{}.js", specifier_from(target, &to, out)))
}

/// `to` as a relative specifier from the module at `target` (`./X`, `../../std/Bloom/Core`).
fn specifier_from(target: &Path, to: &Path, out: &Path) -> String {
    let from: Vec<_> = target.parent().unwrap_or(out).components().collect();
    let to_parts: Vec<_> = to.components().collect();
    let common = from.iter().zip(&to_parts).take_while(|(a, b)| a == b).count();
    let mut parts: Vec<String> = vec!["..".into(); from.len() - common];
    parts.extend(to_parts[common..].iter().map(|c| c.as_os_str().to_string_lossy().into_owned()));
    let path = parts.join("/");
    if path.starts_with("../") { path } else { format!("./{path}") }
}

/// `path` with `suffix` added (`graphemes.generated` → `graphemes.generated.js`), not its
/// last dotted part replaced.
fn with_suffix(path: &Path, suffix: &str) -> PathBuf {
    PathBuf::from(format!("{}{suffix}", path.display()))
}

/// A runtime file's extensionless relative specifier (`./generated/graphemes.generated`) with
/// `.js`, as Node's ES modules resolve it.
fn js_extension(specifier: &str) -> Option<String> {
    let relative = specifier.starts_with("./") || specifier.starts_with("../");
    (relative && !specifier.ends_with(".js")).then(|| format!("{specifier}.js"))
}

/// The source file a specifier names: as written (`X.bloom`, `X.ts`), with `.ts` added
/// (`./runtime`, `./generated/graphemes.generated`), or a module's platform alternatives by their
/// base name (`./Transport`, as the compiler imports them for Metro): the build's platform's
/// (`Transport.web.bloom`; `.android`, then `.native`, on Android), else the default
/// (`Transport.bloom`). Node resolves no platform suffix, so the library picks the file.
fn resolve(path: &Path, platform: Option<bloom_lang::Platform>) -> Option<PathBuf> {
    let path = normalize(path);
    if path.is_file() {
        // A module's default file named as it is (`./AccountBackend.bloom`, where the compiler found
        // the name): the build's platform's alternative (`AccountBackend.native.bloom`) replaces it.
        if platform_of(&path).is_none()
            && let Some(stem) = path.to_str().and_then(|p| p.strip_suffix(".bloom"))
            && let Some(alternative) = platforms(platform)
                .iter()
                .map(|p| PathBuf::from(format!("{stem}.{p}.bloom")))
                .find(|p| p.is_file())
        {
            return Some(alternative);
        }
        return Some(path);
    }
    let candidates = [".ts"].into_iter().map(String::from).chain(
        platforms(platform)
            .iter()
            .map(|p| format!(".{p}.bloom"))
            .chain(std::iter::once(".bloom".to_string())),
    );
    candidates.map(|suffix| with_suffix(&path, &suffix)).find(|p| p.is_file())
}

/// The platform file suffixes a build for `platform` reads, most specific first (Metro's order).
fn platforms(platform: Option<bloom_lang::Platform>) -> &'static [&'static str] {
    match platform {
        Some(bloom_lang::Platform::Web) => &["web"],
        Some(bloom_lang::Platform::Android) => &["android", "native"],
        Some(bloom_lang::Platform::Ios) => &["ios", "native"],
        None => &[],
    }
}

/// `bloom build`'s name of `platform`: `web`, `android`, `ios`.
fn platform_name(platform: bloom_lang::Platform) -> &'static str {
    match platform {
        bloom_lang::Platform::Web => "web",
        bloom_lang::Platform::Android => "android",
        bloom_lang::Platform::Ios => "ios",
    }
}

/// The platform a module's file is written for (`native` of `X.native.bloom`), if any.
fn platform_of(path: &Path) -> Option<&str> {
    bloom_lang::modules::platform_base(path)?;
    let stem = path.file_name()?.to_str()?.strip_suffix(".bloom")?;
    stem.rsplit_once('.').map(|(_, platform)| platform)
}

/// The string catalogs a build of the package registers (`Resources/Localizable/<locale>.json`, or
/// `locales/<lang>.json` converted), its own merged with those of the packages it depends on by
/// `path:` (`bloom_lang::i18n::build_catalog_files`), as runtime statements registering each
/// (`registerCatalog("en", {…});`), or nothing when there are none.
pub(crate) fn catalogs(dir: &Path) -> Result<String, String> {
    let mut out = String::new();
    for file in bloom_lang::i18n::build_catalog_files(dir) {
        let locale = file.locale;
        let catalog = crate::json::parse(&file.text).map_err(|e| format!("{}: {e}", file.path.display()))?;
        // JSON is a JavaScript expression as it is.
        out.push_str(&format!("\nregisterCatalog('{locale}', {});\n", crate::json::write(&catalog)));
    }
    Ok(out)
}

/// A locale's strings, by key.
pub(crate) type Catalog = std::collections::BTreeMap<String, crate::json::Value>;

/// The string catalogs a web build ships, by locale ([`crate::dom`] writes each under `locales/`, split by the chunks that show its
/// strings): each locale's catalog with what its lookups fall back to folded in (`en`'s keys, then its language's, then its own), so
/// what the page loads of its locale is all its strings.
pub(crate) fn catalog_files(dir: &Path) -> Result<Vec<(String, Catalog)>, String> {
    use crate::json::Value;
    let mut catalogs: Vec<(String, std::collections::BTreeMap<String, Value>)> = Vec::new();
    for file in bloom_lang::i18n::build_catalog_files(dir) {
        let catalog = crate::json::parse(&file.text).map_err(|e| format!("{}: {e}", file.path.display()))?;
        let Value::Object(entries) = catalog else {
            return Err(format!("{}: a catalog is an object", file.path.display()));
        };
        catalogs.push((file.locale, entries));
    }
    let find = |locale: &str| catalogs.iter().find(|(l, _)| l == locale).map(|(_, c)| c);
    Ok(catalogs
        .iter()
        .map(|(locale, own)| {
            let language = locale.split('-').next().unwrap_or(locale);
            let mut merged = find("en").cloned().unwrap_or_default();
            if language != locale.as_str()
                && let Some(general) = find(language)
            {
                merged.extend(general.clone());
            }
            merged.extend(own.clone());
            (locale.clone(), merged)
        })
        .collect())
}

/// The declarations of a standard library runtime file: each export's signature, its body
/// dropped (`export function f(x: T): R;`), and its types as written. The runtime's are
/// small and fully annotated (tsc checks the crossing), so its signatures are its own.
fn declarations(source: &str) -> String {
    let allocator = oxc_allocator::Allocator::default();
    let parsed = oxc_parser::Parser::new(&allocator, source, oxc_span::SourceType::ts()).parse();
    let mut out = String::new();
    let mut last = 0usize;
    // Keep the text of every top-level statement but each function body, a class's method
    // bodies and a variable's initializer, which become `;` and a `declare`.
    use oxc_ast::ast::{Declaration, Statement};
    use oxc_span::GetSpan;
    let cut = |from: u32, to: u32, with: &str, out: &mut String, last: &mut usize| {
        out.push_str(&source[*last..from as usize]);
        out.push_str(with);
        *last = to as usize;
    };
    for statement in &parsed.program.body {
        let declaration = match statement {
            Statement::ExportNamedDeclaration(_) => None,
            Statement::ExportDeclaration(e) => Some((&e.declaration, true)),
            Statement::FunctionDeclaration(_)
            | Statement::VariableDeclaration(_)
            | Statement::ClassDeclaration(_) => {
                // Not exported: not declared.
                let span = statement.span();
                cut(span.start, span.end, "", &mut out, &mut last);
                None
            }
            Statement::ExpressionStatement(_) | Statement::IfStatement(_) | Statement::ForStatement(_) => {
                let span = statement.span();
                cut(span.start, span.end, "", &mut out, &mut last);
                None
            }
            _ => None,
        };
        let Some((declaration, _)) = declaration else { continue };
        match declaration {
            Declaration::FunctionDeclaration(f) => {
                if let Some(body) = &f.body {
                    cut(body.span.start, body.span.end, ";", &mut out, &mut last);
                }
            }
            Declaration::VariableDeclaration(v) => {
                for d in &v.declarations {
                    if let Some(init) = &d.init {
                        // `export const x = 1` with no annotation: its type is what tsc infers
                        // from the value, which a declaration cannot hold; it is `unknown`.
                        let with = if d.type_annotation.is_some() { "" } else { ": unknown" };
                        let id_end = d.id.span().end;
                        cut(id_end, init.span().end, with, &mut out, &mut last);
                    }
                }
            }
            Declaration::ClassDeclaration(c) => {
                for element in &c.body.body {
                    if let oxc_ast::ast::ClassElement::MethodDefinition(m) = element
                        && let Some(body) = &m.value.body
                    {
                        cut(body.span.start, body.span.end, ";", &mut out, &mut last);
                    }
                    if let oxc_ast::ast::ClassElement::PropertyDefinition(p) = element
                        && let Some(value) = &p.value
                    {
                        let key_end = p.type_annotation.as_ref().map_or(p.key.span().end, |t| t.span.end);
                        cut(key_end, value.span().end, "", &mut out, &mut last);
                    }
                }
            }
            _ => {}
        }
    }
    out.push_str(&source[last..]);
    // Every top-level `export function`/`export const`/`export class` is a declaration.
    out.replace("export function ", "export declare function ")
        .replace("export async function ", "export declare function ")
        .replace("export const ", "export declare const ")
        .replace("export let ", "export declare let ")
        .replace("export class ", "export declare class ")
}

/// A runtime file's declarations ([`declarations`]), its specifiers mapped. Where its signatures
/// have no ambient form (a generator method's `*`), it declares a module of `any`s instead: a
/// runtime file's names reach no library's own declarations, only its code.
fn runtime_declarations(source: &str, name: &str, map: &mut dyn FnMut(&str) -> Option<String>) -> String {
    bloom_language_compiler::strip::rewrite_declarations(&declarations(source), name, map)
        .unwrap_or_else(|_| "// Bloom's runtime: its declarations are its code's.\nexport {};\n".to_string())
}

fn write(path: &Path, text: &str) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| format!("{}: {e}", parent.display()))?;
    }
    std::fs::write(path, text).map_err(|e| format!("{}: {e}", path.display()))
}
