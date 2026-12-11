//! `Codable`, derived at compile time (ADR 0002, section 3): no reflection.
//!
//! A struct that conforms to `Codable` (or `Decodable`, `Encodable`) gets, beside it:
//!
//! ```swift
//! public static func decode(_ value: JSONValue, _ at: String) throws -> Post  // Post$$decode
//! public static func encode(_ value: Post) -> JSONValue                        // Post$$encode
//! public static let self: Codec<Post>                                          // Post$$self
//! ```
//!
//! Each field decodes through its type's own `T.decode` (the standard library's for
//! `String`, `Int`, `Double`, `Bool`, `Date`, `URL`; the derived one for another
//! `Codable` type), and `[T]`, `T?`, `[String: T]` through `Array`, `Optional` and
//! `Dictionary`'s, given the element's. A field's JSON key is its name, or
//! `@CodingKey("created_at")`'s; a field with a default takes it when the key is absent.
//! `@Lenient` takes what the server sent as far as it reads: a list keeps the items that decode (one malformed post leaves the
//! feed's others), and any other field takes its default (or `none`) when its value is absent, `null` or of another shape, where
//! a strict field would fail the whole value. An app reads a loose API with its types, not field by field by hand.
//! A case-only enum decodes from, and encodes to, its case name.

use std::collections::BTreeSet;
use std::sync::atomic::{AtomicU32, Ordering};

use crate::ast::*;
use crate::diagnostic::Diagnostic;

/// Fresh expression ids for what the derivation writes: far above any parser's.
static NEXT_ID: AtomicU32 = AtomicU32::new(3_500_000_000);

/// Derived code's spans start here: each one is distinct (the checker keys types and
/// functions by span), and stands for the type it was derived from ([`anchor`]).
const SYNTHETIC: u32 = 0xF000_0000;

thread_local! {
    static ANCHORS: std::cell::RefCell<Vec<Span>> = const { std::cell::RefCell::new(Vec::new()) };
}

/// `span` is derived code's.
pub fn is_synthetic(span: Span) -> bool {
    span.start >= SYNTHETIC
}

/// Forgets the previous compile's spans.
pub fn reset() {
    ANCHORS.with(|a| a.borrow_mut().clear());
}

/// A fresh span that stands for `anchor` (for a derived span, the written one it stands for:
/// code derived from derived code, such as a glyph import `bloomui` adds, still points at
/// the source).
pub fn synthetic(anchor: Span) -> Span {
    ANCHORS.with(|a| {
        let mut a = a.borrow_mut();
        let anchor = if anchor.start >= SYNTHETIC {
            a.get((anchor.start - SYNTHETIC) as usize).copied().unwrap_or(Span::new(0, 0))
        } else {
            anchor
        };
        a.push(anchor);
        let at = SYNTHETIC + a.len() as u32 - 1;
        Span::new(at, at)
    })
}

/// A diagnostic in derived code, moved to the type it was derived from.
pub fn anchor(diagnostic: &mut Diagnostic) {
    let original = |span: Span| {
        if span.start < SYNTHETIC {
            return span;
        }
        let anchored = ANCHORS
            .with(|a| a.borrow().get((span.start - SYNTHETIC) as usize).copied().unwrap_or(Span::new(0, 0)));
        // Every anchor is a written span ([`synthetic`]); one that is not is no place.
        if anchored.start >= SYNTHETIC { Span::new(0, 0) } else { anchored }
    };
    diagnostic.span = original(diagnostic.span);
    for label in &mut diagnostic.labels {
        label.span = original(label.span);
    }
}

pub(crate) struct Gen {
    /// The type's name: what derived code's spans stand for.
    pub(crate) span: Span,
    /// Every name the derived code refers to (imported from the standard library or the
    /// module that declares it, as written names are).
    pub(crate) names: BTreeSet<String>,
}

impl Gen {
    pub(crate) fn fresh(&self) -> Span {
        synthetic(self.span)
    }

    pub(crate) fn expr(&self, kind: ExprKind) -> Expr {
        Expr { id: ExprId(NEXT_ID.fetch_add(1, Ordering::Relaxed)), kind, span: self.fresh() }
    }

    pub(crate) fn ident(&self, name: &str) -> Ident {
        Ident { name: name.to_string(), span: self.fresh() }
    }

    pub(crate) fn name(&mut self, name: &str) -> Expr {
        self.names.insert(name.to_string());
        self.expr(ExprKind::Name(name.to_string()))
    }

    pub(crate) fn local(&self, name: &str) -> Expr {
        self.expr(ExprKind::Name(name.to_string()))
    }

    pub(crate) fn str(&self, text: &str) -> Expr {
        self.expr(ExprKind::Str { parts: vec![StrPart::Text(text.to_string())], raw: false })
    }

    pub(crate) fn call(&mut self, callee: Expr, args: Vec<(Option<&str>, Expr)>) -> Expr {
        let args = args
            .into_iter()
            .map(|(label, value)| Arg {
                label: label.map(|l| self.ident(l)),
                spread: false,
                value,
                span: self.fresh(),
            })
            .collect();
        self.expr(ExprKind::Call(Call {
            callee: Box::new(callee),
            args,
            parens: true,
            trailing: None,
            optional: false,
        }))
    }

    pub(crate) fn named_type(&mut self, name: &str, args: Vec<TypeExpr>) -> TypeExpr {
        self.names.insert(name.to_string());
        TypeExpr {
            kind: TypeKind::Named { name: self.ident(name), args, split: Vec::new() },
            span: self.fresh(),
        }
    }

