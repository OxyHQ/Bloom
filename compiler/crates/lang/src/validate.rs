//! `Validatable`, derived at compile time beside `Codable` (ADR 0007): no reflection.
//!
//! ```swift
//! public struct Signup: Codable, Validatable {
//!   @MinLength(2) public let name: String
//!   @Min(18) public let age: Int
//!   @Valid public let address: Address?
//! }
//! ```
//!
//! gets, beside it, as plain Bloom that every backend compiles:
//!
//! ```swift
//! public static func validateInto(_ value: Signup, _ report: ValidationReport)   // Signup$$validateInto
//! public static func validate(_ value: Signup) -> [ValidationIssue]              // Signup$$validate
//! public static func decodeInto(_ value: JSONValue, _ report: ValidationReport) -> Signup?   // Signup$$decodeInto
//! ```
//!
//! and, for a `Decodable` type, its `Signup.decode` is no longer `codable.rs`'s (which throws at
//! the first field that is wrong) but `decodeValidating(value, Signup.decodeInto)`: every field is
//! read, whatever the others did, and every problem comes back in one `ValidationError`.
//!
//! The constraints are attributes on the field (`@Min`, `@Max`, `@MinLength`, `@MaxLength`,
//! `@MinCount`, `@MaxCount`, `@Pattern`, `@Email`, `@Url`, `@Refine`, `@Valid`); `@Refine` also
//! goes on the struct. Each lowers to one call on the `ValidationReport`
//! (`stdlib/Bloom/Validation.bloom`), which writes a path only when it records an issue, so a
//! value that holds costs the calls and nothing else.

use std::collections::BTreeSet;

use crate::ast::*;
use crate::codable::{Gen, is_string, written};
use crate::diagnostic::Diagnostic;

/// The attributes this derivation reads.
const ATTRIBUTES: &[&str] = &[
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
];

/// Types a field holds as plain values: not a `@Valid` target.
const VALUES: &[&str] = &["String", "Int", "Double", "Float", "Bool", "Date", "URL", "JSONValue"];

/// Whether `name` is a type a field holds as a plain value, never a `@Valid` target.
pub(crate) fn is_plain_value(name: &str) -> bool {
    VALUES.contains(&name)
}

/// Whether `conformances` name `Validatable`.
pub fn conforms(conformances: &[TypeExpr]) -> bool {
    conformances
        .iter()
        .any(|c| matches!(&c.kind, TypeKind::Named { name, args, .. } if name.name == "Validatable" && args.is_empty()))
}

pub(crate) fn unsupported(span: Span, ty: &str, what: &str) -> Diagnostic {
    Diagnostic::error("B0836", span, format!("`{ty}` cannot derive `Validatable`: {what}"))
        .label("no checks for this")
        .help("declare the constraints on a non-generic struct; write `validateInto` in an `extension` for anything else")
        .spec("44-structs")
}

fn wrong_type(span: Span, attr: &str, field: &str, ty: &TypeExpr, wants: &str) -> Diagnostic {
    Diagnostic::error(
        "B0834",
        span,
        format!("`@{attr}` is for {wants}; `{field}` is {}", written_type(ty)),
    )
    .label(format!("not {wants}"))
    .help(format!("move `@{attr}` to a field of that type, or give `{field}`'s type a `Validatable` newtype that has it"))
    .spec("44-structs")
}

fn bad_argument(span: Span, attr: &str, what: impl Into<String>, example: &str) -> Diagnostic {
    Diagnostic::error("B0835", span, format!("`@{attr}` {}", what.into()))
        .label("wrong arguments")
        .help(format!("write it as `{example}`"))
        .spec("44-structs")
}

/// A type as an error message says it, with its article where it has one.
fn written_type(ty: &TypeExpr) -> String {
    format!("`{}`", written(ty))
}

/// `@Min` and its kin on a struct that is not `Validatable`: they would do nothing.
pub(crate) fn stray(s: &StructDecl, surface: &TypeBody, diagnostics: &mut Vec<Diagnostic>) {
    for member in &surface.members {
        if !matches!(member.kind, TypeMemberKind::Stored { .. }) {
            continue;
        }
        if let Some(attr) = member.modifiers.attrs.iter().find(|a| ATTRIBUTES.contains(&a.name.name.as_str()))
        {
            diagnostics.push(
                Diagnostic::error(
                    "B0837",
                    attr.span,
                    format!(
                        "`@{}` is read only on a `Validatable` type; `{}` is not one",
                        attr.name.name, s.name.name
                    ),
                )
                .label("nothing checks this")
                .help(format!("declare `struct {}: Validatable`", s.name.name))
                .spec("44-structs"),
            );
            return;
        }
    }
}

// ---- Reading the attributes ----------------------------------------------------------------

/// One constraint on a field, as written.
#[derive(Debug, Clone)]
enum Rule {
    Min(f64, Option<String>),
    Max(f64, Option<String>),
    MinLength(i64, Option<String>),
    MaxLength(i64, Option<String>),
    MinCount(i64, Option<String>),
    MaxCount(i64, Option<String>),
    Pattern(String, Option<String>),
    Email(Option<String>),
    Url(Option<String>),
    Refine { func: Box<Expr>, message: String, code: String, path: Option<String>, span: Span },
}

/// What a `@Valid` field holds: the `Validatable` type, alone, in a list or as a dictionary's values.
#[derive(Debug, Clone, Copy, PartialEq)]
enum Shape {
    One,
    List,
    Map,
}

#[derive(Debug, Clone)]
struct Valid {
    ty: String,
    shape: Shape,
}

