//! Deprecated modifiers lowered onto what replaces them, before checking, so the checker and every backend (the DOM's, Kotlin's,
//! SwiftUI's) read only the new form and no runtime keeps the old one. Each still compiles, with a warning (B0951) that says what to
//! write instead; the apps move, then it is removed.
//!
//! | Written | Lowered to |
//! |---|---|
//! | `.bottomToolbar(bar, options).replacesBottomBar()`, `(true)` | `.bottomToolbar(bar, options)`: a screen's own bar takes the tabs' place |
//! | `.bottomToolbar(bar, options).replacesBottomBar(false)` | `.bottomToolbar(bar, { …options, tabs: true })` |
//! | `.bottomToolbar(bar, options).replacesBottomBar(v)` | `.bottomToolbar(bar, { …options, tabs: !(v) })` |
//! | `.replacesBottomBar()`, `(true)` with no own bar in the chain | `.bottomToolbar(.hidden)` |
//! | `.replacesBottomBar(false)` with no own bar | nothing |
//! | `.replacesBottomBar(v)` with no own bar | `.bottomToolbar(v ? .hidden : .tabs)` |
//!
//! A bar written as a trailing builder (`.bottomToolbar { … }`) that takes `tabs` is its builder in a `Group`, its options after it.
//!
//! The lowering runs on the parser's tree in both trees a build reads (`lowered` and `lowered_in_place`), in the same order, so the
//! expressions it writes have the same ids in both and the checker's types reach every backend.

use crate::ast::*;
use crate::diagnostic::Diagnostic;

/// Ids for what the lowering writes: from the id of the modifier it replaces (each writes fewer than 16 nodes), past any parser's and
/// the other lowerings' ranges, so every copy of a chain (a view's body and the declaration as written, its `surface`; the checker's
/// tree and a backend's) is written with the same ids, which the checker typed.
struct Ids {
    origin: u32,
    written: u32,
}

impl Ids {
    fn next(&mut self) -> ExprId {
        self.written += 1;
        debug_assert!(self.written < 16, "a lowering writes fewer than 16 nodes");
        ExprId(2_600_000_000u32.wrapping_add(self.origin.wrapping_mul(16)).wrapping_add(self.written))
    }
}

struct Lowering {
    ids: Ids,
    diagnostics: Vec<Diagnostic>,
}

impl Lowering {
    fn expr_of(&mut self, kind: ExprKind, span: Span) -> Expr {
        Expr { id: self.ids.next(), kind, span: crate::codable::synthetic(span) }
    }

    fn member(&mut self, name: &str, span: Span) -> Expr {
        self.expr_of(
            ExprKind::ImplicitMember(Ident { name: name.into(), span: crate::codable::synthetic(span) }),
            span,
        )
    }
}

/// Lowers `file`'s deprecated modifiers in place; returns their warnings.
pub fn lower(file: &mut File) -> Vec<Diagnostic> {
    let mut lowering = Lowering { ids: Ids { origin: 0, written: 0 }, diagnostics: Vec::new() };
    for item in &mut file.items {
        lowering.item(item);
    }
    lowering.diagnostics
}

impl Lowering {
    fn item(&mut self, item: &mut Item) {
        match &mut item.kind {
            ItemKind::Fn(f) => self.stmts(&mut f.body.stmts),
            ItemKind::Const(c) => self.expr(&mut c.value),
            ItemKind::View(v) => {
                for member in &mut v.members {
                    match member {
                        Member::State(s) => self.expr(&mut s.value),
                        Member::Let(l) => self.expr(&mut l.value),
                        Member::Fn(f) => self.stmts(&mut f.body.stmts),
                        Member::Effect(e) => self.stmts(&mut e.body.stmts),
                        Member::Equal(e) => self.stmts(&mut e.body.stmts),
                    }
                }
                self.stmts(&mut v.body.stmts);
                // The declaration as written (a backend prints the view from it): lowered the same, with the same ids.
                if let Some(surface) = v.surface.as_deref_mut() {
                    self.members(&mut surface.members);
                }
            }
            ItemKind::Struct(s) => {
                if let Some(body) = s.surface.as_deref_mut() {
                    self.members(&mut body.members);
                }
            }
            ItemKind::Class(c) => self.members(&mut c.body.members),
            ItemKind::Extension(e) => self.members(&mut e.body.members),
            ItemKind::Enum(e) => self.members(&mut e.members),
            _ => {}
        }
    }

