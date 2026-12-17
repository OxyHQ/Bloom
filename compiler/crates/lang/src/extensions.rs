//! `extension T { … }` and a data struct's methods (ADR 0002, section 5): lowered,
//! before checking, to free functions that the checker finds by the receiver's type.
//!
//! ```swift
//! extension String {
//!   public func padded(to width: Int) -> String { … }   // String$padded(self, width)
//!   public var isBlank: Bool { self.trimmed().isEmpty }  // String$isBlank(self)
//!   public static func repeating(_ s: String, count: Int) -> String { … }  // String$$repeating
//! }
//! ```
//!
//! An instance member `m` of `T` becomes `T$m`, whose first parameter is `self`; a static
//! one becomes `T$$m` (a static computed property `T$$get$m`, called where it is read). `x.m(…)` and `x.m` (a computed property) on a value of type `T`,
//! and `T.m(…)` / `T.m`, resolve to them (statically dispatched: nothing exists at
//! runtime but the functions). The built-in types extend under their Bloom names:
//! `String`, `Int`, `Double` (`Float` too), `Bool`, `Array` (generic over `Element`),
//! `Dictionary` (`[String: Value]`), `Set` (`Element`), `Optional` (`Wrapped`), `Error`.

use crate::ast::*;

/// Whether a lowered function is an `init` (`T$$init`, or a value type's `T$$init$label…`).
pub fn is_init(name: &str) -> bool {
    let name = overload_base(name).unwrap_or(name);
    name.ends_with("$$init") || name.contains("$$init$")
}

/// The name a member `member` of type `owner` is lowered to.
/// The name an operator's `static func` lowers to (`+` is `add`, so `T$$add`); `prefix`: a prefix
/// operator's (`-` is `neg`).
pub fn operator_name(op: &str, prefix: bool) -> Option<&'static str> {
    Some(match (op, prefix) {
        ("<", _) => "lt",
        ("-", true) => "neg",
        ("!", true) => "not",
        ("+", false) => "add",
        ("-", false) => "sub",
        ("*", false) => "mul",
        ("/", false) => "div",
        ("%", false) => "rem",
        ("+=", false) => "addAssign",
        ("-=", false) => "subAssign",
        ("*=", false) => "mulAssign",
        ("/=", false) => "divAssign",
        ("%=", false) => "remAssign",
        _ => return None,
    })
}

pub fn mangle(owner: &str, member: &str, is_static: bool) -> String {
    format!("{owner}{}{member}", if is_static { "$$" } else { "$" })
}

/// The built-in types an extension extends under their Bloom names.
pub const BUILTIN: &[&str] = &[
    "String",
    "Int",
    "Double",
    "Bool",
    "Array",
    "Dictionary",
    "Set",
    "Optional",
    "Error",
    "Date",
    "Range",
    "ClosedRange",
];

/// A built-in type's `init` by its labels (`_` for an unlabelled parameter): `T$$init` when it
/// takes none, else `T$$init$label$…`.
pub fn init_name<'a>(owner: &str, labels: impl Iterator<Item = Option<&'a str>>) -> String {
    let mut name = mangle(owner, "init", true);
    for label in labels {
        name.push('$');
        name.push_str(label.unwrap_or("_"));
    }
    name
}

/// A written type name's extension key: `Float` is `Double`.
pub fn key(name: &str) -> &str {
    match name {
        "Float" => "Double",
        other => other,
    }
}

/// The member an extension function was lowered from (`String$padded` → `("String", "padded", false)`).
/// An overload's (`Double$formatted$0$digits`) is its base's member; a free function's overload
/// (`describe$0$count`) is no member.
pub fn demangle(name: &str) -> Option<(&str, &str, bool)> {
    let name = overload_base(name).unwrap_or(name);
    if let Some((owner, member)) = name.split_once("$$") {
        return Some((owner, member.strip_prefix("get$").unwrap_or(member), true));
    }
    let (owner, member) = name.split_once('$')?;
    Some((owner, member, false))
}

fn named(name: &str, args: Vec<TypeExpr>, span: Span) -> TypeExpr {
    TypeExpr {
        kind: TypeKind::Named { name: Ident { name: name.into(), span }, args, split: Vec::new() },
        span,
    }
}

/// `self`'s type, and the type parameters it brings.
fn self_type(name: &Ident, written: &[Ident], local: Option<&[Ident]>) -> (TypeExpr, Vec<Ident>) {
    let span = name.span;
    let generic = |default: &str| -> Vec<Ident> {
        if written.is_empty() { vec![Ident { name: default.into(), span }] } else { written.to_vec() }
    };
    let param = |g: &Ident| named(&g.name, Vec::new(), span);
    match name.name.as_str() {
        "Array" => {
            let g = generic("Element");
            (TypeExpr { kind: TypeKind::List(Box::new(param(&g[0]))), span }, g)
        }
        "Dictionary" => {
            let g = generic("Value");
            let key = named("String", Vec::new(), span);
            (TypeExpr { kind: TypeKind::Map(Box::new(key), Box::new(param(&g[0]))), span }, g)
        }
        "Optional" => {
            let g = generic("Wrapped");
            (TypeExpr { kind: TypeKind::Optional(Box::new(param(&g[0]))), span }, g)
        }
        "Set" => {
            let g = generic("Element");
            (named("Set", vec![param(&g[0])], span), g)
        }
        // `extension ClosedRange { … }` (Swift's): over its `Bound`.
        "Range" | "ClosedRange" => {
            let g = generic("Bound");
            (named(&name.name, vec![param(&g[0])], span), g)
        }
        _ => {
            let g = if written.is_empty() {
                local.map(<[Ident]>::to_vec).unwrap_or_default()
            } else {
                written.to_vec()
            };
            let mut ty = named(&name.name, g.iter().map(param).collect(), span);
            // It may be a protocol's (declared in another file): marked, so `protocol_members`
            // can read it back as the conforming type, `Self`.
            if g.is_empty()
                && let TypeKind::Named { split, .. } = &mut ty.kind
            {
                *split = vec![SELF_MARK];
            }
            (ty, g)
        }
    }
}

/// Marks the extended type where lowering wrote it for `Self` (`TypeKind::Named.split`, which only
/// the parser and formatter otherwise read): in a protocol's extension it is the conforming type.
/// Inert anywhere else.
const SELF_MARK: u32 = u32::MAX;

/// A protocol extension member's types: each `Self` lowering wrote as `owner` (marked) is `Self`
/// again, the conforming type it is generic over.
fn restore_self(ty: &mut TypeExpr, owner: &str) {
    match &mut ty.kind {
        TypeKind::Named { name, args, split } => {
            if name.name == owner && args.is_empty() && split.as_slice() == [SELF_MARK] {
                name.name = "Self".into();
                split.clear();
                return;
            }
            args.iter_mut().for_each(|a| restore_self(a, owner));
        }
        TypeKind::List(t) | TypeKind::Optional(t) => restore_self(t, owner),
        TypeKind::Map(k, v) => {
            restore_self(k, owner);
            restore_self(v, owner);
        }
        TypeKind::Tuple(ts, _) | TypeKind::Composition(ts) => {
            ts.iter_mut().for_each(|t| restore_self(t, owner))
        }
        TypeKind::Fn { params, ret, .. } => {
            params.iter_mut().for_each(|t| restore_self(t, owner));
            restore_self(ret, owner);
        }
        TypeKind::Record(fields) => fields.iter_mut().for_each(|(_, t)| restore_self(t, owner)),
        TypeKind::Strings(_) | TypeKind::Error => {}
    }
}

/// `Self` in `ty`, as the extended type.
fn replace_self(ty: &mut TypeExpr, with: &TypeExpr) {
    match &mut ty.kind {
        TypeKind::Named { name, args, .. } => {
            if name.name == "Self" && args.is_empty() {
                *ty = with.clone();
                return;
            }
            for a in args {
                replace_self(a, with);
            }
        }
        TypeKind::List(t) | TypeKind::Optional(t) => replace_self(t, with),
        TypeKind::Map(k, v) => {
            replace_self(k, with);
            replace_self(v, with);
        }
        TypeKind::Tuple(ts, _) => ts.iter_mut().for_each(|t| replace_self(t, with)),
        TypeKind::Fn { params, ret, .. } => {
            params.iter_mut().for_each(|t| replace_self(t, with));
            replace_self(ret, with);
        }
        TypeKind::Record(fields) => fields.iter_mut().for_each(|(_, t)| replace_self(t, with)),
        TypeKind::Composition(parts) => parts.iter_mut().for_each(|t| replace_self(t, with)),
        TypeKind::Strings(_) | TypeKind::Error => {}
    }
}
struct Owner<'a> {
    key: String,
    self_ty: TypeExpr,
    generics: Vec<Ident>,
    visibility: Visibility,
    written: bool,
    span: Span,
    name: &'a Ident,
    /// The names a member's body reads as `self.name` when it binds none of them itself
    /// (Swift's implicit `self`): the type's stored properties and instance members.
    members: &'a [String],
    /// The names a static member's body reads as `T.name` when it binds none of them itself
    /// (Swift's: in a `static func`, `count` is `Self.count`): the type's static members here.
    statics: Vec<String>,
    /// A struct's, an enum's or a class's own body (never an extension's, which may be a
    /// protocol's): `Self` in an expression (`Self.next`, `Self(…)`) is the type.
    concrete: bool,
    /// A value type (a built-in one, or a struct): its `init`s are told apart by their labels and
    /// each body gives the value it makes. A class's `init` makes `self` (`T$$init`).
    value_init: bool,
    /// `extension Titled where Self: Equatable`: what each member also needs of `Self`.
    constraints: Vec<(Ident, TypeExpr)>,
    /// `extension Array where Element == String`: each member's type parameters lack the name,
    /// which stands for the type in it (`FnDecl.same_types`).
    same_types: Vec<(Ident, TypeExpr)>,
}

