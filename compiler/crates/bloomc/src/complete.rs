//! Completion in a `.bloom` document: what is in scope (and the public names of the package's
//! other modules, each with the `import` it needs), a receiver's members after `.` (struct
//! fields, enum cases with their values, a node's modifiers), the expected enum's cases after a
//! bare `.`, the tokens a modifier's argument takes (`.padding(.md)`, `.foregroundStyle(.muted)`,
//! `VStack(spacing: .sm)`, and inside a 0.x string `.padding("md")`), the glyphs where an icon
//! goes (`Icon(.heart)`, `.icon(.robot2)`, `icon: "home"`), the package's pictures in
//! `Image("…")`, its string keys in `String(localized: "…")`, and the keywords.

use std::collections::BTreeSet;

use bloom_lang::analysis::CaseValues;
use bloom_lang::{Analysis, DefinitionKind, MemberKind, Span};
use bloom_language_compiler::spec::{MODIFIERS, NODES, NodeSpec, OBJECTS, TOKEN_SETS};

/// LSP's `CompletionItemKind`s used here.
pub mod kind {
    pub const TEXT: u32 = 1;
    pub const METHOD: u32 = 2;
    pub const FUNCTION: u32 = 3;
    pub const CONSTRUCTOR: u32 = 4;
    pub const FIELD: u32 = 5;
    pub const VARIABLE: u32 = 6;
    pub const CLASS: u32 = 7;
    pub const MODULE: u32 = 9;
    pub const VALUE: u32 = 12;
    pub const KEYWORD: u32 = 14;
    pub const COLOR: u32 = 16;
    pub const FILE: u32 = 17;
    pub const ENUM_MEMBER: u32 = 20;
}

#[derive(Debug, Clone, PartialEq, Default)]
pub struct Item {
    pub label: String,
    pub kind: u32,
    pub detail: Option<String>,
    /// The text it replaces (a token's typed part, inside its string), when not the word at the cursor.
    pub replace: Option<Span>,
    /// A snippet inserted instead of the label (`p(id: ${1:String})`), LSP's snippet syntax.
    pub snippet: Option<String>,
    /// Markdown shown beside the list.
    pub documentation: Option<String>,
    /// Edits elsewhere in the document: the `import` a name of another module needs.
    pub edits: Vec<(Span, String)>,
    /// What the list sorts by, when not the label.
    pub sort: Option<String>,
}

impl Item {
    fn new(label: impl Into<String>, kind: u32, detail: Option<String>) -> Self {
        Self { label: label.into(), kind, detail, ..Self::default() }
    }
}

/// A public name of another module of the package (or of a package it depends on by path).
#[derive(Debug, Clone, PartialEq)]
pub struct Export {
    pub name: String,
    pub module: String,
}

/// What a completion may read of the document's package, asked for only when needed.
pub trait Project {
    /// The pictures `Image("…")` takes: the package's image resources by name, with their file.
    fn assets(&self) -> Vec<(String, String)> {
        Vec::new()
    }
    /// The string keys of the package's catalogs and their text in the base locale.
    fn localized(&self) -> Vec<(String, String)> {
        Vec::new()
    }
    /// The public names of the package's other modules.
    fn exports(&self) -> Vec<Export> {
        Vec::new()
    }
}

/// A document outside any package.
#[cfg(test)]
pub struct NoProject;

#[cfg(test)]
impl Project for NoProject {}

/// A name the analysis gets in place of the one being typed, so `x.` parses as `x.x`.
const PLACEHOLDER: &str = "bloomcCompletion";

