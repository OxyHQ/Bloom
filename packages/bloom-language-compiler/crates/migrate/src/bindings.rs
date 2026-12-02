//! An app module's TS packages written as what Bloom has for them, so the module imports no TS
//! and builds for Kotlin as for the web (an app module on Kotlin imports no TS: B0806).
//!
//! | TS | Bloom |
//! |---|---|
//! | `import { toast } from "@oxy.so/bloom/toast"`, `toast.error(m)` | the builtin, `toast(m, type: "error")` |
//! | `import { logger, createLogger } from "@oxy.so/core/logger"` | the standard library's `Logger` |
//! | `import { RiEarthLine } from "@oxy.so/bloom/icons/RiEarthLine"` as a value | a `Glyph`, `.earth` |
//! | `import { type HydratedPost } from "@mention/shared-types"` | `import MentionTypes` (the app's own module of them) |
//! | `import { viewerQueryKeys } from "@/lib/viewerQueryKeys"` | the app's `.bloom` port, `"@/lib/queryKeys"` |
//! | `import { formatCompactNumber } from "@/utils/formatNumber"`, a TS facade over a `.bloom` | the port it reads, or its module (`import MentionCore`) |
//! | `router.push("/jobs/\(id)")` of `useRouter()` | `navigate("/jobs/[id]", id: id)()`, `.onPress(navigate(…))` |
//! | a route's `let { id }: { id: String } = useLocalSearchParams()` | the route's own `let id: String` |
//! | `getNormalizedUserHandle(user)`, `getNativeLanguageName(code)` from `@oxy.so/core` | `OxyCore`'s `normalizedUserHandle(UserHandleInput(…))`, `nativeLanguageName(code)` |
//!
//! Each pass rewrites a drafted `.bloom`; migrate keeps it only when the file still checks.

use std::collections::BTreeMap;

use bloom_lang::analysis::{Node, walk_file};
use bloom_lang::ast::*;

/// The builtin `toast`'s kinds, called as members (`toast.error(m)`, Bloom #1414).
const TOAST_KINDS: &[&str] = &["success", "error", "warning", "info", "loading"];

/// Bloom's `toast` from `@oxy.so/bloom/toast` as the language's builtin `toast` (no import; on
/// Kotlin, the runtime's toaster). Each call keeps its spelling, `toast(m)`, `toast(m, type: x)` or
/// `toast.error(m)`, which the language emits as written, so a TS test's mock of either form
/// still holds. A file that reads any other member of it (`toast.dismiss`, `toast.promise`) or
/// hands `toast` on as a value keeps the import.
pub fn toast_builtin(text: &str, filename: &str) -> Option<String> {
    const SOURCE: &str = "@oxy.so/bloom/toast";
    let (file, _, diagnostics) = bloom_lang::parse(text, filename);
    if !diagnostics.is_empty() || !imports_name(&file, SOURCE, "toast") {
        return None;
    }
    let mut other_member = false;
    walk_file(&file, &mut |node| {
        let Node::Expr(e) = node else { return };
        match &e.kind {
            ExprKind::Call(call) => {
                let ExprKind::Field(recv, member) = &call.callee.kind else { return };
                if !matches!(&recv.kind, ExprKind::Name(n) if n == "toast") {
                    return;
                }
                let kind = member.name.as_str();
                if !TOAST_KINDS.contains(&kind) || call.trailing.is_some() || !call.parens {
                    return;
                }
                if call.args.is_empty()
                    || call.args.iter().any(|a| a.label.as_ref().is_some_and(|l| l.name == "type"))
                {
                    other_member = true;
                }
            }
            ExprKind::Field(recv, member)
                if matches!(&recv.kind, ExprKind::Name(n) if n == "toast")
                    && !TOAST_KINDS.contains(&member.name.as_str()) =>
            {
                other_member = true;
            }
            _ => {}
        }
    });
    if other_member {
        return None;
    }
    Some(drop_import(text, SOURCE, "toast"))
}

/// `@oxy.so/core/logger`'s methods as the standard library `Logger`'s.
const LOG_LEVELS: &[(&str, &str)] =
    &[("error", "error"), ("warn", "warning"), ("info", "info"), ("debug", "debug")];

/// `@oxy.so/core/logger` as the standard library's `Logger` (on Kotlin since #1305; on the web
/// its lines reach the installed sink, which Mention points at its scrubbing, levelled one):
///
/// - `createLogger("Feed")` is `Logger(subsystem: "mention", category: "Feed")`;
/// - the shared `logger` is the file's own `private let logger = Logger(subsystem: "mention")`;
/// - `log.warn("m", error, field: f)` is `log.warning("m: \(String(error)) field=\(String(f))")`:
///   `Logger` takes one message, so the context the TS logger carried as arguments is written into
///   it, each value as `String(x)` writes it (an `Error` or an optional is not interpolated).
///
/// A file that reads the logger any other way (passes it on, calls another method) keeps the TS.
pub fn std_logger(text: &str, filename: &str, subsystem: &str) -> Option<String> {
    const SOURCE: &str = "@oxy.so/core/logger";
    let (file, _, diagnostics) = bloom_lang::parse(text, filename);
    if !diagnostics.is_empty() {
        return None;
    }
    let shared = imports_name(&file, SOURCE, "logger");
    let create = imports_name(&file, SOURCE, "createLogger");
    if !shared && !create {
        return None;
    }
    // The names that hold a logger: `logger`, and each `let x = createLogger(…)`.
    let mut loggers: Vec<String> = Vec::new();
    if shared {
        loggers.push("logger".into());
    }
    let mut edits: BTreeMap<usize, (usize, String)> = BTreeMap::new();
    let mut refused = false;
    walk_file(&file, &mut |node| {
        let Node::Expr(e) = node else { return };
        let ExprKind::Call(call) = &e.kind else { return };
        if matches!(&call.callee.kind, ExprKind::Name(n) if n == "createLogger") {
            let category = match call.args.as_slice() {
                [arg] if arg.label.is_none() => {
                    &text[arg.value.span.start as usize..arg.value.span.end as usize]
                }
                _ => {
                    refused = true;
                    return;
                }
            };
            edits.insert(
                e.span.start as usize,
                (e.span.end as usize, format!("Logger(subsystem: \"{subsystem}\", category: {category})")),
            );
        }
    });
    // `let name = createLogger(…)` (a member or a file's own).
    for line in text.lines() {
        let trimmed = line.trim_start();
        let rest = ["private let ", "let ", "static let ", "private static let ", "fileprivate let "]
            .iter()
            .find_map(|k| trimmed.strip_prefix(k));
        if let Some((name, value)) = rest.and_then(|r| r.split_once(" = "))
            && value.trim_start().starts_with("createLogger(")
            && name.chars().all(|c| c.is_alphanumeric() || c == '_')
        {
            loggers.push(name.to_string());
        }
    }
    walk_file(&file, &mut |node| {
        let Node::Expr(e) = node else { return };
        match &e.kind {
            ExprKind::Call(call) => {
                let ExprKind::Field(recv, method) = &call.callee.kind else { return };
                let ExprKind::Name(name) = &recv.kind else { return };
                if !loggers.contains(name) {
                    return;
                }
                let Some((_, level)) = LOG_LEVELS.iter().find(|(m, _)| *m == method.name) else {
                    refused = true;
                    return;
                };
                if call.trailing.is_some() || call.args.is_empty() || call.args[0].label.is_some() {
                    refused = true;
                    return;
                }
                let source = |a: &Arg| &text[a.value.span.start as usize..a.value.span.end as usize];
                let first = source(&call.args[0]);
                let mut context: Vec<String> = Vec::new();
                for arg in &call.args[1..] {
                    if arg.spread {
                        refused = true;
                        return;
                    }
                    let value = source(arg);
                    // `String(x)`: any value as text (an `Error`, an optional), as TS's logger printed it.
                    context.push(match &arg.label {
                        Some(l) if l.name != "error" => format!("{}=\\(String({value}))", l.name),
                        _ => format!("\\(String({value}))"),
                    });
                }
                let message = if context.is_empty() {
                    first.to_string()
                } else if let Some(body) = plain_literal(first) {
                    format!("\"{body}: {}\"", context.join(" "))
                } else {
                    format!("\"\\(String({first})): {}\"", context.join(" "))
                };
                edits.insert(
                    e.span.start as usize,
                    (e.span.end as usize, format!("{name}.{level}({message})")),
                );
            }
            // `logger` read as a value (handed on, `logger.child`): the TS stays.
            ExprKind::Name(n) if n == "logger" && shared => {
                let at = e.span.end as usize;
                let read_as_value = !text[at..].starts_with('.');
                let start = e.span.start as usize;
                let declared = text[..start].ends_with("let ");
                if read_as_value && !declared {
                    refused = true;
                }
            }
            _ => {}
        }
    });
    if refused {
        return None;
    }
    let mut out = apply(text, edits);
    out = drop_import(&out, SOURCE, "createLogger");
    if shared {
        out = drop_import(&out, SOURCE, "logger");
        // The shared logger as the file's own, after its imports.
        let at = after_imports(&out);
        out.insert_str(at, &format!("\nprivate let logger = Logger(subsystem: \"{subsystem}\")\n"));
    }
    Some(out)
}