    fn members(&mut self, members: &mut [TypeMember]) {
        for member in members {
            match &mut member.kind {
                TypeMemberKind::Stored { value: Some(value), .. } => self.expr(value),
                TypeMemberKind::Computed { body, .. } | TypeMemberKind::Subscript { body, .. } => {
                    self.stmts(&mut body.stmts)
                }
                TypeMemberKind::Func(f) => self.stmts(&mut f.body.stmts),
                TypeMemberKind::Let(l) => self.expr(&mut l.value),
                TypeMemberKind::Type(item) => self.item(item),
                TypeMemberKind::Stored { value: None, .. } => {}
            }
        }
    }

    fn stmts(&mut self, stmts: &mut [Stmt]) {
        for s in stmts {
            match &mut s.kind {
                StmtKind::Let(x) => self.expr(&mut x.value),
                StmtKind::Var(x) => self.expr(&mut x.value),
                StmtKind::Assign(x) => self.expr(&mut x.value),
                StmtKind::Return(Some(x)) | StmtKind::Expr(x) | StmtKind::Throw(x) => self.expr(x),
                StmtKind::Func(func) => self.stmts(&mut func.body.stmts),
                StmtKind::Defer(b) => self.stmts(&mut b.stmts),
                StmtKind::While(w) => {
                    w.cond.exprs_mut().for_each(|e| self.expr(e));
                    self.stmts(&mut w.body.stmts);
                }
                StmtKind::For(f) => {
                    self.expr(&mut f.iter);
                    self.stmts(&mut f.body.stmts);
                }
                StmtKind::Guard(g) => {
                    g.cond.exprs_mut().for_each(|e| self.expr(e));
                    self.stmts(&mut g.otherwise.stmts);
                }
                StmtKind::Do(d) => {
                    self.stmts(&mut d.body.stmts);
                    for catch in &mut d.catches {
                        self.stmts(&mut catch.body.stmts);
                    }
                }
                StmtKind::Return(None)
                | StmtKind::Deferred(_)
                | StmtKind::Break(_)
                | StmtKind::Continue(_)
                | StmtKind::Fallthrough => {}
            }
        }
    }

