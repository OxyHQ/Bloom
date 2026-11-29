//! Swift's nested types: a `struct`, `enum`, `class`, `protocol` or `typealias` declared inside
//! another type (or in an `extension` of it).
//!
//! ```swift
//! public struct Locale {
//!   public enum HourCycle { case oneToTwelve, zeroToTwentyThree }   // `Locale.HourCycle`
//!   public let hourCycle: HourCycle?                                 // `Locale.HourCycle?`
//! }
//! let cycle: Locale.HourCycle = .oneToTwelve
//! ```
//!
//! [`hoist`] (before lowering members, `crate::extensions::lower`) moves each one to a top-level
//! item named by its path, `Locale.HourCycle`: the checker and every backend see an ordinary
//! type of that name, whose members lower as any type's (`Locale.HourCycle$label`). In TS the
//! path is written with `$` (`Locale$HourCycle`); a nested type and a member of one name are a
//! redeclaration (B0217), as in Swift, so no two names meet there.
//!
//! [`qualify`] (once the module's imports are known, `crate::modules::prepare`) resolves the
//! names written: inside `Locale` (its members, its nested types, an `extension Locale` in any
//! file) `HourCycle` is `Locale.HourCycle`, innermost first; anywhere, the expression
//! `Locale.HourCycle` (`Locale.HourCycle.oneToTwelve`, `Outer.Inner(x: 1)`) names the type.

use std::collections::BTreeSet;

use crate::ast::*;
use crate::diagnostic::Diagnostic;

/// The TS (and JS) spelling of a declared name: a nested type's path joined by `$`
/// (`Locale.HourCycle` → `Locale$HourCycle`, its member `Locale$HourCycle$label`).
pub fn js(name: &str) -> std::borrow::Cow<'_, str> {
    if name.contains('.') { name.replace('.', "$").into() } else { name.into() }
}

/// The built-in generic types an extension extends (their nested types would capture `Element`).
const GENERIC_BUILTINS: &[&str] = &["Array", "Dictionary", "Set", "Optional"];

/// Moves every nested type declaration to a top-level item named by its path, after the item it
/// is declared in (its own nested types after it).
pub fn hoist(file: &mut File) -> Vec<Diagnostic> {
    let mut diagnostics = Vec::new();
    if !file.items.iter().any(has_nested) {
        return diagnostics;
    }
    let mut items = Vec::with_capacity(file.items.len());
    for mut item in std::mem::take(&mut file.items) {
        let mut nested = Vec::new();
        extract(&mut item, &mut nested, &mut diagnostics);
        items.push(item);
        items.append(&mut nested);
    }
    file.items = items;
    diagnostics
}

fn has_nested(item: &Item) -> bool {
    members(item).is_some_and(|m| m.iter().any(|m| matches!(m.kind, TypeMemberKind::Type(_))))
}

fn members(item: &Item) -> Option<&Vec<TypeMember>> {
    match &item.kind {
        ItemKind::Struct(s) => s.surface.as_ref().map(|b| &b.members),
        ItemKind::View(v) => v.surface.as_ref().map(|b| &b.members),
        ItemKind::Enum(e) => Some(&e.members),
        ItemKind::Class(c) => Some(&c.body.members),
        ItemKind::Extension(x) => Some(&x.body.members),
        _ => None,
    }
}

/// What a type's nested types are under: its name, its type parameters (which a nested type
/// captures, Swift's), and its members. An extension of a generic type gives `None` for the
/// parameters: they are not written there, and a nested type there is not supported yet.
type Owner<'a> = (String, Option<Vec<Ident>>, &'a mut Vec<TypeMember>);

fn owner_mut(item: &mut Item) -> Option<Owner<'_>> {
    match &mut item.kind {
        ItemKind::Struct(s) => {
            let generics = Some(s.generics.clone());
            s.surface.as_mut().map(|b| (s.name.name.clone(), generics, &mut b.members))
        }
        ItemKind::View(v) => {
            let generics = Some(v.generics.clone());
            v.surface.as_mut().map(|b| (v.name.name.clone(), generics, &mut b.members))
        }
        ItemKind::Enum(e) => Some((e.name.name.clone(), Some(e.generics.clone()), &mut e.members)),
        ItemKind::Class(c) => Some((c.name.name.clone(), Some(c.generics.clone()), &mut c.body.members)),
        ItemKind::Extension(x) => {
            let key = crate::extensions::key(&x.name.name).to_string();
            let generic = !x.generics.is_empty() || GENERIC_BUILTINS.contains(&key.as_str());
            Some((key, (!generic).then(Vec::new), &mut x.body.members))
        }
        _ => None,
    }
}