/// A field as the derivation sees it.
struct Checked<'a> {
    field: &'a Field,
    /// Its path segment: the JSON key (`@CodingKey`), else the name.
    key: String,
    rules: Vec<Rule>,
    valid: Option<Valid>,
    /// `T?`: not checked when `none`.
    optional: bool,
    /// The type with one `?` removed.
    inner: &'a TypeExpr,
}

fn attr_text(expr: &Expr) -> Option<String> {
    match &expr.kind {
        ExprKind::Str { parts, .. } => match parts.as_slice() {
            [StrPart::Text(text)] => Some(text.clone()),
            [] => Some(String::new()),
            _ => None,
        },
        _ => None,
    }
}

fn attr_number(expr: &Expr) -> Option<f64> {
    match &expr.kind {
        ExprKind::Int(n) => Some(*n as f64),
        ExprKind::Float(n) => Some(*n),
        ExprKind::Unary(UnaryOp::Neg, inner) => attr_number(inner).map(|n| -n),
        ExprKind::Paren(inner) => attr_number(inner),
        _ => None,
    }
}

fn attr_count(expr: &Expr) -> Option<i64> {
    match &expr.kind {
        ExprKind::Int(n) if *n >= 0 => Some(*n),
        _ => None,
    }
}

/// A function the derived code calls again, as a name or a member (`isStrong`, `Password.isStrong`).
fn is_function_name(expr: &Expr) -> bool {
    match &expr.kind {
        ExprKind::Name(_) => true,
        ExprKind::Field(base, _) => matches!(&base.kind, ExprKind::Name(_)),
        _ => false,
    }
}

/// The `message:` of an attribute, apart from its other arguments.
fn split_message<'a>(
    attr: &'a Attr,
    diagnostics: &mut Vec<Diagnostic>,
) -> (Vec<&'a Arg>, Option<String>, bool) {
    let mut message = None;
    let mut ok = true;
    let mut rest = Vec::new();
    for arg in &attr.args {
        if arg.label.as_ref().is_some_and(|l| l.name == "message") {
            match attr_text(&arg.value) {
                Some(text) => message = Some(text),
                None => {
                    diagnostics.push(bad_argument(
                        arg.span,
                        &attr.name.name,
                        "takes its `message:` as a string literal",
                        &format!("@{}(…, message: \"Too short\")", attr.name.name),
                    ));
                    ok = false;
                }
            }
        } else {
            rest.push(arg);
        }
    }
    (rest, message, ok)
}

/// What each kind of attribute takes.
fn rule_of(attr: &Attr, diagnostics: &mut Vec<Diagnostic>) -> Option<Rule> {
    let name = attr.name.name.as_str();
    if name == "Refine" {
        return refine_of(attr, diagnostics);
    }
    let (args, message, ok) = split_message(attr, diagnostics);
    if !ok {
        return None;
    }
    let no_args = matches!(name, "Email" | "Url");
    let example = match name {
        "Min" | "Max" => format!("@{name}(18)"),
        "MinLength" | "MaxLength" | "MinCount" | "MaxCount" => format!("@{name}(2)"),
        "Pattern" => "@Pattern(\"^[a-z]+$\")".to_string(),
        _ => format!("@{name}"),
    };
    let expected = if no_args { 0 } else { 1 };
    if args.len() != expected || args.iter().any(|a| a.label.is_some() || a.spread) {
        let what = if no_args {
            "takes no arguments (a `message:` aside)".to_string()
        } else {
            "takes one literal, and a `message:` if it needs one".to_string()
        };
        diagnostics.push(bad_argument(attr.span, name, what, &example));
        return None;
    }
    let arg = args.first().map(|a| &a.value);
    let at = attr.span;
    let literal = |what: &str, d: &mut Vec<Diagnostic>| {
        d.push(bad_argument(at, name, format!("takes {what}"), &example));
        None
    };
    match name {
        "Min" | "Max" => match arg.and_then(attr_number) {
            Some(n) if n.is_finite() => {
                Some(if name == "Min" { Rule::Min(n, message) } else { Rule::Max(n, message) })
            }
            _ => literal("a number literal", diagnostics),
        },
        "MinLength" | "MaxLength" | "MinCount" | "MaxCount" => match arg.and_then(attr_count) {
            Some(n) => Some(match name {
                "MinLength" => Rule::MinLength(n, message),
                "MaxLength" => Rule::MaxLength(n, message),
                "MinCount" => Rule::MinCount(n, message),
                _ => Rule::MaxCount(n, message),
            }),
            None => literal("a whole number literal, zero or more", diagnostics),
        },
        "Pattern" => match arg.and_then(attr_text) {
            Some(pattern) => match regex_error(&pattern) {
                None => Some(Rule::Pattern(pattern, message)),
                Some(why) => {
                    diagnostics.push(
                        Diagnostic::error("B0835", at, format!("`@Pattern` is not a valid regular expression: {why}"))
                            .label(why)
                            .help("write a JS regular expression: `@Pattern(\"^[a-z0-9_]+$\")`; escape a backslash as `\\\\`")
                            .spec("44-structs"),
                    );
                    None
                }
            },
            None => literal("a string literal, with no interpolation", diagnostics),
        },
        "Email" => Some(Rule::Email(message)),
        "Url" => Some(Rule::Url(message)),
        _ => None,
    }
}

