//! One unit's code: statements, expressions, patterns, closures and calls, to IR.

use std::collections::{BTreeMap, HashMap, HashSet};

use bloom_lang::ast::*;
use bloom_lang::backend::{
    AssignRes, AwaitRes, CallRes, DefKind, FieldRes, LocalId, LocalKind, NameRes, Recv, TryRes, Ty,
};

use super::{Heat, Index, ItemRef, Problem, fn_sig, symbol, view_sig};
use crate::builder::{Builder, FnBuilder, hash8};
use crate::ir::ImportKind;
use crate::ir::*;
use crate::program::SourceFile;

#[path = "view.rs"]
mod view;

/// Where a local lives.
#[derive(Debug, Clone, Copy, PartialEq)]
pub(super) enum Slot {
    Reg(u32),
    /// A `var` a closure shares: the cell's register, and the value's kind.
    Cell(u32, Kind),
}

struct Loop {
    label: Option<String>,
    breaks: Vec<usize>,
    continues: Vec<usize>,
    /// How many scopes were open outside it: a `break` runs the defers of those inside.
    depth: usize,
    /// A `switch` (a `break` leaves it; a `continue` goes past it).
    switch: bool,
}

#[derive(Default)]
struct Scope {
    defers: Vec<Block>,
    /// Where the code its first `defer` covers starts (a `throw` from there runs the defers).
    guarded: Option<u32>,
}

/// An `init`'s `self` under construction: each stored field's register until `self` is made.
struct Init {
    ty: u32,
    fields: Vec<(String, u32)>,
}

pub(super) struct Fx {
    pub fb: FnBuilder,
    vars: HashMap<LocalId, Slot>,
    named: HashMap<String, Slot>,
    cells: HashSet<LocalId>,
    loops: Vec<Loop>,
    scopes: Vec<Scope>,
    /// Its result's kind; `None` returns `()`.
    ret: Option<Kind>,
    pub flags: u16,
    /// A view's body, or a closure inside one: the register of its view frame.
    pub frame: Option<u32>,
    sites: u32,
    init: Option<Init>,
    /// How hot a closure is (its node's or modifier's say), to record what it calls.
    heat: Heat,
    /// The view's members by local: a derived `let`'s register, a handler's function.
    pub members: HashMap<LocalId, Slot>,
}

impl Fx {
    fn new(flags: u16, ret: Option<Kind>) -> Fx {
        Fx {
            fb: FnBuilder::default(),
            vars: HashMap::new(),
            named: HashMap::new(),
            cells: HashSet::new(),
            loops: Vec::new(),
            scopes: vec![Scope::default()],
            ret,
            flags,
            frame: None,
            sites: 0,
            init: None,
            heat: Heat::Cold,
            members: HashMap::new(),
        }
    }

    pub fn site(&mut self) -> u32 {
        self.sites += 1;
        self.sites
    }
}

pub(crate) struct Lower<'a, 'p> {
    pub ix: &'a Index<'p>,
    pub at: ItemRef,
    pub module: String,
    pub file: &'p SourceFile,
    pub sym: String,
    pub b: Builder,
    pub problems: Vec<Problem>,
    pub natives: &'a mut BTreeMap<String, String>,
    counter: u32,
    pub hot: Vec<(String, Heat)>,
    decls: HashMap<Span, LocalId>,
    item_line: u32,
    /// A member's `self`: its type, for the `self` the lowering adds (`isLoading` is `self.isLoading`).
    self_ty: Option<&'p Ty>,
    /// Each standard library native's signatures as the checker typed its call sites here.
    pub typed: BTreeMap<String, std::collections::BTreeSet<String>>,
    /// The next closure is a builder by its role (a written BloomUI form's content).
    pub builder_next: bool,
    /// Calls of the package's generic functions: the callee's symbol and, for each argument, the
    /// parameter's type as written (`[T]`) and the argument's as the checker typed it
    /// (`[SemVersion]`): what a native's signature in the callee is at each call site.
    pub instances: Vec<(String, Vec<(String, String)>)>,
    /// Closures whose first parameter is `inout` (`reduce(into:)`'s accumulator): a cell, as a
    /// function's `inout` parameter is.
    inout_first: HashSet<Span>,
}

/// A unit's module, or what it does not cover.
pub(crate) type Lowering = Result<Module, Vec<Problem>>;

/// A register's kind for a value of `ty`.
pub(super) fn kind(ty: Option<&Ty>) -> Kind {
    match ty {
        Some(Ty::Int) => Kind::I,
        Some(Ty::Float) => Kind::F,
        Some(Ty::Bool) => Kind::B,
        _ => Kind::R,
    }
}

fn decls(file: &SourceFile) -> HashMap<Span, LocalId> {
    let mut m: HashMap<Span, LocalId> =
        file.checked.locals.iter().enumerate().map(|(i, l)| (l.span, i)).collect();
    for (s, l) in &file.checked.pattern_locals {
        m.insert(*s, *l);
    }
    m
}

/// `Recv`'s type name in a native's symbol.
fn recv_name(r: Recv) -> &'static str {
    match r {
        Recv::Str => "String",
        Recv::Int => "Int",
        Recv::Float => "Double",
        Recv::List => "Array",
        Recv::Map | Recv::Dict => "Dictionary",
        Recv::JsMap => "JsMap",
        Recv::Set => "Set",
        Recv::Range => "Range",
        Recv::Option => "Optional",
        Recv::Result => "Result",
    }
}

/// `name(a:_:)`: a symbol with its call's labels.
fn with_labels(name: &str, labels: &[Option<&str>]) -> String {
    let mut s = format!("{name}(");
    for l in labels {
        s.push_str(l.unwrap_or("_"));
        s.push(':');
    }
    s.push(')');
    s
}

/// The Swift mutating members that give a value as well as changing their receiver.
const MUTATING_RESULTS: &[&str] =
    &["popLast", "removeFirst", "removeLast", "removeAt", "removeValue", "updateValue", "insertMember"];

impl<'a, 'p> Lower<'a, 'p> {
    pub fn new(ix: &'a Index<'p>, at: ItemRef, sym: &str, natives: &'a mut BTreeMap<String, String>) -> Self {
        let file = ix.file(at);
        let item = ix.item(at);
        Lower {
            ix,
            at,
            module: ix.module_name(at).to_string(),
            file,
            sym: sym.to_string(),
            b: Builder::new(ix.module_name(at)),
            problems: Vec::new(),
            natives,
            counter: 0,
            hot: Vec::new(),
            decls: decls(file),
            item_line: file.line(item.span.start),
            self_ty: None,
            typed: BTreeMap::new(),
            builder_next: false,
            instances: Vec::new(),
            inout_first: HashSet::new(),
        }
    }

    /// The unit: its module of one binding, or what it does not cover; and its hot calls.
    pub fn unit(&mut self) -> (Lowering, Vec<(String, Heat)>) {
        let item = self.ix.item(self.at);
        match &item.kind {
            ItemKind::Fn(f) => self.function(f),
            ItemKind::View(v) => self.view(v),
            ItemKind::Const(c) => self.global(c),
            _ => {}
        }
        let hot = std::mem::take(&mut self.hot);
        if self.problems.is_empty() {
            let b = std::mem::take(&mut self.b);
            let m = b.finish();
            let errors = crate::verify::verify(&m);
            if !errors.is_empty() {
                let file = self.file.path.clone();
                let line = self.item_line;
                return (
                    Err(errors
                        .into_iter()
                        .map(|e| Problem {
                            file: file.clone(),
                            line,
                            message: format!("the lowering's IR does not verify: {e}"),
                        })
                        .collect()),
                    hot,
                );
            }
            (Ok(m), hot)
        } else {
            (Err(std::mem::take(&mut self.problems)), hot)
        }
    }

    pub fn no(&mut self, span: Span, what: impl std::fmt::Display) {
        let line = if span.start >= 0xF000_0000 || span == Span::default() {
            self.item_line
        } else {
            self.file.line(span.start)
        };
        self.problems.push(Problem {
            file: self.file.path.clone(),
            line,
            message: format!("Bloom IR does not cover {what} yet"),
        });
    }

    fn line(&self, fx: &mut Fx, span: Span) {
        if span.start < 0xF000_0000 && span != Span::default() {
            fx.fb.line(self.file.line(span.start));
        }
    }