    pub(crate) fn param(&mut self, name: &str, ty: TypeExpr) -> Param {
        Param {
            label: Some(self.ident("_")),
            name: self.ident(name),
            rest: false,
            spread: false,
            whole: None,
            inout: false,
            ty,
            default: None,
            span: self.fresh(),
        }
    }

    /// The `T.decode` / `T.encode` of a named type (`Float` is `Double`).
    pub(crate) fn member(&mut self, ty: &str, member: &str) -> Expr {
        let name = crate::extensions::mangle(crate::extensions::key(ty), member, true);
        self.name(&name)
    }

    /// A named type's static `member` (`ImageMedia.decode`), for a case's struct.
    fn member_of(&mut self, ty: &TypeExpr, member: &str) -> Result<Expr, String> {
        match &ty.kind {
            TypeKind::Named { name, args, .. } if args.is_empty() => Ok(self.member(&name.name, member)),
            _ => Err(written(ty)),
        }
    }

    /// The function that decodes a `ty` (`(JSONValue, String) throws -> T`).
    pub(crate) fn decoder(&mut self, ty: &TypeExpr) -> Result<Expr, String> {
        Ok(match &ty.kind {
            TypeKind::Named { name, args, .. } if args.is_empty() => self.member(&name.name, "decode"),
            TypeKind::List(e) => {
                let inner = self.decoder(e)?;
                let f = self.member("Array", "decoder");
                self.call(f, vec![(None, inner)])
            }
            TypeKind::Optional(e) => {
                let inner = self.decoder(e)?;
                let f = self.member("Optional", "decoder");
                self.call(f, vec![(None, inner)])
            }
            TypeKind::Map(k, v) if is_string(k) => {
                let inner = self.decoder(v)?;
                let f = self.member("Dictionary", "decoder");
                self.call(f, vec![(None, inner)])
            }
            TypeKind::Tuple(items, _) if tuple_arity(items) => {
                let args = self.each(items, Self::decoder)?;
                let f = self.name(&format!("tuple{}Decoder", items.len()));
                self.call(f, args)
            }
            _ => return Err(written(ty)),
        })
    }

    /// `f` of each of a tuple's item types, as arguments.
    fn each(
        &mut self,
        items: &[TypeExpr],
        f: fn(&mut Self, &TypeExpr) -> Result<Expr, String>,
    ) -> Result<Vec<(Option<&'static str>, Expr)>, String> {
        items.iter().map(|t| f(self, t).map(|e| (None, e))).collect()
    }

    /// `value` (a `JSONValue`) decoded as a `ty`, `at` naming it for errors.
    fn decode(&mut self, ty: &TypeExpr, value: Expr, at: &str) -> Result<Expr, String> {
        let at = self.str(at);
        let call = match &ty.kind {
            TypeKind::Named { name, args, .. } if args.is_empty() => {
                let f = self.member(&name.name, "decode");
                self.call(f, vec![(None, value), (None, at)])
            }
            TypeKind::List(e) | TypeKind::Optional(e) => {
                let owner = if matches!(ty.kind, TypeKind::List(_)) { "Array" } else { "Optional" };
                let inner = self.decoder(e)?;
                let f = self.member(owner, "decode");
                self.call(f, vec![(None, value), (None, at), (None, inner)])
            }
            TypeKind::Map(k, v) if is_string(k) => {
                let inner = self.decoder(v)?;
                let f = self.member("Dictionary", "decode");
                self.call(f, vec![(None, value), (None, at), (None, inner)])
            }
            // A JSON array of its items (`[lng, lat]`).
            TypeKind::Tuple(items, _) if tuple_arity(items) => {
                let mut args = vec![(None, value), (None, at)];
                args.extend(self.each(items, Self::decoder)?);
                let f = self.name(&format!("decodeTuple{}", items.len()));
                self.call(f, args)
            }
            _ => return Err(written(ty)),
        };
        Ok(self.expr(ExprKind::Throwing(TryKind::Plain, Box::new(call))))
    }

    /// The function that encodes a `ty` (`(T) -> JSONValue`).
    fn encoder(&mut self, ty: &TypeExpr) -> Result<Expr, String> {
        Ok(match &ty.kind {
            TypeKind::Named { name, args, .. } if args.is_empty() => self.member(&name.name, "encode"),
            TypeKind::List(e) | TypeKind::Optional(e) => {
                let owner = if matches!(ty.kind, TypeKind::List(_)) { "Array" } else { "Optional" };
                let inner = self.encoder(e)?;
                let f = self.member(owner, "encoder");
                self.call(f, vec![(None, inner)])
            }
            TypeKind::Map(k, v) if is_string(k) => {
                let inner = self.encoder(v)?;
                let f = self.member("Dictionary", "encoder");
                self.call(f, vec![(None, inner)])
            }
            TypeKind::Tuple(items, _) if tuple_arity(items) => {
                let args = self.each(items, Self::encoder)?;
                let f = self.name(&format!("tuple{}Encoder", items.len()));
                self.call(f, args)
            }
            _ => return Err(written(ty)),
        })
    }

    /// `value` (a `ty`) as a `JSONValue`.
    fn encode(&mut self, ty: &TypeExpr, value: Expr) -> Result<Expr, String> {
        Ok(match &ty.kind {
            TypeKind::Named { name, args, .. } if args.is_empty() => {
                let f = self.member(&name.name, "encode");
                self.call(f, vec![(None, value)])
            }
            TypeKind::List(e) | TypeKind::Optional(e) => {
                let owner = if matches!(ty.kind, TypeKind::List(_)) { "Array" } else { "Optional" };
                let inner = self.encoder(e)?;
                let f = self.member(owner, "encode");
                self.call(f, vec![(None, value), (None, inner)])
            }
            TypeKind::Map(k, v) if is_string(k) => {
                let inner = self.encoder(v)?;
                let f = self.member("Dictionary", "encode");
                self.call(f, vec![(None, value), (None, inner)])
            }
            TypeKind::Tuple(items, _) if tuple_arity(items) => {
                let mut args = vec![(None, value)];
                args.extend(self.each(items, Self::encoder)?);
                let f = self.name(&format!("encodeTuple{}", items.len()));
                self.call(f, args)
            }
            _ => return Err(written(ty)),
        })
    }

