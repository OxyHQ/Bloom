//! Localization checked at compile time (ADR 0002, section 3).
//!
//! A package's catalogs are `Resources/Localizable/<locale>.json`, each an object of
//! key → string (or plural forms: `{ "one": "…", "other": "…" }`, `{count}` and `{name}`
//! placeholders). With catalogs present:
//!
//! - `String(localized: "feed.empty")` is the key's string in the preferred locale; a key
//!   the base catalog (`en`, else the first) lacks is an error (B0840);
//! - `Text("feed.title")` with a key of the base catalog shows the localized string; a
//!   literal that looks like a key (dotted, no spaces) and is not one warns (B0841);
//! - a key some other catalog lacks warns (B0842), naming the catalogs.
//!
//! Both lower to the standard library's `String.localized(_:args:count:)`; without
//! catalogs, `String(localized:)` still lowers (its key is shown) and `Text` is unchanged.

use std::cell::RefCell;
use std::collections::hash_map::DefaultHasher;
use std::collections::{BTreeMap, BTreeSet};
use std::hash::{Hash, Hasher};
use std::path::{Path, PathBuf};
use std::rc::Rc;
use std::sync::atomic::{AtomicU32, Ordering};

use crate::ast::*;
use crate::diagnostic::{Diagnostic, closest};

/// The standard library's lookup (`String.localized`).
pub const LOOKUP: &str = "String$$localized";

/// The standard library's hook that reads the preferred locale, so a view re-draws when it
/// changes (`Locale.prefer`): a view that shows localized strings reads it once.
pub const LOCALE_HOOK: &str = "useLocalization";

/// The view member that holds it, passed to each lookup in the view (`locale:`).
const LOCALE_MEMBER: &str = "bloom$locale";

/// Where a package's catalogs are, under its root.
pub const DIR: &str = "Resources/Localizable";

/// Between a package's name and its key (`OxyServices::notifications.title`): a package's own `String(localized:)` is looked up
/// under its name first, so an app's entry of the same key does not replace it, and the runtime falls back to the key alone.
pub const TABLE_SEPARATOR: &str = "::";

static NEXT_ID: AtomicU32 = AtomicU32::new(3_800_000_000);

/// A package's catalogs: each locale's keys.
#[derive(Debug, Default)]
pub struct Catalogs {
    /// The locale whose keys are the reference (`en`, else the first).
    pub base: String,
    /// The folder they are read from, relative to the package root: `Resources/Localizable` or `locales`.
    pub dir: &'static str,
    pub keys: BTreeMap<String, BTreeSet<String>>,
}

/// What a cache entry was read from: each catalog's path and a hash of its text. Not the
/// modified time: file times come from the kernel's coarse clock, a tick of a few
/// milliseconds, so a catalog rewritten within a tick of the read kept its time and its new
/// keys went unseen until the next unrelated change (the route table's bug, `routes.rs`).
/// A catalog is a few kilobytes, so reading it to hash costs what its `stat` did.
type Stamp = Vec<(PathBuf, u64)>;

fn content_hash(text: &str) -> u64 {
    let mut hasher = DefaultHasher::new();
    text.hash(&mut hasher);
    hasher.finish()
}

/// A package's catalogs as last read: the stamp they were read at and the frozen generation that last read them.
type Loaded = (Stamp, Rc<Catalogs>, u64);

thread_local! {
    /// Each package's catalogs, the stamp they were read at and the frozen generation that last read them (`ts::frozen`).
    static LOADED: RefCell<BTreeMap<PathBuf, Loaded>> = const { RefCell::new(BTreeMap::new()) };
}

/// A package's catalog: its locale, the file it is read from and its text as Bloom's catalog
/// (key → string, or plural forms).
#[derive(Debug, Clone, PartialEq)]
pub struct CatalogFile {
    pub locale: String,
    pub path: PathBuf,
    pub text: String,
}

/// Where a package laid out by convention keeps its translations (ADR 0012): `locales/<lang>.json`,
/// in i18next's form, read as they are.
pub const LOCALES: &str = "locales";

thread_local! {
    /// Each `locales/` file's Bloom form, by its path and the hash of its text.
    static CONVERTED: RefCell<BTreeMap<PathBuf, (u64, Rc<String>)>> = const { RefCell::new(BTreeMap::new()) };
}

/// The JSON files of `dir`, sorted.
fn json_files(dir: &Path) -> Vec<PathBuf> {
    let mut files: Vec<PathBuf> = std::fs::read_dir(dir)
        .map(|entries| {
            entries
                .filter_map(|e| e.ok().map(|e| e.path()))
                .filter(|p| p.extension().is_some_and(|x| x == "json"))
                .collect()
        })
        .unwrap_or_default();
    files.sort();
    files
}