/// The completions at `offset` of `text`; `analyze` analyses a version of the
/// text (the document, or it with a placeholder name where one is being typed).
pub fn complete(
    text: &str,
    offset: u32,
    analyze: &dyn Fn(&str) -> Analysis,
    project: &dyn Project,
) -> Vec<Item> {
    let offset = (offset as usize).min(text.len());
    if let Some(argument) = string_argument(text, offset) {
        return string_items(&argument, offset, project);
    }
    let start = word_start(text, offset);
    // Analysed with a placeholder for the name being typed, so the line parses.
    let patched = |at: usize| {
        let mut patched = String::with_capacity(text.len() + PLACEHOLDER.len());
        patched.push_str(&text[..at]);
        patched.push_str(PLACEHOLDER);
        patched.push_str(&text[offset..]);
        patched
    };
    if let Some(dot) = text[..start].strip_suffix('.').map(str::len) {
        if has_receiver(text, dot) {
            let analysis = analyze(&patched(start));
            let members = analysis.members_at(dot as u32);
            // An enum of another module (`Route.` of `import Routes`): its cases by its name.
            let receiver = &text[word_start(text, dot)..dot];
            if members.is_empty() && receiver.starts_with(char::is_uppercase) {
                let cases = analysis.cases_of(receiver);
                return cases.iter().map(|(case, _)| case_item(case, Some(receiver), &cases)).collect();
            }
            // `Route.` : each case with its values to fill in.
            let enum_name = members.iter().find(|m| m.kind == MemberKind::Case).and_then(|m| m.ty.clone());
            let cases = enum_name.as_deref().map(|name| analysis.cases_of(name)).unwrap_or_default();
            return members
                .into_iter()
                .filter(|member| !member.name.contains('$'))
                .map(|member| match member.kind {
                    MemberKind::Field => Item::new(member.name, kind::FIELD, member.ty),
                    MemberKind::Case => case_item(&member.name, member.ty.as_deref(), &cases),
                    MemberKind::Method => Item::new(member.name, kind::METHOD, member.ty),
                    MemberKind::Modifier => {
                        Item::new(member.name, kind::METHOD, Some("modifier".to_string()))
                    }
                })
                .collect();
        }
        // `.md` in a modifier's argument, `.heart` where a glyph goes.
        if let Some(argument) = shorthand_argument(text, dot) {
            let items = shorthand_items(&argument);
            if !items.is_empty() {
                return items;
            }
        }
        // `.case` where an enum is expected.
        let analysis = analyze(&patched(start));
        let Some(expected) = analysis.expected_type_at(dot as u32) else { return Vec::new() };
        let name = type_name(&expected);
        let cases = analysis.cases_of(name);
        if !cases.is_empty() {
            return cases.iter().map(|(case, _)| case_item(case, Some(name), &cases)).collect();
        }
        return analysis
            .definitions
            .iter()
            .filter(|d| d.kind == DefinitionKind::Case && d.ty.as_deref() == Some(name))
            .map(|d| Item::new(d.name.clone(), kind::ENUM_MEMBER, d.ty.clone()))
            .collect();
    }
    let analysis = analyze(&patched(start));
    // The values in scope, then the types (they are in scope everywhere).
    let mut defs = analysis.scope_at(start as u32);
    let types: Vec<usize> = (0..analysis.definitions.len())
        .filter(|i| {
            let d = &analysis.definitions[*i];
            d.kind == DefinitionKind::Item && d.ty.is_none() && !defs.contains(i)
        })
        .collect();
    defs.extend(types);
    let mut items: Vec<Item> = defs
        .into_iter()
        .map(|def| &analysis.definitions[def])
        // A lowered name (`Type$method`, `String$$localized`) is no name anyone writes.
        .filter(|d| d.name != PLACEHOLDER && !d.name.contains('$'))
        .map(|d| {
            let kind = match (d.kind, &d.ty) {
                (DefinitionKind::Item, None) => kind::CLASS,
                (DefinitionKind::Item, Some(_)) => kind::FUNCTION,
                (DefinitionKind::Field, _) => kind::FIELD,
                (DefinitionKind::Case, _) => kind::ENUM_MEMBER,
                (DefinitionKind::Import, None) => kind::MODULE,
                _ => kind::VARIABLE,
            };
            Item::new(d.name.clone(), kind, d.ty.clone())
        })
        .collect();
    let constructors = NODES.iter().flat_map(|n| n.constructors.iter().copied());
    let mut seen: BTreeSet<String> = items.iter().map(|i| i.label.clone()).collect();
    for constructor in constructors {
        if seen.insert(constructor.to_string()) {
            items.push(Item::new(constructor, kind::CONSTRUCTOR, Some("node".to_string())));
        }
    }
    items.extend(bloom_lang::KEYWORDS.iter().map(|k| Item::new(*k, kind::KEYWORD, None)));
    // The 2.0 contextual keywords (`func`, `guard`, `break`, `continue`, …), unless a name here
    // is spelled so.
    for word in bloom_lang::CONTEXTUAL_KEYWORDS {
        if seen.insert((*word).to_string()) {
            items.push(Item::new(*word, kind::KEYWORD, None));
        }
    }
    // The public names of the modules this file does not import, from the first letter typed:
    // each brings its `import`.
    let typed = &text[start..offset];
    if let Some(first) = typed.chars().next() {
        let imported = imports(text);
        for export in project.exports() {
            let starts = export.name.chars().next().is_some_and(|c| c.eq_ignore_ascii_case(&first));
            if !starts || imported.contains(&export.module) || !seen.insert(export.name.clone()) {
                continue;
            }
            let kind = if export.name.starts_with(char::is_uppercase) { kind::CLASS } else { kind::FUNCTION };
            items.push(Item {
                detail: Some(format!("import {}", export.module)),
                edits: vec![import_edit(text, &export.module)],
                // After the names already in scope.
                sort: Some(format!("~{}", export.name)),
                ..Item::new(export.name, kind, None)
            });
        }
    }
    items
}

