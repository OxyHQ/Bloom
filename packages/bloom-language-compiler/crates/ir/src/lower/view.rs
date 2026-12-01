//! Views' bodies: nodes, modifier chains, embedded views, effects (docs/bloom-ir.mdx, "Views").
//!
//! A body is a builder whose register 0 is its view frame (its props and the AOT entry's state
//! cells). A node is drawn by `NODE`, its modifiers built first into a chain (`MODS`, `MOD`) that
//! the node takes, as Compose takes a `Modifier`. Every `NODE`, `VIEW` and `MOD` has a site of its
//! own, the key of the UI group the VM opens for it.

use bloom_lang::ast::*;
use bloom_lang::backend::{CallRes, LocalKind};

use super::{Fx, Lower, Slot, with_labels};
use crate::ir::ImportKind;
use crate::ir::*;
use crate::lower::Heat;

/// Nodes whose content closures are rows: bound for each row as a list scrolls.
pub fn is_row_node(name: &str) -> bool {
    matches!(name, "ForEach" | "LazyVStack" | "LazyHStack" | "LazyVGrid" | "LazyHGrid")
        || ["List", "Grid", "Feed", "Table", "Carousel"].iter().any(|w| name.contains(w))
}

/// Modifiers whose closures run every frame while a gesture, a scroll or an animation runs.
pub const FRAME_MODIFIERS: &[&str] = &[
    "drag",
    "dragTranslation",
    "onDragChange",
    "onDragOver",
    "onDragEnter",
    "onDragLeave",
    "swipe",
    "pinch",
    "scrollLinked",
    "scrollY",
    "screenScroll",
    "documentScroll",
    "keyframes",
    "animation",
    "matchedGeometry",
    "onScrollGeometryChange",
    "visualEffect",
];

/// Nodes whose content runs every frame.
pub const FRAME_NODES: &[&str] = &["Canvas", "TimelineView"];

impl<'a, 'p> Lower<'a, 'p> {
    pub(super) fn view(&mut self, v: &ViewDecl) {
        if !v.generics.is_empty() {
            return self.no(v.span, "a generic view");
        }
        let flags = flags::VIEW | flags::BUILDER;
        let index = self.b.declare(&self.sym.clone(), flags, 1, 0);
        let mut fx = Fx::new(flags, None);
        let frame = fx.fb.reg(Kind::R);
        fx.frame = Some(frame);
        // The view's members, by their locals: derived `let`s are computed each render, handlers
        // are closures over the frame.
        // The checker keys a view's locals by its item's index.
        let members =
            self.file.checked.views.get(&self.at.item).map(|i| i.members.clone()).unwrap_or_default();
        for (mi, m) in v.members.iter().enumerate() {
            let locals = members.get(mi).cloned().unwrap_or_default();
            match m {
                Member::State(st) if st.attr == StateAttr::Env => {
                    // `@Environment(\.session)`: the environment's value for the key, each render.
                    let key = match &st.value.kind {
                        ExprKind::KeyPath { path, .. } => path.last().map(|p| p.name.clone()),
                        ExprKind::Name(n) => Some(n.clone()),
                        _ => None,
                    };
                    let Some(key) = key else {
                        self.no(st.span, "this environment member");
                        continue;
                    };
                    let r = self.env(&mut fx, &key);
                    if let Some(local) = locals.first() {
                        fx.members.insert(*local, Slot::Reg(r));
                    }
                }
                Member::State(_) => {}
                Member::Equal(_) => {}
                Member::Let(l) if matches!(&l.pattern.kind, PatternKind::Bind(n) if n.name.starts_with("bloom$")) =>
                {
                    // A member the compiler adds (`bloom$locale`): the environment's value.
                    let PatternKind::Bind(n) = &l.pattern.kind else { unreachable!() };
                    let r = self.env(&mut fx, n.name.trim_start_matches("bloom$"));
                    if let Some(local) = locals.first() {
                        fx.members.insert(*local, Slot::Reg(r));
                    }
                }
                Member::Let(l) => {
                    let r = self.expr(&mut fx, &l.value);
                    // A hook member (`@Query`, `let q = useKeyedQuery(…)`): its native keeps state
                    // across renders, so it is called in a UI group of its own site.
                    let hook = locals.iter().any(|x| {
                        matches!(self.file.checked.locals.get(*x).map(|l| &l.kind), Some(LocalKind::Hook))
                    });
                    if hook {
                        self.as_hook(&mut fx, r);
                    }
                    match (&l.pattern.kind, locals.as_slice()) {
                        (PatternKind::Bind(_), [local]) => {
                            fx.members.insert(*local, Slot::Reg(r));
                        }
                        _ => self.no(l.span, "a view member that takes a value apart"),
                    }
                }
                Member::Fn(f) => {
                    let params: Vec<(Option<usize>, String)> = {
                        let ps = self.file.checked.fn_params.get(&f.span).cloned().unwrap_or_default();
                        f.params
                            .iter()
                            .enumerate()
                            .map(|(i, p)| (ps.get(i).copied(), p.name.name.clone()))
                            .collect()
                    };
                    let mut fl = flags::LOCAL;
                    if f.is_async {
                        fl |= flags::ASYNC;
                    }
                    if f.throws.is_some() {
                        fl |= flags::THROWS;
                    }
                    let ret = f.ret.as_ref().map(|_| Kind::R);
                    let r =
                        self.closure_with_heat(&mut fx, &params, &f.body.stmts, fl, ret, f.span, Heat::Cold);
                    if let Some(local) = locals.first() {
                        fx.members.insert(*local, Slot::Reg(r));
                    }
                }
                Member::Effect(e) => self.no(e.span, "a 0.x `effect` member"),
            }
        }
        // The body as the native backends compile it: its nodes as written (the checker's tree
        // has BloomUI's SwiftUI forms rewritten, `List` as a `ScrollView` of a `VStack`).
        let body = self
            .file
            .native
            .items
            .iter()
            .find_map(|i| match &i.kind {
                ItemKind::View(n) if n.name.name == v.name.name => Some(&n.body.stmts),
                _ => None,
            })
            .unwrap_or(&v.body.stmts);
        self.body(&mut fx, body, false);
        self.finish(fx, index);
    }

