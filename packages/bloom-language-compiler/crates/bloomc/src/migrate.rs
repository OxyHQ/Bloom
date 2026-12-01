//! `bloomc migrate`: embedded-language `.tsx` modules to `.bloom` (`bloom_migrate`).
//!
//! Without `--write` nothing changes on disk: each file's status is printed,
//! and `--report` adds the totals and the refusal reasons by frequency.
//! `--write` writes `X.bloom` and its `X.d.bloom.ts` for every file that
//! migrated (or needs review) and removes `X.tsx`: a module is never both (B0610).
//! `--print` prints each translation (or the draft that was refused).
//!
//! After `--write`, every TS module under the working directory that imports a
//! migrated module by an extensionless path (relative, or `@/`) imports it as
//! `X.bloom` (spec 10), `jest.mock` paths included; the modules that draw a
//! migrated component as JSX (`<X …/>`) draw it as `toElement(X({ … }))` (a view is a node
//! factory), its children its `children` prop, and the ones it cannot rewrite are listed.

use std::path::{Path, PathBuf};

use bloom_migrate::report::{self, Entry};
use bloom_migrate::{Status, bloom_path};

use crate::parallel;

pub struct MigrateOptions {
    pub jobs: usize,
    pub write: bool,
    pub report: bool,
    pub print: bool,
}

/// Every `.tsx`/`.ts` module under `paths` (no declarations or dependencies; no
/// tests, mocks, fixtures or perf harnesses unless `tests`).
fn modules(paths: &[PathBuf], tests: bool) -> Result<Vec<PathBuf>, String> {
    let walk_tests = tests;
    fn walk(dir: &Path, out: &mut Vec<PathBuf>, tests: bool) -> std::io::Result<()> {
        for entry in std::fs::read_dir(dir)? {
            let entry = entry?;
            let name = entry.file_name().to_string_lossy().into_owned();
            if entry.file_type()?.is_dir() {
                let skipped = name == "node_modules" || (!tests && TEST_DIRS.contains(&name.as_str()));
                if !name.starts_with('.') && !skipped {
                    walk(&entry.path(), out, tests)?;
                }
            } else if is_module(&name) && (tests || !is_test(&name)) {
                out.push(entry.path());
            }
        }
        Ok(())
    }
    let mut out = Vec::new();
    for path in paths {
        let meta = std::fs::metadata(path).map_err(|e| format!("{}: {e}", path.display()))?;
        if meta.is_dir() {
            walk(path, &mut out, walk_tests).map_err(|e| format!("{}: {e}", path.display()))?;
        } else if path.file_name().is_some_and(|n| is_module(&n.to_string_lossy())) {
            // A file named on the command line is a module only when it is `.tsx`/`.ts` (no
            // declarations, no `.bloom`: its `bloom_path` is itself, which a write would remove).
            out.push(path.clone());
        } else {
            eprintln!("{}: not a .tsx/.ts module, skipped", path.display());
        }
    }
    out.sort();
    out.dedup();
    Ok(out)
}

const TEST_DIRS: &[&str] = &["__tests__", "__mocks__", "__fixtures__", "__perf__"];

fn is_module(name: &str) -> bool {
    (name.ends_with(".tsx") || name.ends_with(".ts"))
        && !name.ends_with(".d.ts")
        && !name.contains(".d.bloom.")
}

/// A refusal for what happened to the file itself (it could not be read or written).
fn refused(code: &str, detail: String) -> bloom_migrate::Migration {
    bloom_migrate::Migration {
        status: Status::Refused,
        bloom: None,
        reasons: vec![bloom_migrate::Reason { code: code.into(), detail, line: 0 }],
        reviews: 0,
        dts: None,
        default_export: None,
    }
}

/// The route file kept where a route's TS was: Expo Router finds `.[tj]sx?` files only
/// (`expo-router/_ctx*`), so a route under an app's `app/` (the nearest ancestor named `app` beside
/// a `Package.bloom`) keeps a one-line file re-exporting its `.bloom`, as an app's hand-written
/// ones do. `None` for any other module, and for a test under `app/**/__tests__`.
fn route_shim(path: &Path) -> Option<String> {
    let name = path.file_name()?.to_str()?;
    let ext = path.extension()?.to_str()?;
    if !matches!(ext, "tsx" | "ts" | "jsx" | "js") {
        return None;
    }
    let mut segments: Vec<&str> = Vec::new();
    let mut found = false;
    for dir in path.ancestors().skip(1) {
        let dir_name = dir.file_name()?.to_str()?;
        if dir_name == "__tests__" {
            return None;
        }
        if dir_name == "app" && dir.parent().is_some_and(|parent| parent.join("Package.bloom").is_file()) {
            found = true;
            break;
        }
        segments.push(dir_name);
    }
    if !found {
        return None;
    }
    segments.reverse();
    // `deck.web.tsx` re-exports `deck.web.bloom`; its route is `deck`'s.
    let stem = &name[..name.len() - ext.len() - 1];
    let base = stem.split('.').next().unwrap_or(stem);
    // A group (`(app)`) is no part of the address.
    let mut route: Vec<&str> =
        segments.into_iter().filter(|s| !(s.starts_with('(') && s.ends_with(')'))).collect();
    let layout = base == "_layout";
    if !layout && base != "index" {
        route.push(base);
    }
    let address = format!("/{}", route.join("/"));
    let what = if layout {
        format!("The `{address}` layout: it is `{stem}.bloom`, beside this file.")
    } else {
        format!("`{address}`: the screen is `{stem}.bloom`, beside this file.")
    };
    Some(format!(
        "// {what} Expo Router's route discovery\n// (`expo-router/_ctx*`) matches `.[tj]sx?` files only, so this file is the route it finds.\nexport {{ default }} from './{stem}.bloom';\n"
    ))
}

/// A module's `.bloom` and declarations as written, with what they replaced.
struct Written {
    /// The TS module's text, read before anything was written.
    source: String,
    /// Each file written, and its text before (`None`: it did not exist).
    files: Vec<(PathBuf, Option<String>)>,
}

impl Written {
    /// Every file put back as it was.
    fn undo(&self) {
        for (file, before) in &self.files {
            let _ = match before {
                Some(text) => std::fs::write(file, text),
                None => std::fs::remove_file(file),
            };
        }
    }
}

/// `path`'s migration written beside it (`X.bloom`, `X.d.bloom.ts`) and read back. The TS is not
/// touched; on any failure what was written is put back.
fn write_module(path: &Path, m: &bloom_migrate::Migration) -> Result<Written, String> {
    let target = bloom_path(path);
    if target == path {
        return Err(format!("{}: the module would be written over itself", path.display()));
    }
    let source = std::fs::read_to_string(path).map_err(|e| format!("{}: {e}", path.display()))?;
    let mut written = Written { source, files: Vec::new() };
    let mut outputs = vec![(target.clone(), m.bloom.clone().unwrap_or_default())];
    if let Some(dts) = &m.dts {
        outputs.push((target.with_extension("d.bloom.ts"), dts.clone()));
    }
    for (file, text) in outputs {
        let before = std::fs::read_to_string(&file).ok();
        let result = std::fs::write(&file, &text).and_then(|()| std::fs::read_to_string(&file));
        written.files.push((file.clone(), before));
        match result {
            Ok(back) if back == text => {}
            Ok(_) => {
                written.undo();
                return Err(format!("{}: reads back other than written", file.display()));
            }
            Err(e) => {
                written.undo();
                return Err(format!("{}: {e}", file.display()));
            }
        }
    }
    Ok(written)
}

/// An Expo Router route: a module under the `app/` (or `src/app/`) directory of its package (the
/// nearest directory above it with a `package.json` or `Package.bloom`), not any directory that
/// happens to be named `app`.
fn is_route(path: &Path) -> bool {
    let Ok(absolute) = std::path::absolute(path) else { return false };
    let absolute = normalize(&absolute);
    let Some(package) = absolute
        .ancestors()
        .skip(1)
        .find(|d| d.join("package.json").is_file() || d.join("Package.bloom").is_file())
    else {
        return false;
    };
    let Ok(inside) = absolute.strip_prefix(package) else { return false };
    inside.starts_with("app") || inside.starts_with("src/app")
}

fn is_test(name: &str) -> bool {
    name.contains(".test.") || name.contains(".spec.")
}