/// An enum case's item: `p(id:)`, inserting `p(id: <id>)` with each value a placeholder.
fn case_item(name: &str, owner: Option<&str>, cases: &[(String, CaseValues)]) -> Item {
    let payload = cases.iter().find(|(case, _)| case == name).map(|(_, p)| p.as_slice()).unwrap_or(&[]);
    if payload.is_empty() {
        return Item::new(name, kind::ENUM_MEMBER, owner.map(str::to_string));
    }
    let shown: Vec<String> = payload
        .iter()
        .map(|(label, ty)| match label {
            Some(label) => format!("{label}: {ty}"),
            None => ty.clone(),
        })
        .collect();
    let holes: Vec<String> = payload
        .iter()
        .enumerate()
        .map(|(i, (label, ty))| {
            let hole = format!("${{{}:{}}}", i + 1, escape_snippet(label.as_deref().unwrap_or(ty)));
            match label {
                Some(label) => format!("{label}: {hole}"),
                None => hole,
            }
        })
        .collect();
    let detail = match owner {
        Some(owner) => format!("{owner}.{name}({})", shown.join(", ")),
        None => format!("{name}({})", shown.join(", ")),
    };
    Item {
        snippet: Some(format!("{name}({})", holes.join(", "))),
        ..Item::new(name, kind::ENUM_MEMBER, Some(detail))
    }
}

fn escape_snippet(text: &str) -> String {
    text.replace('\\', "\\\\").replace('$', "\\$").replace('}', "\\}")
}

/// The modules a file imports (`import Feed`, `public import Kit`).
fn imports(text: &str) -> BTreeSet<String> {
    text.lines()
        .filter_map(|line| {
            let line = line.trim_start();
            let line = line.strip_prefix("public ").unwrap_or(line);
            let rest = line.strip_prefix("import ")?.trim();
            // `import Mention.Posts` names `Posts`; a 0.x `import { x } from "…"` is no module.
            let name = rest.rsplit('.').next()?.trim();
            name.chars().all(|c| c.is_alphanumeric() || c == '_').then(|| name.to_string())
        })
        .collect()
}

/// The edit that imports `module`: a line after the file's last `import` line at its top, or,
/// with none, a line and a blank one at its start.
pub fn import_edit(text: &str, module: &str) -> (Span, String) {
    let mut offset = 0;
    let mut after_imports = None;
    for line in text.split_inclusive('\n') {
        let trimmed = line.trim_start();
        if trimmed.starts_with("import ") || trimmed.starts_with("public import ") {
            after_imports = Some(offset + line.len());
        } else if !trimmed.is_empty() && !trimmed.starts_with("//") {
            break;
        }
        offset += line.len();
    }
    match after_imports {
        // The last import line may end the file without its line break.
        Some(at) if !text[..at].ends_with('\n') => {
            (Span::new(at as u32, at as u32), format!("\nimport {module}"))
        }
        Some(at) => (Span::new(at as u32, at as u32), format!("import {module}\n")),
        None => (Span::new(0, 0), format!("import {module}\n\n")),
    }
}

/// `Load<String>?` names `Load`.
fn type_name(ty: &str) -> &str {
    let ty = ty.trim_end_matches('?');
    ty.split('<').next().unwrap_or(ty).trim()
}

fn is_word(c: char) -> bool {
    c.is_alphanumeric() || c == '_'
}

fn word_start(text: &str, offset: usize) -> usize {
    text[..offset].char_indices().rev().take_while(|&(_, c)| is_word(c)).last().map_or(offset, |(i, _)| i)
}

/// Whether the `.` at `dot` follows a receiver (`x.`, `f().`, a chain on the
/// next line), not an operator or an opening bracket (`.case` shorthand).
fn has_receiver(text: &str, dot: usize) -> bool {
    text[..dot]
        .trim_end()
        .chars()
        .next_back()
        .is_some_and(|c| is_word(c) || matches!(c, ')' | ']' | '}' | '"' | '?' | '!'))
}

/// A call's argument the cursor is in: `.padding(.|)`, `VStack(spacing: .|)`, `Image("|")`.
#[derive(Debug, PartialEq)]
struct Argument<'t> {
    /// The modifier (`padding`) or the called name (`VStack`, `Image`, `String`).
    callee: &'t str,
    /// `callee` is a modifier of a chain (`.padding(`), not a call (`VStack(`).
    modifier: bool,
    /// The constructor that starts the chain (`Text` in `Text("a").font("|")`), or the call's own name.
    head: Option<&'t str>,
    /// Its position among the call's arguments.
    index: usize,
    /// Its label (`spacing` in `spacing: .sm`).
    label: Option<&'t str>,
    /// Where a string argument's text starts (after its quote).
    start: usize,
}