/// `@Refine(isStrong, "Too weak", code: "weak")`, and on a struct `path: "confirm"`.
fn refine_of(attr: &Attr, diagnostics: &mut Vec<Diagnostic>) -> Option<Rule> {
    let example = "@Refine(isStrong, \"Too weak\")";
    let mut positional = Vec::new();
    let (mut code, mut path) = (None, None);
    for arg in &attr.args {
        match arg.label.as_ref().map(|l| l.name.as_str()) {
            None => positional.push(arg),
            Some(label @ ("code" | "path")) => match attr_text(&arg.value) {
                Some(text) if label == "code" => code = Some(text),
                Some(text) => path = Some(text),
                None => {
                    diagnostics.push(bad_argument(
                        arg.span,
                        "Refine",
                        format!("takes `{label}:` as a string literal"),
                        example,
                    ));
                    return None;
                }
            },
            Some(_) => {
                diagnostics.push(bad_argument(
                    arg.span,
                    "Refine",
                    "takes `code:` and `path:` besides its two",
                    example,
                ));
                return None;
            }
        }
    }
    let [func, message] = positional.as_slice() else {
        diagnostics.push(bad_argument(attr.span, "Refine", "takes a function and a message", example));
        return None;
    };
    if !is_function_name(&func.value) {
        diagnostics.push(bad_argument(
            func.span,
            "Refine",
            "takes a function by name (`isStrong`, `Password.isStrong`), which the derived checks call",
            example,
        ));
        return None;
    }
    let Some(message) = attr_text(&message.value) else {
        diagnostics.push(bad_argument(
            message.span,
            "Refine",
            "takes its message as a string literal",
            example,
        ));
        return None;
    };
    Some(Rule::Refine {
        func: Box::new(func.value.clone()),
        message,
        code: code.unwrap_or_else(|| "refine".into()),
        path,
        span: attr.span,
    })
}

/// `@CodingKey("created_at")` on a member: its JSON key.
fn coding_key(attrs: &[Attr]) -> Option<String> {
    let attr = attrs.iter().find(|a| a.name.name == "CodingKey")?;
    attr_text(&attr.args.first()?.value)
}

fn number_type(ty: &TypeExpr) -> bool {
    matches!(&ty.kind, TypeKind::Named { name, args, .. } if args.is_empty() && matches!(name.name.as_str(), "Int" | "Double" | "Float"))
}

fn is_int(ty: &TypeExpr) -> bool {
    matches!(&ty.kind, TypeKind::Named { name, args, .. } if args.is_empty() && name.name == "Int")
}

/// What `@Valid` may hold: `T`, `[T]` or `[String: T]` of a type that is not a plain value.
fn valid_shape(ty: &TypeExpr) -> Option<Valid> {
    let named = |t: &TypeExpr| match &t.kind {
        TypeKind::Named { name, args, .. } if args.is_empty() && !VALUES.contains(&name.name.as_str()) => {
            Some(name.name.clone())
        }
        _ => None,
    };
    match &ty.kind {
        TypeKind::List(e) => named(e).map(|ty| Valid { ty, shape: Shape::List }),
        TypeKind::Map(k, v) if is_string(k) => named(v).map(|ty| Valid { ty, shape: Shape::Map }),
        _ => named(ty).map(|ty| Valid { ty, shape: Shape::One }),
    }
}

fn is_collection(ty: &TypeExpr) -> bool {
    matches!(&ty.kind, TypeKind::List(_)) || matches!(&ty.kind, TypeKind::Map(k, _) if is_string(k))
}

/// Each field's constraints, reported where they are wrong.
fn read_fields<'a>(
    s: &'a StructDecl,
    surface: &TypeBody,
    diagnostics: &mut Vec<Diagnostic>,
) -> Option<Vec<Checked<'a>>> {
    let mut failed = false;
    let mut out = Vec::new();
    for field in &s.fields {
        let member = surface
            .members
            .iter()
            .find(|m| matches!(&m.kind, TypeMemberKind::Stored { name, .. } if name.name == field.name.name));
        let attrs: &[Attr] = member.map(|m| m.modifiers.attrs.as_slice()).unwrap_or(&[]);
        let key = coding_key(attrs).unwrap_or_else(|| field.name.name.clone());
        let (inner, optional) = match &field.ty.kind {
            TypeKind::Optional(inner) => (&**inner, true),
            _ => (&field.ty, false),
        };
        let mut rules: Vec<Rule> = Vec::new();
        let mut valid = None;
        let mut seen = BTreeSet::new();
        for attr in attrs.iter().filter(|a| ATTRIBUTES.contains(&a.name.name.as_str())) {
            let name = attr.name.name.as_str();
            // `@Refine` may repeat (each its own message); the others once.
            if name != "Refine" && !seen.insert(name.to_string()) {
                diagnostics.push(bad_argument(
                    attr.span,
                    name,
                    format!("is written twice on `{}`", field.name.name),
                    &format!("@{name}"),
                ));
                failed = true;
                continue;
            }
            if name == "Valid" {
                if !attr.args.is_empty() {
                    diagnostics.push(bad_argument(attr.span, name, "takes no arguments", "@Valid"));
                    failed = true;
                } else if let Some(v) = valid_shape(inner) {
                    valid = Some(v);
                } else {
                    diagnostics.push(wrong_type(
                        attr.span,
                        name,
                        &field.name.name,
                        &field.ty,
                        "a `Validatable` struct, a list of them or a dictionary of them",
                    ));
                    failed = true;
                }
                continue;
            }
            let fits = match name {
                "Min" | "Max" => number_type(inner).then_some(()).ok_or("an `Int` or `Double` field"),
                "MinLength" | "MaxLength" | "Pattern" | "Email" | "Url" => {
                    is_string(inner).then_some(()).ok_or("a `String` field")
                }
                "MinCount" | "MaxCount" => {
                    is_collection(inner).then_some(()).ok_or("a list or a `[String: T]` dictionary")
                }
                _ => Ok(()),
            };
            if let Err(wants) = fits {
                diagnostics.push(wrong_type(attr.span, name, &field.name.name, &field.ty, wants));
                failed = true;
                continue;
            }
            match rule_of(attr, diagnostics) {
                Some(Rule::Refine { path: Some(_), span, .. }) => {
                    diagnostics.push(bad_argument(
                        span,
                        "Refine",
                        "takes `path:` on a struct, where it names the field the issue is reported at",
                        "@Refine(passwordsMatch, \"Passwords differ\", path: \"confirm\")",
                    ));
                    failed = true;
                }
                Some(rule) => rules.push(rule),
                None => failed = true,
            }
        }
        // A bound that no value meets.
        let bound = |pick: fn(&Rule) -> Option<f64>| rules.iter().find_map(pick);
        let (lo, hi) = (
            bound(|r| if let Rule::Min(n, _) = r { Some(*n) } else { None }),
            bound(|r| if let Rule::Max(n, _) = r { Some(*n) } else { None }),
        );
        let (llo, lhi) = (
            bound(|r| if let Rule::MinLength(n, _) = r { Some(*n as f64) } else { None }),
            bound(|r| if let Rule::MaxLength(n, _) = r { Some(*n as f64) } else { None }),
        );
        let (clo, chi) = (
            bound(|r| if let Rule::MinCount(n, _) = r { Some(*n as f64) } else { None }),
            bound(|r| if let Rule::MaxCount(n, _) = r { Some(*n as f64) } else { None }),
        );
        for (low, high, low_name, high_name) in
            [(lo, hi, "Min", "Max"), (llo, lhi, "MinLength", "MaxLength"), (clo, chi, "MinCount", "MaxCount")]
        {
            if let (Some(low), Some(high)) = (low, high)
                && low > high
            {
                diagnostics.push(bad_argument(
                    field.name.span,
                    low_name,
                    format!("is above its `@{high_name}` on `{}`: no value meets both", field.name.name),
                    &format!("@{low_name}(1) @{high_name}(10)"),
                ));
                failed = true;
            }
        }
        out.push(Checked { field, key, rules, valid, optional, inner });
    }
    (!failed).then_some(out)
}