/// The files the catalogs of the package at `root` are read from: `Resources/Localizable/*.json`,
/// else `locales/*.json`.
pub fn catalog_paths(root: &Path) -> Vec<PathBuf> {
    let own = json_files(&root.join(DIR));
    if own.is_empty() { json_files(&root.join(LOCALES)) } else { own }
}

/// The package's catalogs as Bloom reads them: each `Resources/Localizable/<locale>.json` as it is,
/// or, without that folder, each `locales/<lang>.json` (i18next's form) converted, so the app's
/// one source of its strings is what people translate.
pub fn catalog_files(root: &Path) -> Vec<CatalogFile> {
    let from_locales = json_files(&root.join(DIR)).is_empty();
    catalog_paths(root)
        .into_iter()
        .map(|path| {
            let locale = path.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();
            let raw = std::fs::read_to_string(&path).unwrap_or_default();
            let text = if from_locales { converted(&path, &raw).as_ref().clone() } else { raw };
            CatalogFile { locale, path, text }
        })
        .collect()
}

/// The roots of the packages the package at `root` depends on by `path:`, transitively, in the order
/// they are reached (nearest first); none when its manifest does not evaluate.
fn dependency_roots(root: &Path) -> Vec<PathBuf> {
    let loaded = crate::modules::load(root);
    let Ok(graph) = loaded.as_ref() else { return Vec::new() };
    crate::modules::dependency_packages(graph)
        .map(|packages| packages.into_iter().map(|p| p.root).collect())
        .unwrap_or_default()
}

/// The files the catalogs a build of the package at `root` registers are read from: its own and
/// those of every package it depends on by `path:` (what a watcher rebuilds the page on).
pub fn build_catalog_paths(root: &Path) -> Vec<PathBuf> {
    let mut out = catalog_paths(root);
    for dependency in dependency_roots(root) {
        out.extend(catalog_paths(&dependency));
    }
    out
}

/// The catalogs a build of the package at `root` registers, on every target: its own and those of
/// every package it depends on by `path:` (a sign-in dialog's strings in the account package), merged
/// by locale and by key. On a conflict the app's entry wins, then the nearer dependency's. With no
/// dependency that has catalogs, the package's own as [`catalog_files`] reads them.
pub fn build_catalog_files(root: &Path) -> Vec<CatalogFile> {
    let own = catalog_files(root);
    let dependencies: Vec<(Option<String>, Vec<CatalogFile>)> = dependency_named_roots(root)
        .into_iter()
        .map(|(name, d)| (Some(name), catalog_files(&d)))
        .filter(|(_, f)| !f.is_empty())
        .collect();
    // Bloom's own words, last (every app's entry and every package's comes first), in the languages the build ships: one with no
    // catalog shows their English, as it shows every string.
    let shipped: BTreeSet<&str> =
        own.iter().chain(dependencies.iter().flat_map(|(_, f)| f)).map(|f| f.locale.as_str()).collect();
    let words: Vec<CatalogFile> = shipped.iter().filter_map(|locale| bloom_words_for(locale)).collect();
    if dependencies.is_empty() && words.is_empty() {
        return own;
    }
    let words = (!words.is_empty()).then(|| (Some(BLOOM_TABLE.to_string()), words));
    merge_named_catalogs(std::iter::once((None, own)).chain(dependencies).chain(words).collect())
}

/// The name Bloom's own words are kept under when an app's entry of the same key replaced one.
const BLOOM_TABLE: &str = "Bloom";

/// Bloom's own words (`runtime/assets/strings.json`: Back, Cancel, Close… in every language Bloom ships), one catalog per locale with
/// each word under `bloom.` (`bloom.back`), which `String.common(_:)` and Bloom's own controls look up: registered in the languages a
/// build ships, after the app's and its packages' catalogs, so an app never writes them again.
pub fn bloom_catalog_files() -> &'static [CatalogFile] {
    static FILES: std::sync::OnceLock<Vec<CatalogFile>> = std::sync::OnceLock::new();
    FILES.get_or_init(read_bloom_words)
}

fn read_bloom_words() -> Vec<CatalogFile> {
    const STRINGS: &str = include_str!("../../../../runtime/assets/strings.json");
    let Ok(json) = crate::jsonc::parse(STRINGS) else { return Vec::new() };
    let crate::jsonc::Kind::Object(locales) = &json.kind else { return Vec::new() };
    locales
        .iter()
        .filter_map(|(locale, _, words)| {
            let crate::jsonc::Kind::Object(words) = &words.kind else { return None };
            let entries: Vec<String> = words
                .iter()
                .filter_map(|(key, _, value)| match &value.kind {
                    crate::jsonc::Kind::Str(text) => {
                        Some(format!("  {}: {}", json_quote(&format!("bloom.{key}")), json_quote(text)))
                    }
                    _ => None,
                })
                .collect();
            Some(CatalogFile {
                locale: locale.clone(),
                path: PathBuf::from(format!("<bloom>/strings.json#{locale}")),
                text: format!("{{\n{}\n}}\n", entries.join(",\n")),
            })
        })
        .collect()
}