/// The setter a stored property's observers lower to: `let oldValue = self.name`, the `willSet`
/// body, the store, then the `didSet` body (`set(newValue) { … }`).
fn observed_setter(name: &Ident, observers: &Observers, ids: &mut Ids) -> Setter {
    let span = observers.span;
    let value = observers
        .will_set
        .as_ref()
        .and_then(|w| w.param.clone())
        .unwrap_or(Ident { name: "newValue".into(), span });
    let expr = |ids: &mut Ids, kind: ExprKind| Expr { id: ids.next(), kind, span };
    let field = |ids: &mut Ids| {
        let this = expr(ids, ExprKind::Name("self".into()));
        expr(ids, ExprKind::Field(Box::new(this), name.clone()))
    };
    let mut stmts = Vec::new();
    // The old value, when `didSet` reads it (Swift's: only then is it kept).
    if let Some(did) = &observers.did_set
        && let old = did.param.clone().unwrap_or(Ident { name: "oldValue".into(), span })
        && reads_name(&did.body.stmts, &old.name)
    {
        let pattern = Pattern { kind: PatternKind::Bind(old), span };
        let value = field(ids);
        stmts.push(Stmt {
            kind: StmtKind::Let(LetStmt { pattern, ty: None, value, span, is_async: false }),
            span,
        });
    }
    if let Some(will) = &observers.will_set {
        stmts.extend(will.body.stmts.iter().cloned());
    }
    let target = field(ids);
    let given = expr(ids, ExprKind::Name(value.name.clone()));
    stmts.push(Stmt {
        kind: StmtKind::Assign(AssignStmt { target, op: AssignOp::Set, value: given, span }),
        span,
    });
    if let Some(did) = &observers.did_set {
        stmts.extend(did.body.stmts.iter().cloned());
    }
    Setter { param: Some(value), body: Block { stmts, span }, span }
}

/// Whether `stmts` read the name `name`.
fn reads_name(stmts: &[Stmt], name: &str) -> bool {
    let mut found = false;
    crate::check::walk_stmts(stmts, &mut |n, _| found |= n == name);
    found
}

/// A literal's type, written for a stored or observed property declared without one
/// (`var n = 0 { … }`); an initializer's too, whose type it names (Swift's): `[String]()`,
/// `[String: Int]()`, `Set<Int>()`, `Date()`, `Double(3)`, `Draft(title: "")`.
pub(crate) fn literal_type(value: &Expr) -> Option<TypeExpr> {
    if let ExprKind::Call(call) = &value.kind {
        return match &call.callee.kind {
            ExprKind::TypeApply { name, args } if name.name == "[]" && args.len() == 1 => {
                Some(args[0].clone())
            }
            ExprKind::TypeApply { name, args } if is_type_name(&name.name) => {
                Some(named(&name.name, args.clone(), value.span))
            }
            ExprKind::Name(name) if is_type_name(name) => Some(named(name, Vec::new(), value.span)),
            _ => None,
        };
    }
    let name = match &value.kind {
        ExprKind::Int(_) => "Int",
        ExprKind::Float(_) => "Double",
        ExprKind::Bool(_) => "Bool",
        // A string, interpolated or not (`"rows: \(n)"`).
        ExprKind::Str { .. } => "String",
        ExprKind::Unary(UnaryOp::Neg, inner) => return literal_type(inner),
        _ => return None,
    };
    Some(named(name, Vec::new(), value.span))
}

/// A built-in type's own instance members (`count`, `filter`), which a member of an extension of
/// it reads on `self` (Swift's implicit `self`).
fn builtin_members(key: &str) -> Vec<String> {
    use crate::types::Ty;
    let (ty, props): (Ty, &[&str]) = match key {
        "Array" => (Ty::List(Box::new(Ty::Unknown)), &["count", "isEmpty", "first", "last"]),
        "String" => (Ty::Str, &["count", "isEmpty", "utf16"]),
        "Dictionary" => (Ty::Map(Box::new(Ty::Unknown)), &["count", "isEmpty", "keys", "values"]),
        "Set" => (Ty::Set(Box::new(Ty::Unknown)), &["count", "isEmpty"]),
        _ => return Vec::new(),
    };
    let methods = crate::check::method_names(&ty);
    props.iter().chain(methods.iter()).map(|n| n.to_string()).collect()
}

/// A function's type parameters without the names its same-type requirements fix.
fn fixed_generics(f: &mut FnDecl) {
    if !f.same_types.is_empty() {
        let fixed: Vec<String> = f.same_types.iter().map(|(n, _)| n.name.clone()).collect();
        f.generics.retain(|g| !fixed.contains(&g.name));
    }
}

/// The attributes the language knows itself; any other capitalized one on a `var` is a property
/// wrapper's (`@Clamped(hi: 10) var level = 5`).
const BUILTIN_ATTRS: &[&str] = &[
    "State",
    "Binding",
    "Environment",
    "Namespace",
    "Observable",
    "ObservationIgnored",
    "Published",
    "Bindable",
    "Transparent",
    "Model",
    "Query",
    "PagedQuery",
    "CodingKey",
    // `Codable`'s: a field that takes what it can read (`codable.rs`).
    "Lenient",
    // `Validatable`'s constraints (`validate.rs`): reserved, never a property wrapper's.
    "Min",
    "Max",
    "MinLength",
    "MaxLength",
    "MinCount",
    "MaxCount",
    "Pattern",
    "Email",
    "Url",
    "Refine",
    "Valid",
    "Attribute",
    "MainActor",
    "FocusState",
    "AppStorage",
    "ViewBuilder",
    "Forwarded",
];

/// A declaration's property wrappers, outermost first (Swift's order: `@A @B var x` is
/// `A(wrappedValue: B(wrappedValue: …))`).
fn wrappers(modifiers: &Modifiers) -> Vec<Attr> {
    modifiers
        .attrs
        .iter()
        .filter(|a| {
            a.name.name.starts_with(|c: char| c.is_ascii_uppercase())
                && !BUILTIN_ATTRS.contains(&a.name.name.as_str())
        })
        .cloned()
        .collect()
}

/// Whether a member is a wrapped stored property (`@Clamped var level = 5`).
pub fn is_wrapped(modifiers: &Modifiers) -> bool {
    !modifiers.is_static && !wrappers(modifiers).is_empty()
}

/// The storage of a wrapped value: `A(wrappedValue: B(wrappedValue: v, b…), a…)`, or the innermost
/// wrapper's own `init` (`W(a…)`) where the property starts with no value.
fn wrapper_init(attrs: &[Attr], value: Option<&Expr>, ids: &mut Ids, span: Span) -> Option<Expr> {
    let mut inner = value.cloned();
    for attr in attrs.iter().rev() {
        let mut args = attr.args.clone();
        if let Some(v) = inner.take() {
            let at = v.span;
            args.insert(
                0,
                Arg {
                    label: Some(Ident { name: "wrappedValue".into(), span: at }),
                    spread: false,
                    value: v,
                    span: at,
                },
            );
        } else if !std::ptr::eq(attr, attrs.last().expect("one")) {
            return None;
        }
        let callee =
            Expr { id: ids.next(), kind: ExprKind::Name(attr.name.name.clone()), span: attr.name.span };
        inner = Some(Expr {
            id: ids.next(),
            kind: ExprKind::Call(Call {
                callee: Box::new(callee),
                args,
                parens: true,
                trailing: None,
                optional: false,
            }),
            span,
        });
    }
    inner
}

/// `place.wrappedValue` once per wrapper: the wrapped value through its storage.
fn wrapped_path(mut place: Expr, depth: usize, ids: &mut Ids) -> Expr {
    for _ in 0..depth {
        let span = place.span;
        place = Expr {
            id: ids.next(),
            kind: ExprKind::Field(Box::new(place), Ident { name: "wrappedValue".into(), span }),
            span,
        };
    }
    place
}

