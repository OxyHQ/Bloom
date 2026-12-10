//! Startup loops (ADR 0004 D4, the patch gates' cold start): the functions that run in a loop
//! while the app draws its first frames, which [`crate::lower::Heat::Startup`] marks.
//!
//! The Pixel 8a gate measured why they matter: a patch of `makePost`, which the feed's state
//! initializer calls 500 times, put 500 interpreted calls in the cold start (+5%). A startup loop
//! stays AOT: the patch compiler refuses a patch that changes one (P060).
//!
//! The analysis reads the source, so a body the IR does not cover still counts. It is
//! conservative, by name:
//! - **What runs at startup:** the app target's views (all views, for a package with no app
//!   target), each one's state and `let` initializers, its effects and its body, and what they call,
//!   transitively. A view body's rows are not a startup loop (they are `Heat::Row`, drawn as
//!   they show); its state initializers' and effects' loops are. A closure handed on as an action (an argument labelled `action` or `on…`, a
//!   `Button`'s trailing closure, a modifier `.on…` other than `.onAppear`) runs later, not at
//!   startup.
//! - **What runs in a loop:** a `for` or `while` body, and a closure given to an iterating member
//!   (`map`, `filter`, `forEach`, `reduce`…).
//! - A function is a startup loop if a startup function calls it in a loop, or if a startup loop
//!   calls it. A loop's own iterations stay where they are: a function that loops over a list
//!   pays the VM its loop's arithmetic, not a function call per element.
//!
//! Calls resolve by name: `f(…)` to every function `f`, `x.m(…)` and `x.m` to every member `m`,
//! `V(…)` to the view `V`.

use std::collections::{BTreeMap, BTreeSet};

use bloom_lang::ast::*;

use crate::program::Program;
use crate::walk::{self, Visit};

/// Members that call their closure once per element, right away.
const ITERATING: &[&str] = &[
    "map",
    "compactMap",
    "flatMap",
    "filter",
    "forEach",
    "reduce",
    "sorted",
    "sort",
    "first",
    "firstIndex",
    "last",
    "lastIndex",
    "contains",
    "allSatisfy",
    "min",
    "max",
    "partition",
    "removeAll",
    "updating",
    "drop",
    "prefix",
    "count",
    "any",
    "all",
    "find",
    "findIndex",
];

/// A unit's calls as the source writes them.
#[derive(Default)]
struct Calls {
    /// Each callee's name key (`f`, `$m`, `V`) and whether the call runs in a loop.
    calls: Vec<(String, bool)>,
}

#[derive(Default)]
struct Scan {
    loops: Vec<Span>,
    later: Vec<Span>,
    seen: Vec<(String, Span)>,
}

impl Visit for Scan {
    fn expr(&mut self, e: &Expr, _depth: u32) {
        match &e.kind {
            ExprKind::Call(c) => {
                let (key, member) = match &c.callee.kind {
                    ExprKind::Name(n) => (n.clone(), None),
                    ExprKind::Field(_, m) | ExprKind::OptField(_, m) => {
                        (format!("${}", m.name), Some(m.name.as_str()))
                    }
                    _ => (String::new(), None),
                };
                if !key.is_empty() {
                    self.seen.push((key.clone(), e.span));
                }
                let iterating = member.is_some_and(|m| ITERATING.contains(&m));
                let deferred_call = (member.is_some_and(|m| m.starts_with("on") && m != "onAppear"))
                    || matches!(&c.callee.kind, ExprKind::Name(n) if n == "Button");
                for a in &c.args {
                    if let ExprKind::Closure(cl) = &a.value.kind {
                        let label = a.label.as_ref().map(|l| l.name.as_str()).unwrap_or("");
                        if iterating {
                            self.loops.push(cl.span);
                        } else if label == "action" || (label.starts_with("on") && label != "onAppear") {
                            self.later.push(cl.span);
                        }
                    }
                }
                if let Some(t) = &c.trailing {
                    if iterating {
                        self.loops.push(t.span);
                    } else if deferred_call {
                        self.later.push(t.span);
                    }
                }
            }
            ExprKind::Field(_, m) | ExprKind::OptField(_, m) => {
                self.seen.push((format!("${}", m.name), e.span))
            }
            _ => {}
        }
    }

    fn looped(&mut self, span: Span) {
        self.loops.push(span);
    }
}

