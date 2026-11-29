//! Deferred initialization (Swift's): `let label: String` with no value is assigned later, before
//! it is read, on every path, and a `let` exactly once (a `var` any number of times).
//!
//! The statements after the declaration, in order, are its paths: an `if`'s branches and a
//! `switch`'s arms each start from what was assigned before them, and after them the name is
//! assigned when every branch that goes on assigned it; a loop's body may run no times (and a
//! `let` assigned in one would be assigned twice); a `do`'s catches start from before the `do`.
//! `return`, `throw`, `break` and `continue` end a path. A closure that reads the name reads it
//! where it is made, and one never assigns a `let`.

use crate::ast::*;
use crate::diagnostic::Diagnostic;

use super::Checker;

/// What a path knows of the name: assigned on every path to here, or on some.
#[derive(Debug, Clone, Copy, Default, PartialEq)]
struct State {
    surely: bool,
    maybe: bool,
}

struct Flow<'a> {
    name: &'a str,
    mutable: bool,
    /// Inside a loop's body: a `let` assigned here could be assigned on each turn.
    looping: usize,
    /// For each `do` being followed, innermost last: the states its body may throw from (before a
    /// `try`'s statement takes effect, or at a `throw`), where its catches start.
    throwing: Vec<Vec<State>>,
    errors: Vec<Diagnostic>,
}