/// A type declaration's type parameters, which a nested one's are prefixed with.
fn generics_mut(kind: &mut ItemKind) -> Option<&mut Vec<Ident>> {
    match kind {
        ItemKind::Struct(s) => Some(&mut s.generics),
        ItemKind::Enum(e) => Some(&mut e.generics),
        ItemKind::Class(c) => Some(&mut c.generics),
        ItemKind::Alias(a) => Some(&mut a.generics),
        ItemKind::View(v) => Some(&mut v.generics),
        _ => None,
    }
}

/// A type declaration's type parameters (none for one that takes none).
fn generics_of(kind: &ItemKind) -> &[Ident] {
    match kind {
        ItemKind::Struct(s) => &s.generics,
        ItemKind::Enum(e) => &e.generics,
        ItemKind::Class(c) => &c.generics,
        ItemKind::Alias(a) => &a.generics,
        ItemKind::View(v) => &v.generics,
        _ => &[],
    }
}

/// A type declaration's name (a nested one's is renamed to its path).
fn name_mut(kind: &mut ItemKind) -> Option<&mut Ident> {
    match kind {
        ItemKind::Struct(s) => Some(&mut s.name),
        ItemKind::Enum(e) => Some(&mut e.name),
        ItemKind::Class(c) => Some(&mut c.name),
        ItemKind::Protocol(p) => Some(&mut p.name),
        ItemKind::Alias(a) => Some(&mut a.name),
        ItemKind::View(v) => Some(&mut v.name),
        _ => None,
    }
}

fn member_name(member: &TypeMember) -> Option<&Ident> {
    match &member.kind {
        TypeMemberKind::Stored { name, .. } | TypeMemberKind::Computed { name, .. } => Some(name),
        TypeMemberKind::Func(f) if f.name.name != "init" && f.name.name != "==" => Some(&f.name),
        _ => None,
    }
}

fn extract(item: &mut Item, out: &mut Vec<Item>, diagnostics: &mut Vec<Diagnostic>) {
    let Some((owner, owner_generics, members)) = owner_mut(item) else { return };
    if !members.iter().any(|m| matches!(m.kind, TypeMemberKind::Type(_))) {
        return;
    }
    let (types, rest): (Vec<TypeMember>, Vec<TypeMember>) =
        std::mem::take(members).into_iter().partition(|m| matches!(m.kind, TypeMemberKind::Type(_)));
    *members = rest;
    let taken: Vec<String> = members.iter().filter_map(member_name).map(|n| n.name.clone()).collect();
    let mut seen: Vec<String> = Vec::new();
    for member in types {
        let TypeMemberKind::Type(mut nested) = member.kind else { continue };
        let Some(name) = name_mut(&mut nested.kind) else { continue };
        let short = name.name.clone();
        let span = name.span;
        // A type nested in a generic type captures its parameters (Swift's): `Paged<T>.Page` is
        // `Paged.Page<T>`, the owner's parameters first. A protocol cannot be nested there
        // (Swift's rule), and an extension of a generic type does not write them.
        let captured = match &owner_generics {
            Some(g) if g.is_empty() => None,
            Some(g) if !matches!(nested.kind, ItemKind::Protocol(_)) => Some(g.clone()),
            _ => {
                let (label, help) = if matches!(nested.kind, ItemKind::Protocol(_)) {
                    (
                        "a protocol cannot be nested in a generic type",
                        format!("declare `{short}` outside `{owner}`"),
                    )
                } else {
                    (
                        "a type nested in an extension of a generic type is not supported yet",
                        format!("declare `{short}` in `{owner}` itself, or outside it"),
                    )
                };
                diagnostics.push(
                    Diagnostic::error(
                        "B0106",
                        span,
                        format!("`{short}` is nested in `{owner}`, which is generic"),
                    )
                    .label(label)
                    .help(help)
                    .spec("41-the-types"),
                );
                continue;
            }
        };
        if let Some(captured) = captured
            && let Some(generics) = generics_mut(&mut nested.kind)
        {
            if let Some(clash) = generics.iter().find(|g| captured.iter().any(|c| c.name == g.name)) {
                diagnostics.push(
                    Diagnostic::error(
                        "B0217",
                        clash.span,
                        format!("`{}` is already `{owner}`'s type parameter", clash.name),
                    )
                    .label("a nested type sees its owner's type parameters")
                    .help("rename it")
                    .spec("46-generics"),
                );
                continue;
            }
            generics.splice(0..0, captured);
        }
        let Some(name) = name_mut(&mut nested.kind) else { continue };
        if taken.contains(&short) || seen.contains(&short) {
            diagnostics.push(
                Diagnostic::error("B0217", name.span, format!("`{owner}` declares `{short}` twice"))
                    .label("a nested type and a member share one namespace")
                    .help("rename one of them")
                    .spec("41-the-types"),
            );
            continue;
        }
        seen.push(short.clone());
        name.name = format!("{owner}.{short}");
        let mut inner = Vec::new();
        extract(&mut nested, &mut inner, diagnostics);
        out.push(*nested);
        out.append(&mut inner);
    }
}

