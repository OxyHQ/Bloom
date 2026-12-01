//! An app module's TS packages written as what Bloom has for them, so the module imports no TS
//! and builds for Kotlin as for the web (an app module on Kotlin imports no TS: B0806).
//!
//! | TS | Bloom |
//! |---|---|
//! | `import { toast } from "@oxy.so/bloom/toast"`, `toast.error(m)` | the builtin, `toast(m, type: "error")` |
//! | `import { RiEarthLine } from "@oxy.so/bloom/icons/RiEarthLine"` as a value | a `Glyph`, `.earth` |
//! | `import { type HydratedPost } from "@mention/shared-types"` | `import MentionTypes` (the app's own module of them) |
//! | `import { viewerQueryKeys } from "@/lib/viewerQueryKeys"` | the app's `.bloom` port, `"@/lib/queryKeys"` |
//!
//! Each pass rewrites a drafted `.bloom`; migrate keeps it only when the file still checks.

use std::collections::BTreeMap;

use bloom_lang::analysis::{Node, walk_file};
use bloom_lang::ast::*;

/// `toast.success(m)`'s kinds, each `toast(m, type: "success")` (Bloom's `ToastOptions.type`).
const TOAST_KINDS: &[&str] = &["success", "error", "warning", "info", "loading"];

/// Bloom's `toast` from `@oxy.so/bloom/toast` as the language's builtin `toast` (no import; on
/// Kotlin, the runtime's toaster): `toast(m)` stays, `toast.error(m)` is `toast(m, type: "error")`.
/// A file that reads any other member of it (`toast.dismiss`, `toast.promise`) keeps the import.
pub fn toast_builtin(text: &str, filename: &str) -> Option<String> {
    const SOURCE: &str = "@oxy.so/bloom/toast";
    let (file, _, diagnostics) = bloom_lang::parse(text, filename);
    if !diagnostics.is_empty() || !imports_name(&file, SOURCE, "toast") {
        return None;
    }
    let mut edits: BTreeMap<usize, (usize, String)> = BTreeMap::new();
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
                    return;
                }
                // `toast.error` → `toast`, and `, type: "error"` before the call's `)`.
                let callee = call.callee.span;
                edits.insert(recv.span.end as usize, (callee.end as usize, String::new()));
                let end = e.span.end as usize;
                let Some(close) = text[..end].rfind(')') else {
                    other_member = true;
                    return;
                };
                let before = text[..close].trim_end();
                let sep = if before.ends_with(',') { " " } else { ", " };
                edits.insert(close, (close, format!("{sep}type: \"{kind}\"")));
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
    let out = apply(text, edits);
    Some(drop_import(&out, SOURCE, "toast"))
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
    fn bloom_toast_is_the_builtin_and_its_kinds_a_type() {
        let source = "import { toast } from \"@oxy.so/bloom/toast\"\n\n\
                      func saved() {\n  toast.success(\"Saved\")\n  toast(\"Plain\")\n  \
                      toast.error(\n    \"Failed\",\n  )\n}\n";
        let out = toast_builtin(source, "a.bloom").expect("rewritten");
        let out = bloom_fmt::format(&out, "a.bloom").expect("formats");
        assert!(!out.contains("@oxy.so/bloom/toast"), "{out}");
        assert!(out.contains("toast(\"Saved\", type: \"success\")"), "{out}");
        assert!(out.contains("toast(\"Plain\")"), "{out}");
        assert!(out.contains("toast(\"Failed\", type: \"error\")"), "{out}");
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
    fn drop_import_keeps_the_other_names() {
        let source = "import { toast, type ToastOptions } from \"@oxy.so/bloom/toast\"\nlet x = 1\n";
        assert_eq!(
            drop_import(source, "@oxy.so/bloom/toast", "toast"),
            "import { type ToastOptions } from \"@oxy.so/bloom/toast\"\nlet x = 1\n"
        );
    }
}
