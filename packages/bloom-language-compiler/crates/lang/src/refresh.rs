//! A `@State` instance's callbacks, refreshed on every render (React's "latest ref", Compose's
//! `rememberUpdatedState`).
//!
//! `@State private var like = Mutation(onSuccess: { _, _ in toast(label) }) { … }` builds its
//! instance once, on the first render, so the closures it was given keep that render's captures
//! (a prop, a local, a state, the locale). The instance must stay (it holds `isPending` and
//! `error`), so each render writes the closures it was given again onto the instance's fields
//! of the same name. A field is refreshed when the class declares it an
//! `@ObservationIgnored var` (a write never notifies, so it never schedules a render) and the
//! `init` parameter of that name was given a value that reads something of the render: a closure
//! that reads only module values, or none, is the same on every render and is left alone.
//!
//! Both backends call [`state_refreshes`] at a `@State`'s declaration: TS writes the values
//! with `useLatest(state, { field: value })`, Kotlin with `state.field = value` in composition.

use rustc_hash::FxHashSet as HashSet;

use crate::ast::{Closure, Expr, ExprKind, Span};
use crate::check::{CallRes, CheckResult, LocalId, LocalKind, NameRes, walk_names, walk_stmts};
use crate::types::Ty;

/// A walk over some code's names (`walk_names`, `walk_stmts`), given the visitor.
type Walk<'w> = dyn FnMut(&mut dyn FnMut(&str, crate::ast::ExprId)) + 'w;

/// The value a refreshed field is given: an argument of the call (`call.args[i].value`), or its
/// trailing closure.
#[derive(Debug, Clone, Copy)]
pub enum RefreshValue<'a> {
    Arg(&'a Expr),
    Trailing(&'a Closure),
}

/// The fields of the instance `value` builds that each render writes again, with the value each
/// is given, in the `init`'s parameter order. Empty unless `value` calls a class's `init`.
pub fn state_refreshes<'a>(ck: &CheckResult, value: &'a Expr) -> Vec<(String, RefreshValue<'a>)> {
    let ExprKind::Call(call) = &value.kind else { return Vec::new() };
    let Some(CallRes::Bloom { order, .. }) = ck.calls.get(&value.id) else { return Vec::new() };
    let Some(Ty::Adt(def, _)) = ck.types.get(&value.id) else { return Vec::new() };
    let Some(class) = ck.defs[*def].class.as_ref() else { return Vec::new() };
    if class.unobserved.is_empty() {
        return Vec::new();
    }
    // The callee is the class's `init` (`T$$init`), its parameters named as the fields they set.
    let Some(NameRes::Local(init)) = ck.names.get(&call.callee.id) else { return Vec::new() };
    let init_name = crate::extensions::mangle(&ck.defs[*def].name, "init", true);
    if ck.locals[*init].name != init_name {
        return Vec::new();
    }
    let Ty::Fn(f) = &ck.locals[*init].ty else { return Vec::new() };
    let mutable: HashSet<&str> =
        ck.defs[*def].fields().iter().filter(|f| f.mutable).map(|f| f.name.as_str()).collect();
    let mut out = Vec::new();
    for (param, slot) in f.params.iter().zip(order.iter()) {
        let (Some(name), Some(index)) = (param.name.as_deref(), slot) else { continue };
        if !class.unobserved.iter().any(|u| u == name) || !mutable.contains(name) {
            continue;
        }
        let refreshed = if *index == call.args.len() {
            let Some(trailing) = call.trailing.as_deref() else { continue };
            reads_render(ck, trailing.span, &mut |f| walk_stmts(&trailing.body, f))
                .then_some(RefreshValue::Trailing(trailing))
        } else {
            let Some(arg) = call.args.get(*index) else { continue };
            reads_render(ck, arg.value.span, &mut |f| walk_names(&arg.value, f))
                .then_some(RefreshValue::Arg(&arg.value))
        };
        if let Some(refreshed) = refreshed {
            out.push((name.to_string(), refreshed));
        }
    }
    out
}

/// Whether the code at `span` (walked by `walk`) reads or writes something of the render: a
/// local that is not a module's (a prop, a state, a local), a binding (`$x`), or a state it
/// assigns. Its own parameters and locals are its own.
fn reads_render(ck: &CheckResult, span: Span, walk: &mut Walk) -> bool {
    let inside = |s: Span| s.start >= span.start && s.end <= span.end;
    let mut reads = false;
    let mut visit = |_: &str, id| {
        if let Some(NameRes::Local(local)) = ck.names.get(&id) {
            if !module_or_own(ck, *local, &inside) {
                reads = true;
            }
        } else if ck.bindings.contains_key(&id) {
            reads = true;
        }
    };
    walk(&mut visit);
    reads || ck.assigns.keys().any(|s| inside(*s))
}

fn module_or_own(ck: &CheckResult, local: LocalId, inside: &dyn Fn(Span) -> bool) -> bool {
    let info = &ck.locals[local];
    let module = matches!(
        info.kind,
        LocalKind::ModuleFn
            | LocalKind::ModuleConst
            | LocalKind::View
            | LocalKind::Import { .. }
            | LocalKind::Component { .. }
    ) && info.frame == 0;
    module || inside(info.span)
}