fn inside(s: Span, outer: &[Span]) -> bool {
    outer.iter().any(|o| s.start >= o.start && s.start < o.end)
}

fn scan(stmts: &[Stmt], exprs: &[&Expr]) -> Calls {
    let mut v = Scan::default();
    walk::stmts(stmts, 0, &mut v);
    for e in exprs {
        walk::expr(e, 0, &mut v);
    }
    let mut out = Calls::default();
    for (key, span) in &v.seen {
        if inside(*span, &v.later) {
            continue;
        }
        out.calls.push((key.clone(), inside(*span, &v.loops)));
    }
    out
}

/// The symbols of `program`'s functions, views and constants that are startup loops.
pub fn loops(program: &Program) -> BTreeSet<String> {
    let app: Vec<&str> = program
        .manifest
        .targets
        .iter()
        .filter(|t| t.kind == bloom_lang::package::TargetKind::App)
        .map(|t| t.name.as_str())
        .collect();
    let mut units: BTreeMap<String, Calls> = BTreeMap::new();
    // Name key to symbols.
    let mut by_key: BTreeMap<String, Vec<String>> = BTreeMap::new();
    let mut roots: Vec<String> = Vec::new();
    for m in &program.modules {
        if m.native {
            continue;
        }
        for file in &m.files {
            for item in &file.lowered.items {
                let (sym, keys, calls, root) = match &item.kind {
                    ItemKind::Fn(f) => {
                        let sym = crate::lower::symbol(&m.name, &f.name.name);
                        let mut keys = vec![f.name.name.clone()];
                        if let Some((_, member)) = f.name.name.split_once('$') {
                            keys.push(format!("${}", member.split('$').next().unwrap_or(member)));
                        }
                        (sym, keys, scan(&f.body.stmts, &[]), false)
                    }
                    ItemKind::View(v) => {
                        let sym = crate::lower::symbol(&m.name, &format!("{}$body", v.name.name));
                        let mut inits: Vec<&Expr> = Vec::new();
                        let mut effects: Vec<Stmt> = Vec::new();
                        for member in &v.members {
                            match member {
                                Member::State(s) => inits.push(&s.value),
                                Member::Let(l) => inits.push(&l.value),
                                Member::Effect(e) => effects.extend(e.body.stmts.iter().cloned()),
                                _ => {}
                            }
                        }
                        // The body's rows are `Heat::Row`'s (a list's rows are drawn as they show):
                        // what it calls runs at startup, not in a startup loop.
                        let mut calls = scan(&effects, &inits);
                        calls
                            .calls
                            .extend(scan(&v.body.stmts, &[]).calls.into_iter().map(|(k, _)| (k, false)));
                        let root = app.is_empty() || app.contains(&m.name.as_str());
                        (sym, vec![v.name.name.clone()], calls, root)
                    }
                    ItemKind::Const(c) => {
                        let sym = crate::lower::symbol(&m.name, &format!("{}$init", c.name.name));
                        (sym, vec![c.name.name.clone()], scan(&[], &[&c.value]), false)
                    }
                    _ => continue,
                };
                for k in keys {
                    by_key.entry(k).or_default().push(sym.clone());
                }
                if root {
                    roots.push(sym.clone());
                }
                units.insert(sym, calls);
            }
        }
    }
    let resolve = |key: &str| by_key.get(key).cloned().unwrap_or_default();
    // What runs at startup.
    let mut startup: BTreeSet<String> = BTreeSet::new();
    let mut stack = roots;
    while let Some(s) = stack.pop() {
        if !startup.insert(s.clone()) {
            continue;
        }
        if let Some(u) = units.get(&s) {
            for (k, _) in &u.calls {
                stack.extend(resolve(k));
            }
        }
    }
    // Its loops, and what they call.
    let mut hot: BTreeSet<String> = BTreeSet::new();
    let mut stack: Vec<String> = Vec::new();
    for s in &startup {
        let Some(u) = units.get(s) else { continue };
        for (k, looped) in &u.calls {
            if *looped {
                stack.extend(resolve(k));
            }
        }
    }
    while let Some(s) = stack.pop() {
        if !hot.insert(s.clone()) {
            continue;
        }
        if let Some(u) = units.get(&s) {
            for (k, _) in &u.calls {
                stack.extend(resolve(k));
            }
        }
    }
    // A view's body is drawn, not looped: its rows are `Heat::Row`'s.
    hot.retain(|s| !s.ends_with("$body"));
    hot
}
