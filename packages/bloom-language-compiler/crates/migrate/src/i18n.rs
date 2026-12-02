//! i18next's `t()` as the standard library's localized strings (ADR 0002, section 3):
//!
//! | TS (react-i18next) | Bloom 2.0 |
//! |---|---|
//! | `const { t } = useTranslation()` | (gone: localization is the standard library's) |
//! | `t("feed.empty")` | `String(localized: "feed.empty")` (the catalog holds the text) |
//! | `t("k", { defaultValue: "…" })`, `t("k", "…")` | `String(localized: "k", defaultValue: "…")` (Swift's: the catalog's, else the default, else the key) |
//! | `t("k", { count: n })` | `String(localized: "k", count: n)` |
//! | `t("k", { name: x })` | `String(localized: "k", args: ["name": "\(x)"])` |
//!
//! The keys are checked against the package's `Resources/Localizable` catalogs once it has
//! them (B0840). A file that still reads `i18n` keeps its `useTranslation()` for it.

use std::collections::BTreeMap;

use bloom_lang::analysis::{Node, walk_file};
use bloom_lang::ast::*;

const HOOK: &str = "useTranslation";

/// `source` with its `t(…)` calls localized, or `None` when it has none.
pub fn localize(source: &str, filename: &str) -> Option<String> {
    // A file-private view or function TS handed `t` to (`t: TFunction`, `t={t}`): it localizes
    // its own strings, so the parameter and the `t: t` arguments go (each kept only when the file
    // still checks, as every pass is).
    let dropped = drop_t_params(source);
    let handed = dropped.is_some();
    let source = dropped.as_deref().unwrap_or(source);
    let (file, _, diagnostics) = bloom_lang::parse(source, filename);
    if !diagnostics.is_empty() {
        return None;
    }
    // The destructuring lines: `let { t } = useTranslation()` (or with `i18n`, kept for it).
    let mut edits: BTreeMap<usize, (usize, String)> = BTreeMap::new();
    let mut found = false;
    let mut at = 0;
    for line in source.split_inclusive('\n') {
        let trimmed = line.trim();
        let start = at;
        at += line.len();
        let Some(inner) =
            trimmed.strip_prefix("let {").and_then(|l| l.strip_suffix(&format!("}} = {HOOK}()")))
        else {
            continue;
        };
        let names: Vec<&str> = inner.split(',').map(str::trim).collect();
        if !names.contains(&"t") {
            continue;
        }
        found = true;
        let rest: Vec<&str> = names.into_iter().filter(|n| *n != "t").collect();
        let indent = &line[..line.len() - line.trim_start().len()];
        let text = if rest.is_empty() {
            String::new()
        } else {
            format!("{indent}let {{ {} }} = {HOOK}()\n", rest.join(", "))
        };
        edits.insert(start, (at, text));
    }
    if !found && !handed {
        return None;
    }
    let slice = |s: Span| &source[s.start as usize..s.end as usize];
    // `t` among a hook's dependencies (`useCallback({ … }, [t, theme])`): no longer a value.
    if found {
        walk_file(&file, &mut |node| {
            let Node::Expr(e) = node else { return };
            let ExprKind::Call(call) = &e.kind else { return };
            let hook = matches!(&call.callee.kind, ExprKind::Name(n)
                if ["useCallback", "useMemo", "useEffect", "useLayoutEffect"].contains(&n.as_str()));
            let Some(last) = call.args.last().filter(|_| hook && call.args.len() == 2) else { return };
            let ExprKind::List(items) = &last.value.kind else { return };
            if !items.iter().any(|x| matches!(&x.kind, ExprKind::Name(n) if n == "t")) {
                return;
            }
            let kept: Vec<&str> = items
                .iter()
                .filter(|x| !matches!(&x.kind, ExprKind::Name(n) if n == "t"))
                .map(|x| slice(x.span))
                .collect();
            edits.insert(
                last.value.span.start as usize,
                (last.value.span.end as usize, format!("[{}]", kept.join(", "))),
            );
        });
    }
    let mut unknown = false;
    walk_file(&file, &mut |node| {
        let Node::Expr(e) = node else { return };
        let ExprKind::Call(call) = &e.kind else { return };
        if !matches!(&call.callee.kind, ExprKind::Name(n) if n == "t") || call.trailing.is_some() {
            return;
        }
        let Some((key, options)) = call.args.split_first() else { return };
        if key.label.is_some() || key.spread {
            unknown = true;
            return;
        }
        // The options: labelled arguments, or one record.
        let mut fields: Vec<(&str, &Expr)> = Vec::new();
        for option in options {
            match (&option.label, &option.value.kind) {
                (Some(label), _) => fields.push((label.name.as_str(), &option.value)),
                // `t("k", "Default")`: i18next's default text.
                (None, ExprKind::Str { .. }) if !option.spread => {
                    fields.push(("defaultValue", &option.value))
                }
                (None, ExprKind::Record(entries)) if !option.spread => {
                    for entry in entries {
                        match entry {
                            RecordEntry::Field { key, value } => fields.push((key.name.as_str(), value)),
                            RecordEntry::Spread(_) => unknown = true,
                        }
                    }
                }
                _ => unknown = true,
            }
        }
        let mut out = format!("String(localized: {}", slice(key.value.span));
        let mut args = Vec::new();
        let mut default = None;
        for (name, value) in fields {
            match name {
                // Kept as TS wrote it (a test's i18next mock shows it); i18next's `{{name}}` is `{name}`.
                "defaultValue" if default_value_supported() => {
                    default = Some(match &value.kind {
                        ExprKind::Str { .. } => slice(value.span).replace("{{", "{").replace("}}", "}"),
                        // A computed default (`REASON_DEFAULTS[reason] ?? reason`), as it is.
                        _ => slice(value.span).to_string(),
                    });
                }
                "defaultValue" => {}
                "count" => out.push_str(&format!(", count: {}", slice(value.span))),
                // One line: an interpolation does not span lines (a multi-line date chain).
                _ => args.push(format!("\"{name}\": \"\\({})\"", one_line(slice(value.span)))),
            }
        }
        if !args.is_empty() {
            out.push_str(&format!(", args: [{}]", args.join(", ")));
        }
        if let Some(default) = default {
            out.push_str(&format!(", defaultValue: {default}"));
        }
        out.push(')');
        edits.insert(e.span.start as usize, (e.span.end as usize, out));
    });
    if unknown {
        return None;
    }
    let mut out = String::with_capacity(source.len());
    let mut at = 0;
    for (start, (end, text)) in edits {
        if start < at {
            continue;
        }
        out.push_str(&source[at..start]);
        out.push_str(&text);
        at = end;
    }
    out.push_str(&source[at..]);
    // `t` among an effect's dependencies (`.task(id: (postId, t))`): no longer a value.
    if found {
        out = out
            .lines()
            .map(|l| {
                let Some(at) = l.find(".task(id: (") else { return l.to_string() };
                let open = at + ".task(id: (".len();
                let Some(close) = l[open..].find(')').map(|i| open + i) else { return l.to_string() };
                let items: Vec<&str> = l[open..close].split(',').map(str::trim).collect();
                if !items.contains(&"t") {
                    return l.to_string();
                }
                let kept: Vec<&str> = items.into_iter().filter(|i| *i != "t").collect();
                let ids =
                    if kept.len() == 1 { kept[0].to_string() } else { format!("({})", kept.join(", ")) };
                format!("{}{ids}{}", &l[..open - 1], &l[close + 1..])
            })
            .collect::<Vec<_>>()
            .join("\n")
            + "\n";
    }
    // i18next's `TFunction` type, once no parameter is typed by it.
    if handed && !out.contains("TFunction>") && !out.contains(": TFunction") {
        out = out
            .lines()
            .filter(|l| {
                !(l.starts_with("import ")
                    && l.contains("\"i18next\"")
                    && l.contains("TFunction")
                    && !l.contains(','))
            })
            .collect::<Vec<_>>()
            .join("\n")
            + "\n";
    }
    // The hook's import, once nothing calls it.
    if !out.contains(&format!("{HOOK}()")) {
        out = out
            .lines()
            .filter_map(|l| {
                if !(l.starts_with("import ") && l.contains("\"react-i18next\"")) {
                    return Some(l.to_string());
                }
                let open = l.find('{')?;
                let close = l.find('}')?;
                let names: Vec<&str> = l[open + 1..close]
                    .split(',')
                    .map(str::trim)
                    .filter(|n| !n.is_empty() && *n != HOOK)
                    .collect();
                (!names.is_empty())
                    .then(|| format!("{}{{ {} }}{}", &l[..open], names.join(", "), &l[close + 1..]))
            })
            .collect::<Vec<_>>()
            .join("\n")
            + "\n";
    }
    Some(out)
}