/// The argument whose value starts at `at` (a `.` or a `"`), when it is a call's or a modifier's.
fn argument_at(text: &str, at: usize) -> Option<Argument<'_>> {
    let before = text[..at].trim_end();
    let (label, open_end) = match before.strip_suffix(':') {
        Some(rest) => {
            let end = rest.trim_end().len();
            let start = word_start(text, end);
            if start == end {
                return None;
            }
            let ahead = text[..start].trim_end();
            if !ahead.ends_with('(') && !ahead.ends_with(',') {
                return None;
            }
            (Some(&text[start..end]), start)
        }
        None if before.ends_with('(') || before.ends_with(',') => (None, before.len()),
        None => return None,
    };
    let (paren, index) = unclosed_paren(text, open_end)?;
    let name_start = word_start(text, paren);
    let callee = &text[name_start..paren];
    if !callee.starts_with(|c: char| c.is_alphabetic() || c == '_') {
        return None;
    }
    let (modifier, head) = match text[..name_start].strip_suffix('.') {
        Some(ahead) => (true, chain_head(text, ahead.len())),
        None => (false, Some(callee)),
    };
    Some(Argument { callee, modifier, head, index, label, start: at + 1 })
}

/// The argument a `.` at `dot` starts, when it is no receiver's member: `.padding(.|)`.
fn shorthand_argument(text: &str, dot: usize) -> Option<Argument<'_>> {
    argument_at(text, dot)
}

/// The string argument open at the cursor, unless the cursor is in an interpolation.
fn string_argument(text: &str, offset: usize) -> Option<Argument<'_>> {
    let line_start = text[..offset].rfind('\n').map_or(0, |i| i + 1);
    // The string open at the cursor on this line, if any.
    let mut open: Option<usize> = None;
    let mut chars = text[line_start..offset].char_indices();
    while let Some((i, c)) = chars.next() {
        match (open, c) {
            (Some(_), '\\') => {
                chars.next();
            }
            (Some(_), '"') => open = None,
            (None, '"') => open = Some(line_start + i),
            _ => {}
        }
    }
    let quote = open?;
    let inside = &text[quote..offset];
    if inside.contains("${") || inside.contains("\\(") {
        return None;
    }
    argument_at(text, quote)
}

/// The completions inside a string argument: a modifier's tokens (0.x), a picture's name, a
/// string key, an icon's name. Nothing in any other string.
fn string_items(argument: &Argument, offset: usize, project: &dyn Project) -> Vec<Item> {
    let replace = Some(Span::new(argument.start as u32, offset as u32));
    let with = |item: Item| Item { replace, ..item };
    if argument.modifier && !is_icon_argument(argument) {
        let modifier = renamed(argument.callee);
        let mut tokens: Vec<&str> = Vec::new();
        for set in sets_for(modifier, argument.index, argument.label, argument.head) {
            for token in set.tokens() {
                if !tokens.contains(token) {
                    tokens.push(token);
                }
            }
        }
        return tokens
            .into_iter()
            .map(|token| with(Item::new(token, kind::VALUE, Some(format!(".{modifier}()")))))
            .collect();
    }
    if is_icon_argument(argument) {
        return icon_names().into_iter().map(|(name, glyph)| with(icon_item(name, glyph))).collect();
    }
    if argument.callee == "Image" && argument.index == 0 && argument.label.is_none() {
        return project
            .assets()
            .into_iter()
            .map(|(name, file)| with(Item::new(name, kind::FILE, Some(file))))
            .collect();
    }
    if argument.label == Some("localized") {
        return project
            .localized()
            .into_iter()
            .map(|(key, value)| {
                with(Item { documentation: Some(value.clone()), ..Item::new(key, kind::TEXT, Some(value)) })
            })
            .collect();
    }
    Vec::new()
}

/// Whether the argument takes a glyph: `Icon(.heart)`, `.icon(.robot2)`, `icon: .home`.
fn is_icon_argument(argument: &Argument) -> bool {
    let first = argument.index == 0 && argument.label.is_none();
    argument.label == Some("icon")
        || (first && argument.modifier && bloom_lang::bloomui::ICON_MODIFIERS.contains(&argument.callee))
        || (first && !argument.modifier && bloom_lang::bloomui::ICON_NODES.contains(&argument.callee))
}

/// SwiftUI's modifier names the language renames (`bloomui.rs`).
fn renamed(modifier: &str) -> &str {
    match modifier {
        "foregroundStyle" => "foreground",
        "lineLimit" => "lines",
        other => other,
    }
}

