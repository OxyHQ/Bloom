//! A web build's strings, split by the chunks that show them: the page's first load carries only the strings its first screen can show,
//! and every other chunk brings its own when it loads.
//!
//! A `.bloom` string is a key the compiled code names as a literal (`String$$localized("feed.empty", …)`, minified `gn("feed.empty")`), so
//! which chunk shows a key is read from the chunks the bundler wrote: each chunk's string literals, and the fragments of the keys it builds
//! at run time (`"trend.category." + name`, `` `${kind}.title` ``). A key goes to the first-load part when the shell (the entry and the
//! chunks it imports) names it or builds it, and when no chunk names or builds it (a key read from data, or none at all): a string is never
//! missing. Every other key goes to the part of each chunk that names or builds it, a file per chunk and locale that the chunk waits for
//! before it runs (`await globalThis.__bloomStrings?.("<chunk>")`, the standard library's `loadStrings`): a view never draws before its
//! strings.

use std::collections::{BTreeMap, BTreeSet, HashSet};

use oxc_ast::ast::{BinaryExpression, Expression, StringLiteral, TemplateLiteral};
use oxc_ast_visit::{Visit, walk};
use oxc_syntax::operator::BinaryOperator;

/// What a chunk names of the keys: its string literals (each by its key without a package's name, `OxyServices::a.b` as `a.b`), and the
/// pieces of the keys it builds.
#[derive(Debug, Default)]
pub(crate) struct ChunkStrings {
    literals: HashSet<String>,
    fragments: Vec<Fragment>,
}

/// A piece of a key a chunk builds at run time: what it starts with, ends with or holds.
#[derive(Debug, Clone, PartialEq)]
enum Fragment {
    Prefix(String),
    Suffix(String),
    Infix(String),
}

/// A string's text (one with a lone surrogate names no key).
fn text(value: Option<&str>) -> &str {
    value.unwrap_or("")
}

/// A key without its package's name (`OxyServices::a.b` is `a.b`): the runtime looks a package's key up under both.
fn bare(key: &str) -> &str {
    key.split_once("::").map_or(key, |(_, rest)| rest)
}

/// A piece of a key: the characters a key has, and a dot (a word glued to a value is no key's piece).
fn key_piece(text: &str) -> bool {
    text.len() >= 3
        && text.contains('.')
        && text.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-' | ':'))
}

impl ChunkStrings {
    /// The chunk's literals and key pieces, from its code. A chunk that does not parse names every key (nothing of it is left out).
    pub(crate) fn scan(js: &str) -> Option<ChunkStrings> {
        let allocator = oxc_allocator::Allocator::default();
        let parsed = oxc_parser::Parser::new(&allocator, js, oxc_span::SourceType::mjs()).parse();
        if !parsed.diagnostics.is_empty() {
            return None;
        }
        let mut scan = Scan(ChunkStrings::default());
        scan.visit_program(&parsed.program);
        Some(scan.0)
    }

    /// Whether the chunk names `key` or builds it.
    fn uses(&self, key: &str) -> bool {
        let bare = bare(key);
        self.literals.contains(bare)
            || self.fragments.iter().any(|fragment| match fragment {
                Fragment::Prefix(p) => bare.starts_with(p.as_str()) || key.starts_with(p.as_str()),
                Fragment::Suffix(s) => bare.ends_with(s.as_str()),
                Fragment::Infix(i) => key.contains(i.as_str()),
            })
    }
}

struct Scan(ChunkStrings);

impl<'a> Visit<'a> for Scan {
    fn visit_string_literal(&mut self, it: &StringLiteral<'a>) {
        self.0.literals.insert(bare(text(it.value.as_str())).to_string());
    }

    fn visit_template_literal(&mut self, it: &TemplateLiteral<'a>) {
        let parts: Vec<&str> =
            it.quasis.iter().map(|q| q.value.cooked.as_ref().map_or("", |c| text(c.as_str()))).collect();
        if it.expressions.is_empty() {
            if let Some(text) = parts.first() {
                self.0.literals.insert(bare(text).to_string());
            }
        } else {
            let last = parts.len().saturating_sub(1);
            for (at, text) in parts.iter().enumerate() {
                if !key_piece(text) {
                    continue;
                }
                self.0.fragments.push(match at {
                    0 => Fragment::Prefix(bare(text).to_string()),
                    _ if at == last => Fragment::Suffix(text.to_string()),
                    _ => Fragment::Infix(text.to_string()),
                });
            }
        }
        walk::walk_template_literal(self, it);
    }

    fn visit_binary_expression(&mut self, it: &BinaryExpression<'a>) {
        if it.operator == BinaryOperator::Addition {
            if let Expression::StringLiteral(left) = &it.left
                && key_piece(text(left.value.as_str()))
            {
                self.0.fragments.push(Fragment::Prefix(bare(text(left.value.as_str())).to_string()));
            }
            if let Expression::StringLiteral(right) = &it.right
                && key_piece(text(right.value.as_str()))
            {
                self.0.fragments.push(Fragment::Suffix(text(right.value.as_str()).to_string()));
            }
        }
        walk::walk_binary_expression(self, it);
    }
}

