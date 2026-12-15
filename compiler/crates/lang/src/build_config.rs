//! The build's configuration (ADR 0012, the first piece of build variants): `bloom.json`'s `config`, values the app
//! reads as `BuildConfig.<key>`, each one the value of the build it is compiled into.
//!
//! ```jsonc
//! "config": {
//!   // One value for a debug build and one for a release build.
//!   "api": { "debug": "http://localhost:4140", "release": "https://api.example.com" },
//!   // The same value in every build.
//!   "supportEmail": "help@example.com",
//! }
//! ```
//!
//! The toolchain writes the module `BuildConfig` from it (`.bloom/config/BuildConfig/BuildConfig.bloom`, ordinary Bloom,
//! as it writes `Routes` from `app/`): a struct of `public static let`s whose per-build values stand under `#if DEBUG`,
//! so every backend (the web, Android, iOS) compiles the one value its build selects, and `bloom check`, which reads
//! `DEBUG` both ways, checks both. A key that names a value for one build and not the other is B0818: no build ever
//! falls back to another build's value. A variant (ADR 0012's `variants`) will be one more name beside `debug` and
//! `release`, read as `#if <FLAG>` in the same file, with no second mechanism.

use std::path::Path;

use crate::ast::Span;
use crate::diagnostic::{Diagnostic, closest};
use crate::file_routes::Problem;
use crate::jsonc::{Json, Kind};
use crate::package::Manifest;

/// The module the toolchain writes the configuration into.
pub const MODULE: &str = "BuildConfig";
/// Its folder, relative to the package root.
pub const DIR: &str = ".bloom/config/BuildConfig";
/// Its one file, relative to the package root.
pub const FILE: &str = ".bloom/config/BuildConfig/BuildConfig.bloom";
/// The builds a value may differ by.
pub const BUILDS: &[&str] = &["debug", "release"];

/// One value of the configuration: a string, an integer, a number with a fraction or a flag.
#[derive(Debug, Clone, PartialEq)]
pub enum Value {
    Str(String),
    Int(i64),
    Double(f64),
    Bool(bool),
}

impl Value {
    /// Its Bloom type.
    pub fn type_name(&self) -> &'static str {
        match self {
            Value::Str(_) => "String",
            Value::Int(_) => "Int",
            Value::Double(_) => "Double",
            Value::Bool(_) => "Bool",
        }
    }

    /// Its Bloom literal.
    fn literal(&self) -> String {
        match self {
            Value::Str(text) => {
                let mut out = String::with_capacity(text.len() + 2);
                out.push('"');
                for c in text.chars() {
                    match c {
                        '\\' => out.push_str("\\\\"),
                        '"' => out.push_str("\\\""),
                        '$' => out.push_str("\\$"),
                        '\n' => out.push_str("\\n"),
                        '\t' => out.push_str("\\t"),
                        '\r' => out.push_str("\\u{D}"),
                        c if c.is_control() => out.push_str(&format!("\\u{{{:X}}}", c as u32)),
                        c => out.push(c),
                    }
                }
                out.push('"');
                out
            }
            Value::Int(n) => n.to_string(),
            Value::Double(n) => {
                let text = n.to_string();
                if text.contains(['.', 'e', 'E']) { text } else { format!("{text}.0") }
            }
            Value::Bool(b) => b.to_string(),
        }
    }
}

/// One key of the configuration and its value in each build.
#[derive(Debug, Clone, PartialEq)]
pub struct Entry {
    pub key: String,
    pub debug: Value,
    pub release: Value,
}

/// A B0818 of `config`, with the line that says how to fix it.
fn error(span: Span, message: impl Into<String>, help: impl Into<String>) -> Diagnostic {
    Diagnostic::error("B0818", span, message).help(help).toolchain("bloomjson")
}

/// Whether `key` names a Bloom constant: a lowercase letter, then letters and digits.
fn is_key(key: &str) -> bool {
    let mut chars = key.chars();
    chars.next().is_some_and(|c| c.is_ascii_lowercase()) && chars.all(|c| c.is_ascii_alphanumeric())
}