    pub(crate) fn body(&self, value: Expr) -> Block {
        Block { stmts: vec![Stmt { kind: StmtKind::Expr(value), span: self.fresh() }], span: self.fresh() }
    }

    pub(crate) fn func(
        &mut self,
        name: String,
        params: Vec<Param>,
        throws: bool,
        ret: TypeExpr,
        value: Expr,
        visibility: Visibility,
    ) -> Item {
        let span = self.fresh();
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
                throws: throws.then_some(Throws { span, ty: None }),
                ret: Some(ret),
                body: self.body(value),
                span,
            }),
            span,
        }
    }
}

/// A tuple the standard library codes: of 2 to 4 items (`decodeTuple2` …).
fn tuple_arity(items: &[TypeExpr]) -> bool {
    (2..=4).contains(&items.len())
}

pub(crate) fn is_string(ty: &TypeExpr) -> bool {
    matches!(&ty.kind, TypeKind::Named { name, args, .. } if name.name == "String" && args.is_empty())
}

/// A type as an error message writes it.
pub(crate) fn written(ty: &TypeExpr) -> String {
    match &ty.kind {
        TypeKind::Named { name, args, .. } if args.is_empty() => name.name.clone(),
        TypeKind::Named { name, .. } => format!("{}<…>", name.name),
        TypeKind::List(e) => format!("[{}]", written(e)),
        TypeKind::Optional(e) => format!("{}?", written(e)),
        TypeKind::Map(k, v) => format!("[{}: {}]", written(k), written(v)),
        TypeKind::Tuple(items, _) => format!("a tuple of {} (2 to 4 items are coded)", items.len()),
        TypeKind::Fn { .. } => "a function".into(),
        TypeKind::Record(_) => "a record".into(),
        TypeKind::Strings(_) => "a string union".into(),
        TypeKind::Composition(_) => "a protocol composition".into(),
        TypeKind::Error => "?".into(),
    }
}

/// Which of decode and encode `conformances` ask for.
fn derives(conformances: &[TypeExpr]) -> (bool, bool) {
    let mut out = (false, false);
    for c in conformances {
        if let TypeKind::Named { name, .. } = &c.kind {
            match name.name.as_str() {
                "Codable" => out = (true, true),
                "Decodable" => out.0 = true,
                "Encodable" => out.1 = true,
                _ => {}
            }
        }
    }
    out
}

/// `@CodingKey("created_at")` on a member: its JSON key.
fn coding_key(attrs: &[Attr]) -> Option<String> {
    let attr = attrs.iter().find(|a| a.name.name == "CodingKey")?;
    match &attr.args.first()?.value.kind {
        ExprKind::Str { parts, .. } => match parts.as_slice() {
            [StrPart::Text(text)] => Some(text.clone()),
            _ => None,
        },
        _ => None,
    }
}

fn unsupported(span: Span, ty_name: &str, what: String) -> Diagnostic {
    Diagnostic::error("B0830", span, format!("`{ty_name}` cannot derive `Codable`: {what}"))
        .label("no decoder for this")
        .help("give it a `Codable` type, or write `static func decode` and `encode` in an `extension`")
        .spec("44-structs")
}

/// Derives `Codable` for `file`'s types that conform to it, in place. Returns the
/// names the derived code uses (to import as written names are).
pub fn lower(file: &mut File, diagnostics: &mut Vec<Diagnostic>) -> BTreeSet<String> {
    let mut names = BTreeSet::new();
    let mut out = Vec::new();
    for item in std::mem::take(&mut file.items) {
        let mut derived = derive(&item, &mut names, diagnostics);
        derived.extend(crate::model::derive(&item, &mut names, diagnostics));
        // Beside the type: `T.self` is a constant, read after it is declared.
        out.push(item);
        out.extend(derived);
    }
    file.items = out;
    names
}