// ---- Writing the checks ---------------------------------------------------------------------

fn stmt(g: &Gen, kind: StmtKind) -> Stmt {
    Stmt { kind, span: g.fresh() }
}

fn block(g: &Gen, stmts: Vec<Stmt>) -> Block {
    Block { stmts, span: g.fresh() }
}

/// `report.method(args)` as a statement.
fn report_call(g: &mut Gen, method: &str, args: Vec<Expr>) -> Stmt {
    let expr = report_expr(g, method, args);
    stmt(g, StmtKind::Expr(expr))
}

fn report_expr(g: &mut Gen, method: &str, args: Vec<Expr>) -> Expr {
    // A method is the function `ValidationReport$method`, imported as any name used is.
    g.names.insert(crate::extensions::mangle("ValidationReport", method, false));
    let base = g.local("report");
    let callee = g.expr(ExprKind::Field(Box::new(base), g.ident(method)));
    g.call(callee, args.into_iter().map(|a| (None, a)).collect())
}

fn field_of(g: &Gen, base: &str, name: &str) -> Expr {
    let base = g.local(base);
    g.expr(ExprKind::Field(Box::new(base), g.ident(name)))
}

fn text_or_none(g: &Gen, text: &Option<String>) -> Expr {
    match text {
        Some(text) => g.str(text),
        None => g.expr(ExprKind::None),
    }
}

fn let_stmt(g: &Gen, name: &str, value: Expr) -> Stmt {
    let pattern = Pattern { kind: PatternKind::Bind(g.ident(name)), span: g.fresh() };
    stmt(g, StmtKind::Let(LetStmt { pattern, ty: None, value, span: g.fresh(), is_async: false }))
}

/// `if let name = value { stmts }`.
fn if_let(g: &Gen, clauses: Vec<(String, Expr)>, stmts: Vec<Stmt>) -> Stmt {
    let mut conds: Vec<Cond> = clauses
        .into_iter()
        .map(|(name, value)| {
            Cond::Let(Pattern { kind: PatternKind::Bind(g.ident(&name)), span: g.fresh() }, Box::new(value))
        })
        .collect();
    let cond = if conds.len() == 1 { conds.remove(0) } else { Cond::List(conds) };
    let expr = g.expr(ExprKind::If(IfExpr { cond, then: block(g, stmts), otherwise: None }));
    stmt(g, StmtKind::Expr(expr))
}

/// A function the user named, written fresh (the derived code mentions it twice).
fn fresh_copy(g: &mut Gen, expr: &Expr) -> Expr {
    match &expr.kind {
        ExprKind::Field(base, member) => {
            let base = fresh_copy(g, base);
            g.expr(ExprKind::Field(Box::new(base), g.ident(&member.name)))
        }
        ExprKind::Name(name) => g.name(name),
        _ => unreachable!("`is_function_name` admits names and members of names only"),
    }
}