/// One scalar of the configuration, none (with its error) for anything else.
fn scalar(key: &str, json: &Json, errors: &mut Vec<Diagnostic>) -> Option<Value> {
    match &json.kind {
        Kind::Str(text) => Some(Value::Str(text.clone())),
        Kind::Bool(b) => Some(Value::Bool(*b)),
        Kind::Number(n) if n.fract() == 0.0 && n.abs() < 9.0e15 => Some(Value::Int(*n as i64)),
        Kind::Number(n) => Some(Value::Double(*n)),
        _ => {
            errors.push(
                error(
                    json.span,
                    format!("the build configuration `{key}` is a string, a number or a flag"),
                    "write one value for every build, or `{ \"debug\": …, \"release\": … }` for one per build",
                )
                .label(format!("this is {}", json.describe())),
            );
            None
        }
    }
}

/// Reads `config` (`bloom.json`'s): its entries in source order, each with a value for every build. What is wrong is
/// added to `errors` and that key left out.
pub fn read(config: &Json, errors: &mut Vec<Diagnostic>) -> Vec<Entry> {
    let Kind::Object(members) = &config.kind else {
        errors.push(
            Diagnostic::error("B0811", config.span, "`config` is an object of values by name")
                .label(format!("this is {}", config.describe()))
                .help("write `{ \"api\": { \"debug\": \"http://localhost:4140\", \"release\": \"https://api.example.com\" } }`")
                .toolchain("bloomjson"),
        );
        return Vec::new();
    };
    let mut entries = Vec::new();
    for (key, key_span, value) in members {
        if !is_key(key) {
            errors.push(
                error(
                    *key_span,
                    format!("`{key}` cannot name a build configuration value"),
                    "start it with a lowercase letter, then letters and digits: `apiURL`, `supportEmail`",
                )
                .label("the app reads it as `BuildConfig.<key>`"),
            );
            continue;
        }
        let entry = match &value.kind {
            Kind::Object(builds) => {
                for (build, build_span, _) in builds {
                    if !BUILDS.contains(&build.as_str()) {
                        let near = closest(build, BUILDS.iter().copied());
                        errors.push(
                            Diagnostic::error(
                                "B0811",
                                *build_span,
                                format!("the build configuration `{key}` has no build \"{build}\""),
                            )
                            .label("a value differs only between a debug and a release build")
                            .maybe_help(near.map(|near| format!("did you mean \"{near}\"?")))
                            .toolchain("bloomjson"),
                        );
                    }
                }
                let of = |build: &str, errors: &mut Vec<Diagnostic>| match value.get(build) {
                    Some(json) => scalar(key, json, errors),
                    None => {
                        errors.push(
                            error(
                                *key_span,
                                format!("the build configuration `{key}` has no value for a {build} build"),
                                format!("add `\"{build}\": …` beside the other build's value"),
                            )
                            .label("a value for one build is never taken for another"),
                        );
                        None
                    }
                };
                let debug = of("debug", errors);
                let release = of("release", errors);
                match (debug, release) {
                    (Some(debug), Some(release)) if debug.type_name() == release.type_name() => {
                        Some(Entry { key: key.clone(), debug, release })
                    }
                    (Some(debug), Some(release)) => {
                        errors.push(
                            error(
                                value.span,
                                format!(
                                    "the build configuration `{key}` is a {} in a debug build and a {} in a release build",
                                    debug.type_name(),
                                    release.type_name()
                                ),
                                "give both builds a value of the same type",
                            )
                            .label(format!("`BuildConfig.{key}` has one type")),
                        );
                        None
                    }
                    _ => None,
                }
            }
            _ => scalar(key, value, errors).map(|v| Entry { key: key.clone(), debug: v.clone(), release: v }),
        };
        entries.extend(entry);
    }
    entries
}

/// The module `BuildConfig` that `entries` give.
pub fn source(entries: &[Entry]) -> String {
    let mut out = String::from(
        "// Written by bloom from bloom.json's `config` (ADR 0012). Do not edit: change bloom.json.\n\n/// The build's configuration: each value the one bloom.json's `config` names for this build.\npublic struct BuildConfig {\n",
    );
    for entry in entries {
        let ty = entry.debug.type_name();
        if entry.debug == entry.release {
            out.push_str(&format!("  public static let {}: {ty} = {}\n", entry.key, entry.debug.literal()));
        } else {
            out.push_str(&format!(
                "#if DEBUG\n  public static let {key}: {ty} = {}\n#else\n  public static let {key}: {ty} = {}\n#endif\n",
                entry.debug.literal(),
                entry.release.literal(),
                key = entry.key,
            ));
        }
    }
    out.push_str("}\n");
    out
}