/// False when a file was refused.
pub fn migrate(paths: &[PathBuf], options: &MigrateOptions) -> Result<bool, String> {
    let files = modules(paths, false)?;
    let root = std::env::current_dir().ok();
    // The migration mode (ADR 0002, section 4): a migrated module may still import TS by path.
    let lang = bloom_lang::Options { root: root.clone(), allow_ts_imports: true, ..Default::default() };
    let shown = |path: &Path| -> String {
        let cwd = root.clone().unwrap_or_default();
        path.strip_prefix(&cwd).unwrap_or(path).to_string_lossy().into_owned()
    };
    let results = parallel::map(&files, options.jobs, |path| {
        // A `.bloom` already beside the TS module is its hand port: that is the module's Bloom.
        if let Ok(ported) = std::fs::read_to_string(bloom_path(path)) {
            return Ok(bloom_migrate::adopt(&ported, &shown(path), &lang));
        }
        std::fs::read_to_string(path)
            .map(|source| bloom_migrate::migrate(&source, &shown(path), &lang))
            .map_err(|e| format!("{}: {e}", path.display()))
    });
    let mut entries = Vec::new();
    for (path, result) in files.iter().zip(results) {
        let mut migration = match result {
            Ok(migration) => migration,
            // A file that cannot be read is that file's refusal, not the batch's end.
            Err(detail) => refused("read:failed", detail),
        };
        // A route (under the package's `app/`) keeps its default export, its screen; any other
        // module's default is renamed in its importers, which the fork beside it would not follow.
        let route = is_route(path);
        let renamed_default = migration.default_export.is_some() && !route;
        if migration.status != Status::Skipped
            && renamed_default
            && let Some(fork) = platform_fork(path)
        {
            migration.status = Status::Refused;
            migration.reasons.push(bloom_migrate::Reason {
                code: "module:platform-fork".into(),
                detail: format!(
                    "`{}` is this module's platform fork: its importers name what both export (TS's \
                     default), so the two move to Bloom together",
                    fork.file_name().map(|n| n.to_string_lossy()).unwrap_or_default()
                ),
                line: 0,
            });
        }
        entries.push(Entry { path: shown(path), migration });
    }
    duplicate_names(&files, &mut entries, root.as_deref());
    // Each written module's TS, for the second pass below (the file is gone once written).
    let mut sources: std::collections::HashMap<PathBuf, String> = std::collections::HashMap::new();
    for entry in &entries {
        let m = &entry.migration;
        if options.print
            && m.status != Status::Skipped
            && let Some(bloom) = &m.bloom
        {
            println!("// ===== {} ({})\n{bloom}", entry.path, m.status.word());
        }
    }
    if options.write {
        // Every module's `.bloom` (and declarations) is written and read back before any TS is
        // removed; a file whose write fails is put back as it was and refused, and the rest go on.
        let mut moved: Vec<(usize, Written)> = Vec::new();
        for (at, (path, entry)) in files.iter().zip(entries.iter_mut()).enumerate() {
            let m = &mut entry.migration;
            if !matches!(m.status, Status::Migrated | Status::NeedsReview) {
                continue;
            }
            match write_module(path, m) {
                Ok(written) => moved.push((at, written)),
                Err(detail) => *m = refused("write:failed", detail),
            }
        }
        for (at, written) in moved {
            let path = &files[at];
            // A route under `app/` keeps its file as the one line Expo Router finds; any other
            // module's TS goes.
            let done = match route_shim(path) {
                Some(shim) => std::fs::write(path, shim),
                None => std::fs::remove_file(path),
            };
            match done {
                Ok(()) => {
                    sources.insert(path.clone(), written.source);
                }
                // Both on disk would be B0610: the module stays TS.
                Err(e) => {
                    written.undo();
                    entries[at].migration = refused("write:failed", format!("{}: {e}", path.display()));
                }
            }
        }
    }
    let mut ok = !entries.iter().any(|e| e.migration.status == Status::Refused);
    let written: Vec<(PathBuf, Option<String>)> = files
        .iter()
        .zip(&entries)
        .filter(|(_, e)| {
            options.write && matches!(e.migration.status, Status::Migrated | Status::NeedsReview)
        })
        .map(|(p, e)| (p.clone(), e.migration.default_export.clone()))
        .collect();
    if !written.is_empty()
        && let Some(root) = &root
    {
        for note in rewrite_importers(root, &written)? {
            println!("{note}");
        }
        // Now that the modules are `.bloom` on disk: their imports of one another by path
        // become module imports (or go, within one module), and npm imports with a binding
        // target import it; each file is kept so only when it still compiles.
        for (path, _) in &written {
            if let Some(note) = module_imports(root, &bloom_path(path), &lang)? {
                println!("{note}");
            }
        }
        // The second pass (one, no more): a module migrated against its neighbours' TS may not
        // check against what they now are (`.bloom`, written in this batch). Each written module
        // that does not check is migrated again from its TS, its neighbours read as Bloom; the
        // new text replaces the first only when it is migrated and checks. Its default imports of
        // the batch's modules take their names (`props::bloom_exports`), as 2.0 exports them.
        let stale: Vec<&PathBuf> = written
            .iter()
            .map(|(path, _)| path)
            .filter(|path| {
                let target = bloom_path(path);
                std::fs::read_to_string(&target).is_ok_and(|text| {
                    !bloom_migrate::compile_checked(&text, &target.to_string_lossy(), &lang)
                        .diagnostics
                        .is_empty()
                })
            })
            .collect();
        for path in stale {
            let Some(source) = sources.get(path) else { continue };
            let again = bloom_migrate::migrate(source, &shown(path), &lang);
            if !matches!(again.status, Status::Migrated | Status::NeedsReview) {
                continue;
            }
            let Some(bloom) = again.bloom.as_deref() else { continue };
            let target = bloom_path(path);
            let before = std::fs::read_to_string(&target).unwrap_or_default();
            std::fs::write(&target, bloom).map_err(|e| format!("{}: {e}", target.display()))?;
            let _ = module_imports(root, &target, &lang)?;
            let text = std::fs::read_to_string(&target).unwrap_or_default();
            if bloom_migrate::compile_checked(&text, &target.to_string_lossy(), &lang).diagnostics.is_empty()
            {
                if let Some(dts) = &again.dts {
                    std::fs::write(target.with_extension("d.bloom.ts"), dts)
                        .map_err(|e| format!("{}: {e}", target.display()))?;
                }
                println!("{}: migrated again against the batch's .bloom modules", shown(path));
            } else {
                std::fs::write(&target, before).map_err(|e| format!("{}: {e}", target.display()))?;
            }
        }
        // A written module that checks may still import TS a pass could not replace against its
        // neighbours' TS (an icon handed as a `Glyph` to a row written in this batch, whose field
        // was a TS component type then). It is migrated again, its neighbours read as Bloom; the
        // new text is kept only when it checks and imports fewer TS modules.
        let ts_imports =
            |text: &str| text.lines().filter(|l| l.starts_with("import ") && l.contains(" from \"")).count();
        for (path, _) in &written {
            let target = bloom_path(path);
            let Ok(before) = std::fs::read_to_string(&target) else { continue };
            let had = ts_imports(&before);
            if had == 0
                || !bloom_migrate::compile_checked(&before, &target.to_string_lossy(), &lang)
                    .diagnostics
                    .is_empty()
            {
                continue;
            }
            let Some(source) = sources.get(path) else { continue };
            let again = bloom_migrate::migrate(source, &shown(path), &lang);
            if !matches!(again.status, Status::Migrated | Status::NeedsReview) {
                continue;
            }
            let Some(bloom) = again.bloom.as_deref() else { continue };
            std::fs::write(&target, bloom).map_err(|e| format!("{}: {e}", target.display()))?;
            let _ = module_imports(root, &target, &lang)?;
            let text = std::fs::read_to_string(&target).unwrap_or_default();
            let fewer = ts_imports(&text) < had;
            if fewer
                && bloom_migrate::compile_checked(&text, &target.to_string_lossy(), &lang)
                    .diagnostics
                    .is_empty()
            {
                if let Some(dts) = &again.dts {
                    std::fs::write(target.with_extension("d.bloom.ts"), dts)
                        .map_err(|e| format!("{}: {e}", target.display()))?;
                }
                println!(
                    "{}: migrated again against the batch's .bloom modules ({had} → {} TS imports)",
                    shown(path),
                    ts_imports(&text)
                );
            } else {
                std::fs::write(&target, before).map_err(|e| format!("{}: {e}", target.display()))?;
            }
        }
        // What still does not check is not left written: a route (`app/…`, which no module
        // imports by path) goes back to its TS, refused; any other is reported (its importers
        // already read the `.bloom`).
        for (path, entry) in files.iter().zip(entries.iter_mut()) {
            if !matches!(entry.migration.status, Status::Migrated | Status::NeedsReview) {
                continue;
            }
            let target = bloom_path(path);
            let Ok(text) = std::fs::read_to_string(&target) else { continue };
            let compiled = bloom_migrate::compile_checked(&text, &target.to_string_lossy(), &lang);
            let Some(first) = compiled.diagnostics.first() else { continue };
            let detail = format!(
                "the written module does not check against the batch's .bloom modules: {}",
                first.message
            );
            let route = is_route(path);
            match sources.get(path) {
                Some(source) if route => {
                    std::fs::write(path, source).map_err(|e| format!("{}: {e}", path.display()))?;
                    let _ = std::fs::remove_file(&target);
                    let _ = std::fs::remove_file(target.with_extension("d.bloom.ts"));
                    entry.migration.status = Status::Refused;
                    entry.migration.reasons.push(bloom_migrate::Reason {
                        code: "write:unchecked".into(),
                        detail,
                        line: 0,
                    });
                    ok = false;
                }
                _ => println!("{}: warning: {detail}", shown(path)),
            }
        }
    }
    if options.report {
        print!("{}", report::render(&entries));
    } else {
        for entry in entries.iter().filter(|e| e.migration.status != Status::Skipped) {
            let m = &entry.migration;
            let verb = if options.write && m.status != Status::Refused { " (written)" } else { "" };
            println!("{}: {}{verb}", entry.path, m.status.word());
            for reason in &m.reasons {
                let at = if reason.line > 0 { format!("line {}: ", reason.line) } else { String::new() };
                println!("  {at}{}: {}", reason.code, reason.detail);
            }
        }
    }
    Ok(ok)
}

/// A public name another embedded-language module of the package also exports: TS's file scope
/// allows two (`export interface X` here, `export const X = actions(…)` there), but a 2.0 module
/// is one namespace, so the two are B0807 once both are Bloom. Refused until one is renamed in
/// the TS (the package's module is its `Package.bloom` directory, Mention's `.app(path: ".")`).
fn duplicate_names(files: &[PathBuf], entries: &mut [Entry], cwd: Option<&Path>) {
    let Some(cwd) = cwd else { return };
    let Some(package) = cwd.ancestors().find(|d| d.join("Package.bloom").is_file()) else { return };
    let Ok(all) = modules(&[package.to_path_buf()], false) else { return };
    let mut exporters: std::collections::HashMap<String, Vec<PathBuf>> = Default::default();
    for path in &all {
        let Ok(source) = std::fs::read_to_string(path) else { continue };
        if !source.contains("@oxy.so/bloom-language") {
            continue;
        }
        for name in ts_exports(&source) {
            exporters.entry(name).or_default().push(normalize(&cwd.join(path)));
        }
    }
    for (path, entry) in files.iter().zip(entries.iter_mut()) {
        let m = &mut entry.migration;
        if !matches!(m.status, Status::Migrated | Status::NeedsReview) {
            continue;
        }
        let me = normalize(&cwd.join(path));
        let mut clashes = Vec::new();
        for name in public_names(m.bloom.as_deref().unwrap_or_default()) {
            // A platform fork (`X.native.tsx` beside `X.web.tsx`) is one module's two builds.
            let base = |p: &Path| -> String {
                let s = p.to_string_lossy();
                let s = s.trim_end_matches(".tsx").trim_end_matches(".ts");
                [".native", ".web", ".ios", ".android"]
                    .iter()
                    .fold(s.to_string(), |s, f| s.strip_suffix(f).map(str::to_string).unwrap_or(s))
            };
            if let Some(other) =
                exporters.get(&name).and_then(|v| v.iter().find(|p| **p != me && base(p) != base(&me)))
            {
                let shown = other.strip_prefix(package).unwrap_or(other).to_string_lossy().into_owned();
                clashes.push(format!("`{name}` is also exported by {shown}"));
            }
        }
        if !clashes.is_empty() {
            m.status = Status::Refused;
            for detail in clashes {
                m.reasons.push(bloom_migrate::Reason {
                    code: "module:duplicate-name".into(),
                    detail: format!(
                        "{detail}: a module is one namespace in Bloom, so rename one in the TS first"
                    ),
                    line: 0,
                });
            }
        }
    }
}

/// The names a TS module exports by declaration or by an `export { … }` list of its own.
fn ts_exports(source: &str) -> Vec<String> {
    let mut out = Vec::new();
    let ident = |s: &str| -> Option<String> {
        let n: String = s.chars().take_while(|c| c.is_alphanumeric() || *c == '_' || *c == '$').collect();
        (!n.is_empty()).then_some(n)
    };
    for line in source.lines() {
        let Some(rest) = line.strip_prefix("export ") else { continue };
        let mut rest = rest.trim_start();
        for word in ["declare ", "async ", "abstract "] {
            rest = rest.strip_prefix(word).unwrap_or(rest);
        }
        if rest.starts_with("default") {
            continue;
        }
        if let Some(list) = rest.strip_prefix('{') {
            if line.contains(" from ") {
                continue;
            }
            let list = list.split('}').next().unwrap_or_default();
            for spec in list.split(',') {
                let spec = spec.trim().trim_start_matches("type ").trim();
                let name = spec.rsplit(" as ").next().unwrap_or(spec).trim();
                out.extend(ident(name));
            }
            continue;
        }
        for kw in
            ["function* ", "function ", "const ", "let ", "var ", "class ", "interface ", "type ", "enum "]
        {
            if let Some(after) = rest.strip_prefix(kw) {
                out.extend(ident(after.trim_start()));
                break;
            }
        }
    }
    out
}

/// The `public` (or `pub`) top-level names of a `.bloom` module.
fn public_names(bloom: &str) -> Vec<String> {
    let mut out = Vec::new();
    for line in bloom.lines() {
        let line =
            line.strip_prefix('@').map(|l| l.split_once(' ').map(|(_, r)| r).unwrap_or("")).unwrap_or(line);
        let Some(rest) = line.strip_prefix("public ").or_else(|| line.strip_prefix("pub ")) else { continue };
        let mut words = rest.split_whitespace().skip_while(|w| matches!(*w, "default" | "static" | "final"));
        let Some(kw) = words.next() else { continue };
        if !matches!(
            kw,
            "struct" | "func" | "let" | "var" | "enum" | "type" | "protocol" | "view" | "class" | "actor"
        ) {
            continue;
        }
        if let Some(n) = words.next() {
            let n: String = n.chars().take_while(|c| c.is_alphanumeric() || *c == '_').collect();
            if !n.is_empty() {
                out.push(n);
            }
        }
    }
    out
}