// ---- names ----------------------------------------------------------------------------------

/// Whether `item` declares a type (whose name a nested one's path may be).
fn type_item(item: &Item) -> bool {
    matches!(
        item.kind,
        ItemKind::Struct(_)
            | ItemKind::Enum(_)
            | ItemKind::Class(_)
            | ItemKind::Protocol(_)
            | ItemKind::Alias(_)
            | ItemKind::View(_)
    )
}

/// Resolves the names `file` writes against the nested types it can see: its own and those it
/// imports (`Locale.HourCycle`, by the path of each).
pub fn qualify(file: &mut File) {
    let mut known: BTreeSet<String> = file
        .items
        .iter()
        .filter(|i| type_item(i))
        .map(|i| i.kind.name().name.clone())
        .filter(|n| n.contains('.'))
        .collect();
    for import in &file.imports {
        if let ImportKind::Named(specs) = &import.kind {
            known.extend(specs.iter().map(|s| s.local().name.clone()).filter(|n| n.contains('.')));
        }
    }
    if known.is_empty() {
        return;
    }
    // A nested type's parameters its owner gives it (`Paged.Page` takes `Paged`'s `T` first):
    // written for it where it is named unqualified, inside the owner, as Swift reads `Page`
    // there as `Paged<T>.Page`.
    let generics: std::collections::BTreeMap<&str, &[Ident]> = file
        .items
        .iter()
        .filter(|i| type_item(i))
        .map(|i| (i.kind.name().name.as_str(), generics_of(&i.kind)))
        .collect();
    let captured: std::collections::BTreeMap<String, Vec<String>> = known
        .iter()
        .filter_map(|path| {
            let (parent, _) = path.rsplit_once('.')?;
            let owner = generics.get(parent).filter(|g| !g.is_empty())?;
            Some((path.clone(), owner.iter().map(|g| g.name.clone()).collect()))
        })
        .collect();
    for item in &mut file.items {
        let chain = scope_of(item);
        let mut q = Qualify { known: &known, captured: &captured, chain };
        q.item(item);
    }
}

/// The types whose nested names an item sees unqualified, innermost first: a type's own path
/// and its parents' (`Locale.HourCycle`, `Locale`), a member's type's (`Locale$label` is
/// `Locale`'s).
fn scope_of(item: &Item) -> Vec<String> {
    let name = &item.kind.name().name;
    let owner = match &item.kind {
        ItemKind::Fn(_) | ItemKind::Const(_) => match crate::extensions::demangle(name) {
            Some((owner, _, _)) => owner.to_string(),
            None => return Vec::new(),
        },
        ItemKind::Extension(x) => crate::extensions::key(&x.name.name).to_string(),
        _ if type_item(item) => name.clone(),
        _ => return Vec::new(),
    };
    let mut chain = vec![owner.clone()];
    let mut at = owner.as_str();
    while let Some((parent, _)) = at.rsplit_once('.') {
        chain.push(parent.to_string());
        at = parent;
    }
    chain
}

struct Qualify<'k> {
    known: &'k BTreeSet<String>,
    /// Each nested type's owner's type parameters (`Paged.Page`: `T`).
    captured: &'k std::collections::BTreeMap<String, Vec<String>>,
    chain: Vec<String>,
}