    /// A BloomUI node written as SwiftUI writes it (`List(xs) { x in … }`), which the checker
    /// saw rewritten to the language's own nodes: drawn as written, by its name, as the native
    /// backends draw it.
    pub(super) fn written_node(&self, e: &Expr) -> Option<String> {
        let ExprKind::Call(call) = &e.kind else { return None };
        if !matches!(call.callee.kind, ExprKind::Name(_)) {
            return None;
        }
        // The checker records each form it rewrote by its written id (`CheckResult::ui_forms`).
        let form = self.file.checked.ui_forms.get(&e.id)?;
        form.written.starts_with(|c: char| c.is_ascii_uppercase()).then(|| form.written.clone())
    }

    /// Whether `e` is a written form, or a chain of modifiers over one.
    fn over_written(&self, e: &Expr) -> bool {
        let mut at = e;
        loop {
            if self.written_node(at).is_some() {
                return true;
            }
            match &at.kind {
                ExprKind::Call(c) => match &c.callee.kind {
                    ExprKind::Field(inner, _) => at = inner,
                    _ => return false,
                },
                ExprKind::Paren(x) => at = x,
                _ => return false,
            }
        }
    }

    /// A written modifier form (`.lineLimit(n)`, `.refreshable { … }`): the language's name for
    /// it (`lines`), or the written one.
    fn written_modifier(&self, e: &Expr) -> Option<String> {
        // Modifier forms are written with their dot (`.lineLimit`, `.refreshable`).
        let form = self.file.checked.ui_forms.get(&e.id)?;
        let written = form.written.strip_prefix('.')?;
        Some(match &form.detail {
            Some(d) if !d.starts_with("__") => d.clone(),
            _ => written.to_string(),
        })
    }