/// Bloom's words for `locale`: its own, else its language's (`pt` for `pt-BR`), as a catalog of `locale`.
fn bloom_words_for(locale: &str) -> Option<CatalogFile> {
    let all = bloom_catalog_files();
    let language = locale.split('-').next().unwrap_or(locale);
    let found =
        all.iter().find(|f| f.locale == locale).or_else(|| all.iter().find(|f| f.locale == language))?;
    Some(CatalogFile { locale: locale.to_string(), ..found.clone() })
}

/// The packages the package at `root` depends on by `path:`, with their names, nearest first.
fn dependency_named_roots(root: &Path) -> Vec<(String, PathBuf)> {
    let loaded = crate::modules::load(root);
    let Ok(graph) = loaded.as_ref() else { return Vec::new() };
    crate::modules::dependency_packages(graph)
        .map(|packages| packages.into_iter().map(|p| (p.name, p.root)).collect())
        .unwrap_or_default()
}

/// Each locale's catalog from `packages` (the first package's entries winning), its keys in the order
/// they are first seen: the first package's locales first, then the others' as they come. A catalog
/// that is not JSON adds nothing.
pub fn merge_catalogs(packages: Vec<Vec<CatalogFile>>) -> Vec<CatalogFile> {
    merge_named_catalogs(packages.into_iter().map(|files| (None, files)).collect())
}

/// [`merge_catalogs`], where a named package whose entry an earlier package's replaced (the app's `notifications.title` over the
/// account package's) keeps its own under its name, `<Package>::<key>`: its own `String(localized:)` reads that one (`lower`). An
/// entry the app writes under that name itself (`"OxyServices::notifications.title"`) is the app's deliberate override, and wins.
pub fn merge_named_catalogs(packages: Vec<(Option<String>, Vec<CatalogFile>)>) -> Vec<CatalogFile> {
    /// One locale's merged catalog: the file it is reported at (the first that has it), its members
    /// as written (key and value, quoted) and the keys it has.
    struct Merged {
        locale: String,
        path: PathBuf,
        entries: Vec<(String, String)>,
        seen: BTreeSet<String>,
    }
    // The named packages' keys an earlier package's entry replaces in some locale: each keeps its own under its name in every
    // locale it has the key in, so a lookup under its name never falls through to another locale's (the app replaced `en` only).
    let mut first: BTreeMap<(String, String), String> = BTreeMap::new();
    let mut replaced: BTreeSet<(usize, String)> = BTreeSet::new();
    for (index, (_, files)) in packages.iter().enumerate() {
        for file in files {
            let Ok(json) = crate::jsonc::parse(&file.text) else { continue };
            let crate::jsonc::Kind::Object(members) = &json.kind else { continue };
            for (key, _, value) in members {
                let own = file.text[value.span.start as usize..value.span.end as usize].to_string();
                match first.get(&(file.locale.clone(), key.clone())) {
                    Some(earlier) if *earlier != own => {
                        replaced.insert((index, key.clone()));
                    }
                    Some(_) => {}
                    None => {
                        first.insert((file.locale.clone(), key.clone()), own);
                    }
                }
            }
        }
    }
    let mut locales: Vec<Merged> = Vec::new();
    for (index, (name, files)) in packages.iter().enumerate() {
        for file in files {
            let Ok(json) = crate::jsonc::parse(&file.text) else { continue };
            let crate::jsonc::Kind::Object(members) = &json.kind else { continue };
            let at = match locales.iter().position(|m| m.locale == file.locale) {
                Some(at) => at,
                None => {
                    locales.push(Merged {
                        locale: file.locale.clone(),
                        path: file.path.clone(),
                        entries: Vec::new(),
                        seen: BTreeSet::new(),
                    });
                    locales.len() - 1
                }
            };
            let merged = &mut locales[at];
            for (key, key_span, value) in members {
                let slice = |s: crate::ast::Span| file.text[s.start as usize..s.end as usize].to_string();
                // Its own under its name where an earlier package replaces it, unless the app wrote that name itself.
                if let Some(name) = name
                    && replaced.contains(&(index, key.clone()))
                {
                    let table_key = format!("{name}{TABLE_SEPARATOR}{key}");
                    if merged.seen.insert(table_key.clone()) {
                        merged.entries.push((json_quote(&table_key), slice(value.span)));
                    }
                }
                if merged.seen.insert(key.clone()) {
                    merged.entries.push((slice(*key_span), slice(value.span)));
                }
            }
        }
    }
    locales
        .into_iter()
        .map(|Merged { locale, path, entries, .. }| {
            let mut text = String::from("{\n");
            for (i, (key, value)) in entries.iter().enumerate() {
                let comma = if i + 1 < entries.len() { "," } else { "" };
                text.push_str(&format!("  {key}: {value}{comma}\n"));
            }
            text.push_str("}\n");
            CatalogFile { locale, path, text }
        })
        .collect()
}