/// The package's name, lowercased (`Mention` → `mention`): its `Logger`s' subsystem.
pub fn subsystem(options: &bloom_lang::Options) -> String {
    let manifest = options.root.as_ref().and_then(|r| std::fs::read_to_string(r.join("Package.bloom")).ok());
    manifest
        .as_deref()
        .and_then(|m| m.split_once("name: \"")?.1.split_once('"').map(|(n, _)| n.to_lowercase()))
        .unwrap_or_else(|| "app".into())
}

/// `"text"`'s body when `source` is one plain one-line string literal with no interpolation.
fn plain_literal(source: &str) -> Option<&str> {
    let body = source.strip_prefix('"')?.strip_suffix('"')?;
    (!body.contains('"') && !body.contains('\n') && !body.contains("\\(")).then_some(body)
}

/// The offset just past the file's last `import` line (0 when it has none).
fn after_imports(text: &str) -> usize {
    let mut at = 0;
    let mut end = 0;
    for line in text.split_inclusive('\n') {
        at += line.len();
        if line.starts_with("import ") {
            end = at;
        }
    }
    end
}

/// A Bloom icon component imported from `@oxy.so/bloom/icons/<Name>` and handed on as a value
/// (`RowIcon(icon: RiEarthLine)`, `leadingIcon: open ? RiCloseLine : RiMenuLine`, a dictionary of
/// them) as the standard library's `Glyph` named by the icon set (`.earth`): its import goes. It
/// checks only where a `Glyph` (or a TS icon component) is expected, so a file that hands one to
/// anything else keeps the TS (`Icon(RiX)` itself is `swiftui::icons`').
pub fn icon_glyph_values(text: &str, filename: &str) -> Option<String> {
    const SOURCE: &str = "@oxy.so/bloom/icons/";
    let (file, _, diagnostics) = bloom_lang::parse(text, filename);
    if !diagnostics.is_empty() {
        return None;
    }
    let glyphs: Vec<String> = file
        .imports
        .iter()
        .filter(|i| i.source.starts_with(SOURCE))
        .filter_map(|i| match &i.kind {
            ImportKind::Named(specs) => {
                Some(specs.iter().map(|s| s.local().name.clone()).collect::<Vec<_>>())
            }
            _ => None,
        })
        .flatten()
        .collect();
    if glyphs.is_empty() {
        return None;
    }
    let mut edits: BTreeMap<usize, (usize, String)> = BTreeMap::new();
    walk_file(&file, &mut |node| {
        let Node::Expr(e) = node else { return };
        let ExprKind::Name(name) = &e.kind else { return };
        if !glyphs.contains(name) {
            return;
        }
        let Some(glyph) = crate::swiftui::icon_name(name) else { return };
        if bloom_lang::bloomui::icon_component(&glyph) != *name {
            return;
        }
        edits.insert(e.span.start as usize, (e.span.end as usize, format!(".{glyph}")));
    });
    if edits.is_empty() {
        return None;
    }
    let mut out = apply(text, edits);
    for name in &glyphs {
        let source = format!("{SOURCE}{name}");
        let code: String = out.lines().filter(|l| !l.starts_with("import ")).collect::<Vec<_>>().join("\n");
        let word = |c: char| c.is_alphanumeric() || c == '_';
        let read = code.match_indices(name.as_str()).any(|(i, _)| {
            !code[..i].chars().next_back().is_some_and(word)
                && !code[i + name.len()..].chars().next().is_some_and(word)
        });
        if !read {
            out = drop_import(&out, &source, name);
        }
    }
    Some(out)
}

/// The app's route patterns (`/jobs/[id]`, `/[username]/followers`), from its `app/` tree as
/// expo-router reads it: `(group)` folders and `index` leave no segment, `_layout`, `+` files and
/// tests are no routes.
pub fn app_routes(root: &std::path::Path) -> Vec<String> {
    fn walk(dir: &std::path::Path, prefix: &[String], out: &mut Vec<String>) {
        let Ok(entries) = std::fs::read_dir(dir) else { return };
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().into_owned();
            if name.starts_with('.') || name.starts_with('_') || name.starts_with('+') || name == "__tests__"
            {
                continue;
            }
            let path = entry.path();
            if path.is_dir() {
                let mut next = prefix.to_vec();
                if !(name.starts_with('(') && name.ends_with(')')) {
                    next.push(name);
                }
                walk(&path, &next, out);
                continue;
            }
            let Some(stem) =
                ["tsx", "ts", "bloom"].iter().find_map(|ext| name.strip_suffix(&format!(".{ext}")))
            else {
                continue;
            };
            if stem.contains('.') {
                continue; // `x.web.tsx`, `x.d.bloom`: the same route, or none
            }
            let mut segments = prefix.to_vec();
            if stem != "index" {
                segments.push(stem.to_string());
            }
            out.push(format!("/{}", segments.join("/")));
        }
    }
    let mut out = Vec::new();
    walk(&root.join("app"), &[], &mut out);
    out.sort();
    out.dedup();
    out
}

/// A path's segments, each split at its interpolations: `"/@\(u)/jobs"` → `["@\(u)", "jobs"]`.
fn path_segments(body: &str) -> Option<Vec<String>> {
    let mut segments = vec![String::new()];
    let mut depth = 0usize;
    let mut chars = body.chars().peekable();
    while let Some(c) = chars.next() {
        let current = segments.last_mut()?;
        if depth == 0 && c == '\\' && chars.peek() == Some(&'(') {
            chars.next();
            depth = 1;
            current.push_str("\\(");
            continue;
        }
        if depth > 0 {
            match c {
                '(' => depth += 1,
                ')' => depth -= 1,
                '"' => return None, // a string inside an interpolation: left alone
                _ => {}
            }
            current.push(c);
            continue;
        }
        if c == '?' || c == '#' {
            return None; // a query or a fragment: left as it is
        }
        if c == '/' {
            segments.push(String::new());
        } else {
            current.push(c);
        }
    }
    (depth == 0 && segments.first().is_some_and(String::is_empty)).then(|| segments.split_off(1))
}

/// `navigate("/jobs/[id]", id: x)`'s arguments for a path written out (`"/jobs/\(x)"`): the
/// route pattern it names (a static segment over a `[param]` one), and each parameter's value.
fn route_call(body: &str, routes: &[String]) -> Option<String> {
    // A query written out (`/videos?postId=\(id)`): navigate's params beyond the path's own
    // (they "are its query"), each value as written, not encoded twice.
    let (body, query) = match top_level_find(body, '?') {
        Some(at) => (&body[..at], Some(query_params(&body[at + 1..])?)),
        None => (body, None),
    };
    let mut args = route_args(body, routes)?;
    if let Some(query) = query {
        for (key, value) in query {
            if args.iter().any(|a| a.starts_with(&format!("{key}: "))) || key == "replace" {
                return None;
            }
            args.push(format!("{key}: {value}"));
        }
    }
    Some(args.join(", "))
}