/// The keys of the first load, and the keys each other chunk brings.
#[derive(Debug, Default, PartialEq)]
pub(crate) struct Split {
    pub first: BTreeSet<String>,
    pub parts: BTreeMap<String, BTreeSet<String>>,
}

/// `keys` split by `chunks` (each chunk's strings by its file name; `None` for one that did not parse), `shell` the chunks of the first
/// load (the entry and what it imports).
pub(crate) fn split<'k>(
    keys: impl IntoIterator<Item = &'k str>,
    chunks: &BTreeMap<String, Option<ChunkStrings>>,
    shell: &BTreeSet<String>,
) -> Split {
    let mut out = Split::default();
    for key in keys {
        let users: Vec<&String> = chunks
            .iter()
            .filter(|(_, strings)| strings.as_ref().is_none_or(|s| s.uses(key)))
            .map(|(name, _)| name)
            .collect();
        if users.is_empty() || users.iter().any(|name| shell.contains(*name)) {
            out.first.insert(key.to_string());
            continue;
        }
        for name in users {
            out.parts.entry(name.clone()).or_default().insert(key.to_string());
        }
    }
    out
}

/// What a chunk of a build runs first: it waits for its strings in the page's locale (the standard library's `loadStrings`, on
/// `globalThis` once the shell has run; a chunk run with no page around it waits for nothing). Written into every chunk but the shell's,
/// whatever its strings, so a chunk's bytes (and the name the bundler hashed them into, cached for a year) never depend on the catalog.
pub(crate) fn chunk_prologue(name: &str) -> String {
    format!("await globalThis.__bloomStrings?.({:?});\n", stem(name))
}

/// A chunk's name without `chunk-` and `.js`: how the page names its strings' part.
pub(crate) fn stem(name: &str) -> &str {
    name.strip_prefix("chunk-").and_then(|n| n.strip_suffix(".js")).unwrap_or(name)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn chunks(list: &[(&str, &str)]) -> BTreeMap<String, Option<ChunkStrings>> {
        list.iter().map(|(name, js)| (name.to_string(), ChunkStrings::scan(js))).collect()
    }

    #[test]
    fn a_key_is_the_first_loads_when_the_shell_names_it_and_a_chunks_when_only_it_does() {
        let all = chunks(&[
            ("entry.js", r#"import"./chunk-shell.js";gn("feed.title");"#),
            ("chunk-shell.js", r#"export const t=()=>gn("menu.open");"#),
            ("chunk-post.js", r#"export const P=()=>[gn("post.reply"),gn("feed.title")];"#),
            ("chunk-settings.js", r#"export const S=()=>gn("OxyServices::settings.title");"#),
        ]);
        let shell: BTreeSet<String> = ["entry.js", "chunk-shell.js"].map(String::from).into();
        let keys = [
            "feed.title",
            "menu.open",
            "post.reply",
            "OxyServices::settings.title",
            "settings.title",
            "unused.key",
        ];
        let split = split(keys, &all, &shell);
        // The shell's, and a key no chunk names (read from data, or none): the first load's.
        assert_eq!(split.first, ["feed.title", "menu.open", "unused.key"].map(String::from).into());
        assert_eq!(split.parts["chunk-post.js"], ["post.reply"].map(String::from).into());
        // A package's key and the key alone, which the runtime falls back to.
        assert_eq!(
            split.parts["chunk-settings.js"],
            ["OxyServices::settings.title", "settings.title"].map(String::from).into()
        );
    }

    #[test]
    fn a_key_built_at_run_time_goes_with_the_chunk_that_builds_it() {
        let all = chunks(&[
            ("entry.js", r#"const k=(n)=>gn("tabs."+n);"#),
            ("chunk-trend.js", r#"export const T=(c)=>gn(`trend.category.${c}`);"#),
            ("chunk-kind.js", r#"export const K=(c)=>gn(c+".title");"#),
            ("chunk-other.js", r#"export const O=()=>gn("trend.category.news");"#),
        ]);
        let shell: BTreeSet<String> = ["entry.js"].map(String::from).into();
        let split =
            split(["tabs.home", "trend.category.news", "trend.category.sport", "post.title"], &all, &shell);
        // Built by the shell: the first load's, though a chunk names it too.
        assert!(split.first.contains("tabs.home"));
        // Built by a chunk: with that chunk (and with every chunk that names it).
        assert!(split.parts["chunk-trend.js"].contains("trend.category.sport"));
        assert!(split.parts["chunk-trend.js"].contains("trend.category.news"));
        assert!(split.parts["chunk-other.js"].contains("trend.category.news"));
        assert!(split.parts["chunk-kind.js"].contains("post.title"));
        assert!(!split.first.contains("trend.category.sport"));
    }

    #[test]
    fn a_chunk_that_does_not_parse_takes_every_key_it_could_name() {
        let all = chunks(&[("entry.js", "gn(\"a.b\")"), ("chunk-odd.js", "export const = ;")]);
        let shell: BTreeSet<String> = ["entry.js"].map(String::from).into();
        let split = split(["c.d"], &all, &shell);
        assert!(split.parts["chunk-odd.js"].contains("c.d"));
        assert_eq!(stem("chunk-ab12cd.js"), "ab12cd");
        assert_eq!(chunk_prologue("chunk-ab12cd.js"), "await globalThis.__bloomStrings?.(\"ab12cd\");\n");
    }
}