/// `text` as a JSON string.
fn json_quote(text: &str) -> String {
    let mut q = String::from("\"");
    for c in text.chars() {
        match c {
            '"' => q.push_str("\\\""),
            '\\' => q.push_str("\\\\"),
            '\n' => q.push_str("\\n"),
            c if (c as u32) < 0x20 => q.push_str(&format!("\\u{:04x}", c as u32)),
            c => q.push(c),
        }
    }
    q.push('"');
    q
}

fn converted(path: &Path, raw: &str) -> Rc<String> {
    let hash = content_hash(raw);
    if let Some(found) =
        CONVERTED.with(|c| c.borrow().get(path).filter(|(h, _)| *h == hash).map(|(_, t)| t.clone()))
    {
        return found;
    }
    let text = Rc::new(from_i18next(raw));
    CONVERTED.with(|c| c.borrow_mut().insert(path.to_path_buf(), (hash, text.clone())));
    text
}

const CATEGORIES: [&str; 6] = ["zero", "one", "two", "few", "many", "other"];

/// An i18next translation (`locales/en.json`) as Bloom's catalog: nested keys flattened (`{ "post":
/// { "reply": "…" } }` is `"post.reply"`), `{{name}}` as `{name}`, and `k_one`, `k_other` and the
/// other CLDR categories as `k: { "one": …, "other": … }` (`k_zero` is kept as the `zero` form,
/// which i18next takes for a count of 0 in every language). A key that is both a string and plural
/// forms keeps its string. A file that is not JSON gives an empty catalog.
pub fn from_i18next(text: &str) -> String {
    let Ok(json) = crate::jsonc::parse(text) else { return "{}\n".into() };
    let mut flat: Vec<(String, String)> = Vec::new();
    fn walk(node: &crate::jsonc::Json, prefix: &str, out: &mut Vec<(String, String)>) {
        let crate::jsonc::Kind::Object(members) = &node.kind else { return };
        for (key, _, value) in members {
            let name = if prefix.is_empty() { key.clone() } else { format!("{prefix}.{key}") };
            match &value.kind {
                crate::jsonc::Kind::Str(s) => out.push((name, s.clone())),
                crate::jsonc::Kind::Object(_) => walk(value, &name, out),
                _ => {}
            }
        }
    }
    walk(&json, "", &mut flat);
    let placeholders = |value: &str| {
        let mut out = String::new();
        let mut rest = value;
        while let Some(open) = rest.find("{{") {
            let Some(close) = rest[open..].find("}}") else { break };
            let inner = rest[open + 2..open + close].trim();
            out.push_str(&rest[..open]);
            if !inner.is_empty() && inner.chars().all(|c| c.is_alphanumeric() || c == '_' || c == '.') {
                out.push('{');
                out.push_str(inner);
                out.push('}');
            } else {
                out.push_str(&rest[open..open + close + 2]);
            }
            rest = &rest[open + close + 2..];
        }
        out.push_str(rest);
        out
    };
    enum Entry {
        Text(String),
        Forms(Vec<(String, String)>),
    }
    let mut out: Vec<(String, Entry)> = Vec::new();
    let strings: BTreeSet<&str> = flat.iter().map(|(k, _)| k.as_str()).collect();
    for (name, value) in &flat {
        let text = placeholders(value);
        let plural = name.rsplit_once('_').filter(|(base, cat)| !base.is_empty() && CATEGORIES.contains(cat));
        match plural {
            Some((base, category)) if !strings.contains(base) => {
                match out.iter_mut().find(|(k, _)| k == base) {
                    Some((_, Entry::Forms(forms))) => forms.push((category.to_string(), text)),
                    Some(_) => {}
                    None => out.push((base.to_string(), Entry::Forms(vec![(category.to_string(), text)]))),
                }
            }
            _ => out.push((name.clone(), Entry::Text(text))),
        }
    }
    let quote = |s: &str| {
        let mut q = String::from("\"");
        for c in s.chars() {
            match c {
                '"' => q.push_str("\\\""),
                '\\' => q.push_str("\\\\"),
                '\n' => q.push_str("\\n"),
                '\r' => q.push_str("\\r"),
                '\t' => q.push_str("\\t"),
                c if (c as u32) < 0x20 => q.push_str(&format!("\\u{:04x}", c as u32)),
                c => q.push(c),
            }
        }
        q.push('"');
        q
    };
    let mut json = String::from("{\n");
    for (i, (key, entry)) in out.iter().enumerate() {
        let value = match entry {
            Entry::Text(text) => quote(text),
            Entry::Forms(forms) => format!(
                "{{ {} }}",
                forms
                    .iter()
                    .map(|(c, t)| format!("{}: {}", quote(c), quote(t)))
                    .collect::<Vec<_>>()
                    .join(", ")
            ),
        };
        json.push_str(&format!("  {}: {value}{}\n", quote(key), if i + 1 < out.len() { "," } else { "" }));
    }
    json.push_str("}\n");
    json
}