/// The tokens after `.` in an argument: its token sets' Swift names, or the glyphs.
fn shorthand_items(argument: &Argument) -> Vec<Item> {
    if is_icon_argument(argument) {
        return icon_names()
            .into_iter()
            .filter(|(name, _)| name.starts_with(char::is_alphabetic))
            .map(|(name, glyph)| icon_item(name, glyph))
            .collect();
    }
    let mut items: Vec<Item> = Vec::new();
    let mut order = 0usize;
    for set in argument_sets(argument) {
        for (swift, token) in set.swift() {
            if !swift.starts_with(|c: char| c.is_alphabetic() || c == '_')
                || items.iter().any(|i| i.label == swift)
            {
                continue;
            }
            let set_name = set.name();
            let mut detail =
                if swift == token { set_name.to_string() } else { format!("{set_name} \"{token}\"") };
            // Its value on the web: `md` is 12 px, `primary` its light colour.
            if let Some(value) = crate::tokens::value(set_name, token) {
                detail.push_str(&format!(" · {value}{}", crate::tokens::unit(set_name)));
            }
            let colour =
                crate::tokens::is_colour_set(set_name).then(|| crate::tokens::colour(token)).flatten();
            let item_kind = if colour.is_some() { kind::COLOR } else { kind::VALUE };
            items.push(Item {
                // A colour item's swatch is its documentation's hex (VS Code reads it so).
                documentation: colour.map(|(light, _)| light.hex()),
                // The set's own order (`xs`, `sm`, `md`…), not the alphabet's.
                sort: Some(format!("{order:04}")),
                ..Item::new(swift, item_kind, Some(detail))
            });
            order += 1;
        }
    }
    items
}

fn icon_item(name: String, glyph: &str) -> Item {
    Item::new(name, kind::VALUE, Some(glyph.to_string()))
}

/// The token sets an argument written with `.` takes: a modifier's, or, for a node's labelled
/// argument, the modifier it lowers to (`VStack(spacing: .sm)` is `.spacing(.sm)`).
fn argument_sets(argument: &Argument) -> Vec<SetRef> {
    if argument.modifier {
        return sets_for(renamed(argument.callee), argument.index, argument.label, argument.head);
    }
    let Some(label) = argument.label else { return Vec::new() };
    let modifier = match label {
        "alignment" => "align",
        other => other,
    };
    sets_for(modifier, 0, None, argument.head)
}

/// The token written `.name` with `name` starting at `start`, in the modifier's or node's
/// argument it is in: its set and the token it compiles to (`.xxl` of `.padding` is `padding`,
/// `"2xl"`).
pub fn token_at(text: &str, start: usize) -> Option<(&'static str, &'static str)> {
    let dot = text.get(..start)?.strip_suffix('.')?.len();
    if has_receiver(text, dot) {
        return None;
    }
    let end = text[start..].char_indices().find(|&(_, c)| !is_word(c)).map_or(text.len(), |(i, _)| start + i);
    let name = &text[start..end];
    let argument = shorthand_argument(text, dot)?;
    argument_sets(&argument).into_iter().find_map(|set| {
        set.swift().into_iter().find(|(swift, _)| *swift == name).map(|(_, token)| (set.name(), token))
    })
}

/// Every glyph of Bloom's set by the name a `.bloom` file writes (`heart` for `RiHeartLine`,
/// `heartFill`, `hand` for `RiHand`, `like` for `LikeIcon`), with its component.
fn icon_names() -> Vec<(String, &'static str)> {
    bloom_lang::icons::ICONS
        .iter()
        .filter_map(|glyph| {
            let pascal = match glyph.strip_prefix("Ri") {
                Some(base) => base.strip_suffix("Line").unwrap_or(base),
                None => glyph.strip_suffix("Icon")?,
            };
            let mut chars = pascal.chars();
            let first = chars.next()?;
            let name = first.to_lowercase().chain(chars).collect::<String>();
            (bloom_lang::bloomui::icon_component(&name) == *glyph).then_some((name, *glyph))
        })
        .collect()
}

/// The `(` still open at `end`, and how many arguments come before `end` in it.
fn unclosed_paren(text: &str, end: usize) -> Option<(usize, usize)> {
    let bytes = text.as_bytes();
    let (mut depth, mut commas) = (0usize, 0usize);
    let mut i = end;
    while i > 0 {
        i -= 1;
        match bytes[i] {
            b'"' => i = string_start(bytes, i)?,
            b')' | b']' | b'}' => depth += 1,
            b'(' if depth == 0 => return Some((i, commas)),
            b'(' | b'[' | b'{' => depth = depth.checked_sub(1)?,
            b',' if depth == 0 => commas += 1,
            _ => {}
        }
    }
    None
}

/// The opening quote of the string whose closing quote is at `close`.
fn string_start(bytes: &[u8], close: usize) -> Option<usize> {
    let mut i = close;
    while i > 0 {
        i -= 1;
        if bytes[i] == b'"' && (i == 0 || bytes[i - 1] != b'\\') {
            return Some(i);
        }
    }
    None
}

/// The bracket that opens the group closed at `close`.
fn group_start(text: &str, close: usize) -> Option<usize> {
    let bytes = text.as_bytes();
    let mut depth = 0usize;
    let mut i = close + 1;
    while i > 0 {
        i -= 1;
        match bytes[i] {
            b'"' if i != close => i = string_start(bytes, i)?,
            b')' | b']' | b'}' => depth += 1,
            b'(' | b'[' | b'{' => {
                depth -= 1;
                if depth == 0 {
                    return Some(i);
                }
            }
            _ => {}
        }
    }
    None
}