    /// A node, a modifier chain over a view, an embedded view: drawn, its value the result.
    pub(super) fn ui(&mut self, fx: &mut Fx, e: &Expr) -> u32 {
        // Peel the modifiers: `Text(x).padding(4).background(.red)` is the node, then two modifiers.
        let mut mods: Vec<(&Expr, &Call, String)> = Vec::new();
        let mut root = e;
        loop {
            let written = self.written_modifier(root);
            match (&root.kind, self.file.checked.calls.get(&root.id)) {
                (ExprKind::Call(call), _)
                    if written.is_some() && matches!(call.callee.kind, ExprKind::Field(..)) =>
                {
                    let ExprKind::Field(inner, _) = &call.callee.kind else { break };
                    mods.push((root, call, written.expect("checked")));
                    root = inner;
                }
                (
                    ExprKind::Call(call),
                    Some(CallRes::Modifier { .. } | CallRes::Task | CallRes::OnChange(_)),
                ) => {
                    let ExprKind::Field(inner, name) = &call.callee.kind else { break };
                    mods.push((root, call, name.name.clone()));
                    root = inner;
                }
                // A modifier a written form's rewrite folded into it (`Toggle(…).description(d)`):
                // unresolved on its own, applied by its written name.
                (ExprKind::Call(call), None) if matches!(&call.callee.kind, ExprKind::Field(inner, _) if self.over_written(inner)) =>
                {
                    let ExprKind::Field(inner, name) = &call.callee.kind else { break };
                    mods.push((root, call, name.name.clone()));
                    root = inner;
                }
                (ExprKind::Paren(inner), _) => root = inner,
                _ => break,
            }
        }
        mods.reverse();
        let chain = fx.fb.reg(Kind::R);
        fx.fb.emit(op::MODS, &[chain]);
        for (_me, call, name) in &mods {
            let heat = if FRAME_MODIFIERS.contains(&name.as_str()) { Heat::Frame } else { Heat::Cold };
            let (args, labels) = self.ui_args(fx, call, heat, heat, None);
            let sym = with_labels(
                &format!("ui.mod.{name}"),
                &labels.iter().map(|l| l.as_deref()).collect::<Vec<_>>(),
            );
            let n = self.native(fx, &sym, &args, Some(Kind::R));
            let first = if args.is_empty() { 0 } else { self.range(fx, &args, None) };
            let site = fx.site();
            fx.fb.emit(op::MOD, &[chain, chain, site, n, first, args.len() as u32]);
        }
        let out = fx.fb.reg(Kind::R);
        let written = self.written_node(root);
        let resolved = match &written {
            Some(_) => Some(CallRes::Node("")),
            None => self.file.checked.calls.get(&root.id).cloned(),
        };
        match (&root.kind, resolved) {
            (ExprKind::Call(call), Some(CallRes::Node(resolved_name))) => {
                let name: &str = written.as_deref().unwrap_or(resolved_name);
                let content_heat = if is_row_node(name) {
                    Heat::Row
                } else if FRAME_NODES.contains(&name) {
                    Heat::Frame
                } else {
                    Heat::Render
                };
                let (args, labels) = self.ui_args(
                    fx,
                    call,
                    content_heat,
                    if is_row_node(name) { Heat::Row } else { Heat::Cold },
                    written.as_deref(),
                );
                let sym = with_labels(
                    &format!("ui.node.{name}"),
                    &labels.iter().map(|l| l.as_deref()).collect::<Vec<_>>(),
                );
                let n = self.native(fx, &sym, &args, Some(Kind::R));
                let first = if args.is_empty() { 0 } else { self.range(fx, &args, None) };
                let site = fx.site();
                fx.fb.emit(op::NODE, &[out, site, n, chain, first, args.len() as u32]);
            }
            (ExprKind::Call(call), Some(CallRes::View { params, trailing, witnesses })) => {
                if !witnesses.is_empty() {
                    self.no(root.span, "a generic view's witnesses");
                    return out;
                }
                let ExprKind::Name(name) = &call.callee.kind else {
                    self.no(root.span, "this view's name");
                    return out;
                };
                let Some(imp) = self.view_import(name) else {
                    self.no(root.span, format!("the view `{name}`"));
                    return out;
                };
                let sym = self.b.m.string(self.b.m.imports[imp as usize].symbol).to_string();
                self.note_hot(fx, &sym);
                let props = self.view_props(fx, root, call, &params, trailing.as_deref(), name);
                let first = if props.is_empty() { 0 } else { self.range(fx, &props, None) };
                let site = fx.site();
                fx.fb.emit(op::VIEW, &[out, site, imp, chain, first, props.len() as u32]);
            }
            (ExprKind::Call(_), None) => {
                self.no(root.span, "this call in a view's body");
                return out;
            }
            _ => {
                // A view value (a prop, a local, a `ViewModifier`'s content) with modifiers.
                let v = self.expr(fx, root);
                if mods.is_empty() {
                    return v;
                }
                let n = self.native(fx, "ui.modified(_:_:)", &[v, chain], Some(Kind::R));
                let first = self.range(fx, &[v, chain], None);
                fx.fb.emit(op::NATIVE, &[out, n, first, 2]);
            }
        }
        out
    }