/// The index of `c` in a path written out, outside its interpolations.
fn top_level_find(body: &str, c: char) -> Option<usize> {
    let mut depth = 0usize;
    let mut chars = body.char_indices().peekable();
    while let Some((i, ch)) = chars.next() {
        if depth == 0 && ch == '\\' && chars.peek().map(|(_, n)| *n) == Some('(') {
            chars.next();
            depth = 1;
            continue;
        }
        match ch {
            '(' if depth > 0 => depth += 1,
            ')' if depth > 0 => depth -= 1,
            _ if depth == 0 && ch == c => return Some(i),
            _ => {}
        }
    }
    None
}

/// A value of a path written out (`\(id)`, `\(percentEncoded(q))`, `latest`) as navigate takes it:
/// the expression, unencoded (navigate encodes), or the literal as a string.
fn path_value(seg: &str) -> Option<String> {
    let whole = seg.strip_prefix("\\(").and_then(|s| s.strip_suffix(')')).filter(|inner| {
        // one interpolation, not `\(a)-\(b)`
        !inner.contains("\\(")
    });
    Some(match whole {
        Some(expr) => {
            let unencoded = ["percentEncoded(", "encodeURIComponent("]
                .iter()
                .find_map(|f| expr.strip_prefix(f).and_then(|e| e.strip_suffix(')')))
                .filter(|e| !e.contains('(') || e.ends_with(')'));
            unencoded.unwrap_or(expr).to_string()
        }
        None if seg.contains("\\(") || seg.contains('%') || seg.contains('"') => return None,
        None => format!("\"{seg}\""),
    })
}

/// `k=\(v)&n=1` as `[(k, v), (n, "1")]`; `None` for a key that is no name or a fragment.
fn query_params(query: &str) -> Option<Vec<(String, String)>> {
    let mut out = Vec::new();
    let mut rest = query;
    loop {
        let end = top_level_find(rest, '&').unwrap_or(rest.len());
        let (key, value) = rest[..end].split_once('=')?;
        if key.is_empty() || !key.chars().all(|c| c.is_alphanumeric() || c == '_') || value.contains('#') {
            return None;
        }
        out.push((key.to_string(), path_value(value)?));
        if end == rest.len() {
            return Some(out);
        }
        rest = &rest[end + 1..];
    }
}

/// `navigate`'s arguments for a path without a query: the route pattern, then its params.
fn route_args(body: &str, routes: &[String]) -> Option<Vec<String>> {
    let segments = path_segments(body)?;
    let segments: Vec<String> = if segments == [""] { Vec::new() } else { segments };
    let mut best: Option<(usize, &String)> = None;
    for pattern in routes {
        let parts: Vec<&str> = pattern.split('/').skip(1).filter(|p| !p.is_empty()).collect();
        if parts.len() != segments.len() {
            continue;
        }
        let mut statics = 0;
        let fits = parts.iter().zip(&segments).all(|(part, seg)| {
            if part.starts_with('[') && part.ends_with(']') && !part.starts_with("[...") {
                !seg.is_empty()
            } else if seg.as_str() == *part {
                statics += 1;
                true
            } else {
                false
            }
        });
        if fits && best.is_none_or(|(n, _)| statics > n) {
            best = Some((statics, pattern));
        }
    }
    let (_, pattern) = best?;
    let parts: Vec<&str> = pattern.split('/').skip(1).filter(|p| !p.is_empty()).collect();
    let mut args = vec![format!("\"{pattern}\"")];
    for (part, seg) in parts.iter().zip(&segments) {
        let Some(name) = part.strip_prefix('[').and_then(|p| p.strip_suffix(']')) else { continue };
        let whole = seg.strip_prefix("\\(").and_then(|s| s.strip_suffix(')')).filter(|inner| {
            // one interpolation, not `\(a)-\(b)`
            !inner.contains("\\(")
        });
        // navigate encodes a segment's value as it does a query's: an encoded one is handed on
        // as it was before encoding, or it would be encoded twice.
        let value = match whole {
            Some(_) => path_value(seg)?,
            None => format!("\"{seg}\""),
        };
        args.push(format!("{name}: {value}"));
    }
    Some(args)
}

/// expo-router's object form, `{ pathname: "/watch/[id]", params: { id: x, mediaIndex: "0" } }`
/// (or its labelled spelling, `pathname: …, params: …`): navigate's arguments when the pathname
/// is a route pattern of the app written out and each param a name.
fn route_object(fields: &[(String, String)], routes: &[String]) -> Option<String> {
    let mut pathname = None;
    let mut params = Vec::new();
    for (key, value) in fields {
        match key.as_str() {
            "pathname" => {
                let path = value.strip_prefix('"').and_then(|v| v.strip_suffix('"'))?;
                if path.contains("\\(") || !routes.iter().any(|r| r == path) {
                    return None;
                }
                pathname = Some(path.to_string());
            }
            "params" => {
                let inner = value.strip_prefix('{').and_then(|v| v.strip_suffix('}'))?;
                params = split_fields(inner)?;
            }
            _ => return None,
        }
    }
    let pathname = pathname?;
    let mut args = vec![format!("\"{pathname}\"")];
    for (key, value) in params {
        if key == "replace" {
            return None;
        }
        args.push(format!("{key}: {value}"));
    }
    Some(args.join(", "))
}

/// `a: x, b: f(y, z), c: "p, q"` as its fields, split outside brackets and strings.
fn split_fields(body: &str) -> Option<Vec<(String, String)>> {
    let mut fields = Vec::new();
    let mut depth = 0i32;
    let mut in_string = false;
    let mut current = String::new();
    let mut chars = body.chars().chain(std::iter::once(',')).peekable();
    while let Some(c) = chars.next() {
        if in_string {
            current.push(c);
            match c {
                '\\' => {
                    if let Some(n) = chars.next() {
                        current.push(n);
                        // `\(…)` inside a string: code until its paren closes.
                        if n == '(' {
                            let mut inner = 1;
                            for m in chars.by_ref() {
                                current.push(m);
                                match m {
                                    '(' => inner += 1,
                                    ')' => {
                                        inner -= 1;
                                        if inner == 0 {
                                            break;
                                        }
                                    }
                                    _ => {}
                                }
                            }
                        }
                    }
                }
                '"' => in_string = false,
                _ => {}
            }
            continue;
        }
        match c {
            '"' => in_string = true,
            '(' | '[' | '{' => depth += 1,
            ')' | ']' | '}' => depth -= 1,
            _ => {}
        }
        if c == ',' && depth == 0 {
            let field = current.trim();
            if !field.is_empty() {
                let (name, value) = field.split_once(':')?;
                let name = name.trim();
                if name.is_empty() || !name.chars().all(|c| c.is_alphanumeric() || c == '_') {
                    return None;
                }
                fields.push((name.to_string(), value.trim().to_string()));
            }
            current.clear();
        } else {
            current.push(c);
        }
    }
    (!in_string && depth == 0).then_some(fields)
}