/// `file`'s string imports, in 2.0's module imports where the manifest says (ADR 0002,
/// sections 1 and 4): another `.bloom` module of its own target is dropped (its names are
/// the module's), one of another target is `import Target`, and an npm package that a
/// `.bindings` target binds is `import Target`. Kept only when the file compiles so.
fn module_imports(root: &Path, file: &Path, lang: &bloom_lang::Options) -> Result<Option<String>, String> {
    use bloom_lang::ast::ImportKind;
    let absolute = std::path::absolute(file).map_err(|e| e.to_string())?;
    let Some(package) = bloom_lang::modules::find_root(&absolute) else { return Ok(None) };
    let loaded = bloom_lang::modules::load(&package);
    let Ok(graph) = loaded.as_ref() else { return Ok(None) };
    let Some(own) = graph.target_of(&absolute) else { return Ok(None) };
    let source = std::fs::read_to_string(file).map_err(|e| format!("{}: {e}", file.display()))?;
    let shown = file.strip_prefix(root).unwrap_or(file).to_string_lossy().into_owned();
    let (ast, _, diagnostics) = bloom_lang::parse(&source, &shown);
    if !diagnostics.is_empty() {
        return Ok(None);
    }
    let dir = absolute.parent().map(Path::to_path_buf).unwrap_or_default();
    let mut out = String::new();
    let mut at = 0;
    let mut modules: Vec<String> = Vec::new();
    let mut changed = 0;
    for import in &ast.imports {
        if matches!(import.kind, ImportKind::Module(_)) {
            continue;
        }
        let spec = import.source.as_str();
        // `import { CheckoutPlayground as Playground }`: a module import names no alias, so the
        // path import stays (a module's names are the module's own).
        if source[import.span.start as usize..import.span.end as usize].contains(" as ") {
            continue;
        }
        let target = if spec.starts_with('.') {
            Some(normalize(&dir.join(spec)))
        } else {
            spec.strip_prefix("@/").map(|s| normalize(&root.join(s)))
        };
        let module = match target {
            Some(stem) => {
                let bloom = if stem.extension().is_some_and(|e| e == "bloom") {
                    stem.clone()
                } else {
                    stem.with_extension("bloom")
                };
                if !bloom.is_file() {
                    continue;
                }
                match graph.target_of(&bloom) {
                    Some(t) if t == own => None,
                    Some(t) => Some(graph.manifest.targets[t].name.clone()),
                    None => continue,
                }
            }
            None => {
                let bound =
                    graph.manifest.targets.iter().find(|t| t.npm().is_some_and(|(npm, _)| npm == spec));
                match bound {
                    Some(t) => Some(t.name.clone()),
                    None => continue,
                }
            }
        };
        let (start, end) = (import.span.start as usize, import.span.end as usize);
        out.push_str(&source[at..start]);
        if let Some(module) = module
            && !modules.contains(&module)
        {
            out.push_str(&format!("import {module}"));
            modules.push(module);
        }
        at = end;
        changed += 1;
    }
    if changed == 0 {
        return Ok(None);
    }
    out.push_str(&source[at..]);
    let Ok(formatted) = bloom_fmt::format(&out, &shown) else { return Ok(None) };
    let compiled = bloom_migrate::compile_checked(&formatted, &absolute.to_string_lossy(), lang);
    if !compiled.diagnostics.is_empty() {
        return Ok(Some(format!("{shown}: keeps its path imports ({})", compiled.diagnostics[0].message)));
    }
    std::fs::write(file, &formatted).map_err(|e| format!("{}: {e}", file.display()))?;
    Ok(Some(format!("{shown}: {changed} path import(s) as module imports")))
}

/// Points the TS importers of `migrated` at their `.bloom` modules; returns what
/// still needs a person (JSX that draws a module that is now a view).
pub(crate) fn rewrite_importers(
    root: &Path,
    migrated: &[(PathBuf, Option<String>)],
) -> Result<Vec<String>, String> {
    let stems: Vec<PathBuf> =
        migrated.iter().map(|(p, _)| normalize(&root.join(p.with_extension("")))).collect();
    // A route's default export is a `Screen`: a component (`screen(…)`), drawn as `<X />`.
    let screens: Vec<bool> = migrated
        .iter()
        .map(|(p, name)| {
            std::fs::read_to_string(root.join(p.with_extension("bloom"))).is_ok_and(|bloom| match name {
                Some(name) => bloom.contains(&format!("struct {name}: Screen")),
                // A route keeps its default export: its screen.
                None => bloom.contains(": Screen {"),
            })
        })
        .collect();
    // Every `struct X: Screen` of a module is a component too, imported by name or not.
    let screen_names: Vec<Vec<String>> = migrated
        .iter()
        .map(|(p, _)| {
            let bloom = std::fs::read_to_string(root.join(p.with_extension("bloom"))).unwrap_or_default();
            bloom
                .match_indices("struct ")
                .filter_map(|(at, _)| {
                    let rest = &bloom[at + "struct ".len()..];
                    let name: String =
                        rest.chars().take_while(|c| c.is_alphanumeric() || *c == '_').collect();
                    let after = rest[name.len()..].trim_start();
                    let after = match after.strip_prefix('<') {
                        Some(generic) => generic.split_once('>').map_or("", |(_, a)| a).trim_start(),
                        None => after,
                    };
                    (!name.is_empty()
                        && after.strip_prefix(':').is_some_and(|a| a.trim_start().starts_with("Screen")))
                    .then_some(name)
                })
                .collect()
        })
        .collect();
    // A module with a platform fork beside it (`ProfileHoverCard/index.tsx` and `index.web.tsx`)
    // keeps its importers' bare path: Metro and Jest resolve the platform's file first and `.bloom`
    // after, so `X.bloom` would draw this module on every platform.
    let forked: Vec<bool> = migrated.iter().map(|(p, _)| platform_fork(&root.join(p)).is_some()).collect();
    let mut notes = rewrite_bloom_importers(root, migrated, &stems)?;
    for file in modules(&[root.to_path_buf()], true)? {
        let Ok(source) = std::fs::read_to_string(&file) else { continue };
        let dir = file.parent().unwrap_or(root);
        let mut out = String::with_capacity(source.len());
        let mut rest = source.as_str();
        let mut changed = false;
        let mut drawn = Vec::new();
        let mut needs_to_element = false;
        let mut loaders: Vec<(String, Vec<String>)> = Vec::new();
        while let Some(i) = rest.find(['\'', '"', '/', '`']) {
            // A template literal is copied as it is: no specifier is one, and a quote in it opens
            // no string.
            if rest.as_bytes()[i] == b'`' {
                let end = template_end(&rest[i..]).map_or(rest.len(), |n| i + n);
                out.push_str(&rest[..end]);
                rest = &rest[end..];
                continue;
            }
            // A comment is copied as it is: an apostrophe in it opens no string.
            if rest.as_bytes()[i] == b'/' {
                let comment = match rest.as_bytes().get(i + 1) {
                    Some(b'/') => Some(rest[i..].find('\n').map_or(rest.len(), |n| i + n)),
                    Some(b'*') => Some(rest[i + 2..].find("*/").map_or(rest.len(), |n| i + 2 + n + 2)),
                    _ => None,
                };
                let end = comment.unwrap_or(i + 1);
                out.push_str(&rest[..end]);
                rest = &rest[end..];
                continue;
            }
            let quote = rest.as_bytes()[i] as char;
            // An apostrophe in JSX text (`<Text>Don't</Text>`) or a quote that ends no string on
            // its line is copied as it is: it would pair with the next string's quote.
            let before = rest[..i].trim_end();
            let before = if before.is_empty() { out.trim_end() } else { before };
            let Some(len) = string_len(&rest[i..], quote).filter(|_| opens_string(before)) else {
                out.push_str(&rest[..=i]);
                rest = &rest[i + 1..];
                continue;
            };
            let spec = &rest[i + 1..i + 1 + len];
            let head = rest[..i].trim_end();
            // `jest.requireActual<typeof import('./X')>('./X')`: the call's type argument before it
            // (whose own string was copied already, so the call is read from what is written).
            let context = if head.ends_with(">(") { format!("{out}{}", &rest[..i]) } else { String::new() };
            let typed_require = head.ends_with(">(")
                && ["jest.requireActual<", "require<"]
                    .iter()
                    .filter_map(|k| context.rfind(k))
                    .max()
                    .is_some_and(|at| !context[at..].contains([';', '\n']));
            let is_specifier = typed_require
                || ["from", "import(", "require(", "jest.mock(", "jest.requireActual("]
                    .iter()
                    .any(|k| head.ends_with(k));
            let required =
                typed_require || head.ends_with("require(") || head.ends_with("jest.requireActual(");
            out.push_str(&rest[..=i]);
            // A `.bloom` module migrated from 0.x is imported as `X.bloom` already.
            let bare = spec.strip_suffix(".bloom").unwrap_or(spec);
            let target = if bare.starts_with('.') {
                Some(normalize(&dir.join(bare)))
            } else {
                bare.strip_prefix("@/").map(|s| normalize(&root.join(s)))
            };
            if is_specifier
                && let Some(target) = target
                && let Some(index) = stems.iter().position(|s| s == &target)
            {
                // 2.0 exports a TS default export by name: `import X from` becomes
                // `import { Name as X } from`.
                let name = migrated[index].1.as_deref();
                // Only a static `import … from` names its default import; a mock is renamed below.
                if let Some(name) = name
                    && head.ends_with("from")
                {
                    named_default_import(&mut out, name);
                    named_default_export(&mut out, name);
                }
                out.push_str(bare);
                // A platform fork read as `./X` stays so (Metro and Jest pick the platform's file);
                // one named by its platform (`./X.web`, a barrel or a test of one fork) is that file,
                // `./X.web.bloom`, which TS reads through `X.web.d.bloom.ts`.
                let names_platform = ["web", "native", "ios", "android"]
                    .iter()
                    .any(|p| bare.rsplit_once('.').is_some_and(|(_, ext)| ext == *p));
                if !forked[index] || names_platform {
                    out.push_str(".bloom");
                }
                changed = true;
                if head.ends_with("jest.mock(") {
                    let after = &rest[i + 1 + len + 1..];
                    if let Some(end) = call_end(after) {
                        let mut call = after[..end].to_string();
                        // `jest.mock(spec, () => ({ default: … }))` mocks the export by its name.
                        if let Some(name) = name
                            && let Some(at) = call.find("default:")
                        {
                            call.replace_range(at..at + "default:".len(), &format!("{name}:"));
                        } else if let Some(name) = name
                            && let Some(wrapped) = mocked_module_function(&call, name)
                        {
                            call = wrapped;
                        }
                        let views =
                            exported_views(&root.join(migrated[index].0.with_extension("d.bloom.ts")));
                        let mocked = mock_views(&call, &views);
                        if mocked.is_some() || call != after[..end] {
                            out.push(quote);
                            out.push_str(&mocked.unwrap_or(call));
                            rest = &after[end..];
                            continue;
                        }
                    }
                }
                // `require('./X').default` (a mock factory taking the real module) reads the default
                // 2.0 exports by name: `require('./X.bloom').Name`.
                if let Some(name) = name
                    && required
                    && let Some(tail) = rest[i + 1 + len + 1..].strip_prefix(").default")
                    && !tail.starts_with(|c: char| c.is_alphanumeric() || c == '_' || c == '$')
                {
                    out.push(quote);
                    out.push_str(&format!(").{name}"));
                    // In app code (not a test's mock factory), a view held by `require()` is drawn as
                    // a component (`<Playground />`): a view is a node factory, so the require is the
                    // component drawing it, `(props) => toElement(require('./X.bloom').X(props))`.
                    let view = exported_views(&root.join(migrated[index].0.with_extension("d.bloom.ts")))
                        .iter()
                        .any(|v| v == name);
                    if view
                        && !source.contains("jest.")
                        && head.ends_with("require(")
                        && let Some(at) = out.rfind("require(")
                    {
                        out.insert_str(at, "((props: object) => toElement(");
                        out.push_str("(props as never)))");
                        needs_to_element = true;
                    }
                    rest = &rest[i + 1 + len + 1 + ").default".len()..];
                    continue;
                }
                // `lazy(() => import('./X').then((m) => ({ default: m.X })))` of a view (not a
                // screen): `lazy` takes a component, and a view is a node factory, so the default
                // is a component drawing it, `(props) => toElement(m.X(props))`.
                let views = if head.ends_with("import(") {
                    exported_views(&root.join(migrated[index].0.with_extension("d.bloom.ts")))
                } else {
                    Vec::new()
                };
                if !views.is_empty() {
                    let after = &rest[i + 1 + len + 1..];
                    // The `.then` written without its whitespace, and how much of `after` it took.
                    let mut squeezed = String::new();
                    let mut taken = 0;
                    for (at, c) in after.char_indices() {
                        if squeezed.len() > 120 {
                            break;
                        }
                        if !c.is_whitespace() {
                            squeezed.push(c);
                        }
                        taken = at + c.len_utf8();
                        if squeezed.ends_with("}))") {
                            break;
                        }
                    }
                    let read = squeezed
                        .strip_prefix(").then((")
                        .and_then(|r| r.split_once(")=>({default:"))
                        .and_then(|(m, read)| {
                            // A trailing comma when written over lines (`default: m.X,\n })`).
                            let view = read.strip_prefix(&format!("{m}."))?.strip_suffix("}))")?;
                            let view = view.strip_suffix(',').unwrap_or(view);
                            views.iter().any(|v| v == view).then(|| (m.to_string(), view.to_string()))
                        });
                    if let Some((m, view)) = read {
                        out.push(quote);
                        out.push_str(&format!(
                            ").then(({m}) => ({{ default: (props: Parameters<typeof {m}.{view}> extends [] ? Record<string, never> : NonNullable<Parameters<typeof {m}.{view}>[number]>) => toElement(({m}.{view} as (...args: unknown[]) => ReturnType<typeof {m}.{view}>)(props)) }}))"
                        ));
                        rest = &after[taken..];
                        needs_to_element = true;
                        continue;
                    }
                    // `const load = () => import('./X')`, read later as `lazy(() => load().then(…))`.
                    let before = head.strip_suffix("import(").unwrap_or(head).trim_end();
                    if let Some(arrow) = before.strip_suffix("=>").map(str::trim_end)
                        && let Some(binding) = arrow.strip_suffix("()").map(str::trim_end)
                        && let Some(binding) = binding.strip_suffix('=').map(str::trim_end)
                        && let Some(at) = binding.rfind("const ")
                    {
                        let name = binding[at + "const ".len()..].trim();
                        if !name.is_empty()
                            && name.chars().all(|c| c.is_alphanumeric() || c == '_' || c == '$')
                        {
                            loaders.push((name.to_string(), views.clone()));
                        }
                    }
                }
                // `lazy(() => import('./X'))` reads the module's default: 2.0 exports it by name,
                // so the import hands it on as the default `lazy` takes.
                if let Some(name) = name
                    && head.ends_with("import(")
                    && rest[i + 1 + len + 1..].starts_with(')')
                    && !rest[i + 1 + len + 2..].trim_start().starts_with(".then")
                {
                    out.push(quote);
                    // A view is a node factory, and `lazy` takes a component: one drawing it.
                    if views.iter().any(|v| v == name) {
                        out.push_str(&format!(
                            ").then((m) => ({{ default: (props: Parameters<typeof m.{name}> extends [] ? Record<string, never> : NonNullable<Parameters<typeof m.{name}>[number]>) => toElement((m.{name} as (...args: unknown[]) => ReturnType<typeof m.{name}>)(props)) }}))"
                        ));
                        needs_to_element = true;
                    } else {
                        out.push_str(&format!(").then((m) => ({{ default: m.{name} }}))"));
                    }
                    rest = &rest[i + 1 + len + 2..];
                    continue;
                }
                let statement = &head[head.rfind("import").unwrap_or(head.len())..];
                let mut names = if required {
                    // `const { X } = jest.requireActual(…)`: the names it destructures.
                    let written = if typed_require { context.as_str() } else { head };
                    let line = &written[written.rfind("const ").unwrap_or(written.len())..];
                    line.strip_prefix("const ")
                        .and_then(|l| l.trim_start().strip_prefix('{'))
                        .and_then(|l| l.split_once('}'))
                        .filter(|(_, after)| {
                            after.trim_start().strip_prefix('=').is_some_and(|call| {
                                let call = call.trim_start();
                                (call.starts_with("jest.requireActual") || call.starts_with("require"))
                                    && !call.contains(';')
                            })
                        })
                        .map(|(names, _)| {
                            names
                                .split(',')
                                .map(|part| part.rsplit(':').next().unwrap_or(part).trim().to_string())
                                .filter(|n| !n.is_empty())
                                .collect()
                        })
                        .unwrap_or_default()
                } else {
                    imported_names(statement)
                };
                for part in statement.split(['{', '}', ',']) {
                    let (imported, local) = match part.trim().split_once(" as ") {
                        Some((a, b)) => (a.trim(), b.trim()),
                        None => (part.trim(), part.trim()),
                    };
                    if screen_names[index].iter().any(|n| n == imported) {
                        names.retain(|n| n != local);
                    }
                }
                if screens[index] {
                    let local = match name {
                        Some(name) => statement
                            .split(['{', '}', ','])
                            .map(str::trim)
                            .find_map(|part| part.strip_prefix(&format!("{name} as ")))
                            .map_or(name, str::trim)
                            .to_string(),
                        // `import X from`: the default import's own name.
                        None => statement
                            .strip_prefix("import")
                            .map(|c| c.trim().trim_end_matches("from").trim())
                            .map(|c| c.split([',', '{']).next().unwrap_or("").trim().to_string())
                            .unwrap_or_default(),
                    };
                    names.retain(|n| *n != local);
                }
                drawn.extend(names);
            } else {
                out.push_str(spec);
            }
            out.push(quote);
            rest = &rest[i + 1 + len + 1..];
        }
        out.push_str(rest);
        for (loader, views) in &loaders {
            if let Some(wrapped) = wrap_loaded_views(&out, loader, views) {
                out = wrapped;
                needs_to_element = true;
            }
        }
        if changed {
            // `<X …/>` of a migrated view: `toElement(X({ … }))`.
            let names: Vec<String> = drawn.to_vec();
            let redrawn = bloom_migrate::draw_views_as_nodes(&out, &file.to_string_lossy(), &names);
            let out = redrawn.clone().unwrap_or(out);
            let out = if needs_to_element && redrawn.is_none() {
                bloom_migrate::with_to_element(&out, &file.to_string_lossy()).unwrap_or(out)
            } else {
                out
            };
            let out = props_types(&out, dir, root, &drawn).unwrap_or(out);
            let out = found_by_type(&out, &drawn).unwrap_or(out);
            std::fs::write(&file, &out).map_err(|e| format!("{}: {e}", file.display()))?;
            let shown = file.strip_prefix(root).unwrap_or(&file).display().to_string();
            notes.push(format!("{shown}: imports the .bloom module(s)"));
            if redrawn.is_some() {
                notes.push("  draws the migrated views as toElement(X({ … }))".to_string());
            }
            for name in drawn {
                let tag = format!("<{name}");
                let drawn_as_jsx = out.match_indices(&tag).any(|(i, _)| {
                    !out[i + tag.len()..].starts_with(|c: char| c.is_ascii_alphanumeric() || c == '_')
                });
                if drawn_as_jsx {
                    notes.push(format!(
                        "  draws <{name} …/> as JSX: a view is drawn as toElement({name}({{ … }}))"
                    ));
                }
            }
        }
    }
    notes.extend(rewrite_barrel_importers(root, migrated, &stems)?);
    // A TS platform fork (`X.web.tsx` beside the written `X.bloom`) reads its props interface from
    // `X.d.bloom.ts` now: a slot there is a node or an element, drawn as what it holds.
    for (path, _) in migrated {
        let module = root.join(path);
        let Some(fork) = platform_fork(&module) else { continue };
        if !fork.extension().is_some_and(|e| e == "tsx" || e == "ts") {
            continue;
        }
        let Ok(dts) = std::fs::read_to_string(module.with_extension("d.bloom.ts")) else { continue };
        let slots = bloom_migrate::declared_slots(&dts);
        let Ok(source) = std::fs::read_to_string(&fork) else { continue };
        if let Some(out) = bloom_migrate::draw_fork_slots(&source, &fork.to_string_lossy(), &slots) {
            std::fs::write(&fork, &out).map_err(|e| format!("{}: {e}", fork.display()))?;
            let shown = fork.strip_prefix(root).unwrap_or(&fork).display().to_string();
            notes.push(format!("{shown}: draws the written module's slots as nodes or elements"));
        }
    }
    Ok(notes)
}

