//! Bloom's types (spec section 4) and the definitions they name.

use std::fmt::{self, Write};
use std::rc::Rc;

use crate::ast::ExprId;

pub type DefId = usize;

#[derive(Debug, Clone, PartialEq)]
pub enum Ty {
    Int,
    Float,
    Bool,
    Str,
    Unit,
    /// What does not return (`return`, a panic): fits anywhere.
    Never,
    /// JavaScript's `Error`, the error of a rejected TS promise.
    JsError,
    /// The standard library's `Date` (Swift's): a JS `Date`, which it is at runtime and in TS, in
    /// both directions, as Swift's `Date` bridges to `NSDate`.
    Date,
    List(Box<Ty>),
    /// `[String: V]`: a JS object (a `Record`).
    Map(Box<Ty>),
    /// `[K: V]` with a key other than `String` (Swift's `Dictionary<K: Hashable, V>`): a JS `Map`
    /// (`Int`, `Bool` and fieldless-enum keys), or the runtime's `KeyedMap` (a `Map` keyed by a
    /// structural hash: `Double`, struct, payload-enum and generic keys).
    Dict(Box<Ty>, Box<Ty>),
    /// `Map<K, V>`: a JS `Map`, keyed by any value.
    JsMap(Box<Ty>, Box<Ty>),
    /// `Set<T>`: a JS `Set`.
    Set(Box<Ty>),
    /// `Range<Bound>` (`a..<b`), or `ClosedRange<Bound>` (`a...b`) when the flag is `true`
    /// (Swift's): a `{ lowerBound, upperBound }` object at run time, built only where a range is a
    /// value (a `for` over `a..<b` counts, and `(a..<b).map` builds its one array). With `Int`
    /// bounds a range is a `Collection` of them.
    Range(Box<Ty>, bool),
    /// `(Int, String)`, or with labels (Swift's `(key: K, value: V)`): `t.key` is `t.0`.
    Tuple(Vec<Ty>, Labels),
    Option(Box<Ty>),
    Result(Box<Ty>, Box<Ty>),
    /// A struct, enum or class, with its type arguments.
    Adt(DefId, Vec<Ty>),
    /// `any P` (2.0): a value of a type conforming to the protocol `P`, with its witness.
    Any(DefId),
    /// `Partial<S>`: the struct with every field optional.
    Partial(Box<Ty>),
    Fn(Rc<FnTy>),
    /// Calling a Bloom `async fn`: awaiting it gives the result.
    Async(Box<Ty>),
    /// A TS promise: awaiting it gives `Result<T, Error>`.
    Promise(Box<Ty>),
    /// A UI value; the node kind when known.
    View(Option<&'static str>),
    Binding(Box<Ty>),
    /// `KeyPath<S, V>`: a field of the struct `S` whose type is `V` (at runtime, its name).
    /// `WritableKeyPath<S, V>` when the third is `true` (a stored `var`): Swift's subtype, which
    /// fits where a `KeyPath` is expected and also writes, `x[keyPath: k] = v`.
    KeyPath(Box<Ty>, Box<Ty>, bool),
    /// A closed set of strings: a token set of the spec, or a TS literal union.
    Strings(Rc<StrSet>),
    /// A TS value Bloom could not type: its TS type's text.
    Foreign(Rc<str>),
    /// A type parameter of the definition being checked.
    Param(u32, Rc<str>),
    /// An inference variable.
    Var(u32),
    /// After an error: fits anything, reports nothing more.
    Unknown,
}

/// A tuple's element labels (`(key: K, value: V)`), each element's or none. They name the elements
/// and no more: a labelled tuple and an unlabelled one of the same types are the same type, so they
/// convert both ways (Swift's), and equality ignores them.
#[derive(Debug, Clone, Default)]
pub struct Labels(pub Option<Rc<[Rc<str>]>>);

impl PartialEq for Labels {
    fn eq(&self, _: &Self) -> bool {
        true
    }
}

impl Labels {
    pub const NONE: Labels = Labels(None);

    pub fn of(names: &[&str]) -> Labels {
        Labels(Some(names.iter().map(|n| Rc::from(*n)).collect()))
    }

    /// The element `name` labels.
    pub fn index(&self, name: &str) -> Option<usize> {
        self.0.as_ref()?.iter().position(|l| &**l == name)
    }