/// expo-router's `useRouter()` as the language's checked `navigate` (core27's ruling, the bridge
/// until typed `push(Route…)`): `router.push("/jobs/\(id)")` is `navigate("/jobs/[id]", id: id)()`,
/// `replace` adds `replace: true`, and a press that only navigates is `.onPress(navigate(…))`. A
/// path names a route of the app's `app/` tree (B0701 checks it); its query (`?q=\(term)`) and
/// expo-router's object form (`{ pathname: "/watch/[id]", params: { … } }`) are navigate's other
/// params, which it encodes. A value that is no string literal, `back`, `canGoBack` or any other
/// read of the router keep the TS.
pub fn router_navigate(text: &str, filename: &str, routes: &[String]) -> Option<String> {
    const SOURCES: &[&str] = &["@/lib/navigation/router", "expo-router"];
    let (file, _, diagnostics) = bloom_lang::parse(text, filename);
    if !diagnostics.is_empty() || routes.is_empty() {
        return None;
    }
    let source = SOURCES.iter().find(|s| imports_name(&file, s, "useRouter"))?;
    let routers: Vec<String> = text
        .lines()
        .filter_map(|l| {
            let rest = l.trim_start().strip_prefix("let ")?.strip_suffix(" = useRouter()")?;
            rest.chars().all(|c| c.is_alphanumeric() || c == '_').then(|| rest.to_string())
        })
        .collect();
    if routers.is_empty() {
        return None;
    }
    let mut edits: BTreeMap<usize, (usize, String)> = BTreeMap::new();
    let mut kept = false;
    walk_file(&file, &mut |node| {
        let Node::Expr(e) = node else { return };
        let ExprKind::Call(call) = &e.kind else { return };
        let ExprKind::Field(recv, method) = &call.callee.kind else { return };
        if !matches!(&recv.kind, ExprKind::Name(n) if routers.contains(n)) {
            return;
        }
        let replace = match method.name.as_str() {
            "push" | "navigate" => false,
            "replace" => true,
            _ => {
                kept = true;
                return;
            }
        };
        let written = |a: &Arg| text[a.value.span.start as usize..a.value.span.end as usize].to_string();
        let args = match call.args.as_slice() {
            // `router.push("/jobs/\(id)")`, or its object form `router.push({ pathname, params })`.
            [arg] if arg.label.is_none() => {
                let w = written(arg);
                match w.strip_prefix('"').and_then(|w| w.strip_suffix('"')) {
                    Some(body) => route_call(body, routes),
                    None => w
                        .strip_prefix('{')
                        .and_then(|w| w.strip_suffix('}'))
                        .and_then(split_fields)
                        .and_then(|fields| route_object(&fields, routes)),
                }
            }
            // The labelled spelling, `router.replace(pathname: "/watch/[id]", params: { … })`.
            labelled if labelled.iter().all(|a| a.label.is_some()) => {
                let fields: Vec<(String, String)> = labelled
                    .iter()
                    .map(|a| (a.label.as_ref().map(|l| l.name.to_string()).unwrap_or_default(), written(a)))
                    .collect();
                route_object(&fields, routes)
            }
            _ => None,
        };
        let Some(args) = args else {
            kept = true;
            return;
        };
        let replace = if replace { ", replace: true" } else { "" };
        edits.insert(e.span.start as usize, (e.span.end as usize, format!("navigate({args}{replace})()")));
    });
    if edits.is_empty() {
        return None;
    }
    let mut out = apply(text, edits);
    // A press that only navigates: the navigation itself.
    for (open, close) in [(".onPress { ", " }"), (".onPress({ ", " })")] {
        let mut from = 0;
        while let Some(found) = out[from..].find(open) {
            let at = from + found;
            let inner_start = at + open.len();
            from = inner_start;
            let Some(rest) = out[inner_start..].strip_prefix("navigate(") else { continue };
            let Some(end) = rest.find(")()") else { continue };
            let after = inner_start + "navigate(".len() + end + ")()".len();
            if !out[after..].starts_with(close)
                || rest[..end].contains("replace: true")
                || rest[..end].contains('\n')
            {
                continue;
            }
            let call = out[inner_start..after - 2].to_string();
            out.replace_range(at..after + close.len(), &format!(".onPress({call})"));
        }
    }
    if !kept {
        for router in &routers {
            let reads =
                out.matches(&format!("{router}.")).count() + out.matches(&format!("({router})")).count();
            if reads == 0 {
                out = out
                    .split_inclusive('\n')
                    .filter(|l| l.trim() != format!("let {router} = useRouter()"))
                    .collect();
            }
        }
        if !out.contains("useRouter()") {
            out = drop_import(&out, source, "useRouter");
        }
    }
    Some(out)
}

/// The names a Bloom module of the app declares (`Sources/<Module>/*.bloom`'s `public` structs,
/// enums, aliases and lets), when the app has that module.
pub fn module_names(root: &std::path::Path, module: &str) -> Vec<String> {
    let dir = root.join("Sources").join(module);
    let Ok(entries) = std::fs::read_dir(&dir) else { return Vec::new() };
    let mut out = Vec::new();
    for entry in entries.flatten() {
        let Ok(text) = std::fs::read_to_string(entry.path()) else { continue };
        for line in text.lines() {
            let Some(rest) =
                ["public struct ", "public enum ", "public typealias ", "public let ", "public func "]
                    .iter()
                    .find_map(|k| line.strip_prefix(k))
            else {
                continue;
            };
            let name: String = rest.chars().take_while(|c| c.is_alphanumeric() || *c == '_').collect();
            if !name.is_empty() {
                out.push(name);
            }
        }
    }
    out.sort();
    out.dedup();
    out
}

/// A TS package's names that the app's own Bloom module declares (`@mention/shared-types`'
/// wire types, written as `Sources/MentionTypes`): read from the module (`import MentionTypes`),
/// the TS import keeping only the names it does not declare.
pub fn shared_module(
    text: &str,
    filename: &str,
    package: &str,
    module: &str,
    names: &[String],
) -> Option<String> {
    if names.is_empty() {
        return None;
    }
    let (file, _, diagnostics) = bloom_lang::parse(text, filename);
    if !diagnostics.is_empty() {
        return None;
    }
    let mut out = text.to_string();
    let mut moved = false;
    for import in &file.imports {
        let from_package = import.source == package || import.source.starts_with(&format!("{package}/"));
        let ImportKind::Named(specs) = &import.kind else { continue };
        if !from_package {
            continue;
        }
        for spec in specs {
            let local = spec.local().name.clone();
            // `X as Y` stays: the module's name is `X`.
            if names.contains(&local)
                && text[spec.span.start as usize..spec.span.end as usize].split(" as ").count() == 1
            {
                out = drop_import(&out, &import.source, &local);
                moved = true;
            }
        }
    }
    if !moved {
        return None;
    }
    let line = format!("import {module}\n");
    if !out.lines().any(|l| l == line.trim_end()) {
        out.insert_str(0, &line);
    }
    Some(out)
}

/// The `public` names one `.bloom` file of the app declares (`lib/queryKeys.bloom`).
pub fn file_names(path: &std::path::Path) -> Vec<String> {
    let Ok(text) = std::fs::read_to_string(path) else { return Vec::new() };
    let mut out: Vec<String> = text
        .lines()
        .filter_map(|line| {
            let rest = ["public struct ", "public enum ", "public typealias ", "public let ", "public func "]
                .iter()
                .find_map(|k| line.strip_prefix(k))?;
            let name: String = rest.chars().take_while(|c| c.is_alphanumeric() || *c == '_').collect();
            (!name.is_empty()).then_some(name)
        })
        .collect();
    out.sort();
    out.dedup();
    out
}

/// An import of a TS module the app has ported to `.bloom` beside it under another path (its TS
/// stays the facade its TS importers read): `import { viewerQueryKeys } from "@/lib/viewerQueryKeys"`
/// is `from "@/lib/queryKeys"` when the port declares every name imported.
pub fn ported_module(text: &str, from: &str, to: &str, names: &[String]) -> Option<String> {
    if names.is_empty() {
        return None;
    }
    let tail = format!(" from \"{from}\"");
    let mut changed = false;
    let out: String = text
        .split_inclusive('\n')
        .map(|line| {
            let body = line.trim_end();
            let Some(inner) = body.strip_prefix("import { ").and_then(|l| l.strip_suffix(&tail)) else {
                return line.to_string();
            };
            let Some(inner) = inner.strip_suffix(" }") else { return line.to_string() };
            let all = inner
                .split(',')
                .map(str::trim)
                .all(|n| names.iter().any(|m| m == n.trim_start_matches("type ")));
            if !all {
                return line.to_string();
            }
            changed = true;
            format!("import {{ {inner} }} from \"{to}\"\n")
        })
        .collect();
    changed.then_some(out)
}

/// The types a route's `let` reads from its URL (Bloom #1431): a `String` as written (`""` when
/// absent), the others when the URL holds a valid value.
const ROUTE_PARAM_TYPES: &[&str] = &["String", "String?", "Int?", "Double?", "Bool?"];

/// Whether `filename` is a route file of the app's `app/` tree (not a test beside one).
fn is_route_file(filename: &str) -> bool {
    let path = filename.replace('\\', "/");
    (path.starts_with("app/") || path.starts_with("./app/") || path.contains("/app/"))
        && !path.contains("/__tests__/")
}