/// The catalogs of the package at `root` (none: an empty `keys`).
pub fn catalogs(root: &Path) -> Rc<Catalogs> {
    let dir = root.join(DIR);
    // Frozen files (`bloom check`, `bloom build`): read once per generation, not once per file compiled. Every file's lowering read,
    // converted and hashed all the package's catalogs again: Mention's 15 (3.4 MB) were a sixth of its cold check.
    let generation = crate::ts::frozen();
    if let Some(generation) = generation
        && let Some(found) = LOADED.with(|l| {
            l.borrow().get(&dir).filter(|(_, _, checked)| *checked == generation).map(|(_, c, _)| c.clone())
        })
    {
        return found;
    }
    let texts: Vec<(PathBuf, String)> = catalog_files(root).into_iter().map(|f| (f.path, f.text)).collect();
    let stamp: Stamp = texts.iter().map(|(path, text)| (path.clone(), content_hash(text))).collect();
    if let Some(found) = LOADED.with(|l| {
        let mut l = l.borrow_mut();
        let entry = l.get_mut(&dir).filter(|(s, _, _)| *s == stamp)?;
        entry.2 = generation.unwrap_or(0);
        Some(entry.1.clone())
    }) {
        return found;
    }
    let mut out = Catalogs {
        dir: if json_files(&root.join(DIR)).is_empty() { LOCALES } else { DIR },
        ..Catalogs::default()
    };
    for (path, text) in &texts {
        let locale = path.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();
        out.keys.insert(locale, top_level_keys(text));
    }
    out.base = if out.keys.contains_key("en") {
        "en".into()
    } else {
        out.keys.keys().next().cloned().unwrap_or_default()
    };
    let out = Rc::new(out);
    LOADED.with(|l| l.borrow_mut().insert(dir, (stamp, out.clone(), generation.unwrap_or(0))));
    out
}

/// Forgets every package's catalogs (an editor's `clear_caches`).
pub fn clear() {
    LOADED.with(|l| l.borrow_mut().clear());
    CONVERTED.with(|c| c.borrow_mut().clear());
}

/// The keys of the JSON object `text` (its top level only).
pub fn top_level_keys(text: &str) -> BTreeSet<String> {
    let bytes = text.as_bytes();
    let mut keys = BTreeSet::new();
    let mut depth = 0usize;
    let mut i = 0;
    // A string at depth 1 followed by `:` is a key.
    while i < bytes.len() {
        match bytes[i] {
            b'{' | b'[' => depth += 1,
            b'}' | b']' => depth = depth.saturating_sub(1),
            b'"' => {
                let start = i + 1;
                let mut j = start;
                let mut s = String::new();
                while j < bytes.len() && bytes[j] != b'"' {
                    if bytes[j] == b'\\' && j + 1 < bytes.len() {
                        match bytes[j + 1] {
                            b'n' => s.push('\n'),
                            b't' => s.push('\t'),
                            other => s.push(other as char),
                        }
                        j += 2;
                        continue;
                    }
                    let ch_len = utf8_len(bytes[j]);
                    s.push_str(&text[j..(j + ch_len).min(text.len())]);
                    j += ch_len;
                }
                i = j;
                let mut k = j + 1;
                while k < bytes.len() && bytes[k].is_ascii_whitespace() {
                    k += 1;
                }
                if depth == 1 && k < bytes.len() && bytes[k] == b':' {
                    keys.insert(s);
                }
            }
            _ => {}
        }
        i += 1;
    }
    keys
}

fn utf8_len(first: u8) -> usize {
    match first {
        0x00..=0x7F => 1,
        0xC0..=0xDF => 2,
        0xE0..=0xEF => 3,
        _ => 4,
    }
}

fn plain(parts: &[StrPart]) -> Option<&str> {
    match parts {
        [StrPart::Text(text)] => Some(text),
        [] => Some(""),
        _ => None,
    }
}

/// A string that reads as a key: dotted, without spaces (`feed.empty.title`).
fn looks_like_key(text: &str) -> bool {
    text.contains('.') && !text.contains(char::is_whitespace) && !text.ends_with('.')
}

struct Lowering<'c> {
    catalogs: &'c Catalogs,
    /// The package's name when it has catalogs: its keys are looked up under it first (`Package::key`).
    table: Option<String>,
    diagnostics: Vec<Diagnostic>,
    used: bool,
    /// In a view: its lookups read the locale through the view's hook member.
    in_view: bool,
    /// A lookup in the current view, which then declares the member.
    view_used: bool,
    /// Some view declares the member (the hook is then imported).
    hook_used: bool,
}

