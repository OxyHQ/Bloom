//! The language server's code actions beyond a diagnostic's own fix-it: the `import` a name of
//! another module needs (B0202/B0204), a margin rewritten to the view's outer padding and a
//! z-index dropped (B0508), a string key added to the catalogs that miss it (B0840, B0842), and a
//! string literal extracted to the base catalog as `String(localized:defaultValue:)`.

use std::path::{Path, PathBuf};

use bloom_lang::{Diagnostic, Span};

use crate::complete;
use crate::workspace;

/// One edit: in the document (`file` none) or in another file, which `create` makes first when
/// it is not there.
#[derive(Debug, Clone, PartialEq)]
pub struct Edit {
    pub file: Option<PathBuf>,
    pub span: Span,
    pub text: String,
    pub create: bool,
}

impl Edit {
    fn here(span: Span, text: impl Into<String>) -> Self {
        Edit { file: None, span, text: text.into(), create: false }
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct Action {
    pub title: String,
    /// LSP's kind: `quickfix`, `refactor.extract`, `refactor.rewrite`.
    pub kind: &'static str,
    pub preferred: bool,
    /// The diagnostic it fixes (its index among the ones given).
    pub fixes: Option<usize>,
    pub edits: Vec<Edit>,
}

/// The actions for the diagnostics of `text` (the file at `path`) that touch `start..end`, and
/// the refactors of what is there.
pub fn actions(text: &str, path: &Path, diagnostics: &[&Diagnostic], start: u32, end: u32) -> Vec<Action> {
    let mut out = Vec::new();
    for (index, d) in diagnostics.iter().enumerate() {
        if !(d.span.start <= end && start <= d.span.end) {
            continue;
        }
        let fixes = Some(index);
        match d.code {
            "B0202" | "B0204" => {
                if let Some(module) = d.help.as_deref().and_then(import_named) {
                    let (span, new) = complete::import_edit(text, module);
                    out.push(Action {
                        title: format!("Add `import {module}`"),
                        kind: "quickfix",
                        preferred: true,
                        fixes,
                        edits: vec![Edit::here(span, new)],
                    });
                }
            }
            "B0508" => out.extend(placement(text, d.span).into_iter().map(|a| Action { fixes, ..a })),
            "B0840" | "B0842" => {
                if let Some(action) = add_key(text, path, d) {
                    out.push(Action { fixes, ..action });
                }
            }
            _ => {}
        }
    }
    if let Some(action) = extract_string(text, path, start, end) {
        out.push(action);
    }
    out
}

/// `` `x` is in module `Feed`: add `import Feed` `` names `Feed`.
fn import_named(help: &str) -> Option<&str> {
    let rest = &help[help.find("add `import ")? + "add `import ".len()..];
    let module = &rest[..rest.find('`')?];
    module.chars().all(|c| c.is_alphanumeric() || c == '_').then_some(module)
}

/// The modifiers that leave a view's box as it is, safe after a margin turned padding: nothing
/// they do paints or reads the box.
const BOX_NEUTRAL: &[&str] = &[
    "id",
    "testID",
    "label",
    "hint",
    "role",
    "accessibilityHidden",
    "accessibilityElement",
    "task",
    "onAppear",
    "onDisappear",
    "onChange",
    "transition",
    "animation",
    "tag",
    "title",
];

/// The modifiers that act on a view's outermost box wherever they are written (press, hover,
/// gestures): a padding there would grow what they cover.
const OUTERMOST: &[&str] = &[
    "onPress",
    "onLongPress",
    "onHover",
    "hoverGroup",
    "hitSlop",
    "drag",
    "swipe",
    "pinch",
    "onTap",
    "onDoubleTap",
    "pressScale",
];

/// The modifier call whose name is at `name`: its `.` and the end of its `)`.
fn modifier_call(text: &str, name: Span) -> Option<(usize, usize)> {
    let dot = text[..name.start as usize].trim_end().strip_suffix('.')?.len();
    let open =
        name.end as usize + text[name.end as usize..].len() - text[name.end as usize..].trim_start().len();
    if text.as_bytes().get(open) != Some(&b'(') {
        return None;
    }
    let close = matching_paren(text, open)?;
    Some((dot, close + 1))
}

fn matching_paren(text: &str, open: usize) -> Option<usize> {
    let bytes = text.as_bytes();
    let mut depth = 0i32;
    let mut i = open;
    let mut in_string = false;
    while i < bytes.len() {
        match bytes[i] {
            b'\\' if in_string => i += 1,
            b'"' => in_string = !in_string,
            b'(' | b'[' | b'{' if !in_string => depth += 1,
            b')' | b']' | b'}' if !in_string => {
                depth -= 1;
                if depth == 0 {
                    return Some(i);
                }
            }
            _ => {}
        }
        i += 1;
    }
    None
}

/// The names of the modifiers chained after `end` (the `)` of one), in order.
fn modifiers_after(text: &str, mut end: usize) -> Vec<&str> {
    let mut out = Vec::new();
    loop {
        let rest = &text[end..];
        let skipped = rest.len() - rest.trim_start().len();
        let Some(after_dot) = rest.trim_start().strip_prefix('.') else { break };
        let name_len =
            after_dot.find(|c: char| !(c.is_alphanumeric() || c == '_')).unwrap_or(after_dot.len());
        if name_len == 0 {
            break;
        }
        let name_start = end + skipped + 1;
        out.push(&text[name_start..name_start + name_len]);
        let after_name = name_start + name_len;
        let tail = &text[after_name..];
        let open = after_name + tail.len() - tail.trim_start().len();
        if text.as_bytes().get(open) == Some(&b'(') {
            match matching_paren(text, open) {
                Some(close) => end = close + 1,
                None => break,
            }
        } else {
            end = after_name;
        }
    }
    out
}

/// The names of the modifiers of the chain the call at `dot` is in, before it.
fn modifiers_before(text: &str, dot: usize) -> Vec<&str> {
    // The chain's own lines: back to the statement that starts it (a line not starting with `.`
    // or `}`/`)` closing a builder).
    let start = text[..dot].rfind("\n\n").map_or(0, |i| i + 2);
    let chunk = &text[start..dot];
    chunk
        .match_indices('.')
        .filter_map(|(i, _)| {
            let name = &chunk[i + 1..];
            let len = name.find(|c: char| !(c.is_alphanumeric() || c == '_')).unwrap_or(name.len());
            // A call: arguments, or a trailing closure (`.onPress { … }`).
            (len > 0 && name[len..].trim_start().starts_with(['(', '{'])).then(|| &name[..len])
        })
        .collect()
}

/// B0508: `.margin(x)` as the view's outer `.padding(x)` when nothing after it paints or reads
/// the box and nothing in the chain acts on the outermost box (a press would cover the padding);
/// `.zIndex(…)` dropped (the later view is drawn over the earlier). An offset or a position has no
/// mechanical rewrite: where the view goes is a layout to write (a stack, a `ZStack` layer).
fn placement(text: &str, name: Span) -> Vec<Action> {
    let modifier = &text[name.start as usize..name.end as usize];
    let Some((dot, end)) = modifier_call(text, name) else { return Vec::new() };
    match modifier {
        "margin" => {
            let args = &text[name.end as usize..end];
            // A negative or an `auto` margin pulls or centres: no padding does that.
            if args.contains('-') || args.contains("auto") || args.contains("minus") {
                return Vec::new();
            }
            let after = modifiers_after(text, end);
            let before = modifiers_before(text, dot);
            if !after.iter().all(|m| BOX_NEUTRAL.contains(m))
                || before.iter().chain(&after).any(|m| OUTERMOST.contains(m))
            {
                return Vec::new();
            }
            vec![Action {
                title: "Use `.padding`: nothing after the margin paints, so the view's outer padding is the same space"
                    .into(),
                kind: "quickfix",
                preferred: true,
                fixes: None,
                edits: vec![Edit::here(name, "padding")],
            }]
        }
        "zIndex" => {
            // The whole call, and its line when it is alone on it.
            let line_start = text[..dot].rfind('\n').map_or(0, |i| i + 1);
            let line_end = text[end..].find('\n').map_or(text.len(), |i| end + i);
            let alone = text[line_start..dot].trim().is_empty() && text[end..line_end].trim().is_empty();
            let span = if alone {
                Span::new(line_start.saturating_sub(1) as u32, line_end as u32)
            } else {
                Span::new(dot as u32, end as u32)
            };
            vec![Action {
                title:
                    "Remove `.zIndex`: a later view is drawn over an earlier one, so order the views instead"
                        .into(),
                kind: "quickfix",
                preferred: false,
                fixes: None,
                edits: vec![Edit::here(span, "")],
            }]
        }
        _ => Vec::new(),
    }
}

/// The string literal around `start..end` (both inside it): its quotes' offsets.
fn string_literal(text: &str, start: u32, end: u32) -> Option<(usize, usize)> {
    let (start, end) = (start as usize, end as usize);
    let line_start = text[..start].rfind('\n').map_or(0, |i| i + 1);
    let line_end = text[start..].find('\n').map_or(text.len(), |i| start + i);
    let mut open = None;
    let mut chars = text[line_start..line_end].char_indices();
    while let Some((i, c)) = chars.next() {
        let at = line_start + i;
        match (open, c) {
            (Some(_), '\\') => {
                chars.next();
            }
            (Some(quote), '"') => {
                if quote < start && end <= at {
                    return Some((quote, at));
                }
                open = None;
            }
            (None, '"') => open = Some(at),
            _ => {}
        }
    }
    None
}

/// The calls whose string is no text a person reads: a key, a picture, a token, an address.
const NOT_TEXT: &[&str] =
    &["Image", "localized", "Icon", "route", "redirect", "import", "id", "testID", "systemImage"];

/// A string literal's text as a key of the base catalog: `String(localized: "home.goToTheFirst",
/// defaultValue: "Go to the first screen")` in its place, and the key with its text added to
/// `locales/<base>.json` (made when the package has none).
fn extract_string(text: &str, path: &Path, start: u32, end: u32) -> Option<Action> {
    let (open, close) = string_literal(text, start, end)?;
    let literal = &text[open + 1..close];
    // An interpolation, an empty string or one with no letter is no text to translate.
    if literal.contains("\\(") || literal.contains("${") || !literal.chars().any(char::is_alphabetic) {
        return None;
    }
    let before = text[..open].trim_end();
    let callee = {
        let mut b = before.trim_end_matches(['(', ',', ':']).trim_end();
        if before.ends_with(':') {
            // `localized: "…"`: the label.
            b = before.trim_end_matches(':').trim_end();
        }
        let word_start = b.rfind(|c: char| !(c.is_alphanumeric() || c == '_')).map_or(0, |i| i + 1);
        &b[word_start..]
    };
    if NOT_TEXT.contains(&callee)
        || before.ends_with("import")
        || text[..open].trim_end().ends_with("@route(")
    {
        return None;
    }
    // A modifier's string argument is a token (`.padding("md")`), no text.
    if text[..open].trim_end().ends_with('(') {
        let paren = text[..open].trim_end().len() - 1;
        let name_start =
            text[..paren].rfind(|c: char| !(c.is_alphanumeric() || c == '_')).map_or(0, |i| i + 1);
        if text[..name_start].ends_with('.') {
            return None;
        }
    }
    let root = workspace::package_root(path)?;
    let catalogs = workspace::catalogs(&root);
    let (catalog, keys) = match catalogs.first() {
        Some((_, file, keys)) => (file.clone(), keys.clone()),
        None => (root.join(bloom_lang::i18n::LOCALES).join("en.json"), Default::default()),
    };
    let key = {
        let base = format!("{}.{}", key_prefix(text, open, path), key_words(literal));
        let mut key = base.clone();
        let mut n = 2;
        while keys.contains_key(&key) {
            key = format!("{base}{n}");
            n += 1;
        }
        key
    };
    let quoted = crate::json::write(&crate::json::Value::String(literal.to_string()));
    let replacement = format!("String(localized: \"{key}\", defaultValue: {quoted})");
    let mut edits = vec![Edit::here(Span::new(open as u32, close as u32 + 1), replacement)];
    edits.push(catalog_edit(&catalog, &key, literal)?);
    Some(Action {
        title: format!("Extract to {} as `{key}`", shown(&root, &catalog)),
        kind: "refactor.extract",
        preferred: false,
        fixes: None,
        edits,
    })
}

fn shown(root: &Path, file: &Path) -> String {
    file.strip_prefix(root).unwrap_or(file).to_string_lossy().replace('\\', "/")
}

/// The first part of a new key: the view the string is in, without `Screen`/`View`, first letter
/// lowercased (`HomeScreen` is `home`), else the file's name.
fn key_prefix(text: &str, at: usize, path: &Path) -> String {
    let declared = text[..at].rmatch_indices("struct ").find_map(|(i, _)| {
        let rest = &text[i + "struct ".len()..];
        let name = &rest[..rest.find(|c: char| !(c.is_alphanumeric() || c == '_'))?];
        (!name.is_empty()).then_some(name)
    });
    let name = declared
        .map(|n| n.trim_end_matches("Screen").trim_end_matches("View").to_string())
        .filter(|n| !n.is_empty())
        .unwrap_or_else(|| {
            let stem = path.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();
            stem.split('.').next().unwrap_or("").to_string()
        });
    let mut chars = name.chars();
    match chars.next() {
        Some(first) => first.to_lowercase().chain(chars).filter(|c| c.is_alphanumeric()).collect(),
        None => "text".into(),
    }
}

/// A text's first words as a key's last part: `Go to the first screen` is `goToTheFirst`.
fn key_words(text: &str) -> String {
    let words: Vec<String> = text
        .split(|c: char| !c.is_alphanumeric())
        .filter(|w| !w.is_empty())
        .take(4)
        .map(str::to_lowercase)
        .collect();
    let mut out = String::new();
    for (i, word) in words.iter().enumerate() {
        if i == 0 {
            out.push_str(word);
        } else {
            let mut chars = word.chars();
            if let Some(first) = chars.next() {
                out.extend(first.to_uppercase());
                out.push_str(chars.as_str());
            }
        }
    }
    if out.is_empty() { "text".into() } else { out }
}

/// B0840 (no such key in the base catalog): the key added there, with its `defaultValue` as its
/// text (else the key). B0842 (missing in other catalogs): the key added to each of them with the
/// base locale's text, to translate.
fn add_key(text: &str, path: &Path, d: &Diagnostic) -> Option<Action> {
    let key = d.message.split('`').nth(1)?.to_string();
    let root = workspace::package_root(path)?;
    let catalogs = workspace::catalogs(&root);
    let (base_locale, base_file, base_keys) = catalogs.first()?;
    if d.code == "B0840" {
        // `String(localized: "k", defaultValue: "Text")`: its text.
        let after = &text[d.span.end as usize..];
        let line = &after[..after.find('\n').unwrap_or(after.len())];
        let default = line.find("defaultValue:").and_then(|at| {
            let rest = line[at + "defaultValue:".len()..].trim_start().strip_prefix('"')?;
            Some(rest[..rest.find('"')?].to_string())
        });
        let value = default.unwrap_or_else(|| key.clone());
        return Some(Action {
            title: format!("Add \"{key}\" to {}", shown(&root, base_file)),
            kind: "quickfix",
            preferred: true,
            fixes: None,
            edits: vec![catalog_edit(base_file, &key, &value)?],
        });
    }
    let value = base_keys.get(&key)?.clone();
    let missing: Vec<&(String, PathBuf, _)> =
        catalogs.iter().skip(1).filter(|(_, _, keys)| !keys.contains_key(&key)).collect();
    if missing.is_empty() {
        return None;
    }
    let edits: Vec<Edit> =
        missing.iter().filter_map(|(_, file, _)| catalog_edit(file, &key, &value)).collect();
    let names: Vec<String> = missing.iter().map(|(locale, ..)| format!("{locale}.json")).collect();
    Some(Action {
        title: format!("Add \"{key}\" to {} with the {base_locale} text", names.join(", ")),
        kind: "quickfix",
        preferred: true,
        fixes: None,
        edits,
    })
}

/// The edit that adds `key` (dots nest it, as i18next writes `locales/`) with `value` to the
/// catalog `file`, written where its object is: its last member gets a comma, the new one its
/// indentation. A catalog that is not there is made.
fn catalog_edit(file: &Path, key: &str, value: &str) -> Option<Edit> {
    let Ok(source) = std::fs::read_to_string(file) else {
        let text = nested(key.split('.').collect::<Vec<_>>().as_slice(), value, 1);
        return Some(Edit {
            file: Some(file.to_path_buf()),
            span: Span::new(0, 0),
            text: format!("{text}\n"),
            create: true,
        });
    };
    let (span, text) = insert_key(&source, key, value)?;
    Some(Edit { file: Some(file.to_path_buf()), span, text, create: false })
}

/// `{ "a": { "b": "v" } }` of `["a", "b"]`, indented as at `depth`.
fn nested(path: &[&str], value: &str, depth: usize) -> String {
    let quote = |s: &str| crate::json::write(&crate::json::Value::String(s.to_string()));
    let pad = "  ".repeat(depth);
    let close = "  ".repeat(depth - 1);
    match path {
        [] => quote(value),
        [last] => format!("{{\n{pad}{}: {}\n{close}}}", quote(last), quote(value)),
        [first, rest @ ..] => {
            format!("{{\n{pad}{}: {}\n{close}}}", quote(first), nested(rest, value, depth + 1))
        }
    }
}

/// A JSON object of `source`: where its `{` and `}` are, and its members' keys with the spans of
/// their values.
struct JsonObject {
    open: usize,
    close: usize,
    members: Vec<(String, usize, usize)>,
}

/// The object whose `{` is at `open`.
fn json_object(source: &str, open: usize) -> Option<JsonObject> {
    let bytes = source.as_bytes();
    let mut members = Vec::new();
    let mut i = open + 1;
    loop {
        while i < bytes.len() && (bytes[i].is_ascii_whitespace() || bytes[i] == b',') {
            i += 1;
        }
        match bytes.get(i)? {
            b'}' => return Some(JsonObject { open, close: i, members }),
            b'"' => {}
            // A comment (`//`) in a catalog: passed over.
            b'/' => {
                i = source[i..].find('\n').map_or(source.len(), |n| i + n);
                continue;
            }
            _ => return None,
        }
        let key_end = string_end(source, i)?;
        let key = crate::json::parse(&source[i..=key_end]).ok()?.as_str()?.to_string();
        i = key_end + 1;
        while bytes.get(i)?.is_ascii_whitespace() || bytes[i] == b':' {
            i += 1;
        }
        let value_start = i;
        let value_end = value_end(source, i)?;
        members.push((key, value_start, value_end));
        i = value_end;
    }
}

fn string_end(source: &str, open: usize) -> Option<usize> {
    let bytes = source.as_bytes();
    let mut i = open + 1;
    while i < bytes.len() {
        match bytes[i] {
            b'\\' => i += 1,
            b'"' => return Some(i),
            _ => {}
        }
        i += 1;
    }
    None
}

/// Where the value starting at `start` ends (one past it).
fn value_end(source: &str, start: usize) -> Option<usize> {
    let bytes = source.as_bytes();
    match bytes.get(start)? {
        b'"' => string_end(source, start).map(|e| e + 1),
        b'{' | b'[' => {
            let mut depth = 0i32;
            let mut i = start;
            while i < bytes.len() {
                match bytes[i] {
                    b'"' => i = string_end(source, i)?,
                    b'{' | b'[' => depth += 1,
                    b'}' | b']' => {
                        depth -= 1;
                        if depth == 0 {
                            return Some(i + 1);
                        }
                    }
                    _ => {}
                }
                i += 1;
            }
            None
        }
        _ => Some(start + source[start..].find([',', '}', ']', '\n']).unwrap_or(source.len() - start)),
    }
}

/// The insertion that adds `key` with `value` to the catalog `source`: into the deepest object
/// its dotted path already has (a flat catalog, whose keys have dots, takes it whole).
fn insert_key(source: &str, key: &str, value: &str) -> Option<(Span, String)> {
    let open = source.find('{')?;
    let mut object = json_object(source, open)?;
    let flat = object.members.iter().any(|(k, ..)| k.contains('.'));
    let parts: Vec<&str> = if flat { vec![key] } else { key.split('.').collect() };
    let mut depth = 1;
    let mut rest: &[&str] = &parts;
    while let [first, tail @ ..] = rest {
        let Some((_, start, _)) = object.members.iter().find(|(k, ..)| k == first) else { break };
        if tail.is_empty() {
            // The key is there already.
            return None;
        }
        if source.as_bytes()[*start] != b'{' {
            return None;
        }
        object = json_object(source, *start)?;
        rest = tail;
        depth += 1;
    }
    let quote = |s: &str| crate::json::write(&crate::json::Value::String(s.to_string()));
    let (first, tail) = rest.split_first()?;
    // The members' own indentation, else one step in from the object's line.
    let indent = match object.members.last() {
        Some((_, start, _)) => {
            let line_start = source[..*start].rfind('\n').map_or(0, |i| i + 1);
            let line = &source[line_start..*start];
            line[..line.len() - line.trim_start().len()].to_string()
        }
        None => "  ".repeat(depth),
    };
    let value_text = if tail.is_empty() { quote(value) } else { nested(tail, value, indent.len() / 2 + 1) };
    let member = format!("{}: {value_text}", quote(first));
    let one_line = !source[object.open..object.close].contains('\n') && !object.members.is_empty();
    match object.members.last() {
        Some((_, _, end)) if one_line => Some((Span::new(*end as u32, *end as u32), format!(", {member}"))),
        Some((_, _, end)) => Some((Span::new(*end as u32, *end as u32), format!(",\n{indent}{member}"))),
        None => {
            let close_indent = &indent[..indent.len().saturating_sub(2)];
            Some((
                Span::new(object.open as u32 + 1, object.close as u32),
                format!("\n{indent}{member}\n{close_indent}"),
            ))
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn apply(source: &str, (span, text): (Span, String)) -> String {
        let mut out = source.to_string();
        out.replace_range(span.start as usize..span.end as usize, &text);
        out
    }

    #[test]
    fn a_key_goes_into_its_object_with_its_indentation() {
        let source = "{\n  \"home\": {\n    \"title\": \"Home\"\n  },\n  \"settings\": { \"title\": \"Settings\" }\n}\n";
        let added = apply(source, insert_key(source, "home.subtitle", "Welcome").unwrap());
        assert_eq!(
            added,
            "{\n  \"home\": {\n    \"title\": \"Home\",\n    \"subtitle\": \"Welcome\"\n  },\n  \"settings\": { \"title\": \"Settings\" }\n}\n"
        );
        let one_line = apply(source, insert_key(source, "settings.back", "Back").unwrap());
        assert!(one_line.contains("{ \"title\": \"Settings\", \"back\": \"Back\" }"), "{one_line}");
        let new_object = apply(source, insert_key(source, "chat.empty.title", "Nothing").unwrap());
        assert!(crate::json::parse(&new_object).is_ok(), "{new_object}");
        assert_eq!(
            crate::json::parse(&new_object).unwrap().get("chat").get("empty").get("title").as_str(),
            Some("Nothing")
        );
        assert_eq!(insert_key(source, "home.title", "x"), None, "there already");
        let flat = "{ \"home.title\": \"Home\" }";
        assert_eq!(
            apply(flat, insert_key(flat, "home.sub", "S").unwrap()),
            "{ \"home.title\": \"Home\", \"home.sub\": \"S\" }"
        );
        assert_eq!(
            apply("{}", insert_key("{}", "a.b", "c").unwrap()).replace(char::is_whitespace, ""),
            "{\"a\":{\"b\":\"c\"}}"
        );
    }

    #[test]
    fn a_margin_is_padding_only_when_nothing_after_it_paints() {
        let span_of = |text: &str, word: &str| {
            let at = text.find(word).unwrap() as u32;
            Span::new(at, at + word.len() as u32)
        };
        let safe = "Text(\"a\")\n  .background(.card)\n  .margin(.md)\n  .id(\"x\")\n";
        let actions = placement(safe, span_of(safe, "margin"));
        assert_eq!(actions.len(), 1);
        assert_eq!(actions[0].edits, vec![Edit::here(span_of(safe, "margin"), "padding")]);
        // A fill after it, a press anywhere, a negative margin: not the same view.
        for unsafe_ in [
            "Text(\"a\").margin(.md).background(.card)\n",
            "Text(\"a\").onPress { go() }.margin(.md)\n",
            "Text(\"a\").margin(.top, \"-md\")\n",
        ] {
            assert!(placement(unsafe_, span_of(unsafe_, "margin")).is_empty(), "{unsafe_}");
        }
        let layered = "ZStack {\n  Badge()\n    .zIndex(2)\n}\n";
        let removed = placement(layered, span_of(layered, "zIndex"));
        let edit = &removed[0].edits[0];
        let mut out = layered.to_string();
        out.replace_range(edit.span.start as usize..edit.span.end as usize, &edit.text);
        assert_eq!(out, "ZStack {\n  Badge()\n}\n");
        let offset = "Text(\"a\").offset(x: 4)\n";
        assert!(placement(offset, span_of(offset, "offset")).is_empty());
    }

    #[test]
    fn a_literal_becomes_a_key_named_after_its_view_and_words() {
        assert_eq!(key_words("Go to the first screen"), "goToTheFirst");
        assert_eq!(
            key_prefix(
                "struct HomeScreen: View {\n  var body: some View { Text(\"x\") }",
                40,
                Path::new("a/index.bloom")
            ),
            "home"
        );
        assert_eq!(key_prefix("let x = \"y\"", 8, Path::new("a/settings.web.bloom")), "settings");
        let text = "Text(\"Hello there\").padding(\"md\")";
        assert_eq!(string_literal(text, 8, 8), Some((5, 17)));
        assert_eq!(string_literal(text, 30, 30), Some((28, 31)));
        assert_eq!(import_named("`PostCard` is in module `Cards`: add `import Cards`"), Some("Cards"));
    }
}