    fn expr(&mut self, e: &mut Expr) {
        if chain_names(e).any(|name| name == "replacesBottomBar") {
            self.replaces_bottom_bar(e);
        }
        match &mut e.kind {
            ExprKind::Call(c) => {
                self.expr(&mut c.callee);
                for a in &mut c.args {
                    self.expr(&mut a.value);
                }
                if let Some(closure) = &mut c.trailing {
                    self.stmts(&mut closure.body);
                }
            }
            ExprKind::Closure(closure) => self.stmts(&mut closure.body),
            ExprKind::Await(x)
            | ExprKind::Try(x)
            | ExprKind::Force(x)
            | ExprKind::Paren(x)
            | ExprKind::Spread(x)
            | ExprKind::Unary(_, x)
            | ExprKind::Throwing(_, x)
            | ExprKind::Field(x, _)
            | ExprKind::OptField(x, _)
            | ExprKind::InOut(x)
            | ExprKind::Is(x, _)
            | ExprKind::CastAs(x, ..) => self.expr(x),
            ExprKind::PartialRange { lo, hi, .. } => {
                [lo, hi].into_iter().flatten().for_each(|e| self.expr(e))
            }
            ExprKind::Binary(_, a, b)
            | ExprKind::Index(a, b)
            | ExprKind::OptIndex(a, b)
            | ExprKind::KeyPathIndex(a, b) => {
                self.expr(a);
                self.expr(b);
            }
            ExprKind::Ternary(a, b, c) => {
                self.expr(a);
                self.expr(b);
                self.expr(c);
            }
            ExprKind::List(xs) | ExprKind::Tuple(xs, _) => xs.iter_mut().for_each(|x| self.expr(x)),
            ExprKind::Map(pairs) => {
                for (k, v) in pairs {
                    self.expr(k);
                    self.expr(v);
                }
            }
            ExprKind::Record(entries) => {
                for entry in entries {
                    match entry {
                        RecordEntry::Field { value, .. } | RecordEntry::Spread(value) => self.expr(value),
                    }
                }
            }
            ExprKind::If(i) => {
                i.cond.exprs_mut().for_each(|x| self.expr(x));
                self.stmts(&mut i.then.stmts);
                match i.otherwise.as_deref_mut() {
                    Some(Else::If(x)) => self.expr(x),
                    Some(Else::Block(b)) => self.stmts(&mut b.stmts),
                    None => {}
                }
            }
            ExprKind::Match(m) => {
                self.expr(&mut m.scrutinee);
                for arm in &mut m.arms {
                    match &mut arm.body {
                        ArmBody::Expr(x) => self.expr(x),
                        ArmBody::Block(b) => self.stmts(&mut b.stmts),
                    }
                }
            }
            ExprKind::Task(b) => self.stmts(&mut b.stmts),
            _ => {}
        }
    }

    /// `e`, a chain holding `.replacesBottomBar(…)`, with each written as the table at the top of this file says.
    fn replaces_bottom_bar(&mut self, e: &mut Expr) {
        let placeholder = Expr { id: ExprId(u32::MAX), kind: ExprKind::Error, span: e.span };
        let (base, mut links) = unchain(std::mem::replace(e, placeholder));
        // Innermost first, as the chain applies them.
        links.reverse();
        let mut index = 0;
        while index < links.len() {
            if link_name(&links[index]) != "replacesBottomBar" {
                index += 1;
                continue;
            }
            let link = links.remove(index);
            self.ids = Ids { origin: link.id.0, written: 0 };
            let name_span = match &link_call(&link).callee.kind {
                ExprKind::Field(_, name) => name.span,
                _ => link.span,
            };
            let value = link_call(&link).args.first().map(|a| a.value.clone());
            let literal = match value.as_ref().map(|v| &v.kind) {
                None => Some(true),
                Some(ExprKind::Bool(b)) => Some(*b),
                _ => None,
            };
            let own =
                links.iter().position(|link| link_name(link) == "bottomToolbar" && own_bar(link_call(link)));
            let help = match (own, literal) {
                (Some(_), Some(true)) => {
                    "remove it: a screen's own bar (`.bottomToolbar(view, options)`) takes the tabs' place"
                }
                (Some(_), Some(false)) => {
                    "write `tabs: true` in `.bottomToolbar`'s options: the tabs stay under the screen's own bar"
                }
                (Some(_), None) => {
                    "write `tabs: !(…)` in `.bottomToolbar`'s options: the tabs stay under the bar while it is true"
                }
                (None, Some(true)) => {
                    "write `.bottomToolbar(.hidden)`: the app's toolbar goes while the screen is in front"
                }
                (None, Some(false)) => "remove it: it asks nothing of the app's toolbar",
                (None, None) => "write `.bottomToolbar(v ? .hidden : .tabs)`",
            };
            // Once for the chain, though its view's body and the declaration as written both hold it.
            if !self.diagnostics.iter().any(|d| d.span == name_span) {
                self.diagnostics.push(
                Diagnostic::warning(
                    "B0951",
                    name_span,
                    "`.replacesBottomBar` is deprecated: the screen says what it asks of the app's bottom toolbar",
                )
                .label("deprecated")
                .help(help)
                .docs("https://github.com/OxyHQ/Bloom/blob/main/docs/toolbar-contract.md#10-the-bottom-toolbars-modes-one-island-that-morphs".to_string()),
            );
            }
            match (own, literal) {
                (Some(_), Some(true)) | (None, Some(false)) => {}
                (Some(at), _) => {
                    let tabs = match value {
                        Some(v) if literal.is_none() => {
                            let span = v.span;
                            let inner = self.expr_of(ExprKind::Paren(Box::new(v)), span);
                            self.expr_of(ExprKind::Unary(UnaryOp::Not, Box::new(inner)), span)
                        }
                        _ => self.expr_of(ExprKind::Bool(true), name_span),
                    };
                    self.keep_tabs(&mut links[at], tabs, name_span);
                }
                (None, _) => {
                    let mode = match value {
                        Some(v) if literal.is_none() => {
                            let span = v.span;
                            let hidden = self.member("hidden", span);
                            let tabs = self.member("tabs", span);
                            self.expr_of(
                                ExprKind::Ternary(Box::new(v), Box::new(hidden), Box::new(tabs)),
                                span,
                            )
                        }
                        _ => self.member("hidden", name_span),
                    };
                    let mut link = link;
                    let span = crate::codable::synthetic(name_span);
                    let call = link_call_mut(&mut link);
                    if let ExprKind::Field(_, name) = &mut call.callee.kind {
                        *name = Ident { name: "bottomToolbar".into(), span };
                    }
                    call.args = vec![Arg { label: None, spread: false, value: mode, span }];
                    call.parens = true;
                    call.trailing = None;
                    links.insert(index, link);
                    index += 1;
                }
            }
        }
        links.reverse();
        *e = rechain(base, links);
    }