impl Lowering<'_> {
    fn lookup(&mut self, key: Expr, rest: Vec<Arg>) -> Expr {
        self.used = true;
        let span = crate::codable::synthetic(key.span);
        let callee = Expr {
            id: ExprId(NEXT_ID.fetch_add(1, Ordering::Relaxed)),
            kind: ExprKind::Name(LOOKUP.into()),
            span,
        };
        let key_span = key.span;
        // A package's key under its name (`OxyServices::notifications.title`): the package's own entry wins over an app's of the same
        // key, and the runtime reads the key alone where the package has no entry of its own under its name.
        let key = match &self.table {
            None => key,
            Some(table) => {
                let prefix = format!("{table}{TABLE_SEPARATOR}");
                let parts = match &key.kind {
                    ExprKind::Str { parts, .. } if plain(parts).is_some() => {
                        vec![StrPart::Text(format!("{prefix}{}", plain(parts).unwrap_or_default()))]
                    }
                    _ => vec![StrPart::Text(prefix), StrPart::Interp(key)],
                };
                Expr {
                    id: ExprId(NEXT_ID.fetch_add(1, Ordering::Relaxed)),
                    kind: ExprKind::Str { parts, raw: false },
                    span: key_span,
                }
            }
        };
        // A `locale:` the call gives is the one it is shown in (an app's own language setting): the view's is not added beside it.
        let gives_locale = rest.iter().any(|a| a.label.as_ref().is_some_and(|l| l.name == "locale"));
        let mut args = vec![Arg { label: None, spread: false, span: key_span, value: key }];
        args.extend(rest);
        // In a view, the locale its hook read: a switch re-draws the view (a memo dependency).
        if self.in_view && !gives_locale {
            self.view_used = true;
            let locale = Expr {
                id: ExprId(NEXT_ID.fetch_add(1, Ordering::Relaxed)),
                kind: ExprKind::Name(LOCALE_MEMBER.into()),
                span,
            };
            let label = Ident { name: "locale".into(), span };
            args.push(Arg { label: Some(label), spread: false, span: key_span, value: locale });
        }
        Expr {
            id: ExprId(NEXT_ID.fetch_add(1, Ordering::Relaxed)),
            kind: ExprKind::Call(Call {
                callee: Box::new(callee),
                args,
                parens: true,
                trailing: None,
                optional: false,
            }),
            span,
        }
    }

    /// `String(localized: key, defaultValue: …)`'s key: one no catalog has shows its default (B0843,
    /// a warning).
    fn check_with_default(&mut self, key: &str, span: Span) {
        if self.catalogs.keys.is_empty() {
            return;
        }
        let base = &self.catalogs.base;
        let dir = self.catalogs.dir;
        if self.catalogs.keys.get(base).is_some_and(|k| k.contains(key)) {
            self.check(key, span, true);
            return;
        }
        self.diagnostics.push(
            Diagnostic::warning("B0843", span, format!("`{key}` is not a key of {dir}/{base}.json"))
                .label("its `defaultValue` is shown")
                .help(format!("add \"{key}\" to {dir}/{base}.json"))
                .spec("10-modules-and-interop"),
        );
    }

    /// Checks `key` (at `span`) against the catalogs; `required`: `String(localized:)`.
    fn check(&mut self, key: &str, span: Span, required: bool) -> bool {
        if self.catalogs.keys.is_empty() {
            return required;
        }
        let base = &self.catalogs.base;
        let dir = self.catalogs.dir;
        let known = self.catalogs.keys.get(base).is_some_and(|k| k.contains(key));
        if !known {
            if required || looks_like_key(key) {
                let near =
                    self.catalogs.keys.get(base).and_then(|k| closest(key, k.iter().map(String::as_str)));
                let mut d = if required {
                    Diagnostic::error("B0840", span, format!("`{key}` is not a key of {dir}/{base}.json"))
                        .label("no such key")
                } else {
                    Diagnostic::warning(
                        "B0841",
                        span,
                        format!("`{key}` reads like a key, and {dir}/{base}.json has none"),
                    )
                    .label("shown as written")
                };
                d = d.maybe_help(
                    near.map(|n| format!("did you mean `{n}`?"))
                        .or_else(|| Some(format!("add \"{key}\" to {dir}/{base}.json"))),
                );
                self.diagnostics.push(d.spec("10-modules-and-interop"));
            }
            return required;
        }
        let missing: Vec<String> = self
            .catalogs
            .keys
            .iter()
            .filter(|(locale, keys)| *locale != base && !keys.contains(key))
            .map(|(locale, _)| format!("{locale}.json"))
            .collect();
        if !missing.is_empty() {
            self.diagnostics.push(
                Diagnostic::warning("B0842", span, format!("`{key}` is missing in {}", missing.join(", ")))
                    .label(format!("those locales show the {base} string"))
                    .help(format!("add \"{key}\" to each of them"))
                    .spec("10-modules-and-interop"),
            );
        }
        true
    }

    fn expr(&mut self, e: &mut Expr) {
        if let ExprKind::Call(call) = &mut e.kind {
            // `String(localized: "key", …)`.
            if matches!(&call.callee.kind, ExprKind::Name(n) if n == "String")
                && call.args.first().is_some_and(|a| a.label.as_ref().is_some_and(|l| l.name == "localized"))
            {
                let mut args = std::mem::take(&mut call.args);
                let mut key = args.remove(0);
                // `defaultValue:` (Swift's): what a key no catalog has shows, so its absence warns.
                let fallback =
                    args.iter().any(|a| a.label.as_ref().is_some_and(|l| l.name == "defaultValue"));
                if let ExprKind::Str { parts, .. } = &key.value.kind
                    && let Some(text) = plain(parts)
                {
                    let text = text.to_string();
                    if fallback {
                        self.check_with_default(&text, key.value.span);
                    } else {
                        self.check(&text, key.value.span, true);
                    }
                }
                key.label = None;
                for arg in &mut args {
                    self.expr(&mut arg.value);
                }
                *e = self.lookup(key.value, args);
                return;
            }
            // `Text("feed.title")`.
            if matches!(&call.callee.kind, ExprKind::Name(n) if n == "Text")
                && let [arg] = call.args.as_mut_slice()
                && arg.label.is_none()
                && let ExprKind::Str { parts, .. } = &arg.value.kind
                && let Some(text) = plain(parts)
            {
                let text = text.to_string();
                if self.check(&text, arg.value.span, false) {
                    let literal = std::mem::replace(
                        &mut arg.value,
                        Expr {
                            id: ExprId(NEXT_ID.fetch_add(1, Ordering::Relaxed)),
                            kind: ExprKind::Unit,
                            span: arg.span,
                        },
                    );
                    arg.value = self.lookup(literal, Vec::new());
                }
            }
        }
        match &mut e.kind {
            ExprKind::Call(c) => {
                self.expr(&mut c.callee);
                for arg in &mut c.args {
                    self.expr(&mut arg.value);
                }
                if let Some(closure) = &mut c.trailing {
                    self.stmts(&mut closure.body);
                }
            }
            ExprKind::Closure(closure) => self.stmts(&mut closure.body),
            ExprKind::Await(x)
            | ExprKind::Try(x)
            | ExprKind::Paren(x)
            | ExprKind::Spread(x)
            | ExprKind::Unary(_, x)
            | ExprKind::Throwing(_, x)
            | ExprKind::Field(x, _)
            | ExprKind::OptField(x, _)
            | ExprKind::Is(x, _)
            | ExprKind::CastAs(x, ..) => self.expr(x),
            ExprKind::PartialRange { lo, hi, .. } => {
                [lo, hi].into_iter().flatten().for_each(|e| self.expr(e))
            }
            ExprKind::Binary(_, a, b) | ExprKind::Index(a, b) | ExprKind::OptIndex(a, b) => {
                self.expr(a);
                self.expr(b);
            }
            ExprKind::Ternary(a, b, c) => {
                self.expr(a);
                self.expr(b);
                self.expr(c);
            }
            ExprKind::List(xs) | ExprKind::Tuple(xs, _) => xs.iter_mut().for_each(|x| self.expr(x)),
            ExprKind::Map(entries) => {
                for (k, v) in entries {
                    self.expr(k);
                    self.expr(v);
                }
            }
            ExprKind::Record(entries) => {
                for entry in entries {
                    match entry {
                        RecordEntry::Field { value, .. } | RecordEntry::Spread(value) => self.expr(value),
                    }
                }
            }
            ExprKind::If(i) => self.if_expr(i),
            ExprKind::Match(m) => {
                self.expr(&mut m.scrutinee);
                for arm in &mut m.arms {
                    if let Some(g) = &mut arm.guard {
                        self.expr(g);
                    }
                    match &mut arm.body {
                        ArmBody::Expr(x) => self.expr(x),
                        ArmBody::Block(b) => self.block(b),
                    }
                }
            }
            ExprKind::Task(b) => self.block(b),
            // `"\(String(localized: "common.remove")) \(name)"`: an interpolation's localized string.
            ExprKind::Str { parts, .. } => {
                for part in parts {
                    if let StrPart::Interp(x) = part {
                        self.expr(x);
                    }
                }
            }
            _ => {}
        }
    }

    fn if_expr(&mut self, i: &mut IfExpr) {
        for clause in i.cond.clauses_mut() {
            match clause {
                Cond::Expr(x) | Cond::Let(_, x) | Cond::Case(_, x) => self.expr(x),
                Cond::List(_) => {}
            }
        }
        self.block(&mut i.then);
        match i.otherwise.as_deref_mut() {
            Some(Else::If(x)) => self.expr(x),
            Some(Else::Block(b)) => self.block(b),
            None => {}
        }
    }

    fn block(&mut self, b: &mut Block) {
        self.stmts(&mut b.stmts);
    }

    fn stmts(&mut self, stmts: &mut [Stmt]) {
        for stmt in stmts {
            match &mut stmt.kind {
                StmtKind::Let(s) => self.expr(&mut s.value),
                StmtKind::Deferred(_) => {}
                StmtKind::Var(s) => self.expr(&mut s.value),
                StmtKind::Assign(s) => self.expr(&mut s.value),
                StmtKind::Return(Some(x)) | StmtKind::Expr(x) | StmtKind::Throw(x) => self.expr(x),
                StmtKind::Return(None) => {}
                StmtKind::Break(_) | StmtKind::Continue(_) | StmtKind::Fallthrough => {}
                StmtKind::Func(func) => self.block(&mut func.body),
                StmtKind::Defer(b) => self.block(b),
                StmtKind::While(w) => {
                    w.cond.exprs_mut().for_each(|e| self.expr(e));
                    self.block(&mut w.body);
                }
                StmtKind::For(f) => {
                    self.expr(&mut f.iter);
                    self.block(&mut f.body);
                }
                StmtKind::Guard(g) => {
                    for clause in g.cond.clauses_mut() {
                        match clause {
                            Cond::Expr(x) | Cond::Let(_, x) | Cond::Case(_, x) => self.expr(x),
                            Cond::List(_) => {}
                        }
                    }
                    self.block(&mut g.otherwise);
                }
                StmtKind::Do(d) => {
                    self.block(&mut d.body);
                    for catch in &mut d.catches {
                        self.block(&mut catch.body);
                    }
                }
            }
        }
    }

    fn item(&mut self, item: &mut Item) {
        match &mut item.kind {
            ItemKind::Fn(f) => self.block(&mut f.body),
            ItemKind::Const(c) => self.expr(&mut c.value),
            ItemKind::View(v) => {
                self.in_view = true;
                self.view_used = false;
                for member in &mut v.members {
                    match member {
                        Member::State(s) => self.expr(&mut s.value),
                        Member::Let(l) => self.expr(&mut l.value),
                        Member::Fn(f) => self.block(&mut f.body),
                        Member::Effect(e) => self.block(&mut e.body),
                        Member::Equal(e) => self.block(&mut e.body),
                    }
                }
                self.block(&mut v.body);
                self.in_view = false;
                if self.view_used {
                    self.hook_used = true;
                    let span = crate::codable::synthetic(v.span);
                    let id = || ExprId(NEXT_ID.fetch_add(1, Ordering::Relaxed));
                    let hook = Expr { id: id(), kind: ExprKind::Name(LOCALE_HOOK.into()), span };
                    let call = Call {
                        callee: Box::new(hook),
                        args: Vec::new(),
                        parens: true,
                        trailing: None,
                        optional: false,
                    };
                    let member = LetStmt {
                        pattern: Pattern {
                            kind: PatternKind::Bind(Ident { name: LOCALE_MEMBER.into(), span }),
                            span,
                        },
                        ty: None,
                        value: Expr { id: id(), kind: ExprKind::Call(call), span },
                        span,
                        is_async: false,
                    };
                    v.members.insert(0, Member::Let(member));
                }
            }
            _ => {}
        }
    }
}