/// One rule's call on the report: `value` read by `read` (fresh each time), `key` the field's.
fn rule_call(g: &mut Gen, rule: &Rule, int: bool, key: &str, read: &dyn Fn(&mut Gen) -> Expr) -> Stmt {
    let saved = g.span;
    let number = |g: &mut Gen, read: &dyn Fn(&mut Gen) -> Expr| {
        let v = read(g);
        if int { g.call(g.local("Double"), vec![(None, v)]) } else { v }
    };
    let out = match rule {
        Rule::Min(n, m) | Rule::Max(n, m) => {
            let v = number(g, read);
            let (n, k, m) = (g.expr(ExprKind::Float(*n)), g.str(key), text_or_none(g, m));
            report_call(g, if matches!(rule, Rule::Min(..)) { "min" } else { "max" }, vec![v, n, k, m])
        }
        Rule::MinLength(n, m) | Rule::MaxLength(n, m) => {
            let (v, n, k, m) = (read(g), g.expr(ExprKind::Int(*n)), g.str(key), text_or_none(g, m));
            let name = if matches!(rule, Rule::MinLength(..)) { "minLength" } else { "maxLength" };
            report_call(g, name, vec![v, n, k, m])
        }
        Rule::MinCount(n, m) | Rule::MaxCount(n, m) => {
            let v = read(g);
            let count = g.expr(ExprKind::Field(Box::new(v), g.ident("count")));
            let (n, k, m) = (g.expr(ExprKind::Int(*n)), g.str(key), text_or_none(g, m));
            let name = if matches!(rule, Rule::MinCount(..)) { "minCount" } else { "maxCount" };
            report_call(g, name, vec![count, n, k, m])
        }
        Rule::Pattern(p, m) => {
            let (v, p, k, m) = (read(g), g.str(p), g.str(key), text_or_none(g, m));
            report_call(g, "pattern", vec![v, p, k, m])
        }
        Rule::Email(m) => {
            let (v, k, m) = (read(g), g.str(key), text_or_none(g, m));
            report_call(g, "email", vec![v, k, m])
        }
        Rule::Url(m) => {
            let (v, k, m) = (read(g), g.str(key), text_or_none(g, m));
            report_call(g, "url", vec![v, k, m])
        }
        Rule::Refine { func, message, code, span, .. } => {
            // Anchored at the attribute: a function of the wrong type is reported there.
            g.span = *span;
            let callee = fresh_copy(g, func);
            let v = read(g);
            let holds = g.call(callee, vec![(None, v)]);
            let (k, m, c) = (g.str(key), g.str(message), g.str(code));
            report_call(g, "refine", vec![holds, k, m, c])
        }
    };
    g.span = saved;
    out
}

fn is_refine(rule: &Rule) -> bool {
    matches!(rule, Rule::Refine { .. })
}

/// The checks of one field's value `read`: its rules, then what `@Valid` names.
fn field_checks(g: &mut Gen, f: &Checked, read: &dyn Fn(&mut Gen) -> Expr, parsing: bool) -> Vec<Stmt> {
    let int = is_int(f.inner);
    let key = f.key.as_str();
    let mut out: Vec<Stmt> = f.rules.iter().map(|r| rule_call(g, r, int, key, read)).collect();
    // A decode's `@Valid` field was checked as it was read (`decodeInto` of its type).
    if let (Some(valid), false) = (&f.valid, parsing) {
        let check = g.member(&valid.ty, "validateInto");
        let (v, k) = (read(g), g.str(key));
        let method = match valid.shape {
            Shape::One => "checkNested",
            Shape::List => "checkEach",
            Shape::Map => "checkEntries",
        };
        out.push(report_call(g, method, vec![v, k, check]));
    }
    out
}

fn function(
    g: &mut Gen,
    name: String,
    params: Vec<Param>,
    ret: Option<TypeExpr>,
    stmts: Vec<Stmt>,
    visibility: Visibility,
) -> Item {
    let span = g.fresh();
    Item {
        visibility,
        modifiers: Modifiers::default(),
        kind: ItemKind::Fn(FnDecl {
            is_async: false,
            func: true,
            name: Ident { name, span },
            generics: Vec::new(),
            constraints: Vec::new(),
            same_types: Vec::new(),
            params,
            throws: None,
            ret,
            body: block(g, stmts),
            span,
        }),
        span,
    }
}

/// `value`'s `validateInto`: every field's checks, each under its key.
fn validate_into(
    g: &mut Gen,
    ty: &str,
    fields: &[Checked],
    refines: &[&Rule],
    visibility: Visibility,
) -> Vec<Item> {
    let self_ty = g.named_type(ty, Vec::new());
    let report_ty = g.named_type("ValidationReport", Vec::new());
    let issues = {
        let issue = g.named_type("ValidationIssue", Vec::new());
        TypeExpr { kind: TypeKind::List(Box::new(issue)), span: g.fresh() }
    };
    let mut body = Vec::new();
    for f in fields {
        let name = f.field.name.name.clone();
        let read = move |g: &mut Gen| field_of(g, "value", &name);
        if f.optional {
            // `if let v = value.f { … }`: an absent field is not checked.
            let bound = |g: &mut Gen| g.local("v");
            let stmts = field_checks(g, f, &bound, false);
            if !stmts.is_empty() {
                let value = read(g);
                body.push(if_let(g, vec![("v".to_string(), value)], stmts));
            }
        } else {
            body.extend(field_checks(g, f, &read, false));
        }
    }
    for rule in refines {
        body.push(struct_refine(g, rule, "value"));
    }
    let params = vec![g.param("value", self_ty.clone()), g.param("report", report_ty)];
    let mut items = vec![function(
        g,
        crate::extensions::mangle(ty, "validateInto", true),
        params,
        None,
        body,
        visibility,
    )];
    // `T.validate(value)`.
    let check = g.member(ty, "validateInto");
    let value = g.local("value");
    let call = {
        let f = g.name("validating");
        g.call(f, vec![(None, value), (None, check)])
    };
    let params = vec![g.param("value", self_ty)];
    let body = vec![stmt(g, StmtKind::Expr(call))];
    items.push(function(
        g,
        crate::extensions::mangle(ty, "validate", true),
        params,
        Some(issues),
        body,
        visibility,
    ));
    items
}