/// `@Clamped(hi: 10) var level: Int = 5` of a struct or a class (Swift's property wrapper): its
/// storage `_level`, `Clamped(wrappedValue: 5, hi: 10)` (its type the wrapper's, of `Int` when it is
/// generic: `$wrapper$Clamped`), and the computed `level`, read and written through
/// `_level.wrappedValue`; `$level` in the type is `_level.projectedValue`. A view's property keeps
/// the built-in `@State`/`@Binding`/`@Environment` (B0106).
fn wrapped_members(file: &mut File, diagnostics: &mut Vec<crate::diagnostic::Diagnostic>) {
    use crate::diagnostic::Diagnostic;
    let mut ids = Ids(u32::MAX / 8 * 7);
    for item in &mut file.items {
        let (members, fields, view) = match &mut item.kind {
            ItemKind::Class(c) => (&mut c.body.members, None, false),
            ItemKind::Struct(s) => {
                let Some(body) = s.surface.as_mut() else { continue };
                let view = body
                    .conformances
                    .iter()
                    .any(|c| matches!(&c.kind, TypeKind::Named { name, .. } if name.name == "View"));
                (&mut body.members, Some(&mut s.fields), view)
            }
            _ => continue,
        };
        let mut wrapped: Vec<String> = Vec::new();
        let mut out = Vec::new();
        let mut added_fields = Vec::new();
        for member in std::mem::take(members) {
            let attrs = wrappers(&member.modifiers);
            let TypeMemberKind::Stored { mutable, name, ty, value, .. } = &member.kind else {
                out.push(member);
                continue;
            };
            if attrs.is_empty() || member.modifiers.is_static {
                out.push(member);
                continue;
            }
            let fail = |diagnostics: &mut Vec<Diagnostic>, message: String, label: &str, help: String| {
                diagnostics.push(
                    Diagnostic::error("B0106", name.span, message).label(label).help(help).spec("44-structs"),
                );
            };
            if view {
                fail(
                    diagnostics,
                    format!("`@{}` wraps no view's property yet", attrs[0].name.name),
                    "a view's state is `@State`, `@Binding` or `@Environment`",
                    "keep the value in a `@State var`, or in a model the view reads".into(),
                );
                continue;
            }
            if !mutable {
                fail(
                    diagnostics,
                    "a wrapped property is a `var`".into(),
                    "its wrapper may change it",
                    format!("write `var {}`", name.name),
                );
                continue;
            }
            let Some(value_ty) = ty.clone().or_else(|| value.as_ref().and_then(literal_type)) else {
                fail(
                    diagnostics,
                    "a wrapped property names its type".into(),
                    "its value is the wrapper's",
                    format!("write `var {}: T = …`", name.name),
                );
                continue;
            };
            let span = member.span;
            let Some(init) = wrapper_init(&attrs, value.as_ref(), &mut ids, span) else {
                fail(
                    diagnostics,
                    "a wrapped property starts with a value".into(),
                    "its wrappers wrap one",
                    format!("write `var {} = …`", name.name),
                );
                continue;
            };
            let storage_name = format!("_{}", name.name);
            let storage_ty = attrs.iter().rev().fold(value_ty.clone(), |inner, a| TypeExpr {
                kind: TypeKind::Named {
                    name: Ident { name: format!("$wrapper${}", a.name.name), span: a.name.span },
                    args: vec![inner],
                    split: Vec::new(),
                },
                span: a.span,
            });
            let place = |ids: &mut Ids| {
                let this = Expr { id: ids.next(), kind: ExprKind::Name("self".into()), span };
                let storage = Expr {
                    id: ids.next(),
                    kind: ExprKind::Field(Box::new(this), Ident { name: storage_name.clone(), span }),
                    span,
                };
                wrapped_path(storage, attrs.len(), ids)
            };
            let read = place(&mut ids);
            let target = place(&mut ids);
            let new_value = Expr { id: ids.next(), kind: ExprKind::Name("newValue".into()), span };
            let mut modifiers = member.modifiers.clone();
            modifiers.attrs.retain(|a| !attrs.contains(a));
            added_fields.push(Field {
                name: Ident { name: storage_name.clone(), span: name.span },
                ty: storage_ty.clone(),
                default: Some(init.clone()),
                span,
            });
            out.push(TypeMember {
                visibility: Visibility::Private,
                modifiers: Modifiers::default(),
                kind: TypeMemberKind::Stored {
                    mutable: true,
                    name: Ident { name: storage_name, span: name.span },
                    ty: Some(storage_ty),
                    value: Some(init),
                    observers: None,
                },
                span,
            });
            out.push(TypeMember {
                visibility: member.visibility,
                modifiers,
                kind: TypeMemberKind::Computed {
                    name: name.clone(),
                    ty: value_ty,
                    body: Block { stmts: vec![Stmt { kind: StmtKind::Return(Some(read)), span }], span },
                    setter: Some(Setter {
                        param: None,
                        body: Block {
                            stmts: vec![Stmt {
                                kind: StmtKind::Assign(AssignStmt {
                                    target,
                                    op: AssignOp::Set,
                                    value: new_value,
                                    span,
                                }),
                                span,
                            }],
                            span,
                        },
                        // `newValue` at a span of its own (a local is found by its name's span).
                        span: Span::new(span.start + 2, span.end),
                    }),
                },
                span,
            });
            wrapped.push(name.name.clone());
        }
        // `$level` in the type's members: the outermost wrapper's `projectedValue`.
        if !wrapped.is_empty() {
            for member in &mut out {
                let bodies: Vec<&mut Block> = match &mut member.kind {
                    TypeMemberKind::Func(f) => vec![&mut f.body],
                    TypeMemberKind::Computed { body, setter, .. } => {
                        let mut all = vec![body];
                        if let Some(s) = setter {
                            all.push(&mut s.body);
                        }
                        all
                    }
                    _ => Vec::new(),
                };
                for body in bodies {
                    walk_stmts(
                        &mut body.stmts,
                        &mut |e| {
                            if let ExprKind::Binding(path) = &e.kind
                                && let [first, rest @ ..] = path.as_slice()
                                && wrapped.contains(&first.name)
                            {
                                let span = e.span;
                                let mut place =
                                    Expr { id: ids.next(), kind: ExprKind::Name("self".into()), span };
                                for field in std::iter::once(Ident { name: format!("_{}", first.name), span })
                                    .chain(std::iter::once(Ident { name: "projectedValue".into(), span }))
                                    .chain(rest.iter().cloned())
                                {
                                    place = Expr {
                                        id: ids.next(),
                                        kind: ExprKind::Field(Box::new(place), field),
                                        span,
                                    };
                                }
                                e.kind = place.kind;
                            }
                        },
                        &mut |_| {},
                    );
                }
            }
        }
        *members = out;
        if let Some(fields) = fields {
            fields.extend(added_fields);
        }
    }
}

/// Swift's property wrappers alone, lowered as [`lower`] lowers them (the same nodes and ids, as
/// each step counts its own ids from a fixed base): for a native backend that emits from the
/// parser's tree, whose other type members it lowers itself (`backend::lower_wrappers`).
pub(crate) fn lower_wrappers(file: &mut File) {
    let mut diagnostics = Vec::new();
    wrapped_members(file, &mut diagnostics);
    wrapped_locals(file);
}

/// `@Clamped(hi: 10) var level = 5` in a function's body (Swift 5.4's wrapped local): `var
/// _level = Clamped(wrappedValue: 5, hi: 10)`, the rest of the body reading and writing
/// `_level.wrappedValue` for `level` and `_level.projectedValue` for `$level`.
fn wrapped_locals(file: &mut File) {
    let mut ids = Ids(u32::MAX / 16 * 15);
    for item in &mut file.items {
        let ItemKind::Fn(f) = &mut item.kind else { continue };
        let stmts = &mut f.body.stmts;
        let mut index = 0;
        while index < stmts.len() {
            let StmtKind::Var(v) = &mut stmts[index].kind else {
                index += 1;
                continue;
            };
            if v.wrappers.is_empty() {
                index += 1;
                continue;
            }
            let attrs = std::mem::take(&mut v.wrappers);
            let name = v.name.name.clone();
            let span = v.span;
            let Some(init) = wrapper_init(&attrs, Some(&v.value), &mut ids, span) else {
                index += 1;
                continue;
            };
            let storage = format!("_{name}");
            v.name.name = storage.clone();
            v.ty = None;
            v.value = init;
            let depth = attrs.len();
            walk_stmts(
                &mut stmts[index + 1..],
                &mut |e| match &e.kind {
                    ExprKind::Name(n) if *n == name => {
                        let at = Expr { id: ids.next(), kind: ExprKind::Name(storage.clone()), span: e.span };
                        *e = wrapped_path(at, depth, &mut ids);
                    }
                    ExprKind::Binding(path) if path.len() == 1 && path[0].name == name => {
                        let at = Expr { id: ids.next(), kind: ExprKind::Name(storage.clone()), span: e.span };
                        e.kind = ExprKind::Field(
                            Box::new(at),
                            Ident { name: "projectedValue".into(), span: e.span },
                        );
                    }
                    _ => {}
                },
                &mut |_| {},
            );
            index += 1;
        }
    }
}

/// `lazy var total: Int = e` of a class (Swift's): a field `lazy$total: Int?`, empty, and the
/// computed `total`, which reads it or, the first time, sets it to `e` (read as the class's members
/// are, `self` implicit); setting `total` sets the field. A struct's is B0106: its getter would
/// change the value (Swift's is `mutating`), and a Bloom value has none to change.
fn lazy_members(file: &mut File, diagnostics: &mut Vec<crate::diagnostic::Diagnostic>) {
    let mut ids = Ids(u32::MAX / 4 * 3);
    for item in &mut file.items {
        let members = match &mut item.kind {
            ItemKind::Class(c) => &mut c.body.members,
            ItemKind::Struct(s) => {
                let Some(body) = s.surface.as_mut() else { continue };
                for m in body.members.iter().filter(|m| m.modifiers.is_lazy) {
                    diagnostics.push(
                        crate::diagnostic::Diagnostic::error("B0106", m.span, "a struct has no `lazy var`")
                            .label("its first read would change the value")
                            .help("compute it (`var total: Int { … }`), or keep it in a `final class`")
                            .spec("44-structs"),
                    );
                }
                let lazy: Vec<String> = body
                    .members
                    .iter()
                    .filter(|m| m.modifiers.is_lazy)
                    .filter_map(|m| match &m.kind {
                        TypeMemberKind::Stored { name, .. } => Some(name.name.clone()),
                        _ => None,
                    })
                    .collect();
                body.members.retain(|m| !m.modifiers.is_lazy);
                s.fields.retain(|f| !lazy.contains(&f.name.name));
                continue;
            }
            _ => continue,
        };
        let mut out = Vec::new();
        for member in std::mem::take(members) {
            let TypeMemberKind::Stored { name, ty, value: Some(value), mutable: true, .. } = &member.kind
            else {
                out.push(member);
                continue;
            };
            if !member.modifiers.is_lazy {
                out.push(member);
                continue;
            }
            let span = member.span;
            let Some(ty) = ty.clone().or_else(|| literal_type(value)) else {
                diagnostics.push(
                    crate::diagnostic::Diagnostic::error("B0106", name.span, "a `lazy var` names its type")
                        .label("its value is computed later")
                        .help(format!("write it: `lazy var {}: T = …`", name.name))
                        .spec("44-structs"),
                );
                continue;
            };
            let backing = format!("lazy${}", name.name);
            let mut expr = |kind: ExprKind| Expr { id: ids.next(), kind, span };
            let field = |expr: &mut dyn FnMut(ExprKind) -> Expr| {
                let this = expr(ExprKind::Name("self".into()));
                expr(ExprKind::Field(Box::new(this), Ident { name: backing.clone(), span }))
            };
            let stmt = |kind: StmtKind| Stmt { kind, span };
            // Each binding at a span of its own (a local is found by its name's span), and the
            // setter's `newValue` at a third.
            let at = |k: u32| Span::new(span.start + k, span.start + k + 1);
            let found = Ident { name: "lazy$value".into(), span: at(0) };
            let kept = Ident { name: "lazy$value".into(), span: at(1) };
            // `if let lazy$value = self.lazy$total { return lazy$value }`
            let read = field(&mut expr);
            let found_value = expr(ExprKind::Name(found.name.clone()));
            let early = stmt(StmtKind::Expr(expr(ExprKind::If(IfExpr {
                cond: Cond::Let(
                    Pattern { kind: PatternKind::Bind(found.clone()), span: found.span },
                    Box::new(read),
                ),
                then: Block { stmts: vec![stmt(StmtKind::Return(Some(found_value)))], span },
                otherwise: None,
            }))));
            // `let lazy$value: T = e; self.lazy$total = lazy$value; return lazy$value`
            let first = stmt(StmtKind::Let(LetStmt {
                pattern: Pattern { kind: PatternKind::Bind(kept.clone()), span: kept.span },
                ty: Some(ty.clone()),
                value: value.clone(),
                span,
                is_async: false,
            }));
            let target = field(&mut expr);
            let store = stmt(StmtKind::Assign(AssignStmt {
                target,
                op: AssignOp::Set,
                value: expr(ExprKind::Name(found.name.clone())),
                span,
            }));
            let give = stmt(StmtKind::Return(Some(expr(ExprKind::Name(found.name.clone())))));
            // `set { self.lazy$total = newValue }`
            let target = field(&mut expr);
            let set = Setter {
                param: None,
                body: Block {
                    stmts: vec![stmt(StmtKind::Assign(AssignStmt {
                        target,
                        op: AssignOp::Set,
                        value: expr(ExprKind::Name("newValue".into())),
                        span,
                    }))],
                    span,
                },
                // `newValue` is at its first three characters.
                span: Span::new(span.start + 2, span.end),
            };
            let mut modifiers = member.modifiers.clone();
            modifiers.is_lazy = false;
            out.push(TypeMember {
                visibility: Visibility::Private,
                modifiers: Modifiers { is_lazy: false, ..Modifiers::default() },
                kind: TypeMemberKind::Stored {
                    mutable: true,
                    name: Ident { name: backing.clone(), span: name.span },
                    ty: Some(TypeExpr { kind: TypeKind::Optional(Box::new(ty.clone())), span }),
                    value: Some(expr(ExprKind::None)),
                    observers: None,
                },
                span,
            });
            out.push(TypeMember {
                visibility: member.visibility,
                modifiers,
                kind: TypeMemberKind::Computed {
                    name: name.clone(),
                    ty,
                    body: Block { stmts: vec![early, first, store, give], span },
                    setter: Some(set),
                },
                span,
            });
        }
        *members = out;
    }
}