    fn ty(&self, e: &Expr) -> Option<&'p Ty> {
        match self.file.checked.types.get(&e.id) {
            Some(t) => Some(t),
            None if matches!(&e.kind, ExprKind::Name(n) if n == "self") => self.self_ty,
            // `isLoading` lowered to `self.isLoading`: the field's type, from `self`'s layout.
            // A node the lowering made (`isLoading` is `self.isLoading`, `posts[i]` of it): its
            // type from its parts'.
            None => match &e.kind {
                ExprKind::Field(b, f) => {
                    let base = match self.ty(b)? {
                        Ty::Option(t) => &**t,
                        t => t,
                    };
                    let Ty::Adt(d, _) = base else { return None };
                    match &self.file.checked.defs.get(*d)?.kind {
                        DefKind::Struct(fields) => fields.iter().find(|x| x.name == f.name).map(|x| &x.ty),
                        _ => None,
                    }
                }
                ExprKind::Index(b, _) => match self.ty(b)? {
                    Ty::List(t) => Some(&**t),
                    _ => None,
                },
                ExprKind::Paren(x) => self.ty(x),
                _ => None,
            },
        }
    }

    fn kind_of(&self, e: &Expr) -> Kind {
        kind(self.ty(e))
    }

    fn local(&self, l: LocalId) -> Option<&'p bloom_lang::backend::Local> {
        self.file.checked.locals.get(l)
    }

    fn name_local(&self, e: &Expr) -> Option<LocalId> {
        self.file.checked.names.get(&e.id).map(|NameRes::Local(l)| *l)
    }

    fn decl(&self, span: Span) -> Option<LocalId> {
        self.decls.get(&span).copied()
    }

    // ---- Entities ----------------------------------------------------------------------------

    fn function(&mut self, f: &FnDecl) {
        let mut flags = 0;
        if f.is_async {
            flags |= flags::ASYNC;
        }
        if f.throws.is_some() {
            flags |= flags::THROWS;
        }
        if self.is_actor_member(f) {
            flags |= flags::ACTOR;
        }
        if f.ret
            .as_ref()
            .and_then(|r| self.file.checked.type_exprs.get(&r.span))
            .is_some_and(|t| matches!(t, Ty::View(_)))
            || self.file.checked.fn_rets.get(&f.span).is_some_and(|t| matches!(t, Ty::View(_)))
        {
            flags |= flags::BUILDER;
        }
        let ret = self.ret_kind(f);
        let index = self.b.declare(&self.sym.clone(), flags, f.params.len() as u16, 0);
        let mut fx = Fx::new(flags, ret);
        let params = self.file.checked.fn_params.get(&f.span).cloned().unwrap_or_default();
        if f.params.first().is_some_and(|p| p.name.name == "self") {
            self.self_ty = params.first().and_then(|l| self.file.checked.locals.get(*l)).map(|l| &l.ty);
        }
        if f.name.name.contains("$$init") {
            let _owner = f.name.name.split("$$").next().unwrap_or("");
            self.self_ty = self
                .file
                .checked
                .locals
                .iter()
                .find(|l| l.name == "self" && l.span.start >= f.span.start && l.span.end <= f.span.end)
                .map(|l| &l.ty)
                .or_else(|| self.file.checked.fn_rets.get(&f.span))
                .or_else(|| f.ret.as_ref().and_then(|r| self.file.checked.type_exprs.get(&r.span)));
        }
        for (i, p) in f.params.iter().enumerate() {
            let local = params.get(i).copied().or_else(|| self.decl(p.name.span));
            let k = local.and_then(|l| self.local(l)).map_or(Kind::R, |l| kind(Some(&l.ty)));
            let k = if p.inout { Kind::R } else { k };
            let r = fx.fb.reg(k);
            if let Some(l) = local {
                fx.vars.insert(
                    l,
                    if p.inout {
                        Slot::Cell(r, self.local(l).map_or(Kind::R, |x| kind(Some(&x.ty))))
                    } else {
                        Slot::Reg(r)
                    },
                );
            }
            fx.named.insert(
                p.name.name.clone(),
                fx.vars.get(&local.unwrap_or(usize::MAX)).copied().unwrap_or(Slot::Reg(r)),
            );
        }
        self.find_cells(&mut fx, &f.body.stmts);
        // Parameters a closure shares move into cells.
        for (l, slot) in fx.vars.clone() {
            if fx.cells.contains(&l)
                && let Slot::Reg(r) = slot
            {
                let k = fx.fb.kind(r);
                let c = fx.fb.reg(Kind::R);
                fx.fb.emit(op::CELL, &[c, r]);
                fx.vars.insert(l, Slot::Cell(c, k));
            }
        }
        if f.name.name.contains("$$init") && f.ret.is_some() {
            self.begin_init(&mut fx, f);
        }
        self.body(&mut fx, &f.body.stmts, ret.is_some());
        self.finish(fx, index);
    }

    /// A class's member whose class is an `actor`.
    fn is_actor_member(&self, f: &FnDecl) -> bool {
        let owner = f.name.name.split('$').next().unwrap_or("");
        self.file
            .lowered
            .items
            .iter()
            .any(|i| matches!(&i.kind, ItemKind::Class(c) if c.actor && c.name.name == owner))
            && f.params.first().is_some_and(|p| p.name.name == "self")
    }

    fn ret_kind(&self, f: &FnDecl) -> Option<Kind> {
        let ret = f.ret.as_ref()?;
        let ty =
            self.file.checked.type_exprs.get(&ret.span).or_else(|| self.file.checked.fn_rets.get(&f.span));
        match ty {
            Some(Ty::Unit) => None,
            Some(t) => Some(kind(Some(t))),
            None => match &ret.kind {
                TypeKind::Named { name, args, .. } if args.is_empty() => Some(match name.name.as_str() {
                    "Int" => Kind::I,
                    "Double" | "Float" => Kind::F,
                    "Bool" => Kind::B,
                    _ => Kind::R,
                }),
                TypeKind::Tuple(items, _) if items.is_empty() => None,
                _ => Some(Kind::R),
            },
        }
    }

    /// Ends the function: a last `return` where control can still reach the end, then its body
    /// into the module.
    fn finish(&mut self, mut fx: Fx, index: u32) {
        self.close_scope(&mut fx);
        if !fx.fb.terminated() || self.jumps_to_end(&fx) {
            if let Some(init) = fx.init.take() {
                let r = self.make_self(&mut fx, &init);
                fx.fb.emit(op::RET, &[r]);
            } else {
                match fx.ret {
                    None => {
                        fx.fb.emit(op::RET_UNIT, &[]);
                    }
                    // A function with a result whose end is unreachable (every path returned or
                    // trapped): the checker proved it, the verifier needs an end.
                    Some(_) => {
                        let s = self.b.string("unreachable: the end of a function with a result");
                        fx.fb.emit(op::TRAP, &[s]);
                    }
                }
            }
        }
        self.b.define(index, fx.fb);
    }

    fn jumps_to_end(&self, fx: &Fx) -> bool {
        let end = fx.fb.here();
        fx.fb.code.iter().any(|i| {
            let info = i.info();
            let mut at = 0;
            for o in info.operands {
                match o {
                    Opd::Label if i.args.get(at) == Some(&end) => return true,
                    Opd::Table => {
                        let n = i.args[at] as usize;
                        if i.args[at + 1..at + 1 + n].contains(&end) {
                            return true;
                        }
                        at += n;
                    }
                    Opd::Range => at += 1,
                    _ => {}
                }
                at += 1;
            }
            false
        }) || fx.fb.handlers.iter().any(|h| h.target == end)
    }

    fn global(&mut self, c: &ConstDecl) {
        let k = self.kind_of(&c.value);
        let index = self.b.declare(&self.sym.clone(), 0, 0, 0);
        let mut fx = Fx::new(0, Some(k));
        self.find_cells(&mut fx, &[Stmt { kind: StmtKind::Expr(c.value.clone()), span: c.span }]);
        let r = self.expr(&mut fx, &c.value);
        let r = self.coerce(&mut fx, r, k);
        fx.fb.emit(op::RET, &[r]);
        self.b.define(index, fx.fb);
    }

    // ---- Cells -------------------------------------------------------------------------------

    /// The `var`s of `stmts` a closure among them uses from outside it: they live in cells.
    fn find_cells(&self, fx: &mut Fx, stmts: &[Stmt]) {
        struct V<'c> {
            scopes: Vec<Span>,
            uses: Vec<(Span, LocalId)>,
            names: &'c HashMap<ExprId, NameRes, rustc_hash::FxBuildHasher>,
        }
        impl crate::walk::Visit for V<'_> {
            fn expr(&mut self, e: &Expr, _depth: u32) {
                if let Some(NameRes::Local(l)) = self.names.get(&e.id) {
                    self.uses.push((e.span, *l));
                }
            }
            fn scope(&mut self, span: Span) {
                self.scopes.push(span);
            }
        }
        let mut v = V { scopes: Vec::new(), uses: Vec::new(), names: &self.file.checked.names };
        crate::walk::stmts(stmts, 0, &mut v);
        let inside = |outer: Span, inner: Span| outer.start <= inner.start && inner.end <= outer.end;
        for (span, l) in v.uses {
            let Some(local) = self.local(l) else { continue };
            if !matches!(local.kind, LocalKind::Var | LocalKind::Param) {
                continue;
            }
            if local.kind == LocalKind::Param && !fx.vars.contains_key(&l) {
                continue;
            }
            if v.scopes.iter().any(|s| inside(*s, span) && !inside(*s, local.span)) {
                // A parameter is a `let` unless it is written: only written ones need a cell.
                if local.kind == LocalKind::Var || self.written(stmts, l) {
                    fx.cells.insert(l);
                }
            }
        }
    }

    fn written(&self, stmts: &[Stmt], l: LocalId) -> bool {
        self.file.checked.assigns.values().chain(self.file.checked.mutations.values()).any(|a| match a {
            AssignRes::Var { local, .. } | AssignRes::Place { local, .. } => *local == l,
            _ => false,
        }) && !stmts.is_empty()
    }

    // ---- Statements --------------------------------------------------------------------------

    /// A function's (or closure's) body: with `value`, its last expression is its result.
    pub(super) fn body(&mut self, fx: &mut Fx, stmts: &[Stmt], value: bool) {
        let n = stmts.len();
        for (i, s) in stmts.iter().enumerate() {
            if value && i + 1 == n {
                match &s.kind {
                    StmtKind::Expr(e) if !matches!(self.ty(e), Some(Ty::Never)) => {
                        let k = fx.ret.unwrap_or(Kind::R);
                        let r = self.expr(fx, e);
                        let r = self.coerce(fx, r, k);
                        self.ret(fx, Some(r));
                        continue;
                    }
                    _ => {}
                }
            }
            self.stmt(fx, s);
        }
    }

    fn open_scope(&self, fx: &mut Fx) {
        fx.scopes.push(Scope::default());
    }

    /// Closes the innermost scope: its defers run where control leaves it normally, and a
    /// `throw` from the code they cover runs them and goes on.
    fn close_scope(&mut self, fx: &mut Fx) {
        let Some(scope) = fx.scopes.pop() else { return };
        if scope.defers.is_empty() {
            return;
        }
        let end = fx.fb.here();
        let start = scope.guarded.unwrap_or(end);
        if !fx.fb.terminated() {
            for d in scope.defers.iter().rev() {
                self.block_stmts(fx, &d.stmts);
            }
        }
        if start < end {
            let skip = fx.fb.jump(op::JMP, None);
            let err = fx.fb.reg(Kind::R);
            let target = fx.fb.here();
            fx.fb.handlers.push(Handler { start, end, target, reg: err });
            for d in scope.defers.iter().rev() {
                self.block_stmts(fx, &d.stmts);
            }
            fx.fb.emit(op::THROW, &[err]);
            fx.fb.land(skip);
        }
    }

    /// Runs the defers of the scopes from `depth` in, innermost first (leaving them early).
    fn run_defers(&mut self, fx: &mut Fx, depth: usize) {
        let blocks: Vec<Block> =
            fx.scopes[depth..].iter().rev().flat_map(|s| s.defers.iter().rev().cloned()).collect();
        for b in blocks {
            self.block_stmts(fx, &b.stmts);
        }
    }

    fn ret(&mut self, fx: &mut Fx, value: Option<u32>) {
        self.run_defers(fx, 0);
        if let Some(init) = fx.init.take() {
            let r = self.make_self(fx, &init);
            fx.fb.emit(op::RET, &[r]);
            fx.init = Some(init);
            return;
        }
        match value {
            Some(r) => {
                fx.fb.emit(op::RET, &[r]);
            }
            None => {
                fx.fb.emit(op::RET_UNIT, &[]);
            }
        }
    }

    /// A block in a scope of its own.
    fn block(&mut self, fx: &mut Fx, b: &Block) {
        self.open_scope(fx);
        self.block_stmts(fx, &b.stmts);
        self.close_scope(fx);
    }

    fn block_stmts(&mut self, fx: &mut Fx, stmts: &[Stmt]) {
        for s in stmts {
            self.stmt(fx, s);
        }
    }

    /// A new register for `local`, a cell when a closure shares it.
    fn bind(&mut self, fx: &mut Fx, local: Option<LocalId>, name: &str, value: u32) {
        let k = fx.fb.kind(value);
        let want = local.and_then(|l| self.local(l)).map_or(k, |l| kind(Some(&l.ty)));
        let value = self.coerce(fx, value, want);
        let slot = match local {
            Some(l) if fx.cells.contains(&l) => {
                let c = fx.fb.reg(Kind::R);
                fx.fb.emit(op::CELL, &[c, value]);
                Slot::Cell(c, want)
            }
            _ => {
                let r = fx.fb.reg(want);
                fx.fb.emit(op::MOV, &[r, value]);
                Slot::Reg(r)
            }
        };
        if let Some(l) = local {
            fx.vars.insert(l, slot);
        }
        fx.named.insert(name.to_string(), slot);
    }

    fn stmt(&mut self, fx: &mut Fx, s: &Stmt) {
        self.line(fx, s.span);
        match &s.kind {
            StmtKind::Let(l) => {
                if l.is_async {
                    return self.async_let(fx, l);
                }
                let v = self.expr(fx, &l.value);
                let ty = self.ty(&l.value);
                self.destructure(fx, &l.pattern, v, ty, None);
            }
            StmtKind::Var(v) => {
                if v.state.is_some() || !v.wrappers.is_empty() {
                    return self.no(v.span, "a `var` with an attribute");
                }
                let r = self.expr(fx, &v.value);
                let local = self.decl(v.name.span);
                self.bind(fx, local, &v.name.name, r);
            }
            StmtKind::Deferred(d) => {
                let local = self.decl(d.name.span);
                let k = local.and_then(|l| self.local(l)).map_or(Kind::R, |l| kind(Some(&l.ty)));
                let r = fx.fb.reg(k);
                self.zero(fx, r);
                self.bind(fx, local, &d.name.name, r);
            }
            StmtKind::Assign(a) => self.assign(fx, a),
            StmtKind::Return(e) => {
                let v = e.as_ref().map(|e| {
                    let r = self.expr(fx, e);
                    self.coerce(fx, r, fx.ret.unwrap_or(Kind::R))
                });
                // `return f()` of a `Void` function: the call, then `()`.
                let v = if fx.ret.is_none() { None } else { v };
                self.ret(fx, v);
            }
            StmtKind::Defer(b) => {
                let here = fx.fb.here();
                let scope = fx.scopes.last_mut().expect("a scope");
                scope.guarded.get_or_insert(here);
                scope.defers.push(b.clone());
            }
            StmtKind::While(w) => self.while_loop(fx, w),
            StmtKind::For(f) => self.for_loop(fx, f),
            StmtKind::Guard(g) => {
                let fail = self.cond(fx, &g.cond);
                let ok = fx.fb.jump(op::JMP, None);
                for f in fail {
                    fx.fb.land(f);
                }
                self.block(fx, &g.otherwise);
                if !fx.fb.terminated() {
                    let s = self.b.string("a `guard`'s `else` fell through");
                    fx.fb.emit(op::TRAP, &[s]);
                }
                fx.fb.land(ok);
            }
            StmtKind::Throw(e) => {
                let r = self.expr(fx, e);
                let r = self.coerce(fx, r, Kind::R);
                fx.fb.emit(op::THROW, &[r]);
            }
            StmtKind::Do(d) => self.do_catch(fx, d),
            StmtKind::Break(label) => self.leave(fx, label.as_ref(), true, s.span),
            StmtKind::Continue(label) => self.leave(fx, label.as_ref(), false, s.span),
            StmtKind::Func(f) => self.nested_fn(fx, f),
            StmtKind::Fallthrough => self.no(s.span, "`fallthrough`"),
            StmtKind::Expr(e) => self.effect(fx, e),
        }
    }

    /// An expression for its effect: its value, if any, is dropped (a builder's line is a child).
    fn effect(&mut self, fx: &mut Fx, e: &Expr) {
        match &e.kind {
            ExprKind::If(i) => self.if_expr(fx, i, None),
            ExprKind::Match(m) => self.switch(fx, m, None),
            _ => {
                let r = self.expr(fx, e);
                let view = matches!(self.ty(e), Some(Ty::View(_))) || self.written_root(e);
                if fx.flags & flags::BUILDER != 0 && view {
                    fx.fb.emit(op::EMIT, &[r]);
                }
            }
        }
    }

    /// A node written as SwiftUI writes it, or a modifier chain over one.
    fn written_root(&self, e: &Expr) -> bool {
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

    /// A register's zero value (a deferred `let` before its assignment).
    fn zero(&mut self, fx: &mut Fx, r: u32) {
        match fx.fb.kind(r) {
            Kind::I => fx.fb.emit(op::INT, &[r, 0]),
            Kind::F => {
                let k = self.b.double(0.0);
                fx.fb.emit(op::CONST, &[r, k])
            }
            Kind::B => fx.fb.emit(op::BOOL, &[r, 0]),
            Kind::R => fx.fb.emit(op::NONE, &[r]),
        };
    }

    fn leave(&mut self, fx: &mut Fx, label: Option<&Ident>, brk: bool, span: Span) {
        let leaves_switch = brk && label.is_none() && self.file.checked.switch_breaks.contains_key(&span);
        let target = match label {
            Some(name) => fx.loops.iter().rposition(|l| l.label.as_deref() == Some(name.name.as_str())),
            None if leaves_switch => fx.loops.iter().rposition(|l| l.switch),
            None => fx.loops.iter().rposition(|l| !l.switch),
        };
        let Some(t) = target else {
            return self.no(span, "a `break` or `continue` outside a loop");
        };
        let depth = fx.loops[t].depth;
        self.run_defers(fx, depth);
        let j = fx.fb.jump(op::JMP, None);
        if brk { fx.loops[t].breaks.push(j) } else { fx.loops[t].continues.push(j) }
    }

    fn while_loop(&mut self, fx: &mut Fx, w: &WhileStmt) {
        let top = fx.fb.here();
        fx.loops.push(Loop {
            label: w.label.as_ref().map(|l| l.name.clone()),
            breaks: Vec::new(),
            continues: Vec::new(),
            depth: fx.scopes.len(),
            switch: false,
        });
        if w.repeat {
            self.block(fx, &w.body);
            let cont = fx.fb.here();
            let l = fx.loops.last_mut().expect("the loop");
            let continues = std::mem::take(&mut l.continues);
            for c in continues {
                fx.fb.land_at(c, cont);
            }
            let Cond::Expr(c) = &w.cond else {
                fx.loops.pop();
                return self.no(Span::default(), "`repeat … while let`");
            };
            let r = self.expr(fx, c);
            fx.fb.emit(op::JT, &[r, top]);
        } else {
            self.open_scope(fx);
            let fail = self.cond(fx, &w.cond);
            self.block_stmts(fx, &w.body.stmts);
            self.close_scope(fx);
            let l = fx.loops.last_mut().expect("the loop");
            let continues = std::mem::take(&mut l.continues);
            for c in continues {
                fx.fb.land_at(c, top);
            }
            fx.fb.emit(op::JMP, &[top]);
            for f in fail {
                fx.fb.land(f);
            }
        }
        let l = fx.loops.pop().expect("the loop");
        for b in l.breaks {
            fx.fb.land(b);
        }
    }

    fn for_loop(&mut self, fx: &mut Fx, f: &ForStmt) {
        // `for i in a..<b` / `a...b`: a counted loop, no range made.
        let counted = match &f.iter.kind {
            ExprKind::Binary(op @ (BinaryOp::HalfOpen | BinaryOp::Closed), lo, hi)
                if self.kind_of(lo) == Kind::I && self.kind_of(hi) == Kind::I =>
            {
                Some((*op == BinaryOp::Closed, lo, hi))
            }
            _ => None,
        };
        let (index, limit, list) = match counted {
            Some((closed, lo, hi)) => {
                let i = self.expr(fx, lo);
                let index = fx.fb.reg(Kind::I);
                fx.fb.emit(op::MOV, &[index, i]);
                let h = self.expr(fx, hi);
                let limit = fx.fb.reg(Kind::I);
                fx.fb.emit(op::MOV, &[limit, h]);
                if closed {
                    // `a...b` runs to `b` included: to `b + 1` exclusive, without overflow at `Int.max`.
                    let one = fx.fb.reg(Kind::I);
                    fx.fb.emit(op::INT, &[one, 1]);
                    fx.fb.emit(op::WADD_I, &[limit, limit, one]);
                }
                (index, limit, None)
            }
            None => {
                let is_list = matches!(self.ty(&f.iter), Some(Ty::List(_)));
                let v = self.expr(fx, &f.iter);
                let v = if is_list {
                    v
                } else {
                    let out = fx.fb.reg(Kind::R);
                    let n = self.native(fx, "std.Sequence.elements", &[v], Some(Kind::R));
                    fx.fb.emit(op::NATIVE, &[out, n, v, 1]);
                    out
                };
                let list = fx.fb.reg(Kind::R);
                fx.fb.emit(op::MOV, &[list, v]);
                let index = fx.fb.reg(Kind::I);
                fx.fb.emit(op::INT, &[index, 0]);
                let limit = fx.fb.reg(Kind::I);
                fx.fb.emit(op::LEN, &[limit, list]);
                (index, limit, Some(list))
            }
        };
        let top = fx.fb.here();
        let more = fx.fb.reg(Kind::B);
        fx.fb.emit(op::LT_I, &[more, index, limit]);
        let out = fx.fb.jump(op::JF, Some(more));
        fx.loops.push(Loop {
            label: f.label.as_ref().map(|l| l.name.clone()),
            breaks: Vec::new(),
            continues: Vec::new(),
            depth: fx.scopes.len(),
            switch: false,
        });
        self.open_scope(fx);
        // A `for` in a builder draws a child per item: its body runs once per row.
        let saved_heat = fx.heat;
        if fx.flags & flags::BUILDER != 0 {
            fx.heat = fx.heat.max(Heat::Row);
        }
        let elem_ty = match self.ty(&f.iter) {
            Some(Ty::List(t)) => Some(&**t),
            Some(Ty::Range(t, _)) => Some(&**t),
            _ => self.file.checked.elements_of.get(&f.iter.id).and_then(|t| match t {
                Ty::List(e) => Some(&**e),
                _ => None,
            }),
        };
        let elem = match list {
            None => index,
            Some(list) => {
                let k = kind(elem_ty);
                let e = fx.fb.reg(k);
                fx.fb.emit(op::INDEX, &[e, list, index]);
                e
            }
        };
        let mut skip = Vec::new();
        if f.case {
            skip.extend(self.pattern(fx, &f.pattern, elem, elem_ty));
        } else {
            self.destructure(fx, &f.pattern, elem, elem_ty, None);
        }
        if let Some(filter) = &f.filter {
            let c = self.expr(fx, filter);
            skip.push(fx.fb.jump(op::JF, Some(c)));
        }
        self.block_stmts(fx, &f.body.stmts);
        self.close_scope(fx);
        fx.heat = saved_heat;
        let next = fx.fb.here();
        for s in skip {
            fx.fb.land_at(s, next);
        }
        let l = fx.loops.last_mut().expect("the loop");
        let continues = std::mem::take(&mut l.continues);
        for c in continues {
            fx.fb.land_at(c, next);
        }
        let one = fx.fb.reg(Kind::I);
        fx.fb.emit(op::INT, &[one, 1]);
        fx.fb.emit(op::ADD_I, &[index, index, one]);
        fx.fb.emit(op::JMP, &[top]);
        fx.fb.land(out);
        let l = fx.loops.pop().expect("the loop");
        for b in l.breaks {
            fx.fb.land(b);
        }
    }

    /// `do { … } catch … { … }`: the body under a handler, then each `catch` in turn.
    fn do_catch(&mut self, fx: &mut Fx, d: &DoStmt) {
        let start = fx.fb.here();
        self.block(fx, &d.body);
        let end = fx.fb.here();
        let done = fx.fb.jump(op::JMP, None);
        let err = fx.fb.reg(Kind::R);
        let target = fx.fb.here();
        if start < end {
            fx.fb.handlers.push(Handler { start, end, target, reg: err });
        }
        let mut ends = vec![done];
        for c in &d.catches {
            let mut next = Vec::new();
            self.open_scope(fx);
            // `catch let e as Missing`: an enum's, or a struct's or class's (`catch_types`), the error is tested to be one.
            let error_def = self.file.checked.catch_enums.get(&c.span).copied().or_else(|| {
                match self.file.checked.catch_types.get(&c.span) {
                    Some(Ty::Adt(def, _)) => Some(*def),
                    _ => None,
                }
            });
            let error_ty = error_def.map(|d| Ty::Adt(d, Vec::new()));
            if let Some(cast) = self.file.checked.catch_casts.get(&c.span).cloned() {
                let casted = self.call_named(fx, &cast, &[err], Kind::R, c.span);
                next.push(fx.fb.jump(op::JNONE, Some(casted)));
                let name = c.name.as_ref().map_or("error", |n| n.name.as_str());
                let local = c.name.as_ref().and_then(|n| self.decl(n.span));
                self.bind(fx, local, name, casted);
            } else if let Some(p) = &c.pattern {
                next.extend(self.catch_type_test(fx, error_def, err));
                next.extend(self.pattern(fx, p, err, error_ty.as_ref()));
            } else {
                // `catch let e as ParseError`: only an error of that type.
                if c.ty.is_some() {
                    next.extend(self.catch_type_test(fx, error_def, err));
                }
                let name = c.name.as_ref().map_or("error", |n| n.name.as_str());
                let local = c.name.as_ref().and_then(|n| self.decl(n.span)).or_else(|| {
                    // `catch { … }` binds `error`: the local the checker declared at the keyword.
                    self.file.checked.locals.iter().position(|l| {
                        l.name == "error" && l.span.start >= c.keyword.start && l.span.end <= c.span.end
                    })
                });
                self.bind(fx, local, name, err);
            }
            self.block_stmts(fx, &c.body.stmts);
            self.close_scope(fx);
            ends.push(fx.fb.jump(op::JMP, None));
            for n in next {
                fx.fb.land(n);
            }
        }
        // No catch took it: on to the caller.
        fx.fb.emit(op::THROW, &[err]);
        for e in ends {
            fx.fb.land(e);
        }
    }

    /// A `catch` of a type's errors: the error (of any type) tested for that type first, so one
    /// of another type (`catch Flag.stop` of a `ParseError`) goes on to the next `catch`.
    fn catch_type_test(&mut self, fx: &mut Fx, def: Option<usize>, err: u32) -> Option<usize> {
        let t = self.type_index(def?)?;
        let is = fx.fb.reg(Kind::B);
        fx.fb.emit(op::IS, &[is, err, t]);
        Some(fx.fb.jump(op::JF, Some(is)))
    }

    fn async_let(&mut self, fx: &mut Fx, l: &LetStmt) {
        let PatternKind::Bind(name) = &l.pattern.kind else {
            return self.no(l.span, "an `async let` of a pattern");
        };
        let closure =
            self.thunk(fx, &[Stmt { kind: StmtKind::Expr(l.value.clone()), span: l.span }], true, l.span);
        let task = fx.fb.reg(Kind::R);
        fx.fb.emit(op::SPAWN_LET, &[task, closure]);
        let local = self.decl(name.span);
        // The local holds the task; `await x` awaits it.
        let r = fx.fb.reg(Kind::R);
        fx.fb.emit(op::MOV, &[r, task]);
        if let Some(l) = local {
            fx.vars.insert(l, Slot::Reg(r));
        }
        fx.named.insert(name.name.clone(), Slot::Reg(r));
    }

    fn nested_fn(&mut self, fx: &mut Fx, f: &FnDecl) {
        let local = self.decl(f.name.span);
        let params: Vec<(Option<LocalId>, String)> = {
            let ps = self.file.checked.fn_params.get(&f.span).cloned().unwrap_or_default();
            f.params
                .iter()
                .enumerate()
                .map(|(i, p)| (ps.get(i).copied().or_else(|| self.decl(p.name.span)), p.name.name.clone()))
                .collect()
        };
        let mut flags = flags::LOCAL;
        if f.is_async {
            flags |= flags::ASYNC;
        }
        if f.throws.is_some() {
            flags |= flags::THROWS;
        }
        if let Some(l) = local
            && self.mentions(&f.body.stmts, l)
        {
            return self.no(f.span, "a nested function that calls itself");
        }
        let ret = self.ret_kind(f);
        let r = self.closure_of(fx, &params, &f.body.stmts, flags, ret, f.span);
        self.bind(fx, local, &f.name.name, r);
    }

    fn mentions(&self, stmts: &[Stmt], l: LocalId) -> bool {
        let mut found = false;
        let names = &self.file.checked.names;
        crate::walk::stmts(stmts, 0, &mut |e: &Expr, _| {
            if matches!(names.get(&e.id), Some(NameRes::Local(x)) if *x == l) {
                found = true;
            }
        });
        found
    }

    // ---- Places ------------------------------------------------------------------------------

    fn slot_get(&mut self, fx: &mut Fx, slot: Slot) -> u32 {
        match slot {
            Slot::Reg(r) => r,
            Slot::Cell(c, k) => {
                let r = fx.fb.reg(k);
                fx.fb.emit(op::CELL_GET, &[r, c]);
                r
            }
        }
    }

    fn slot_set(&mut self, fx: &mut Fx, slot: Slot, v: u32) {
        match slot {
            Slot::Reg(r) => {
                let v = self.coerce(fx, v, fx.fb.kind(r));
                fx.fb.emit(op::MOV, &[r, v]);
            }
            Slot::Cell(c, k) => {
                let v = self.coerce(fx, v, k);
                fx.fb.emit(op::CELL_SET, &[c, v]);
            }
        }
    }

    fn assign(&mut self, fx: &mut Fx, a: &AssignStmt) {
        // `_ = f()`: the value, dropped.
        if matches!(&a.target.kind, ExprKind::Name(n) if n == "_") {
            self.expr(fx, &a.value);
            return;
        }
        // An `init`'s `self.x = v` before `self` is made: the field's register.
        if let Some(init) = &fx.init
            && let ExprKind::Field(base, field) = &a.target.kind
            && matches!(&base.kind, ExprKind::Name(n) if n == "self")
            && let Some((_, r)) = init.fields.iter().find(|(n, _)| *n == field.name)
        {
            let r = *r;
            let v = self.assigned_value(fx, a);
            let v = self.coerce(fx, v, fx.fb.kind(r));
            fx.fb.emit(op::MOV, &[r, v]);
            return;
        }
        let res = self.file.checked.assigns.get(&a.span).cloned();
        match res {
            Some(res) => {
                let value = self.assigned_value(fx, a);
                self.write_place(fx, &a.target, &res, value, a.span);
            }
            None => {
                // A plain local, as the checker leaves it untracked (a deferred `let`'s first set).
                if let Some(l) = self.name_local(&a.target)
                    && let Some(slot) = fx.vars.get(&l).copied()
                {
                    let v = self.assigned_value(fx, a);
                    self.slot_set(fx, slot, v);
                } else {
                    self.no(a.span, "this assignment's place");
                }
            }
        }
    }

    /// `v`, or `target op v` for a compound assignment.
    fn assigned_value(&mut self, fx: &mut Fx, a: &AssignStmt) -> u32 {
        if let Some(func) = self.file.checked.assign_operators.get(&a.span).cloned() {
            let t = self.expr(fx, &a.target);
            let v = self.expr(fx, &a.value);
            let k = self.kind_of(&a.target);
            return self.call_named(fx, &func, &[t, v], k, a.span);
        }
        match a.op.binary() {
            None => self.expr(fx, &a.value),
            Some(op) => {
                let t = self.expr(fx, &a.target);
                let v = self.expr(fx, &a.value);
                let ty = self.ty(&a.target);
                self.arith(fx, op, t, v, ty, a.span)
            }
        }
    }

    /// Writes `value` to the place `target`, as the checker resolved it.
    fn write_place(&mut self, fx: &mut Fx, target: &Expr, res: &AssignRes, value: u32, span: Span) {
        match res {
            AssignRes::Var { local, fields } => {
                let Some(slot) = fx.vars.get(local).copied() else {
                    return self.no(span, "a write to a name from outside this function");
                };
                if fields.is_empty() {
                    return self.slot_set(fx, slot, value);
                }
                let root = self.slot_get(fx, slot);
                let root_ty = self.local(*local).map(|l| l.ty.clone());
                let new = self.with_path(fx, root, root_ty.as_ref(), fields, value, span);
                self.slot_set(fx, slot, new);
            }
            AssignRes::State { local, fields, .. } => {
                let Some(frame) = fx.frame else {
                    return self.no(span, "a state written outside its view");
                };
                let Some(index) = self.state_index(*local) else {
                    return self.no(span, "this state");
                };
                let value = if fields.is_empty() {
                    value
                } else {
                    let k = self.local(*local).map_or(Kind::R, |l| kind(Some(&l.ty)));
                    let cur = fx.fb.reg(k);
                    fx.fb.emit(op::STATE, &[cur, frame, index]);
                    let ty = self.local(*local).map(|l| l.ty.clone());
                    self.with_path(fx, cur, ty.as_ref(), fields, value, span)
                };
                let value = self.coerce(fx, value, self.local(*local).map_or(Kind::R, |l| kind(Some(&l.ty))));
                fx.fb.emit(op::STATE_SET, &[frame, index, value]);
            }
            // A class's field reached through an expression (`Sheet.shared.open = v`) is the same write in its object.
            AssignRes::Place { model: Some(_), .. } | AssignRes::Member { .. } => {
                // A class's field, in place: `obj.f = v` (or `self.f`).
                let ExprKind::Field(base, field) = &target.kind else {
                    return self.no(span, "this place");
                };
                let obj = self.expr(fx, base);
                let base_ty = self.ty(base).cloned();
                let Some((ty, index, field_ty)) = self.field_in(base_ty.as_ref(), &field.name) else {
                    return self.no(span, format!("the field `{}` here", field.name));
                };
                // In the field's kind: an `Int` into an `Int?` field (a `lazy var`'s) is boxed.
                let value = self.coerce(fx, value, kind(field_ty.as_ref()));
                fx.fb.emit(op::SET, &[obj, ty, index, value]);
            }
            AssignRes::Place { local, model: None, .. } => {
                // `xs[i].done = v`, `xs[i] = v`: the element rebuilt into the `var`.
                self.write_element(fx, target, *local, value, span);
            }
            AssignRes::Bound { local } => {
                let b = self.load_local(fx, *local, span);
                let n = self.native(fx, "std.Binding.set", &[b, value], None);
                let first = fx.fb.regs(&[Kind::R, fx.fb.kind(value)]);
                fx.fb.emit(op::MOV, &[first, b]);
                fx.fb.emit(op::MOV, &[first + 1, value]);
                fx.fb.emit(op::NATIVE, &[VOID, n, first, 2]);
            }
            AssignRes::Setter { func, place, .. } => {
                let ExprKind::Field(base, _) = &target.kind else {
                    return self.no(span, "this setter's place");
                };
                let obj = self.expr(fx, base);
                match place {
                    None => {
                        self.call_named(fx, func, &[obj, value], Kind::R, span);
                    }
                    Some(p) => {
                        let new = self.call_named(fx, func, &[obj, value], Kind::R, span);
                        self.write_place(fx, base, p, new, span);
                    }
                }
            }
            AssignRes::KeyPath { .. } => self.no(span, "a write through a key path"),
            AssignRes::Foreign => self.no(span, "a write to a TypeScript value"),
        }
    }

    /// `root` with the field path set to `value`: `x.a.b = v` is `x = x.with(a: x.a.with(b: v))`.
    fn with_path(
        &mut self,
        fx: &mut Fx,
        root: u32,
        root_ty: Option<&Ty>,
        path: &[String],
        value: u32,
        span: Span,
    ) -> u32 {
        let Some((first, rest)) = path.split_first() else { return value };
        let Some((ty, index, field_ty)) = self.field_in(root_ty, first) else {
            self.no(span, format!("a write to the field `{first}`"));
            return root;
        };
        let inner_value = if rest.is_empty() {
            value
        } else {
            let k = kind(field_ty.as_ref());
            let inner = fx.fb.reg(k);
            fx.fb.emit(op::GET, &[inner, root, ty, index]);
            self.with_path(fx, inner, field_ty.as_ref(), rest, value, span)
        };
        let out = fx.fb.reg(Kind::R);
        fx.fb.emit(op::WITH, &[out, root, ty, index, inner_value]);
        out
    }

    /// Whether a write's level `b` (an index's base) is a dictionary: its type, or the written
    /// local's when `b` names it (a write's target has no type of its own).
    fn is_dict_level(&self, b: &Expr, local: LocalId) -> bool {
        let ty = self.ty(b).or_else(|| match &b.kind {
            ExprKind::Name(_) | ExprKind::Paren(_) => self.local(local).map(|l| &l.ty),
            _ => None,
        });
        matches!(ty, Some(Ty::Map(_) | Ty::Dict(..)))
    }

    fn write_element(&mut self, fx: &mut Fx, target: &Expr, local: LocalId, value: u32, span: Span) {
        // The path from the local: indexes and fields, outermost last.
        let mut steps: Vec<&Expr> = Vec::new();
        let mut at = target;
        loop {
            match &at.kind {
                ExprKind::Field(b, _) | ExprKind::Index(b, _) => {
                    steps.push(at);
                    at = b;
                }
                ExprKind::Paren(b) => at = b,
                _ => break,
            }
        }
        let Some(slot) = fx.vars.get(&local).copied() else {
            return self.no(span, "a write into a name from outside this function");
        };
        // Read each level down, then rebuild each level up.
        let mut levels: Vec<(u32, &Expr)> = Vec::new();
        let mut cur = self.slot_get(fx, slot);
        for step in steps.iter().rev() {
            levels.push((cur, step));
            let k = self.kind_of(step);
            let next = fx.fb.reg(k);
            match &step.kind {
                // A dictionary's level: its value for the key (optional).
                ExprKind::Index(b, i) if self.is_dict_level(b, local) => {
                    let key = self.expr(fx, i);
                    let key = self.coerce(fx, key, Kind::R);
                    let v = self.call_native(fx, "std.Dictionary.subscript(_:)", &[cur, key], Some(k));
                    fx.fb.emit(op::MOV, &[next, v]);
                }
                ExprKind::Index(_b, i) => {
                    let idx = self.expr(fx, i);
                    fx.fb.emit(op::INDEX, &[next, cur, idx]);
                }
                ExprKind::Field(b, f) => {
                    let Some((ty, index)) = self.field_of(b, &f.name) else {
                        return self.no(span, format!("the field `{}` here", f.name));
                    };
                    fx.fb.emit(op::GET, &[next, cur, ty, index]);
                }
                _ => unreachable!(),
            }
            cur = next;
        }
        let mut new = value;
        for (container, step) in levels.into_iter().rev() {
            let out = fx.fb.reg(Kind::R);
            match &step.kind {
                // `d[k] = v`: a copy of the dictionary with the key set (removed when `v` is none).
                ExprKind::Index(b, i) if self.is_dict_level(b, local) => {
                    let key = self.expr(fx, i);
                    let key = self.coerce(fx, key, Kind::R);
                    let boxed = self.coerce(fx, new, Kind::R);
                    let v = self.call_native(
                        fx,
                        "std.Dictionary.replacing(_:forKey:)",
                        &[container, boxed, key],
                        Some(Kind::R),
                    );
                    fx.fb.emit(op::MOV, &[out, v]);
                }
                ExprKind::Index(_, i) => {
                    let idx = self.expr(fx, i);
                    let n =
                        self.native(fx, "std.Array.replacing(_:at:)", &[container, new, idx], Some(Kind::R));
                    let first = fx.fb.regs(&[Kind::R, Kind::R, Kind::I]);
                    let boxed = self.coerce(fx, new, Kind::R);
                    fx.fb.emit(op::MOV, &[first, container]);
                    fx.fb.emit(op::MOV, &[first + 1, boxed]);
                    fx.fb.emit(op::MOV, &[first + 2, idx]);
                    fx.fb.emit(op::NATIVE, &[out, n, first, 3]);
                }
                ExprKind::Field(b, f) => {
                    let base_ty = self.ty(b).cloned();
                    let (ty, index, field_ty) =
                        self.field_in(base_ty.as_ref(), &f.name).expect("checked above");
                    let new = self.coerce(fx, new, kind(field_ty.as_ref()));
                    if self.is_class(self.ty(b)) {
                        // A class's field is written in place: the levels above it are unchanged.
                        fx.fb.emit(op::SET, &[container, ty, index, new]);
                        return;
                    }
                    fx.fb.emit(op::WITH, &[out, container, ty, index, new]);
                }
                _ => unreachable!(),
            }
            new = out;
        }
        self.slot_set(fx, slot, new);
    }

    // ---- Types -------------------------------------------------------------------------------

    /// The symbol of the type a checker definition names (its module's, the standard library's).
    pub(super) fn def_symbol(&self, def: usize) -> Option<String> {
        let d = self.file.checked.defs.get(def)?;
        let name = d.name.clone();
        match self.ix.resolve(&self.ix.types, &name, &self.module, self.file) {
            Some(r) => Some(symbol(self.ix.module_name(r), &name)),
            None => Some(format!("std.{name}")),
        }
    }

    /// The module's type reference for the checker definition `def`.
    pub(super) fn type_index(&mut self, def: usize) -> Option<u32> {
        let sym = self.def_symbol(def)?;
        let layout = crate::abi::layout_text(&self.file.checked.defs[def], &self.file.checked);
        Some(self.b.type_ref(&sym, hash8(&layout), None))
    }

    fn is_class(&self, ty: Option<&Ty>) -> bool {
        self.adt_of(ty).and_then(|d| self.file.checked.defs.get(d)).is_some_and(|d| d.class.is_some())
    }

    fn adt_of(&self, ty: Option<&Ty>) -> Option<usize> {
        match ty? {
            Ty::Adt(id, _) => Some(*id),
            _ => None,
        }
    }

    /// `(type, field index)` of `base.name`.
    fn field_of(&mut self, base: &Expr, name: &str) -> Option<(u32, u32)> {
        let ty = self.ty(base).cloned();
        self.field_in(ty.as_ref(), name).map(|(t, i, _)| (t, i))
    }

    fn field_in(&mut self, ty: Option<&Ty>, name: &str) -> Option<(u32, u32, Option<Ty>)> {
        let def = self.adt_of(ty)?;
        let DefKind::Struct(fields) = &self.file.checked.defs.get(def)?.kind else { return None };
        let index = fields.iter().position(|f| f.name == name)?;
        let field_ty = fields[index].ty.clone();
        let t = self.type_index(def)?;
        Some((t, index as u32, Some(field_ty)))
    }

    // ---- Conversions -------------------------------------------------------------------------

    /// `r` as a value of kind `want`: boxed or unboxed across kinds, as it is otherwise.
    pub(super) fn coerce(&mut self, fx: &mut Fx, r: u32, want: Kind) -> u32 {
        let have = fx.fb.kind(r);
        if have == want {
            return r;
        }
        let out = fx.fb.reg(want);
        let code = match (have, want) {
            (Kind::I, Kind::R) => op::BOX_I,
            (Kind::F, Kind::R) => op::BOX_F,
            (Kind::B, Kind::R) => op::BOX_B,
            (Kind::R, Kind::I) => op::UNBOX_I,
            (Kind::R, Kind::F) => op::UNBOX_F,
            (Kind::R, Kind::B) => op::UNBOX_B,
            (Kind::I, Kind::F) => op::I2F,
            _ => {
                // `Double` into `Int` and the like never type-check; a register of the wrong kind
                // means the lowering misread a type.
                self.problems.push(Problem {
                    file: self.file.path.clone(),
                    line: self.item_line,
                    message: format!("Bloom IR's lowering moved a {have} value into a {want} register"),
                });
                return r;
            }
        };
        fx.fb.emit(code, &[out, r]);
        out
    }

    /// Consecutive registers holding `values` (as `kinds` says, or as they are).
    pub(super) fn range(&mut self, fx: &mut Fx, values: &[u32], kinds: Option<&[Kind]>) -> u32 {
        let ks: Vec<Kind> = match kinds {
            Some(k) => k.to_vec(),
            None => values.iter().map(|v| fx.fb.kind(*v)).collect(),
        };
        let coerced: Vec<u32> = values.iter().zip(&ks).map(|(v, k)| self.coerce(fx, *v, *k)).collect();
        // Already consecutive: no moves.
        if !coerced.is_empty()
            && coerced.windows(2).all(|w| w[1] == w[0] + 1)
            && coerced.iter().zip(&ks).all(|(r, k)| fx.fb.kind(*r) == *k)
        {
            return coerced[0];
        }
        let first = fx.fb.regs(&ks);
        for (i, v) in coerced.iter().enumerate() {
            fx.fb.emit(op::MOV, &[first + i as u32, *v]);
        }
        first
    }

    // ---- Natives and calls -------------------------------------------------------------------

    /// The import of a native, its signature recorded as its arity (the binary contract).
    pub(super) fn native(&mut self, _fx: &mut Fx, symbol: &str, args: &[u32], _ret: Option<Kind>) -> u32 {
        let sig = native_sig_arity(args.len());
        self.natives.entry(symbol.to_string()).or_insert_with(|| sig.clone());
        self.b.import(ImportKind::Native, symbol, hash8(&sig))
    }

    /// Calls the native `symbol` with `args`; its result of kind `ret` (none: `()`, dropped).
    pub(super) fn call_native(&mut self, fx: &mut Fx, symbol: &str, args: &[u32], ret: Option<Kind>) -> u32 {
        let n = self.native(fx, symbol, args, ret);
        let first = if args.is_empty() { 0 } else { self.range(fx, args, None) };
        let d = match ret {
            Some(k) => fx.fb.reg(k),
            None => VOID,
        };
        fx.fb.emit(op::NATIVE, &[d, n, first, args.len() as u32]);
        if d == VOID {
            let u = fx.fb.reg(Kind::R);
            fx.fb.emit(op::UNIT, &[u]);
            u
        } else {
            d
        }
    }

    /// The symbol of the function the file calls `name`: the package's, or the standard
    /// library's (a native).
    fn function_symbol(&self, name: &str) -> (String, bool) {
        if let Some(r) = self.ix.resolve(&self.ix.fns, name, &self.module, self.file) {
            return (symbol(self.ix.module_name(r), name), false);
        }
        if let Some((module, _)) = self.ix.native_fns.get(name) {
            return (format!("native.{module}.{name}"), true);
        }
        (format!("std.{name}"), true)
    }

    /// The function's declaration, when the package has it.
    fn function_decl(&self, name: &str) -> Option<(&'p FnDecl, ItemRef)> {
        let r = self.ix.resolve(&self.ix.fns, name, &self.module, self.file)?;
        match &self.ix.item(r).kind {
            ItemKind::Fn(f) => Some((f, r)),
            _ => None,
        }
    }

    /// Calls the function the file calls `name` with `args`.
    pub(super) fn call_named(
        &mut self,
        fx: &mut Fx,
        name: &str,
        args: &[u32],
        ret: Kind,
        _span: Span,
    ) -> u32 {
        let (sym, native) = self.function_symbol(name);
        if native {
            return self.call_native(fx, &sym, args, Some(ret));
        }
        let sig = self.function_decl(name).map_or(String::new(), |(f, _)| fn_sig(f));
        let imp = self.b.import(ImportKind::Function, &sym, hash8(&sig));
        self.note_hot(fx, &sym);
        let first = if args.is_empty() { 0 } else { self.range(fx, args, None) };
        let d = fx.fb.reg(ret);
        fx.fb.emit(op::CALL, &[d, imp, first, args.len() as u32]);
        d
    }

    pub(super) fn note_hot(&mut self, fx: &Fx, sym: &str) {
        if fx.heat >= Heat::Row {
            self.hot.push((sym.to_string(), fx.heat));
        }
    }

    // ---- Expressions -------------------------------------------------------------------------

    /// A placeholder after a problem: the unit is refused, the code only has to stay well formed.
    pub(super) fn dummy(&mut self, fx: &mut Fx, e: &Expr) -> u32 {
        let k = self.kind_of(e);
        let r = fx.fb.reg(k);
        self.zero(fx, r);
        r
    }

    pub(super) fn expr(&mut self, fx: &mut Fx, e: &Expr) -> u32 {
        let r = self.expr_inner(fx, e);
        // A native read as a property, a static or a function value (`e.httpStatus`, `Date.now`,
        // `Int.self` as a codec): its typed signature, as a call's is noted.
        if matches!(
            e.kind,
            ExprKind::Field(..) | ExprKind::ImplicitMember(_) | ExprKind::Name(_) | ExprKind::KeyPath { .. }
        ) {
            self.note_typed_value(fx, e, r);
        }
        r
    }

    fn note_typed_value(&mut self, fx: &Fx, e: &Expr, r: u32) {
        let code = &fx.fb.code;
        let n = code.len();
        let Some(i) = code[n.saturating_sub(2)..]
            .iter()
            .rev()
            .find(|i| matches!(i.op, op::NATIVE | op::NATIVE_REF) && i.args[0] == r)
        else {
            return;
        };
        let sym = self.b.m.string(self.b.m.imports[i.args[1] as usize].symbol).to_string();
        if !sym.starts_with("std.") {
            return;
        }
        let show = |t: Option<&Ty>| {
            t.map_or_else(|| "_".to_string(), |t| bloom_lang::backend::display(t, &self.file.checked))
        };
        let sig = match (i.op, &e.kind) {
            (op::NATIVE_REF, _) => show(self.ty(e)),
            (_, ExprKind::Field(recv, _)) if i.args[3] == 1 => {
                format!("({}) -> {}", show(self.ty(recv)), show(self.ty(e)))
            }
            (_, ExprKind::KeyPath { .. }) => format!("(String, _, _) -> {}", show(self.ty(e))),
            _ => format!("() -> {}", show(self.ty(e))),
        };
        self.typed.entry(sym).or_default().insert(sig);
    }

    fn expr_inner(&mut self, fx: &mut Fx, e: &Expr) -> u32 {
        match &e.kind {
            ExprKind::Int(n) => {
                let k = self.kind_of(e);
                let r = fx.fb.reg(k);
                match k {
                    Kind::F => {
                        let c = self.b.double(*n as f64);
                        fx.fb.emit(op::CONST, &[r, c]);
                    }
                    Kind::I if i32::try_from(*n).is_ok() => {
                        fx.fb.emit(op::INT, &[r, *n as i32 as u32]);
                    }
                    Kind::I => {
                        let c = self.b.int(*n);
                        fx.fb.emit(op::CONST, &[r, c]);
                    }
                    _ => {
                        // An `Int` literal where an optional or a generic is expected.
                        let i = fx.fb.reg(Kind::I);
                        let c = self.b.int(*n);
                        fx.fb.emit(op::CONST, &[i, c]);
                        fx.fb.emit(op::BOX_I, &[r, i]);
                    }
                }
                r
            }
            ExprKind::Float(f) => {
                let r = fx.fb.reg(Kind::F);
                let c = self.b.double(*f);
                fx.fb.emit(op::CONST, &[r, c]);
                r
            }
            ExprKind::Bool(b) => {
                let r = fx.fb.reg(Kind::B);
                fx.fb.emit(op::BOOL, &[r, *b as u32]);
                r
            }
            ExprKind::None => {
                let r = fx.fb.reg(Kind::R);
                fx.fb.emit(op::NONE, &[r]);
                r
            }
            ExprKind::Unit => {
                let r = fx.fb.reg(Kind::R);
                fx.fb.emit(op::UNIT, &[r]);
                r
            }
            ExprKind::Str { parts, .. } => self.string(fx, e, parts),
            ExprKind::Name(n) => self.name(fx, e, n),
            ExprKind::ImplicitMember(id) => self.implicit_member(fx, e, &id.name),
            ExprKind::Binding(path) => self.binding(fx, e, path),
            ExprKind::Paren(x) => self.expr(fx, x),
            ExprKind::Tuple(items, _) => {
                let vs: Vec<u32> = items.iter().map(|x| self.expr(fx, x)).collect();
                let first = if vs.is_empty() { 0 } else { self.range(fx, &vs, None) };
                let r = fx.fb.reg(Kind::R);
                fx.fb.emit(op::TUPLE, &[r, first, vs.len() as u32]);
                r
            }
            ExprKind::List(items) => self.list(fx, e, items),
            ExprKind::Map(pairs) => {
                let mut vs = Vec::new();
                for (k, v) in pairs {
                    vs.push(self.expr(fx, k));
                    vs.push(self.expr(fx, v));
                }
                let kinds = vec![Kind::R; vs.len()];
                let first = if vs.is_empty() { 0 } else { self.range(fx, &vs, Some(&kinds)) };
                let r = fx.fb.reg(Kind::R);
                fx.fb.emit(op::DICT, &[r, first, vs.len() as u32]);
                r
            }
            ExprKind::Record(entries) => {
                let Some(def) = self.adt_of(self.ty(e)) else {
                    self.no(e.span, "a record that is not a struct");
                    return self.dummy(fx, e);
                };
                let call = record_call(e.span, entries);
                self.construct(fx, e, def, &call)
            }
            ExprKind::Unary(op, x) => self.unary(fx, e, *op, x),
            ExprKind::Binary(op, a, b) => self.binary(fx, e, *op, a, b),
            ExprKind::Ternary(c, a, b) => {
                let k = self.kind_of(e);
                let out = fx.fb.reg(k);
                let cr = self.expr(fx, c);
                let otherwise = fx.fb.jump(op::JF, Some(cr));
                let ar = self.expr(fx, a);
                let ar = self.coerce(fx, ar, k);
                fx.fb.emit(op::MOV, &[out, ar]);
                let end = fx.fb.jump(op::JMP, None);
                fx.fb.land(otherwise);
                let br = self.expr(fx, b);
                let br = self.coerce(fx, br, k);
                fx.fb.emit(op::MOV, &[out, br]);
                fx.fb.land(end);
                out
            }
            ExprKind::Await(x) => self.await_expr(fx, e, x),
            ExprKind::Try(x) => self.try_expr(fx, e, x),
            ExprKind::Force(x) => {
                let v = self.expr(fx, x);
                let v = self.coerce(fx, v, Kind::R);
                let ok = fx.fb.jump(op::JSOME, Some(v));
                let s = self.b.string("unexpectedly found none while unwrapping an optional (`!`)");
                fx.fb.emit(op::TRAP, &[s]);
                fx.fb.land(ok);
                let k = self.kind_of(e);
                self.coerce(fx, v, k)
            }
            ExprKind::Throwing(kind, x) => self.throwing(fx, e, *kind, x),
            ExprKind::Field(base, field) => self.field(fx, e, base, field),
            ExprKind::OptField(base, field) => {
                let _k = self.kind_of(e);
                let out = fx.fb.reg(Kind::R);
                let b = self.expr(fx, base);
                fx.fb.emit(op::MOV, &[out, b]);
                let skip = fx.fb.jump(op::JNONE, Some(b));
                let v = self.field_value(fx, e, b, base, field);
                let v = self.coerce(fx, v, Kind::R);
                fx.fb.emit(op::MOV, &[out, v]);
                fx.fb.land(skip);
                out
            }
            ExprKind::Index(base, index) => self.index(fx, e, base, index),
            ExprKind::OptIndex(base, index) => {
                let out = fx.fb.reg(Kind::R);
                let b = self.expr(fx, base);
                fx.fb.emit(op::MOV, &[out, b]);
                let skip = fx.fb.jump(op::JNONE, Some(b));
                let i = self.expr(fx, index);
                let elem_k = match self.ty(base) {
                    Some(Ty::Option(t)) => match &**t {
                        Ty::List(el) => kind(Some(el)),
                        _ => Kind::R,
                    },
                    _ => Kind::R,
                };
                let v = fx.fb.reg(elem_k);
                fx.fb.emit(op::INDEX, &[v, b, i]);
                let v = self.coerce(fx, v, Kind::R);
                fx.fb.emit(op::MOV, &[out, v]);
                fx.fb.land(skip);
                out
            }
            ExprKind::Call(call) => self.call(fx, e, call),
            ExprKind::Closure(c) => self.closure(fx, e, c, Heat::Cold),
            ExprKind::If(i) => {
                let k = self.kind_of(e);
                let out = fx.fb.reg(k);
                self.if_expr(fx, i, Some(out));
                out
            }
            ExprKind::Match(m) => {
                let k = self.kind_of(e);
                let out = fx.fb.reg(k);
                self.switch(fx, m, Some(out));
                out
            }
            ExprKind::Task(block) => {
                let c = self.thunk(fx, &block.stmts, true, block.span);
                let t = fx.fb.reg(Kind::R);
                fx.fb.emit(op::SPAWN, &[t, c]);
                let u = fx.fb.reg(Kind::R);
                fx.fb.emit(op::UNIT, &[u]);
                u
            }
            ExprKind::CastAs(x, _, forced) => {
                if let Some(cast) = self.file.checked.casts.get(&e.id).cloned() {
                    let v = self.expr(fx, x);
                    let r = self.call_named(fx, &cast, &[v], Kind::R, e.span);
                    if *forced {
                        let ok = fx.fb.jump(op::JSOME, Some(r));
                        let s = self.b.string("`as!` of a value that is not one");
                        fx.fb.emit(op::TRAP, &[s]);
                        fx.fb.land(ok);
                        let k = self.kind_of(e);
                        return self.coerce(fx, r, k);
                    }
                    return r;
                }
                self.no(e.span, "this cast");
                self.dummy(fx, e)
            }
            ExprKind::PartialRange { lo, hi, closed } => {
                let none = |_me: &mut Self, fx: &mut Fx| {
                    let r = fx.fb.reg(Kind::R);
                    fx.fb.emit(op::NONE, &[r]);
                    r
                };
                let l = match lo {
                    Some(x) => {
                        let v = self.expr(fx, x);
                        self.coerce(fx, v, Kind::R)
                    }
                    None => none(self, fx),
                };
                let h = match hi {
                    Some(x) => {
                        let v = self.expr(fx, x);
                        self.coerce(fx, v, Kind::R)
                    }
                    None => none(self, fx),
                };
                let c = fx.fb.reg(Kind::B);
                fx.fb.emit(op::BOOL, &[c, *closed as u32]);
                self.call_native(fx, "std.Range.partial", &[l, h, c], Some(Kind::R))
            }
            ExprKind::InOut(x) => {
                self.no(x.span, "`&x` outside a call's argument");
                self.dummy(fx, e)
            }
            ExprKind::Is(..) => {
                self.no(e.span, "`is` (a TypeScript value's test)");
                self.dummy(fx, e)
            }
            ExprKind::KeyPath { root: _, path, chained }
                if self.file.checked.key_path_fns.contains(&e.id) =>
            {
                let (root, ret) = match self.ty(e) {
                    Some(Ty::Fn(f)) => (f.params.first().map(|p| p.ty.clone()), f.ret.clone()),
                    _ => (None, Ty::Unknown),
                };
                self.key_path_fn(fx, e, root, ret, path, chained)
            }
            ExprKind::KeyPath { root: _, path, chained } if matches!(self.ty(e), Some(Ty::KeyPath(..))) => {
                // A key path as a value: its path, and its getter (the runtime reads through it,
                // never by name).
                let Some(Ty::KeyPath(root, value, writable)) = self.ty(e).cloned() else { unreachable!() };
                let get = self.key_path_fn(fx, e, Some((*root).clone()), (*value).clone(), path, chained);
                let text: Vec<&str> = path.iter().map(|p| p.name.as_str()).collect();
                let name = fx.fb.reg(Kind::R);
                let c = self.b.str_const(&text.join("."));
                fx.fb.emit(op::CONST, &[name, c]);
                if writable {
                    // A stored `var`'s path writes too (`WritableKeyPath`): its setter rebuilds
                    // the root with the field set.
                    let set = self.key_path_set_fn(fx, e, *root, *value, path);
                    return self.call_native(
                        fx,
                        "std.WritableKeyPath.init(path:get:set:)",
                        &[name, get, set],
                        Some(Kind::R),
                    );
                }
                self.call_native(fx, "std.KeyPath.init(path:get:)", &[name, get], Some(Kind::R))
            }
            ExprKind::KeyPath { .. } | ExprKind::KeyPathIndex(..) => {
                self.no(e.span, "key paths");
                self.dummy(fx, e)
            }
            ExprKind::TypeApply { .. } | ExprKind::Spread(_) | ExprKind::Error => {
                self.no(e.span, "this expression");
                self.dummy(fx, e)
            }
        }
    }

    fn string(&mut self, fx: &mut Fx, e: &Expr, parts: &[StrPart]) -> u32 {
        if let [StrPart::Text(t)] = parts {
            return self.text(fx, e, t);
        }
        if parts.is_empty() {
            return self.text(fx, e, "");
        }
        let mut regs = Vec::new();
        for p in parts {
            regs.push(match p {
                StrPart::Text(t) => {
                    let r = fx.fb.reg(Kind::R);
                    let c = self.b.str_const(t);
                    fx.fb.emit(op::CONST, &[r, c]);
                    r
                }
                StrPart::Interp(x) => self.describe(fx, x),
            });
        }
        let first = self.range(fx, &regs, None);
        let r = fx.fb.reg(Kind::R);
        fx.fb.emit(op::CONCAT, &[r, first, regs.len() as u32]);
        r
    }

    /// A string literal, or a design token where one is expected (`"md"`, `"primary/10"`).
    fn text(&mut self, fx: &mut Fx, e: &Expr, t: &str) -> u32 {
        let r = fx.fb.reg(Kind::R);
        if matches!(self.ty(e), Some(Ty::Strings(set)) if set.token) {
            let s = self.b.string(t);
            fx.fb.emit(op::TOKEN, &[r, s]);
        } else {
            let c = self.b.str_const(t);
            fx.fb.emit(op::CONST, &[r, c]);
        }
        r
    }

    /// `"\(x)"`: `x` written as a string interpolation writes it.
    fn describe(&mut self, fx: &mut Fx, x: &Expr) -> u32 {
        let v = self.expr(fx, x);
        match (fx.fb.kind(v), self.ty(x)) {
            (Kind::I, _) => {
                let r = fx.fb.reg(Kind::R);
                fx.fb.emit(op::STR_I, &[r, v]);
                r
            }
            (Kind::F, _) => {
                let r = fx.fb.reg(Kind::R);
                fx.fb.emit(op::STR_F, &[r, v]);
                r
            }
            (Kind::B, _) => {
                let r = fx.fb.reg(Kind::R);
                fx.fb.emit(op::STR_B, &[r, v]);
                r
            }
            (Kind::R, Some(Ty::Str)) => v,
            (Kind::R, _) => self.call_native(fx, "std.String.describing(_:)", &[v], Some(Kind::R)),
        }
    }

    pub(super) fn load_local(&mut self, fx: &mut Fx, l: LocalId, span: Span) -> u32 {
        if let Some(slot) = fx.vars.get(&l).copied() {
            return self.slot_get(fx, slot);
        }
        if let Some(slot) = fx.members.get(&l).copied() {
            return self.slot_get(fx, slot);
        }
        let Some(local) = self.local(l) else {
            self.no(span, "this name");
            let r = fx.fb.reg(Kind::R);
            fx.fb.emit(op::NONE, &[r]);
            return r;
        };
        let k = kind(Some(&local.ty));
        match local.kind {
            LocalKind::Prop | LocalKind::Bound | LocalKind::State => {
                match (fx.frame, self.view_member_index(l)) {
                    (Some(frame), Some((is_state, index))) => {
                        let r = fx.fb.reg(if local.kind == LocalKind::Bound { Kind::R } else { k });
                        fx.fb.emit(if is_state { op::STATE } else { op::PROP }, &[r, frame, index]);
                        if local.kind == LocalKind::Bound {
                            // A `@Binding` reads as its value.
                            let v = self.call_native(fx, "std.Binding.get", &[r], Some(Kind::R));
                            return self.coerce(fx, v, k);
                        }
                        r
                    }
                    _ => {
                        self.no(span, format!("the view member `{}` here", local.name));
                        let r = fx.fb.reg(k);
                        self.zero(fx, r);
                        r
                    }
                }
            }
            LocalKind::ModuleFn => {
                let (sym, native) = self.function_symbol(&local.name);
                let r = fx.fb.reg(Kind::R);
                if native {
                    let n = self.native(fx, &sym, &[], Some(Kind::R));
                    fx.fb.emit(op::NATIVE_REF, &[r, n]);
                } else {
                    let sig = self.function_decl(&local.name).map_or(String::new(), |(f, _)| fn_sig(f));
                    let i = self.b.import(ImportKind::Function, &sym, hash8(&sig));
                    fx.fb.emit(op::FUNC, &[r, i]);
                }
                r
            }
            LocalKind::ModuleConst => self.global_read(fx, &local.name.clone(), k, span),
            // An imported icon or component the native runtime draws (`GlyphMetaHeartpanoFill`).
            LocalKind::Component { .. } => {
                let name = local.name.clone();
                self.call_native(fx, &format!("ui.component.{name}"), &[], Some(Kind::R))
            }
            _ => {
                // A name the checker gave no local of its own here (`self`, `error`, `newValue`).
                if let Some(slot) = fx.named.get(&local.name).copied() {
                    return self.slot_get(fx, slot);
                }
                self.no(span, format!("the name `{}` ({:?})", local.name, local.kind));
                let r = fx.fb.reg(k);
                self.zero(fx, r);
                r
            }
        }
    }

    fn global_read(&mut self, fx: &mut Fx, name: &str, k: Kind, _span: Span) -> u32 {
        let Some(r) = self.ix.resolve(&self.ix.consts, name, &self.module, self.file) else {
            // The standard library's constant.
            return self.call_native(fx, &format!("std.{name}"), &[], Some(k));
        };
        let sym = symbol(self.ix.module_name(r), name);
        let sig = match &self.ix.item(r).kind {
            ItemKind::Const(c) => format!(
                "{} {}",
                if c.mutable { "var" } else { "let" },
                c.ty.as_ref().map_or("_".into(), super::type_text)
            ),
            _ => String::new(),
        };
        let i = self.b.import(ImportKind::Global, &sym, hash8(&sig));
        let out = fx.fb.reg(k);
        fx.fb.emit(op::GLOBAL, &[out, i]);
        out
    }

    fn name(&mut self, fx: &mut Fx, e: &Expr, n: &str) -> u32 {
        if let Some(l) = self.name_local(e) {
            let r = self.load_local(fx, l, e.span);
            let k = self.kind_of(e);
            return if fx.fb.kind(r) == k { r } else { self.coerce(fx, r, k) };
        }
        if let Some(slot) = fx.named.get(n).copied() {
            return self.slot_get(fx, slot);
        }
        // `self` in an `init` that has not made it yet.
        if n == "self"
            && let Some(init) = fx.init.take()
        {
            let r = self.make_self(fx, &init);
            let slot = Slot::Reg(r);
            fx.named.insert("self".into(), slot);
            return r;
        }
        // A static member named through its lowered name (`Post$$self`).
        if self.ix.resolve(&self.ix.consts, n, &self.module, self.file).is_some() {
            let k = self.kind_of(e);
            return self.global_read(fx, n, k, e.span);
        }
        self.no(e.span, format!("the name `{n}`"));
        self.dummy(fx, e)
    }

    fn implicit_member(&mut self, fx: &mut Fx, e: &Expr, name: &str) -> u32 {
        // An icon member written as SwiftUI writes it (`.heart`): its glyph.
        if let Some(form) = self.file.checked.ui_forms.get(&e.id)
            && form.written == "icon"
            && let Some(glyph) = form.detail.clone()
        {
            return self.call_native(fx, &format!("ui.component.{glyph}"), &[], Some(Kind::R));
        }
        if let Some(token) = self.file.checked.swift_tokens.get(&e.id).cloned() {
            let r = fx.fb.reg(Kind::R);
            let s = self.b.string(&token);
            fx.fb.emit(op::TOKEN, &[r, s]);
            return r;
        }
        match self.file.checked.fields.get(&e.id).cloned() {
            Some(FieldRes::Static(n)) => return self.static_value(fx, e, &n),
            Some(FieldRes::StaticGet(n)) => {
                let k = self.kind_of(e);
                return self.call_named(fx, &n, &[], k, e.span);
            }
            _ => {}
        }
        let ty = self.ty(e).cloned();
        let inner = match &ty {
            Some(Ty::Option(t)) => Some((**t).clone()),
            t => t.clone(),
        };
        if name == "none" && matches!(ty, Some(Ty::Option(_))) {
            let r = fx.fb.reg(Kind::R);
            fx.fb.emit(op::NONE, &[r]);
            return r;
        }
        if let Some(def) = self.adt_of(inner.as_ref())
            && let Some(DefKind::Enum(vs)) = self.file.checked.defs.get(def).map(|d| &d.kind)
            && let Some(case) = vs.iter().position(|v| v.name == name)
            && let Some(t) = self.type_index(def)
        {
            let r = fx.fb.reg(Kind::R);
            fx.fb.emit(op::ENUM, &[r, t, case as u32, 0, 0]);
            return r;
        }
        // A static `let` of the expected type (`.default`).
        if let Some(def) = self.adt_of(inner.as_ref()) {
            let owner = self.file.checked.defs[def].name.clone();
            let lowered = bloom_lang::backend::mangle(&owner, name, true);
            if self.ix.resolve(&self.ix.consts, &lowered, &self.module, self.file).is_some() {
                let k = self.kind_of(e);
                return self.global_read(fx, &lowered, k, e.span);
            }
        }
        self.no(e.span, format!("the member `.{name}` here"));
        self.dummy(fx, e)
    }

    fn static_value(&mut self, fx: &mut Fx, e: &Expr, lowered: &str) -> u32 {
        let k = self.kind_of(e);
        if self.ix.resolve(&self.ix.consts, lowered, &self.module, self.file).is_some() {
            return self.global_read(fx, lowered, k, e.span);
        }
        if let Some(stripped) = lowered.strip_suffix("$$self") {
            // `T.self`, a codec: its decoder as a value.
            let (sym, native) = self.function_symbol(&format!("{stripped}$$decode"));
            let r = fx.fb.reg(Kind::R);
            if native {
                let n = self.native(fx, &format!("std.{stripped}$$self"), &[], Some(Kind::R));
                fx.fb.emit(op::NATIVE_REF, &[r, n]);
            } else {
                let i = self.b.import(ImportKind::Function, &sym, hash8(""));
                fx.fb.emit(op::FUNC, &[r, i]);
            }
            return r;
        }
        let (sym, native) = self.function_symbol(lowered);
        let r = fx.fb.reg(Kind::R);
        if native {
            // A static constant of the standard library's (`Double.pi`).
            let n = self.native(fx, &sym, &[], Some(k));
            let out = fx.fb.reg(k);
            fx.fb.emit(op::NATIVE, &[out, n, 0, 0]);
            return out;
        }
        let sig = self.function_decl(lowered).map_or(String::new(), |(f, _)| fn_sig(f));
        let i = self.b.import(ImportKind::Function, &sym, hash8(&sig));
        fx.fb.emit(op::FUNC, &[r, i]);
        r
    }

    fn binding(&mut self, fx: &mut Fx, e: &Expr, _path: &[Ident]) -> u32 {
        let Some((local, fields)) = self.file.checked.bindings.get(&e.id).cloned() else {
            self.no(e.span, "this binding");
            return self.dummy(fx, e);
        };
        let kind_of_local = self.local(local).map(|l| l.kind.clone());
        let base = match (kind_of_local, fx.frame, self.view_member_index(local)) {
            (Some(LocalKind::State), Some(frame), Some((true, index))) => {
                let r = fx.fb.reg(Kind::R);
                fx.fb.emit(op::BINDING, &[r, frame, index]);
                r
            }
            (Some(LocalKind::Bound), Some(frame), Some((false, index))) => {
                let r = fx.fb.reg(Kind::R);
                fx.fb.emit(op::PROP, &[r, frame, index]);
                r
            }
            _ => {
                self.no(e.span, "a binding of this name");
                return self.dummy(fx, e);
            }
        };
        let mut cur = base;
        for f in fields {
            let name = fx.fb.reg(Kind::R);
            let c = self.b.str_const(&f);
            fx.fb.emit(op::CONST, &[name, c]);
            cur = self.call_native(fx, "std.Binding.field", &[cur, name], Some(Kind::R));
        }
        cur
    }

    fn list(&mut self, fx: &mut Fx, e: &Expr, items: &[Expr]) -> u32 {
        let set = self.file.checked.set_literals.contains(&e.id);
        let out = if items.iter().any(|x| matches!(x.kind, ExprKind::Spread(_))) {
            // `[..a, b, ..c]`: runs of items as arrays, joined.
            let mut parts = Vec::new();
            let mut run: Vec<u32> = Vec::new();
            let flush = |me: &mut Self, fx: &mut Fx, run: &mut Vec<u32>, parts: &mut Vec<u32>| {
                if run.is_empty() {
                    return;
                }
                let kinds = vec![Kind::R; run.len()];
                let first = me.range(fx, run, Some(&kinds));
                let r = fx.fb.reg(Kind::R);
                fx.fb.emit(op::LIST, &[r, first, run.len() as u32]);
                parts.push(r);
                run.clear();
            };
            for x in items {
                match &x.kind {
                    ExprKind::Spread(inner) => {
                        flush(self, fx, &mut run, &mut parts);
                        let v = self.expr(fx, inner);
                        parts.push(v);
                    }
                    _ => {
                        let v = self.expr(fx, x);
                        run.push(v);
                    }
                }
            }
            flush(self, fx, &mut run, &mut parts);
            self.call_native(
                fx,
                &format!("std.Array.joined({})", "_:".repeat(parts.len())),
                &parts,
                Some(Kind::R),
            )
        } else {
            let vs: Vec<u32> = items.iter().map(|x| self.expr(fx, x)).collect();
            let kinds = vec![Kind::R; vs.len()];
            let first = if vs.is_empty() { 0 } else { self.range(fx, &vs, Some(&kinds)) };
            let r = fx.fb.reg(Kind::R);
            fx.fb.emit(op::LIST, &[r, first, vs.len() as u32]);
            r
        };
        if set { self.call_native(fx, "std.Set.init(_:)", &[out], Some(Kind::R)) } else { out }
    }

    fn unary(&mut self, fx: &mut Fx, e: &Expr, op_: UnaryOp, x: &Expr) -> u32 {
        if let Some(func) = self.file.checked.operator_calls.get(&e.id).cloned() {
            let v = self.expr(fx, x);
            let k = self.kind_of(e);
            return self.call_named(fx, &func, &[v], k, e.span);
        }
        let v = self.expr(fx, x);
        let (code, k) = match (op_, fx.fb.kind(v)) {
            (UnaryOp::Not, Kind::B) => (op::NOT, Kind::B),
            (UnaryOp::Neg, Kind::I) => (op::NEG_I, Kind::I),
            (UnaryOp::Neg, Kind::F) => (op::NEG_F, Kind::F),
            (UnaryOp::BitNot, Kind::I) => (op::BNOT_I, Kind::I),
            _ => {
                self.no(e.span, "this unary operator's operand");
                return self.dummy(fx, e);
            }
        };
        let r = fx.fb.reg(k);
        fx.fb.emit(code, &[r, v]);
        r
    }

    /// `a op b` of two values of `ty` (`+`, `-`, `*`, `/`, `%`, bits, shifts).
    fn arith(&mut self, fx: &mut Fx, o: BinaryOp, a: u32, b: u32, ty: Option<&Ty>, span: Span) -> u32 {
        let (ka, kb) = (fx.fb.kind(a), fx.fb.kind(b));
        match (o, ty) {
            (BinaryOp::Add, Some(Ty::Str)) => {
                let first = self.range(fx, &[a, b], None);
                let r = fx.fb.reg(Kind::R);
                fx.fb.emit(op::CONCAT, &[r, first, 2]);
                return r;
            }
            (BinaryOp::Add, Some(Ty::List(_))) => {
                return self.call_native(fx, "std.Array.joined(_:_:)", &[a, b], Some(Kind::R));
            }
            _ => {}
        }
        let int = ka == Kind::I && kb == Kind::I;
        let float = ka == Kind::F && kb == Kind::F;
        let code = match o {
            BinaryOp::Add if int => op::ADD_I,
            BinaryOp::Sub if int => op::SUB_I,
            BinaryOp::Mul if int => op::MUL_I,
            BinaryOp::Div if int => op::DIV_I,
            BinaryOp::Rem if int => op::REM_I,
            BinaryOp::WrapAdd if int => op::WADD_I,
            BinaryOp::WrapSub if int => op::WSUB_I,
            BinaryOp::WrapMul if int => op::WMUL_I,
            BinaryOp::BitAnd if int => op::AND_I,
            BinaryOp::BitOr if int => op::OR_I,
            BinaryOp::BitXor if int => op::XOR_I,
            BinaryOp::Shl if int => op::SHL_I,
            BinaryOp::Shr if int => op::SHR_I,
            BinaryOp::Add if float => op::ADD_F,
            BinaryOp::Sub if float => op::SUB_F,
            BinaryOp::Mul if float => op::MUL_F,
            BinaryOp::Div if float => op::DIV_F,
            BinaryOp::Rem if float => op::REM_F,
            _ => {
                self.no(span, format!("`{}` on these operands", o.text()));
                let r = fx.fb.reg(ka);
                self.zero(fx, r);
                return r;
            }
        };
        let r = fx.fb.reg(if float { Kind::F } else { Kind::I });
        fx.fb.emit(code, &[r, a, b]);
        r
    }

    fn binary(&mut self, fx: &mut Fx, e: &Expr, o: BinaryOp, a: &Expr, b: &Expr) -> u32 {
        if let Some(func) = self.file.checked.operator_calls.get(&e.id).cloned() {
            let av = self.expr(fx, a);
            let bv = self.expr(fx, b);
            let k = self.kind_of(e);
            return self.call_named(fx, &func, &[av, bv], k, e.span);
        }
        match o {
            BinaryOp::And | BinaryOp::Or => {
                let out = fx.fb.reg(Kind::B);
                let av = self.expr(fx, a);
                fx.fb.emit(op::MOV, &[out, av]);
                let done = fx.fb.jump(if o == BinaryOp::And { op::JF } else { op::JT }, Some(out));
                let bv = self.expr(fx, b);
                fx.fb.emit(op::MOV, &[out, bv]);
                fx.fb.land(done);
                out
            }
            BinaryOp::Default => {
                let k = self.kind_of(e);
                let out = fx.fb.reg(k);
                let av = self.expr(fx, a);
                let av = self.coerce(fx, av, Kind::R);
                let fallback = fx.fb.jump(op::JNONE, Some(av));
                let unwrapped = self.coerce(fx, av, k);
                fx.fb.emit(op::MOV, &[out, unwrapped]);
                let end = fx.fb.jump(op::JMP, None);
                fx.fb.land(fallback);
                let bv = self.expr(fx, b);
                let bv = self.coerce(fx, bv, k);
                fx.fb.emit(op::MOV, &[out, bv]);
                fx.fb.land(end);
                out
            }
            BinaryOp::HalfOpen | BinaryOp::Closed => {
                let av = self.expr(fx, a);
                let bv = self.expr(fx, b);
                let av = self.coerce(fx, av, Kind::R);
                let bv = self.coerce(fx, bv, Kind::R);
                let c = fx.fb.reg(Kind::B);
                fx.fb.emit(op::BOOL, &[c, (o == BinaryOp::Closed) as u32]);
                self.call_native(fx, "std.Range.init(_:_:closed:)", &[av, bv, c], Some(Kind::R))
            }
            BinaryOp::Eq | BinaryOp::Ne => {
                let r = self.equality(fx, a, b);
                if o == BinaryOp::Ne {
                    let n = fx.fb.reg(Kind::B);
                    fx.fb.emit(op::NOT, &[n, r]);
                    n
                } else {
                    r
                }
            }
            BinaryOp::Identical | BinaryOp::NotIdentical => {
                let av = self.expr(fx, a);
                let bv = self.expr(fx, b);
                let av = self.coerce(fx, av, Kind::R);
                let bv = self.coerce(fx, bv, Kind::R);
                let r = fx.fb.reg(Kind::B);
                fx.fb.emit(op::ID_R, &[r, av, bv]);
                if o == BinaryOp::NotIdentical {
                    fx.fb.emit(op::NOT, &[r, r]);
                }
                r
            }
            BinaryOp::Lt | BinaryOp::Le | BinaryOp::Gt | BinaryOp::Ge => self.compare(fx, e, o, a, b),
            _ if self.file.checked.date_arithmetic.contains(&e.id) => {
                let av = self.expr(fx, a);
                let bv = self.expr(fx, b);
                let name =
                    if o == BinaryOp::Add { "std.Date.adding(_:)" } else { "std.Date.subtracting(_:)" };
                self.call_native(fx, name, &[av, bv], Some(Kind::R))
            }
            _ => {
                let av = self.expr(fx, a);
                let bv = self.expr(fx, b);
                let ty = self.ty(e);
                self.arith(fx, o, av, bv, ty, e.span)
            }
        }
    }

    fn equality(&mut self, fx: &mut Fx, a: &Expr, b: &Expr) -> u32 {
        // `x == none`: a presence test.
        let none_side = match (&a.kind, &b.kind) {
            (_, ExprKind::None) => Some(a),
            (ExprKind::None, _) => Some(b),
            _ => None,
        };
        let r = fx.fb.reg(Kind::B);
        if let Some(x) = none_side {
            let v = self.expr(fx, x);
            let v = self.coerce(fx, v, Kind::R);
            let n = fx.fb.reg(Kind::R);
            fx.fb.emit(op::NONE, &[n]);
            fx.fb.emit(op::EQ_R, &[r, v, n]);
            return r;
        }
        let av = self.expr(fx, a);
        let bv = self.expr(fx, b);
        let (ka, kb) = (fx.fb.kind(av), fx.fb.kind(bv));
        let code = match (ka, kb) {
            (Kind::I, Kind::I) => op::EQ_I,
            (Kind::F, Kind::F) => op::EQ_F,
            (Kind::B, Kind::B) => op::EQ_B,
            _ => {
                let av = self.coerce(fx, av, Kind::R);
                let bv = self.coerce(fx, bv, Kind::R);
                fx.fb.emit(op::EQ_R, &[r, av, bv]);
                return r;
            }
        };
        fx.fb.emit(code, &[r, av, bv]);
        r
    }

    fn compare(&mut self, fx: &mut Fx, e: &Expr, o: BinaryOp, a: &Expr, b: &Expr) -> u32 {
        let av = self.expr(fx, a);
        let bv = self.expr(fx, b);
        let (ka, kb) = (fx.fb.kind(av), fx.fb.kind(bv));
        let r = fx.fb.reg(Kind::B);
        if ka == kb && matches!(ka, Kind::I | Kind::F) {
            let code = match (o, ka) {
                (BinaryOp::Lt, Kind::I) => op::LT_I,
                (BinaryOp::Le, Kind::I) => op::LE_I,
                (BinaryOp::Gt, Kind::I) => op::GT_I,
                (BinaryOp::Ge, Kind::I) => op::GE_I,
                (BinaryOp::Lt, _) => op::LT_F,
                (BinaryOp::Le, _) => op::LE_F,
                (BinaryOp::Gt, _) => op::GT_F,
                _ => op::GE_F,
            };
            fx.fb.emit(code, &[r, av, bv]);
            return r;
        }
        // Through `<` alone, as Swift's `Comparable` does: `a > b` is `b < a`, `a <= b` is
        // `!(b < a)`, `a >= b` is `!(a < b)`.
        let (x, y, negate) = match o {
            BinaryOp::Lt => (av, bv, false),
            BinaryOp::Gt => (bv, av, false),
            BinaryOp::Le => (bv, av, true),
            _ => (av, bv, true),
        };
        let lt = match self.file.checked.orderings.get(&e.id).cloned() {
            Some(bloom_lang::backend::Ordering::Lt(func)) => {
                self.call_named(fx, &func, &[x, y], Kind::B, e.span)
            }
            Some(bloom_lang::backend::Ordering::Cases(def)) => match self.type_index(def) {
                Some(t) => {
                    let (cx, cy) = (fx.fb.reg(Kind::I), fx.fb.reg(Kind::I));
                    fx.fb.emit(op::CASE, &[cx, x, t]);
                    fx.fb.emit(op::CASE, &[cy, y, t]);
                    let out = fx.fb.reg(Kind::B);
                    fx.fb.emit(op::LT_I, &[out, cx, cy]);
                    out
                }
                None => {
                    self.no(e.span, "this comparison");
                    fx.fb.reg(Kind::B)
                }
            },
            Some(bloom_lang::backend::Ordering::Native) | None => {
                let x = self.coerce(fx, x, Kind::R);
                let y = self.coerce(fx, y, Kind::R);
                self.call_native(fx, "std.Comparable.lessThan(_:_:)", &[x, y], Some(Kind::B))
            }
            Some(_) => {
                self.no(e.span, "a generic or tuple comparison");
                fx.fb.reg(Kind::B)
            }
        };
        if negate {
            fx.fb.emit(op::NOT, &[r, lt]);
        } else {
            fx.fb.emit(op::MOV, &[r, lt]);
        }
        r
    }

    fn await_expr(&mut self, fx: &mut Fx, e: &Expr, x: &Expr) -> u32 {
        // `await t` of an `async let`: the task's result.
        if let ExprKind::Name(_) = &x.kind
            && let Some(l) = self.name_local(x)
            && self.file.checked.async_lets.contains(&l)
        {
            let t = self.load_local(fx, l, x.span);
            let k = self.kind_of(e);
            let r = fx.fb.reg(k);
            fx.fb.emit(op::AWAIT, &[r, t]);
            return r;
        }
        if let ExprKind::Tuple(items, _) = &x.kind
            && self.file.checked.await_all.contains(&e.id)
        {
            let mut vs = Vec::new();
            for it in items {
                let t = self.expr(fx, it);
                let r = fx.fb.reg(Kind::R);
                fx.fb.emit(op::AWAIT, &[r, t]);
                vs.push(r);
            }
            let first = self.range(fx, &vs, None);
            let r = fx.fb.reg(Kind::R);
            fx.fb.emit(op::TUPLE, &[r, first, vs.len() as u32]);
            return r;
        }
        match self.file.checked.awaits.get(&e.id) {
            Some(AwaitRes::Ts) => {
                self.no(e.span, "awaiting a TypeScript promise");
                self.dummy(fx, e)
            }
            // A Bloom `async` call suspends where it is called: `await` adds nothing.
            _ => self.expr(fx, x),
        }
    }

    /// `x?`: the value, or an early return of the `none` (or the error).
    fn try_expr(&mut self, fx: &mut Fx, e: &Expr, x: &Expr) -> u32 {
        let v = self.expr(fx, x);
        let v = self.coerce(fx, v, Kind::R);
        let k = self.kind_of(e);
        match self.file.checked.tries.get(&e.id) {
            Some(TryRes::Option) => {
                let ok = fx.fb.jump(op::JSOME, Some(v));
                let n = fx.fb.reg(Kind::R);
                fx.fb.emit(op::NONE, &[n]);
                self.ret(fx, Some(n));
                fx.fb.land(ok);
                self.coerce(fx, v, k)
            }
            Some(TryRes::Result) | Some(TryRes::Throw) => {
                let ok = self.call_native(fx, "std.Result.isSuccess", &[v], Some(Kind::B));
                let skip = fx.fb.jump(op::JT, Some(ok));
                let err = self.call_native(fx, "std.Result.failure", &[v], Some(Kind::R));
                if matches!(self.file.checked.tries.get(&e.id), Some(TryRes::Throw)) {
                    fx.fb.emit(op::THROW, &[err]);
                } else {
                    let back = self.call_native(fx, "std.Result.init(failure:)", &[err], Some(Kind::R));
                    self.ret(fx, Some(back));
                }
                fx.fb.land(skip);
                let value = self.call_native(fx, "std.Result.success", &[v], Some(Kind::R));
                self.coerce(fx, value, k)
            }
            None => {
                self.no(e.span, "this `?`");
                self.dummy(fx, e)
            }
        }
    }

    /// `try f()`, `try? f()`, `try! f()`.
    fn throwing(&mut self, fx: &mut Fx, e: &Expr, k: TryKind, x: &Expr) -> u32 {
        match k {
            TryKind::Plain => self.expr(fx, x),
            TryKind::Optional | TryKind::Force => {
                let want = if k == TryKind::Optional { Kind::R } else { self.kind_of(e) };
                let out = fx.fb.reg(want);
                let start = fx.fb.here();
                let v = self.expr(fx, x);
                let v = self.coerce(fx, v, want);
                fx.fb.emit(op::MOV, &[out, v]);
                let end = fx.fb.here();
                let done = fx.fb.jump(op::JMP, None);
                let err = fx.fb.reg(Kind::R);
                let target = fx.fb.here();
                fx.fb.handlers.insert(0, Handler { start, end, target, reg: err });
                if k == TryKind::Optional {
                    fx.fb.emit(op::NONE, &[out]);
                } else {
                    let s = self.b.string("`try!` of a call that threw");
                    fx.fb.emit(op::TRAP, &[s]);
                }
                fx.fb.land(done);
                out
            }
        }
    }

    fn field(&mut self, fx: &mut Fx, e: &Expr, base: &Expr, field: &Ident) -> u32 {
        // Values that are not a field of `base`'s value: statics, enum cases, tokens.
        if let Some(token) = self.file.checked.swift_tokens.get(&e.id).cloned() {
            let r = fx.fb.reg(Kind::R);
            let s = self.b.string(&token);
            fx.fb.emit(op::TOKEN, &[r, s]);
            return r;
        }
        match self.file.checked.fields.get(&e.id).cloned() {
            Some(FieldRes::EnumCase(def, case)) => {
                let Some(t) = self.type_index(def) else {
                    self.no(e.span, "this enum");
                    return self.dummy(fx, e);
                };
                let r = fx.fb.reg(Kind::R);
                fx.fb.emit(op::ENUM, &[r, t, case as u32, 0, 0]);
                return r;
            }
            Some(FieldRes::Static(name)) => return self.static_value(fx, e, &name),
            Some(FieldRes::StaticGet(name)) => {
                let k = self.kind_of(e);
                return self.call_named(fx, &name, &[], k, e.span);
            }
            Some(FieldRes::TaskCancelled) => {
                return self.call_native(fx, "std.Task.isCancelled", &[], Some(Kind::B));
            }
            _ => {}
        }
        if let Some(init) = &fx.init
            && matches!(&base.kind, ExprKind::Name(n) if n == "self")
            && let Some((_, r)) = init.fields.iter().find(|(n, _)| *n == field.name)
        {
            return *r;
        }
        let b = self.expr(fx, base);
        self.field_value(fx, e, b, base, field)
    }

    /// `b.field`, with `b` already in a register.
    fn field_value(&mut self, fx: &mut Fx, e: &Expr, b: u32, base: &Expr, field: &Ident) -> u32 {
        let k = self.kind_of(e);
        // A field the lowering made (`posts[i].likes` of `self.posts`): a stored field when its
        // base's type has one.
        let res = self.file.checked.fields.get(&e.id).cloned().or_else(|| {
            let base_ty = self.ty(base).cloned();
            self.field_in(base_ty.as_ref(), &field.name).map(|_| FieldRes::Field)
        });
        match res {
            Some(FieldRes::Field) => {
                let base_ty = match self.ty(base) {
                    Some(Ty::Option(t)) => Some((**t).clone()),
                    t => t.cloned(),
                };
                if let Some(Ty::Tuple(_, labels)) = &base_ty
                    && let Some(i) = labels.index(&field.name)
                {
                    let r = fx.fb.reg(k);
                    fx.fb.emit(op::ELEM, &[r, b, i as u32]);
                    return r;
                }
                let Some((t, index, _)) = self.field_in(base_ty.as_ref(), &field.name) else {
                    self.no(e.span, format!("the field `.{}` of this type", field.name));
                    return self.dummy(fx, e);
                };
                let r = fx.fb.reg(k);
                fx.fb.emit(op::GET, &[r, b, t, index]);
                r
            }
            Some(FieldRes::Index(i)) => {
                let r = fx.fb.reg(k);
                fx.fb.emit(op::ELEM, &[r, b, i as u32]);
                r
            }
            Some(FieldRes::Prop { recv: Recv::List, name: "count" }) => {
                let r = fx.fb.reg(Kind::I);
                fx.fb.emit(op::LEN, &[r, b]);
                r
            }
            Some(FieldRes::Prop { recv, name }) => {
                let sym = format!("std.{}.{name}", recv_name(recv));
                self.call_native(fx, &sym, &[b], Some(k))
            }
            Some(FieldRes::Extension(func)) => self.call_named(fx, &func, &[b], k, e.span),
            Some(FieldRes::RawValue) => self.call_native(fx, "std.RawRepresentable.rawValue", &[b], Some(k)),
            Some(FieldRes::ErrorField) => self.call_native(fx, "std.Error.message", &[b], Some(Kind::R)),
            Some(FieldRes::Witness { .. }) => {
                self.no(e.span, "a protocol requirement read through its witness");
                self.dummy(fx, e)
            }
            other => {
                self.no(e.span, format!("the field `.{}` ({other:?})", field.name));
                self.dummy(fx, e)
            }
        }
    }

    fn index(&mut self, fx: &mut Fx, e: &Expr, base: &Expr, index: &Expr) -> u32 {
        let k = self.kind_of(e);
        let b = self.expr(fx, base);
        let i = self.expr(fx, index);
        match self.ty(base) {
            Some(Ty::List(_)) if fx.fb.kind(i) == Kind::I => {
                let r = fx.fb.reg(k);
                fx.fb.emit(op::INDEX, &[r, b, i]);
                r
            }
            Some(Ty::List(_)) => self.call_native(fx, "std.Array.subscript(_:)", &[b, i], Some(k)),
            Some(Ty::Map(_) | Ty::Dict(..)) => {
                let i = self.coerce(fx, i, Kind::R);
                self.call_native(fx, "std.Dictionary.subscript(_:)", &[b, i], Some(k))
            }
            Some(Ty::Str) => self.call_native(fx, "std.String.subscript(_:)", &[b, i], Some(k)),
            _ => {
                self.no(e.span, "a subscript of this type");
                self.dummy(fx, e)
            }
        }
    }

    // ---- Control flow as values ------------------------------------------------------------

    /// The failure jumps of a condition: the code after it runs when it holds, its bindings bound.
    fn cond(&mut self, fx: &mut Fx, c: &Cond) -> Vec<usize> {
        match c {
            Cond::Expr(e) => {
                let r = self.expr(fx, e);
                vec![fx.fb.jump(op::JF, Some(r))]
            }
            Cond::Let(p, e) => {
                let v = self.expr(fx, e);
                let v = self.coerce(fx, v, Kind::R);
                let mut fails = vec![fx.fb.jump(op::JNONE, Some(v))];
                let inner = match self.ty(e) {
                    Some(Ty::Option(t)) => Some((**t).clone()),
                    t => t.cloned(),
                };
                fails.extend(self.pattern(fx, p, v, inner.as_ref()));
                fails
            }
            Cond::Case(p, e) => {
                let v = self.expr(fx, e);
                let ty = self.ty(e).cloned();
                self.pattern(fx, p, v, ty.as_ref())
            }
            Cond::List(cs) => cs.iter().flat_map(|c| self.cond(fx, c)).collect(),
        }
    }

    /// `if`: with `out`, each branch's last expression is its value.
    fn if_expr(&mut self, fx: &mut Fx, i: &IfExpr, out: Option<u32>) {
        self.open_scope(fx);
        let fails = self.cond(fx, &i.cond);
        self.branch(fx, &i.then, out);
        self.close_scope(fx);
        let end = fx.fb.jump(op::JMP, None);
        for f in fails {
            fx.fb.land(f);
        }
        match i.otherwise.as_deref() {
            None => {
                if let Some(o) = out {
                    self.zero(fx, o);
                }
            }
            Some(Else::Block(b)) => self.branch(fx, b, out),
            Some(Else::If(e)) => match (&e.kind, out) {
                (ExprKind::If(inner), _) => self.if_expr(fx, inner, out),
                (_, Some(o)) => {
                    let r = self.expr(fx, e);
                    let r = self.coerce(fx, r, fx.fb.kind(o));
                    fx.fb.emit(op::MOV, &[o, r]);
                }
                (_, None) => self.effect(fx, e),
            },
        }
        fx.fb.land(end);
    }

    /// A branch's block; with `out`, its last expression's value is moved there.
    fn branch(&mut self, fx: &mut Fx, b: &Block, out: Option<u32>) {
        self.open_scope(fx);
        let n = b.stmts.len();
        for (i, s) in b.stmts.iter().enumerate() {
            if let (Some(o), true, StmtKind::Expr(e)) = (out, i + 1 == n, &s.kind)
                && !matches!(self.ty(e), Some(Ty::Never))
            {
                let r = self.expr(fx, e);
                let r = self.coerce(fx, r, fx.fb.kind(o));
                fx.fb.emit(op::MOV, &[o, r]);
                continue;
            }
            self.stmt(fx, s);
        }
        self.close_scope(fx);
    }

    /// `switch`: each arm's pattern tested in turn; with `out`, the arm's value.
    fn switch(&mut self, fx: &mut Fx, m: &MatchExpr, out: Option<u32>) {
        let v = self.expr(fx, &m.scrutinee);
        let subject = fx.fb.reg(fx.fb.kind(v));
        fx.fb.emit(op::MOV, &[subject, v]);
        let ty = self.ty(&m.scrutinee).cloned();
        if let Some(table) = self.case_table(m, ty.as_ref()) {
            return self.jump_table(fx, m, out, subject, table);
        }
        fx.loops.push(Loop {
            label: None,
            breaks: Vec::new(),
            continues: Vec::new(),
            depth: fx.scopes.len(),
            switch: true,
        });
        let mut ends = Vec::new();
        for arm in &m.arms {
            self.open_scope(fx);
            let mut fails = self.pattern(fx, &arm.pattern, subject, ty.as_ref());
            if let Some(g) = &arm.guard {
                let r = self.expr(fx, g);
                fails.push(fx.fb.jump(op::JF, Some(r)));
            }
            match &arm.body {
                ArmBody::Expr(e) => match out {
                    Some(o) if !matches!(self.ty(e), Some(Ty::Never)) => {
                        let r = self.expr(fx, e);
                        let r = self.coerce(fx, r, fx.fb.kind(o));
                        fx.fb.emit(op::MOV, &[o, r]);
                    }
                    _ => self.stmt(fx, &Stmt { kind: StmtKind::Expr(e.clone()), span: e.span }),
                },
                ArmBody::Block(b) => {
                    self.branch(fx, b, out);
                }
            }
            self.close_scope(fx);
            ends.push(fx.fb.jump(op::JMP, None));
            for f in fails {
                fx.fb.land(f);
            }
        }
        // The checker proved the arms exhaustive.
        let s = self.b.string("no `switch` case matched");
        fx.fb.emit(op::TRAP, &[s]);
        for e in ends {
            fx.fb.land(e);
        }
        let l = fx.loops.pop().expect("the switch");
        for b in l.breaks {
            fx.fb.land(b);
        }
    }

    /// A `switch` over an enum's plain cases (`case .a, .b:`, a last `default`), with no guard:
    /// each arm's case indices, the enum's type and its case count.
    fn case_table(&mut self, m: &MatchExpr, ty: Option<&Ty>) -> Option<(u32, usize, Vec<Vec<usize>>)> {
        let def = self.adt_of(ty)?;
        let DefKind::Enum(variants) = &self.file.checked.defs.get(def)?.kind else { return None };
        let variants = variants.clone();
        let mut arms = Vec::new();
        for (i, arm) in m.arms.iter().enumerate() {
            if arm.guard.is_some() {
                return None;
            }
            let mut cases = Vec::new();
            let alts: Vec<&Pattern> = match &arm.pattern.kind {
                PatternKind::Or(ps) => ps.iter().collect(),
                _ => vec![&arm.pattern],
            };
            for p in alts {
                match &p.kind {
                    PatternKind::Case { name, args: None, .. } => {
                        cases.push(variants.iter().position(|v| v.name == name.name)?)
                    }
                    PatternKind::Wildcard if i + 1 == m.arms.len() => {}
                    _ => return None,
                }
            }
            arms.push(cases);
        }
        let t = self.type_index(def)?;
        Some((t, variants.len(), arms))
    }

    /// `CASE` once, then `SWITCH` to the arm of the case.
    fn jump_table(
        &mut self,
        fx: &mut Fx,
        m: &MatchExpr,
        out: Option<u32>,
        subject: u32,
        (t, n, arms): (u32, usize, Vec<Vec<usize>>),
    ) {
        let c = fx.fb.reg(Kind::I);
        fx.fb.emit(op::CASE, &[c, subject, t]);
        let mut args = vec![c, u32::MAX, n as u32];
        args.extend(std::iter::repeat_n(u32::MAX, n));
        let at = fx.fb.emit(op::SWITCH, &args);
        fx.loops.push(Loop {
            label: None,
            breaks: Vec::new(),
            continues: Vec::new(),
            depth: fx.scopes.len(),
            switch: true,
        });
        let mut targets = vec![None; n];
        let mut default = None;
        let mut ends = Vec::new();
        for (arm, cases) in m.arms.iter().zip(&arms) {
            let here = fx.fb.here();
            if cases.is_empty() {
                default = Some(here);
            }
            for c in cases {
                targets[*c].get_or_insert(here);
            }
            self.open_scope(fx);
            match &arm.body {
                ArmBody::Expr(e) => match out {
                    Some(o) if !matches!(self.ty(e), Some(Ty::Never)) => {
                        let r = self.expr(fx, e);
                        let r = self.coerce(fx, r, fx.fb.kind(o));
                        fx.fb.emit(op::MOV, &[o, r]);
                    }
                    _ => self.stmt(fx, &Stmt { kind: StmtKind::Expr(e.clone()), span: e.span }),
                },
                ArmBody::Block(b) => self.branch(fx, b, out),
            }
            self.close_scope(fx);
            ends.push(fx.fb.jump(op::JMP, None));
        }
        let trap = fx.fb.here();
        let s = self.b.string("no `switch` case matched");
        fx.fb.emit(op::TRAP, &[s]);
        let default = default.unwrap_or(trap);
        let code = &mut fx.fb.code[at];
        code.args[1] = default;
        for (i, t) in targets.iter().enumerate() {
            code.args[3 + i] = t.unwrap_or(default);
        }
        for e in ends {
            fx.fb.land(e);
        }
        let l = fx.loops.pop().expect("the switch");
        for b in l.breaks {
            fx.fb.land(b);
        }
    }

    // ---- Patterns ----------------------------------------------------------------------------

    /// Binds a pattern that cannot fail (`let (a, b) = t`, `for p in xs`).
    fn destructure(&mut self, fx: &mut Fx, p: &Pattern, v: u32, ty: Option<&Ty>, _span: Option<Span>) {
        let fails = self.pattern(fx, p, v, ty);
        if !fails.is_empty() {
            // A refutable pattern where none may fail: the checker allows none, so trap.
            let ok = fx.fb.jump(op::JMP, None);
            for f in fails {
                fx.fb.land(f);
            }
            let s = self.b.string("a pattern did not match");
            fx.fb.emit(op::TRAP, &[s]);
            fx.fb.land(ok);
        }
    }

    /// Tests `v` (of `ty`) against `p`, binding its names; the jumps taken when it does not match.
    fn pattern(&mut self, fx: &mut Fx, p: &Pattern, v: u32, ty: Option<&Ty>) -> Vec<usize> {
        match &p.kind {
            PatternKind::Wildcard => Vec::new(),
            PatternKind::Bind(name) => {
                let local =
                    self.decl(name.span).or_else(|| self.file.checked.pattern_locals.get(&p.span).copied());
                self.bind(fx, local, &name.name, v);
                Vec::new()
            }
            PatternKind::None => {
                let v = self.coerce(fx, v, Kind::R);
                vec![fx.fb.jump(op::JSOME, Some(v))]
            }
            PatternKind::Literal(e) => {
                let lit = self.expr(fx, e);
                let r = fx.fb.reg(Kind::B);
                let (kv, kl) = (fx.fb.kind(v), fx.fb.kind(lit));
                let code = match (kv, kl) {
                    (Kind::I, Kind::I) => op::EQ_I,
                    (Kind::F, Kind::F) => op::EQ_F,
                    (Kind::B, Kind::B) => op::EQ_B,
                    _ => op::EQ_R,
                };
                let (a, b) = if code == op::EQ_R {
                    (self.coerce(fx, v, Kind::R), self.coerce(fx, lit, Kind::R))
                } else {
                    (v, lit)
                };
                fx.fb.emit(code, &[r, a, b]);
                vec![fx.fb.jump(op::JF, Some(r))]
            }
            PatternKind::Range { lo, hi, closed } => {
                let mut fails = Vec::new();
                let k = fx.fb.kind(v);
                if !matches!(k, Kind::I | Kind::F) {
                    self.no(p.span, "a range pattern of this type");
                    return fails;
                }
                let r = fx.fb.reg(Kind::B);
                if let Some(lo) = lo {
                    let l = self.expr(fx, lo);
                    fx.fb.emit(if k == Kind::I { op::GE_I } else { op::GE_F }, &[r, v, l]);
                    fails.push(fx.fb.jump(op::JF, Some(r)));
                }
                if let Some(hi) = hi {
                    let h = self.expr(fx, hi);
                    let code = match (k, *closed) {
                        (Kind::I, true) => op::LE_I,
                        (Kind::I, false) => op::LT_I,
                        (_, true) => op::LE_F,
                        (_, false) => op::LT_F,
                    };
                    fx.fb.emit(code, &[r, v, h]);
                    fails.push(fx.fb.jump(op::JF, Some(r)));
                }
                fails
            }
            PatternKind::Case { name, args, .. } => {
                self.case_pattern(fx, p, &name.name, args.as_deref(), v, ty)
            }
            PatternKind::Tuple(ps) => {
                let items: Vec<Ty> = match ty {
                    Some(Ty::Tuple(items, _)) => items.clone(),
                    _ => Vec::new(),
                };
                let mut fails = Vec::new();
                for (i, sub) in ps.iter().enumerate() {
                    let et = items.get(i);
                    let k = kind(et);
                    let r = fx.fb.reg(k);
                    fx.fb.emit(op::ELEM, &[r, v, i as u32]);
                    fails.extend(self.pattern(fx, sub, r, et));
                }
                fails
            }
            PatternKind::Record(fields) => {
                let mut fails = Vec::new();
                for (name, sub) in fields {
                    let Some((t, index, fty)) = self.field_in(ty, &name.name) else {
                        self.no(p.span, format!("the field `{}` in this pattern", name.name));
                        return fails;
                    };
                    let k = kind(fty.as_ref());
                    let r = fx.fb.reg(k);
                    fx.fb.emit(op::GET, &[r, v, t, index]);
                    match sub {
                        Some(sp) => fails.extend(self.pattern(fx, sp, r, fty.as_ref())),
                        None => {
                            let local = self.decl(name.span);
                            self.bind(fx, local, &name.name, r);
                        }
                    }
                }
                fails
            }
            PatternKind::Or(ps) => {
                let mut binds = false;
                for sub in ps {
                    binds |= pattern_binds(sub);
                }
                if binds {
                    self.no(p.span, "an `|` pattern that binds names");
                    return Vec::new();
                }
                let mut oks = Vec::new();
                let mut last_fails = Vec::new();
                for (i, sub) in ps.iter().enumerate() {
                    let fails = self.pattern(fx, sub, v, ty);
                    if i + 1 == ps.len() {
                        last_fails = fails;
                    } else {
                        oks.push(fx.fb.jump(op::JMP, None));
                        for f in fails {
                            fx.fb.land(f);
                        }
                    }
                }
                for o in oks {
                    fx.fb.land(o);
                }
                last_fails
            }
        }
    }

    fn case_pattern(
        &mut self,
        fx: &mut Fx,
        p: &Pattern,
        name: &str,
        args: Option<&[Pattern]>,
        v: u32,
        ty: Option<&Ty>,
    ) -> Vec<usize> {
        // `.some(x)` of an optional.
        if let Some(Ty::Option(inner)) = ty {
            if name == "some" {
                let v = self.coerce(fx, v, Kind::R);
                let mut fails = vec![fx.fb.jump(op::JNONE, Some(v))];
                if let Some([sub]) = args {
                    let k = kind(Some(inner));
                    let u = self.coerce(fx, v, k);
                    fails.extend(self.pattern(fx, sub, u, Some(inner)));
                }
                return fails;
            }
            if name == "none" {
                let v = self.coerce(fx, v, Kind::R);
                return vec![fx.fb.jump(op::JSOME, Some(v))];
            }
            // `case .ready?`-style: a case of the optional's enum.
            let v = self.coerce(fx, v, Kind::R);
            let mut fails = vec![fx.fb.jump(op::JNONE, Some(v))];
            fails.extend(self.case_pattern(fx, p, name, args, v, Some(inner)));
            return fails;
        }
        let Some(def) = self.adt_of(ty) else {
            self.no(p.span, format!("the case pattern `.{name}` on this type"));
            return Vec::new();
        };
        let Some(DefKind::Enum(variants)) = self.file.checked.defs.get(def).map(|d| d.kind.clone()) else {
            self.no(p.span, format!("the case pattern `.{name}` on this type"));
            return Vec::new();
        };
        let Some(case) = variants.iter().position(|x| x.name == name) else {
            self.no(p.span, format!("the case `.{name}`"));
            return Vec::new();
        };
        let Some(t) = self.type_index(def) else { return Vec::new() };
        let c = fx.fb.reg(Kind::I);
        fx.fb.emit(op::CASE, &[c, v, t]);
        let want = fx.fb.reg(Kind::I);
        fx.fb.emit(op::INT, &[want, case as u32]);
        let same = fx.fb.reg(Kind::B);
        fx.fb.emit(op::EQ_I, &[same, c, want]);
        let mut fails = vec![fx.fb.jump(op::JF, Some(same))];
        if let Some(subs) = args {
            let payload = &variants[case].payload;
            for (i, sub) in subs.iter().enumerate() {
                let pty = payload.get(i).map(|(_, t)| t.clone());
                let k = kind(pty.as_ref());
                let r = fx.fb.reg(k);
                fx.fb.emit(op::PAYLOAD, &[r, v, t, case as u32, i as u32]);
                fails.extend(self.pattern(fx, sub, r, pty.as_ref()));
            }
        }
        fails
    }

    // ---- Closures ----------------------------------------------------------------------------

    /// A closure value: a local function over the names it takes from outside.
    pub(super) fn closure(&mut self, fx: &mut Fx, e: &Expr, c: &Closure, heat: Heat) -> u32 {
        let info = self.file.checked.closures.get(&c.span).cloned();
        let params: Vec<(Option<LocalId>, String)> = match &info {
            Some(i) => i
                .params
                .iter()
                .enumerate()
                .map(|(k, l)| {
                    (
                        Some(*l),
                        c.params.get(k).map_or_else(
                            || self.local(*l).map_or(String::new(), |x| x.name.clone()),
                            |p| p.name.name.clone(),
                        ),
                    )
                })
                .collect(),
            None => c.params.iter().map(|p| (self.decl(p.name.span), p.name.name.clone())).collect(),
        };
        if self.file.checked.splat_closures.contains(&c.span) || c.tuple {
            self.no(c.span, "a closure that takes a tuple apart");
            return self.dummy(fx, e);
        }
        let mut flags = flags::LOCAL;
        let is_async = info.as_ref().is_some_and(|i| i.is_async);
        if is_async {
            flags |= flags::ASYNC;
        }
        if info.as_ref().is_some_and(|i| i.builder || matches!(i.ret, Ty::View(_)))
            || std::mem::take(&mut self.builder_next)
        {
            flags |= flags::BUILDER;
        }
        // A builder's children are its `EMIT`s: it returns `()`, whatever its last line is (a
        // `for` of rows, a node).
        let ret = match &info {
            _ if flags & flags::BUILDER != 0 => None,
            Some(i) if matches!(i.ret, Ty::Unit) => None,
            Some(i) => Some(kind(Some(&i.ret))),
            None => Some(Kind::R),
        };
        let saved = fx.heat;
        let heat = heat.max(fx.heat);
        let r = self.closure_with_heat(fx, &params, &c.body, flags, ret, c.span, heat);
        fx.heat = saved;
        r
    }

    /// A thunk of `stmts` (no parameters): a `Task { … }`'s, an `async let`'s.
    fn thunk(&mut self, fx: &mut Fx, stmts: &[Stmt], is_async: bool, span: Span) -> u32 {
        let flags = flags::LOCAL | if is_async { flags::ASYNC } else { 0 };
        let ret = stmts.last().and_then(|s| match &s.kind {
            StmtKind::Expr(e) => match self.ty(e) {
                Some(Ty::Unit) | None => None,
                t => Some(kind(t)),
            },
            _ => None,
        });
        self.closure_of(fx, &[], stmts, flags, ret, span)
    }

    fn closure_of(
        &mut self,
        fx: &mut Fx,
        params: &[(Option<LocalId>, String)],
        body: &[Stmt],
        flags: u16,
        ret: Option<Kind>,
        span: Span,
    ) -> u32 {
        let heat = fx.heat;
        self.closure_with_heat(fx, params, body, flags, ret, span, heat)
    }

    #[allow(clippy::too_many_arguments)]
    pub(super) fn closure_with_heat(
        &mut self,
        fx: &mut Fx,
        params: &[(Option<LocalId>, String)],
        body: &[Stmt],
        flags: u16,
        ret: Option<Kind>,
        _span: Span,
        heat: Heat,
    ) -> u32 {
        // What it takes from outside: names visible here that its body (or a closure in it) uses.
        let mut captured: Vec<(LocalId, Slot)> = Vec::new();
        let mut captured_named: Vec<(String, Slot)> = Vec::new();
        let mut needs_frame = false;
        {
            let names = &self.file.checked.names;
            let locals = &self.file.checked.locals;
            let bindings = &self.file.checked.bindings;
            let mut seen = HashSet::new();
            let mut named_seen = HashSet::new();
            crate::walk::stmts(body, 0, &mut |e: &Expr, _| {
                if bindings.contains_key(&e.id) {
                    needs_frame = true;
                }
                match names.get(&e.id) {
                    Some(NameRes::Local(l)) => {
                        if let Some(slot) = fx.vars.get(l).or_else(|| fx.members.get(l))
                            && seen.insert(*l)
                        {
                            captured.push((*l, *slot));
                        }
                        if matches!(
                            locals.get(*l).map(|x| &x.kind),
                            Some(LocalKind::Prop | LocalKind::State | LocalKind::Bound)
                        ) {
                            needs_frame = true;
                        }
                        if let Some(x) = locals.get(*l)
                            && !fx.vars.contains_key(l)
                            && let Some(slot) = fx.named.get(&x.name)
                            && named_seen.insert(x.name.clone())
                        {
                            captured_named.push((x.name.clone(), *slot));
                        }
                    }
                    None => {
                        if let ExprKind::Name(n) = &e.kind
                            && let Some(slot) = fx.named.get(n)
                            && named_seen.insert(n.clone())
                        {
                            captured_named.push((n.clone(), *slot));
                        }
                    }
                }
            });
        }
        self.counter += 1;
        let local_sym = format!("{}$c{}", self.sym, self.counter);
        // Inside a view every closure takes the frame: its handlers read and write state.
        let frame = fx.frame;
        let ncap = captured.len() + captured_named.len() + frame.is_some() as usize;
        let index = self.b.declare(&local_sym, flags, params.len() as u16, ncap as u16);
        let mut inner = Fx::new(flags, ret);
        inner.heat = heat;
        // Parameters, then captures (in that order, as `CLOSURE` gives them).
        let inout_first = self.inout_first.contains(&_span);
        for (i, (l, name)) in params.iter().enumerate() {
            let k = l.and_then(|l| self.local(l)).map_or(Kind::R, |x| kind(Some(&x.ty)));
            let slot = if i == 0 && inout_first {
                Slot::Cell(inner.fb.reg(Kind::R), k)
            } else {
                Slot::Reg(inner.fb.reg(k))
            };
            if let Some(l) = l {
                inner.vars.insert(*l, slot);
            }
            inner.named.insert(name.clone(), slot);
        }
        let mut cap_values = Vec::new();
        for (l, slot) in &captured {
            let (k, s) = match slot {
                Slot::Reg(r) => (fx.fb.kind(*r), *r),
                Slot::Cell(c, _) => (Kind::R, *c),
            };
            let r = inner.fb.reg(k);
            inner.vars.insert(
                *l,
                match slot {
                    Slot::Reg(_) => Slot::Reg(r),
                    Slot::Cell(_, vk) => Slot::Cell(r, *vk),
                },
            );
            cap_values.push(s);
        }
        for (n, slot) in &captured_named {
            let (k, s) = match slot {
                Slot::Reg(r) => (fx.fb.kind(*r), *r),
                Slot::Cell(c, _) => (Kind::R, *c),
            };
            let r = inner.fb.reg(k);
            inner.named.insert(
                n.clone(),
                match slot {
                    Slot::Reg(_) => Slot::Reg(r),
                    Slot::Cell(_, vk) => Slot::Cell(r, *vk),
                },
            );
            cap_values.push(s);
        }
        if let Some(f) = frame {
            let r = inner.fb.reg(Kind::R);
            inner.frame = Some(r);
            cap_values.push(f);
        }
        // Its own `var`s that a closure inside it shares.
        self.find_cells(&mut inner, body);
        self.body(&mut inner, body, ret.is_some());
        self.finish(inner, index);
        let first = if cap_values.is_empty() { 0 } else { self.range(fx, &cap_values, None) };
        let r = fx.fb.reg(Kind::R);
        fx.fb.emit(op::CLOSURE, &[r, index, first, cap_values.len() as u32]);
        r
    }

    /// `\.author.name` where a function is expected: a local function of the root that reads the
    /// path (through `?.` where it is chained).
    fn key_path_fn(
        &mut self,
        fx: &mut Fx,
        e: &Expr,
        root_ty: Option<Ty>,
        ret_ty: Ty,
        path: &[Ident],
        chained: &[bool],
    ) -> u32 {
        let ret = kind(Some(&ret_ty));
        self.counter += 1;
        let sym = format!("{}$k{}", self.sym, self.counter);
        let index = self.b.declare(&sym, flags::LOCAL, 1, 0);
        let mut inner = Fx::new(flags::LOCAL, Some(ret));
        let mut cur = inner.fb.reg(kind(root_ty.as_ref()));
        let mut ty = root_ty;
        let mut skips = Vec::new();
        let out = inner.fb.reg(ret);
        for (i, seg) in path.iter().enumerate() {
            if chained.get(i).copied().unwrap_or(false) {
                let r = self.coerce(&mut inner, cur, Kind::R);
                inner.fb.emit(op::MOV, &[out, r]);
                skips.push(inner.fb.jump(op::JNONE, Some(r)));
                ty = match ty {
                    Some(Ty::Option(t)) => Some(*t),
                    t => t,
                };
            }
            let Some((t, idx, fty)) = self.field_in(ty.as_ref(), &seg.name) else {
                self.no(e.span, format!("the key path's field `{}`", seg.name));
                return self.dummy(fx, e);
            };
            let next = inner.fb.reg(kind(fty.as_ref()));
            inner.fb.emit(op::GET, &[next, cur, t, idx]);
            cur = next;
            ty = fty;
        }
        let v = self.coerce(&mut inner, cur, ret);
        inner.fb.emit(op::MOV, &[out, v]);
        for sk in skips {
            inner.fb.land(sk);
        }
        inner.fb.emit(op::RET, &[out]);
        self.b.define(index, inner.fb);
        let r = fx.fb.reg(Kind::R);
        fx.fb.emit(op::FUNC_LOCAL, &[r, index]);
        r
    }

    /// A writable key path's setter: a local function of `(root, value)` giving the root with
    /// the path's field set (`x.with(a: x.a.with(b: v))`).
    fn key_path_set_fn(&mut self, fx: &mut Fx, e: &Expr, root: Ty, value: Ty, path: &[Ident]) -> u32 {
        self.counter += 1;
        let sym = format!("{}$k{}", self.sym, self.counter);
        let index = self.b.declare(&sym, flags::LOCAL, 2, 0);
        let mut inner = Fx::new(flags::LOCAL, Some(Kind::R));
        let r = inner.fb.reg(kind(Some(&root)));
        let v = inner.fb.reg(kind(Some(&value)));
        let fields: Vec<String> = path.iter().map(|p| p.name.clone()).collect();
        let r = self.coerce(&mut inner, r, Kind::R);
        let out = self.with_path(&mut inner, r, Some(&root), &fields, v, e.span);
        inner.fb.emit(op::RET, &[out]);
        self.b.define(index, inner.fb);
        let f = fx.fb.reg(Kind::R);
        fx.fb.emit(op::FUNC_LOCAL, &[f, index]);
        f
    }

    // ---- Construction ------------------------------------------------------------------------

    /// `S(a: 1, b: 2)` / `{ a: 1, b: 2 }`: the struct's fields in order, defaults for the rest.
    fn construct(&mut self, fx: &mut Fx, e: &Expr, def: usize, call: &Call) -> u32 {
        let Some(DefKind::Struct(fields)) = self.file.checked.defs.get(def).map(|d| d.kind.clone()) else {
            self.no(e.span, "making a value of this type");
            return self.dummy(fx, e);
        };
        if call.args.iter().any(|a| a.spread) {
            self.no(e.span, "a struct made with `..spread`");
            return self.dummy(fx, e);
        }
        // The standard library's struct: its AOT `init`, which fills its own defaults.
        if self.def_symbol(def).is_some_and(|s| s.starts_with("std.")) {
            let name = self.file.checked.defs[def].name.clone();
            let mut args = Vec::new();
            let mut labels = Vec::new();
            for a in &call.args {
                labels.push(a.label.as_ref().map(|l| l.name.as_str()));
                let v = self.expr(fx, &a.value);
                args.push(v);
            }
            return self.call_native(
                fx,
                &with_labels(&format!("std.{name}.init"), &labels),
                &args,
                Some(Kind::R),
            );
        }
        let mut values = Vec::new();
        let mut kinds = Vec::new();
        for (i, f) in fields.iter().enumerate() {
            let given =
                call.args.iter().find(|a| a.label.as_ref().is_some_and(|l| l.name == f.name)).or_else(|| {
                    // Positional arguments fill the fields in order.
                    call.args.get(i).filter(|a| a.label.is_none())
                });
            let k = kind(Some(&f.ty));
            let v = match given {
                Some(a) => self.expr(fx, &a.value),
                None => match self.field_default(fx, def, &f.name) {
                    Some(v) => v,
                    None if matches!(f.ty, Ty::Option(_)) => {
                        let r = fx.fb.reg(Kind::R);
                        fx.fb.emit(op::NONE, &[r]);
                        r
                    }
                    None => {
                        self.no(
                            e.span,
                            format!("making `{}` without `{}`", self.file.checked.defs[def].name, f.name),
                        );
                        let r = fx.fb.reg(k);
                        self.zero(fx, r);
                        r
                    }
                },
            };
            values.push(v);
            kinds.push(k);
        }
        let Some(t) = self.type_index(def) else { return self.dummy(fx, e) };
        let first = if values.is_empty() { 0 } else { self.range(fx, &values, Some(&kinds)) };
        let r = fx.fb.reg(Kind::R);
        fx.fb.emit(op::NEW, &[r, t, first, values.len() as u32]);
        r
    }

    /// A field's default, lowered where it is declared (it may be another file's).
    fn field_default(&mut self, fx: &mut Fx, def: usize, field: &str) -> Option<u32> {
        let name = self.file.checked.defs.get(def)?.name.clone();
        let r = self.ix.resolve(&self.ix.types, &name, &self.module, self.file)?;
        let default = match &self.ix.item(r).kind {
            ItemKind::Struct(s) => s.fields.iter().find(|f| f.name.name == field)?.default.clone()?,
            ItemKind::Class(c) => c.body.members.iter().find_map(|m| match &m.kind {
                TypeMemberKind::Stored { name, value, .. } if name.name == field => value.clone(),
                _ => None,
            })?,
            _ => return None,
        };
        let other = self.ix.file(r);
        if std::ptr::eq(other, self.file) {
            return Some(self.expr(fx, &default));
        }
        // Lowered in its own file, whose tables type it.
        let saved = (self.file, std::mem::replace(&mut self.decls, decls(other)));
        self.file = other;
        let v = self.expr(fx, &default);
        self.file = saved.0;
        self.decls = saved.1;
        Some(v)
    }

    /// An `init`'s `self`: a register per stored field, defaults first.
    fn begin_init(&mut self, fx: &mut Fx, f: &FnDecl) {
        let owner = f.name.name.split("$$").next().unwrap_or("").to_string();
        let Some(def) = self.file.checked.defs.iter().position(|d| d.name == owner) else { return };
        let Some(DefKind::Struct(fields)) = self.file.checked.defs.get(def).map(|d| d.kind.clone()) else {
            return;
        };
        let Some(ty) = self.type_index(def) else { return };
        let mut regs = Vec::new();
        for fd in &fields {
            let k = kind(Some(&fd.ty));
            let r = fx.fb.reg(k);
            match self.field_default(fx, def, &fd.name) {
                Some(v) => {
                    let v = self.coerce(fx, v, k);
                    fx.fb.emit(op::MOV, &[r, v]);
                }
                None => self.zero(fx, r),
            }
            regs.push((fd.name.clone(), r));
        }
        fx.init = Some(Init { ty, fields: regs });
    }

    /// Makes `self` from its fields' registers.
    fn make_self(&mut self, fx: &mut Fx, init: &Init) -> u32 {
        let values: Vec<u32> = init.fields.iter().map(|(_, r)| *r).collect();
        let first = if values.is_empty() { 0 } else { self.range(fx, &values, None) };
        let r = fx.fb.reg(Kind::R);
        fx.fb.emit(op::NEW, &[r, init.ty, first, values.len() as u32]);
        r
    }

    // ---- Calls -------------------------------------------------------------------------------

    /// An argument: `&x` passes a cell holding `x`'s value, written back after the call.
    fn arg(&mut self, fx: &mut Fx, a: &Expr, writebacks: &mut Vec<(Expr, AssignRes, u32)>) -> u32 {
        if let ExprKind::InOut(place) = &a.kind {
            let v = self.expr(fx, place);
            let c = fx.fb.reg(Kind::R);
            fx.fb.emit(op::CELL, &[c, v]);
            if let Some(res) = self.file.checked.inouts.get(&a.id).cloned() {
                writebacks.push(((**place).clone(), res, c));
            } else {
                self.no(a.span, "this `&` argument");
            }
            return c;
        }
        // A closure given where a function is expected: its heat is the call's.
        self.expr(fx, a)
    }

    fn writeback(&mut self, fx: &mut Fx, writebacks: Vec<(Expr, AssignRes, u32)>) {
        for (place, res, cell) in writebacks {
            let k = self.kind_of(&place);
            let v = fx.fb.reg(k);
            fx.fb.emit(op::CELL_GET, &[v, cell]);
            self.write_place(fx, &place, &res, v, place.span);
        }
    }

    /// The arguments as the callee's parameters order them; a default the call leaves out is
    /// lowered from the callee's declaration (the caller evaluates it).
    #[allow(clippy::too_many_arguments)]
    fn ordered_args(
        &mut self,
        fx: &mut Fx,
        call: &Call,
        order: &[Option<usize>],
        rest: &[usize],
        decl: Option<(&'p FnDecl, ItemRef)>,
        skip_self: bool,
        span: Span,
        writebacks: &mut Vec<(Expr, AssignRes, u32)>,
        labels: &mut Vec<Option<String>>,
    ) -> Vec<u32> {
        let mut out = Vec::new();
        // Each argument's type, where the call writes one (a default's and a rest's are the
        // parameter's own).
        let mut arg_tys: Vec<Option<Ty>> = Vec::new();
        let arg_label = |i: usize| call.args.get(i).and_then(|a| a.label.as_ref().map(|l| l.name.clone()));
        let all = self.all_args(call);
        let params: Vec<&Param> =
            decl.map(|(f, _)| f.params.iter().skip(skip_self as usize).collect()).unwrap_or_default();
        for (pi, slot) in order.iter().enumerate() {
            let is_rest = params.get(pi).is_some_and(|p| p.rest);
            if is_rest {
                let vs: Vec<u32> = rest.iter().map(|i| self.arg(fx, &all[*i], writebacks)).collect();
                let kinds = vec![Kind::R; vs.len()];
                let first = if vs.is_empty() { 0 } else { self.range(fx, &vs, Some(&kinds)) };
                let r = fx.fb.reg(Kind::R);
                fx.fb.emit(op::LIST, &[r, first, vs.len() as u32]);
                out.push(r);
                arg_tys.push(None);
                labels.push(rest.first().and_then(|i| arg_label(*i)));
                continue;
            }
            match slot {
                Some(i) => {
                    let v = self.arg(fx, &all[*i], writebacks);
                    out.push(v);
                    arg_tys.push(self.ty(&all[*i]).cloned());
                    labels.push(arg_label(*i));
                }
                // A native's default: the AOT function fills it in (its symbol names the
                // labels the call gives).
                None if decl.is_none() => {}
                None => match params.get(pi).and_then(|p| p.default.clone()).zip(decl) {
                    Some((d, (_, r))) => {
                        let other = self.ix.file(r);
                        let v = if std::ptr::eq(other, self.file) {
                            self.expr(fx, &d)
                        } else {
                            let saved = (self.file, std::mem::replace(&mut self.decls, decls(other)));
                            self.file = other;
                            let v = self.expr(fx, &d);
                            self.file = saved.0;
                            self.decls = saved.1;
                            v
                        };
                        out.push(v);
                        arg_tys.push(None);
                        labels.push(
                            params
                                .get(pi)
                                .and_then(|p| p.label.as_ref().map(|l| l.name.clone()))
                                .or(Some(params.get(pi).map_or(String::new(), |p| p.name.name.clone()))),
                        );
                    }
                    None => {
                        self.no(span, "a call that leaves a standard library parameter to its default");
                        let r = fx.fb.reg(Kind::R);
                        fx.fb.emit(op::NONE, &[r]);
                        out.push(r);
                    }
                },
            }
        }
        // Each argument at its parameter's kind, when the callee is the package's.
        if let Some((f, r)) = decl {
            let callee_file = self.ix.file(r);
            let ps = callee_file.checked.fn_params.get(&f.span).cloned().unwrap_or_default();
            let offset = skip_self as usize;
            for (i, v) in out.iter_mut().enumerate() {
                if f.params.get(i + offset).is_some_and(|p| p.inout || p.rest) {
                    continue;
                }
                if let Some(l) = ps.get(i + offset)
                    && let Some(local) = callee_file.checked.locals.get(*l)
                {
                    // A struct given for a record shape (`{ x: Int, y: Int }`): the record, made
                    // of the struct's fields of those names, as the AOT call site makes it.
                    if let Some(Some(from)) = arg_tys.get(i)
                        && let Some(record) = self.as_record(fx, *v, from, &local.ty, callee_file)
                    {
                        *v = record;
                        continue;
                    }
                    *v = self.coerce(fx, *v, kind(Some(&local.ty)));
                }
            }
        }
        out
    }

    /// `v` (of `from`, a struct of this file's) as the record type `to` (of `to_file`'s checker),
    /// when `to` is a record shape and `from` another type: `NEW` of the record from `v`'s fields.
    fn as_record(&mut self, fx: &mut Fx, v: u32, from: &Ty, to: &Ty, to_file: &'p SourceFile) -> Option<u32> {
        let Ty::Adt(rd, _) = to else { return None };
        let record = to_file.checked.defs.get(*rd)?;
        if record.origin != bloom_lang::backend::Origin::Record {
            return None;
        }
        let from_def = self.adt_of(Some(from)).and_then(|d| self.file.checked.defs.get(d))?;
        if from_def.origin == bloom_lang::backend::Origin::Record && from_def.name == record.name {
            return None;
        }
        let DefKind::Struct(fields) = &record.kind else { return None };
        let mut values = Vec::new();
        let mut kinds = Vec::new();
        for f in fields {
            let (t, index, fty) = self.field_in(Some(from), &f.name)?;
            let k = kind(fty.as_ref());
            let r = fx.fb.reg(k);
            fx.fb.emit(op::GET, &[r, v, t, index]);
            let want = kind(Some(&f.ty));
            values.push(self.coerce(fx, r, want));
            kinds.push(want);
        }
        let layout = crate::abi::layout_text(record, &to_file.checked);
        let t = self.b.type_ref(&format!("std.{}", record.name), hash8(&layout), None);
        let first = if values.is_empty() { 0 } else { self.range(fx, &values, Some(&kinds)) };
        let out = fx.fb.reg(Kind::R);
        fx.fb.emit(op::NEW, &[out, t, first, values.len() as u32]);
        Some(out)
    }

    /// A call's arguments with its trailing closure last.
    fn all_args(&self, call: &Call) -> Vec<Expr> {
        let mut v: Vec<Expr> = call.args.iter().map(|a| a.value.clone()).collect();
        if let Some(t) = &call.trailing {
            v.push(Expr { id: ExprId(u32::MAX - 1), kind: ExprKind::Closure((**t).clone()), span: t.span });
        }
        v
    }

    fn call(&mut self, fx: &mut Fx, e: &Expr, call: &Call) -> u32 {
        let r = self.call_inner(fx, e, call);
        self.note_typed(fx, e, call, r);
        r
    }

    /// The standard library native that made `r` (the call's last instructions), with the
    /// signature the checker gave this call: its receiver's, arguments' and result's types.
    fn note_typed(&mut self, fx: &Fx, e: &Expr, call: &Call, r: u32) {
        let code = &fx.fb.code;
        let n = code.len();
        let native = code[n.saturating_sub(2)..]
            .iter()
            .rev()
            .find_map(|i| (i.op == op::NATIVE && (i.args[0] == r || i.args[0] == VOID)).then(|| i.args[1]));
        let Some(imp) = native else { return };
        let sym = self.b.m.string(self.b.m.imports[imp as usize].symbol).to_string();
        if !sym.starts_with("std.") {
            return;
        }
        let show = |t: Option<&Ty>| {
            t.map_or_else(|| "_".to_string(), |t| bloom_lang::backend::display(t, &self.file.checked))
        };
        let mut parts = Vec::new();
        let receiver = matches!(
            self.file.checked.calls.get(&e.id),
            Some(CallRes::Method { .. } | CallRes::Mutating { .. } | CallRes::Extension { .. })
        );
        if receiver && let ExprKind::Field(recv, _) = &call.callee.kind {
            parts.push(show(self.ty(recv)));
        }
        for a in &call.args {
            parts.push(show(self.ty(&a.value)));
        }
        if let Some(t) = &call.trailing {
            let info = self.file.checked.closures.get(&t.span);
            parts.push(info.map_or_else(
                || "_".to_string(),
                |i| {
                    let ps: Vec<String> =
                        i.params.iter().map(|l| show(self.local(*l).map(|x| &x.ty))).collect();
                    format!("({}) -> {}", ps.join(", "), show(Some(&i.ret)))
                },
            ));
        }
        let sig = format!("({}) -> {}", parts.join(", "), show(self.ty(e)));
        self.typed.entry(sym).or_default().insert(sig);
    }

    /// A call of a generic function of the package (`greatest([3, 1])`): each parameter's type as
    /// written beside its argument's as typed, for [`super::instantiate`].
    fn note_instance(&mut self, name: &str, f: &FnDecl, call: &Call, order: &[Option<usize>]) {
        let (sym, native) = self.function_symbol(name);
        if native {
            return;
        }
        let all = self.all_args(call);
        let mut pairs = Vec::new();
        for (pi, slot) in order.iter().enumerate() {
            let (Some(p), Some(i)) = (f.params.get(pi), slot) else { continue };
            let Some(a) = all.get(*i) else { continue };
            let Some(t) = self.ty(a) else { continue };
            pairs.push((super::type_text(&p.ty), bloom_lang::backend::display(t, &self.file.checked)));
        }
        self.instances.push((sym, pairs));
    }

    fn call_inner(&mut self, fx: &mut Fx, e: &Expr, call: &Call) -> u32 {
        let res = self.file.checked.calls.get(&e.id).cloned();
        let k = self.kind_of(e);
        let ret = if matches!(self.ty(e), Some(Ty::Unit)) { None } else { Some(k) };
        match res {
            Some(CallRes::Bloom { order, rest }) => self.call_bloom(fx, e, call, &order, &rest, ret),
            Some(CallRes::Extension { func, order, rest }) => {
                // `like(id)` of a type with `callAsFunction` (Swift's): the callee is the receiver.
                let recv: &Expr = match &call.callee.kind {
                    ExprKind::Field(recv, _) => recv,
                    _ => &call.callee,
                };
                let mut writebacks = Vec::new();
                let receiver = self.expr(fx, recv);
                // `c.bump()` of a `mutating func`: its `self` is `inout`, so it takes a cell holding
                // the receiver, written back after the call (as the AOT code's `InOut`).
                let mutating = self.file.checked.mutating_receivers.get(&e.id).cloned();
                let receiver = if mutating.is_some() {
                    let c = fx.fb.reg(Kind::R);
                    fx.fb.emit(op::CELL, &[c, receiver]);
                    c
                } else {
                    receiver
                };
                let decl = self.function_decl(&func);
                let mut args = vec![receiver];
                let mut labels = vec![None];
                args.extend(self.ordered_args(
                    fx,
                    call,
                    &order,
                    &rest,
                    decl,
                    true,
                    e.span,
                    &mut writebacks,
                    &mut labels,
                ));
                let r = self.call_resolved(fx, &func, &args, &labels, ret, e.span);
                if let Some(place) = mutating {
                    let v = fx.fb.reg(self.kind_of(recv));
                    fx.fb.emit(op::CELL_GET, &[v, receiver]);
                    self.write_place(fx, recv, &place, v, e.span);
                    self.writeback(fx, writebacks);
                    return r;
                }
                self.writeback(fx, writebacks);
                r
            }
            Some(CallRes::Struct(def)) => self.construct(fx, e, def, call),
            Some(CallRes::New(def)) => {
                let empty = Call {
                    callee: call.callee.clone(),
                    args: Vec::new(),
                    parens: true,
                    trailing: None,
                    optional: false,
                };
                self.construct(fx, e, def, &empty)
            }
            Some(CallRes::EnumCase(def, case)) => {
                let Some(t) = self.type_index(def) else { return self.dummy(fx, e) };
                let payload = match self.file.checked.defs.get(def).map(|d| &d.kind) {
                    Some(DefKind::Enum(vs)) => vs.get(case).map(|v| v.payload.clone()).unwrap_or_default(),
                    _ => Vec::new(),
                };
                let mut values = Vec::new();
                let mut kinds = Vec::new();
                for (i, (name, ty)) in payload.iter().enumerate() {
                    let given = call
                        .args
                        .iter()
                        .find(|a| a.label.as_ref().map(|l| &l.name) == name.as_ref())
                        .or_else(|| call.args.get(i));
                    let Some(a) = given else {
                        self.no(e.span, "a case made without its payload");
                        return self.dummy(fx, e);
                    };
                    values.push(self.expr(fx, &a.value));
                    kinds.push(kind(Some(ty)));
                }
                let first = if values.is_empty() { 0 } else { self.range(fx, &values, Some(&kinds)) };
                let r = fx.fb.reg(Kind::R);
                fx.fb.emit(op::ENUM, &[r, t, case as u32, first, values.len() as u32]);
                r
            }
            Some(CallRes::With(def)) => {
                let ExprKind::Field(recv, _) = &call.callee.kind else {
                    self.no(e.span, "this `with`");
                    return self.dummy(fx, e);
                };
                let mut cur = self.expr(fx, recv);
                let ty = Ty::Adt(def, Vec::new());
                for a in &call.args {
                    let Some(label) = &a.label else {
                        self.no(e.span, "a `with` by key path");
                        return self.dummy(fx, e);
                    };
                    let v = self.expr(fx, &a.value);
                    let Some((t, index, fty)) = self.field_in(Some(&ty), &label.name) else {
                        self.no(e.span, format!("`with` of `{}`", label.name));
                        return self.dummy(fx, e);
                    };
                    let v = self.coerce(fx, v, kind(fty.as_ref()));
                    let out = fx.fb.reg(Kind::R);
                    fx.fb.emit(op::WITH, &[out, cur, t, index, v]);
                    cur = out;
                }
                cur
            }
            Some(CallRes::Method { recv, name }) => {
                let ExprKind::Field(receiver, _) = &call.callee.kind else {
                    self.no(e.span, "this standard library call");
                    return self.dummy(fx, e);
                };
                let rv = self.expr(fx, receiver);
                let mut args = vec![rv];
                let mut labels = Vec::new();
                for a in &call.args {
                    labels.push(a.label.as_ref().map(|l| l.name.as_str()));
                    let v = self.expr(fx, &a.value);
                    args.push(v);
                }
                if let Some(t) = &call.trailing {
                    labels.push(None);
                    let ce = Expr {
                        id: ExprId(u32::MAX - 1),
                        kind: ExprKind::Closure((**t).clone()),
                        span: t.span,
                    };
                    // `reduce(into:)`'s closure changes its accumulator in place.
                    if name == "reduceInto" {
                        self.inout_first.insert(t.span);
                    }
                    let v = self.closure(fx, &ce, t, Heat::Cold);
                    args.push(v);
                }
                let labels_owned: Vec<String> = labels.iter().map(|l| l.unwrap_or("_").to_string()).collect();
                let sym = with_labels(
                    &format!("std.{}.{name}", recv_name(recv)),
                    &labels_owned.iter().map(|s| Some(s.as_str())).collect::<Vec<_>>(),
                );
                self.call_native(fx, &sym, &args, ret)
            }
            Some(CallRes::Mutating { recv, name }) => self.mutating(fx, e, call, recv, name),
            Some(CallRes::Math(name)) => {
                let args: Vec<u32> = call.args.iter().map(|a| self.expr(fx, &a.value)).collect();
                self.call_native(fx, &format!("std.Math.{name}"), &args, ret)
            }
            Some(CallRes::Parse { int }) => {
                let v = self.expr(fx, &call.args[0].value);
                self.call_native(
                    fx,
                    if int { "std.Int.init(_:)" } else { "std.Double.init(_:)" },
                    &[v],
                    Some(Kind::R),
                )
            }
            Some(CallRes::Convert { int }) => {
                let v = self.expr(fx, &call.args[0].value);
                match (int, fx.fb.kind(v)) {
                    (true, Kind::F) => {
                        let r = fx.fb.reg(Kind::I);
                        fx.fb.emit(op::F2I, &[r, v]);
                        r
                    }
                    (false, Kind::I) => {
                        let r = fx.fb.reg(Kind::F);
                        fx.fb.emit(op::I2F, &[r, v]);
                        r
                    }
                    _ => v,
                }
            }
            Some(CallRes::Exactly) => {
                let v = self.expr(fx, &call.args[0].value);
                self.call_native(fx, "std.Int.init(exactly:)", &[v], Some(Kind::R))
            }
            Some(CallRes::Describe) => self.describe(fx, &call.args[0].value),
            Some(CallRes::ArrayOf) => {
                let v = self.expr(fx, &call.args[0].value);
                self.call_native(fx, "std.Array.init(_:)", &[v], Some(Kind::R))
            }
            Some(CallRes::ArrayRepeating) => {
                let args: Vec<u32> = call.args.iter().map(|a| self.expr(fx, &a.value)).collect();
                let boxed = self.coerce(fx, args[0], Kind::R);
                self.call_native(fx, "std.Array.init(repeating:count:)", &[boxed, args[1]], Some(Kind::R))
            }
            Some(CallRes::TaskYield) => self.call_native(fx, "std.Task.yield", &[], None),
            Some(CallRes::Sleep) => {
                let args: Vec<u32> = call.args.iter().map(|a| self.expr(fx, &a.value)).collect();
                self.call_native(fx, "std.Task.sleep(_:)", &args, None)
            }
            Some(CallRes::Spawn) => {
                let body = match (&call.trailing, call.args.first().map(|a| &a.value.kind)) {
                    (Some(t), _) => t.body.clone(),
                    (None, Some(ExprKind::Closure(c))) => c.body.clone(),
                    _ => {
                        self.no(e.span, "this `Task`");
                        return self.dummy(fx, e);
                    }
                };
                let c = self.thunk(fx, &body, true, e.span);
                let t = fx.fb.reg(Kind::R);
                fx.fb.emit(op::SPAWN, &[t, c]);
                t
            }
            Some(CallRes::Ok) | Some(CallRes::Err) => {
                let v = self.expr(fx, &call.args[0].value);
                let v = self.coerce(fx, v, Kind::R);
                let sym = if matches!(res, Some(CallRes::Ok)) {
                    "std.Result.init(success:)"
                } else {
                    "std.Result.init(failure:)"
                };
                self.call_native(fx, sym, &[v], Some(Kind::R))
            }
            Some(CallRes::Fail) => {
                let v = self.expr(fx, &call.args[0].value);
                fx.fb.emit(op::THROW, &[v]);
                self.dummy(fx, e)
            }
            Some(CallRes::Toast) => {
                let args: Vec<u32> = call.args.iter().map(|a| self.expr(fx, &a.value)).collect();
                let labels: Vec<Option<&str>> =
                    call.args.iter().map(|a| a.label.as_ref().map(|l| l.name.as_str())).collect();
                self.call_native(fx, &with_labels("ui.Toast.show", &labels), &args, None)
            }
            Some(CallRes::ToastKind(kind)) => {
                let args: Vec<u32> = call.args.iter().map(|a| self.expr(fx, &a.value)).collect();
                let labels: Vec<Option<&str>> =
                    call.args.iter().map(|a| a.label.as_ref().map(|l| l.name.as_str())).collect();
                self.call_native(fx, &with_labels(&format!("ui.Toast.{kind}"), &labels), &args, None)
            }
            Some(CallRes::Navigate) => {
                let args: Vec<u32> = call.args.iter().map(|a| self.expr(fx, &a.value)).collect();
                let labels: Vec<Option<&str>> =
                    call.args.iter().map(|a| a.label.as_ref().map(|l| l.name.as_str())).collect();
                self.call_native(fx, &with_labels("ui.navigate", &labels), &args, None)
            }
            Some(CallRes::Node(_))
            | Some(CallRes::Modifier { .. })
            | Some(CallRes::View { .. })
            | Some(CallRes::Task)
            | Some(CallRes::OnChange(_)) => self.ui(fx, e),
            Some(CallRes::Binding { .. }) => {
                let mut args = Vec::new();
                let mut labels = Vec::new();
                for a in &call.args {
                    labels.push(a.label.as_ref().map(|l| l.name.as_str()));
                    let v = match &a.value.kind {
                        ExprKind::Closure(c) => self.closure(fx, &a.value, c, Heat::Cold),
                        _ => self.expr(fx, &a.value),
                    };
                    args.push(v);
                }
                self.call_native(fx, &with_labels("std.Binding.init", &labels), &args, Some(Kind::R))
            }
            Some(CallRes::Catching) => {
                let body = match &call.trailing {
                    Some(t) => t.body.clone(),
                    None => {
                        self.no(e.span, "this `catching`");
                        return self.dummy(fx, e);
                    }
                };
                let c = self.thunk(fx, &body, false, e.span);
                self.call_native(fx, "std.Result.catching(_:)", &[c], Some(Kind::R))
            }
            Some(CallRes::All) | Some(CallRes::Race) => {
                let args: Vec<u32> = call.args.iter().map(|a| self.expr(fx, &a.value)).collect();
                let sym = if matches!(res, Some(CallRes::All)) { "std.Task.all" } else { "std.Task.race" };
                self.call_native(fx, &format!("{sym}({})", "_:".repeat(args.len())), &args, Some(Kind::R))
            }
            Some(CallRes::EnvironmentKey) => {
                let args: Vec<u32> = call
                    .args
                    .iter()
                    .map(|a| {
                        let v = self.expr(fx, &a.value);
                        self.coerce(fx, v, Kind::R)
                    })
                    .collect();
                self.call_native(fx, "ui.EnvironmentKey.init(_:default:)", &args, Some(Kind::R))
            }
            Some(other) => {
                self.no(e.span, format!("this call ({})", call_res_name(&other)));
                self.dummy(fx, e)
            }
            None if self.written_root(e) => self.ui(fx, e),
            None => {
                // A call of a function value: a closure in a local, a field holding one.
                let callee = self.expr(fx, &call.callee);
                let args: Vec<u32> = call.args.iter().map(|a| self.expr(fx, &a.value)).collect();
                let first = if args.is_empty() { 0 } else { self.range(fx, &args, None) };
                let d = match ret {
                    Some(k) => fx.fb.reg(k),
                    None => VOID,
                };
                fx.fb.emit(op::CALL_VALUE, &[d, callee, first, args.len() as u32]);
                if d == VOID {
                    let u = fx.fb.reg(Kind::R);
                    fx.fb.emit(op::UNIT, &[u]);
                    return u;
                }
                d
            }
        }
    }

    /// A call of a Bloom function by name: the package's (`CALL`), a value in a local
    /// (`CALL_VALUE`), or the standard library's (a native).
    fn call_bloom(
        &mut self,
        fx: &mut Fx,
        e: &Expr,
        call: &Call,
        order: &[Option<usize>],
        rest: &[usize],
        ret: Option<Kind>,
    ) -> u32 {
        let name = match &call.callee.kind {
            ExprKind::Name(n) => {
                // A local holding a function.
                if let Some(l) = self.name_local(&call.callee)
                    && let Some(local) = self.local(l)
                    && !matches!(local.kind, LocalKind::ModuleFn | LocalKind::View)
                {
                    let callee = self.load_local(fx, l, e.span);
                    let mut writebacks = Vec::new();
                    let args = self.ordered_args(
                        fx,
                        call,
                        order,
                        rest,
                        None,
                        false,
                        e.span,
                        &mut writebacks,
                        &mut Vec::new(),
                    );
                    let first = if args.is_empty() { 0 } else { self.range(fx, &args, None) };
                    let d = ret.map_or(VOID, |k| fx.fb.reg(k));
                    fx.fb.emit(op::CALL_VALUE, &[d, callee, first, args.len() as u32]);
                    self.writeback(fx, writebacks);
                    if d == VOID {
                        let u = fx.fb.reg(Kind::R);
                        fx.fb.emit(op::UNIT, &[u]);
                        return u;
                    }
                    return d;
                }
                n.clone()
            }
            ExprKind::Field(base, m) => match &base.kind {
                ExprKind::Name(t) => bloom_lang::backend::mangle(t, &m.name, true),
                _ => {
                    self.no(e.span, "this call");
                    return self.dummy(fx, e);
                }
            },
            ExprKind::ImplicitMember(m) => {
                // `.make(…)`: a static of the expected type.
                let owner = self.adt_of(self.ty(e)).map(|d| self.file.checked.defs[d].name.clone());
                match owner {
                    Some(o) => bloom_lang::backend::mangle(&o, &m.name, true),
                    None => {
                        self.no(e.span, "this call");
                        return self.dummy(fx, e);
                    }
                }
            }
            _ => {
                // A call of a call's result (`Array.decoder(item.decode)(value, at)`): a value.
                let callee = self.expr(fx, &call.callee);
                let mut writebacks = Vec::new();
                let args = self.ordered_args(
                    fx,
                    call,
                    order,
                    rest,
                    None,
                    false,
                    e.span,
                    &mut writebacks,
                    &mut Vec::new(),
                );
                let first = if args.is_empty() { 0 } else { self.range(fx, &args, None) };
                let d = ret.map_or(VOID, |k| fx.fb.reg(k));
                fx.fb.emit(op::CALL_VALUE, &[d, callee, first, args.len() as u32]);
                self.writeback(fx, writebacks);
                if d == VOID {
                    let u = fx.fb.reg(Kind::R);
                    fx.fb.emit(op::UNIT, &[u]);
                    return u;
                }
                return d;
            }
        };
        let decl = self.function_decl(&name);
        if let Some((f, _)) = decl
            && !f.generics.is_empty()
        {
            self.note_instance(&name, f, call, order);
        }
        let mut writebacks = Vec::new();
        let mut labels = Vec::new();
        let args =
            self.ordered_args(fx, call, order, rest, decl, false, e.span, &mut writebacks, &mut labels);
        let r = self.call_resolved(fx, &name, &args, &labels, ret, e.span);
        self.writeback(fx, writebacks);
        r
    }

    /// Calls the function `name` resolves to: the package's or a native.
    fn call_resolved(
        &mut self,
        fx: &mut Fx,
        name: &str,
        args: &[u32],
        labels: &[Option<String>],
        ret: Option<Kind>,
        _span: Span,
    ) -> u32 {
        let (sym, native) = self.function_symbol(name);
        if native {
            // The standard library's overloads differ by labels; an `extern native` is its name.
            if sym.starts_with("native.") {
                return self.call_native(fx, &sym, args, ret);
            }
            let ls: Vec<Option<&str>> = labels.iter().map(|l| l.as_deref()).collect();
            return self.call_native(fx, &with_labels(&sym, &ls), args, ret);
        }
        let sig = self.function_decl(name).map_or(String::new(), |(f, _)| fn_sig(f));
        let imp = self.b.import(ImportKind::Function, &sym, hash8(&sig));
        self.note_hot(fx, &sym);
        let first = if args.is_empty() { 0 } else { self.range(fx, args, None) };
        let d = ret.map_or(VOID, |k| fx.fb.reg(k));
        fx.fb.emit(op::CALL, &[d, imp, first, args.len() as u32]);
        if d == VOID {
            let u = fx.fb.reg(Kind::R);
            fx.fb.emit(op::UNIT, &[u]);
            return u;
        }
        d
    }

    /// `xs.append(v)` on a `var` place: the native gives the receiver's new value (and, for a
    /// member with a result, that result in a tuple), which is written back to the place.
    fn mutating(&mut self, fx: &mut Fx, e: &Expr, call: &Call, recv: Recv, name: &str) -> u32 {
        let ExprKind::Field(receiver, _) = &call.callee.kind else {
            self.no(e.span, "this mutating call");
            return self.dummy(fx, e);
        };
        let Some(place) = self.file.checked.mutations.get(&e.id).cloned() else {
            self.no(e.span, "this mutating call's receiver");
            return self.dummy(fx, e);
        };
        let rv = self.expr(fx, receiver);
        let mut args = vec![rv];
        let mut labels = Vec::new();
        for a in &call.args {
            labels.push(a.label.as_ref().map(|l| l.name.clone()));
            let v = self.expr(fx, &a.value);
            let v = self.coerce(
                fx,
                v,
                if matches!(name, "removeAt" | "removeFirstN" | "removeLastN" | "swapAt") {
                    fx.fb.kind(v)
                } else {
                    Kind::R
                },
            );
            args.push(v);
        }
        if let Some(t) = &call.trailing {
            labels.push(None);
            let ce = Expr { id: ExprId(u32::MAX - 1), kind: ExprKind::Closure((**t).clone()), span: t.span };
            let v = self.closure(fx, &ce, t, Heat::Cold);
            args.push(v);
        }
        let label_refs: Vec<Option<&str>> = labels.iter().map(|l| l.as_deref()).collect();
        let sym = with_labels(&format!("std.{}.{name}$mutating", recv_name(recv)), &label_refs);
        let gives = MUTATING_RESULTS.contains(&name) && !matches!(self.ty(e), Some(Ty::Unit));
        let out = self.call_native(fx, &sym, &args, Some(Kind::R));
        if gives {
            let new = fx.fb.reg(Kind::R);
            fx.fb.emit(op::ELEM, &[new, out, 0]);
            self.write_place(fx, receiver, &place, new, e.span);
            let k = self.kind_of(e);
            let r = fx.fb.reg(k);
            fx.fb.emit(op::ELEM, &[r, out, 1]);
            r
        } else {
            self.write_place(fx, receiver, &place, out, e.span);
            let u = fx.fb.reg(Kind::R);
            fx.fb.emit(op::UNIT, &[u]);
            u
        }
    }

    /// The view member `l`'s index in its view frame: `(true, state index)` or `(false, prop)`.
    pub(super) fn view_member_index(&self, l: LocalId) -> Option<(bool, u32)> {
        let local = self.local(l)?;
        let view = local.view?;
        let info = self.file.checked.views.get(&view)?;
        if let Some(i) = info.props.iter().position(|p| *p == l) {
            return Some((false, i as u32));
        }
        // States in the order the view declares them.
        let mut state = 0u32;
        for members in &info.members {
            for m in members {
                // A state the lowering added (`.refreshable`'s `__refreshing0`) is no slot of the
                // view's AOT entry: it draws the form as written.
                let is_state =
                    self.local(*m).is_some_and(|x| x.kind == LocalKind::State && !x.name.starts_with("__"));
                if *m == l && is_state {
                    return Some((true, state));
                }
                if is_state {
                    state += 1;
                }
            }
        }
        None
    }

    fn state_index(&self, l: LocalId) -> Option<u32> {
        match self.view_member_index(l)? {
            (true, i) => Some(i),
            _ => None,
        }
    }

    /// The signature hash of the view `name` resolves to.
    pub(super) fn view_import(&mut self, name: &str) -> Option<u32> {
        let r = self.ix.resolve(&self.ix.views, name, &self.module, self.file)?;
        let ItemKind::View(v) = &self.ix.item(r).kind else { return None };
        let sym = symbol(self.ix.module_name(r), name);
        Some(self.b.import(ImportKind::View, &sym, hash8(&view_sig(v))))
    }
}

fn pattern_binds(p: &Pattern) -> bool {
    match &p.kind {
        PatternKind::Bind(_) => true,
        PatternKind::Case { args: Some(ps), .. } | PatternKind::Tuple(ps) | PatternKind::Or(ps) => {
            ps.iter().any(pattern_binds)
        }
        PatternKind::Record(fs) => fs.iter().any(|(_, p)| p.as_ref().is_none_or(pattern_binds)),
        _ => false,
    }
}

/// A native's signature as its call sites record it: its arity, the binary contract.
fn native_sig_arity(n: usize) -> String {
    format!("arity {n}")
}

fn call_res_name(c: &CallRes) -> &'static str {
    match c {
        CallRes::Ts => "a TypeScript function",
        CallRes::Collection(_) => "`Map(…)`/`Set(…)` of TypeScript",
        CallRes::Regex => "`Regex`",
        CallRes::RawInit(_) => "a raw value's `init`",
        CallRes::Partial(_) => "`Partial`",
        CallRes::Keyed { .. } => "a key path's `with`",
        CallRes::Component => "a TypeScript component",
        CallRes::Binding { .. } => "`Binding`",
        CallRes::Witness { .. } => "a protocol requirement through its witness",
        _ => "this kind",
    }
}
