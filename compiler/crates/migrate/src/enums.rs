//! A file's own string-literal union (`private typealias SortBy = "trending" | "top_rated"`, TS's
//! `type SortBy = 'trending' | 'top_rated'`) as Swift's raw-value enum:
//!
//! ```bloom
//! private enum SortBy: String {
//!   case trending
//!   case topRated = "top_rated"
//! }
//! ```
//!
//! In TS a case is its raw value, so the emitted type is still the literal union. The file's
//! reads follow bloomc: a literal where the enum is expected is its case (`"trending"` →
//! `.trending`), and the enum where a `String` is expected is its `.rawValue`. Only a `private`
//! alias is rewritten (main's ruling: same-file unions first; a union other modules read waits for
//! the two-phase `--write`). The pass is kept only when the file then checks.

use std::collections::HashMap;

const KEYWORDS: &[&str] = &[
    "as",
    "break",
    "case",
    "catch",
    "class",
    "continue",
    "default",
    "defer",
    "do",
    "else",
    "enum",
    "extension",
    "false",
    "for",
    "func",
    "guard",
    "if",
    "import",
    "in",
    "init",
    "is",
    "let",
    "none",
    "private",
    "protocol",
    "public",
    "repeat",
    "return",
    "self",
    "static",
    "struct",
    "super",
    "switch",
    "throw",
    "throws",
    "true",
    "try",
    "typealias",
    "var",
    "where",
    "while",
];

/// `source` with its private string unions as raw-value enums and their reads fixed, or `None`
/// when it has none or the result does not check.
pub fn string_unions(source: &str, filename: &str, options: &bloom_lang::Options) -> Option<String> {
    let mut enums: HashMap<String, HashMap<String, String>> = HashMap::new();
    let mut out = String::with_capacity(source.len());
    for line in source.split_inclusive('\n') {
        match union_enum(line) {
            Some((name, cases, text)) => {
                enums.insert(name, cases);
                out.push_str(&text);
            }
            None => out.push_str(line),
        }
    }
    if enums.is_empty() {
        return None;
    }
    let mut text = bloom_fmt::format(&out, filename).ok()?;
    for _ in 0..6 {
        let compiled = crate::spelling::compile(&text, filename, options);
        if compiled.diagnostics.is_empty() {
            return Some(text);
        }
        let mut edits: Vec<(usize, usize, String)> = Vec::new();
        for d in &compiled.diagnostics {
            if d.code != "B0201" {
                continue;
            }
            let (start, end) = (d.span.start as usize, d.span.end as usize);
            let Some(span) = text.get(start..end) else { continue };
            let Some(rest) = d.message.strip_prefix("expected `") else { continue };
            let Some((expected, found)) = rest.split_once("`, found `") else { continue };
            let found = found.trim_end_matches('`');
            let expected_base = expected.trim_end_matches('?');
            let found_base = found.trim_end_matches('?');
            // A literal where the enum is expected: its case.
            if let Some(cases) = enums.get(expected_base)
                && span.starts_with('"')
                && span.ends_with('"')
                && let Some(case) = cases.get(&span[1..span.len() - 1])
            {
                edits.push((start, end, format!(".{case}")));
                continue;
            }
            // The enum where a `String` is expected: its raw value.
            if enums.contains_key(found_base) && expected_base == "String" {
                let optional = found.ends_with('?');
                let read = if span.chars().all(|c| c.is_alphanumeric() || matches!(c, '_' | '.' | '!')) {
                    span.to_string()
                } else {
                    format!("({span})")
                };
                let raw = if optional { format!("{read}?.rawValue") } else { format!("{read}.rawValue") };
                edits.push((start, end, raw));
            }
        }
        if edits.is_empty() {
            return None;
        }
        edits.sort_by_key(|(start, ..)| std::cmp::Reverse(*start));
        let mut last = usize::MAX;
        for (start, end, replacement) in edits {
            if end > last {
                continue;
            }
            text.replace_range(start..end, &replacement);
            last = start;
        }
    }
    None
}

/// `private typealias X = "a" | "b_c"` as the enum's text, its name and its cases by raw value.
fn union_enum(line: &str) -> Option<(String, HashMap<String, String>, String)> {
    let indent = &line[..line.len() - line.trim_start().len()];
    let rest = line.trim().strip_prefix("private typealias ")?;
    let (name, union) = rest.split_once(" = ")?;
    if !name.chars().all(|c| c.is_alphanumeric() || c == '_') {
        return None;
    }
    let mut cases = HashMap::new();
    let mut lines = Vec::new();
    let mut seen = std::collections::HashSet::new();
    for member in union.split(" | ") {
        let raw = member.trim().strip_prefix('"')?.strip_suffix('"')?;
        if raw.is_empty() || raw.contains(['"', '\\']) {
            return None;
        }
        let case = case_name(raw)?;
        if !seen.insert(case.clone()) {
            return None;
        }
        lines.push(if case == raw {
            format!("{indent}  case {case}")
        } else {
            format!("{indent}  case {case} = \"{raw}\"")
        });
        cases.insert(raw.to_string(), case);
    }
    if cases.len() < 2 {
        return None;
    }
    let text = format!("{indent}private enum {name}: String {{\n{}\n{indent}}}\n", lines.join("\n"));
    Some((name.to_string(), cases, text))
}

/// A raw value's case name in Swift's lowerCamelCase (`top_rated` → `topRated`).
fn case_name(raw: &str) -> Option<String> {
    let mut out = String::new();
    let mut upper = false;
    for c in raw.chars() {
        if c == '_' || c == '-' || c == ' ' || c == '.' {
            upper = !out.is_empty();
            continue;
        }
        if !c.is_ascii_alphanumeric() {
            return None;
        }
        if out.is_empty() {
            if c.is_ascii_digit() {
                return None;
            }
            out.extend(c.to_lowercase());
        } else if upper {
            out.extend(c.to_uppercase());
            upper = false;
        } else {
            out.push(c);
        }
    }
    (!out.is_empty() && !KEYWORDS.contains(&out.as_str())).then_some(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_cases_in_lower_camel_case() {
        assert_eq!(case_name("top_rated").as_deref(), Some("topRated"));
        assert_eq!(case_name("followers-only").as_deref(), Some("followersOnly"));
        assert_eq!(case_name("Card").as_deref(), Some("card"));
        assert_eq!(case_name("default"), None);
        assert_eq!(case_name("1st"), None);
    }

    #[test]
    fn writes_a_raw_value_enum() {
        let (name, cases, text) =
            union_enum("private typealias SortBy = \"trending\" | \"top_rated\"\n").unwrap();
        assert_eq!(name, "SortBy");
        assert_eq!(cases["top_rated"], "topRated");
        assert_eq!(
            text,
            "private enum SortBy: String {\n  case trending\n  case topRated = \"top_rated\"\n}\n"
        );
    }
}