/// The length of a template literal (`text` starts at its backtick), its closing backtick
/// included; `${…}` holes (strings and templates in them too) are skipped.
fn template_end(text: &str) -> Option<usize> {
    let bytes = text.as_bytes();
    let mut i = 1;
    while i < bytes.len() {
        match bytes[i] {
            b'\\' => i += 2,
            b'`' => return Some(i + 1),
            b'$' if bytes.get(i + 1) == Some(&b'{') => {
                let mut depth = 1;
                i += 2;
                while i < bytes.len() && depth > 0 {
                    match bytes[i] {
                        b'{' => depth += 1,
                        b'}' => depth -= 1,
                        b'`' => i += template_end(&text[i..])?.saturating_sub(1),
                        quote @ (b'\'' | b'"') => {
                            i += string_len(&text[i..], quote as char).map_or(0, |n| n + 1)
                        }
                        _ => {}
                    }
                    i += 1;
                }
            }
            _ => i += 1,
        }
    }
    None
}

/// The length of a string's text (`text` starts at its opening quote), escapes skipped; `None`
/// when no quote closes it on its line (an apostrophe, not a string).
fn string_len(text: &str, quote: char) -> Option<usize> {
    let mut escaped = false;
    for (at, c) in text[1..].char_indices() {
        match c {
            _ if escaped => escaped = false,
            '\\' => escaped = true,
            '\n' => return None,
            c if c == quote => return Some(at),
            _ => {}
        }
    }
    None
}

/// Whether a quote after `before` (the text before it, trailing whitespace trimmed) opens a
/// string: after a word, only a keyword is followed by one (`from '…'`, `return '…'`); any
/// other word is JSX text (`<Text>Don't</Text>`, `users' list`).
fn opens_string(before: &str) -> bool {
    let word: String = before
        .chars()
        .rev()
        .take_while(|c| c.is_alphanumeric() || *c == '_' || *c == '$')
        .collect::<Vec<_>>()
        .into_iter()
        .rev()
        .collect();
    word.is_empty()
        || matches!(
            word.as_str(),
            "from"
                | "import"
                | "export"
                | "return"
                | "case"
                | "typeof"
                | "in"
                | "of"
                | "await"
                | "yield"
                | "void"
                | "delete"
                | "else"
                | "do"
                | "throw"
                | "new"
                | "instanceof"
                | "extends"
        )
}

/// A test finding a migrated view `X` among what React drew (`root.findByType(X)`,
/// `findAllByType(X)`): react-test-renderer takes an `ElementType`, and a view is a node factory
/// (`(props) => ComposedView`). The test's mock draws each view it mocks as its own element type
/// (`mock_views`), so the search finds it as it did; only its type is not React's, `X as never`.
fn found_by_type(source: &str, views: &[String]) -> Option<String> {
    let mut out = source.to_string();
    // Only a view the test mocks is drawn as an element type of its own: an unmocked one is a
    // node factory React never sees, and a search for it finds nothing either way.
    for name in views.iter().filter(|v| source.contains(&format!("{v}: asView(mod.{v})"))) {
        for call in ["findByType", "findAllByType", "queryByType", "queryAllByType"] {
            let from = format!(".{call}({name})");
            if out.contains(&from) {
                out = out.replace(&from, &format!(".{call}({name} as never)"));
            }
        }
    }
    (out != source).then_some(out)
}