impl Flow<'_> {
    /// `stmts` from `state`: the state at their end, or `None` when no path reaches it.
    fn block(&mut self, stmts: &[Stmt], mut state: State) -> Option<State> {
        for stmt in stmts {
            if self.declares(stmt) {
                // A name of its own from here (a shadow): this block's rest is not ours.
                return Some(state);
            }
            if !self.stmt(stmt, &mut state) {
                return None;
            }
        }
        Some(state)
    }

    fn declares(&self, stmt: &Stmt) -> bool {
        match &stmt.kind {
            StmtKind::Var(v) => v.name.name == self.name,
            StmtKind::Deferred(d) => d.name.name == self.name,
            StmtKind::Let(l) => {
                let mut found = false;
                bound_names(&l.pattern, &mut |n| found |= n == self.name);
                found
            }
            _ => false,
        }
    }

    /// Whether the path goes on after `stmt`.
    fn stmt(&mut self, stmt: &Stmt, state: &mut State) -> bool {
        // `x = try load()`: a throw leaves before the statement assigns, from the state before it.
        if throws_here(stmt)
            && let Some(points) = self.throwing.last_mut()
        {
            points.push(*state);
        }
        match &stmt.kind {
            StmtKind::Let(l) => self.reads(&l.value, *state),
            StmtKind::Var(v) => self.reads(&v.value, *state),
            StmtKind::Deferred(_) | StmtKind::Func(_) | StmtKind::Defer(_) => {}
            StmtKind::Assign(a) => {
                self.reads(&a.value, *state);
                match &a.target.kind {
                    ExprKind::Name(n) if n == self.name => {
                        if a.op != AssignOp::Set {
                            self.reads(&a.target, *state);
                        } else {
                            self.assign(a.target.span, *state);
                        }
                        state.surely = true;
                        state.maybe = true;
                    }
                    _ => self.reads(&a.target, *state),
                }
            }
            StmtKind::Expr(e) => return self.expr_stmt(e, state),
            StmtKind::Return(value) => {
                if let Some(value) = value {
                    self.reads(value, *state);
                }
                return false;
            }
            StmtKind::Throw(e) => {
                self.reads(e, *state);
                if let Some(points) = self.throwing.last_mut() {
                    points.push(*state);
                }
                return false;
            }
            StmtKind::Break(_) | StmtKind::Continue(_) | StmtKind::Fallthrough => return false,
            StmtKind::Guard(g) => {
                self.cond(&g.cond, *state);
                let _ = self.block(&g.otherwise.stmts, *state);
            }
            StmtKind::While(w) => {
                if !w.repeat {
                    self.cond(&w.cond, *state);
                }
                self.looping += 1;
                let after = self.block(&w.body.stmts, *state);
                self.looping -= 1;
                // `repeat { … } while c` runs its body once at least, then reads `c`.
                match after {
                    Some(after) if w.repeat => {
                        self.cond(&w.cond, after);
                        *state = after;
                    }
                    Some(after) => state.maybe |= after.maybe,
                    None if w.repeat => return false,
                    None => {}
                }
            }
            StmtKind::For(f) => {
                self.reads(&f.iter, *state);
                self.looping += 1;
                if let Some(after) = self.block(&f.body.stmts, *state) {
                    state.maybe |= after.maybe;
                }
                self.looping -= 1;
            }
            StmtKind::Do(d) => {
                if d.catches.is_empty() {
                    return self.block(&d.body.stmts, *state).map(|after| *state = after).is_some();
                }
                self.throwing.push(Vec::new());
                let mut outs = vec![self.block(&d.body.stmts, *state)];
                let points = self.throwing.pop().unwrap_or_default();
                // A catch starts from where the body may throw: joined over each such point (a
                // body that never throws reaches its catches from where it began).
                let from = points
                    .into_iter()
                    .reduce(|a, b| State { surely: a.surely && b.surely, maybe: a.maybe || b.maybe });
                let from = from.unwrap_or(*state);
                for catch in &d.catches {
                    outs.push(self.block(&catch.body.stmts, from));
                }
                return join(outs, state);
            }
        }
        true
    }

    /// An expression as a statement: an `if` or a `switch` is control flow.
    fn expr_stmt(&mut self, e: &Expr, state: &mut State) -> bool {
        match &e.kind {
            ExprKind::If(if_expr) => {
                self.cond(&if_expr.cond, *state);
                let then = self.block(&if_expr.then.stmts, *state);
                let otherwise = match if_expr.otherwise.as_deref() {
                    None => Some(*state),
                    Some(Else::Block(b)) => self.block(&b.stmts, *state),
                    Some(Else::If(expr)) => {
                        let mut branch = *state;
                        self.expr_stmt(expr, &mut branch).then_some(branch)
                    }
                };
                join(vec![then, otherwise], state)
            }
            ExprKind::Match(m) => {
                self.reads(&m.scrutinee, *state);
                let mut outs = Vec::new();
                for arm in &m.arms {
                    let mut branch = *state;
                    if let Some(guard) = &arm.guard {
                        self.reads(guard, branch);
                    }
                    outs.push(match &arm.body {
                        ArmBody::Block(b) => self.block(&b.stmts, branch),
                        ArmBody::Expr(e) => self.expr_stmt(e, &mut branch).then_some(branch),
                    });
                }
                if outs.is_empty() {
                    return true;
                }
                join(outs, state)
            }
            _ => {
                self.reads(e, *state);
                true
            }
        }
    }

    fn cond(&mut self, cond: &Cond, state: State) {
        for clause in cond.clauses() {
            match clause {
                Cond::Expr(e) | Cond::Let(_, e) | Cond::Case(_, e) => self.reads(e, state),
                Cond::List(_) => {}
            }
        }
    }

    /// `name = v` from `state`.
    fn assign(&mut self, span: Span, state: State) {
        if self.mutable {
            return;
        }
        if state.maybe {
            let message = if state.surely {
                format!("`{}` is a `let`, assigned already", self.name)
            } else {
                format!("`{}` is a `let`, and a path to here assigned it already", self.name)
            };
            self.errors.push(
                Diagnostic::error("B0405", span, message)
                    .help(format!("assign it once on each path, or declare it `var {}`", self.name))
                    .label("assigned a second time")
                    .spec("62-control-flow-and-errors-20"),
            );
        } else if self.looping > 0 {
            self.errors.push(
                Diagnostic::error("B0405", span, format!("`{}` is a `let` assigned in a loop", self.name))
                    .help(format!("assign it before or after the loop, or declare it `var {}`", self.name))
                    .label("each turn would assign it again")
                    .spec("62-control-flow-and-errors-20"),
            );
        }
    }

    /// Every read of the name in `e` while it may not be assigned, and an assignment to it in a
    /// closure (a `let` is assigned in its own function's paths only).
    fn reads(&mut self, e: &Expr, state: State) {
        let mut errors = Vec::new();
        let (name, mutable) = (self.name, self.mutable);
        let mut reported = false;
        crate::analysis::walk_expr(e, &mut |node| match node {
            crate::analysis::Node::Expr(expr) => {
                if let ExprKind::Name(n) = &expr.kind
                    && n == name
                    && !state.surely
                    && !reported
                {
                    reported = true;
                    errors.push(
                        Diagnostic::error(
                            "B0405",
                            expr.span,
                            format!("`{name}` is read before it is assigned"),
                        )
                        .help(format!("assign `{name} = …` on every path before this"))
                        .label(if state.maybe {
                            "not assigned on every path here"
                        } else {
                            "not assigned yet"
                        })
                        .spec("62-control-flow-and-errors-20"),
                    );
                }
            }
            crate::analysis::Node::Stmt(stmt) => {
                if let StmtKind::Assign(a) = &stmt.kind
                    && matches!(&a.target.kind, ExprKind::Name(n) if n == name)
                    && !mutable
                {
                    errors.push(
                        Diagnostic::error(
                            "B0405",
                            a.target.span,
                            format!("`{name}` is a `let` assigned in a closure"),
                        )
                        .help(format!("assign it in the function itself, or declare it `var {name}`"))
                        .label("a closure may run any number of times")
                        .spec("62-control-flow-and-errors-20"),
                    );
                }
            }
            _ => {}
        });
        self.errors.extend(errors);
    }
}