/// `name: Type, …` of a record type's body, each name a plain identifier.
fn record_fields(body: &str) -> Option<Vec<(String, String)>> {
    let mut fields = Vec::new();
    let mut depth = 0i32;
    let mut current = String::new();
    for c in body.chars().chain(std::iter::once(',')) {
        match c {
            '(' | '[' | '{' | '<' => depth += 1,
            ')' | ']' | '}' | '>' => depth -= 1,
            _ => {}
        }
        if c == ',' && depth == 0 {
            let field = current.trim();
            if !field.is_empty() {
                let (name, ty) = field.split_once(':')?;
                let name = name.trim();
                if name.is_empty() || !name.chars().all(|c| c.is_alphanumeric() || c == '_') {
                    return None;
                }
                fields.push((name.to_string(), ty.trim().to_string()));
            }
            current.clear();
        } else {
            current.push(c);
        }
    }
    Some(fields)
}

/// Whether `line` (at `index`) is a stored property of a `Screen` or `Layout` struct: indented
/// once, and the nearest declaration above it at the margin is that struct.
fn in_route_struct(lines: &[&str], index: usize) -> bool {
    let line = lines[index];
    if !line.starts_with("  ") || line.starts_with("   ") {
        return false;
    }
    lines[..index]
        .iter()
        .rev()
        .find(|l| l.chars().next().is_some_and(|c| c.is_alphabetic() || c == '}'))
        .is_some_and(|decl| {
            let decl = decl.trim_end().trim_end_matches('{').trim_end();
            let decl = decl.strip_prefix("public ").unwrap_or(decl);
            decl.strip_prefix("struct ").and_then(|d| d.split_once(':')).is_some_and(|(_, conformances)| {
                conformances.split(',').map(str::trim).any(|c| c == "Screen" || c == "Layout")
            })
        })
}

/// expo-router's `useLocalSearchParams()` in a route file as the route's own props (Bloom #1431:
/// a route Screen's or Layout's `let`s are its URL's params, read through Bloom's panel-aware
/// params). `let { id }: { id: String } = useLocalSearchParams()` is `let id: String`; a record
/// of them (`let params: { … } = …`) is a `let` per field, `params.id` read as `id`. Only the
/// types the URL gives (`String`, an optional `String`, `Int`, `Double` or `Bool`); a param read
/// any other way, a name another declaration already takes, or a component that is not the route's
/// keeps the TS.
pub fn route_params(text: &str, filename: &str) -> Option<String> {
    const SOURCES: &[&str] = &["@/lib/navigation/router", "expo-router"];
    const CALL: &str = " = useLocalSearchParams()";
    if !is_route_file(filename) {
        return None;
    }
    let (file, _, diagnostics) = bloom_lang::parse(text, filename);
    if !diagnostics.is_empty() {
        return None;
    }
    let source = SOURCES.iter().find(|s| imports_name(&file, s, "useLocalSearchParams"))?;
    let lines: Vec<&str> = text.split_inclusive('\n').collect();
    let mut out: Vec<String> = Vec::with_capacity(lines.len());
    let mut records: Vec<(String, Vec<String>)> = Vec::new();
    let mut changed = false;
    for (index, line) in lines.iter().enumerate() {
        let body = line.trim_end();
        let Some(binding) = body.strip_prefix("  let ").and_then(|b| b.strip_suffix(CALL)) else {
            out.push(line.to_string());
            continue;
        };
        if !in_route_struct(&lines, index) {
            return None;
        }
        // `{ id }: { id: String }` or `params: { id: String }`.
        let (pattern, ty) = if let Some(rest) = binding.strip_prefix("{ ") {
            let (names, ty) = rest.split_once(" }: ")?;
            (Some(names), ty)
        } else {
            let (name, ty) = binding.split_once(": ")?;
            records.push((name.trim().to_string(), Vec::new()));
            (None, ty)
        };
        let fields = record_fields(ty.strip_prefix("{ ")?.strip_suffix(" }")?)?;
        let wanted: Vec<(String, String)> = match pattern {
            Some(names) => names
                .split(',')
                .map(str::trim)
                .map(|n| fields.iter().find(|(f, _)| f == n).cloned())
                .collect::<Option<_>>()?,
            None => fields,
        };
        if wanted.is_empty() || wanted.iter().any(|(_, t)| !ROUTE_PARAM_TYPES.contains(&t.as_str())) {
            return None;
        }
        if let (None, Some((_, names))) = (pattern, records.last_mut()) {
            names.extend(wanted.iter().map(|(n, _)| n.clone()));
        }
        for (name, ty) in &wanted {
            out.push(format!("  let {name}: {ty}\n"));
        }
        changed = true;
    }
    if !changed {
        return None;
    }
    let mut out = out.concat();
    // A record of params: each `params.x` is the param `x`; `let x = params.x` goes.
    for (record, names) in &records {
        let is_ident = |c: char| c.is_alphanumeric() || c == '_';
        let mut rewritten = String::with_capacity(out.len());
        let mut rest = out.as_str();
        while let Some(at) = rest.find(record.as_str()) {
            let after = &rest[at + record.len()..];
            rewritten.push_str(&rest[..at]);
            if rewritten.chars().last().is_some_and(|c| is_ident(c) || c == '.')
                || after.starts_with(is_ident)
            {
                rewritten.push_str(record);
                rest = after;
                continue;
            }
            let field = after.strip_prefix('.').map(|a| {
                let end = a.find(|c: char| !is_ident(c)).unwrap_or(a.len());
                &a[..end]
            });
            // A record read whole (`f(params)`) or a field it does not have: the TS stays.
            let field = field.filter(|f| names.iter().any(|n| n == f))?;
            rewritten.push_str(field);
            rest = &after[1 + field.len()..];
        }
        rewritten.push_str(rest);
        out = rewritten
            .split_inclusive('\n')
            .filter(|l| !names.iter().any(|n| l.trim() == format!("let {n} = {n}")))
            .collect();
        // Another declaration of a param's name (`let thread = thread ?? …`): the TS stays.
        for name in names {
            let declared = out
                .lines()
                .filter(|l| {
                    let t = l.trim_start();
                    [format!("let {name} "), format!("var {name} "), format!("let {name}:")]
                        .iter()
                        .any(|p| t.starts_with(p.as_str()))
                })
                .count();
            if declared != 1 {
                return None;
            }
        }
    }
    if !out.contains("useLocalSearchParams(") {
        out = drop_import(&out, source, "useLocalSearchParams");
    }
    Some(out)
}

/// The `.bloom` modules a TS module of the app reads (`from './formatting.bloom'`), as the app's
/// specifiers of them (`@/utils/formatting`).
fn bloom_ports_of(root: &std::path::Path, ts: &std::path::Path) -> Vec<(String, std::path::PathBuf)> {
    let Ok(text) = std::fs::read_to_string(ts) else { return Vec::new() };
    let dir = ts.parent().unwrap_or(root);
    let mut out = Vec::new();
    for quote in ['\'', '"'] {
        let mut rest = text.as_str();
        while let Some(at) = rest.find(&format!("from {quote}")) {
            rest = &rest[at + 6..];
            let Some(end) = rest.find(quote) else { break };
            let spec = &rest[..end];
            rest = &rest[end..];
            let Some(stem) = spec.strip_suffix(".bloom") else { continue };
            let path = match stem.strip_prefix("@/") {
                Some(inner) => root.join(inner),
                None if stem.starts_with('.') => dir.join(stem),
                None => continue,
            };
            let Ok(relative) = path.with_extension("bloom").canonicalize().and_then(|p| {
                let root = root.canonicalize()?;
                p.strip_prefix(&root).map(std::path::Path::to_path_buf).map_err(std::io::Error::other)
            }) else {
                continue;
            };
            let specifier = format!("@/{}", relative.with_extension("").to_string_lossy().replace('\\', "/"));
            out.push((specifier, root.join(relative)));
        }
    }
    out
}