/// Whether this stdlib's `String.localized` takes a `defaultValue:` (Swift's
/// `String(localized:defaultValue:)`); before it, the default is dropped (the catalog holds it).
fn default_value_supported() -> bool {
    static SUPPORTED: std::sync::OnceLock<bool> = std::sync::OnceLock::new();
    *SUPPORTED.get_or_init(|| {
        bloom_lang::stdlib::SOURCES.iter().any(|(name, text)| {
            *name == "Localization.bloom"
                && text.split("public static func localized(").nth(1).is_some_and(|sig| {
                    sig.split(") -> String").next().is_some_and(|params| params.contains("defaultValue:"))
                })
        })
    })
}

/// `text` with each line break (and the indentation after it) as one space.
fn one_line(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut lines = text.lines();
    if let Some(first) = lines.next() {
        out.push_str(first.trim_end());
    }
    for line in lines {
        let line = line.trim();
        if !(out.ends_with('(')
            || out.ends_with('[')
            || line.starts_with(')')
            || line.starts_with(']')
            || line.starts_with('.')
            || line.is_empty())
        {
            out.push(' ');
        }
        out.push_str(line);
    }
    out
}

/// `source` without the `t` parameters of its file-private views and functions (`t: TFunction`,
/// `t: (String) -> String`) and the `t: t` arguments handed to them, or `None` when it has none
/// (or a public declaration takes `t`, whose importers hand it on).
fn drop_t_params(source: &str) -> Option<String> {
    let typed = |ty: &str| {
        let ty = ty.trim_start();
        ty.starts_with("TFunction")
            || ty.starts_with("(String) -> String")
            || ty.starts_with("Foreign<\"TFunction")
    };
    // Each `t: …` at a parameter or argument's start: (where it starts, where it ends).
    let mut params = Vec::new();
    let mut args = Vec::new();
    let bytes = source.as_bytes();
    for (at, _) in source.match_indices("t: ") {
        let before = source[..at].strip_suffix("_ ").unwrap_or(&source[..at]).trim_end_matches([' ', '\n']);
        if !(before.ends_with('(') || before.ends_with(','))
            || at > 0 && (bytes[at - 1].is_ascii_alphanumeric() || bytes[at - 1] == b'_')
        {
            continue;
        }
        let value_start = at + 3;
        let mut depth = 0i32;
        let mut end = source.len();
        for (i, c) in source[value_start..].char_indices() {
            match c {
                '(' | '[' | '{' | '<' => depth += 1,
                ')' | ']' | '}' | '>' if depth > 0 => depth -= 1,
                '>' => {}
                ')' | ']' | '}' => {
                    end = value_start + i;
                    break;
                }
                ',' | '\n' if depth == 0 => {
                    end = value_start + i;
                    break;
                }
                _ => {}
            }
        }
        let value = source[value_start..end].trim();
        // `_ t: TFunction` (a positional parameter): from its `_`.
        let at = if source[..at].ends_with("_ ") { at - 2 } else { at };
        // `t: t` handed on, or `t: TFunction` declared (`->` closes no bracket).
        if value == "t" {
            args.push((at, end));
        } else if typed(value) {
            let line_start = source[..at].rfind('\n').map_or(0, |i| i + 1);
            // The declaration this parameter belongs to: its header line, back to `view`/`fn`.
            let header = source[..at]
                .rmatch_indices('\n')
                .map(|(i, _)| source[i + 1..].trim_start())
                .chain(std::iter::once(source.trim_start()))
                .find(|l| {
                    ["view ", "fn ", "func ", "struct ", "async fn ", "private ", "pub ", "public "]
                        .iter()
                        .any(|k| l.starts_with(k))
                })
                .unwrap_or("");
            if !header.starts_with("private ") {
                return None;
            }
            let _ = line_start;
            params.push((at, end));
        }
    }
    // A struct's field, `let t: TFunction` (a view's prop), of a file-private struct.
    let mut at = 0;
    for line in source.split_inclusive('\n') {
        let start = at;
        at += line.len();
        let Some(ty) = line.trim().strip_prefix("let t:") else { continue };
        if !typed(ty) {
            continue;
        }
        let header =
            source[..start].lines().rev().map(str::trim_start).find(|l| l.contains("struct ")).unwrap_or("");
        if !header.starts_with("private struct ") {
            return None;
        }
        params.push((start, at));
    }
    if params.is_empty() {
        return None;
    }
    // The positional `t` handed to a function whose `_ t` goes (`statusLabel(note.status, t)`).
    let positional: Vec<String> = params
        .iter()
        .filter(|(s, _)| source[*s..].starts_with("_ t:"))
        .filter_map(|(s, _)| {
            let head = &source[..*s];
            let open = head.rfind("func ")? + "func ".len();
            let name: String =
                head[open..].chars().take_while(|c| c.is_alphanumeric() || *c == '_').collect();
            (!name.is_empty()).then_some(name)
        })
        .collect();
    for name in &positional {
        for (call, _) in source.match_indices(&format!("{name}(")) {
            if call > 0 && (bytes[call - 1].is_ascii_alphanumeric() || bytes[call - 1] == b'_') {
                continue;
            }
            let open = call + name.len() + 1;
            let mut depth = 0i32;
            let mut item = open;
            for (i, c) in source[open..].char_indices() {
                let i = open + i;
                match c {
                    '(' | '[' | '{' => depth += 1,
                    ')' | ']' | '}' if depth > 0 => depth -= 1,
                    ',' | ')' if depth == 0 => {
                        if source[item..i].trim() == "t" {
                            let from = source[..item].trim_end().len();
                            let start =
                                if source[..from].ends_with(',') && c == ')' { from - 1 } else { item };
                            let stop = if c == ',' { i + 1 } else { i };
                            args.push((start, stop));
                        }
                        if c == ')' {
                            break;
                        }
                        item = i + 1;
                    }
                    _ => {}
                }
            }
        }
    }
    let lines: Vec<(usize, usize)> =
        params.iter().copied().filter(|(s, e)| source[*s..*e].trim_start().starts_with("let t:")).collect();
    let mut cuts: Vec<(usize, usize)> = params.into_iter().chain(args).collect();
    cuts.sort();
    let mut out = source.to_string();
    for (at, end) in cuts.into_iter().rev() {
        // A field's whole line.
        if lines.contains(&(at, end)) {
            out.replace_range(at..end, "");
            continue;
        }
        // With the separator after it (`t: t, `), or before it when it is the last (`, t: t`).
        let after = &out[end..];
        let (from, to) = if let Some(rest) = after.strip_prefix(',') {
            let skip = rest.len() - rest.trim_start_matches([' ', '\n']).len();
            (at, end + 1 + skip)
        } else {
            let before = out[..at].trim_end_matches([' ', '\n']);
            match before.strip_suffix(',') {
                Some(b) => (b.len(), end),
                None => (at, end),
            }
        };
        out.replace_range(from..to, "");
    }
    Some(out)
}

#[cfg(test)]
mod t_params {
    use super::drop_t_params;

    #[test]
    fn a_private_views_t_prop_and_its_argument_go() {
        let source = "private struct Row: View {\n  let label: String\n  let t: (String) -> String\n}\n\n\
                      public struct Rows: View {\n  var body: some View {\n    Row(label: \"a\", t: t)\n  }\n}\n";
        let out = drop_t_params(source).expect("dropped");
        assert!(!out.contains("let t:"), "{out}");
        assert!(out.contains("Row(label: \"a\")"), "{out}");
    }

    #[test]
    fn a_private_functions_positional_t_and_its_argument_go() {
        let source = "private func label(_ s: String, _ t: TFunction) -> String {\n  t(s)\n}\n\n\
                      let x = label(\"a\", t)\n";
        let out = drop_t_params(source).expect("dropped");
        assert!(out.contains("private func label(_ s: String) -> String"), "{out}");
        assert!(out.contains("label(\"a\")"), "{out}");
    }

    #[test]
    fn a_public_declaration_keeps_its_t() {
        let source = "public struct Row: View {\n  let t: (String) -> String\n}\n";
        assert!(drop_t_params(source).is_none());
    }
}
