//! `bloomc build <package> --out <dir> --lib`: a Bloom package as a plain npm library. Each
//! module is JavaScript (`X.js`, its types erased) beside its declarations (`X.d.ts`), the
//! standard library files it reaches are compiled in (`std/Bloom/`), and every relative
//! specifier names the `.js` file Node resolves: tsc and Node consume `out/` as any package,
//! with no Bloom plugin (ADR 0004 G2).

use std::collections::{BTreeMap, BTreeSet};
use std::path::{Path, PathBuf};
use std::time::Instant;

use crate::build::{BuildOptions, report};
use crate::files::{bloom_files, normalize, relative};

/// Where the standard library's compiled files go in the output.
const STD_OUT: &str = "std/Bloom";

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
    let dir = std::path::absolute(dir).map_err(|e| format!("{}: {e}", dir.display()))?;
    let out = std::path::absolute(out).map_err(|e| format!("{}: {e}", out.display()))?;
    let std_dir = bloom_lang::stdlib::dir(&dir);
    let compile_options = bloom_lang::Options {
        root: Some(dir.clone()),
        platform: options.platform,
        dev: options.dev,
        ..bloom_lang::Options::default()
    };
    // The package's own modules, then each standard library file they reach.
    let mut queue: Vec<PathBuf> =
        bloom_files(std::slice::from_ref(&dir))?.into_iter().filter(|p| !p.starts_with(&std_dir)).collect();
    if queue.is_empty() {
        return Err(format!("{}: no .bloom files", dir.display()));
    }
    // The language's string helpers (`@oxy.so/bloom-language/text`), compiled in: the library
    // needs no `@oxy.so/bloom-language`, which brings React's peers.
    let text_dir = out.join(STD_OUT).join("language");
    for (name, source) in bloom_lang::stdlib::LANGUAGE_TEXT {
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
    let (mut errors, mut warnings, mut modules) = (0, 0, 0);
    while let Some(file) = queue.pop() {
        let file = normalize(&file);
        if !seen.insert(file.clone()) {
            continue;
        }
        let target = target_of(&file, &dir, &std_dir, &out)?;
        let source = std::fs::read_to_string(&file).map_err(|e| format!("{}: {e}", file.display()))?;
        let (code, dts) = if file.extension().is_some_and(|e| e == "bloom") {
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
        let mut reached = Vec::new();
        let mut missing = Vec::new();
        // TypeScript keeps its type imports: the language's types are the library's own there.
        let ts = emit == Emit::Ts;
        let mut map = |specifier: &str| {
            mapped(specifier, &file, &dir, &std_dir, &out, &target, &mut reached, &mut missing, ts)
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
                return Err(format!("{}: cannot find the module {missing}", file.display()));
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
            mapped(specifier, &file, &dir, &std_dir, &out, &target, &mut typed, &mut Vec::new(), true)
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
            return Err(format!("{}: cannot find the module {missing}", file.display()));
        }
        write(&with_suffix(&target, ".js"), &js)?;
        write(&with_suffix(&target, ".d.ts"), &dts)?;
        written.insert(target, ());
        queue.extend(reached);
        queue.extend(typed);
    }
    // The output is ES modules: a package that has no `type` of its own reads them so.
    let manifest = out.join("package.json");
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

/// The output path of `file`, without its extension: the package's own under its relative
/// path, the standard library's under `std/Bloom/`.
fn target_of(file: &Path, dir: &Path, std_dir: &Path, out: &Path) -> Result<PathBuf, String> {
    let (base, rel) = match file.strip_prefix(std_dir) {
        Ok(rel) => (out.join(STD_OUT), rel.to_path_buf()),
        Err(_) => (out.to_path_buf(), relative(file, dir)),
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
    std_dir: &Path,
    out: &Path,
    target: &Path,
    reached: &mut Vec<PathBuf>,
    missing: &mut Vec<String>,
    declaration: bool,
) -> Option<String> {
    if specifier == "@oxy.so/bloom-language/text" {
        let to = out.join(STD_OUT).join("language/text");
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
    let Some(source) = resolve(&from.join(specifier)) else {
        missing.push(specifier.to_string());
        return None;
    };
    let to = target_of(&source, dir, std_dir, out).ok()?;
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

/// The source file a specifier names: as written (`X.bloom`, `X.ts`), or with `.ts` added
/// (`./runtime`, `./generated/graphemes.generated`).
fn resolve(path: &Path) -> Option<PathBuf> {
    let path = normalize(path);
    if path.is_file() {
        return Some(path);
    }
    let with_ts = PathBuf::from(format!("{}.ts", path.display()));
    if with_ts.is_file() {
        return Some(with_ts);
    }
    None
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