/// An import from a TS module of the app that is a facade over a `.bloom` port (it reads the
/// port, `utils/displayName.ts` from `./formatting.bloom`): read from the port when it declares
/// every name imported (`@/utils/formatting`), or from the port's module when the port is a file
/// of one (`Sources/MentionCore/DisplayName.bloom`: `import MentionCore`). The TS stays what its
/// TS importers read.
pub fn facade_ports(text: &str, filename: &str, root: &std::path::Path) -> Option<String> {
    let mut out = text.to_string();
    let mut changed = false;
    for line in text.lines() {
        let Some(from) = line
            .strip_prefix("import { ")
            .and_then(|l| l.rsplit_once(" } from \""))
            .and_then(|(_, f)| f.strip_suffix('"'))
            .filter(|f| f.starts_with("@/"))
        else {
            continue;
        };
        let base = root.join(&from[2..]);
        let Some(ts) = ["ts", "tsx"]
            .iter()
            .map(|ext| base.with_extension(ext))
            .chain(["index.ts", "index.tsx"].iter().map(|f| base.join(f)))
            .find(|p| p.is_file())
        else {
            continue;
        };
        for (to, port) in bloom_ports_of(root, &ts) {
            let names = file_names(&port);
            // A port in a module of the app (`Sources/MentionCore/DisplayName.bloom`) is read as
            // that module (`import MentionCore`), as a module's files are.
            let module = to.strip_prefix("@/Sources/").and_then(|r| r.split_once('/')).map(|(m, _)| m);
            let next = match module {
                Some(module) => shared_module(&out, filename, from, module, &names),
                None => ported_module(&out, from, &to, &names),
            };
            if let Some(next) = next {
                out = next;
                changed = true;
                break;
            }
        }
    }
    changed.then_some(out)
}