/// `React.ComponentProps<typeof X>` of a migrated view `X`: a view is a node factory, not a
/// component, so its props are the module's `XProps` (its `.d.bloom.ts`), imported beside it.
fn props_types(source: &str, dir: &Path, root: &Path, views: &[String]) -> Option<String> {
    let mut out = source.to_string();
    for name in views {
        let props = format!("{name}Props");
        let forms = [
            format!("React.ComponentProps<typeof {name}>"),
            format!("ComponentProps<typeof {name}>"),
            format!("React.ComponentPropsWithoutRef<typeof {name}>"),
            format!("ComponentPropsWithoutRef<typeof {name}>"),
        ];
        if !forms.iter().any(|f| out.contains(f.as_str())) {
            continue;
        }
        // The import that names it: `import { …X… } from '<spec>.bloom'`.
        let found = out
            .match_indices("import {")
            .map(|(at, _)| (at, out[at..at + out[at..].find('\n').unwrap_or(out.len() - at)].to_string()))
            .find(|(_, l)| {
                (l.contains(".bloom'") || l.contains(".bloom\""))
                    && l.split(['{', '}', ',']).any(|n| n.trim() == name.as_str())
            });
        let Some((line_start, line)) = found else { continue };
        let quote = if line.contains('\'') { '\'' } else { '"' };
        let spec = line.rsplit(quote).nth(1)?.strip_suffix(".bloom")?;
        let stem = if spec.starts_with('.') {
            normalize(&dir.join(spec))
        } else {
            normalize(&root.join(spec.strip_prefix("@/")?))
        };
        let dts = std::fs::read_to_string(stem.with_extension("d.bloom.ts")).unwrap_or_default();
        if !dts.contains(&format!("export interface {props} ")) {
            continue;
        }
        for form in &forms {
            out = out.replace(form.as_str(), &props);
        }
        if !line.contains(&props) {
            let close = line_start + line.find('}')?;
            let before = out[..close].trim_end().len();
            out.insert_str(before, &format!(", type {props}"));
        }
    }
    (out != source).then_some(out)
}

/// The importers of a barrel (`Attachments/index.ts`) that re-exports a migrated module's views
/// (`export { X } from './X.bloom'`): a view taken from the barrel is drawn as a node too,
/// `<X …/>` as `toElement(X({ … }))`, as if it were imported from its module.
fn rewrite_barrel_importers(
    root: &Path,
    migrated: &[(PathBuf, Option<String>)],
    stems: &[PathBuf],
) -> Result<Vec<String>, String> {
    let resolve = |dir: &Path, spec: &str| -> Option<PathBuf> {
        let bare = spec.strip_suffix(".bloom").unwrap_or(spec);
        if bare.starts_with('.') {
            Some(normalize(&dir.join(bare)))
        } else {
            bare.strip_prefix("@/").map(|s| normalize(&root.join(s)))
        }
    };
    // `from '<spec>'` occurrences: (the statement before it, the specifier).
    let specifiers = |source: &str| -> Vec<(usize, String)> {
        let mut out = Vec::new();
        for quote in ["'", "\""] {
            for (at, _) in source.match_indices(&format!("from {quote}")) {
                let start = at + 6;
                if let Some(len) = source[start..].find(quote) {
                    out.push((at, source[start..start + len].to_string()));
                }
            }
        }
        out
    };
    let files = modules(&[root.to_path_buf()], true)?;
    // Barrel stem → the views it re-exports from a migrated module (by their exported names).
    let mut barrels: Vec<(PathBuf, Vec<String>)> = Vec::new();
    for file in &files {
        let Ok(source) = std::fs::read_to_string(file) else { continue };
        let dir = file.parent().unwrap_or(root);
        let mut views = Vec::new();
        for (at, spec) in specifiers(&source) {
            let Some(target) = resolve(dir, &spec) else { continue };
            let Some(index) = stems.iter().position(|s| s == &target) else { continue };
            let head = &source[..at];
            let Some(open) = head.rfind("export") else { continue };
            let statement = &head[open..];
            if !statement.contains('{') || statement.contains("export type") {
                continue;
            }
            let module_views = exported_views(&root.join(migrated[index].0.with_extension("d.bloom.ts")));
            let braces = &statement
                [statement.find('{').unwrap_or(0) + 1..statement.rfind('}').unwrap_or(statement.len())];
            for part in braces.split(',') {
                let part = part.trim().strip_prefix("type ").unwrap_or(part.trim());
                let (from, exported) = match part.split_once(" as ") {
                    Some((a, b)) => (a.trim(), b.trim()),
                    None => (part, part),
                };
                if !exported.is_empty() && module_views.iter().any(|v| v == from) {
                    views.push(exported.to_string());
                }
            }
        }
        if !views.is_empty() {
            let stem = normalize(&file.with_extension(""));
            let stem = if stem.file_name().is_some_and(|n| n == "index") {
                stem.parent().map(Path::to_path_buf).unwrap_or(stem)
            } else {
                stem
            };
            barrels.push((stem, views));
        }
    }
    let mut notes = Vec::new();
    if barrels.is_empty() {
        return Ok(notes);
    }
    for file in &files {
        let Ok(source) = std::fs::read_to_string(file) else { continue };
        let dir = file.parent().unwrap_or(root);
        let mut drawn: Vec<String> = Vec::new();
        for (at, spec) in specifiers(&source) {
            let Some(target) = resolve(dir, &spec) else { continue };
            let target = if target.file_name().is_some_and(|n| n == "index") {
                target.parent().map(Path::to_path_buf).unwrap_or(target)
            } else {
                target
            };
            let Some((_, views)) = barrels.iter().find(|(stem, _)| stem == &target) else { continue };
            let head = &source[..at];
            let Some(open) = head.rfind("import") else { continue };
            let statement = &head[open..];
            for part in statement.split(['{', '}', ',']) {
                let part = part.trim();
                let (imported, local) = match part.split_once(" as ") {
                    Some((a, b)) => (a.trim(), b.trim()),
                    None => (part, part),
                };
                if views.iter().any(|v| v == imported) && !drawn.iter().any(|d| d == local) {
                    drawn.push(local.to_string());
                }
            }
        }
        // `const load = () => import('./barrel')`, read as `load().then((m) => ({ default: m.X }))`
        // for `lazy` (insightsScreens.ts, one chunk of several views): the default draws the view.
        let mut wrapped = source.clone();
        for quote in ['\'', '"'] {
            for (at, _) in source.match_indices(&format!("import({quote}")) {
                let start = at + "import(".len() + 1;
                let Some(len) = source[start..].find(quote) else { continue };
                let Some(target) = resolve(dir, &source[start..start + len]) else { continue };
                let Some((_, views)) = barrels.iter().find(|(stem, _)| stem == &target) else { continue };
                let before = source[..at].trim_end();
                let Some(binding) = before
                    .strip_suffix("=>")
                    .map(str::trim_end)
                    .and_then(|b| b.strip_suffix("()"))
                    .map(str::trim_end)
                    .and_then(|b| b.strip_suffix('='))
                    .map(str::trim_end)
                else {
                    continue;
                };
                let Some(name) = binding.rsplit(' ').next() else { continue };
                if !binding.ends_with(&format!("const {name}"))
                    || name.is_empty()
                    || !name.chars().all(|c| c.is_alphanumeric() || c == '_' || c == '$')
                {
                    continue;
                }
                if let Some(next) = wrap_loaded_views(&wrapped, name, views) {
                    wrapped = next;
                }
            }
        }
        if wrapped != source {
            let wrapped =
                bloom_migrate::with_to_element(&wrapped, &file.to_string_lossy()).unwrap_or(wrapped);
            std::fs::write(file, &wrapped).map_err(|e| format!("{}: {e}", file.display()))?;
            let shown = file.strip_prefix(root).unwrap_or(file).display().to_string();
            notes.push(format!("{shown}: hands `lazy` the barrel's migrated views as components"));
            continue;
        }
        if drawn.is_empty() {
            continue;
        }
        if let Some(redrawn) = bloom_migrate::draw_views_as_nodes(&source, &file.to_string_lossy(), &drawn) {
            std::fs::write(file, &redrawn).map_err(|e| format!("{}: {e}", file.display()))?;
            let shown = file.strip_prefix(root).unwrap_or(file).display().to_string();
            notes.push(format!("{shown}: draws the barrel's migrated views as toElement(X({{ … }}))"));
        }
    }
    Ok(notes)
}

/// The views a migrated module exports, from its declarations
/// (`export declare const X: (props: P) => ComposedView`).
fn exported_views(dts: &Path) -> Vec<String> {
    let Ok(text) = std::fs::read_to_string(dts) else { return Vec::new() };
    text.lines()
        .filter_map(|line| {
            let rest = line.strip_prefix("export declare const ")?;
            let (name, ty) = rest.split_once(": ")?;
            (ty.contains("=> ComposedView") || ty.contains("=> ViewNode")).then(|| name.to_string())
        })
        .collect()
}

/// `loader().then((m) => ({ default: m.X }))` of a view `X` the loader's module exports: `lazy`
/// takes a component, so the default draws it, `(props) => toElement(m.X(props))`.
fn wrap_loaded_views(source: &str, loader: &str, views: &[String]) -> Option<String> {
    let call = format!("{loader}()");
    let mut out = String::with_capacity(source.len());
    let mut rest = source;
    let mut changed = false;
    while let Some(at) = rest.find(&call) {
        let before_ok = rest[..at]
            .chars()
            .next_back()
            .is_none_or(|c| !(c.is_alphanumeric() || c == '_' || c == '$' || c == '.'));
        let after = &rest[at + call.len()..];
        let mut squeezed = String::new();
        let mut taken = 0;
        for (i, c) in after.char_indices() {
            if squeezed.len() > 120 {
                break;
            }
            if !c.is_whitespace() {
                squeezed.push(c);
            }
            taken = i + c.len_utf8();
            if squeezed.ends_with("}))") {
                break;
            }
        }
        let read = squeezed.strip_prefix(".then((").and_then(|r| r.split_once(")=>({default:")).and_then(
            |(m, read)| {
                let view = read.strip_prefix(&format!("{m}."))?.strip_suffix("}))")?;
                views.iter().any(|v| v == view).then(|| (m.to_string(), view.to_string()))
            },
        );
        match read {
            Some((m, view)) if before_ok => {
                out.push_str(&without_loaded_annotation(&rest[..at]));
                out.push_str(&call);
                out.push_str(&format!(
                    ".then(({m}) => ({{ default: (props: Parameters<typeof {m}.{view}> extends [] ? Record<string, never> : NonNullable<Parameters<typeof {m}.{view}>[number]>) => toElement(({m}.{view} as (...args: unknown[]) => ReturnType<typeof {m}.{view}>)(props)) }}))"
                ));
                rest = &after[taken..];
                changed = true;
            }
            _ => {
                out.push_str(&rest[..at + call.len()]);
                rest = after;
            }
        }
    }
    out.push_str(rest);
    changed.then_some(out)
}

/// `before` (the text up to a wrapped `loader()` call) without the arrow's declared result when the
/// call is its body: `(): Promise<{ default: Screens['X'] }> =>` typed the default as the module's
/// export, which is now the view (a node factory), not the component the wrapper gives `lazy`.
fn without_loaded_annotation(before: &str) -> String {
    let trimmed = before.trim_end();
    let Some(head) = trimmed.strip_suffix("=>").map(str::trim_end) else { return before.to_string() };
    let Some(at) = head.rfind("(): Promise<") else { return before.to_string() };
    let annotation = &head[at + "()".len()..];
    // One balanced `Promise<{ default: … }>`, nothing after it.
    let mut depth = 0i32;
    let mut closed_at = None;
    for (i, c) in annotation.char_indices() {
        match c {
            '<' | '{' | '(' | '[' => depth += 1,
            '>' | '}' | ')' | ']' => {
                depth -= 1;
                if depth == 0 && c == '>' {
                    closed_at = Some(i);
                    break;
                }
            }
            _ => {}
        }
    }
    if closed_at != Some(annotation.len() - 1) || !annotation.contains("default") {
        return before.to_string();
    }
    format!("{}() =>{}", &head[..at], &before[trimmed.len()..])
}