    /// `tabs` in the own bar's options (`link`, a `.bottomToolbar(view, options)`): added to a written record, spread after options
    /// that are a value, written as the options of a bar that has none; a builder bar's view is its builder in a `Group`.
    fn keep_tabs(&mut self, link: &mut Expr, tabs: Expr, span: Span) {
        let synthetic = crate::codable::synthetic(span);
        let field = RecordEntry::Field { key: Ident { name: "tabs".into(), span: synthetic }, value: tabs };
        let call = link_call_mut(link);
        if call.args.is_empty()
            && let Some(builder) = call.trailing.take()
        {
            let group_span = builder.span;
            let callee = Expr { id: self.ids.next(), kind: ExprKind::Name("Group".into()), span: synthetic };
            let group = Call {
                callee: Box::new(callee),
                args: Vec::new(),
                parens: false,
                trailing: Some(builder),
                optional: false,
            };
            let view = self.expr_of(ExprKind::Call(group), group_span);
            call.args.push(Arg { label: None, spread: false, value: view, span: synthetic });
        }
        match call.args.get_mut(1) {
            Some(Arg { value: Expr { kind: ExprKind::Record(entries), .. }, .. }) => {
                entries.retain(|e| !matches!(e, RecordEntry::Field { key, .. } if key.name == "tabs"));
                entries.push(field);
            }
            Some(arg) => {
                let given = std::mem::replace(
                    &mut arg.value,
                    Expr { id: ExprId(u32::MAX), kind: ExprKind::Error, span },
                );
                arg.value = Expr {
                    id: self.ids.next(),
                    kind: ExprKind::Record(vec![RecordEntry::Spread(given), field]),
                    span: synthetic,
                };
            }
            None => {
                let record = self.expr_of(ExprKind::Record(vec![field]), span);
                call.args.push(Arg { label: None, spread: false, value: record, span: synthetic });
            }
        }
    }
}

/// The names of the modifiers of the chain `e` is, outermost first.
fn chain_names(mut e: &Expr) -> impl Iterator<Item = &str> {
    let mut names = Vec::new();
    while let ExprKind::Call(c) = &e.kind
        && let ExprKind::Field(receiver, name) = &c.callee.kind
    {
        names.push(name.name.as_str());
        e = receiver;
    }
    names.into_iter()
}