/// What `item` derives (nothing unless it is a `Codable` struct or enum).
fn derive(item: &Item, names: &mut BTreeSet<String>, diagnostics: &mut Vec<Diagnostic>) -> Vec<Item> {
    match &item.kind {
        ItemKind::Struct(s) => {
            let Some(surface) = &s.surface else { return Vec::new() };
            let (dec, enc) = derives(&surface.conformances);
            // `Validatable` (`validate.rs`): the checks beside the type, and, when it decodes, a
            // decode that reports every issue.
            let validatable = crate::validate::conforms(&surface.conformances);
            if !dec && !enc && !validatable {
                crate::validate::stray(s, surface, diagnostics);
                return Vec::new();
            }
            if !s.generics.is_empty() {
                if validatable {
                    diagnostics.push(crate::validate::unsupported(
                        s.name.span,
                        &s.name.name,
                        "it is generic",
                    ));
                } else {
                    diagnostics.push(unsupported(s.name.span, &s.name.name, "it is generic".into()));
                }
                return Vec::new();
            }
            let mut g = Gen { span: s.name.span, names: BTreeSet::new() };
            let transparent =
                item.modifiers.attrs.iter().any(|a| a.name.name == "Transparent") && s.fields.len() == 1;
            let validated = validatable && dec;
            let derived = if !dec && !enc {
                Ok(Vec::new())
            } else if transparent {
                derive_transparent(&mut g, s, item.visibility, dec, enc, validated)
            } else {
                derive_struct(&mut g, s, surface, item.visibility, dec, enc, validated)
            };
            let derived = derived.map(|mut items| {
                if validatable {
                    items.extend(crate::validate::derive(
                        &mut g,
                        item,
                        s,
                        surface,
                        transparent,
                        dec,
                        diagnostics,
                    ));
                }
                items
            });
            match derived {
                Ok(items) => {
                    names.extend(g.names);
                    items
                }
                Err(what) => {
                    diagnostics.push(unsupported(
                        s.name.span,
                        &s.name.name,
                        format!("no decoder for {what}"),
                    ));
                    Vec::new()
                }
            }
        }
        ItemKind::Enum(e) => {
            let (dec, enc) = derives(&e.conformances);
            if !dec && !enc {
                return Vec::new();
            }
            if !e.generics.is_empty() {
                diagnostics.push(unsupported(e.name.span, &e.name.name, "it is generic".into()));
                return Vec::new();
            }
            let mut g = Gen { span: e.name.span, names: BTreeSet::new() };
            // `@discriminator("type")`: each case its struct's object, the tag beside its fields.
            if let Some(tag) = discriminator(&item.modifiers.attrs) {
                return match derive_discriminated(&mut g, e, &tag, item.visibility, dec, enc) {
                    Ok(items) => {
                        names.extend(g.names);
                        items
                    }
                    // The checker reports a case that holds no single struct (`discriminator_rules`).
                    Err(_) => Vec::new(),
                };
            }
            // With payloads (Swift 5.5's synthesis): each case an object of its name.
            if e.variants.iter().any(|v| !v.payload.is_empty()) {
                return match derive_payload_enum(&mut g, e, item.visibility, dec, enc) {
                    Ok(items) => {
                        names.extend(g.names);
                        items
                    }
                    Err(what) => {
                        diagnostics.push(unsupported(
                            e.name.span,
                            &e.name.name,
                            format!("no decoder for {what}"),
                        ));
                        Vec::new()
                    }
                };
            }
            let unknown = unknown_case(&item.modifiers.attrs);
            let items = derive_enum(&mut g, e, item.visibility, dec, enc, unknown.as_deref());
            names.extend(g.names);
            items
        }
        _ => Vec::new(),
    }
}