/// The constructor at the start of the chain whose modifier's `.` is at `dot`:
/// back over `(…)`, `{…}` and `.name` links to the first name.
fn chain_head(text: &str, dot: usize) -> Option<&str> {
    let mut at = dot;
    loop {
        let mut end = text[..at].trim_end().len();
        while text[..end].ends_with([')', ']', '}']) {
            end = text[..group_start(text, end - 1)?].trim_end().len();
        }
        let start = word_start(text, end);
        if start == end {
            return None;
        }
        match text[..start].trim_end().strip_suffix('.') {
            Some(before) => at = before.len(),
            None => return Some(&text[start..end]),
        }
    }
}

/// A token set a parameter takes: by its name, or a node's own list (its densities).
#[derive(Debug, Clone, Copy, PartialEq)]
enum SetRef {
    Named(&'static str),
    Tokens(&'static [&'static str]),
}

impl SetRef {
    fn name(self) -> &'static str {
        match self {
            SetRef::Named(name) => name,
            SetRef::Tokens(_) => "density",
        }
    }

    /// Its tokens by their Swift names (`(xxl, "2xl")`), the tokens themselves where it has none.
    fn swift(self) -> Vec<(&'static str, &'static str)> {
        match self {
            SetRef::Named(name) if !bloom_lang::swift_tokens(name).is_empty() => {
                bloom_lang::swift_tokens(name).to_vec()
            }
            _ => self.tokens().iter().map(|t| (*t, *t)).collect(),
        }
    }

    fn tokens(self) -> &'static [&'static str] {
        match self {
            SetRef::Named(name) => token_set(name).unwrap_or(&[]),
            SetRef::Tokens(tokens) => tokens,
        }
    }
}

/// The token sets a modifier's argument at `index` (or labelled `label`) takes on the node
/// `head` makes: the node's own parameters for it when it narrows them, else the modifier's; an
/// optional parameter may be left out, so the next one can be at `index` too. A label names a
/// parameter (`side:`), or a key of the parameter's object (`.frame(maxWidth:)`, `length`).
fn sets_for(modifier: &str, index: usize, label: Option<&str>, head: Option<&str>) -> Vec<SetRef> {
    let node: Option<&NodeSpec> = head.and_then(|h| NODES.iter().find(|n| n.constructors.contains(&h)));
    let params = node
        .and_then(|n| n.params.iter().find(|(m, _)| *m == modifier))
        .or_else(|| MODIFIERS.iter().find(|(m, _)| *m == modifier))
        .map_or(&[][..], |(_, params)| *params);
    let set_of = |param: &'static str| -> Option<SetRef> {
        let name = param.trim_end_matches('?');
        match (name, node) {
            ("density", Some(n)) => Some(SetRef::Tokens(n.densities)),
            ("size" | "tint" | "style" | "shape" | "blend", Some(n)) => {
                let set = match name {
                    "size" => n.size,
                    "tint" => n.tint,
                    "style" => n.style,
                    "shape" => n.shape,
                    _ => n.blend,
                };
                set.filter(|s| token_set(s).is_some()).map(SetRef::Named)
            }
            _ => token_set(name).map(|_| SetRef::Named(token_set_name(name))),
        }
    };
    let mut out: Vec<SetRef> = Vec::new();
    fn push(out: &mut Vec<SetRef>, set: Option<SetRef>) {
        if let Some(set) = set
            && !out.contains(&set)
        {
            out.push(set);
        }
    }
    if let Some(label) = label {
        if let Some(param) = params.iter().find(|p| p.trim_end_matches('?') == label) {
            push(&mut out, set_of(param));
            return out;
        }
        // A key of an object parameter: `.frame(maxWidth: .full)`.
        for param in params {
            let name = param.trim_end_matches('?');
            if let Some((_, keys, set, _)) = OBJECTS.iter().find(|(object, ..)| *object == name)
                && keys.contains(&label)
            {
                push(&mut out, token_set(set).map(|_| SetRef::Named(token_set_name(set))));
            }
        }
        if !out.is_empty() || params.len() != 1 {
            return out;
        }
    }
    for param in params.iter().skip(index) {
        push(&mut out, set_of(param));
        if !param.ends_with('?') {
            break;
        }
    }
    out
}

fn token_set(name: &str) -> Option<&'static [&'static str]> {
    TOKEN_SETS.iter().find(|(set, _)| *set == name).map(|(_, tokens)| *tokens)
}

/// The table's own `&'static` spelling of a set's name.
fn token_set_name(name: &str) -> &'static str {
    TOKEN_SETS.iter().find(|(set, _)| *set == name).map_or("", |(set, _)| set)
}