    pub fn is_some(&self) -> bool {
        self.0.is_some()
    }
}

impl Ty {
    /// An unlabelled tuple.
    pub fn tuple(items: Vec<Ty>) -> Ty {
        Ty::Tuple(items, Labels::NONE)
    }

    /// A dictionary's element (Swift's `(key: Key, value: Value)`).
    pub fn entry(key: Ty, value: Ty) -> Ty {
        Ty::Tuple(vec![key, value], Labels::of(&["key", "value"]))
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct FnTy {
    pub params: Vec<ParamTy>,
    pub ret: Ty,
    pub is_async: bool,
    /// How many type parameters it is generic over (`Ty::Param(0..n)`).
    pub generics: u32,
    /// A TS function: named arguments form one options object, passed last.
    pub ts: bool,
    /// A `@jsOptions` Bloom function: called with labels in Bloom, and in TS with one object of
    /// them (`f({ tab, isWeb })`), a defaulted parameter an optional field. Natively it is a
    /// function of labelled parameters.
    pub options: bool,
    /// `throws` (2.0): a call of it is written `try`.
    pub throws: bool,
    /// Its constrained type parameters that take a witness (2.0): each one's type
    /// (`Ty::Param`, then what a call instantiates it with) and its protocol's name
    /// (`Equatable`, `Codable`, or a protocol of a `.bloom` module).
    pub bounds: Vec<(Ty, Rc<str>)>,
    /// Its type parameters bounded by a shape (`<T: ProfileGridEntry>`, a struct, a record type
    /// or a TS interface): each one's type (`Ty::Param`, then what a call instantiates it with)
    /// and the shape it has. Structural, so a call passes nothing for them.
    pub shapes: Vec<(Ty, Ty)>,
    /// A TS function whose result is typed `T | null` (no `undefined`): a Bloom closure or
    /// function given for it returns `none` as `null`.
    pub ret_null: bool,
}

#[derive(Debug, Clone, PartialEq)]
pub struct ParamTy {
    /// A `func`'s labelled parameter: a call names it (`move(to: 1)`), never by position.
    pub labelled: bool,
    /// A `func`'s `_ name` parameter: called by position only (its name is the body's).
    pub positional: bool,
    pub name: Option<String>,
    pub ty: Ty,
    /// Has a default (Bloom) or is optional (TS `?`).
    pub optional: bool,
    /// A TS rest parameter (`...args: T[]`): takes any number of `T`.
    pub rest: bool,
    /// Swift's `inout`: the argument is a place (`&x`), written back when the call returns.
    pub inout: bool,
    /// `none` crosses as `null`: a TS parameter typed `T | null` (no `undefined`, not optional), or a Bloom
    /// function's optional parameter with a default other than `none`, whose `undefined` is the argument
    /// left out (it takes the default) and whose `null` is an explicit `none`.
    pub null: bool,
}

#[derive(Debug, PartialEq)]
pub struct StrSet {
    /// `space`, `color`, or the TS alias's name.
    pub name: String,
    pub values: Vec<String>,
    /// A token set of the spec (a colour may carry an opacity, `primary/10`).
    pub token: bool,
}

#[derive(Debug, Clone, PartialEq)]
pub enum Origin {
    /// Declared in the file being compiled.
    Local,
    /// Declared in another `.bloom` module: the specifier to import it from.
    Bloom { specifier: String },
    /// A record literal's own type (`{ a: Int }`): named in TS by its fields.
    Record,
    /// Declared in TS: how to name its type in the emitted TS (an imported
    /// name, or a path from one: `ReturnType<typeof useX>["value"]`).
    Ts { path: String },
}

/// A field's default, as construction inlines it.
#[derive(Debug, Clone, PartialEq)]
pub enum FieldDefault {
    None,
    /// An expression of the file being compiled.
    Expr(ExprId),
    /// A literal from another module, as TS text.
    Literal(String),
    /// Another file's default that is no literal (`warningLabels: WarningLabels = WarningLabels()`):
    /// that file exports it as a function ([`default_fn`]), which construction calls. `owner` is
    /// the struct's name, as that file declares it.
    Foreign {
        owner: String,
        field: String,
    },
    /// A TS optional property: absent is `undefined`.
    Undefined,
}

/// The function a struct's file exports for a field's default that is no literal
/// (`FeedPost$$default$warningLabels`): another file's construction calls it, since only the
/// declaring file can evaluate the default (its private names, its imports).
pub fn default_fn(owner: &str, field: &str) -> String {
    format!("{}$$default${field}", crate::nested::js(owner))
}

#[derive(Debug, Clone, PartialEq)]
pub struct FieldDef {
    pub name: String,
    pub ty: Ty,
    pub default: FieldDefault,
    /// A `var` (Swift's stored `var`): written in a `var` copy, and named by a
    /// `WritableKeyPath`. A struct's `let` is set once, when the struct is made (Kotlin's `val`).
    /// A TS object type's and a record's fields are `var`s.
    pub mutable: bool,
    /// A TS field typed `T | null` (no `undefined`, not optional): `none` crosses as `null`.
    pub null: bool,
    /// The field may hold JS's `null`: a TS field whose type admits it (`x?: T | null`, `x: T |
    /// null`), or a `@jsNull` one. A TS value passes through as a struct only where each such field
    /// is `@jsNull` there too (`emit::ts_passes`); else the copy reads its `null` as `none`.
    pub nullable: bool,
    /// `@rest let extra: [String: JSONValue]`: the object's other keys. On TS they are the
    /// object's own (`{ …named } & { readonly [key: string]: unknown }`), so a read of the field
    /// is the object less its named keys, and a construction spreads it under them.
    pub rest: bool,
}

impl FieldDef {
    /// A struct's `let` whose default is a `Bool`, `String` or number literal (`let paid = false`):
    /// fixed, as Swift's memberwise init leaves such a `let` out. Its value as TS text, which is
    /// also its TS type (`readonly paid: false`).
    pub fn fixed(&self) -> Option<&str> {
        match &self.default {
            FieldDefault::Literal(text)
                if !self.mutable
                    && text != "undefined"
                    && matches!(self.ty, Ty::Bool | Ty::Str | Ty::Int | Ty::Float) =>
            {
                Some(text)
            }
            _ => None,
        }
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct VariantDef {
    pub name: String,
    /// Named payloads keep their names in the representation; positional ones are `_0`, `_1`.
    pub payload: Vec<(Option<String>, Ty)>,
    /// An `enum Tab: String`'s (or `: Int`'s) raw value (Swift's): written, or the case's name
    /// (`String`), or the one before it plus one (`Int`, from 0). In TS the case is its raw value.
    pub raw: Option<RawValue>,
    /// `@unknownCase(other)`'s case: what an unlisted raw value decodes to. Not in the TS union
    /// (TS's contracts list the known values), nor in `allCases` on either backend.
    pub unknown: bool,
}

/// A raw-value enum's case's value (`VariantDef::raw`).
#[derive(Debug, Clone, PartialEq)]
pub enum RawValue {
    Str(String),
    Int(i64),
}

impl VariantDef {
    pub fn key(&self, index: usize) -> String {
        self.payload[index].0.clone().unwrap_or_else(|| format!("_{index}"))
    }
}

#[derive(Debug, Clone, PartialEq)]
pub enum DefKind {
    /// A struct's fields, or a class's stored properties.
    Struct(Vec<FieldDef>),
    Enum(Vec<VariantDef>),
    /// A protocol's requirements.
    Protocol(Vec<RequirementDef>),
}

/// A protocol's requirement: a property (`ty` its type) or a method (`ty` its function type,
/// without `self`).
#[derive(Debug, Clone, PartialEq)]
pub struct RequirementDef {
    pub name: String,
    pub ty: Ty,
    pub method: bool,
    /// `associatedtype Item` (Swift's): a type each conformer gives (`ty`, its default, or
    /// `Unknown`). In the other requirements it is `Ty::Param(assoc_param(k), name)`.
    pub assoc: bool,
}

/// The type parameter the protocol's `k`th associated type is in its requirements: past `Self`.
pub fn assoc_param(k: usize) -> u32 {
    u32::MAX - 1 - k as u32
}

/// Which associated type a protocol's type parameter is (`assoc_param`'s inverse).
pub fn assoc_index(param: u32) -> Option<usize> {
    (u32::MAX - 64..u32::MAX).contains(&param).then(|| (u32::MAX - 1 - param) as usize)
}

/// What a class adds to its fields (2.0).
#[derive(Debug, Clone, PartialEq, Default)]
pub struct ClassDef {
    /// `@Observable`: writes notify the views that read the field.
    pub observable: bool,
    /// Fields only the class's own members assign (`private(set)`, `private`).
    pub sealed: Vec<String>,
    /// `let` fields: assigned in `init` only.
    pub constants: Vec<String>,
    /// `@ObservationIgnored` fields: a write never notifies. A `var` of them that `init` sets from
    /// its parameter of the same name is written again on each render when the instance is a
    /// `@State`'s (`crate::refresh`).
    pub unobserved: Vec<String>,
    /// `actor`: its `var`s are isolated, read from outside with `await` (Swift's).
    pub actor: bool,
    /// `@MainActor` (Swift's global actor): its members run on the main thread, read and called
    /// as they are from code isolated there, and with `await` from anywhere else.
    pub main_actor: bool,
    /// `@jsClass` (a JS interop attribute, as `@jsOptions`): emitted as a JS class whose
    /// prototype has the public members and whose constructor runs `init`.
    pub js_class: bool,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Def {
    pub name: String,
    pub generics: Vec<String>,
    pub kind: DefKind,
    pub origin: Origin,
    /// A class (a reference type): its fields are written in place.
    pub class: Option<ClassDef>,
    /// A TS discriminated union (`{ kind: "a"; … } | { kind: "b"; … }`): its tag field and each
    /// member's type by its tag. The def's own field is the tag, a union of the members' tags;
    /// a `match` on it narrows the value to the member each arm names.
    pub tagged: Option<std::rc::Rc<Tagged>>,
    /// A struct whose own body declares an `init` (Swift's rule): it has no memberwise init, so
    /// `P(x: 1)` is that `init`'s, or an error. An `init` in an extension keeps the memberwise one.
    pub own_init: bool,
    /// Declared `Hashable` (its own body, or an extension): a dictionary's key or a set's
    /// element, hashed structurally as its `==` compares.
    pub hashable: bool,
    /// Declared `Error` (`struct AppError: Error`, Swift's): a value of it is an `Error`, what
    /// `fail(_:)` and a parameter of type `Error` take.
    pub error: bool,
    /// A Bloom enum with payloads, in TS a discriminated union: the tag field (`@jsTag("type")`;
    /// `None` is `kind`). Natively it is a plain enum and this is unused.
    pub js_tag: Option<std::rc::Rc<str>>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Tagged {
    pub tag: String,
    pub members: Vec<(String, Ty)>,
}

impl Def {
    pub fn fields(&self) -> &[FieldDef] {
        match &self.kind {
            DefKind::Struct(fields) => fields,
            DefKind::Enum(_) | DefKind::Protocol(_) => &[],
        }
    }

    pub fn variants(&self) -> &[VariantDef] {
        match &self.kind {
            DefKind::Enum(variants) => variants,
            DefKind::Struct(_) | DefKind::Protocol(_) => &[],
        }
    }

    pub fn requirements(&self) -> &[RequirementDef] {
        match &self.kind {
            DefKind::Protocol(requirements) => requirements,
            _ => &[],
        }
    }

    /// An enum whose every case has no payload: it is a string. A struct is not one.
    pub fn is_fieldless(&self) -> bool {
        matches!(&self.kind, DefKind::Enum(variants) if variants.iter().all(|v| v.payload.is_empty()))
    }
}

/// A TS type built from a `Foreign`'s text (`ReturnType<T>`, `T["k"]`, `T[number]`). An
/// untyped `Foreign` (no text, TS's `unknown`) stays untyped: `ReturnType<>` and `["k"]` are no
/// TS types (Babel: "Type argument list cannot be empty").
pub fn foreign_of(text: &str, f: impl FnOnce(&str) -> String) -> Ty {
    if text.is_empty() { Ty::Foreign("".into()) } else { Ty::Foreign(f(text).into()) }
}

/// The TS type of `@Environment(\.locale)` in a file that doesn't import the standard library's
/// `Localization` (which declares `Locale`): Bloom's `BloomLocale`, `{ readonly identifier: string }`.
pub const BLOOM_LOCALE_TS: &str = "import(\"@oxy.so/bloom-language\").BloomLocale";

/// The type of field `name` of the foreign (TS) type `text`: `text["name"]`, except a field the
/// compiler knows, which keeps its Bloom type (`BloomLocale`'s `identifier` is a `String`, so
/// Kotlin calls `isEmpty()` on it as on any string).
pub fn foreign_field(text: &str, name: &str) -> Ty {
    if text == BLOOM_LOCALE_TS && name == "identifier" {
        return Ty::Str;
    }
    foreign_of(text, |t| format!("{t}[\"{name}\"]"))
}

/// Replaces `Ty::Param(i)` with `args[i]`.
pub fn substitute(ty: &Ty, args: &[Ty]) -> Ty {
    if args.is_empty() {
        return ty.clone();
    }
    map_ty(ty, &mut |ty| match ty {
        Ty::Param(index, _) => args.get(*index as usize).cloned(),
        _ => None,
    })
}

/// Rebuilds `ty` bottom-up, replacing what `f` returns `Some` for.
pub fn map_ty(ty: &Ty, f: &mut impl FnMut(&Ty) -> Option<Ty>) -> Ty {
    if let Some(replaced) = f(ty) {
        return replaced;
    }
    let mut go = |t: &Ty| Box::new(map_ty(t, f));
    match ty {
        Ty::List(t) => Ty::List(go(t)),
        Ty::Map(t) => Ty::Map(go(t)),
        Ty::Set(t) => Ty::Set(go(t)),
        Ty::Range(t, closed) => Ty::Range(go(t), *closed),
        Ty::JsMap(k, v) => {
            let k = go(k);
            Ty::JsMap(k, go(v))
        }
        Ty::Dict(k, v) => {
            let k = go(k);
            Ty::Dict(k, go(v))
        }
        Ty::Option(t) => Ty::Option(go(t)),
        Ty::Partial(t) => Ty::Partial(go(t)),
        Ty::Async(t) => Ty::Async(go(t)),
        Ty::Promise(t) => Ty::Promise(go(t)),
        Ty::Binding(t) => Ty::Binding(go(t)),
        Ty::Result(a, b) => {
            let a = go(a);
            Ty::Result(a, go(b))
        }
        Ty::KeyPath(a, b, writable) => {
            let a = go(a);
            Ty::KeyPath(a, go(b), *writable)
        }
        Ty::Tuple(items, labels) => Ty::Tuple(items.iter().map(|t| map_ty(t, f)).collect(), labels.clone()),
        Ty::Adt(def, args) => Ty::Adt(*def, args.iter().map(|t| map_ty(t, f)).collect()),
        Ty::Fn(fn_ty) => Ty::Fn(Rc::new(FnTy {
            params: fn_ty
                .params
                .iter()
                .map(|p| ParamTy {
                    labelled: p.labelled,
                    positional: p.positional,
                    name: p.name.clone(),
                    ty: map_ty(&p.ty, f),
                    optional: p.optional,
                    rest: p.rest,
                    inout: p.inout,
                    null: p.null,
                })
                .collect(),
            ret: map_ty(&fn_ty.ret, f),
            is_async: fn_ty.is_async,
            generics: fn_ty.generics,
            ts: fn_ty.ts,
            options: fn_ty.options,
            throws: fn_ty.throws,
            bounds: fn_ty.bounds.iter().map(|(t, p)| (map_ty(t, f), p.clone())).collect(),
            shapes: fn_ty.shapes.iter().map(|(t, s)| (map_ty(t, f), map_ty(s, f))).collect(),
            ret_null: fn_ty.ret_null,
        })),
        other => other.clone(),
    }
}

/// Writes a type as Bloom spells it (`[String: Int]?`, `Result<Post, String>`).
pub struct Display<'d> {
    pub ty: &'d Ty,
    pub defs: &'d [Def],
}

impl fmt::Display for Display<'_> {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write_ty(f, self.ty, self.defs)
    }
}

fn write_ty(f: &mut impl Write, ty: &Ty, defs: &[Def]) -> fmt::Result {
    let list = |f: &mut dyn Write, items: &[Ty]| -> fmt::Result {
        for (i, item) in items.iter().enumerate() {
            if i > 0 {
                f.write_str(", ")?;
            }
            write!(f, "{}", Display { ty: item, defs })?;
        }
        Ok(())
    };
    match ty {
        Ty::Int => f.write_str("Int"),
        Ty::Float => f.write_str("Double"),
        Ty::Bool => f.write_str("Bool"),
        Ty::Str => f.write_str("String"),
        Ty::Unit => f.write_str("Unit"),
        Ty::Never => f.write_str("Never"),
        Ty::JsError => f.write_str("Error"),
        Ty::Date => f.write_str("Date"),
        Ty::List(t) => write!(f, "[{}]", Display { ty: t, defs }),
        Ty::Map(t) => write!(f, "[String: {}]", Display { ty: t, defs }),
        Ty::Dict(k, v) => write!(f, "[{}: {}]", Display { ty: k, defs }, Display { ty: v, defs }),
        Ty::JsMap(k, v) => write!(f, "Map<{}, {}>", Display { ty: k, defs }, Display { ty: v, defs }),
        Ty::Set(t) => write!(f, "Set<{}>", Display { ty: t, defs }),
        Ty::Range(t, closed) => {
            write!(f, "{}<{}>", if *closed { "ClosedRange" } else { "Range" }, Display { ty: t, defs })
        }
        Ty::Tuple(items, _) if items.is_empty() => f.write_str("Unit"),
        Ty::Tuple(items, Labels(Some(labels))) => {
            f.write_str("(")?;
            for (i, (item, label)) in items.iter().zip(labels.iter()).enumerate() {
                if i > 0 {
                    f.write_str(", ")?;
                }
                write!(f, "{label}: {}", Display { ty: item, defs })?;
            }
            f.write_str(")")
        }
        Ty::Tuple(items, _) => {
            f.write_str("(")?;
            list(f, items)?;
            f.write_str(")")
        }
        Ty::Option(t) => {
            if matches!(**t, Ty::Fn(_)) {
                write!(f, "({})?", Display { ty: t, defs })
            } else {
                write!(f, "{}?", Display { ty: t, defs })
            }
        }
        Ty::Result(a, b) => write!(f, "Result<{}, {}>", Display { ty: a, defs }, Display { ty: b, defs }),
        Ty::Adt(def, args) => {
            f.write_str(defs.get(*def).map_or("?", |d| d.name.as_str()))?;
            if !args.is_empty() {
                f.write_str("<")?;
                list(f, args)?;
                f.write_str(">")?;
            }
            Ok(())
        }
        Ty::Partial(t) => write!(f, "Partial<{}>", Display { ty: t, defs }),
        Ty::Any(def) => write!(f, "any {}", defs.get(*def).map_or("?", |d| d.name.as_str())),
        Ty::Fn(fn_ty) => {
            if fn_ty.is_async {
                f.write_str("async ")?;
            }
            f.write_str("(")?;
            for (i, p) in fn_ty.params.iter().enumerate() {
                if i > 0 {
                    f.write_str(", ")?;
                }
                if p.inout {
                    f.write_str("inout ")?;
                }
                write_ty(f, &p.ty, defs)?;
            }
            let throws = if fn_ty.throws { " throws" } else { "" };
            write!(f, "){throws} -> {}", Display { ty: &fn_ty.ret, defs })
        }
        Ty::Async(t) => write!(f, "async {}", Display { ty: t, defs }),
        Ty::Promise(t) => write!(f, "Promise<{}>", Display { ty: t, defs }),
        Ty::View(_) => f.write_str("View"),
        Ty::Binding(t) => write!(f, "Binding<{}>", Display { ty: t, defs }),
        Ty::KeyPath(a, b, writable) => write!(
            f,
            "{}KeyPath<{}, {}>",
            if *writable { "Writable" } else { "" },
            Display { ty: a, defs },
            Display { ty: b, defs }
        ),
        Ty::Strings(set) if set.token => f.write_str(&token_type_name(&set.name)),
        Ty::Strings(set) => f.write_str(&set.name),
        Ty::Foreign(text) if text.is_empty() => f.write_str("Foreign"),
        Ty::Foreign(text) => write!(f, "Foreign({text})"),
        Ty::Param(_, name) => f.write_str(name),
        Ty::Var(_) => f.write_str("_"),
        Ty::Unknown => f.write_str("{unknown}"),
    }
}

/// `space` → `Space`, `edgeDistance` → `EdgeDistance`: a token set's Bloom type.
pub fn token_type_name(set: &str) -> String {
    let mut chars = set.chars();
    chars.next().map_or_else(String::new, |first| first.to_ascii_uppercase().to_string() + chars.as_str())
}