/// Fresh expression ids for the nodes lowering adds (`self`, `T.case`), past the parser's.
struct Ids(u32);

impl Ids {
    fn next(&mut self) -> ExprId {
        self.0 += 1;
        ExprId(self.0)
    }
}

fn lower_member(owner: &Owner, member: &TypeMember, ids: &mut Ids, out: &mut Vec<Item>) {
    let is_static = member.modifiers.is_static;
    let visibility = if owner.visibility == Visibility::Private && owner.concrete {
        // A `private` type's members are its file's, whatever they say: lowered to `T$m` they are never offered to the module's
        // other files, where a call of another type's member of the same name (`self.send(…)` of an `HTTPClient`) would import them.
        Visibility::Private
    } else if member.modifiers.visibility_span.is_some() || !owner.written {
        member.visibility
    } else {
        owner.visibility
    };
    let modifiers = Modifiers {
        attrs: member.modifiers.attrs.clone(),
        visibility_span: member.modifiers.visibility_span.or(owner.written.then_some(owner.span)),
        ..Modifiers::default()
    };
    let self_param = |span: Span| Param {
        label: Some(Ident { name: "_".into(), span }),
        name: Ident { name: "self".into(), span },
        rest: false,
        spread: false,
        whole: None,
        inout: false,
        ty: owner.self_ty.clone(),
        default: None,
        span,
    };
    let kind = match &member.kind {
        // `static func ==` is a view's or a struct's comparator, read where the type is.
        TypeMemberKind::Func(f) if f.name.name == "==" => return,
        // `init(…)`: the static `T$$init`, which makes `self` and returns it (a class's).
        TypeMemberKind::Func(f) if f.name.name == "init" => {
            let mut f = f.clone();
            // A built-in type's `init`s (`Date(timeIntervalSince1970:)`, `Date(_:strategy:)`) are
            // told apart by their labels, as Swift's are: `Date$$init$timeIntervalSince1970`. Each
            // body gives the value it makes.
            let name = if owner.value_init {
                init_name(
                    &owner.key,
                    f.params
                        .iter()
                        .map(|p| Some(p.label.as_ref().map_or(p.name.name.as_str(), |l| l.name.as_str()))),
                )
            } else {
                mangle(&owner.key, "init", true)
            };
            f.name = Ident { name, span: f.name.span };
            f.generics = owner.generics.iter().cloned().chain(f.generics).collect();
            f.constraints.extend(owner.constraints.iter().cloned());
            f.same_types.extend(owner.same_types.iter().cloned());
            fixed_generics(&mut f);
            for p in &mut f.params {
                replace_self(&mut p.ty, &owner.self_ty);
            }
            // `init?` gives `Self?` (the parser wrote it); any other gives `Self`.
            f.ret = Some(match f.ret.take() {
                Some(mut failable) => {
                    replace_self(&mut failable, &owner.self_ty);
                    failable
                }
                None => owner.self_ty.clone(),
            });
            implicit_self(&mut f.params, &mut f.body, owner.members, ids);
            ItemKind::Fn(f)
        }
        TypeMemberKind::Func(f) => {
            let mut f = f.clone();
            // `static func <` (Swift's `Comparable`): `T$$lt`, which `a < b` of the type calls.
            // `static func +` is `T$$add` (`a + b` calls it), prefix `-` `T$$neg`, `+=` `T$$addAssign`.
            let member_name = operator_name(&f.name.name, member.modifiers.is_prefix || f.params.len() == 1)
                .unwrap_or(f.name.name.as_str());
            f.name = Ident { name: mangle(&owner.key, member_name, is_static), span: f.name.span };
            f.generics = owner.generics.iter().cloned().chain(f.generics).collect();
            f.constraints.extend(owner.constraints.iter().cloned());
            f.same_types.extend(owner.same_types.iter().cloned());
            fixed_generics(&mut f);
            if !is_static {
                let mut this = self_param(f.name.span);
                // `mutating func` of a value type: `self` is the caller's place, written back.
                this.inout = member.modifiers.is_mutating && owner.value_init;
                f.params.insert(0, this);
            }
            for p in &mut f.params {
                replace_self(&mut p.ty, &owner.self_ty);
            }
            if let Some(ret) = &mut f.ret {
                replace_self(ret, &owner.self_ty);
            }
            concrete_self(&mut f.body, owner);
            if !is_static {
                implicit_self(&mut f.params, &mut f.body, owner.members, ids);
            } else {
                implicit_static(&f.params, &mut f.body, owner, ids);
            }
            ItemKind::Fn(f)
        }
        TypeMemberKind::Computed { name, ty, body, setter } => {
            if let (Some(setter), false) = (setter, is_static) {
                out.push(lower_setter(owner, member, name, ty, setter, visibility, &modifiers, ids, &[]));
            }
            let mut ret = ty.clone();
            replace_self(&mut ret, &owner.self_ty);
            let mut params = if is_static { Vec::new() } else { vec![self_param(name.span)] };
            let mut body = body.clone();
            concrete_self(&mut body, owner);
            if !is_static {
                implicit_self(&mut params, &mut body, owner.members, ids);
            } else {
                implicit_static(&params, &mut body, owner, ids);
            }
            ItemKind::Fn(FnDecl {
                is_async: false,
                func: true,
                constraints: owner.constraints.clone(),
                same_types: owner.same_types.clone(),
                // A static computed property is read without a call: `T$$get$p()`.
                name: Ident {
                    name: if is_static {
                        mangle(&owner.key, &format!("get${}", name.name), true)
                    } else {
                        mangle(&owner.key, &name.name, false)
                    },
                    span: name.span,
                },
                generics: owner.generics.clone(),
                params,
                throws: None,
                ret: Some(ret),
                body,
                span: member.span,
            })
        }
        // `subscript(row: Int, col: Int) -> Int { get { … } set { … } }`: `T$subscript(self, row,
        // col)` and its setter `T$set$subscript(self, row, col, newValue)`. Its parameters are
        // positional (`x[r, c]`) unless written with a label (`subscript(row r: Int)`).
        TypeMemberKind::Subscript { params, ret, body, setter, span: at } => {
            let params: Vec<Param> = params
                .iter()
                .map(|p| {
                    let mut p = p.clone();
                    p.label.get_or_insert(Ident { name: "_".into(), span: p.name.span });
                    replace_self(&mut p.ty, &owner.self_ty);
                    p
                })
                .collect();
            let name = Ident { name: "subscript".into(), span: *at };
            if let (Some(setter), false) = (setter, is_static) {
                out.push(lower_setter(
                    owner, member, &name, ret, setter, visibility, &modifiers, ids, &params,
                ));
            }
            let mut ret = ret.clone();
            replace_self(&mut ret, &owner.self_ty);
            let mut all = if is_static { Vec::new() } else { vec![self_param(*at)] };
            all.extend(params);
            let mut body = body.clone();
            if !is_static {
                implicit_self(&mut all, &mut body, owner.members, ids);
            }
            ItemKind::Fn(FnDecl {
                is_async: false,
                func: true,
                constraints: owner.constraints.clone(),
                same_types: owner.same_types.clone(),
                name: Ident { name: mangle(&owner.key, "subscript", is_static), span: *at },
                generics: owner.generics.clone(),
                params: all,
                throws: None,
                ret: Some(ret),
                body,
                span: member.span,
            })
        }
        // `var count: Int = 0 { willSet { … } didSet { … } }`: its setter, which runs them around
        // the store (the field itself is the type's).
        TypeMemberKind::Stored { name, ty, value, observers: Some(observers), .. } if !is_static => {
            let Some(ty) = ty.clone().or_else(|| value.as_ref().and_then(literal_type)) else { return };
            let setter = observed_setter(name, observers, ids);
            out.push(lower_setter(owner, member, name, &ty, &setter, visibility, &modifiers, ids, &[]));
            return;
        }
        // `static let` / `static var` (Swift's): the module's value `T$$name`; a `var`'s is the
        // file's own to write (a JS module `let`), as a file-scope `private var` is.
        TypeMemberKind::Stored { name, ty, value: Some(value), mutable, .. } if is_static => {
            let mut ty = ty.clone();
            if let Some(t) = &mut ty {
                replace_self(t, &owner.self_ty);
            }
            ItemKind::Const(ConstDecl {
                mutable: *mutable,
                name: Ident { name: mangle(&owner.key, &name.name, true), span: name.span },
                ty,
                value: value.clone(),
                span: member.span,
            })
        }
        TypeMemberKind::Stored { .. } | TypeMemberKind::Let(_) | TypeMemberKind::Type(_) => return,
    };
    let _ = owner.name;
    out.push(Item { visibility, modifiers, kind, span: member.span });
}