/// The tokens a modifier's argument at `index` takes on the node `head` makes (each set's).
#[cfg(test)]
fn tokens_for(modifier: &str, index: usize, head: Option<&str>) -> Vec<&'static str> {
    let mut out: Vec<&'static str> = Vec::new();
    for set in sets_for(modifier, index, None, head) {
        for token in set.tokens() {
            if !out.contains(token) {
                out.push(token);
            }
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(text: &str) -> (String, usize) {
        let offset = text.find('|').expect("a cursor");
        (text.replacen('|', "", 1), offset)
    }

    #[test]
    fn a_string_argument_of_a_modifier_is_found_with_its_chain() {
        let (text, offset) = at("  Text(\"a\").padding(\"top\", \"m|\")");
        let argument = string_argument(&text, offset).unwrap();
        assert_eq!((argument.callee, argument.index, argument.head), ("padding", 1, Some("Text")));
        assert!(argument.modifier);
        assert_eq!(&text[argument.start..offset], "m");

        let (text, offset) = at("HStack {\n  Text(\"(\")\n}\n.spacing(\"|\")");
        let argument = string_argument(&text, offset).unwrap();
        assert_eq!((argument.callee, argument.head), ("spacing", Some("HStack")));

        let (text, offset) = at("Button(Text(t(\"x\"))).disabled(!a).font(\"|\")");
        assert_eq!(string_argument(&text, offset).unwrap().head, Some("Button"));

        // A call's argument is found as a call's; a string's interpolation is code.
        let (text, offset) = at("t(\"|\")");
        assert!(!string_argument(&text, offset).unwrap().modifier);
        let (text, offset) = at("Text(\"${a|}\")");
        assert_eq!(string_argument(&text, offset), None);
        let (text, offset) = at("Text(\"\\(a|)\")");
        assert_eq!(string_argument(&text, offset), None);
    }

    #[test]
    fn a_shorthand_argument_is_a_modifiers_or_a_labelled_one() {
        let (text, offset) = at("Text(\"a\").padding(.horizontal, .|)");
        let argument = shorthand_argument(&text, offset - 1).unwrap();
        assert_eq!((argument.callee, argument.index, argument.label), ("padding", 1, None));
        let (text, offset) = at("VStack(alignment: .leading, spacing: .|) {");
        let argument = shorthand_argument(&text, offset - 1).unwrap();
        assert_eq!((argument.callee, argument.modifier, argument.label), ("VStack", false, Some("spacing")));
        let (text, offset) = at("x.frame(maxWidth: .|)");
        assert_eq!(shorthand_argument(&text, offset - 1).unwrap().label, Some("maxWidth"));
    }

    fn labels(items: &[Item]) -> Vec<&str> {
        items.iter().map(|i| i.label.as_str()).collect()
    }

    #[test]
    fn shorthand_tokens_are_the_sets_swift_names() {
        let item_for = |source: &str| {
            let (text, offset) = at(source);
            shorthand_items(&shorthand_argument(&text, offset - 1).unwrap())
        };
        let padding = item_for("Text(\"a\").padding(.|)");
        // The edges (the optional first value) and the space tokens, `2xl` as `xxl`.
        for wanted in ["horizontal", "md", "xxl"] {
            assert!(labels(&padding).contains(&wanted), "{wanted} in {:?}", labels(&padding));
        }
        let xxl = padding.iter().find(|i| i.label == "xxl").unwrap();
        assert_eq!(xxl.detail.as_deref(), Some("padding \"2xl\" · 24 px"));
        // The second value is the amount alone.
        let amount = item_for("Text(\"a\").padding(.horizontal, .|)");
        assert!(!labels(&amount).contains(&"horizontal") && labels(&amount).contains(&"md"));
        assert!(labels(&item_for("Text(\"a\").foregroundStyle(.|)")).contains(&"muted"));
        assert!(labels(&item_for("Text(\"a\").font(.|)")).contains(&"headline"));
        let spacing = item_for("VStack(alignment: .leading, spacing: .|) {");
        assert!(labels(&spacing).contains(&"sm"), "{:?}", labels(&spacing));
        let alignment = item_for("VStack(alignment: .|) {");
        assert!(labels(&alignment).contains(&"leading"), "{:?}", labels(&alignment));
        let frame = item_for("Text(\"a\").frame(maxWidth: .|)");
        assert!(labels(&frame).contains(&"full"), "{:?}", labels(&frame));
        // The set's order, not the alphabet's.
        let sm = padding.iter().position(|i| i.label == "sm").unwrap();
        let lg = padding.iter().position(|i| i.label == "lg").unwrap();
        assert!(padding[sm].sort < padding[lg].sort);
    }

    #[test]
    fn a_token_is_found_in_its_argument() {
        let text = "Text(\"a\").padding(.horizontal, .xxl).font(.headline)";
        assert_eq!(token_at(text, text.find("xxl").unwrap()), Some(("padding", "2xl")));
        assert_eq!(token_at(text, text.find("horizontal").unwrap()), Some(("edge", "horizontal")));
        assert_eq!(token_at(text, text.find("headline").unwrap()), Some(("font", "headline")));
        assert_eq!(token_at(text, text.find("font").unwrap()), None);
    }

    #[test]
    fn a_glyph_argument_offers_the_icon_names() {
        let (text, offset) = at("Icon(.|)");
        let items = shorthand_items(&shorthand_argument(&text, offset - 1).unwrap());
        let heart = items.iter().find(|i| i.label == "heart").expect("heart");
        assert_eq!(heart.detail.as_deref(), Some("RiHeartLine"));
        assert!(labels(&items).contains(&"heartFill"));
        let (text, offset) = at("Button(\"a\").icon(.|)");
        assert!(!shorthand_items(&shorthand_argument(&text, offset - 1).unwrap()).is_empty());
        let (text, offset) = at("Tab(route: .home, title: \"Home\", icon: \"|\")");
        let items = string_items(&string_argument(&text, offset).unwrap(), offset, &NoProject);
        assert!(labels(&items).contains(&"home"), "{:?}", &labels(&items)[..5]);
        // Every name is the glyph it names.
        for (name, glyph) in icon_names() {
            assert_eq!(bloom_lang::bloomui::icon_component(&name), glyph);
        }
    }

    struct Fixture;

    impl Project for Fixture {
        fn assets(&self) -> Vec<(String, String)> {
            vec![("logo".into(), "assets/images/logo.png".into())]
        }
        fn localized(&self) -> Vec<(String, String)> {
            vec![("home.title".into(), "Home".into())]
        }
    }

    #[test]
    fn pictures_and_string_keys_come_from_the_project() {
        let (text, offset) = at("Image(\"lo|\", \"\")");
        let items = string_items(&string_argument(&text, offset).unwrap(), offset, &Fixture);
        assert_eq!(labels(&items), ["logo"]);
        assert_eq!(items[0].replace, Some(Span::new(7, 9)));
        let (text, offset) = at("Text(String(localized: \"|\"))");
        let items = string_items(&string_argument(&text, offset).unwrap(), offset, &Fixture);
        assert_eq!(labels(&items), ["home.title"]);
        assert_eq!(items[0].detail.as_deref(), Some("Home"));
        // Any other string offers nothing.
        let (text, offset) = at("Text(\"|\")");
        assert!(string_items(&string_argument(&text, offset).unwrap(), offset, &Fixture).is_empty());
    }

    #[test]
    fn a_case_with_values_inserts_them_as_placeholders() {
        let cases = vec![
            ("home".to_string(), Vec::new()),
            ("p".to_string(), vec![(Some("id".to_string()), "String".to_string())]),
        ];
        let p = case_item("p", Some("Route"), &cases);
        assert_eq!(p.snippet.as_deref(), Some("p(id: ${1:id})"));
        assert_eq!(p.detail.as_deref(), Some("Route.p(id: String)"));
        assert_eq!(case_item("home", Some("Route"), &cases).snippet, None);
    }

    #[test]
    fn an_import_goes_after_the_imports() {
        assert_eq!(
            import_edit("import A\nimport B\n\nstruct X {}\n", "C"),
            (Span::new(18, 18), "import C\n".into())
        );
        assert_eq!(import_edit("/// Doc.\nstruct X {}\n", "C"), (Span::new(0, 0), "import C\n\n".into()));
        assert_eq!(import_edit("import A", "C"), (Span::new(8, 8), "\nimport C".into()));
        assert_eq!(imports("import Feed\npublic import Kit\nimport Mention.Posts\n").len(), 3);
    }

    #[test]
    fn tokens_come_from_the_modifier_or_the_node() {
        let padding = tokens_for("padding", 0, Some("Text"));
        // `edge?` may be left out: the edges and the space tokens.
        assert!(padding.contains(&"top") && padding.contains(&"md"), "{padding:?}");
        assert!(!tokens_for("padding", 1, Some("Text")).contains(&"top"));
        assert!(tokens_for("font", 0, Some("Text")).contains(&"headline"));
        assert!(tokens_for("foreground", 0, None).contains(&"muted"));
    }

    #[test]
    fn a_dot_after_an_operator_has_no_receiver() {
        assert!(has_receiver("x.", 1));
        assert!(has_receiver("}\n  .", 4));
        assert!(!has_receiver("tone = .", 7));
        assert!(!has_receiver("f(.", 2));
    }

    #[test]
    fn a_type_name_loses_its_arguments() {
        assert_eq!(type_name("Load<String>?"), "Load");
        assert_eq!(type_name("Tone"), "Tone");
    }
}