/// Writes the module `BuildConfig` of the package at `root` when it changed, and takes it away when the package has no
/// `config` any more.
pub fn sync(root: &Path, manifest: &Manifest) -> Vec<Problem> {
    let out = root.join(FILE);
    let Some(entries) = manifest.config.as_ref().filter(|_| manifest.layout) else {
        if out.is_file() && std::fs::remove_file(&out).is_ok() {
            crate::ts::files_changed();
        }
        return Vec::new();
    };
    let text = source(entries);
    if std::fs::read_to_string(&out).ok().as_deref() == Some(text.as_str()) {
        return Vec::new();
    }
    if let Some(parent) = out.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    match std::fs::write(&out, &text) {
        Ok(()) => {
            crate::ts::files_changed();
            Vec::new()
        }
        Err(e) => vec![Problem {
            code: "B0818",
            file: out,
            message: e.to_string(),
            help: "the toolchain writes this file from bloom.json's `config`".into(),
        }],
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn parsed(text: &str) -> (Vec<Entry>, Vec<Diagnostic>) {
        let json = crate::jsonc::parse(text).unwrap();
        let mut errors = Vec::new();
        let entries = read(&json, &mut errors);
        (entries, errors)
    }

    #[test]
    fn a_value_per_build_stands_under_debug_and_one_for_every_build_does_not() {
        let (entries, errors) = parsed(
            r#"{ "api": { "debug": "http://localhost:4140", "release": "https://api.example.com" }, "pageSize": 20, "ratio": 1.5, "beta": false }"#,
        );
        assert!(errors.is_empty(), "{errors:?}");
        let text = source(&entries);
        assert!(text.contains("public struct BuildConfig {\n"), "{text}");
        assert!(
            text.contains("#if DEBUG\n  public static let api: String = \"http://localhost:4140\"\n#else\n  public static let api: String = \"https://api.example.com\"\n#endif\n"),
            "{text}"
        );
        assert!(text.contains("  public static let pageSize: Int = 20\n"), "{text}");
        assert!(text.contains("  public static let ratio: Double = 1.5\n"), "{text}");
        assert!(text.contains("  public static let beta: Bool = false\n"), "{text}");
    }

    #[test]
    fn a_string_is_escaped_as_a_bloom_literal() {
        let (entries, _) = parsed(r#"{ "motto": "say \"hi\" to $name\\\n" }"#);
        assert!(source(&entries).contains(r#"= "say \"hi\" to \$name\\\n""#), "{}", source(&entries));
    }

    #[test]
    fn a_build_without_its_value_is_an_error_never_the_other_builds_value() {
        let (entries, errors) = parsed(r#"{ "api": { "debug": "http://localhost:4140" } }"#);
        assert!(entries.is_empty());
        assert_eq!(errors.len(), 1, "{errors:?}");
        assert_eq!(errors[0].code, "B0818");
        assert!(errors[0].message.contains("no value for a release build"), "{}", errors[0].message);
    }

    #[test]
    fn mistakes_are_named() {
        let (_, errors) = parsed(
            r#"{ "Api": "x", "api": { "debug": 1, "release": "x" }, "list": [1], "url": { "debug": "a", "release": "b", "relase": "c" } }"#,
        );
        let messages: Vec<&str> = errors.iter().map(|d| d.message.as_str()).collect();
        assert!(messages.iter().any(|m| m.contains("`Api` cannot name")), "{messages:?}");
        assert!(
            messages.iter().any(|m| m.contains("is a Int in a debug build and a String")),
            "{messages:?}"
        );
        assert!(
            messages.iter().any(|m| m.contains("`list` is a string, a number or a flag")),
            "{messages:?}"
        );
        let unknown = errors.iter().find(|d| d.message.contains("no build \"relase\"")).unwrap();
        assert!(unknown.help.as_deref().unwrap_or("").contains("release"), "{unknown:?}");
    }
}