/// A computed property's `set` (`T$set$name`). A class's sets `self`'s fields in place; a value
/// type's runs on a copy, `var self = $self`, and gives it back (Swift's mutating setter): `x.name
/// = v` is `x = T$set$name(x, v)`.
#[allow(clippy::too_many_arguments)]
fn lower_setter(
    owner: &Owner,
    member: &TypeMember,
    name: &Ident,
    ty: &TypeExpr,
    setter: &Setter,
    visibility: Visibility,
    modifiers: &Modifiers,
    ids: &mut Ids,
    // A subscript's parameters, between `self` and the new value.
    extra: &[Param],
) -> Item {
    let span = setter.span;
    let mut value_ty = ty.clone();
    replace_self(&mut value_ty, &owner.self_ty);
    // Each parameter at a span of its own (a local is found by its name's span).
    let positional = |name: Ident, ty: TypeExpr| Param {
        label: Some(Ident { name: "_".into(), span: name.span }),
        span: name.span,
        name,
        rest: false,
        spread: false,
        whole: None,
        inout: false,
        ty,
        default: None,
    };
    // `set(value)`: its name's span; `newValue`: the `set` keyword's.
    let keyword = Span::new(span.start, span.start + 3);
    let value = positional(
        setter.param.clone().unwrap_or(Ident { name: "newValue".into(), span: keyword }),
        value_ty,
    );
    let mut body = setter.body.clone();
    let (mut params, ret) = if owner.value_init {
        let copy = Ident { name: "$self".into(), span: name.span };
        let read = |ids: &mut Ids, n: &str| Expr { id: ids.next(), kind: ExprKind::Name(n.into()), span };
        let start = Stmt {
            kind: StmtKind::Var(VarStmt {
                name: Ident { name: "self".into(), span },
                ty: None,
                value: read(ids, "$self"),
                span,
                state: None,
                wrappers: Vec::new(),
            }),
            span,
        };
        let end = Stmt { kind: StmtKind::Return(Some(read(ids, "self"))), span };
        body.stmts.insert(0, start);
        body.stmts.push(end);
        let mut params = vec![positional(copy, owner.self_ty.clone())];
        params.extend(extra.iter().cloned());
        params.push(value);
        (params, Some(owner.self_ty.clone()))
    } else {
        let this = positional(Ident { name: "self".into(), span: name.span }, owner.self_ty.clone());
        let mut params = vec![this];
        params.extend(extra.iter().cloned());
        params.push(value);
        (params, None)
    };
    implicit_self(&mut params, &mut body, owner.members, ids);
    Item {
        visibility,
        modifiers: modifiers.clone(),
        kind: ItemKind::Fn(FnDecl {
            is_async: false,
            func: true,
            name: Ident { name: mangle(&owner.key, &format!("set${}", name.name), false), span: name.span },
            generics: owner.generics.clone(),
            constraints: owner.constraints.clone(),
            same_types: owner.same_types.clone(),
            params,
            throws: None,
            ret,
            body,
            // Its own span: the checker keys a function's parameters by it (the getter has the
            // member's).
            span,
        }),
        span: member.span,
    }
}

/// A view's `static let x = v` (`struct Card: View { static let fallback = "…" }`): the type's
/// constant `Card$$fallback`, which `Card.fallback` reads, as a struct's is; the view's own
/// unqualified `fallback` reads it too.
fn view_statics(file: &mut File, ids: &mut Ids) {
    let mut consts = Vec::new();
    for item in &mut file.items {
        let ItemKind::View(v) = &mut item.kind else { continue };
        let Some(surface) = v.surface.as_deref() else { continue };
        for member in &surface.members {
            let TypeMemberKind::Stored { name, ty, value: Some(_), mutable: false, .. } = &member.kind else {
                continue;
            };
            if !member.modifiers.is_static {
                continue;
            }
            let Some(slot) = v.members.iter_mut().find_map(|m| match m {
                Member::Let(l) if matches!(&l.pattern.kind, PatternKind::Bind(n) if n.name == name.name) => {
                    Some(l)
                }
                _ => None,
            }) else {
                continue;
            };
            let constant = mangle(&v.name.name, &name.name, true);
            let read = Expr { id: ids.next(), kind: ExprKind::Name(constant.clone()), span: slot.value.span };
            let value = std::mem::replace(&mut slot.value, read);
            consts.push(Item {
                visibility: member.visibility,
                modifiers: Modifiers {
                    visibility_span: member.modifiers.visibility_span,
                    ..Modifiers::default()
                },
                kind: ItemKind::Const(ConstDecl {
                    mutable: false,
                    name: Ident { name: constant, span: name.span },
                    ty: ty.clone(),
                    value,
                    span: member.span,
                }),
                span: member.span,
            });
        }
    }
    // Before the views, so a view's body (and the module's functions) read them declared.
    if !consts.is_empty() {
        consts.append(&mut file.items);
        file.items = consts;
    }
}

/// The standard library's queues an actor's methods run through (to import as written
/// names are: the source never spells them).
pub fn actor_runners(file: &File) -> Vec<String> {
    let mut out = Vec::new();
    for item in &file.items {
        let ItemKind::Class(c) = &item.kind else { continue };
        if !c.actor {
            continue;
        }
        for member in &c.body.members {
            let TypeMemberKind::Func(f) = &member.kind else { continue };
            let Some(Stmt { kind: StmtKind::Expr(mut e), .. }) = f.body.stmts.first().cloned() else {
                continue;
            };
            while let ExprKind::Throwing(_, inner) | ExprKind::Await(inner) = e.kind {
                e = *inner;
            }
            if let ExprKind::Call(call) = &e.kind
                && let ExprKind::Name(name) = &call.callee.kind
                && name.starts_with("actorIsolated")
                && !out.contains(name)
            {
                out.push(name.clone());
            }
        }
    }
    out
}

/// The isolated body of an actor's method `m`: what its own members call.
fn isolated(name: &str) -> String {
    format!("{name}$isolated")
}

/// An `actor`'s methods, serialised (ADR 0002, section 3: concurrency). Each method `m`
/// becomes `m$isolated` (private: its body as written), and a new `m` that is `async`
/// and runs it through the actor's queue (`actorIsolated`, `stdlib/Bloom/Concurrency.bloom`),
/// so a call from outside is awaited and waits for the calls before it. The actor's own
/// members call `m$isolated` directly: a call from inside never waits on itself.
fn isolate(c: &mut ClassDecl, ids: &mut Ids) {
    let methods: Vec<String> = c
        .body
        .members
        .iter()
        .filter_map(|m| match &m.kind {
            TypeMemberKind::Func(f)
                if !m.modifiers.is_static && f.name.name != "init" && f.name.name != "==" =>
            {
                Some(f.name.name.clone())
            }
            _ => None,
        })
        .collect();
    if methods.is_empty() {
        return;
    }
    let rename = |e: &mut Expr| match &mut e.kind {
        ExprKind::Name(name) if methods.contains(name) => *name = isolated(name),
        ExprKind::Field(object, member)
            if matches!(&object.kind, ExprKind::Name(n) if n == "self") && methods.contains(&member.name) =>
        {
            member.name = isolated(&member.name);
        }
        _ => {}
    };
    let mut wrappers = Vec::new();
    for member in &mut c.body.members {
        match &mut member.kind {
            TypeMemberKind::Func(f) => {
                walk_block(&mut f.body, &mut |e| rename(e), &mut |_| {});
                if member.modifiers.is_static || !methods.contains(&f.name.name) {
                    continue;
                }
                wrappers.push(queued(member.visibility, &member.modifiers, member.span, f, ids));
                f.name.name = isolated(&f.name.name);
                member.visibility = Visibility::Private;
                member.modifiers.visibility_span = None;
            }
            TypeMemberKind::Computed { body, .. } => walk_block(body, &mut |e| rename(e), &mut |_| {}),
            _ => {}
        }
    }
    c.body.members.extend(wrappers);
}

/// `func m(…) async [throws] -> R { [try] await actorIsolated…(self) { [try] [await] self.m$isolated(…) } }`.
fn queued(visibility: Visibility, modifiers: &Modifiers, at: Span, f: &FnDecl, ids: &mut Ids) -> TypeMember {
    let span = f.name.span;
    let mut expr = |kind: ExprKind| Expr { id: ids.next(), kind, span };
    let ident = |name: &str| Ident { name: name.to_string(), span };
    let args: Vec<Arg> = f
        .params
        .iter()
        .map(|p| {
            let label = match &p.label {
                Some(l) if l.name == "_" => None,
                Some(l) => Some(l.clone()),
                None if f.func => Some(p.name.clone()),
                None => None,
            };
            Arg { label, spread: false, value: expr(ExprKind::Name(p.name.name.clone())), span }
        })
        .collect();
    let receiver = expr(ExprKind::Name("self".into()));
    let callee = expr(ExprKind::Field(Box::new(receiver), ident(&isolated(&f.name.name))));
    let call = ExprKind::Call(Call {
        callee: Box::new(callee),
        args,
        parens: true,
        trailing: None,
        optional: false,
    });
    let mut work = expr(call);
    if f.is_async {
        work = expr(ExprKind::Await(Box::new(work)));
    }
    if f.throws.is_some() {
        work = expr(ExprKind::Throwing(TryKind::Plain, Box::new(work)));
    }
    let closure = Closure {
        ret: None,
        params: Vec::new(),
        has_in: false,
        tuple: false,
        operator: None,
        body: vec![Stmt { kind: StmtKind::Expr(work), span }],
        span,
    };
    let runner = match (f.is_async, f.throws.is_some()) {
        (false, false) => "actorIsolated",
        (false, true) => "actorIsolatedThrowing",
        (true, false) => "actorIsolatedAsync",
        (true, true) => "actorIsolatedAsyncThrowing",
    };
    let runner = expr(ExprKind::Name(runner.into()));
    let this = expr(ExprKind::Name("self".into()));
    let closure = expr(ExprKind::Closure(closure));
    let run = expr(ExprKind::Call(Call {
        callee: Box::new(runner),
        args: vec![
            Arg { label: None, spread: false, value: this, span },
            Arg { label: None, spread: false, value: closure, span },
        ],
        parens: true,
        trailing: None,
        optional: false,
    }));
    let mut body = expr(ExprKind::Await(Box::new(run)));
    if f.throws.is_some() {
        body = expr(ExprKind::Throwing(TryKind::Plain, Box::new(body)));
    }
    let mut wrapper = f.clone();
    wrapper.is_async = true;
    wrapper.body = Block { stmts: vec![Stmt { kind: StmtKind::Expr(body), span }], span: f.body.span };
    TypeMember { visibility, modifiers: modifiers.clone(), kind: TypeMemberKind::Func(wrapper), span: at }
}

/// Whether `body` lowers members: a method, a computed property, an `init`, a `static let` or a
/// stored property's observers.
fn has_members(members: &[TypeMember]) -> bool {
    members.iter().any(|m| match &m.kind {
        TypeMemberKind::Computed { .. } | TypeMemberKind::Subscript { .. } => true,
        TypeMemberKind::Stored { observers: Some(_), .. } => true,
        TypeMemberKind::Func(f) => f.name.name != "==",
        TypeMemberKind::Stored { value: Some(_), .. } => m.modifiers.is_static,
        _ => false,
    })
}