fn derive_struct(
    g: &mut Gen,
    s: &StructDecl,
    surface: &TypeBody,
    visibility: Visibility,
    dec: bool,
    enc: bool,
    validated: bool,
) -> Result<Vec<Item>, String> {
    let ty = s.name.name.clone();
    let self_ty = g.named_type(&ty, Vec::new());
    let json = g.named_type("JSONValue", Vec::new());
    let string = g.named_type("String", Vec::new());
    let member_of = |field: &Field| {
        surface
            .members
            .iter()
            .find(|m| matches!(&m.kind, TypeMemberKind::Stored { name, .. } if name.name == field.name.name))
    };
    let key_of = |field: &Field| {
        member_of(field)
            .and_then(|m| coding_key(&m.modifiers.attrs))
            .unwrap_or_else(|| field.name.name.clone())
    };
    // A fixed `let` (`let paid = false`, `FieldDef::fixed`): the init leaves it out, so decoding
    // does not read it (nor check it); encoding writes it. Derived before checking, from the
    // tree: this must stay in step with `FieldDef::fixed` (`check::is_fixed_literal` on a `let`),
    // which `fixed_lets.rs`'s `var` and interpolated cases hold it to.
    let fixed = |field: &Field| {
        field.default.as_ref().is_some_and(crate::check::is_fixed_literal)
            && surface.members.iter().any(|m| {
                matches!(&m.kind, TypeMemberKind::Stored { mutable: false, name, .. } if name.name == field.name.name)
                    && !m.modifiers.is_static
            })
    };
    // `@rest let extra: [String: JSONValue]`: the object's keys that no other field is coded as
    // (the checker holds it to one `let` of that type, B0832).
    let is_rest = |field: &Field| {
        surface.members.iter().any(|m| {
            matches!(&m.kind, TypeMemberKind::Stored { name, .. } if name.name == field.name.name)
                && m.modifiers.attrs.iter().any(|a| a.name.name == "rest")
        })
    };
    let rest = s.fields.iter().find(|f| is_rest(f));
    let named: Vec<String> = s.fields.iter().filter(|f| !is_rest(f)).map(key_of).collect();
    // `@jsNull`: `none` is the wire's `null` (`Optional.encodeNull`), not left out.
    let null_of = |field: &Field| {
        matches!(field.ty.kind, TypeKind::Optional(_))
            && member_of(field).is_some_and(|m| m.modifiers.attrs.iter().any(|a| a.name.name == "jsNull"))
    };
    let lenient = |field: &Field| {
        member_of(field).is_some_and(|m| m.modifiers.attrs.iter().any(|a| a.name.name == "Lenient"))
    };
    let mut items = Vec::new();
    // A `Validatable` type's decode is `validate.rs`'s: it reads every field and reports them all.
    if dec && !validated {
        let mut args = Vec::new();
        for field in s.fields.iter().filter(|f| !fixed(f)) {
            if rest.is_some_and(|r| r.name.name == field.name.name) {
                let f = g.name("jsonRest");
                let keys = named.iter().map(|k| g.str(k)).collect();
                let (v, list, a) = (g.local("value"), g.expr(ExprKind::List(keys)), g.local("at"));
                let call = g.call(f, vec![(None, v), (None, list), (None, a)]);
                args.push((
                    field.name.name.clone(),
                    g.expr(ExprKind::Throwing(TryKind::Plain, Box::new(call))),
                ));
                continue;
            }
            let key = key_of(field);
            let at = format!("{ty}.{}", field.name.name);
            let value = {
                let f = g.name("jsonField");
                let (v, k, a) = (g.local("value"), g.str(&key), g.local("at"));
                let call = g.call(f, vec![(None, v), (None, k), (None, a)]);
                g.expr(ExprKind::Throwing(TryKind::Plain, Box::new(call)))
            };
            let decoded = match (&field.default, &field.ty.kind) {
                // `@Lenient [T]`: the items that decode.
                (_, TypeKind::List(element)) if lenient(field) => {
                    let inner = g.decoder(element)?;
                    let f = g.member("Array", "decodeLenient");
                    let at = g.str(&at);
                    g.call(f, vec![(None, value), (None, at), (None, inner)])
                }
                // `@Lenient T?`: `none` where it does not read.
                (_, TypeKind::Optional(inner)) if lenient(field) => {
                    let decoded = g.decode(inner, value, &at)?;
                    let ExprKind::Throwing(_, call) = decoded.kind else { return Err(written(&field.ty)) };
                    g.expr(ExprKind::Throwing(TryKind::Optional, call))
                }
                // `@Lenient T = d`: the default where it does not read.
                (Some(default), _) if lenient(field) => {
                    let decoded = g.decode(&field.ty, value, &at)?;
                    let ExprKind::Throwing(_, call) = decoded.kind else { return Err(written(&field.ty)) };
                    let tried = g.expr(ExprKind::Throwing(TryKind::Optional, call));
                    g.expr(ExprKind::Binary(BinaryOp::Default, Box::new(tried), Box::new(default.clone())))
                }
                // Absent: the default.
                (Some(default), _) if !matches!(field.ty.kind, TypeKind::Optional(_)) => {
                    let optional =
                        TypeExpr { kind: TypeKind::Optional(Box::new(field.ty.clone())), span: g.fresh() };
                    let decoded = g.decode(&optional, value, &at)?;
                    g.expr(ExprKind::Binary(BinaryOp::Default, Box::new(decoded), Box::new(default.clone())))
                }
                _ => g.decode(&field.ty, value, &at)?,
            };
            args.push((field.name.name.clone(), decoded));
        }
        let ctor = g.name(&ty);
        let args = args.iter().map(|(n, e)| (Some(n.as_str()), e.clone())).collect();
        let value = g.call(ctor, args);
        let params = vec![g.param("value", json.clone()), g.param("at", string.clone())];
        let name = crate::extensions::mangle(&ty, "decode", true);
        items.push(g.func(name, params, true, self_ty.clone(), value, visibility));
    }
    if enc {
        let mut entries = Vec::new();
        for field in s.fields.iter().filter(|f| !is_rest(f)) {
            let key = g.str(&key_of(field));
            let read = {
                let base = g.local("value");
                g.expr(ExprKind::Field(Box::new(base), g.ident(&field.name.name)))
            };
            let encoded = match &field.ty.kind {
                TypeKind::Optional(inner) if null_of(field) => {
                    // Its TS value is `T | null`: read as Bloom's `none` (`?? undefined`), which
                    // the coders take.
                    let none = g.expr(ExprKind::None);
                    let read = g.expr(ExprKind::Binary(BinaryOp::Default, Box::new(read), Box::new(none)));
                    let inner = g.encoder(inner)?;
                    let f = g.member("Optional", "encodeNull");
                    g.call(f, vec![(None, read), (None, inner)])
                }
                _ => g.encode(&field.ty, read)?,
            };
            entries.push((key, encoded));
        }
        let map = g.expr(ExprKind::Map(entries));
        let value = match rest {
            // The named fields, then the other keys (never over a named one, even one left out).
            Some(rest) => {
                let f = g.name("jsonObjectWithRest");
                let read = {
                    let base = g.local("value");
                    g.expr(ExprKind::Field(Box::new(base), g.ident(&rest.name.name)))
                };
                let keys = named.iter().map(|k| g.str(k)).collect();
                let list = g.expr(ExprKind::List(keys));
                g.call(f, vec![(None, map), (None, read), (None, list)])
            }
            None => {
                let f = g.name("jsonObject");
                g.call(f, vec![(None, map)])
            }
        };
        let params = vec![g.param("value", self_ty.clone())];
        let name = crate::extensions::mangle(&ty, "encode", true);
        items.push(g.func(name, params, false, json.clone(), value, visibility));
    }
    if dec && enc {
        items.push(codec(g, &ty, visibility));
    }
    Ok(items)
}

/// A `@Transparent` struct's codec is its field's: `UserID(raw: "u1")` is the JSON `"u1"`, as a
/// Swift `RawRepresentable` with a single value container.
fn derive_transparent(
    g: &mut Gen,
    s: &StructDecl,
    visibility: Visibility,
    dec: bool,
    enc: bool,
    validated: bool,
) -> Result<Vec<Item>, String> {
    let ty = s.name.name.clone();
    let field = &s.fields[0];
    let self_ty = g.named_type(&ty, Vec::new());
    let json = g.named_type("JSONValue", Vec::new());
    let string = g.named_type("String", Vec::new());
    let mut items = Vec::new();
    if dec && !validated {
        let value = g.local("value");
        let decoded = g.decode(&field.ty, value, &ty)?;
        let ctor = g.name(&ty);
        let value = g.call(ctor, vec![(Some(field.name.name.as_str()), decoded)]);
        let params = vec![g.param("value", json.clone()), g.param("at", string)];
        let name = crate::extensions::mangle(&ty, "decode", true);
        items.push(g.func(name, params, true, self_ty.clone(), value, visibility));
    }
    if enc {
        let read = {
            let base = g.local("value");
            g.expr(ExprKind::Field(Box::new(base), g.ident(&field.name.name)))
        };
        let value = g.encode(&field.ty, read)?;
        let params = vec![g.param("value", self_ty)];
        let name = crate::extensions::mangle(&ty, "encode", true);
        items.push(g.func(name, params, false, json, value, visibility));
    }
    if dec && enc {
        items.push(codec(g, &ty, visibility));
    }
    Ok(items)
}