/// `call` is the text after the specifier (`, () => …`); none when it mocks no view.
/// `jest.mock(spec, factory)` of a migrated module whose views the factory mocks as React
/// components (`X: (props) => <Text …/>`, `X: 'X'`): each such view's mock is the component drawn
/// as the view's node (`Embed`), since a TS importer now calls the view (`toElement(X({ … }))`).
fn mock_views(call: &str, views: &[String]) -> Option<String> {
    let factory = call.trim_start().strip_prefix(',')?.trim();
    let factory = factory.strip_suffix(',').unwrap_or(factory).trim_end();
    let mocked: Vec<&String> = views
        .iter()
        .filter(|v| {
            call.match_indices(v.as_str()).any(|(i, _)| {
                let before = call[..i].chars().next_back();
                let after = call[i + v.len()..].trim_start();
                !before.is_some_and(|c| c.is_alphanumeric() || c == '_' || c == '.')
                    && (after.starts_with(':') || after.starts_with('(') || after.starts_with(','))
            })
        })
        .collect();
    if factory.is_empty() || mocked.is_empty() {
        return None;
    }
    let fields: Vec<String> = mocked.iter().map(|v| format!("{v}: asView(mod.{v})")).collect();
    let names: Vec<String> = mocked.iter().map(|v| format!("`{v}`")).collect();
    // A function mock is drawn as its own element, so its hooks run while React draws it (a
    // call when the view is made ran them outside any render), and its state is kept between
    // draws (one element type per mock). A node it gives (a mock that was a view already) is drawn.
    let template = r#", () => {
  // @NAMES@: the migrated module's view(s); each mocked component is drawn as the view's node.
  // The language is read when a view is drawn, not here: a factory runs mid-import.
  const mod = (@FACTORY@)() as Record<string, unknown>;
  // Each mocked view is its own element type: the view a TS importer imports is what it finds
  // drawn (`findByType(X)`, `element.type === X`). Called by a view, it is that element; drawn
  // by React (the marker prop), it draws the mock, whose hooks run in that draw. A node the mock
  // gives (a mock that was a view already) is drawn as that node.
  const drawing = '__bloomMockDrawn';
  const asView = (c: unknown) => {
    if (!(typeof c === 'function' || typeof c === 'string' || (typeof c === 'object' && c !== null && '$$typeof' in c))) return c;
    const component = typeof c !== 'function' || Boolean((c as { prototype?: { isReactComponent?: unknown } }).prototype?.isReactComponent);
    const View = (props?: Record<string, unknown>): unknown => {
      // The language's core entry: the root's source pulls in every family (454 modules under
      // jest-expo, seconds on a cold cache); these three are the core's.
      const { Embed, isNode, toElement } = jest.requireActual<typeof import('@oxy.so/bloom-language/core')>('@oxy.so/bloom-language/core');
      const { createElement, isValidElement } = jest.requireActual<typeof import('react')>('react');
      const given: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(props ?? {})) {
        // A node handed in a prop (the view's children) is the element the TS component took.
        if (k !== drawing) given[k] = isNode(v) ? toElement(v) : Array.isArray(v) ? v.map((x, i) => (isNode(x) ? toElement(x, i) : x)) : v;
      }
      if (props?.[drawing] !== true) return Embed(createElement(View as never, { ...given, [drawing]: true }));
      if (component) return createElement(c as never, given);
      const out = (c as (props: object) => unknown)(given);
      return isValidElement(out) || out == null || typeof out === 'string' ? out : toElement(out as never);
    };
    return Object.assign(View, { displayName: (c as { displayName?: string; name?: string }).displayName ?? (c as { name?: string }).name });
  };
  return { ...mod, @FIELDS@ };
}"#;
    Some(
        template
            .replace("@NAMES@", &names.join(", "))
            .replace("@FIELDS@", &fields.join(", "))
            .replace("@FACTORY@", factory),
    )
}

/// `.bloom` modules that import a migrated file's default export (`import { default as X }
/// from "./X"`, as 0.x modules and earlier migrations wrote it) take it by its 2.0 name.
fn rewrite_bloom_importers(
    root: &Path,
    migrated: &[(PathBuf, Option<String>)],
    stems: &[PathBuf],
) -> Result<Vec<String>, String> {
    fn walk(dir: &Path, out: &mut Vec<PathBuf>) -> std::io::Result<()> {
        for entry in std::fs::read_dir(dir)? {
            let entry = entry?;
            let name = entry.file_name().to_string_lossy().into_owned();
            if entry.file_type()?.is_dir() {
                if !name.starts_with('.') && name != "node_modules" {
                    walk(&entry.path(), out)?;
                }
            } else if name.ends_with(".bloom") {
                out.push(entry.path());
            }
        }
        Ok(())
    }
    let mut files = Vec::new();
    walk(root, &mut files).map_err(|e| format!("{}: {e}", root.display()))?;
    let mut notes = Vec::new();
    for file in files {
        let Ok(source) = std::fs::read_to_string(&file) else { continue };
        let dir = file.parent().unwrap_or(root);
        let mut changed = false;
        let lines: Vec<String> = source
            .split_inclusive('\n')
            .map(|line| {
                let Some(rest) = line.strip_prefix("import {") else { return line.to_string() };
                let Some((clause, spec)) = rest.split_once("} from \"") else { return line.to_string() };
                let Some(spec) = spec.split('"').next() else { return line.to_string() };
                if !clause.contains("default as ") {
                    return line.to_string();
                }
                let bare = spec.strip_suffix(".bloom").unwrap_or(spec);
                let target = if bare.starts_with('.') {
                    normalize(&dir.join(bare))
                } else if let Some(s) = bare.strip_prefix("@/") {
                    normalize(&root.join(s))
                } else {
                    return line.to_string();
                };
                let Some(index) = stems.iter().position(|s| s == &target) else { return line.to_string() };
                let Some(name) = migrated[index].1.as_deref() else { return line.to_string() };
                let parts: Vec<String> = clause
                    .split(',')
                    .map(str::trim)
                    .filter(|p| !p.is_empty())
                    .map(|part| match part.strip_prefix("default as ") {
                        Some(local) if local.trim() == name => name.to_string(),
                        Some(local) => format!("{name} as {}", local.trim()),
                        None => part.to_string(),
                    })
                    .collect();
                let rewritten = format!(
                    "import {{ {} }} from \"{spec}\"{}",
                    parts.join(", "),
                    &rest[rest.find(&format!("\"{spec}\"")).map_or(rest.len(), |i| i + spec.len() + 2)..]
                );
                if rewritten != line {
                    changed = true;
                }
                rewritten
            })
            .collect();
        let mut text = lines.concat();
        if let Some(named) = required_defaults_by_name(&text, dir, root, migrated, stems) {
            text = named;
            changed = true;
        }
        if changed {
            std::fs::write(&file, text).map_err(|e| format!("{}: {e}", file.display()))?;
            let shown = file.strip_prefix(root).unwrap_or(&file).display().to_string();
            notes.push(format!("{shown}: imports the migrated default export(s) by name"));
        }
    }
    Ok(notes)
}

/// `require("./X").default` of a migrated module: 2.0 exports its default by name, so the
/// read is `require("./X").Name` (a build-time gate's `__DEV__ ? require(…).default : none`).
fn required_defaults_by_name(
    source: &str,
    dir: &Path,
    root: &Path,
    migrated: &[(PathBuf, Option<String>)],
    stems: &[PathBuf],
) -> Option<String> {
    let mut out = String::with_capacity(source.len());
    let mut rest = source;
    let mut changed = false;
    while let Some(at) = rest.find("require(") {
        let after = &rest[at + "require(".len()..];
        let head = after.trim_start();
        let quote = head.chars().next().filter(|c| *c == '"' || *c == '\'');
        let parsed = quote.and_then(|q| {
            let spec = head[1..].split(q).next()?;
            let after_spec = head[1 + spec.len() + 1..].trim_start();
            // `require("./X",)`, as the formatter breaks a long call: the trailing comma.
            let tail = after_spec.strip_prefix(',').unwrap_or(after_spec).trim_start().strip_prefix(')')?;
            let tail_start = after.len() - tail.len();
            tail.trim_start()
                .strip_prefix(".default")
                .filter(|t| !t.starts_with(|c: char| c.is_alphanumeric() || c == '_'))
                .map(|t| (spec, tail_start, tail.len() - t.len()))
        });
        let Some((spec, tail_start, taken)) = parsed else {
            out.push_str(&rest[..at + "require(".len()]);
            rest = after;
            continue;
        };
        let bare = spec.strip_suffix(".bloom").unwrap_or(spec);
        let target = if bare.starts_with('.') {
            Some(normalize(&dir.join(bare)))
        } else {
            bare.strip_prefix("@/").map(|s| normalize(&root.join(s)))
        };
        let name =
            target.and_then(|t| stems.iter().position(|s| *s == t)).and_then(|i| migrated[i].1.as_deref());
        let Some(name) = name else {
            out.push_str(&rest[..at + "require(".len()]);
            rest = after;
            continue;
        };
        out.push_str(&rest[..at + "require(".len() + tail_start]);
        out.push_str(&format!(".{name}"));
        rest = &after[tail_start + taken..];
        changed = true;
    }
    out.push_str(rest);
    changed.then_some(out)
}

/// `jest.mock(spec, () => () => …)`: the module mocked as a function, TS's default export with
/// interop. 2.0 exports it by name, so the factory gives `{ Name: … }` (a function result only;
/// a module object or a record is kept).
fn mocked_module_function(call: &str, name: &str) -> Option<String> {
    let factory = call.trim_start().strip_prefix(',')?.trim_start();
    let body = factory.strip_prefix("() =>")?.trim_start();
    let arrow = body.starts_with("function")
        || (body.starts_with('(')
            && body.find("=>").is_some_and(|at| {
                let head = &body[..at];
                head.trim_end().ends_with(')') && !head.contains('{')
            }));
    if !arrow {
        return None;
    }
    let lead = &call[..call.len() - call.trim_start().len()];
    Some(format!("{lead}, () => ({{ __esModule: true, {name}: {} }})", body.trim_end()))
}

/// Where the call `text` is inside (after its first argument) closes: the index of its `)`.
fn call_end(text: &str) -> Option<usize> {
    let mut depth = 0usize;
    for (i, c) in text.char_indices() {
        match c {
            '(' | '{' | '[' => depth += 1,
            ')' | '}' | ']' if depth == 0 => return (c == ')').then_some(i),
            ')' | '}' | ']' => depth -= 1,
            _ => {}
        }
    }
    None
}

/// The `import` statement `out` ends inside (at its specifier's opening quote), with its
/// default import `X` (`import X from`, `import X, { … } from`) as `{ name as X }`.
fn named_default_import(out: &mut String, name: &str) {
    let Some(start) = last_statement(out, "import") else { return };
    let Some(from) = out[start..].rfind("from").map(|i| start + i) else { return };
    // The `from` belongs to a later statement (`export { default as X } from`).
    if last_statement(out, "export").is_some_and(|export| export > start) {
        return;
    }
    let clause = out[start + "import".len()..from].trim().to_string();
    if clause.starts_with('{') || clause.starts_with('*') || clause.starts_with("type ") {
        return;
    }
    let (default, rest) = match clause.split_once(',') {
        Some((d, r)) => (d.trim().to_string(), r.trim().to_string()),
        None => (clause.clone(), String::new()),
    };
    if default.is_empty() {
        return;
    }
    let named = if default == name { name.to_string() } else { format!("{name} as {default}") };
    let clause = match rest.strip_prefix('{').and_then(|r| r.strip_suffix('}')) {
        Some(inner) if !inner.trim().is_empty() => format!("{{ {named}, {} }}", inner.trim()),
        _ => format!("{{ {named} }}"),
    };
    out.replace_range(start..from, &format!("import {clause} "));
}

/// A sibling of `path` for another platform (`CameraPage.web.tsx` beside `CameraPage.tsx`, or
/// the other way round). Metro and Jest resolve `X` to the platform's file first.
fn platform_fork(path: &Path) -> Option<PathBuf> {
    const PLATFORMS: [&str; 4] = ["web", "native", "ios", "android"];
    const EXTS: [&str; 4] = ["tsx", "ts", "jsx", "js"];
    let dir = path.parent()?;
    let name = path.file_name()?.to_str()?;
    let (stem, _) = name.rsplit_once('.')?;
    let (base, own) = match stem.rsplit_once('.') {
        Some((base, platform)) if PLATFORMS.contains(&platform) => (base, Some(platform)),
        _ => (stem, None),
    };
    let candidates = PLATFORMS
        .iter()
        .filter(|p| Some(**p) != own)
        .flat_map(|p| EXTS.iter().map(move |ext| format!("{base}.{p}.{ext}")))
        .chain(own.into_iter().flat_map(|_| EXTS.iter().map(|ext| format!("{base}.{ext}"))));
    candidates.map(|c| dir.join(c)).find(|c| c.is_file())
}