fn conforms(conformances: &[TypeExpr], protocol: &str) -> bool {
    conformances.iter().any(|c| matches!(&c.kind, TypeKind::Named { name, .. } if name.name == protocol))
}

/// The instance member names of each type the file declares or extends (implicit `self`).
pub fn member_names(file: &File) -> Vec<(String, Vec<String>)> {
    let mut out: Vec<(String, Vec<String>)> = Vec::new();
    let mut add = |owner: &str, names: Vec<String>| match out.iter_mut().find(|(n, _)| n == owner) {
        Some((_, existing)) => existing.extend(names),
        None => out.push((owner.to_string(), names)),
    };
    let instance = |members: &[TypeMember]| -> Vec<String> {
        members
            .iter()
            .filter(|m| !m.modifiers.is_static)
            .filter_map(|m| match &m.kind {
                TypeMemberKind::Stored { name, .. } | TypeMemberKind::Computed { name, .. } => {
                    Some(name.name.clone())
                }
                TypeMemberKind::Func(f) if f.name.name != "init" && f.name.name != "==" => {
                    Some(f.name.name.clone())
                }
                _ => None,
            })
            .collect()
    };
    for item in &file.items {
        match &item.kind {
            ItemKind::Struct(s) => {
                let mut names: Vec<String> = s.fields.iter().map(|f| f.name.name.clone()).collect();
                if let Some(body) = &s.surface {
                    names.extend(instance(&body.members));
                }
                add(&s.name.name, names);
            }
            ItemKind::Enum(e) => add(&e.name.name, instance(&e.members)),
            ItemKind::Class(c) => add(&c.name.name, instance(&c.body.members)),
            // A protocol's requirements, which its extensions' members read on `self`.
            ItemKind::Protocol(p) => add(
                &p.name.name,
                p.requirements
                    .iter()
                    .filter(|r| {
                        !matches!(
                            r,
                            Requirement::Property { is_static: true, .. }
                                | Requirement::Func { is_static: true, .. }
                        )
                    })
                    .map(|r| r.name().name.clone())
                    .collect(),
            ),
            ItemKind::Extension(x) => add(key(&x.name.name), instance(&x.body.members)),
            _ => {}
        }
    }
    out
}

/// Lowers `file`'s extensions, and the members of its structs, enums and classes, in place;
/// then names each overload by its labels ([`overloads`]).
/// Its nested types are hoisted first (`crate::nested`): their errors are what it returns.
/// The lowerings [`lower`] makes that keep a type's members in its body, in the same order
/// and from the same id bases, so each member expression keeps the id the checker typed:
/// nested types hoisted, property wrappers and lazy properties lowered, wrapped locals.
pub fn lower_in_place(file: &mut File) {
    let mut diagnostics = crate::nested::hoist(file);
    wrapped_members(file, &mut diagnostics);
    lazy_members(file, &mut diagnostics);
    wrapped_locals(file);
    for item in &mut file.items {
        if let ItemKind::Fn(f) = &mut item.kind {
            fixed_generics(f);
        }
    }
    overloads(file);
}

pub fn lower(file: &mut File) -> Vec<crate::diagnostic::Diagnostic> {
    let mut diagnostics = crate::nested::hoist(file);
    wrapped_members(file, &mut diagnostics);
    lazy_members(file, &mut diagnostics);
    lower_members(file);
    wrapped_locals(file);
    // `func f<T, U>(…) where U == T`: `U` is no type parameter of its own, but `T` in it.
    for item in &mut file.items {
        if let ItemKind::Fn(f) = &mut item.kind {
            fixed_generics(f);
        }
    }
    overloads(file);
    diagnostics
}

/// Implicit `self` in the members a file's `extension`s add to a type declared in another file
/// (`members`: each such type's instance member names, from the files that declare and extend
/// it): `cycle` is `self.cycle` there too. Returns the members it rewrote, by type.
pub fn foreign_implicit_self(file: &mut File, members: &[(String, Vec<String>)]) -> Vec<(String, String)> {
    let mut ids = Ids(u32::MAX / 4 * 3);
    let mut rewritten = Vec::new();
    for item in &mut file.items {
        let ItemKind::Fn(f) = &mut item.kind else { continue };
        let Some((owner, _, false)) = demangle(&f.name.name) else { continue };
        if !f.params.first().is_some_and(|p| p.name.name == "self") {
            continue;
        }
        let Some((_, names)) = members.iter().find(|(o, _)| o == owner) else { continue };
        let owner = owner.to_string();
        let mut seen: Vec<String> = Vec::new();
        walk_block(
            &mut f.body,
            &mut |e| {
                if let ExprKind::Name(n) = &e.kind
                    && names.contains(n)
                    && !seen.contains(n)
                {
                    seen.push(n.clone());
                }
            },
            &mut |_| {},
        );
        implicit_self(&mut f.params, &mut f.body, names, &mut ids);
        rewritten.extend(seen.into_iter().map(|m| (owner.clone(), m)));
    }
    rewritten
}

/// A protocol's extension members (`extension Titled { func shout() … }`, Swift's): each one is
/// generic over the conforming type, `Titled$shout<Self: Titled>(_ self: Self)`, so a call on a
/// `Post` passes `Post$$Titled` (static dispatch: the conformer's own member of the name wins,
/// found first), and one on `T: Titled` or an `any Titled` its witness. `protocols`: the
/// protocols in scope, by name (which lowering, file by file, cannot tell).
pub fn protocol_members(file: &mut File, protocols: &std::collections::BTreeSet<String>) {
    if protocols.is_empty() {
        return;
    }
    for item in &mut file.items {
        let ItemKind::Fn(f) = &mut item.kind else { continue };
        let Some((owner, _, false)) = demangle(&f.name.name) else { continue };
        if !protocols.contains(owner) || f.generics.iter().any(|g| g.name == "Self") {
            continue;
        }
        let owner = owner.to_string();
        let Some(first) = f.params.first_mut().filter(|p| p.name.name == "self") else { continue };
        let span = first.span;
        first.ty = named("Self", Vec::new(), span);
        // `func doubled() -> Self`, `func same(_ other: Self)`: the conforming type, not `any P`.
        for p in f.params.iter_mut().skip(1) {
            restore_self(&mut p.ty, &owner);
        }
        if let Some(ret) = &mut f.ret {
            restore_self(ret, &owner);
        }
        f.generics.insert(0, Ident { name: "Self".into(), span });
        f.constraints.insert(0, (Ident { name: "Self".into(), span }, named(&owner, Vec::new(), span)));
    }
}

/// The conformances `file` declares, as their witnesses' names (`Post$$Titled`), each with its
/// protocol's name and who sees it (the type's, or the extension's, visibility). A built-in
/// protocol (`Equatable`, `View`) has none: the caller keeps the declared protocols' only.
pub fn witnesses(file: &File) -> Vec<(String, String, Visibility)> {
    let mut out = Vec::new();
    for item in &file.items {
        let (owner, conformances) = match &item.kind {
            ItemKind::Struct(s) => (&s.name.name, s.surface.as_ref().map(|b| &b.conformances)),
            ItemKind::View(v) => (&v.name.name, v.surface.as_ref().map(|b| &b.conformances)),
            ItemKind::Enum(e) => (&e.name.name, Some(&e.conformances)),
            ItemKind::Class(c) => (&c.name.name, Some(&c.body.conformances)),
            ItemKind::Extension(x) => (&x.name.name, Some(&x.body.conformances)),
            _ => continue,
        };
        for c in conformances.into_iter().flatten() {
            if let TypeKind::Named { name, .. } = &c.kind {
                out.push((mangle(key(owner), &name.name, true), name.name.clone(), item.visibility));
            }
        }
    }
    out
}

/// The marker between an overloaded function's name and its labels (`describe$0$count`). No
/// other lowered name has it: every other `$` is followed by a name, and a name never starts
/// with a digit.
pub const OVERLOAD: &str = "$0";

/// An overload's name, by the labels its call writes (`_` for an unlabelled parameter; `self`,
/// a member's receiver, is not one): `describe(count:)` is `describe$0$count`, `f()` is `f$0`.
pub fn overload_name<'a>(name: &str, labels: impl Iterator<Item = &'a str>) -> String {
    let mut out = format!("{name}{OVERLOAD}");
    for label in labels {
        out.push('$');
        out.push_str(label);
    }
    out
}

/// The name an overload was lowered from (`describe$0$count` → `describe`).
pub fn overload_base(name: &str) -> Option<&str> {
    name.split_once(OVERLOAD).map(|(base, _)| base)
}

/// An overload's name as Swift writes it: `describe$0$count` is `describe(count:)`,
/// `Double$formatted$0$digits` is `formatted(digits:)`. Any other name is itself.
pub fn overload_display(name: &str) -> String {
    let Some((base, labels)) = name.split_once(OVERLOAD) else { return name.to_string() };
    let member = demangle(base).map_or(base, |(_, member, _)| member);
    let labels: String = labels.split('$').filter(|l| !l.is_empty()).map(|l| format!("{l}:")).collect();
    format!("{member}({labels})")
}

/// The labels a call of `f` writes (`_` for an unlabelled parameter; a member's `self` is not
/// one): what [`overload_name`] names an overload by.
pub fn overload_labels(f: &FnDecl) -> Vec<String> {
    f.params
        .iter()
        .enumerate()
        .filter(|(i, p)| !(*i == 0 && p.name.name == "self"))
        .map(|(_, p)| p.label.as_ref().map_or(p.name.name.clone(), |l| l.name.clone()))
        .collect()
}

/// Swift's overloading by argument labels: functions of one name in one file (free functions,
/// and the members [`lower_members`] made of one type's methods) whose calls write different
/// labels are each named by their labels ([`overload_name`]); the checker picks one by a call's
/// labels. A name declared once keeps its name; two declarations with the same labels stay a
/// redeclaration (B0217).
fn overloads(file: &mut File) {
    let labels_of = overload_labels;
    let mut groups: std::collections::HashMap<String, Vec<Vec<String>>> = std::collections::HashMap::new();
    for item in &file.items {
        if let ItemKind::Fn(f) = &item.kind
            && !f.name.name.contains("$$init")
        {
            groups.entry(f.name.name.clone()).or_default().push(labels_of(f));
        }
    }
    groups.retain(|_, sets| sets.len() > 1 && sets.iter().any(|s| *s != sets[0]));
    if groups.is_empty() {
        return;
    }
    for item in &mut file.items {
        if let ItemKind::Fn(f) = &mut item.kind
            && groups.contains_key(&f.name.name)
        {
            let labels = labels_of(f);
            f.name.name = overload_name(&f.name.name, labels.iter().map(String::as_str));
        }
    }
}