/// The names `pattern` binds.
fn bound_names(pattern: &Pattern, f: &mut impl FnMut(&str)) {
    match &pattern.kind {
        PatternKind::Bind(name) => f(&name.name),
        PatternKind::Tuple(items) | PatternKind::Or(items) => items.iter().for_each(|p| bound_names(p, f)),
        PatternKind::Case { args: Some(args), .. } => args.iter().for_each(|p| bound_names(p, f)),
        PatternKind::Record(fields) => {
            for (name, sub) in fields {
                match sub {
                    Some(sub) => bound_names(sub, f),
                    None => f(&name.name),
                }
            }
        }
        _ => {}
    }
}

/// The paths that go on, joined. `false` when none goes on.
fn join(outs: Vec<Option<State>>, state: &mut State) -> bool {
    let mut going = outs.into_iter().flatten();
    let Some(first) = going.next() else { return false };
    *state = going.fold(first, |acc, other| State {
        surely: acc.surely && other.surely,
        maybe: acc.maybe || other.maybe,
    });
    true
}

impl Checker<'_> {
    /// `let name: T` (or `var`) with no value: its deferred initialization over `rest`, the
    /// statements after it in its block (module doc).
    pub(super) fn deferred_flow(&mut self, d: &DeferredStmt, rest: &[Stmt]) {
        let mut flow = Flow {
            name: &d.name.name,
            mutable: d.mutable,
            looping: 0,
            throwing: Vec::new(),
            errors: Vec::new(),
        };
        let _ = flow.block(rest, State::default());
        for error in flow.errors {
            self.report(error);
        }
    }
}

/// Whether `stmt`'s own expressions (not the blocks inside it, followed on their own) hold a `try`
/// that may throw.
fn throws_here(stmt: &Stmt) -> bool {
    let exprs: Vec<&Expr> = match &stmt.kind {
        StmtKind::Let(l) => vec![&l.value],
        StmtKind::Var(v) => vec![&v.value],
        StmtKind::Assign(a) => vec![&a.target, &a.value],
        StmtKind::Return(Some(e)) | StmtKind::Throw(e) => vec![e],
        StmtKind::For(f) => vec![&f.iter],
        StmtKind::Expr(e) => match &e.kind {
            ExprKind::If(i) => i.cond.clauses().iter().filter_map(cond_expr).collect(),
            ExprKind::Match(m) => vec![&m.scrutinee],
            _ => vec![e],
        },
        StmtKind::While(w) => w.cond.clauses().iter().filter_map(cond_expr).collect(),
        StmtKind::Guard(g) => g.cond.clauses().iter().filter_map(cond_expr).collect(),
        _ => Vec::new(),
    };
    exprs.into_iter().any(|e| {
        let mut found = false;
        crate::analysis::walk_expr(e, &mut |node| {
            if let crate::analysis::Node::Expr(inner) = node
                && matches!(inner.kind, ExprKind::Throwing(TryKind::Plain, _))
            {
                found = true;
            }
        });
        found
    })
}

fn cond_expr(clause: &Cond) -> Option<&Expr> {
    match clause {
        Cond::Expr(e) | Cond::Let(_, e) | Cond::Case(_, e) => Some(e),
        Cond::List(_) => None,
    }
}