/// Where the last statement `keyword` (`import`, `export`) starts in `out`: the word at a line's
/// start, never one in a comment or a string (`(its one \`import()\`)` in a doc comment).
fn last_statement(out: &str, keyword: &str) -> Option<usize> {
    out.rmatch_indices(keyword).map(|(at, _)| at).find(|&at| {
        let line = out[..at].rfind('\n').map_or(0, |i| i + 1);
        out[line..at].trim().is_empty()
            && out[at + keyword.len()..].chars().next().is_some_and(|c| c == ' ' || c == '{' || c == '\n')
    })
}

/// `export { default } from` (a route re-exporting its page) as `export { Name as default } from`;
/// `export { default as X }` as `export { Name as X }`.
fn named_default_export(out: &mut String, name: &str) {
    let Some(start) = last_statement(out, "export") else { return };
    let Some(from) = out[start..].rfind("from").map(|i| start + i) else { return };
    if out[start..from].contains("import") {
        return;
    }
    let clause = out[start + "export".len()..from].trim();
    let Some(inner) = clause.strip_prefix('{').and_then(|c| c.strip_suffix('}')) else { return };
    let items: Vec<String> = inner
        .split(',')
        .map(str::trim)
        .filter(|item| !item.is_empty())
        .map(|item| match item.strip_prefix("default") {
            Some("") => format!("{name} as default"),
            Some(rest) if rest.starts_with(' ') => format!("{name}{rest}"),
            _ => item.to_string(),
        })
        .collect();
    out.replace_range(start..from, &format!("export {{ {} }} ", items.join(", ")));
}

/// The local names an `import … from` statement binds (`import X`, `{ A, B as C }`).
fn imported_names(statement: &str) -> Vec<String> {
    let Some(clause) = statement.strip_prefix("import") else { return Vec::new() };
    let clause = clause.trim().trim_end_matches("from").trim();
    let clause = clause.strip_prefix("type ").unwrap_or(clause);
    let mut names = Vec::new();
    let (default, braces) = match clause.find('{') {
        Some(i) => (&clause[..i], &clause[i + 1..clause.rfind('}').unwrap_or(clause.len())]),
        None => (clause, ""),
    };
    let default = default.trim().trim_end_matches(',').trim();
    if !default.is_empty() && !default.starts_with('*') {
        names.push(default.to_string());
    }
    for part in braces.split(',') {
        let part = part.trim();
        let local = part.rsplit(" as ").next().unwrap_or(part).trim();
        let local = local.strip_prefix("type ").unwrap_or(local);
        if !local.is_empty() {
            names.push(local.to_string());
        }
    }
    names
}