/// `@unknownCase(other)` on an enum: the case an unlisted raw value decodes to.
pub(crate) fn unknown_case(attrs: &[Attr]) -> Option<String> {
    let attr = attrs.iter().find(|a| a.name.name == "unknownCase")?;
    match &attr.args.first()?.value.kind {
        ExprKind::Name(name) => Some(name.clone()),
        ExprKind::ImplicitMember(name) => Some(name.name.clone()),
        _ => None,
    }
}

/// `unknown`: the `@unknownCase` (checked by `Checker::unknown_case_rules`): an unlisted string
/// decodes to it, and encoding it throws an `EncodingError` (it has no raw value of its own).
fn derive_enum(
    g: &mut Gen,
    e: &EnumDecl,
    visibility: Visibility,
    dec: bool,
    enc: bool,
    unknown: Option<&str>,
) -> Vec<Item> {
    let ty = e.name.name.clone();
    let self_ty = g.named_type(&ty, Vec::new());
    let json = g.named_type("JSONValue", Vec::new());
    let string = g.named_type("String", Vec::new());
    let mut items = Vec::new();
    if dec {
        let cases: Vec<Expr> = e
            .variants
            .iter()
            .map(|v| {
                let base = g.name(&ty);
                g.expr(ExprKind::Field(Box::new(base), g.ident(&v.name.name)))
            })
            .collect();
        let names: Vec<String> = e.variants.iter().map(|v| format!("\"{}\"", v.name.name)).collect();
        let expected = g.str(&format!("one of {}", names.join(", ")));
        let list = g.expr(ExprKind::List(cases));
        let (v, a) = (g.local("value"), g.local("at"));
        let call = match unknown {
            Some(case) => {
                let f = g.name("decodeCaseOr");
                let other = {
                    let base = g.name(&ty);
                    g.expr(ExprKind::Field(Box::new(base), g.ident(case)))
                };
                let owner = g.str(&ty);
                g.call(
                    f,
                    vec![(None, v), (None, a), (None, list), (None, expected), (None, other), (None, owner)],
                )
            }
            None => {
                let f = g.name("decodeCase");
                g.call(f, vec![(None, v), (None, a), (None, list), (None, expected)])
            }
        };
        let value = g.expr(ExprKind::Throwing(TryKind::Plain, Box::new(call)));
        let params = vec![g.param("value", json.clone()), g.param("at", string.clone())];
        items.push(g.func(
            crate::extensions::mangle(&ty, "decode", true),
            params,
            true,
            self_ty.clone(),
            value,
            visibility,
        ));
    }
    if enc {
        let f = g.name("encodeCase");
        let v = g.local("value");
        let mut value = g.call(f, vec![(None, v)]);
        // `switch value { case .other: encodingFailure(…) default: encodeCase(value) }`.
        if let Some(case) = unknown {
            let failure = {
                let f = g.name("encodingFailure");
                let (at, reason) = (
                    g.str(&ty),
                    g.str(&format!("`.{case}` is the unknown case, with no value of its own to encode")),
                );
                g.call(f, vec![(None, at), (None, reason)])
            };
            let (span, other) = (g.fresh(), g.fresh());
            let arms = vec![
                Arm {
                    pattern: Pattern {
                        kind: PatternKind::Case { ty: None, name: g.ident(case), args: None },
                        span,
                    },
                    guard: None,
                    body: ArmBody::Expr(failure),
                    span,
                },
                Arm {
                    pattern: Pattern { kind: PatternKind::Wildcard, span: other },
                    guard: None,
                    body: ArmBody::Expr(value),
                    span: other,
                },
            ];
            let scrutinee = g.local("value");
            value = g.expr(ExprKind::Match(MatchExpr { scrutinee: Box::new(scrutinee), arms, switch: true }));
        }
        let params = vec![g.param("value", self_ty.clone())];
        items.push(g.func(
            crate::extensions::mangle(&ty, "encode", true),
            params,
            false,
            json,
            value,
            visibility,
        ));
    }
    if dec && enc {
        items.push(codec(g, &ty, visibility));
    }
    items
}