/// A struct-level `@Refine`: `report.refine(check(subject), path, "message", "code")`, reported at
/// its `path:` when it has one, else at the value.
fn struct_refine(g: &mut Gen, rule: &Rule, subject: &str) -> Stmt {
    let Rule::Refine { func, message, code, path, span } = rule else { unreachable!("only refinements") };
    let saved = g.span;
    g.span = *span;
    let callee = fresh_copy(g, func);
    let v = g.local(subject);
    let holds = g.call(callee, vec![(None, v)]);
    let (k, m, c) = (g.str(path.as_deref().unwrap_or("")), g.str(message), g.str(code));
    let call = report_call(g, "refine", vec![holds, k, m, c]);
    g.span = saved;
    call
}

/// The parser (`(JSONValue, ValidationReport) -> T?`) that reads a `ty`: a `@Valid` type's own
/// `decodeInto`, a list's or dictionary's each element (so the issue says which), and for what
/// else its decoder (`T.decode`), whose one problem is recorded as it is.
fn parser_of(g: &mut Gen, ty: &TypeExpr, valid: Option<&Valid>) -> Result<Expr, String> {
    let wrap = |g: &mut Gen, name: &str, inner: Expr| {
        let f = g.name(name);
        g.call(f, vec![(None, inner)])
    };
    match &ty.kind {
        TypeKind::List(e) if !matches!(e.kind, TypeKind::Optional(_)) => {
            let element = parser_of(g, e, valid)?;
            Ok(wrap(g, "listParser", element))
        }
        TypeKind::Map(k, v) if is_string(k) && !matches!(v.kind, TypeKind::Optional(_)) => {
            let element = parser_of(g, v, valid)?;
            Ok(wrap(g, "mapParser", element))
        }
        TypeKind::Named { name, args, .. } if args.is_empty() && valid.is_some_and(|v| v.ty == name.name) => {
            Ok(g.member(&name.name, "decodeInto"))
        }
        _ => {
            let decoder = g.decoder(ty)?;
            Ok(wrap(g, "plainParser", decoder))
        }
    }
}

/// The call that gives a field its (maybe absent) value: `report.decoded(member, key, decoder)` for
/// a plain value, `report.parsedRequired(member, key, parser)` and its kin where there are elements
/// to read one by one or a `@Valid` type's own reader.
fn decode_field(g: &mut Gen, f: &Checked, member: Expr, has_default: bool) -> Result<Expr, String> {
    let optional = f.optional || has_default;
    let key = g.str(&f.key);
    let plain = f.valid.is_none() && matches!(&f.inner.kind, TypeKind::Named { .. } | TypeKind::Tuple(..));
    if plain {
        let decoder = g.decoder(f.inner)?;
        return Ok(report_expr(
            g,
            if optional { "decodedOptional" } else { "decoded" },
            vec![member, key, decoder],
        ));
    }
    let parser = parser_of(g, f.inner, f.valid.as_ref())?;
    Ok(report_expr(g, if optional { "parsedOptional" } else { "parsedRequired" }, vec![member, key, parser]))
}

/// `T.decodeInto(value, report)` and `T.decode`.
fn decode_into(
    g: &mut Gen,
    ty: &str,
    surface: &TypeBody,
    fields: &[Checked],
    refines: &[&Rule],
    transparent: bool,
    visibility: Visibility,
) -> Result<Vec<Item>, String> {
    let self_ty = g.named_type(ty, Vec::new());
    let json = g.named_type("JSONValue", Vec::new());
    let string = g.named_type("String", Vec::new());
    let report_ty = g.named_type("ValidationReport", Vec::new());
    // A fixed `let` (`let paid = false`) is no part of the wire (see `codable::derive_struct`).
    let fixed = |field: &Field| {
        field.default.as_ref().is_some_and(crate::check::is_fixed_literal)
            && surface.members.iter().any(|m| {
                matches!(&m.kind, TypeMemberKind::Stored { mutable: false, name, .. } if name.name == field.name.name)
                    && !m.modifiers.is_static
            })
    };
    let mut body = Vec::new();
    if !transparent {
        let v = g.local("value");
        let object = report_expr(g, "isObject", vec![v]);
        let none = g.expr(ExprKind::None);
        let not = g.expr(ExprKind::Unary(UnaryOp::Not, Box::new(object)));
        let ret = stmt(g, StmtKind::Return(Some(none)));
        let expr = g.expr(ExprKind::If(IfExpr {
            cond: Cond::Expr(Box::new(not)),
            then: block(g, vec![ret]),
            otherwise: None,
        }));
        body.push(stmt(g, StmtKind::Expr(expr)));
    }
    let mut required = Vec::new();
    let mut args: Vec<(String, Expr)> = Vec::new();
    for f in fields.iter().filter(|f| !fixed(f.field)) {
        let name = f.field.name.name.clone();
        let local = format!("f_{name}");
        let has_default = f.field.default.is_some() && !f.optional;
        let member = if transparent {
            g.local("value")
        } else {
            let (func, v, k) = (g.name("jsonMemberOf"), g.local("value"), g.str(&f.key));
            g.call(func, vec![(None, v), (None, k)])
        };
        let mut decoded = decode_field(g, f, member, has_default)?;
        if has_default && let Some(default) = &f.field.default {
            decoded =
                g.expr(ExprKind::Binary(BinaryOp::Default, Box::new(decoded), Box::new(default.clone())));
        }
        body.push(let_stmt(g, &local, decoded));
        // Its rules, on the value that was read.
        let read_local = local.clone();
        let read = move |g: &mut Gen| g.local(&read_local);
        if has_default {
            body.extend(field_checks(g, f, &read, true));
        } else {
            let bound = |g: &mut Gen| g.local("v");
            let stmts = field_checks(g, f, &bound, true);
            if !stmts.is_empty() {
                let value = read(g);
                body.push(if_let(g, vec![("v".to_string(), value)], stmts));
            }
        }
        if has_default || f.optional {
            args.push((name, g.local(&local)));
        } else {
            required.push((format!("r_{name}"), g.local(&local)));
            args.push((name.clone(), g.local(&format!("r_{name}"))));
        }
    }
    // The value, once every field that has no default is there.
    let ctor = g.name(ty);
    let call = g.call(ctor, args.iter().map(|(n, e)| (Some(n.as_str()), e.clone())).collect());
    let mut made = vec![let_stmt(g, "result", call)];
    for rule in refines {
        made.push(struct_refine(g, rule, "result"));
    }
    let result = g.local("result");
    made.push(stmt(g, StmtKind::Return(Some(result))));
    if required.is_empty() {
        body.extend(made);
    } else {
        body.push(if_let(g, required, made));
        let none = g.expr(ExprKind::None);
        body.push(stmt(g, StmtKind::Return(Some(none))));
    }
    let optional_self = TypeExpr { kind: TypeKind::Optional(Box::new(self_ty.clone())), span: g.fresh() };
    let params = vec![g.param("value", json.clone()), g.param("report", report_ty)];
    let mut items = vec![function(
        g,
        crate::extensions::mangle(ty, "decodeInto", true),
        params,
        Some(optional_self),
        body,
        visibility,
    )];
    // `T.decode`: what `Codec` and `JSON.decode` call.
    let parser = g.member(ty, "decodeInto");
    let call = {
        let f = g.name("decodeValidating");
        let v = g.local("value");
        let call = g.call(f, vec![(None, v), (None, parser)]);
        g.expr(ExprKind::Throwing(TryKind::Plain, Box::new(call)))
    };
    let params = vec![g.param("value", json), g.param("at", string)];
    let name = crate::extensions::mangle(ty, "decode", true);
    items.push(g.func(name, params, true, self_ty, call, visibility));
    Ok(items)
}