/// `e` taken apart: its base (what the first modifier is called on) and its modifier calls, outermost first, each its receiver left
/// empty for `rechain`.
fn unchain(mut e: Expr) -> (Expr, Vec<Expr>) {
    let mut links = Vec::new();
    while let ExprKind::Call(c) = &mut e.kind
        && let ExprKind::Field(receiver, _) = &mut c.callee.kind
    {
        let empty = Expr { id: ExprId(u32::MAX), kind: ExprKind::Error, span: receiver.span };
        let inner = std::mem::replace(&mut **receiver, empty);
        links.push(e);
        e = inner;
    }
    (e, links)
}

/// The chain built again: `links` (outermost first) over `base`.
fn rechain(base: Expr, links: Vec<Expr>) -> Expr {
    links.into_iter().rev().fold(base, |inner, mut link| {
        if let ExprKind::Field(receiver, _) = &mut link_call_mut(&mut link).callee.kind {
            **receiver = inner;
        }
        link
    })
}

fn link_call(link: &Expr) -> &Call {
    match &link.kind {
        ExprKind::Call(c) => c,
        _ => unreachable!("a link is a modifier call"),
    }
}

fn link_call_mut(link: &mut Expr) -> &mut Call {
    match &mut link.kind {
        ExprKind::Call(c) => c,
        _ => unreachable!("a link is a modifier call"),
    }
}

fn link_name(link: &Expr) -> &str {
    match &link_call(link).callee.kind {
        ExprKind::Field(_, name) => &name.name,
        _ => "",
    }
}

/// Whether a `.bottomToolbar` call is the screen's own bar (a view, a builder, a view and its options), not a mode (`.hidden`,
/// `.reply(…)`, a choice of them): what the parser's tree says, before any type is known.
fn own_bar(call: &Call) -> bool {
    match call.args.as_slice() {
        [] => call.trailing.is_some(),
        [one] => !mode_shaped(&one.value),
        _ => true,
    }
}

/// A member written alone (`.hidden`, `.reply(…).onSubmit { … }`) or a choice of them: a `BottomToolbarMode`.
fn mode_shaped(e: &Expr) -> bool {
    match &e.kind {
        ExprKind::ImplicitMember(_) => true,
        ExprKind::Name(name) => name == "BottomToolbarMode",
        ExprKind::Paren(inner) | ExprKind::Field(inner, _) => mode_shaped(inner),
        ExprKind::Call(c) => mode_shaped(&c.callee),
        ExprKind::Ternary(_, a, b) => mode_shaped(a) || mode_shaped(b),
        _ => false,
    }
}

/// The standard library's names what this lowering wrote reads (`BottomToolbarMode` and its `.hidden`, `.tabs`), for the module's
/// imports: no word of the file names them. Found in the tree as the members it wrote (their spans synthetic) in a `.bottomToolbar(…)`.
pub fn implied(file: &File) -> Vec<String> {
    let mut members = std::collections::BTreeSet::new();
    crate::analysis::walk_file(file, &mut |node| {
        let crate::analysis::Node::Expr(e) = node else { return };
        let ExprKind::Call(c) = &e.kind else { return };
        if !matches!(&c.callee.kind, ExprKind::Field(_, name) if name.name == "bottomToolbar") {
            return;
        }
        for arg in &c.args {
            written_members(&arg.value, &mut members);
        }
    });
    if members.is_empty() {
        return Vec::new();
    }
    std::iter::once("BottomToolbarMode".to_string())
        .chain(members.into_iter().map(|m| format!("BottomToolbarMode$$get${m}")))
        .collect()
}

/// The members this lowering wrote in `e` (`.hidden`, `v ? .hidden : .tabs`).
fn written_members(e: &Expr, out: &mut std::collections::BTreeSet<String>) {
    match &e.kind {
        ExprKind::ImplicitMember(name) if crate::codable::is_synthetic(e.span) => {
            out.insert(name.name.clone());
        }
        ExprKind::Ternary(_, a, b) if crate::codable::is_synthetic(e.span) => {
            written_members(a, out);
            written_members(b, out);
        }
        _ => {}
    }
}