    /// A node's or modifier's arguments in written order, its trailing closure last, and their
    /// labels: closures become local functions (a builder's at `content`, the rest at `action`).
    fn ui_args(
        &mut self,
        fx: &mut Fx,
        call: &Call,
        content: Heat,
        action: Heat,
        written: Option<&str>,
    ) -> (Vec<u32>, Vec<Option<String>>) {
        let mut args = Vec::new();
        let mut labels = Vec::new();
        // A written form's content closures are builders by their role (the checker typed the
        // rewritten form): its trailing closure, but a `Button` with a `label:`'s, which is its
        // action; and a `label:` or `content:` closure.
        let label_arg = call.args.iter().any(|a| a.label.as_ref().is_some_and(|l| l.name == "label"));
        let trailing_is_content = written.is_some() && !(written == Some("Button") && label_arg);
        for a in &call.args {
            labels.push(a.label.as_ref().map(|l| l.name.clone()));
            let v = match &a.value.kind {
                ExprKind::Closure(c) => {
                    let by_role = written.is_some()
                        && a.label.as_ref().is_some_and(|l| l.name == "label" || l.name == "content");
                    let builder =
                        self.file.checked.closures.get(&c.span).is_some_and(|i| i.builder) || by_role;
                    self.builder_next = by_role;
                    self.closure(fx, &a.value, c, if builder { content } else { action })
                }
                _ => self.expr(fx, &a.value),
            };
            args.push(v);
        }
        if let Some(t) = &call.trailing {
            labels.push(None);
            let builder = self.file.checked.closures.get(&t.span).is_some_and(|i| i.builder)
                || self.file.checked.row_closures.contains_key(&t.span)
                || trailing_is_content;
            self.builder_next = trailing_is_content;
            let ce = Expr { id: ExprId(u32::MAX - 1), kind: ExprKind::Closure((**t).clone()), span: t.span };
            let v = self.closure(fx, &ce, t, if builder { content } else { action });
            args.push(v);
        }
        (args, labels)
    }

    /// Turns the `NATIVE` that made `r` into a `HOOK` with a site of its own.
    fn as_hook(&mut self, fx: &mut Fx, r: u32) {
        let site = fx.site();
        let n = fx.fb.code.len();
        if let Some(i) =
            fx.fb.code[n.saturating_sub(2)..].iter_mut().rev().find(|i| i.op == op::NATIVE && i.args[0] == r)
        {
            let (d, native, first, count) = (i.args[0], i.args[1], i.args[2], i.args[3]);
            *i = Instr::new(op::HOOK, &[d, site, native, first, count]);
        }
    }

    /// An embedded view's props in its declaration's order, a default where the call gives none.
    fn view_props(
        &mut self,
        fx: &mut Fx,
        e: &Expr,
        call: &Call,
        params: &[String],
        trailing: Option<&str>,
        name: &str,
    ) -> Vec<u32> {
        let decl =
            self.ix.resolve(&self.ix.views, name, &self.module, self.file).map(|r| (self.ix.item(r), r));
        let mut out = Vec::new();
        for (i, p) in params.iter().enumerate() {
            let given = call
                .args
                .iter()
                .find(|a| a.label.as_ref().is_some_and(|l| &l.name == p))
                .map(|a| a.value.clone())
                .or_else(|| call.args.get(i).filter(|a| a.label.is_none()).map(|a| a.value.clone()))
                .or_else(|| {
                    (trailing == Some(p.as_str())).then_some(call.trailing.as_ref()).flatten().map(|t| Expr {
                        id: ExprId(u32::MAX - 1),
                        kind: ExprKind::Closure((**t).clone()),
                        span: t.span,
                    })
                });
            let v = match given {
                Some(x) => match &x.kind {
                    ExprKind::Closure(c) => self.closure(fx, &x, c, Heat::Cold),
                    _ => self.expr(fx, &x),
                },
                None => {
                    let default = decl.and_then(|(item, _)| match &item.kind {
                        ItemKind::View(vd) => vd
                            .params
                            .iter()
                            .flatten()
                            .find(|q| &q.name.name == p)
                            .and_then(|q| q.default.clone()),
                        _ => None,
                    });
                    match (default, decl) {
                        (Some(d), Some((_, r))) => {
                            let other = self.ix.file(r);
                            if std::ptr::eq(other, self.file) {
                                self.expr(fx, &d)
                            } else {
                                self.no(
                                    e.span,
                                    format!("the default of `{name}`'s prop `{p}` from another file"),
                                );
                                fx.fb.reg(Kind::R)
                            }
                        }
                        _ => {
                            let r = fx.fb.reg(Kind::R);
                            fx.fb.emit(op::NONE, &[r]);
                            r
                        }
                    }
                }
            };
            out.push(v);
        }
        out
    }

    /// The environment's value for `key`: the app's `EnvironmentKey` constant of that name, or the
    /// runtime's own (`locale`, `colorScheme`).
    fn env(&mut self, fx: &mut Fx, key: &str) -> u32 {
        let sym = match self.ix.resolve(&self.ix.consts, key, &self.module, self.file) {
            Some(r) => crate::lower::symbol(self.ix.module_name(r), key),
            None => format!("ui.env.{key}"),
        };
        let i = self.b.import(ImportKind::Env, &sym, crate::builder::hash8("env"));
        let r = fx.fb.reg(Kind::R);
        fx.fb.emit(op::ENV, &[r, i]);
        r
    }
}