impl Qualify<'_> {
    /// `name` (`HourCycle`, `HourCycle.Sub`) as the nested type it names in scope, if one.
    fn resolve(&self, name: &str) -> Option<String> {
        let first = name.split('.').next().unwrap_or(name);
        let rest = &name[first.len()..];
        self.chain
            .iter()
            .map(|scope| format!("{scope}.{first}"))
            .find(|path| self.known.contains(path))
            .map(|path| path + rest)
    }

    fn ident(&self, ident: &mut Ident) {
        if let Some(path) = self.resolve(&ident.name) {
            ident.name = path;
        }
    }

    fn item(&mut self, item: &mut Item) {
        match &mut item.kind {
            ItemKind::Struct(s) => {
                for field in &mut s.fields {
                    self.ty(&mut field.ty);
                    if let Some(d) = &mut field.default {
                        self.expr(d);
                    }
                }
                if let Some(body) = &mut s.surface {
                    self.body(body);
                }
            }
            ItemKind::Enum(e) => {
                for v in &mut e.variants {
                    v.payload.iter_mut().for_each(|p| self.ty(&mut p.ty));
                }
                e.conformances.iter_mut().for_each(|c| self.ty(c));
                self.members(&mut e.members);
            }
            ItemKind::Alias(a) => self.ty(&mut a.ty),
            ItemKind::Fn(f) => self.func(f),
            ItemKind::View(v) => {
                v.params.iter_mut().flatten().for_each(|p| self.param(p));
                v.constraints.iter_mut().for_each(|(_, t)| self.ty(t));
                for member in &mut v.members {
                    match member {
                        Member::State(s) => {
                            if let Some(t) = &mut s.ty {
                                self.ty(t);
                            }
                            self.expr(&mut s.value);
                        }
                        Member::Let(l) => self.let_stmt(l),
                        Member::Fn(f) => self.func(f),
                        Member::Effect(e) => {
                            if let Some(id) = &mut e.id {
                                self.expr(id);
                            }
                            self.block(&mut e.body);
                        }
                        Member::Equal(e) => self.block(&mut e.body),
                    }
                }
                self.block(&mut v.body);
                if let Some(body) = &mut v.surface {
                    self.body(body);
                }
            }
            ItemKind::Const(c) => {
                if let Some(t) = &mut c.ty {
                    self.ty(t);
                }
                self.expr(&mut c.value);
            }
            ItemKind::Extension(x) => self.body(&mut x.body),
            ItemKind::Class(c) => self.body(&mut c.body),
            ItemKind::Protocol(p) => {
                p.inherits.iter_mut().for_each(|t| self.ty(t));
                for r in &mut p.requirements {
                    match r {
                        Requirement::Property { ty, .. } => self.ty(ty),
                        Requirement::Func { decl, .. } => self.func(decl),
                        Requirement::AssociatedType { bound, default, .. } => {
                            bound.iter_mut().chain(default.iter_mut()).for_each(|t| self.ty(t));
                        }
                    }
                }
            }
            ItemKind::Extern(m) => m.items.iter_mut().for_each(|i| self.item(i)),
            ItemKind::Test(t) => self.block(&mut t.body),
        }
    }

    fn body(&mut self, body: &mut TypeBody) {
        body.conformances.iter_mut().for_each(|c| self.ty(c));
        self.members(&mut body.members);
    }

    fn members(&mut self, members: &mut [TypeMember]) {
        for member in members {
            match &mut member.kind {
                TypeMemberKind::Stored { ty, value, .. } => {
                    if let Some(t) = ty {
                        self.ty(t);
                    }
                    if let Some(v) = value {
                        self.expr(v);
                    }
                }
                TypeMemberKind::Computed { ty, body, .. } => {
                    self.ty(ty);
                    self.block(body);
                }
                TypeMemberKind::Func(f) => self.func(f),
                TypeMemberKind::Let(l) => self.let_stmt(l),
                TypeMemberKind::Type(item) => self.item(item),
                TypeMemberKind::Subscript { params, ret, body, setter, .. } => {
                    params.iter_mut().for_each(|p| self.param(p));
                    self.ty(ret);
                    self.block(body);
                    if let Some(setter) = setter {
                        self.block(&mut setter.body);
                    }
                }
            }
        }
    }

    fn func(&mut self, f: &mut FnDecl) {
        f.params.iter_mut().for_each(|p| self.param(p));
        f.constraints.iter_mut().for_each(|(_, t)| self.ty(t));
        if let Some(t) = &mut f.throws.as_mut().and_then(|t| t.ty.as_mut()) {
            self.ty(t);
        }
        if let Some(r) = &mut f.ret {
            self.ty(r);
        }
        self.block(&mut f.body);
    }

    fn param(&mut self, p: &mut Param) {
        self.ty(&mut p.ty);
        if let Some(d) = &mut p.default {
            self.expr(d);
        }
    }

    fn ty(&mut self, ty: &mut TypeExpr) {
        match &mut ty.kind {
            TypeKind::Named { name, args, split } => {
                args.iter_mut().for_each(|a| self.ty(a));
                if let Some(path) = self.resolve(&name.name) {
                    // `Page` inside `Paged<T>`: `Paged<T>.Page`, the owner's `T` given.
                    if split.is_empty()
                        && let Some(captured) = self.captured.get(&path)
                    {
                        let given = captured.iter().map(|g| TypeExpr {
                            kind: TypeKind::Named {
                                name: Ident { name: g.clone(), span: name.span },
                                args: Vec::new(),
                                split: Vec::new(),
                            },
                            span: name.span,
                        });
                        args.splice(0..0, given);
                    }
                    name.name = path;
                }
            }
            TypeKind::List(t) | TypeKind::Optional(t) => self.ty(t),
            TypeKind::Map(k, v) => {
                self.ty(k);
                self.ty(v);
            }
            TypeKind::Tuple(ts, _) | TypeKind::Composition(ts) => ts.iter_mut().for_each(|t| self.ty(t)),
            TypeKind::Fn { params, ret, .. } => {
                params.iter_mut().for_each(|t| self.ty(t));
                self.ty(ret);
            }
            TypeKind::Record(fields) => fields.iter_mut().for_each(|(_, t)| self.ty(t)),
            TypeKind::Strings(_) | TypeKind::Error => {}
        }
    }

    fn block(&mut self, block: &mut Block) {
        self.stmts(&mut block.stmts);
    }

    fn stmts(&mut self, stmts: &mut [Stmt]) {
        for stmt in stmts {
            self.stmt(stmt);
        }
    }

    fn let_stmt(&mut self, l: &mut LetStmt) {
        self.pattern(&mut l.pattern);
        if let Some(t) = &mut l.ty {
            self.ty(t);
        }
        self.expr(&mut l.value);
    }

    fn cond(&mut self, cond: &mut Cond) {
        for clause in cond.clauses_mut() {
            match clause {
                Cond::Expr(e) => self.expr(e),
                Cond::Let(p, e) | Cond::Case(p, e) => {
                    self.pattern(p);
                    self.expr(e);
                }
                Cond::List(_) => {}
            }
        }
    }

    fn stmt(&mut self, stmt: &mut Stmt) {
        match &mut stmt.kind {
            StmtKind::Let(l) => self.let_stmt(l),
            StmtKind::Deferred(d) => self.ty(&mut d.ty),
            StmtKind::Var(v) => {
                if let Some(t) = &mut v.ty {
                    self.ty(t);
                }
                self.expr(&mut v.value);
            }
            StmtKind::Assign(a) => {
                self.expr(&mut a.target);
                self.expr(&mut a.value);
            }
            StmtKind::Return(e) => {
                if let Some(e) = e {
                    self.expr(e);
                }
            }
            StmtKind::Func(func) => self.func(func),
            StmtKind::Defer(b) => self.block(b),
            StmtKind::While(w) => {
                self.cond(&mut w.cond);
                self.block(&mut w.body);
            }
            StmtKind::For(x) => {
                self.pattern(&mut x.pattern);
                self.expr(&mut x.iter);
                self.block(&mut x.body);
            }
            StmtKind::Guard(g) => {
                self.cond(&mut g.cond);
                self.block(&mut g.otherwise);
            }
            StmtKind::Break(_) | StmtKind::Continue(_) | StmtKind::Fallthrough => {}
            StmtKind::Throw(e) | StmtKind::Expr(e) => self.expr(e),
            StmtKind::Do(d) => {
                self.block(&mut d.body);
                for c in &mut d.catches {
                    if let Some(t) = &mut c.ty {
                        self.ty(t);
                    }
                    if let Some(p) = &mut c.pattern {
                        self.pattern(p);
                    }
                    self.block(&mut c.body);
                }
            }
        }
    }

    fn pattern(&mut self, pattern: &mut Pattern) {
        match &mut pattern.kind {
            PatternKind::Case { ty, args, .. } => {
                if let Some(t) = ty {
                    self.ident(t);
                }
                args.iter_mut().flatten().for_each(|p| self.pattern(p));
            }
            PatternKind::Literal(e) => self.expr(e),
            PatternKind::Range { lo, hi, .. } => [lo, hi].into_iter().flatten().for_each(|e| self.expr(e)),
            PatternKind::Tuple(ps) | PatternKind::Or(ps) => ps.iter_mut().for_each(|p| self.pattern(p)),
            PatternKind::Record(entries) => {
                entries.iter_mut().filter_map(|(_, p)| p.as_mut()).for_each(|p| self.pattern(p))
            }
            PatternKind::Wildcard | PatternKind::Bind(_) | PatternKind::None => {}
        }
    }

    fn closure(&mut self, c: &mut Closure) {
        for p in &mut c.params {
            if let Some(t) = &mut p.ty {
                self.ty(t);
            }
        }
        if let Some(r) = &mut c.ret {
            self.ty(r);
        }
        self.stmts(&mut c.body);
    }

    /// Children first, then the node: `Locale.HourCycle.oneToTwelve`'s `Locale.HourCycle` is one
    /// name before `.oneToTwelve` is read on it.
    fn expr(&mut self, expr: &mut Expr) {
        match &mut expr.kind {
            ExprKind::Name(name) => {
                if let Some(path) = self.resolve(name) {
                    *name = path;
                }
            }
            ExprKind::KeyPath { root, path, chained } => {
                if let Some(r) = root {
                    self.ident(r);
                    // `\Locale.HourCycle.x`: the root is the nested type.
                    while let Some(next) = path.first()
                        && path.len() > 1
                        && self.known.contains(&format!("{}.{}", r.name, next.name))
                    {
                        let next = path.remove(0);
                        chained.remove(0);
                        r.name = format!("{}.{}", r.name, next.name);
                        r.span = r.span.to(next.span);
                    }
                }
            }
            ExprKind::TypeApply { name, args } => {
                self.ident(name);
                args.iter_mut().for_each(|a| self.ty(a));
            }
            ExprKind::Str { parts, .. } => {
                for part in parts {
                    if let StrPart::Interp(e) = part {
                        self.expr(e);
                    }
                }
            }
            ExprKind::Is(e, t) | ExprKind::CastAs(e, t, _) => {
                self.expr(e);
                self.ty(t);
            }
            ExprKind::Paren(e)
            | ExprKind::Spread(e)
            | ExprKind::Unary(_, e)
            | ExprKind::Await(e)
            | ExprKind::Try(e)
            | ExprKind::Force(e)
            | ExprKind::InOut(e)
            | ExprKind::Throwing(_, e)
            | ExprKind::OptField(e, _) => self.expr(e),
            ExprKind::Field(object, member) => {
                self.expr(object);
                if let ExprKind::Name(base) = &object.kind {
                    let path = format!("{base}.{}", member.name);
                    if self.known.contains(&path) {
                        expr.kind = ExprKind::Name(path);
                    }
                } else if let ExprKind::TypeApply { name, args } = &object.kind {
                    // `Paged<String>.Page(…)`: the nested type, given its owner's arguments.
                    let path = format!("{}.{}", name.name, member.name);
                    if self.known.contains(&path) {
                        let name = Ident { name: path, span: name.span.to(member.span) };
                        expr.kind = ExprKind::TypeApply { name, args: args.clone() };
                    }
                }
            }
            ExprKind::Tuple(items, _) | ExprKind::List(items) => items.iter_mut().for_each(|e| self.expr(e)),
            ExprKind::Map(entries) => {
                for (k, v) in entries {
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
            ExprKind::Call(call) => {
                self.expr(&mut call.callee);
                call.args.iter_mut().for_each(|a| self.expr(&mut a.value));
                if let Some(c) = &mut call.trailing {
                    self.closure(c);
                }
            }
            ExprKind::Closure(c) => self.closure(c),
            ExprKind::If(i) => self.if_expr(i),
            ExprKind::Match(m) => {
                self.expr(&mut m.scrutinee);
                for arm in &mut m.arms {
                    self.pattern(&mut arm.pattern);
                    if let Some(g) = &mut arm.guard {
                        self.expr(g);
                    }
                    match &mut arm.body {
                        ArmBody::Expr(e) => self.expr(e),
                        ArmBody::Block(b) => self.block(b),
                    }
                }
            }
            ExprKind::Task(b) => self.block(b),
            ExprKind::Int(_)
            | ExprKind::Float(_)
            | ExprKind::Bool(_)
            | ExprKind::None
            | ExprKind::Unit
            | ExprKind::ImplicitMember(_)
            | ExprKind::Binding(_)
            | ExprKind::Error => {}
        }
    }

    fn if_expr(&mut self, i: &mut IfExpr) {
        self.cond(&mut i.cond);
        self.block(&mut i.then);
        match i.otherwise.as_deref_mut() {
            Some(Else::If(e)) => self.expr(e),
            Some(Else::Block(b)) => self.block(b),
            None => {}
        }
    }
}
