//! Package files linked by a standalone native application. Keep the app and its own modules
//! intact. An imported package module contributes the files the checker actually bound, plus
//! files those reference. A module requested for effects alone is linked in full.
use crate::{Module, SourceFile};
use bloom_lang::ast::{Expr, ExprKind, ImportKind, ItemKind, StrPart};
use bloom_lang::backend::{CallRes, FieldRes, NameRes, demangle};
use bloom_lang::modules::{absolute, platform_base};
use std::collections::{BTreeMap, BTreeSet};
use std::path::Path;

// The checker offers a synthetic import for each possible receiver of a member like `.shared`.
// Only the member chosen by the checker is an edge. Bare names, overloads, and extensions in
// their own file remain edges, including any public re-exports and lazy imports.
fn selected_members(file: &SourceFile) -> BTreeSet<&str> {
    let checked = &file.checked;
    let mut names: BTreeSet<_> =
        checked.names.values().map(|NameRes::Local(id)| checked.locals[*id].name.as_str()).collect();
    for call in checked.calls.values() {
        if let CallRes::Extension { func, .. } = call {
            names.insert(func.as_ref());
        }
    }
    for field in checked.fields.values() {
        if let FieldRes::Static(name) | FieldRes::StaticGet(name) | FieldRes::Extension(name) = field {
            names.insert(name.as_ref());
        }
    }
    names
}

fn imports_file(kind: &ImportKind, members: &BTreeSet<&str>, destination: &SourceFile) -> bool {
    let ImportKind::Named(names) = kind else {
        return true;
    };
    names.is_empty()
        || names.iter().any(|spec| {
            let name = spec.name.name.as_str();
            let Some((owner, _, _)) = demangle(name) else {
                return true;
            };
            members.contains(name)
                || !destination.ast.items.iter().any(|item| {
                    matches!(item.kind, ItemKind::Struct(_) | ItemKind::Class(_) | ItemKind::Enum(_))
                        && item.kind.name().name == owner
                })
        })
}

// A global initializer might register a value without a direct caller. Treat calls as possible
// entry points except for memberwise value construction with literal arguments and defaults.
// While computing the set of custom defaults, a call in a default always counts as custom.
fn literal(file: &SourceFile, value: &Expr, defaults: Option<&BTreeSet<&str>>) -> bool {
    match &value.kind {
        ExprKind::Bool(_) | ExprKind::Int(_) | ExprKind::Float(_) | ExprKind::None | ExprKind::Unit => true,
        ExprKind::Str { parts, .. } => parts.iter().all(|v| matches!(v, StrPart::Text(_))),
        ExprKind::List(items) | ExprKind::Tuple(items, _) => items.iter().all(|v| literal(file, v, defaults)),
        ExprKind::ImplicitMember(_) | ExprKind::Field(_, _) => {
            matches!(file.checked.fields.get(&value.id), Some(FieldRes::EnumCase(..)))
        }
        ExprKind::Call(call) if matches!(&call.callee.kind, ExprKind::Name(name) if name=="defineTokens") => {
            true
        }
        ExprKind::Call(call) => {
            if let Some(FieldRes::Static(name)) = file.checked.fields.get(&call.callee.id)
                && matches!(
                    demangle(name),
                    Some(("Duration", "milliseconds" | "seconds" | "minutes" | "hours" | "days", true))
                )
            {
                return call.args.iter().all(|v| literal(file, &v.value, defaults));
            }
            let (Some(defaults), Some(CallRes::Struct(id))) = (defaults, file.checked.calls.get(&value.id))
            else {
                return false;
            };
            let def = &file.checked.defs[*id];
            def.class.is_none()
                && !def.own_init
                && !defaults.contains(def.name.as_str())
                && call.args.iter().all(|v| literal(file, &v.value, Some(defaults)))
        }
        _ => false,
    }
}

fn implicit_entry(file: &SourceFile, custom_defaults: &BTreeSet<&str>) -> bool {
    file.ast.items.iter().any(|item| match &item.kind {
        ItemKind::Const(c) => c.mutable || !literal(file, &c.value, Some(custom_defaults)),
        ItemKind::Extern(_) | ItemKind::Extension(_) => true,
        _ => false,
    })
}

pub(crate) fn retain(modules: &mut Vec<Module>, packages: &BTreeSet<String>) {
    if packages.is_empty() {
        return;
    }
    let mut custom_defaults = BTreeSet::new();
    let mut files = BTreeMap::new();
    let mut todo = Vec::new();
    for module in modules.iter() {
        for file in &module.files {
            if !packages.contains(&module.name) {
                todo.push((module, file));
            }
            for item in &file.ast.items {
                if let ItemKind::Struct(s) = &item.kind
                    && s.fields.iter().filter_map(|f| f.default.as_ref()).any(|v| !literal(file, v, None))
                {
                    custom_defaults.insert(s.name.name.as_str());
                }
            }
            // `./Thing` and `./Thing.bloom` both address the selected platform's file.
            let path = absolute(&file.path);
            let short = platform_base(&path).unwrap_or_else(|| path.with_extension(""));
            files.insert(short, (module, file));
            files.insert(path, (module, file));
        }
    }
    let mut keep = BTreeSet::new();
    let mut linked = BTreeSet::new();
    let mut requested = BTreeSet::new();
    loop {
        while let Some((module, file)) = todo.pop() {
            if linked.insert(module.name.as_str()) && packages.contains(&module.name) {
                // A registration, a bridge, or a conformance need not have a direct named caller.
                todo.extend(
                    module.files.iter().filter(|f| implicit_entry(f, &custom_defaults)).map(|f| (module, f)),
                );
            }
            if !keep.insert(absolute(&file.path)) {
                continue;
            }
            for import in &file.ast.imports {
                if let ImportKind::Module(parts) = &import.kind
                    && let Some(last) = parts.last()
                {
                    requested.insert(last.name.as_str());
                }
            }
            let members = selected_members(file);
            let parent = file.path.parent().unwrap_or_else(|| Path::new(""));
            for import in &file.lowered.imports {
                let path = absolute(&parent.join(&import.source));
                if let Some(&(module, target)) = files.get(&path).or_else(|| {
                    (path.extension().is_some_and(|ext| ext == "bloom"))
                        .then(|| files.get(&path.with_extension("")))
                        .flatten()
                }) && imports_file(&import.kind, &members, target)
                {
                    todo.push((module, target));
                }
            }
        }
        // A written import whose module has no named references may be needed for its effects.
        for module in modules.iter() {
            if requested.contains(module.name.as_str()) && !linked.contains(module.name.as_str()) {
                todo.extend(module.files.iter().map(|file| (module, file)));
            }
        }
        if todo.is_empty() {
            break;
        }
    }
    for module in modules.iter_mut().filter(|m| packages.contains(&m.name)) {
        module.files.retain(|file| keep.contains(&absolute(&file.path)));
    }
    modules.retain(|m| !packages.contains(&m.name) || !m.files.is_empty());
}