/// Whether a view of `file` reads `@Environment(\.locale)`: the DOM renderer draws it from the standard library's
/// locale observation (`observeLocalization`), which the module then imports.
pub fn reads_locale(file: &File) -> bool {
    file.items.iter().any(|item| {
        let ItemKind::View(v) = &item.kind else { return false };
        v.members.iter().any(|m| {
            matches!(m, Member::State(s) if s.attr == StateAttr::Env
                && matches!(&s.value.kind, ExprKind::KeyPath { path, .. }
                    if path.first().is_some_and(|p| p.name == "locale")))
        })
    })
}

/// Lowers `file`'s localized strings against the catalogs of the package at `root`.
/// Returns the standard library's names the file now uses (the lookup, the locale hook).
pub fn lower(file: &mut File, root: &Path, diagnostics: &mut Vec<Diagnostic>) -> Vec<&'static str> {
    let catalogs = catalogs(root);
    let table = if catalogs.keys.is_empty() {
        None
    } else {
        let loaded = crate::modules::load(root);
        loaded.as_ref().as_ref().ok().map(|graph| graph.manifest.name.clone()).filter(|n| !n.is_empty())
    };
    let mut lowering = Lowering {
        catalogs: &catalogs,
        table,
        diagnostics: Vec::new(),
        used: false,
        in_view: false,
        view_used: false,
        hook_used: false,
    };
    for item in &mut file.items {
        lowering.item(item);
    }
    diagnostics.extend(lowering.diagnostics);
    let mut names = Vec::new();
    if lowering.used {
        names.push(LOOKUP);
    }
    if lowering.hook_used {
        names.push(LOCALE_HOOK);
    }
    names
}