/// An enum with payloads, coded as Swift 5.5 synthesizes it: a case is an object of its name,
/// holding its payloads by their labels (`_0`, `_1`, … for an unlabelled one) —
/// `{"circle": {"radius": 1}}`, `{"none": {}}`.
fn derive_payload_enum(
    g: &mut Gen,
    e: &EnumDecl,
    visibility: Visibility,
    dec: bool,
    enc: bool,
) -> Result<Vec<Item>, String> {
    let ty = e.name.name.clone();
    let self_ty = g.named_type(&ty, Vec::new());
    let json = g.named_type("JSONValue", Vec::new());
    let string = g.named_type("String", Vec::new());
    let key_of = |index: usize, payload: &Payload| {
        payload.name.as_ref().map_or(format!("_{index}"), |n| n.name.clone())
    };
    let read = |g: &mut Gen, object: Expr, key: &str| {
        let f = g.name("jsonField");
        let (k, a) = (g.str(key), g.local("at"));
        let call = g.call(f, vec![(None, object), (None, k), (None, a)]);
        g.expr(ExprKind::Throwing(TryKind::Plain, Box::new(call)))
    };
    let mut items = Vec::new();
    if dec {
        let mut arms = Vec::new();
        for variant in &e.variants {
            let case = variant.name.name.clone();
            let ctor = {
                let base = g.name(&ty);
                g.expr(ExprKind::Field(Box::new(base), g.ident(&case)))
            };
            let body = if variant.payload.is_empty() {
                ctor
            } else {
                let mut args = Vec::new();
                for (index, payload) in variant.payload.iter().enumerate() {
                    let key = key_of(index, payload);
                    let value = g.local("value");
                    let inner = read(g, value, &case);
                    let field = read(g, inner, &key);
                    let decoded = g.decode(&payload.ty, field, &format!("{ty}.{case}.{key}"))?;
                    args.push((payload.name.as_ref().map(|n| n.name.clone()), decoded));
                }
                let args = args.iter().map(|(n, e)| (n.as_deref(), e.clone())).collect();
                g.call(ctor, args)
            };
            let span = g.fresh();
            arms.push(Arm {
                pattern: Pattern { kind: PatternKind::Literal(Box::new(g.str(&case))), span },
                guard: None,
                body: ArmBody::Expr(body),
                span,
            });
        }
        let names: Vec<String> = e.variants.iter().map(|v| format!("\"{}\"", v.name.name)).collect();
        let failure = {
            let f = g.name("decodingFailure");
            let (v, a, expected) =
                (g.local("value"), g.local("at"), g.str(&format!("one of {}", names.join(", "))));
            g.call(f, vec![(None, v), (None, a), (None, expected)])
        };
        let span = g.fresh();
        arms.push(Arm {
            pattern: Pattern { kind: PatternKind::Wildcard, span },
            guard: None,
            body: ArmBody::Expr(failure),
            span,
        });
        let key = {
            let f = g.name("jsonCaseKey");
            let (v, a) = (g.local("value"), g.local("at"));
            let call = g.call(f, vec![(None, v), (None, a)]);
            g.expr(ExprKind::Throwing(TryKind::Plain, Box::new(call)))
        };
        let value = g.expr(ExprKind::Match(MatchExpr { scrutinee: Box::new(key), arms, switch: true }));
        let params = vec![g.param("value", json.clone()), g.param("at", string.clone())];
        items.push(g.func(
            crate::extensions::mangle(&ty, "decode", true),
            params,
            true,
            self_ty.clone(),
            value,
            visibility,
        ));
    }
    if enc {
        let mut arms = Vec::new();
        for variant in &e.variants {
            let case = variant.name.name.clone();
            let span = g.fresh();
            let binds: Vec<Pattern> = (0..variant.payload.len())
                .map(|i| Pattern { kind: PatternKind::Bind(g.ident(&format!("p{i}"))), span: g.fresh() })
                .collect();
            let mut entries = Vec::new();
            for (index, payload) in variant.payload.iter().enumerate() {
                let key = g.str(&key_of(index, payload));
                let value = g.local(&format!("p{index}"));
                entries.push((key, g.encode(&payload.ty, value)?));
            }
            let inner = {
                let f = g.name("jsonObject");
                let map = g.expr(ExprKind::Map(entries));
                g.call(f, vec![(None, map)])
            };
            let outer = {
                let f = g.name("jsonObject");
                let map = g.expr(ExprKind::Map(vec![(g.str(&case), inner)]));
                g.call(f, vec![(None, map)])
            };
            arms.push(Arm {
                pattern: Pattern {
                    kind: PatternKind::Case {
                        ty: None,
                        name: g.ident(&case),
                        args: (!binds.is_empty()).then_some(binds),
                    },
                    span,
                },
                guard: None,
                body: ArmBody::Expr(outer),
                span,
            });
        }
        let scrutinee = g.local("value");
        let value = g.expr(ExprKind::Match(MatchExpr { scrutinee: Box::new(scrutinee), arms, switch: true }));
        let params = vec![g.param("value", self_ty.clone())];
        items.push(g.func(
            crate::extensions::mangle(&ty, "encode", true),
            params,
            false,
            json,
            value,
            visibility,
        ));
    }
    if dec && enc {
        items.push(codec(g, &ty, visibility));
    }
    Ok(items)
}

/// `@discriminator("type")`'s tag field.
fn discriminator(attrs: &[Attr]) -> Option<String> {
    let attr = attrs.iter().find(|a| a.name.name == "discriminator")?;
    match &attr.args.first()?.value.kind {
        ExprKind::Str { parts, .. } => match parts.as_slice() {
            [StrPart::Text(text)] => Some(text.clone()),
            _ => None,
        },
        _ => None,
    }
}