fn lower_members(file: &mut File) {
    let mut ids = Ids(u32::MAX / 2);
    view_statics(file, &mut ids);
    for item in &mut file.items {
        if let ItemKind::Class(c) = &mut item.kind
            && c.actor
        {
            isolate(c, &mut ids);
        }
    }
    let lowers = |i: &Item| match &i.kind {
        ItemKind::Extension(_) | ItemKind::Class(_) => true,
        ItemKind::Struct(s) => s.surface.as_ref().is_some_and(|b| has_members(&b.members)),
        ItemKind::Enum(e) => has_members(&e.members) || conforms(&e.conformances, "CaseIterable"),
        _ => false,
    };
    if !file.items.iter().any(lowers) {
        return;
    }
    let local_generics: Vec<(String, Vec<Ident>)> = file
        .items
        .iter()
        .filter_map(|i| match &i.kind {
            ItemKind::Struct(s) => Some((s.name.name.clone(), s.generics.clone())),
            ItemKind::Enum(e) => Some((e.name.name.clone(), e.generics.clone())),
            ItemKind::Class(c) => Some((c.name.name.clone(), c.generics.clone())),
            _ => None,
        })
        .collect();
    let local_constraints: Vec<(String, Vec<(Ident, TypeExpr)>)> = file
        .items
        .iter()
        .filter_map(|i| match &i.kind {
            ItemKind::Struct(s) if !s.constraints.is_empty() => {
                Some((s.name.name.clone(), s.constraints.clone()))
            }
            ItemKind::Enum(e) if !e.constraints.is_empty() => {
                Some((e.name.name.clone(), e.constraints.clone()))
            }
            ItemKind::Class(c) if !c.constraints.is_empty() => {
                Some((c.name.name.clone(), c.constraints.clone()))
            }
            _ => None,
        })
        .collect();
    // A class declared here: an `extension` of it adds members, its `init` makes `self`.
    let classes: Vec<String> = file
        .items
        .iter()
        .filter_map(|i| match &i.kind {
            ItemKind::Class(c) => Some(c.name.name.clone()),
            _ => None,
        })
        .collect();
    let classes: Vec<&str> = classes.iter().map(String::as_str).collect();
    let names = member_names(file);
    let none = Vec::new();
    let names_of = |owner: &str| names.iter().find(|(n, _)| n == owner).map_or(&none, |(_, m)| m);
    // The file's own functions and constants (an `extern`'s too): a static member of the name
    // does not hide one from a static member's body (`random()` in `Double`'s).
    let mut file_names: Vec<String> = Vec::new();
    let top = |item: &Item, out: &mut Vec<String>| match &item.kind {
        ItemKind::Fn(f) => out.push(f.name.name.clone()),
        ItemKind::Const(c) => out.push(c.name.name.clone()),
        _ => {}
    };
    for item in &file.items {
        top(item, &mut file_names);
        if let ItemKind::Extern(e) = &item.kind {
            for inner in &e.items {
                top(inner, &mut file_names);
            }
        }
    }
    let mut items = Vec::new();
    for item in std::mem::take(&mut file.items) {
        let (name, generics, members, extension) = match &item.kind {
            ItemKind::Extension(x) => (&x.name, &x.generics, &x.body.members, true),
            ItemKind::Struct(s) if lowers(&item) => {
                (&s.name, &s.generics, &s.surface.as_ref().expect("checked").members, false)
            }
            ItemKind::Enum(e) if lowers(&item) => (&e.name, &e.generics, &e.members, false),
            ItemKind::Class(c) => (&c.name, &c.generics, &c.body.members, false),
            _ => {
                items.push(item);
                continue;
            }
        };
        let local = local_generics.iter().find(|(n, _)| *n == name.name).map(|(_, g)| g.as_slice());
        let (self_ty, generics) = self_type(
            name,
            if extension { generics } else { &[] },
            if extension { local } else { Some(generics) },
        );
        // `extension Titled where Self: Pinned`: `Pinned`'s requirements read on `self` too.
        let mut members_with_constraints = names_of(key(&name.name)).clone();
        // `extension Array { func evens() -> [Int] { filter { … } } }`: a built-in type's own
        // members are read on `self` too, as Swift's are.
        members_with_constraints.extend(builtin_members(key(&name.name)));
        if let ItemKind::Extension(x) = &item.kind {
            for (_, protocol) in &x.constraints {
                if let TypeKind::Named { name: protocol, .. } = &protocol.kind {
                    members_with_constraints.extend(names_of(&protocol.name).iter().cloned());
                }
            }
        }
        // `extension Array where Element == String`: `Element` is `String` in each member.
        let same_types = match &item.kind {
            ItemKind::Extension(x) => x.same_types.clone(),
            _ => Vec::new(),
        };
        let generics: Vec<Ident> =
            generics.into_iter().filter(|g| !same_types.iter().any(|(n, _)| n.name == g.name)).collect();
        let owner = Owner {
            key: key(&name.name).to_string(),
            self_ty,
            generics,
            same_types,
            visibility: item.visibility,
            written: extension && item.modifiers.visibility_span.is_some(),
            span: item.modifiers.visibility_span.unwrap_or(name.span),
            name,
            members: &members_with_constraints,
            concrete: !extension,
            statics: members
                .iter()
                .filter(|m| m.modifiers.is_static)
                .filter_map(|m| match &m.kind {
                    TypeMemberKind::Stored { name, .. } | TypeMemberKind::Computed { name, .. } => {
                        Some(name.name.clone())
                    }
                    TypeMemberKind::Func(f)
                        if f.name.name != "init"
                            && f.name.name.starts_with(|c: char| c.is_alphabetic() || c == '_')
                            && !file_names.contains(&f.name.name) =>
                    {
                        Some(f.name.name.clone())
                    }
                    _ => None,
                })
                .collect(),
            // A constrained struct's (`struct Cache<K: Hashable, V>`) members, and an extension's
            // of it in this file, are constrained as it is; an extension adds its `where`.
            constraints: match &item.kind {
                ItemKind::Extension(x) => {
                    let mut all = local_constraints
                        .iter()
                        .find(|(n, _)| *n == name.name)
                        .map(|(_, c)| c.clone())
                        .unwrap_or_default();
                    all.extend(x.constraints.iter().cloned());
                    all
                }
                ItemKind::Struct(s) => s.constraints.clone(),
                ItemKind::Enum(e) => e.constraints.clone(),
                ItemKind::Class(c) => c.constraints.clone(),
                _ => Vec::new(),
            },
            value_init: BUILTIN.contains(&key(&name.name))
                || !(matches!(item.kind, ItemKind::Class(_)) || classes.contains(&name.name.as_str())),
        };
        let mut lowered = Vec::new();
        for member in members {
            lower_member(&owner, member, &mut ids, &mut lowered);
        }
        if let ItemKind::Enum(e) = &item.kind {
            all_cases(e, &item, &mut ids, &mut lowered);
        }
        if !extension {
            items.push(item);
        } else if let ItemKind::Extension(x) = &item.kind
            && !x.body.conformances.is_empty()
        {
            // Its conformances stay for the checker; its members are the lowered functions.
            let mut kept = item.clone();
            if let ItemKind::Extension(x) = &mut kept.kind {
                x.body.members.clear();
            }
            items.push(kept);
        }
        items.extend(lowered);
    }
    file.items = items;
}

/// `enum E: CaseIterable`: `static let allCases: [E]`, its cases in order (`E$$allCases`).
fn all_cases(e: &EnumDecl, item: &Item, ids: &mut Ids, out: &mut Vec<Item>) {
    let written = e.members.iter().any(|m| {
        m.modifiers.is_static
            && matches!(&m.kind, TypeMemberKind::Stored { name, .. } | TypeMemberKind::Computed { name, .. } if name.name == "allCases")
    });
    if written || !conforms(&e.conformances, "CaseIterable") || !e.generics.is_empty() {
        return;
    }
    let span = e.name.span;
    // `@unknownCase(other)`'s case is no case to list (a picker never offers it).
    let unknown = crate::codable::unknown_case(&item.modifiers.attrs);
    let cases = e
        .variants
        .iter()
        .filter(|v| v.payload.is_empty() && unknown.as_deref() != Some(v.name.name.as_str()))
        .map(|v| {
            let ty = Expr { id: ids.next(), kind: ExprKind::Name(e.name.name.clone()), span };
            Expr { id: ids.next(), kind: ExprKind::Field(Box::new(ty), v.name.clone()), span: v.name.span }
        })
        .collect();
    let element = TypeExpr {
        kind: TypeKind::Named { name: e.name.clone(), args: Vec::new(), split: Vec::new() },
        span,
    };
    out.push(Item {
        visibility: item.visibility,
        modifiers: Modifiers::default(),
        kind: ItemKind::Const(ConstDecl {
            mutable: false,
            name: Ident { name: mangle(&e.name.name, "allCases", true), span },
            ty: Some(TypeExpr { kind: TypeKind::List(Box::new(element)), span }),
            value: Expr { id: ids.next(), kind: ExprKind::List(cases), span },
            span,
        }),
        span: item.span,
    });
}

// ---- implicit `self` ----------------------------------------------------------------

/// Rewrites the names in `body` that are the type's members, and that the function binds
/// nowhere itself, to `self.name` (Swift's implicit `self`). A member a local shadows is
/// written `self.name` where it is meant.
fn implicit_self(params: &mut [Param], body: &mut Block, members: &[String], ids: &mut Ids) {
    if members.is_empty() {
        return;
    }
    let mut bound: Vec<String> = params.iter().map(|p| p.name.name.clone()).collect();
    walk_stmts(&mut body.stmts, &mut |_| {}, &mut |name| bound.push(name.to_string()));
    let free: Vec<&String> = members.iter().filter(|m| !bound.contains(m)).collect();
    if free.is_empty() {
        return;
    }
    walk_stmts(
        &mut body.stmts,
        &mut |e| {
            if let ExprKind::Name(name) = &e.kind
                && free.contains(&name)
            {
                let member = Ident { name: name.clone(), span: e.span };
                let receiver = Expr {
                    id: ids.next(),
                    kind: ExprKind::Name("self".into()),
                    span: Span::new(e.span.start, e.span.start),
                };
                e.kind = ExprKind::Field(Box::new(receiver), member);
            }
        },
        &mut |_| {},
    );
}