/// What `item` (a `Validatable` struct) derives: `T.validate`, and, when it decodes, `T.decode`
/// that reports every issue.
pub(crate) fn derive(
    g: &mut Gen,
    item: &Item,
    s: &StructDecl,
    surface: &TypeBody,
    transparent: bool,
    decodes: bool,
    diagnostics: &mut Vec<Diagnostic>,
) -> Vec<Item> {
    let ty = s.name.name.clone();
    let mut problems = Vec::new();
    // `@rest` keeps the object's other keys, which a field-by-field read has no place for.
    if let Some(rest) = surface.members.iter().find(|m| {
        m.modifiers.attrs.iter().any(|a| a.name.name == "rest")
            && matches!(m.kind, TypeMemberKind::Stored { .. })
    }) && decodes
    {
        diagnostics.push(unsupported(
            rest.span,
            &ty,
            "a `@rest` field takes the other keys, which every-issue decoding does not keep",
        ));
        return Vec::new();
    }
    let Some(mut fields) = read_fields(s, surface, &mut problems) else {
        diagnostics.extend(problems);
        return Vec::new();
    };
    diagnostics.extend(problems);
    // A `@Transparent` struct is its one field: no key of its own to name it by.
    if transparent {
        for f in &mut fields {
            f.key.clear();
        }
    }
    // The struct's own refinements.
    let mut refines_owned: Vec<Rule> = Vec::new();
    let mut failed = Vec::new();
    for attr in item.modifiers.attrs.iter().filter(|a| a.name.name == "Refine") {
        match refine_of(attr, &mut failed) {
            Some(rule) => refines_owned.push(rule),
            None => continue,
        }
    }
    if !failed.is_empty() {
        diagnostics.extend(failed);
        return Vec::new();
    }
    let refines: Vec<&Rule> = refines_owned.iter().filter(|r| is_refine(r)).collect();
    let mut items = validate_into(g, &ty, &fields, &refines, item.visibility);
    if decodes {
        match decode_into(g, &ty, surface, &fields, &refines, transparent, item.visibility) {
            Ok(more) => items.extend(more),
            Err(what) => {
                diagnostics.push(unsupported(s.name.span, &ty, &format!("no decoder for {what}")));
                return Vec::new();
            }
        }
    }
    items
}

// ---- Regular expressions --------------------------------------------------------------------

/// What the last thing read in a pattern allows after it.
#[derive(Clone, Copy, PartialEq)]
enum Prev {
    /// The start, `(` or `|`, an assertion: nothing to repeat.
    Nothing,
    /// A character, class, escape or group: it can be repeated.
    Atom,
    /// A quantifier: only `?` (lazy) may follow.
    Counted,
    /// A lazy quantifier: nothing follows it that repeats.
    Lazy,
}

