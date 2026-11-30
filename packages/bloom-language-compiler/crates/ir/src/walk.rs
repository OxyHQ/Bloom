//! A walk over a body's expressions, each with the depth of closures it is inside: what the
//! lowering's capture analysis reads (which names a closure takes from outside, which `var`s a
//! closure shares and so live in cells).

use bloom_lang::ast::*;

/// What a walk calls: each expression with its closure depth, and each closure's (nested
/// function's, `task` block's) span as the walk enters it.
pub trait Visit {
    fn expr(&mut self, e: &Expr, depth: u32);
    fn scope(&mut self, _span: Span) {}
    /// A loop's body (`for`, `while`, `repeat`), as the walk enters it.
    fn looped(&mut self, _span: Span) {}
}

impl<F: FnMut(&Expr, u32)> Visit for F {
    fn expr(&mut self, e: &Expr, depth: u32) {
        self(e, depth)
    }
}

/// Calls `f(expr, depth)` for every expression under `stmts`, depth first; `depth` counts the
/// closures (and nested functions, `task` blocks) around it, from `depth`.
pub fn stmts(stmts: &[Stmt], depth: u32, f: &mut impl Visit) {
    for s in stmts {
        stmt(s, depth, f);
    }
}

pub fn stmt(s: &Stmt, depth: u32, f: &mut impl Visit) {
    match &s.kind {
        StmtKind::Let(l) => {
            expr(&l.value, depth, f);
            pattern(&l.pattern, depth, f);
        }
        StmtKind::Var(v) => expr(&v.value, depth, f),
        StmtKind::Deferred(_) | StmtKind::Break(_) | StmtKind::Continue(_) | StmtKind::Fallthrough => {}
        StmtKind::Assign(a) => {
            expr(&a.target, depth, f);
            expr(&a.value, depth, f);
        }
        StmtKind::Return(e) => {
            if let Some(e) = e {
                expr(e, depth, f);
            }
        }
        StmtKind::Defer(b) => stmts(&b.stmts, depth, f),
        StmtKind::While(w) => {
            cond(&w.cond, depth, f);
            f.looped(w.body.span);
            stmts(&w.body.stmts, depth, f);
        }
        StmtKind::For(fs) => {
            expr(&fs.iter, depth, f);
            pattern(&fs.pattern, depth, f);
            if let Some(x) = &fs.filter {
                expr(x, depth, f);
            }
            f.looped(fs.body.span);
            stmts(&fs.body.stmts, depth, f);
        }
        StmtKind::Guard(g) => {
            cond(&g.cond, depth, f);
            stmts(&g.otherwise.stmts, depth, f);
        }
        StmtKind::Throw(e) | StmtKind::Expr(e) => expr(e, depth, f),
        StmtKind::Do(d) => {
            stmts(&d.body.stmts, depth, f);
            for c in &d.catches {
                if let Some(p) = &c.pattern {
                    pattern(p, depth, f);
                }
                stmts(&c.body.stmts, depth, f);
            }
        }
        StmtKind::Func(fd) => {
            f.scope(fd.span);
            for p in &fd.params {
                if let Some(d) = &p.default {
                    expr(d, depth + 1, f);
                }
            }
            stmts(&fd.body.stmts, depth + 1, f);
        }
    }
}

pub fn cond(c: &Cond, depth: u32, f: &mut impl Visit) {
    match c {
        Cond::Expr(e) => expr(e, depth, f),
        Cond::Let(p, e) | Cond::Case(p, e) => {
            expr(e, depth, f);
            pattern(p, depth, f);
        }
        Cond::List(cs) => {
            for c in cs {
                cond(c, depth, f);
            }
        }
    }
}

pub fn pattern(p: &Pattern, depth: u32, f: &mut impl Visit) {
    match &p.kind {
        PatternKind::Literal(e) => expr(e, depth, f),
        PatternKind::Range { lo, hi, .. } => {
            for e in lo.iter().chain(hi.iter()) {
                expr(e, depth, f);
            }
        }
        PatternKind::Case { args: Some(ps), .. } | PatternKind::Tuple(ps) | PatternKind::Or(ps) => {
            for p in ps {
                pattern(p, depth, f);
            }
        }
        PatternKind::Record(fields) => {
            for (_, p) in fields {
                if let Some(p) = p {
                    pattern(p, depth, f);
                }
            }
        }
        _ => {}
    }
}

pub fn expr(e: &Expr, depth: u32, f: &mut impl Visit) {
    f.expr(e, depth);
    match &e.kind {
        ExprKind::Str { parts, .. } => {
            for p in parts {
                if let StrPart::Interp(x) = p {
                    expr(x, depth, f);
                }
            }
        }
        ExprKind::Paren(x)
        | ExprKind::Spread(x)
        | ExprKind::Is(x, _)
        | ExprKind::CastAs(x, _, _)
        | ExprKind::Unary(_, x)
        | ExprKind::Await(x)
        | ExprKind::Try(x)
        | ExprKind::Force(x)
        | ExprKind::Throwing(_, x)
        | ExprKind::Field(x, _)
        | ExprKind::OptField(x, _)
        | ExprKind::InOut(x) => expr(x, depth, f),
        ExprKind::Tuple(xs, _) | ExprKind::List(xs) => {
            for x in xs {
                expr(x, depth, f);
            }
        }
        ExprKind::Map(pairs) => {
            for (k, v) in pairs {
                expr(k, depth, f);
                expr(v, depth, f);
            }
        }
        ExprKind::Record(entries) => {
            for en in entries {
                expr(en.value(), depth, f);
            }
        }
        ExprKind::Binary(_, a, b)
        | ExprKind::Index(a, b)
        | ExprKind::KeyPathIndex(a, b)
        | ExprKind::OptIndex(a, b) => {
            expr(a, depth, f);
            expr(b, depth, f);
        }
        ExprKind::Ternary(a, b, c) => {
            expr(a, depth, f);
            expr(b, depth, f);
            expr(c, depth, f);
        }
        ExprKind::PartialRange { lo, hi, .. } => {
            for x in lo.iter().chain(hi.iter()) {
                expr(x, depth, f);
            }
        }
        ExprKind::Call(c) => {
            expr(&c.callee, depth, f);
            for a in &c.args {
                expr(&a.value, depth, f);
            }
            if let Some(t) = &c.trailing {
                f.scope(t.span);
                stmts(&t.body, depth + 1, f);
            }
        }
        ExprKind::Closure(c) => {
            f.scope(c.span);
            stmts(&c.body, depth + 1, f)
        }
        ExprKind::If(i) => {
            cond(&i.cond, depth, f);
            stmts(&i.then.stmts, depth, f);
            match i.otherwise.as_deref() {
                Some(Else::Block(b)) => stmts(&b.stmts, depth, f),
                Some(Else::If(x)) => expr(x, depth, f),
                None => {}
            }
        }
        ExprKind::Match(m) => {
            expr(&m.scrutinee, depth, f);
            for arm in &m.arms {
                pattern(&arm.pattern, depth, f);
                if let Some(g) = &arm.guard {
                    expr(g, depth, f);
                }
                match &arm.body {
                    ArmBody::Expr(x) => expr(x, depth, f),
                    ArmBody::Block(b) => stmts(&b.stmts, depth, f),
                }
            }
        }
        ExprKind::Task(b) => {
            f.scope(b.span);
            stmts(&b.stmts, depth + 1, f)
        }
        _ => {}
    }
}