/// `Self.next`, `Self(…)` in a struct's, an enum's or a class's own member: the type, by name.
fn concrete_self(body: &mut Block, owner: &Owner) {
    if !owner.concrete {
        return;
    }
    let type_name = owner.name.name.clone();
    walk_stmts(
        &mut body.stmts,
        &mut |e| {
            if matches!(&e.kind, ExprKind::Name(n) if n == "Self") {
                e.kind = ExprKind::Name(type_name.clone());
            }
        },
        &mut |_| {},
    );
}

/// Rewrites the names in a static member's `body` that are the type's static members, and that
/// it binds nowhere itself, to `T.name` (Swift's: `count` is `Self.count` in a `static func`).
fn implicit_static(params: &[Param], body: &mut Block, owner: &Owner, ids: &mut Ids) {
    if owner.statics.is_empty() {
        return;
    }
    let mut bound: Vec<String> = params.iter().map(|p| p.name.name.clone()).collect();
    walk_stmts(&mut body.stmts, &mut |_| {}, &mut |name| bound.push(name.to_string()));
    let free: Vec<&String> = owner.statics.iter().filter(|m| !bound.contains(m)).collect();
    if free.is_empty() {
        return;
    }
    let type_name = owner.name.name.clone();
    walk_stmts(
        &mut body.stmts,
        &mut |e| {
            if let ExprKind::Name(name) = &e.kind
                && free.contains(&name)
            {
                let member = Ident { name: name.clone(), span: e.span };
                let receiver = Expr {
                    id: ids.next(),
                    kind: ExprKind::Name(type_name.clone()),
                    span: Span::new(e.span.start, e.span.start),
                };
                e.kind = ExprKind::Field(Box::new(receiver), member);
            }
        },
        &mut |_| {},
    );
}

/// The names `pattern` binds.
fn names(pattern: &Pattern, b: &mut dyn FnMut(&str)) {
    match &pattern.kind {
        PatternKind::Bind(name) => b(&name.name),
        PatternKind::Case { args: Some(args), .. } => args.iter().for_each(|p| names(p, b)),
        PatternKind::Tuple(items) | PatternKind::Or(items) => items.iter().for_each(|p| names(p, b)),
        PatternKind::Record(entries) => {
            for (key, pattern) in entries {
                match pattern {
                    Some(p) => names(p, b),
                    None => b(&key.name),
                }
            }
        }
        _ => {}
    }
}

/// Visits every expression of `stmts` (outer before inner), and every name they bind.
fn walk_stmts(stmts: &mut [Stmt], f: &mut dyn FnMut(&mut Expr), bind: &mut dyn FnMut(&str)) {
    for stmt in stmts {
        walk_stmt(stmt, f, bind);
    }
}

pub(crate) fn walk_block(block: &mut Block, f: &mut dyn FnMut(&mut Expr), bind: &mut dyn FnMut(&str)) {
    walk_stmts(&mut block.stmts, f, bind);
}

fn walk_cond(cond: &mut Cond, f: &mut dyn FnMut(&mut Expr), bind: &mut dyn FnMut(&str)) {
    for clause in cond.clauses_mut() {
        match clause {
            Cond::Expr(e) => walk_expr(e, f, bind),
            Cond::Let(pattern, e) | Cond::Case(pattern, e) => {
                names(pattern, bind);
                walk_expr(e, f, bind);
            }
            Cond::List(_) => {}
        }
    }
}

fn walk_stmt(stmt: &mut Stmt, f: &mut dyn FnMut(&mut Expr), bind: &mut dyn FnMut(&str)) {
    match &mut stmt.kind {
        StmtKind::Let(l) => {
            names(&l.pattern, bind);
            walk_expr(&mut l.value, f, bind);
        }
        StmtKind::Deferred(d) => bind(&d.name.name),
        StmtKind::Var(v) => {
            bind(&v.name.name);
            walk_expr(&mut v.value, f, bind);
        }
        StmtKind::Assign(a) => {
            walk_expr(&mut a.target, f, bind);
            walk_expr(&mut a.value, f, bind);
        }
        StmtKind::Return(e) => {
            if let Some(e) = e {
                walk_expr(e, f, bind);
            }
        }
        StmtKind::Func(func) => {
            bind(&func.name.name);
            func.params.iter().for_each(|p| bind(&p.name.name));
            walk_block(&mut func.body, f, bind);
        }
        StmtKind::Defer(b) => walk_block(b, f, bind),
        StmtKind::While(w) => {
            walk_cond(&mut w.cond, f, bind);
            walk_block(&mut w.body, f, bind);
        }
        StmtKind::For(x) => {
            names(&x.pattern, bind);
            walk_expr(&mut x.iter, f, bind);
            walk_block(&mut x.body, f, bind);
        }
        StmtKind::Guard(g) => {
            walk_cond(&mut g.cond, f, bind);
            walk_block(&mut g.otherwise, f, bind);
        }
        StmtKind::Break(_) | StmtKind::Continue(_) | StmtKind::Fallthrough => {}
        StmtKind::Throw(e) | StmtKind::Expr(e) => walk_expr(e, f, bind),
        StmtKind::Do(d) => {
            walk_block(&mut d.body, f, bind);
            for c in &mut d.catches {
                if let Some(pattern) = &c.pattern {
                    names(pattern, bind);
                }
                // The error a catch binds (`catch let e`, or Swift's implicit `error`) is a name
                // of its body alone: no member is rewritten there under that name, and outside it
                // a member of the name stays one (a class's `var error` read in the `do`).
                let caught = c.name.as_ref().map_or("error", |n| n.name.as_str()).to_string();
                walk_block(
                    &mut c.body,
                    &mut |e| {
                        if !matches!(&e.kind, ExprKind::Name(n) if *n == caught) {
                            f(e);
                        }
                    },
                    bind,
                );
            }
        }
    }
}

pub(crate) fn walk_expr(expr: &mut Expr, f: &mut dyn FnMut(&mut Expr), bind: &mut dyn FnMut(&str)) {
    f(expr);
    match &mut expr.kind {
        ExprKind::Str { parts, .. } => {
            for part in parts {
                if let StrPart::Interp(e) = part {
                    walk_expr(e, f, bind);
                }
            }
        }
        ExprKind::Paren(e)
        | ExprKind::Spread(e)
        | ExprKind::Is(e, _)
        | ExprKind::CastAs(e, ..)
        | ExprKind::Unary(_, e)
        | ExprKind::Await(e)
        | ExprKind::Try(e)
        | ExprKind::Force(e)
        | ExprKind::Throwing(_, e)
        | ExprKind::Field(e, _)
        | ExprKind::OptField(e, _) => walk_expr(e, f, bind),
        ExprKind::Tuple(items, _) | ExprKind::List(items) => {
            items.iter_mut().for_each(|e| walk_expr(e, f, bind))
        }
        ExprKind::Map(entries) => {
            for (k, v) in entries {
                walk_expr(k, f, bind);
                walk_expr(v, f, bind);
            }
        }
        ExprKind::Record(entries) => {
            for entry in entries {
                match entry {
                    RecordEntry::Field { value, .. } | RecordEntry::Spread(value) => {
                        walk_expr(value, f, bind)
                    }
                }
            }
        }
        ExprKind::PartialRange { lo, hi, .. } => {
            for e in [lo, hi].into_iter().flatten() {
                walk_expr(e, f, bind);
            }
        }
        ExprKind::Binary(_, a, b) | ExprKind::Index(a, b) | ExprKind::OptIndex(a, b) => {
            walk_expr(a, f, bind);
            walk_expr(b, f, bind);
        }
        ExprKind::Ternary(a, b, c) => {
            walk_expr(a, f, bind);
            walk_expr(b, f, bind);
            walk_expr(c, f, bind);
        }
        ExprKind::Call(call) => {
            walk_expr(&mut call.callee, f, bind);
            for arg in &mut call.args {
                walk_expr(&mut arg.value, f, bind);
            }
            if let Some(c) = &mut call.trailing {
                c.params.iter().for_each(|param| bind(&param.name.name));
                walk_stmts(&mut c.body, f, bind);
            }
        }
        ExprKind::Closure(c) => {
            c.params.iter().for_each(|param| bind(&param.name.name));
            walk_stmts(&mut c.body, f, bind);
        }
        ExprKind::If(i) => walk_if(i, f, bind),
        ExprKind::Match(m) => {
            walk_expr(&mut m.scrutinee, f, bind);
            for arm in &mut m.arms {
                names(&arm.pattern, bind);
                if let Some(g) = &mut arm.guard {
                    walk_expr(g, f, bind);
                }
                match &mut arm.body {
                    ArmBody::Expr(e) => walk_expr(e, f, bind),
                    ArmBody::Block(b) => walk_block(b, f, bind),
                }
            }
        }
        ExprKind::Task(b) => walk_block(b, f, bind),
        _ => {}
    }
}

fn walk_if(i: &mut IfExpr, f: &mut dyn FnMut(&mut Expr), bind: &mut dyn FnMut(&str)) {
    walk_cond(&mut i.cond, f, bind);
    walk_block(&mut i.then, f, bind);
    match i.otherwise.as_deref_mut() {
        Some(Else::If(e)) => walk_expr(e, f, bind),
        Some(Else::Block(b)) => walk_block(b, f, bind),
        None => {}
    }
}

/// `Date`, `Draft`: a name written as a type's (upper camel case), not a function's.
fn is_type_name(name: &str) -> bool {
    name.starts_with(|c: char| c.is_ascii_uppercase()) && !name.contains('$')
}

#[cfg(test)]
mod operator_tests {
    /// `modules::OPERATOR_MEMBERS` names each operator's function, so a file importing a type
    /// imports every one it may call.
    #[test]
    fn every_operator_function_is_offered_with_its_type() {
        for op in ["<", "+", "-", "*", "/", "%", "+=", "-=", "*=", "/=", "%="] {
            let name = super::operator_name(op, false).unwrap();
            assert!(crate::modules::OPERATOR_MEMBERS.contains(&name), "{name}");
        }
        for op in ["-", "!"] {
            assert!(crate::modules::OPERATOR_MEMBERS.contains(&super::operator_name(op, true).unwrap()));
        }
    }
}
