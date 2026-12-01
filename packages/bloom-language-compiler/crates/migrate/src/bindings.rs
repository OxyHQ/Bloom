//! An app module's TS packages written as what Bloom has for them, so the module imports no TS
//! and builds for Kotlin as for the web (an app module on Kotlin imports no TS: B0806).
//!
//! | TS | Bloom |
//! |---|---|
//! | `import { toast } from "@oxy.so/bloom/toast"`, `toast.error(m)` | the builtin, `toast(m, type: "error")` |
//! | `import { RiEarthLine } from "@oxy.so/bloom/icons/RiEarthLine"` as a value | a `Glyph`, `.earth` |
//! | `import { type HydratedPost } from "@mention/shared-types"` | `import MentionTypes` (the app's own module of them) |
//! | `import { viewerQueryKeys } from "@/lib/viewerQueryKeys"` | the app's `.bloom` port, `"@/lib/queryKeys"` |
//! | `import { formatCompactNumber } from "@/utils/formatNumber"`, a TS facade over a `.bloom` | the port it reads, or its module (`import MentionCore`) |
//! | `router.push("/jobs/\(id)")` of `useRouter()` | `navigate("/jobs/[id]", id: id)()`, `.onPress(navigate(…))` |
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
        let value = match whole {
            Some(expr) => expr.to_string(),
            None => format!("\"{seg}\""),
        };
        args.push(format!("{name}: {value}"));
    }
    Some(args.join(", "))
}

/// expo-router's `useRouter()` as the language's checked `navigate` (core27's ruling, the bridge
/// until typed `push(Route…)`): `router.push("/jobs/\(id)")` is `navigate("/jobs/[id]", id: id)()`,
/// `replace` adds `replace: true`, and a press that only navigates is `.onPress(navigate(…))`. A
/// path names a route of the app's `app/` tree (B0701 checks it); a query, a value that is no
/// string literal, `back`, `canGoBack` or any other read of the router keep the TS.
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
        let [arg] = call.args.as_slice() else {
            kept = true;
            return;
        };
        let written = &text[arg.value.span.start as usize..arg.value.span.end as usize];
        let body = written.strip_prefix('"').and_then(|w| w.strip_suffix('"'));
        let Some(args) = body.filter(|_| arg.label.is_none()).and_then(|b| route_call(b, routes)) else {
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
                      func author() { router.replace(\"/@\\(job.handle)\") }\n\n  \
                      var body: some View {\n    Text(\"New\").onPress { router.push(\"/jobs/create\") }\n  }\n}\n";
        let out = router_navigate(source, "a.bloom", &routes).expect("rewritten");
        assert!(out.contains("navigate(\"/jobs/[id]\", id: job.id)()"), "{out}");
        assert!(
            out.contains("navigate(\"/[username]\", username: \"@\\(job.handle)\", replace: true)()"),
            "{out}"
        );
        assert!(out.contains(".onPress(navigate(\"/jobs/create\"))"), "{out}");
        assert!(!out.contains("useRouter"), "{out}");
    }

    #[test]
    fn a_query_or_a_back_keeps_the_router() {
        let routes: Vec<String> = ["/videos", "/search"].map(String::from).to_vec();
        let source = "import { useRouter } from \"@/lib/navigation/router\"\n\n\
                      func go() {\n  let router = useRouter()\n  router.push(\"/videos?postId=\\(id)\")\n  \
                      router.push(\"/search\")\n  router.back()\n}\n";
        let out = router_navigate(source, "a.bloom", &routes).expect("the search push");
        assert!(out.contains("navigate(\"/search\")()"), "{out}");
        assert!(out.contains("router.push(\"/videos?postId="), "{out}");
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