/// Whether `file` imports `name` (by that name) from `source`.
/// `@oxy.so/core`'s pure helpers as `OxyCore`'s (oxy core 7.69.0, `import OxyCore`; the app's
/// Package.bloom declares the module): `getNativeLanguageName(c)` is `nativeLanguageName(c)`, and
/// `getNormalizedUserHandle(user)` is `normalizedUserHandle(UserHandleInput(…))` with each of the
/// fields TS's helper reads that `user`'s type has (`federation?.domain` is `federationDomain`), so
/// the handle is the one TS gave. `diagnostics_of` checks a draft: a field `user`'s type does not
/// have (B0205 on it) is left out, as TS read it as `undefined`; anything else keeps that call TS.
pub fn oxy_core_helpers(
    text: &str,
    filename: &str,
    diagnostics_of: &dyn Fn(&str) -> Vec<bloom_lang::Diagnostic>,
) -> Option<String> {
    const SOURCE: &str = "@oxy.so/core";
    const FIELDS: &[&str] = &["username", "handle", "instance", "isFederated", "type", "federationDomain"];
    let (file, _, diagnostics) = bloom_lang::parse(text, filename);
    if !diagnostics.is_empty() {
        return None;
    }
    let handles = imports_name(&file, SOURCE, "getNormalizedUserHandle");
    let languages = imports_name(&file, SOURCE, "getNativeLanguageName");
    if !handles && !languages {
        return None;
    }
    enum Form {
        /// `nativeLanguageName(<arg>)`.
        Language(String),
        /// `UserHandleInput(…)` from a path's fields: the path, whether it reads them with `?.`
        /// (else `.`), and the fields still in.
        Subject(String, bool, Vec<&'static str>),
        /// TS's object form, `getNormalizedUserHandle({ username: u, … })` (Bloom's labels).
        Labelled(Vec<(String, String)>),
        /// Left as written.
        Kept,
    }
    struct Site {
        start: usize,
        end: usize,
        form: Form,
    }
    fn is_path(e: &Expr) -> bool {
        match &e.kind {
            ExprKind::Name(_) => true,
            ExprKind::Field(inner, _) | ExprKind::OptField(inner, _) => is_path(inner),
            _ => false,
        }
    }
    let mut sites: Vec<Site> = Vec::new();
    walk_file(&file, &mut |node| {
        let Node::Expr(e) = node else { return };
        let ExprKind::Call(call) = &e.kind else { return };
        let ExprKind::Name(callee) = &call.callee.kind else { return };
        if call.trailing.is_some() || call.optional || call.args.iter().any(|a| a.spread) {
            return;
        }
        let source = |a: &Arg| text[a.value.span.start as usize..a.value.span.end as usize].to_string();
        let form = match (callee.as_str(), call.args.as_slice()) {
            ("getNativeLanguageName", [arg]) if languages && arg.label.is_none() => {
                Form::Language(source(arg))
            }
            ("getNormalizedUserHandle", [arg]) if handles && arg.label.is_none() && is_path(&arg.value) => {
                Form::Subject(source(arg), true, FIELDS.to_vec())
            }
            ("getNormalizedUserHandle", args)
                if handles
                    && !args.is_empty()
                    && args.iter().all(|a| {
                        a.label.as_ref().is_some_and(|l| FIELDS[..5].contains(&l.name.as_str()))
                    }) =>
            {
                Form::Labelled(
                    args.iter().map(|a| (a.label.as_ref().unwrap().name.clone(), source(a))).collect(),
                )
            }
            _ => return,
        };
        sites.push(Site { start: e.span.start as usize, end: e.span.end as usize, form });
    });
    if sites.is_empty() {
        return None;
    }
    sites.sort_by_key(|s| s.start);
    // A call inside another's arguments stays as written.
    let mut end = 0;
    sites.retain(|s| {
        let keep = s.start >= end;
        end = end.max(s.end);
        keep
    });
    let prefix = if text.lines().any(|l| l == "import OxyCore") { "" } else { "import OxyCore\n" };
    // Where a site's argument landed in a draft: (site, field or none for the whole call, start, end).
    type Landed = (usize, Option<usize>, usize, usize);
    let render = |sites: &[Site]| -> (String, Vec<Landed>) {
        let mut out = String::from(prefix);
        let mut ranges = Vec::new();
        let mut at = 0;
        for (i, site) in sites.iter().enumerate() {
            out.push_str(&text[at..site.start]);
            let begin = out.len();
            match &site.form {
                Form::Kept => out.push_str(&text[site.start..site.end]),
                Form::Language(arg) => out.push_str(&format!("nativeLanguageName({arg})")),
                Form::Subject(path, optional, fields) => {
                    out.push_str("normalizedUserHandle(UserHandleInput(");
                    let sep = if *optional { "?." } else { "." };
                    for (n, field) in fields.iter().enumerate() {
                        if n > 0 {
                            out.push_str(", ");
                        }
                        let start = out.len();
                        let read = if *field == "federationDomain" { "federation?.domain" } else { field };
                        out.push_str(&format!("{field}: {path}{sep}{read}"));
                        let index = FIELDS.iter().position(|f| f == field);
                        ranges.push((i, index, start, out.len()));
                    }
                    out.push_str("))");
                }
                Form::Labelled(fields) => {
                    let args: Vec<String> = fields.iter().map(|(l, v)| format!("{l}: {v}")).collect();
                    out.push_str(&format!("normalizedUserHandle(UserHandleInput({}))", args.join(", ")));
                }
            }
            ranges.push((i, None, begin, out.len()));
            at = site.end;
        }
        out.push_str(&text[at..]);
        (out, ranges)
    };
    let mut converged = None;
    for _ in 0..12 {
        let (draft, ranges) = render(&sites);
        let diagnostics = diagnostics_of(&draft);
        if diagnostics.is_empty() {
            converged = Some(draft);
            break;
        }
        let mut changed = false;
        let mut dropped: Vec<(usize, usize)> = Vec::new();
        let mut broken: Vec<usize> = Vec::new();
        for d in &diagnostics {
            let at = d.span.start as usize;
            // The innermost range: a field's before its site's.
            let Some(&(site, field, _, _)) = ranges
                .iter()
                .find(|(_, f, s, e)| f.is_some() && *s <= at && at < *e)
                .or_else(|| ranges.iter().find(|(_, _, s, e)| *s <= at && at < *e))
            else {
                // Outside every call (no module `OxyCore`): the pass does not apply.
                return None;
            };
            match field {
                Some(f) if d.code == "B0205" => dropped.push((site, f)),
                _ => broken.push(site),
            }
        }
        for (site, f) in dropped {
            if let Form::Subject(_, _, fields) = &mut sites[site].form {
                let before = fields.len();
                fields.retain(|x| *x != FIELDS[f]);
                changed |= fields.len() != before;
            }
        }
        for site in broken {
            let next = match &sites[site].form {
                // `?.` on a value that is never none: read it with `.`, every field again.
                Form::Subject(path, true, _) => Form::Subject(path.clone(), false, FIELDS.to_vec()),
                Form::Kept => continue,
                _ => Form::Kept,
            };
            sites[site].form = next;
            changed = true;
        }
        for site in sites.iter_mut() {
            if matches!(&site.form, Form::Subject(_, _, fields) if fields.is_empty()) {
                site.form = Form::Kept;
            }
        }
        if !changed {
            return None;
        }
    }
    let mut out = converged?;
    if sites.iter().all(|s| matches!(s.form, Form::Kept)) {
        return None;
    }
    // A helper's import goes once nothing outside an import names it.
    for name in ["getNormalizedUserHandle", "getNativeLanguageName"] {
        let named = out.lines().filter(|l| !l.starts_with("import ")).any(|l| l.contains(name));
        if !named {
            out = drop_import(&out, SOURCE, name);
        }
    }
    Some(out)
}

fn imports_name(file: &File, source: &str, name: &str) -> bool {
    file.imports.iter().any(|i| {
        i.source == source
            && matches!(&i.kind, ImportKind::Named(specs) if specs.iter().any(|s| s.local().name == name))
    })
}

/// `text` with each edit (`start → (end, with)`) applied, in order, overlaps skipped.
fn apply(text: &str, edits: BTreeMap<usize, (usize, String)>) -> String {
    let mut out = String::with_capacity(text.len() + 64);
    let mut at = 0;
    for (start, (end, with)) in edits {
        if start < at {
            continue;
        }
        out.push_str(&text[at..start]);
        out.push_str(&with);
        at = end;
    }
    out.push_str(&text[at..]);
    out
}

/// `text` with `name` off its one-line `import { … } from "source"` (the line goes when empty).
pub fn drop_import(text: &str, source: &str, name: &str) -> String {
    let tail = format!(" from \"{source}\"");
    let mut out = String::with_capacity(text.len());
    for line in text.split_inclusive('\n') {
        let body = line.trim_end();
        let Some(inner) = body.strip_prefix("import { ").and_then(|l| l.strip_suffix(&tail)) else {
            out.push_str(line);
            continue;
        };
        let Some(inner) = inner.strip_suffix(" }") else {
            out.push_str(line);
            continue;
        };
        let names: Vec<&str> = inner
            .split(',')
            .map(str::trim)
            .filter(|n| !n.is_empty() && *n != name && *n != format!("type {name}"))
            .collect();
        if !names.is_empty() {
            out.push_str(&format!("import {{ {} }}{tail}\n", names.join(", ")));
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bloom_toast_is_the_builtin_in_each_spelling() {
        let source = "import { toast } from \"@oxy.so/bloom/toast\"\n\n\
                      func saved() {\n  toast.success(\"Saved\")\n  toast(\"Plain\")\n  \
                      toast(\"Failed\", type: \"error\")\n  toast.error(\"Gone\", description: why)\n}\n";
        let out = toast_builtin(source, "a.bloom").expect("rewritten");
        assert!(!out.contains("@oxy.so/bloom/toast"), "{out}");
        // Each keeps its spelling: the language emits it as written (Bloom #1414).
        assert!(out.contains("toast.success(\"Saved\")"), "{out}");
        assert!(out.contains("toast(\"Plain\")"), "{out}");
        assert!(out.contains("toast(\"Failed\", type: \"error\")"), "{out}");
        assert!(out.contains("toast.error(\"Gone\", description: why)"), "{out}");
    }

    #[test]
    fn another_member_keeps_the_import() {
        let source = "import { toast } from \"@oxy.so/bloom/toast\"\n\nfunc gone() { toast.dismiss() }\n";
        assert_eq!(toast_builtin(source, "a.bloom"), None);
    }

    #[test]
    fn a_toast_of_another_module_stays() {
        let source = "import { toast } from \"@/utils/toast\"\n\nfunc saved() { toast.success(\"Saved\") }\n";
        assert_eq!(toast_builtin(source, "a.bloom"), None);
    }

    #[test]
    fn core_logger_is_the_std_logger() {
        let source = "import { logger } from \"@oxy.so/core/logger\"\n\n\
                      func save() {\n  logger.error(\"Error saving\", error)\n  \
                      logger.warn(\"Retrying\", error: e, field: name)\n  logger.info(\"done\")\n}\n";
        let out = std_logger(source, "a.bloom", "mention").expect("rewritten");
        assert!(!out.contains("@oxy.so/core/logger"), "{out}");
        assert!(out.contains("private let logger = Logger(subsystem: \"mention\")"), "{out}");
        assert!(out.contains("logger.error(\"Error saving: \\(String(error))\")"), "{out}");
        assert!(out.contains("logger.warning(\"Retrying: \\(String(e)) field=\\(String(name))\")"), "{out}");
        assert!(out.contains("logger.info(\"done\")"), "{out}");
    }

    #[test]
    fn create_logger_is_a_category() {
        let source = "import { createLogger } from \"@oxy.so/core/logger\"\n\n\
                      private let lanesLogger = createLogger(\"Lanes\")\n\n\
                      func save() { lanesLogger.debug(message, count: n) }\n";
        let out = std_logger(source, "a.bloom", "mention").expect("rewritten");
        assert!(
            out.contains("private let lanesLogger = Logger(subsystem: \"mention\", category: \"Lanes\")"),
            "{out}"
        );
        assert!(out.contains("lanesLogger.debug(\"\\(String(message)): count=\\(String(n))\")"), "{out}");
        assert!(!out.contains("import"), "{out}");
    }

    #[test]
    fn a_logger_handed_on_keeps_the_ts() {
        let source = "import { logger } from \"@oxy.so/core/logger\"\n\nfunc save() { run(logger) }\n";
        assert_eq!(std_logger(source, "a.bloom", "mention"), None);
        let other = "import { logger } from \"@oxy.so/core/logger\"\n\nfunc save() { logger.child(\"x\") }\n";
        assert_eq!(std_logger(other, "a.bloom", "mention"), None);
    }

    #[test]
    fn an_icon_handed_on_is_a_glyph() {
        let source = "import { RiEarthLine } from \"@oxy.so/bloom/icons/RiEarthLine\"\n\
                      import { RiCloseLine } from \"@oxy.so/bloom/icons/RiCloseLine\"\n\n\
                      struct Row: View {\n  let open: Bool\n  var body: some View { Tip(icon: open ? RiCloseLine : RiEarthLine) }\n}\n";
        let out = icon_glyph_values(source, "a.bloom").expect("rewritten");
        assert!(out.contains("Tip(icon: open ? .close : .earth)"), "{out}");
        assert!(!out.contains("@oxy.so/bloom/icons"), "{out}");
    }

    #[test]
    fn a_push_of_a_path_is_the_checked_navigate() {
        let routes: Vec<String> = ["/jobs/[id]", "/jobs/[id]/apply", "/jobs/create", "/[username]", "/lists"]
            .map(String::from)
            .to_vec();
        let source = "import { useRouter } from \"@/lib/navigation/router\"\n\n\
                      struct Row: View {\n  let job: Job\n  let router = useRouter()\n\n  \
                      func open() { router.push(\"/jobs/\\(job.id)\") }\n  \
                      func author() { router.replace(\"/@\\(job.handle)\") }\n  \
                      func apply() { router.push(\"/jobs/\\(percentEncoded(job.id))/apply\") }\n\n  \
                      var body: some View {\n    Text(\"New\").onPress { router.push(\"/jobs/create\") }\n  }\n}\n";
        let out = router_navigate(source, "a.bloom", &routes).expect("rewritten");
        assert!(out.contains("navigate(\"/jobs/[id]\", id: job.id)()"), "{out}");
        assert!(
            out.contains("navigate(\"/[username]\", username: \"@\\(job.handle)\", replace: true)()"),
            "{out}"
        );
        // navigate encodes a segment: an encoded value is handed on as it was before encoding.
        assert!(out.contains("navigate(\"/jobs/[id]/apply\", id: job.id)()"), "{out}");
        assert!(out.contains(".onPress(navigate(\"/jobs/create\"))"), "{out}");
        assert!(!out.contains("useRouter"), "{out}");
    }

    #[test]
    fn a_query_is_navigates_params_and_a_back_keeps_the_router() {
        let routes: Vec<String> =
            ["/videos", "/search", "/watch/[id]", "/compose"].map(String::from).to_vec();
        let source = "import { useRouter } from \"@/lib/navigation/router\"\n\n\
                      func go() {\n  let router = useRouter()\n  router.push(\"/videos?postId=\\(id)\")\n  \
                      router.push(\"/compose?community=\\(percentEncoded(c))&mode=new\")\n  \
                      router.push({ pathname: \"/search\", params: { q: term } })\n  \
                      router.replace(pathname: \"/watch/[id]\", params: { id: r.id, mediaIndex: \"0\" })\n  \
                      router.push(\"/videos#top\")\n  router.back()\n}\n";
        let out = router_navigate(source, "a.bloom", &routes).expect("rewritten");
        assert!(out.contains("navigate(\"/videos\", postId: id)()"), "{out}");
        // navigate encodes its params: an encoded value is handed on as it was before encoding.
        assert!(out.contains("navigate(\"/compose\", community: c, mode: \"new\")()"), "{out}");
        assert!(out.contains("navigate(\"/search\", q: term)()"), "{out}");
        assert!(
            out.contains("navigate(\"/watch/[id]\", id: r.id, mediaIndex: \"0\", replace: true)()"),
            "{out}"
        );
        // A fragment, and back, keep the TS router.
        assert!(out.contains("router.push(\"/videos#top\")"), "{out}");
        assert!(out.contains("import { useRouter }"), "{out}");
    }

    #[test]
    fn a_shared_type_is_read_from_the_apps_module() {
        let names: Vec<String> = ["HydratedPost", "PostUser"].map(String::from).to_vec();
        let source = "import { type HydratedPost, getEventUrl } from \"@mention/shared-types\"\n\
                      import { type PostUser } from \"@mention/shared-types/post\"\n\n\
                      func name(_ post: HydratedPost, _ user: PostUser) -> String { getEventUrl(post.id) }\n";
        let out =
            shared_module(source, "a.bloom", "@mention/shared-types", "MentionTypes", &names).expect("moved");
        assert!(out.starts_with("import MentionTypes\n"), "{out}");
        assert!(out.contains("import { getEventUrl } from \"@mention/shared-types\""), "{out}");
        assert!(!out.contains("shared-types/post"), "{out}");
    }

    #[test]
    fn a_ported_module_is_imported_from_its_bloom() {
        let names: Vec<String> = ["viewerQueryKeys", "membershipKeys"].map(String::from).to_vec();
        let source =
            "import { viewerQueryKeys } from \"@/lib/viewerQueryKeys\"\nimport { x } from \"@/lib/other\"\n";
        let out = ported_module(source, "@/lib/viewerQueryKeys", "@/lib/queryKeys", &names).expect("moved");
        assert!(out.contains("import { viewerQueryKeys } from \"@/lib/queryKeys\""), "{out}");
        let partial = "import { viewerQueryKeys, viewerStorageKey } from \"@/lib/viewerQueryKeys\"\n";
        assert_eq!(ported_module(partial, "@/lib/viewerQueryKeys", "@/lib/queryKeys", &names), None);
    }

    #[test]
    fn a_routes_params_are_its_lets() {
        let source = "import { useLocalSearchParams, useRouter } from \"@/lib/navigation/router\"\n\n\
                      public struct QuotesScreen: Screen {\n  \
                      let { id, tab }: { id: String, tab: String?, other: Int? } = useLocalSearchParams()\n  \
                      let router = useRouter()\n  let filters = \"\\(id)\"\n\n  \
                      var body: some View {\n    Text(filters)\n  }\n}\n";
        let out = route_params(source, "app/(app)/p/[id]/quotes.bloom").expect("rewritten");
        assert!(out.contains("  let id: String\n  let tab: String?\n  let router"), "{out}");
        assert!(out.contains("import { useRouter } from \"@/lib/navigation/router\""), "{out}");
        assert!(!out.contains("useLocalSearchParams"), "{out}");
        // Outside a route, or in a view that is not the route's Screen, the TS stays.
        assert_eq!(route_params(source, "components/Quotes.bloom"), None);
        let view = source.replace(": Screen {", ": View {");
        assert_eq!(route_params(&view, "app/quotes.bloom"), None);
        // A required number has no value for an absent param (B0708).
        let number = source.replace("id: String,", "id: Int,");
        assert_eq!(route_params(&number, "app/quotes.bloom"), None);
    }

    #[test]
    fn a_record_of_params_is_a_let_per_field() {
        let source = "import { useLocalSearchParams } from \"expo-router\"\n\n\
                      public struct MembershipScreen: Screen {\n  \
                      let params: { id: String, thread: String? } = useLocalSearchParams()\n  \
                      let id = params.id\n  let open = params.thread != none\n\n  \
                      var body: some View {\n    Text(id)\n  }\n}\n";
        let out = route_params(source, "app/memberships/[id].bloom").expect("rewritten");
        assert!(
            out.contains("  let id: String\n  let thread: String?\n  let open = thread != none\n"),
            "{out}"
        );
        assert!(!out.contains("params") && !out.contains("expo-router"), "{out}");
        // A param's name another declaration takes (`let thread = params.thread ?? …`) keeps the TS.
        let taken = source.replace("let open = params.thread != none", "let thread = params.thread ?? \"\"");
        assert_eq!(route_params(&taken, "app/memberships/[id].bloom"), None);
        // The record handed on whole keeps the TS.
        let whole = source.replace("let open = params.thread != none", "let open = check(params)");
        assert_eq!(route_params(&whole, "app/memberships/[id].bloom"), None);
    }

    #[test]
    fn a_ts_facade_is_read_from_its_bloom_port() {
        let root = std::env::temp_dir().join(format!("bloom-migrate-facade-{}", std::process::id()));
        std::fs::create_dir_all(root.join("utils")).unwrap();
        std::fs::write(
            root.join("utils/displayName.ts"),
            "import { displayNameOrHandle as port } from './formatting.bloom';\n\
             export function displayNameOrHandle(d: string | null, f: string) { return port(d ?? undefined, f); }\n\
             export function other() {}\n",
        )
        .unwrap();
        std::fs::write(
            root.join("utils/formatting.bloom"),
            "public func displayNameOrHandle(_ d: String?, _ f: String) -> String { d ?? f }\n",
        )
        .unwrap();
        let source = "import { displayNameOrHandle } from \"@/utils/displayName\"\n";
        let out = facade_ports(source, "a.bloom", &root).expect("moved");
        assert_eq!(out, "import { displayNameOrHandle } from \"@/utils/formatting\"\n");
        // A name the port does not declare keeps the facade.
        let other = "import { displayNameOrHandle, other } from \"@/utils/displayName\"\n";
        assert_eq!(facade_ports(other, "a.bloom", &root), None);
        // A port that is a file of a module of the app: the module.
        std::fs::create_dir_all(root.join("Sources/MentionCore")).unwrap();
        std::fs::write(
            root.join("utils/formatNumber.ts"),
            "import { formatCompactNumber as n } from '@/Sources/MentionCore/CompactNumber.bloom';\n\
             export function formatCompactNumber(x: number) { return n(x); }\n",
        )
        .unwrap();
        std::fs::write(
            root.join("Sources/MentionCore/CompactNumber.bloom"),
            "public func formatCompactNumber(_ num: Double) -> String { \"\\(num)\" }\n",
        )
        .unwrap();
        let numbers = "import { formatCompactNumber } from \"@/utils/formatNumber\"\n\nlet x = formatCompactNumber(1)\n";
        let out = facade_ports(numbers, "a.bloom", &root).expect("moved");
        assert_eq!(out, "import MentionCore\n\nlet x = formatCompactNumber(1)\n");
        std::fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn drop_import_keeps_the_other_names() {
        let source = "import { toast, type ToastOptions } from \"@oxy.so/bloom/toast\"\nlet x = 1\n";
        assert_eq!(
            drop_import(source, "@oxy.so/bloom/toast", "toast"),
            "import { type ToastOptions } from \"@oxy.so/bloom/toast\"\nlet x = 1\n"
        );
    }
}