/// A `@discriminator("type")` enum, flat on the wire: a case is its struct's object with the tag
/// beside its fields, `{"type": "image", "url": …}`. Decoding reads the tag, then that case's
/// struct from the same object; encoding writes the struct's fields and the tag.
fn derive_discriminated(
    g: &mut Gen,
    e: &EnumDecl,
    tag: &str,
    visibility: Visibility,
    dec: bool,
    enc: bool,
) -> Result<Vec<Item>, String> {
    let ty = e.name.name.clone();
    let self_ty = g.named_type(&ty, Vec::new());
    let json = g.named_type("JSONValue", Vec::new());
    let string = g.named_type("String", Vec::new());
    let payload_of = |variant: &Variant| match variant.payload.as_slice() {
        [one] if one.name.is_none() => Ok(one.ty.clone()),
        _ => Err(format!("case `{}`", variant.name.name)),
    };
    let mut items = Vec::new();
    if dec {
        let mut arms = Vec::new();
        for variant in &e.variants {
            let case = variant.name.name.clone();
            let payload = payload_of(variant)?;
            let ctor = {
                let base = g.name(&ty);
                g.expr(ExprKind::Field(Box::new(base), g.ident(&case)))
            };
            let value = g.local("value");
            // The struct from the same object, where its errors name the enum's place.
            let decoded = {
                let at = g.local("at");
                let f = g.member_of(&payload, "decode")?;
                let call = g.call(f, vec![(None, value), (None, at)]);
                g.expr(ExprKind::Throwing(TryKind::Plain, Box::new(call)))
            };
            let body = g.call(ctor, vec![(None, decoded)]);
            let span = g.fresh();
            arms.push(Arm {
                pattern: Pattern { kind: PatternKind::Literal(Box::new(g.str(&case))), span },
                guard: None,
                body: ArmBody::Expr(body),
                span,
            });
        }
        let names: Vec<String> = e.variants.iter().map(|v| format!("\"{}\"", v.name.name)).collect();
        let failure = {
            let f = g.name("decodingFailure");
            let (v, a) = (g.local("value"), g.local("at"));
            let expected = g.str(&format!("a \"{tag}\" of {}", names.join(", ")));
            g.call(f, vec![(None, v), (None, a), (None, expected)])
        };
        let span = g.fresh();
        arms.push(Arm {
            pattern: Pattern { kind: PatternKind::Wildcard, span },
            guard: None,
            body: ArmBody::Expr(failure),
            span,
        });
        // `try String.decode(try jsonField(value, "type", at), "<Enum>.type")`.
        let key = {
            let field = {
                let f = g.name("jsonField");
                let (v, k, a) = (g.local("value"), g.str(tag), g.local("at"));
                let call = g.call(f, vec![(None, v), (None, k), (None, a)]);
                g.expr(ExprKind::Throwing(TryKind::Plain, Box::new(call)))
            };
            let string_ty = g.named_type("String", Vec::new());
            g.decode(&string_ty, field, &format!("{ty}.{tag}"))?
        };
        let value = g.expr(ExprKind::Match(MatchExpr { scrutinee: Box::new(key), arms, switch: true }));
        let params = vec![g.param("value", json.clone()), g.param("at", string.clone())];
        items.push(g.func(
            crate::extensions::mangle(&ty, "decode", true),
            params,
            true,
            self_ty.clone(),
            value,
            visibility,
        ));
    }
    if enc {
        let mut arms = Vec::new();
        for variant in &e.variants {
            let case = variant.name.name.clone();
            let payload = payload_of(variant)?;
            let span = g.fresh();
            let bind = Pattern { kind: PatternKind::Bind(g.ident("p0")), span: g.fresh() };
            let encoded = {
                let p0 = g.local("p0");
                g.encode(&payload, p0)?
            };
            let tagged = {
                let f = g.name("jsonTagged");
                let (k, c) = (g.str(tag), g.str(&case));
                g.call(f, vec![(None, encoded), (None, k), (None, c)])
            };
            arms.push(Arm {
                pattern: Pattern {
                    kind: PatternKind::Case { ty: None, name: g.ident(&case), args: Some(vec![bind]) },
                    span,
                },
                guard: None,
                body: ArmBody::Expr(tagged),
                span,
            });
        }
        let scrutinee = g.local("value");
        let value = g.expr(ExprKind::Match(MatchExpr { scrutinee: Box::new(scrutinee), arms, switch: true }));
        let params = vec![g.param("value", self_ty.clone())];
        items.push(g.func(
            crate::extensions::mangle(&ty, "encode", true),
            params,
            false,
            json,
            value,
            visibility,
        ));
    }
    if dec && enc {
        items.push(codec(g, &ty, visibility));
    }
    Ok(items)
}

/// `static let self: Codec<T> = Codec(decode: T.decode, encode: T.encode)`: what `T.self` is.
fn codec(g: &mut Gen, ty: &str, visibility: Visibility) -> Item {
    let self_ty = g.named_type(ty, Vec::new());
    let codec_ty = g.named_type("Codec", vec![self_ty]);
    let decode = g.name(&crate::extensions::mangle(ty, "decode", true));
    let encode = g.name(&crate::extensions::mangle(ty, "encode", true));
    let ctor = g.name("Codec");
    let value = g.call(ctor, vec![(Some("decode"), decode), (Some("encode"), encode)]);
    let span = g.fresh();
    Item {
        visibility,
        modifiers: Modifiers::default(),
        kind: ItemKind::Const(ConstDecl {
            mutable: false,
            name: Ident { name: crate::extensions::mangle(ty, "self", true), span },
            ty: Some(codec_ty),
            value,
            span,
        }),
        span,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_span_derived_from_a_derived_one_anchors_at_the_source() {
        reset();
        let written = Span::new(4, 9);
        let derived = synthetic(synthetic(written));
        let mut diagnostic = Diagnostic::error("B0217", derived, "twice");
        anchor(&mut diagnostic);
        assert_eq!(diagnostic.span, written);
        // A span past the source is shown at its start, never a panic.
        let mut lost = Diagnostic::error("B0217", Span::new(SYNTHETIC + 99, SYNTHETIC + 99), "twice");
        lost.render("let a = 1\n", "a.bloom");
        assert!(lost.rendered.contains("a.bloom:1:1"), "{}", lost.rendered);
    }
}