/// Why `pattern` is not a regular expression (JS's syntax, as `Regex` takes it), or `None`. A
/// syntax check, not an engine: balanced groups and classes, no quantifier without something to
/// repeat, ranges and counts in order, no dangling escape.
pub(crate) fn regex_error(pattern: &str) -> Option<String> {
    let chars: Vec<char> = pattern.chars().collect();
    let mut at = 0;
    let mut depth = 0usize;
    let mut prev = Prev::Nothing;
    let nothing = |what: &str| Some(format!("{what} has nothing to repeat"));
    while at < chars.len() {
        let c = chars[at];
        match c {
            '\\' => {
                at += 1;
                let Some(escaped) = chars.get(at) else {
                    return Some("a pattern cannot end with a backslash".into());
                };
                // `\b` and `\B` assert a position; every other escape is a character or a class.
                prev = if matches!(escaped, 'b' | 'B') { Prev::Nothing } else { Prev::Atom };
            }
            '[' => {
                at += 1;
                if chars.get(at) == Some(&'^') {
                    at += 1;
                }
                let mut closed = false;
                let mut previous: Option<char> = None;
                while at < chars.len() {
                    match chars[at] {
                        '\\' => {
                            at += 2;
                            previous = None;
                            continue;
                        }
                        ']' => {
                            closed = true;
                            break;
                        }
                        '-' if previous.is_some()
                            && chars.get(at + 1).is_some_and(|n| *n != ']' && *n != '\\') =>
                        {
                            let (lo, hi) = (previous.unwrap_or('-'), chars[at + 1]);
                            if lo > hi {
                                return Some(format!("the range `{lo}-{hi}` is out of order"));
                            }
                            at += 2;
                            previous = None;
                            continue;
                        }
                        other => previous = Some(other),
                    }
                    at += 1;
                }
                if !closed {
                    return Some("a `[` has no closing `]`".into());
                }
                prev = Prev::Atom;
            }
            '(' => {
                // `(?:`, `(?=`, `(?!`, `(?<=`, `(?<!` and `(?<name>` are group kinds; their
                // characters are no quantifier, so the scan goes past them.
                if chars.get(at + 1) == Some(&'?') {
                    let kind: String = chars[at + 2..].iter().take(2).collect();
                    let lookbehind = kind == "<=" || kind == "<!";
                    if lookbehind {
                        at += 3;
                    } else if kind.starts_with('<') {
                        let Some(end) = chars[at + 2..].iter().position(|c| *c == '>') else {
                            return Some("a group name `(?<name>` has no closing `>`".into());
                        };
                        at += 2 + end;
                    } else if matches!(kind.chars().next(), Some(':' | '=' | '!')) {
                        at += 2;
                    } else {
                        return Some(
                            "`(?` must be followed by `:`, `=`, `!`, `<=`, `<!` or a `<name>`".into(),
                        );
                    }
                }
                depth += 1;
                prev = Prev::Nothing;
            }
            ')' => {
                if depth == 0 {
                    return Some("a `)` has no opening `(`".into());
                }
                depth -= 1;
                prev = Prev::Atom;
            }
            '|' => prev = Prev::Nothing,
            '^' | '$' => {
                if matches!(chars.get(at + 1), Some('*' | '+' | '?')) {
                    return nothing(&format!("`{c}`"));
                }
                prev = Prev::Nothing;
            }
            '*' | '+' | '?' => {
                prev = match prev {
                    Prev::Atom => Prev::Counted,
                    Prev::Counted if c == '?' => Prev::Lazy,
                    _ => return nothing(&format!("`{c}`")),
                };
            }
            '{' => {
                // A count (`{2}`, `{2,}`, `{2,5}`); anything else is a literal `{`.
                let rest: String = chars[at + 1..].iter().collect();
                let counted = rest.find('}').and_then(|end| {
                    let body = &rest[..end];
                    let digits = |s: &str| !s.is_empty() && s.chars().all(|d| d.is_ascii_digit());
                    let (lo, hi) = body.split_once(',').map_or((body, Some(body)), |(lo, hi)| {
                        (lo, if hi.is_empty() { None } else { Some(hi) })
                    });
                    (digits(lo) && hi.is_none_or(digits))
                        .then(|| (end, lo.parse::<u64>().ok(), hi.and_then(|h| h.parse::<u64>().ok())))
                });
                match counted {
                    Some((end, lo, hi)) => {
                        if prev != Prev::Atom {
                            return nothing("`{…}`");
                        }
                        if let (Some(lo), Some(hi)) = (lo, hi)
                            && lo > hi
                        {
                            return Some(format!("the count `{{{lo},{hi}}}` is out of order"));
                        }
                        at += end + 1;
                        prev = Prev::Counted;
                    }
                    None => prev = Prev::Atom,
                }
            }
            _ => prev = Prev::Atom,
        }
        at += 1;
    }
    if depth > 0 {
        return Some("a `(` has no closing `)`".into());
    }
    None
}

#[cfg(test)]
mod tests {
    use super::regex_error;

    #[test]
    fn valid_patterns_pass() {
        for p in [
            "^[a-z0-9_]+$",
            "\\d{3}-\\d{4}",
            "(?:a|b)+?c*",
            "(?<year>\\d{4})-(\\d\\d)",
            "[^\\s@]+@[^\\s@]+",
            "a{2,}",
            "x{",
            "(?=a)b(?!c)(?<=d)(?<!e)",
            "[a-]",
            "",
        ] {
            assert_eq!(regex_error(p), None, "{p}");
        }
    }

    #[test]
    fn broken_patterns_say_why() {
        for (p, why) in [
            ("(a", "no closing `)`"),
            ("a)", "no opening `(`"),
            ("[a-z", "no closing `]`"),
            ("*a", "nothing to repeat"),
            ("a**", "nothing to repeat"),
            ("^*", "nothing to repeat"),
            ("(?x)", "must be followed"),
            ("(?<name", "no closing `>`"),
            ("(?:*)", "nothing to repeat"),
            ("[z-a]", "out of order"),
            ("a{3,1}", "out of order"),
            ("abc\\", "backslash"),
            ("{2}a", "nothing to repeat"),
        ] {
            let error = regex_error(p).unwrap_or_default();
            assert!(error.contains(why), "{p}: {error}");
        }
    }
}