/// `a/./b/../c` as `a/c`, without touching the disk.
fn normalize(path: &Path) -> PathBuf {
    let mut out = PathBuf::new();
    for part in path.components() {
        match part {
            std::path::Component::CurDir => {}
            std::path::Component::ParentDir => {
                out.pop();
            }
            other => out.push(other),
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_re_exported_default_is_exported_by_name() {
        let mut out = "export { default } from ".to_string();
        named_default_export(&mut out, "CameraPage");
        assert_eq!(out, "export { CameraPage as default } from ");
        let mut out = "import X from './a';\nexport { default as Page, other } from ".to_string();
        named_default_export(&mut out, "CameraPage");
        assert_eq!(out, "import X from './a';\nexport { CameraPage as Page, other } from ");
        // An import after the last export is not an export.
        let mut out = "export const a = 1;\nimport X from ".to_string();
        named_default_export(&mut out, "CameraPage");
        assert_eq!(out, "export const a = 1;\nimport X from ");
        // A comment's `import()` is no import statement (insightsScreens.ts's doc comment).
        let comment = "/**\n * Reach it only through `loadInsightsScreens` (its one `import()`).\n */\n";
        let mut out = format!("{comment}export {{ default as PostInsightsSheet }} from ");
        named_default_import(&mut out, "PostInsightsSheet");
        named_default_export(&mut out, "PostInsightsSheet");
        assert_eq!(out, format!("{comment}export {{ PostInsightsSheet as PostInsightsSheet }} from "));
    }

    #[test]
    fn a_test_finds_a_migrated_view_by_its_type() {
        let views = vec!["PostActions".to_string()];
        let source = "return { ...mod, PostActions: asView(mod.PostActions) };\n\
                      const a = root.findByType(PostActions).props;\n\
                      expect(root.findAllByType(PostActions)).toHaveLength(1);\n\
                      root.findByType(PostActionsBar);\nroot.findByType(Other);\n";
        assert_eq!(
            found_by_type(source, &views).as_deref(),
            Some(
                "return { ...mod, PostActions: asView(mod.PostActions) };\n\
                 const a = root.findByType(PostActions as never).props;\n\
                 expect(root.findAllByType(PostActions as never)).toHaveLength(1);\n\
                 root.findByType(PostActionsBar);\nroot.findByType(Other);\n"
            )
        );
        assert_eq!(found_by_type("root.findByType(Other);\n", &views), None);
        // A view the test does not mock is left as it is.
        assert_eq!(found_by_type("root.findByType(PostActions);\n", &views), None);
    }

    fn scratch(name: &str) -> PathBuf {
        let root = std::env::temp_dir().join(format!("bloomc-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(&root).unwrap();
        root
    }

    /// `bloom migrate --write X.bloom` migrated the `.bloom` onto itself and then removed it.
    #[test]
    fn a_named_bloom_or_declaration_file_is_no_module() {
        let root = scratch("named");
        for name in ["X.bloom", "X.d.ts", "X.d.bloom.ts", "Y.tsx"] {
            std::fs::write(root.join(name), "export const a = 1\n").unwrap();
        }
        let named: Vec<PathBuf> =
            ["X.bloom", "X.d.ts", "X.d.bloom.ts", "Y.tsx"].iter().map(|n| root.join(n)).collect();
        assert_eq!(modules(&named, false).unwrap(), vec![root.join("Y.tsx")]);
        let options = MigrateOptions { jobs: 1, write: true, report: false, print: false };
        assert!(migrate(&named[..3], &options).unwrap());
        for name in ["X.bloom", "X.d.ts", "X.d.bloom.ts"] {
            assert_eq!(std::fs::read_to_string(root.join(name)).unwrap(), "export const a = 1\n", "{name}");
        }
        std::fs::remove_dir_all(&root).unwrap();
    }

    /// A write that fails puts back what it wrote and leaves the TS module; one over itself is
    /// refused before anything is written.
    #[test]
    fn a_failed_write_leaves_the_module_as_it_was() {
        let root = scratch("write");
        let module = root.join("Card.tsx");
        std::fs::write(&module, "export const a = 1\n").unwrap();
        // The declarations' path is a directory: that write fails.
        std::fs::create_dir_all(root.join("Card.d.bloom.ts")).unwrap();
        let mut m = refused("x", String::new());
        m.status = Status::Migrated;
        m.bloom = Some("public let a = 1\n".into());
        m.dts = Some("export declare const a: number;\n".into());
        assert!(write_module(&module, &m).is_err());
        assert!(!root.join("Card.bloom").exists());
        assert_eq!(std::fs::read_to_string(&module).unwrap(), "export const a = 1\n");
        std::fs::remove_dir_all(root.join("Card.d.bloom.ts")).unwrap();
        let written = write_module(&module, &m).unwrap();
        assert_eq!(std::fs::read_to_string(root.join("Card.bloom")).unwrap(), "public let a = 1\n");
        written.undo();
        assert!(!root.join("Card.bloom").exists() && !root.join("Card.d.bloom.ts").exists());
        assert!(write_module(&root.join("Card.bloom"), &m).is_err());
        std::fs::remove_dir_all(&root).unwrap();
    }

    /// A file that cannot be read is its own refusal; the batch goes on.
    #[test]
    fn an_unreadable_file_is_refused_not_fatal() {
        let root = scratch("unreadable");
        std::fs::write(root.join("Bad.tsx"), [0xff, 0xfe, 0x00]).unwrap();
        let options = MigrateOptions { jobs: 1, write: true, report: false, print: false };
        assert!(!migrate(&[root.join("Bad.tsx")], &options).unwrap());
        assert!(root.join("Bad.tsx").exists());
        std::fs::remove_dir_all(&root).unwrap();
    }

    /// A route is under its package's `app/`, not under any directory named `app`.
    #[test]
    fn a_route_is_under_the_packages_app() {
        let root = scratch("routes");
        std::fs::create_dir_all(root.join("app/(tabs)")).unwrap();
        std::fs::create_dir_all(root.join("src/features/app")).unwrap();
        std::fs::create_dir_all(root.join("src/app")).unwrap();
        std::fs::write(root.join("package.json"), "{}").unwrap();
        assert!(is_route(&root.join("app/(tabs)/index.tsx")));
        assert!(is_route(&root.join("src/app/_layout.tsx")));
        assert!(!is_route(&root.join("src/features/app/Card.tsx")));
        assert!(!is_route(&root.join("components/Card.tsx")));
        std::fs::remove_dir_all(&root).unwrap();
    }

    /// An apostrophe in JSX text and a quote in a template literal open no string: the
    /// specifiers after them are still read.
    #[test]
    fn jsx_text_and_templates_open_no_string() {
        assert_eq!(string_len("'./X' + y", '\''), Some(3));
        assert_eq!(string_len("'t \\'s' x", '\''), Some(5));
        assert_eq!(string_len("'t\nx'", '\''), None);
        assert_eq!(template_end("`it's ${a ? '`' : \"b\"} x` rest"), Some(25));
        assert!(opens_string("from") && opens_string("(") && opens_string(""));
        assert!(!opens_string("<Text>Don") && !opens_string("users"));
        let root = scratch("scanner");
        let caller = root.join("Feed.tsx");
        std::fs::write(
            &caller,
            "import { Chip } from './Chip';\n\
             const a = <Text>Don't {`it's ${'x'}`}</Text>;\n\
             const Lazy = lazy(() => import('./Chip'));\n\
             jest.mock('./Chip');\n",
        )
        .unwrap();
        rewrite_importers(&root, &[(PathBuf::from("Chip.bloom"), None)]).unwrap();
        let out = std::fs::read_to_string(&caller).unwrap();
        std::fs::remove_dir_all(&root).unwrap();
        assert_eq!(
            out,
            "import { Chip } from './Chip.bloom';\n\
             const a = <Text>Don't {`it's ${'x'}`}</Text>;\n\
             const Lazy = lazy(() => import('./Chip.bloom'));\n\
             jest.mock('./Chip.bloom');\n"
        );
    }

    #[test]
    fn a_platform_sibling_is_a_fork() {
        let root = std::env::temp_dir().join(format!("bloomc-forks-{}", std::process::id()));
        std::fs::create_dir_all(&root).unwrap();
        for name in ["Camera.tsx", "Camera.web.tsx", "Alone.tsx"] {
            std::fs::write(root.join(name), "").unwrap();
        }
        assert_eq!(platform_fork(&root.join("Camera.tsx")), Some(root.join("Camera.web.tsx")));
        assert_eq!(platform_fork(&root.join("Camera.web.tsx")), Some(root.join("Camera.tsx")));
        assert_eq!(platform_fork(&root.join("Alone.tsx")), None);
        std::fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn a_0x_default_export_is_imported_and_mocked_by_name() {
        let root = std::env::temp_dir().join(format!("bloomc-importers-{}", std::process::id()));
        std::fs::create_dir_all(root.join("Post")).unwrap();
        let caller = root.join("Feed.tsx");
        std::fs::write(
            &caller,
            "// The row's chip, and the warning's.\n\
             import Chip from './Post/LaneChip.bloom';\n\
             import { Other } from './Post/Other.bloom';\n\
             /* drags ESM in at import time */\n\
             jest.mock('@/Post/LaneChip.bloom', () => ({ __esModule: true, default: () => null }));\n",
        )
        .unwrap();
        let notes =
            rewrite_importers(&root, &[(PathBuf::from("Post/LaneChip.bloom"), Some("LaneChip".into()))])
                .unwrap();
        let out = std::fs::read_to_string(&caller).unwrap();
        std::fs::remove_dir_all(&root).unwrap();
        assert_eq!(notes, vec!["Feed.tsx: imports the .bloom module(s)".to_string()]);
        assert_eq!(
            out,
            "// The row's chip, and the warning's.\n\
             import { LaneChip as Chip } from './Post/LaneChip.bloom';\n\
             import { Other } from './Post/Other.bloom';\n\
             /* drags ESM in at import time */\n\
             jest.mock('@/Post/LaneChip.bloom', () => ({ __esModule: true, LaneChip: () => null }));\n"
        );
    }

    #[test]
    fn a_barrel_loader_drops_the_result_it_declared_for_the_view() {
        let source = "export const loadRecap = (): Promise<{\n  default: Screens['Recap'];\n}> =>\n  load().then((module) => ({ default: module.Recap }));\n\
                      export const loadOther = () => load().then((m) => ({ default: m.Other }));\n";
        let out = wrap_loaded_views(source, "load", &["Recap".to_string()]).unwrap();
        assert!(
            out.starts_with("export const loadRecap = () =>\n  load().then((module) => ({ default: (props: "),
            "{out}"
        );
        assert!(out.contains("loadOther = () => load().then((m) => ({ default: m.Other }))"), "{out}");
    }

    #[test]
    fn a_lazily_imported_default_view_is_drawn_by_a_component() {
        let root = std::env::temp_dir().join(format!("bloomc-lazy-default-{}", std::process::id()));
        std::fs::create_dir_all(root.join("insights")).unwrap();
        std::fs::write(
            root.join("insights/InsightsView.d.bloom.ts"),
            "export declare const InsightsView: (props: InsightsViewProps) => ComposedView;\n",
        )
        .unwrap();
        let caller = root.join("insights/LazyInsightsView.tsx");
        std::fs::write(
            &caller,
            "import { lazy } from 'react';\n\nconst View = lazy(() => import('./InsightsView'));\n",
        )
        .unwrap();
        rewrite_importers(
            &root,
            &[(PathBuf::from("insights/InsightsView.bloom"), Some("InsightsView".into()))],
        )
        .unwrap();
        let out = std::fs::read_to_string(&caller).unwrap();
        std::fs::remove_dir_all(&root).unwrap();
        assert!(
            out.contains("import('./InsightsView.bloom').then((m) => ({ default: (props: Parameters<typeof m.InsightsView> extends [] ? Record<string, never> : NonNullable<Parameters<typeof m.InsightsView>[number]>) => toElement((m.InsightsView as (...args: unknown[]) => ReturnType<typeof m.InsightsView>)(props)) }))"),
            "{out}"
        );
        assert!(out.contains("toElement"), "{out}");
    }

    #[test]
    fn a_lazily_imported_named_view_over_lines_is_drawn_by_a_component() {
        let root = std::env::temp_dir().join(format!("bloomc-lazy-named-{}", std::process::id()));
        std::fs::create_dir_all(root.join("ops")).unwrap();
        std::fs::write(
            root.join("ops/Settings.d.bloom.ts"),
            "export declare const Settings: (props: SettingsProps) => ComposedView;\n",
        )
        .unwrap();
        let caller = root.join("Lazy.tsx");
        std::fs::write(
            &caller,
            "import { lazy } from 'react';\n\nconst S = lazy(() =>\n  import('./ops/Settings').then((module) => ({\n    default: module.Settings,\n  })),\n);\n",
        )
        .unwrap();
        rewrite_importers(&root, &[(PathBuf::from("ops/Settings.bloom"), Some("Settings".into()))]).unwrap();
        let out = std::fs::read_to_string(&caller).unwrap();
        std::fs::remove_dir_all(&root).unwrap();
        assert!(
            out.contains("default: (props: Parameters<typeof module.Settings> extends [] ? Record<string, never> : NonNullable<Parameters<typeof module.Settings>[number]>) => toElement((module.Settings as (...args: unknown[]) => ReturnType<typeof module.Settings>)(props))"),
            "{out}"
        );
    }

    #[test]
    fn a_view_required_in_app_code_is_a_component_drawing_it() {
        let root = std::env::temp_dir().join(format!("bloomc-require-view-{}", std::process::id()));
        std::fs::create_dir_all(root.join("payments")).unwrap();
        std::fs::write(
            root.join("payments/Playground.d.bloom.ts"),
            "export declare const Playground: (props: PlaygroundProps) => ComposedView;\n",
        )
        .unwrap();
        let caller = root.join("route.tsx");
        std::fs::write(
            &caller,
            "import type { ComponentType } from 'react';\n\n\
             const Screen: ComponentType | null = __DEV__ ? require('./payments/Playground').default : null;\n",
        )
        .unwrap();
        rewrite_importers(&root, &[(PathBuf::from("payments/Playground.bloom"), Some("Playground".into()))])
            .unwrap();
        let out = std::fs::read_to_string(&caller).unwrap();
        std::fs::remove_dir_all(&root).unwrap();
        assert!(
            out.contains("__DEV__ ? ((props: object) => toElement(require('./payments/Playground.bloom').Playground(props as never))) : null"),
            "{out}"
        );
        assert!(out.contains("import { toElement } from '@oxy.so/bloom-language/core';"), "{out}");
    }

    #[test]
    fn a_views_component_props_are_its_props_type() {
        let root = std::env::temp_dir().join(format!("bloomc-props-type-{}", std::process::id()));
        std::fs::create_dir_all(root.join("editor")).unwrap();
        std::fs::write(
            root.join("editor/ArticleEditor.d.bloom.ts"),
            "export interface ArticleEditorProps {\n  readonly title: string;\n}\n\
             export declare const ArticleEditor: (props: ArticleEditorProps) => ComposedView;\n",
        )
        .unwrap();
        let caller = root.join("editor/ArticleEditor.test.tsx");
        std::fs::write(
            &caller,
            "import React from 'react';\nimport { ArticleEditor } from './ArticleEditor';\n\n\
             function draw(props: Partial<React.ComponentProps<typeof ArticleEditor>>) {\n  \
             return <ArticleEditor title=\"a\" {...props} />;\n}\n",
        )
        .unwrap();
        rewrite_importers(&root, &[(PathBuf::from("editor/ArticleEditor.bloom"), None)]).unwrap();
        let out = std::fs::read_to_string(&caller).unwrap();
        std::fs::remove_dir_all(&root).unwrap();
        assert!(out.contains("Partial<ArticleEditorProps>"), "{out}");
        assert!(
            out.contains("import { ArticleEditor, type ArticleEditorProps } from './ArticleEditor.bloom'"),
            "{out}"
        );
    }

    #[test]
    fn a_mock_factory_requiring_the_default_takes_it_by_name() {
        let root = std::env::temp_dir().join(format!("bloomc-require-{}", std::process::id()));
        std::fs::create_dir_all(root.join("Attachments")).unwrap();
        let caller = root.join("embed.test.tsx");
        std::fs::write(
            &caller,
            "jest.mock('./Attachments', () => ({\n  \
               Embed: require('./Attachments/Embed').default,\n  \
               Other: require('./Attachments/Embed').defaultValue,\n\
             }));\n",
        )
        .unwrap();
        rewrite_importers(&root, &[(PathBuf::from("Attachments/Embed.bloom"), Some("Embed".into()))])
            .unwrap();
        let out = std::fs::read_to_string(&caller).unwrap();
        std::fs::remove_dir_all(&root).unwrap();
        assert_eq!(
            out,
            "jest.mock('./Attachments', () => ({\n  \
               Embed: require('./Attachments/Embed.bloom').Embed,\n  \
               Other: require('./Attachments/Embed.bloom').defaultValue,\n\
             }));\n"
        );
    }

    #[test]
    fn a_typed_require_actual_is_a_specifier_and_its_views_are_drawn_as_nodes() {
        let root = std::env::temp_dir().join(format!("bloomc-typed-require-{}", std::process::id()));
        std::fs::create_dir_all(root.join("Notes")).unwrap();
        std::fs::write(
            root.join("Notes/Card.d.bloom.ts"),
            "export declare const Card: (props: CardProps) => ComposedView;\n",
        )
        .unwrap();
        let caller = root.join("flows.test.tsx");
        std::fs::write(
            &caller,
            "import { render } from './render';\n\
             const { t } = useT();\n\
             it('draws', () => {\n  \
               const { Card } =\n    \
                 jest.requireActual<typeof import('./Notes/Card')>('./Notes/Card');\n  \
               render(<Card note={1} />);\n\
             });\n",
        )
        .unwrap();
        rewrite_importers(&root, &[(PathBuf::from("Notes/Card.bloom"), None)]).unwrap();
        let out = std::fs::read_to_string(&caller).unwrap();
        std::fs::remove_dir_all(&root).unwrap();
        assert!(
            out.contains("jest.requireActual<typeof import('./Notes/Card.bloom')>('./Notes/Card.bloom')"),
            "{out}"
        );
        assert!(out.contains("toElement(Card({ note: 1 }))"), "{out}");
    }

    /// A mocked view reads the language from its core entry, never the root: under jest-expo the
    /// root's source transforms every family on the mock's first draw (17.5 s on a cold cache).
    #[test]
    fn a_mocked_view_reads_the_language_from_its_core() {
        let out = super::mock_views(", () => ({ Card: 'Card' })", &["Card".to_string()]).unwrap();
        assert!(
            out.contains("jest.requireActual<typeof import('@oxy.so/bloom-language/core')>('@oxy.so/bloom-language/core')"),
            "{out}"
        );
        assert!(!out.contains("('@oxy.so/bloom-language')"), "{out}");
    }
}

#[cfg(test)]
mod route_shim_tests {
    use super::route_shim;

    #[test]
    fn a_route_under_app_keeps_a_file_expo_router_finds() {
        let root = std::env::temp_dir().join(format!("bloom-route-shim-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let app = root.join("frontend/app");
        std::fs::create_dir_all(app.join("(app)/c/[username]/__tests__")).unwrap();
        std::fs::create_dir_all(root.join("frontend/components")).unwrap();
        std::fs::write(root.join("frontend/Package.bloom"), "").unwrap();
        assert_eq!(
            route_shim(&app.join("(app)/c/[username]/shop.tsx")).as_deref(),
            Some(
                "// `/c/[username]/shop`: the screen is `shop.bloom`, beside this file. Expo Router's route discovery\n\
                 // (`expo-router/_ctx*`) matches `.[tj]sx?` files only, so this file is the route it finds.\n\
                 export { default } from './shop.bloom';\n"
            )
        );
        let layout = route_shim(&app.join("(app)/explore/_layout.tsx")).unwrap();
        assert!(
            layout.starts_with("// The `/explore` layout: it is `_layout.bloom`, beside this file."),
            "{layout}"
        );
        // A platform's file re-exports its own `.bloom`; an index is its folder's address.
        let deck = route_shim(&app.join("(app)/deck.web.tsx")).unwrap();
        assert!(deck.starts_with("// `/deck`: the screen is `deck.web.bloom`"), "{deck}");
        assert!(deck.ends_with("export { default } from './deck.web.bloom';\n"), "{deck}");
        assert!(route_shim(&app.join("index.tsx")).unwrap().starts_with("// `/`: the screen"));
        // Not a route: a test under `app/`, a module outside it.
        assert_eq!(route_shim(&app.join("(app)/c/[username]/__tests__/shop.test.tsx")), None);
        assert_eq!(route_shim(&root.join("frontend/components/Row.tsx")), None);
        let _ = std::fs::remove_dir_all(&root);
    }
}

#[cfg(test)]
mod duplicate_name_tests {
    use super::{public_names, ts_exports};

    #[test]
    fn reads_a_ts_modules_own_exports() {
        let ts = "export interface PostMenuActions {}\nexport const X = actions(f);\nexport async function load() {}\n\
                  export { a, b as c, type D };\nexport { e } from './e';\nexport default function Z() {}\n";
        assert_eq!(ts_exports(ts), ["PostMenuActions", "X", "load", "a", "c", "D"]);
    }

    #[test]
    fn reads_a_bloom_modules_public_names() {
        let bloom = "public struct PostMenuActions: MenuActions {\n}\n@jsOptions public func f(a: Int) {}\n\
                     pub view V() {}\nprivate let x = 1\nlet y = 2\n";
        assert_eq!(public_names(bloom), ["PostMenuActions", "f", "V"]);
    }
}
