//! 2.0's reference types and protocols (ADR 0002, section 5): a class's fields and the
//! views that read them (`@Observable`), protocols and their conformances, the witnesses
//! that constrained generics and `any P` pass, and writes into a model's fields.

use std::rc::Rc;

use rustc_hash::{FxHashMap as HashMap, FxHashSet as HashSet};

use super::{Checker, TypeName};
use crate::ast::*;
use crate::diagnostic::Diagnostic;
use crate::types::*;

/// What a generic's type parameter is constrained to, when it is passed a witness.
#[derive(Debug, Clone, PartialEq)]
pub enum Bound {
    /// A protocol of a `.bloom` module, by name: its requirements' witness object.
    Protocol(Rc<str>),
    /// `Equatable` (`Hashable`, `Comparable`): its `==`, a function.
    Equatable,
    /// `Codable` (`Decodable`, `Encodable`): its `Codec<T>`, which `T.self` is.
    Codable,
    /// `Comparable`'s `<`, a function (beside its `Equatable`'s `==`): a generic's `a < b`.
    Comparable,
}

impl Bound {
    /// The bound a protocol's name stands for, as [`FnTy::bounds`] spells it.
    pub fn of(name: &str) -> Bound {
        match name {
            "Equatable" => Bound::Equatable,
            "Codable" => Bound::Codable,
            "Comparable" => Bound::Comparable,
            other => Bound::Protocol(other.into()),
        }
    }

    pub fn name(&self) -> Rc<str> {
        match self {
            Bound::Protocol(name) => name.clone(),
            Bound::Equatable => "Equatable".into(),
            Bound::Comparable => "Comparable".into(),
            Bound::Codable => "Codable".into(),
        }
    }
}

/// A witness a generic call passes for one of its constraints.
#[derive(Debug, Clone, PartialEq)]
pub enum WitnessArg {
    /// `T$$P`: the conformance's witness object (its type's and protocol's names).
    Conformance { ty: String, protocol: String },
    /// The caller's own witness parameter (`$w_T_P`), passed on.
    Param(String),
    /// `==` of a type, compared field by field where it is a struct.
    Equal(Ty),
    /// A codec: `T$$self`, or a generic type's `T$$codec(…)` of its arguments' codecs.
    Codec(String),
    /// An `any P`'s own witness (`item.w`), its value opened (`item.self`) for a protocol
    /// extension's member (`crate::extensions::protocol_members`).
    Opened,
    /// `Comparable`'s `<` of a type: `(a, b) => a < b` in its order.
    Lt(super::Ordering),
}

/// How a conforming type meets one requirement.
#[derive(Debug, Clone, PartialEq)]
pub enum Witnessed {
    /// A stored property: read from `self`.
    Field(String),
    /// A computed property or a method: its lowered function.
    Fn(String),
    /// A protocol extension's default implementation (`Titled$badge<Self: Titled>`), called with
    /// this conformance's own witness.
    Default(String),
}

#[derive(Debug, Clone, PartialEq)]
pub struct Conformance {
    pub def: DefId,
    pub protocol: DefId,
    pub members: Vec<(String, Witnessed)>,
    pub exported: bool,
    /// Its protocol's associated types, each as this type gives it (`IntBag`'s `Item` is `Int`).
    pub assoc: Vec<Ty>,
}

/// A read a view (or a model's member) makes of a model.
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub enum Read {
    Field(String),
    /// A member function of the model, whose own reads count.
    Member(String),
}

/// The name of the witness parameter of `T`'s constraint `P`.
pub fn witness_param(param: &str, protocol: &str) -> String {
    format!("$w_{param}_{protocol}")
}

impl Checker<'_> {
    /// A class's stored properties: its fields, typed as written or by their literal value.
    pub(super) fn class_fields(&mut self, c: &ClassDecl) {
        let Some(TypeName::Def(def)) = self.type_names.get(&c.name.name).cloned() else { return };
        // A class's methods change it in place (Swift's: `mutating` is a value type's).
        for member in c.body.members.iter().filter(|m| m.modifiers.is_mutating) {
            self.report(
                Diagnostic::error("B0106", member.span, "a class's methods change it in place")
                    .label("`mutating` is a struct's or an enum's")
                    .help("remove `mutating`")
                    .spec("49-classes-and-observable-models"),
            );
        }
        self.record_type_bounds(def, &c.generics, &c.constraints);
        self.generics = c.generics.iter().map(|g| g.name.clone()).collect();
        let mut fields: Vec<FieldDef> = Vec::new();
        let mut class = self.out.defs[def].class.clone().unwrap_or_default();
        for member in &c.body.members {
            let TypeMemberKind::Stored { mutable, name, ty, value, .. } = &member.kind else { continue };
            if member.modifiers.is_static {
                continue;
            }
            if fields.iter().any(|f| f.name == name.name) {
                self.duplicate(name);
            }
            let ty = match (ty, value) {
                (Some(ty), _) => self.resolve_type(ty),
                (None, Some(value)) => match literal_type(value) {
                    Some(ty) => ty,
                    // `var tags = [String]()`, `var at = Date()`: the type the initializer names.
                    None if let Some(te) = crate::extensions::literal_type(value) => self.resolve_type(&te),
                    // `var title = "a".uppercased()`: its default's, inferred ahead of the bodies
                    // (`infer_field_types`).
                    None => Ty::Unknown,
                },
                (None, None) => Ty::Unknown,
            };
            let default = match value {
                Some(expr) => FieldDefault::Expr(expr.id),
                // An optional with no value starts `none`, as in Swift.
                None if matches!(ty, Ty::Option(_)) => FieldDefault::Undefined,
                None => FieldDefault::None,
            };
            if !mutable {
                class.constants.push(name.name.clone());
            }
            let sealed = member.visibility == Visibility::Private
                || member.modifiers.setter.is_some_and(|(v, _)| v == Visibility::Private);
            if sealed {
                class.sealed.push(name.name.clone());
            }
            if member.modifiers.attrs.iter().any(|a| a.name.name == "ObservationIgnored") {
                class.unobserved.push(name.name.clone());
            }
            fields.push(FieldDef {
                name: name.name.clone(),
                ty,
                default,
                mutable: *mutable,
                null: false,
                nullable: false,
                rest: false,
            });
        }
        self.generics.clear();
        self.out.defs[def].kind = DefKind::Struct(fields);
        self.out.defs[def].class = Some(class);
    }

    /// A class's field values, checked against the fields' types.
    pub(super) fn class_defaults(&mut self, c: &ClassDecl) {
        let Some(TypeName::Def(def)) = self.type_names.get(&c.name.name).cloned() else { return };
        self.generics = c.generics.iter().map(|g| g.name.clone()).collect();
        for member in &c.body.members {
            if let TypeMemberKind::Stored { name, value: Some(value), .. } = &member.kind
                && !member.modifiers.is_static
                && !self.inferred_defaults.contains(&value.id)
            {
                let ty =
                    self.out.defs[def].fields().iter().find(|f| f.name == name.name).map(|f| f.ty.clone());
                self.expr(value, ty.as_ref());
            }
        }
        self.generics.clear();
        // A field with neither a value nor an `init` to set it.
        let init = crate::extensions::mangle(&c.name.name, "init", true);
        if self.lookup(&init).is_none() {
            for member in &c.body.members {
                if let TypeMemberKind::Stored { name, value: None, .. } = &member.kind
                    && !member.modifiers.is_static
                    && self.out.defs[def]
                        .fields()
                        .iter()
                        .any(|f| f.name == name.name && f.default == FieldDefault::None)
                {
                    self.report(
                        Diagnostic::error(
                            "B0101",
                            name.span,
                            format!("class `{}` has no `init` to set `{}`", c.name.name, name.name),
                        )
                        .label("no value")
                        .help(format!(
                            "give it a value (`= …`), or write `init(…) {{ self.{} = … }}`",
                            name.name
                        ))
                        .spec("49-classes-and-observable-models"),
                    );
                }
            }
        }
    }

    /// A protocol's requirements, typed. `Self` is the conforming type: `Ty::Param(SELF_PARAM)`,
    /// which `requirement` reads as the receiver's type (`T` for a `T: P`).
    pub(super) fn protocol_requirements(&mut self, p: &ProtocolDecl) {
        let Some(TypeName::Def(def)) = self.type_names.get(&p.name.name).cloned() else { return };
        self.type_names.insert("Self".into(), TypeName::Ty(Ty::Param(SELF_PARAM, "Self".into())));
        // `associatedtype Item`: a type parameter of the protocol's, past `Self` (`Item`, `Self.Item`).
        let assoc: Vec<&Ident> = p
            .requirements
            .iter()
            .filter_map(|r| match r {
                Requirement::AssociatedType { name, .. } => Some(name),
                _ => None,
            })
            .collect();
        for (k, name) in assoc.iter().enumerate() {
            let param = Ty::Param(crate::types::assoc_param(k), name.name.as_str().into());
            self.type_names.insert(name.name.clone(), TypeName::Ty(param.clone()));
            self.type_names.insert(format!("Self.{}", name.name), TypeName::Ty(param));
        }
        let mut requirements = Vec::new();
        for requirement in &p.requirements {
            let (name, ty, method, is_assoc) = match requirement {
                Requirement::Property { name, ty, .. } => (name, self.resolve_type(ty), false, false),
                Requirement::Func { decl, .. } => (&decl.name, self.fn_signature(decl), true, false),
                Requirement::AssociatedType { name, default, bound, .. } => {
                    let ty = default.as_ref().map_or(Ty::Unknown, |d| self.resolve_type(d));
                    if let Some(TypeExpr { kind: TypeKind::Named { name: protocol, .. }, .. }) = bound {
                        self.assoc_bounds
                            .entry(def)
                            .or_default()
                            .push((name.name.clone(), protocol.name.clone()));
                    }
                    (name, ty, false, true)
                }
            };
            if requirements.iter().any(|r: &RequirementDef| r.name == name.name) {
                self.duplicate(name);
            }
            requirements.push(RequirementDef { name: name.name.clone(), ty, method, assoc: is_assoc });
        }
        for name in &assoc {
            self.type_names.remove(&name.name);
            self.type_names.remove(&format!("Self.{}", name.name));
        }
        self.type_names.remove("Self");
        self.out.defs[def].kind = DefKind::Protocol(requirements);
    }

    /// Each declared conformance: a protocol's requirements are met by fields or members,
    /// and the built-in ones hold (`Identifiable` has an `id`, `CaseIterable` cases only).
    pub(super) fn conformances(&mut self, file: &File) {
        // A witness is exported with its type (an extension's own visibility aside).
        let exported: Vec<(&str, bool)> = file
            .items
            .iter()
            .filter(|i| !matches!(i.kind, ItemKind::Extension(_)))
            .map(|i| (i.kind.name().name.as_str(), i.visibility.exported(self.options.modules)))
            .collect();
        for item in &file.items {
            let (name, list) = match &item.kind {
                ItemKind::Struct(StructDecl { name, surface: Some(body), .. }) => (name, &body.conformances),
                ItemKind::Enum(e) => (&e.name, &e.conformances),
                ItemKind::Class(c) => (&c.name, &c.body.conformances),
                ItemKind::Extension(x) => (&x.name, &x.body.conformances),
                _ => continue,
            };
            let Some(TypeName::Def(def)) = self.type_names.get(&name.name).cloned() else { continue };
            for written in list {
                let TypeKind::Named { name: protocol, .. } = &written.kind else { continue };
                let public = exported.iter().find(|(n, _)| *n == name.name).is_some_and(|(_, e)| *e);
                self.conformance(def, protocol, public);
            }
        }
    }

    fn conformance(&mut self, def: DefId, protocol: &Ident, exported: bool) {
        let d = self.out.defs[def].clone();
        let missing = |checker: &mut Self, what: String| {
            checker.report(
                Diagnostic::error(
                    "B0231",
                    protocol.span,
                    format!("`{}` does not conform to `{}`: it has no {what}", d.name, protocol.name),
                )
                .label("a requirement is not met")
                .help(format!(
                    "add it to `{}`, or in `extension {}: {} {{ … }}`",
                    d.name, d.name, protocol.name
                ))
                .spec("48-protocols"),
            );
        };
        match protocol.name.as_str() {
            "Identifiable" => {
                if self.member_of(def, "id").is_none() {
                    missing(self, "`id`".into());
                }
                return;
            }
            "CaseIterable" => {
                if !d.is_fieldless() {
                    self.report(
                        Diagnostic::error(
                            "B0231",
                            protocol.span,
                            format!("`{}` is `CaseIterable` only when no case carries a value", d.name),
                        )
                        .label("a case with a payload")
                        .help("declare `CaseIterable` only on an enum of plain cases")
                        .spec("48-protocols"),
                    );
                }
                return;
            }
            "Equatable" | "Hashable" => {
                if let super::Equality::None(part) =
                    super::equality(&self.out.defs, &Ty::Adt(def, Vec::new()))
                {
                    let shown = self.show(&part);
                    missing(self, format!("`==`: {shown} cannot be compared"));
                    return;
                }
                // Hashed as `==` compares it, member by member (Swift's synthesized
                // `hash(into:)`): each stored property and payload is `Hashable` too.
                if protocol.name == "Hashable" {
                    if d.class.is_some() {
                        self.report(
                            Diagnostic::error(
                                "B0231",
                                protocol.span,
                                format!(
                                    "`{}` is a class: `Hashable` is synthesized for a struct or an enum",
                                    d.name
                                ),
                            )
                            .label("a reference type")
                            .help("key the dictionary by a value that identifies it (`id`)")
                            .spec("48-protocols"),
                        );
                        return;
                    }
                    let parts: Vec<Ty> = match &d.kind {
                        DefKind::Struct(fields) => fields.iter().map(|f| f.ty.clone()).collect(),
                        DefKind::Enum(variants) => {
                            variants.iter().flat_map(|v| v.payload.iter().map(|(_, t)| t.clone())).collect()
                        }
                        DefKind::Protocol(_) => Vec::new(),
                    };
                    for part in parts {
                        if let Err(inner) = self.hashable(&part) {
                            let shown = self.show(&inner);
                            missing(self, format!("`hash(into:)`: {shown} is not `Hashable`"));
                            return;
                        }
                    }
                }
                return;
            }
            _ => {}
        }
        let Some(TypeName::Def(proto)) = self.type_names.get(&protocol.name).cloned() else { return };
        let DefKind::Protocol(requirements) = self.out.defs[proto].kind.clone() else {
            let shown = self.out.defs[proto].name.clone();
            self.report(
                Diagnostic::error("B0204", protocol.span, format!("`{shown}` is not a protocol"))
                    .label("a type conforms to protocols")
                    .help("conform to a protocol (declared with `protocol`)")
                    .spec("48-protocols"),
            );
            return;
        };
        let mut members = Vec::new();
        for requirement in requirements.iter().filter(|r| !r.assoc) {
            // The conformer's own member wins; else the protocol extension's default.
            let default = crate::extensions::mangle(&protocol.name, &requirement.name, false);
            match self.member_of(def, &requirement.name) {
                Some(witness) => members.push((requirement.name.clone(), witness)),
                None if self.lookup(&default).is_some() => {
                    members.push((requirement.name.clone(), Witnessed::Default(default)));
                }
                None => {
                    let what = if requirement.method {
                        format!("`func {}`", requirement.name)
                    } else {
                        format!(
                            "`var {}: {}`",
                            requirement.name,
                            self.show(&requirement.ty).trim_matches('`')
                        )
                    };
                    missing(self, what);
                }
            }
        }
        let assoc = self.assoc_bindings(def, proto, Some(protocol));
        // `associatedtype Item: Hashable`: what this type gives meets it (B0232).
        let names: Vec<String> = requirements.iter().filter(|r| r.assoc).map(|r| r.name.clone()).collect();
        for (assoc_name, bound) in self.assoc_bounds.get(&proto).cloned().unwrap_or_default() {
            if let Some(k) = names.iter().position(|n| *n == assoc_name)
                && let Some(ty) = assoc.get(k).cloned()
            {
                self.type_bound(&ty, &bound, protocol.span);
            }
        }
        self.out.conformances.push(super::Conformance { def, protocol: proto, members, exported, assoc });
    }

    /// The implicit type parameters a generic declaration's bounds bring: `(C, Container, Item)`
    /// for `C: Container` with `associatedtype Item`, in order.
    pub(super) fn assoc_generics(
        &self,
        generics: &[Ident],
        constraints: &[(Ident, TypeExpr)],
    ) -> Vec<(String, String, String)> {
        let mut out = Vec::new();
        for (param, protocol) in constraints {
            if !generics.iter().any(|g| g.name == param.name) {
                continue;
            }
            let TypeKind::Named { name, .. } = &protocol.kind else { continue };
            let Some(TypeName::Def(def)) = self.type_names.get(&name.name) else { continue };
            for r in self.out.defs[*def].requirements().iter().filter(|r| r.assoc) {
                out.push((param.name.clone(), name.name.clone(), r.name.clone()));
            }
        }
        out
    }

    /// The associated types of the protocol `proto` as the type `def` gives them: its own
    /// `typealias Item = T` (`Names.Item`), else what its members show (`items: [Int]` meets
    /// `items: [Item]`), else the protocol's default. B0231 at `at` for one none gives.
    pub(super) fn assoc_bindings(&mut self, def: DefId, proto: DefId, at: Option<&Ident>) -> Vec<Ty> {
        let requirements = self.out.defs[proto].requirements().to_vec();
        let names: Vec<(String, Ty)> =
            requirements.iter().filter(|r| r.assoc).map(|r| (r.name.clone(), r.ty.clone())).collect();
        if names.is_empty() {
            return Vec::new();
        }
        let own = self.out.defs[def].name.clone();
        let self_ty = Ty::Adt(def, Vec::new());
        let vars: Vec<Ty> = names.iter().map(|_| self.fresh()).collect();
        for (k, (name, _)) in names.iter().enumerate() {
            if let Some(TypeName::Ty(ty) | TypeName::Alias(ty, 0)) =
                self.type_names.get(&format!("{own}.{name}")).cloned()
            {
                self.unify(&vars[k], &ty);
            }
        }
        for requirement in requirements.iter().filter(|r| !r.assoc) {
            let Some(witness) = self.member_of(def, &requirement.name) else { continue };
            let Some(have) = self.witness_type(def, &witness, requirement.method) else { continue };
            let want = crate::types::map_ty(&requirement.ty, &mut |t| match t {
                Ty::Param(SELF_PARAM, _) => Some(self_ty.clone()),
                Ty::Param(i, _) => crate::types::assoc_index(*i).and_then(|k| vars.get(k).cloned()),
                _ => None,
            });
            self.unify(&want, &have);
        }
        let mut out = Vec::new();
        for (k, (name, default)) in names.iter().enumerate() {
            let ty = match self.zonk(&vars[k]) {
                Ty::Var(_) if !matches!(default, Ty::Unknown) => default.clone(),
                Ty::Var(_) => {
                    if let Some(at) = at {
                        self.report(
                            Diagnostic::error(
                                "B0231",
                                at.span,
                                format!("`{own}` does not say what its `{name}` is"),
                            )
                            .label(format!("`{}`'s associated type", at.name))
                            .help(format!("write it in `{own}`: `typealias {name} = …`"))
                            .spec("48-protocols"),
                        );
                    }
                    Ty::Unknown
                }
                ty => ty,
            };
            out.push(ty);
        }
        out
    }

    /// The type of the member `witness` of `def` meeting a requirement: a field's type, a
    /// computed property's result, a method's type without its `self`.
    fn witness_type(&mut self, def: DefId, witness: &Witnessed, method: bool) -> Option<Ty> {
        match witness {
            Witnessed::Field(name) => {
                self.out.defs[def].fields().iter().find(|f| &f.name == name).map(|f| f.ty.clone())
            }
            Witnessed::Fn(func) => {
                let local = self.lookup(func)?;
                let Ty::Fn(f) = self.out.locals[local].ty.clone() else { return None };
                if method {
                    Some(Ty::Fn(Rc::new(FnTy {
                        params: f.params.iter().skip(1).cloned().collect(),
                        ..(*f).clone()
                    })))
                } else {
                    Some(f.ret.clone())
                }
            }
            Witnessed::Default(_) => None,
        }
    }

    /// `C.Item` of a call's `C` (`CheckResult`'s bounds `(C, C.Item)` named `Container.Item`): what
    /// the type it is given gives (`IntBag`'s `Int`), or the caller's own `C.Item`.
    pub(super) fn bind_assoc(&mut self, pair: &Ty, bound: &str) {
        let Ty::Tuple(items, _) = pair else { return };
        let [owner, assoc] = items.as_slice() else { return };
        let Some((protocol, name)) = bound.split_once('.') else { return };
        let Some(TypeName::Def(proto)) = self.type_names.get(protocol).cloned() else { return };
        let k = self.out.defs[proto].requirements().iter().filter(|r| r.assoc).position(|r| r.name == name);
        let Some(k) = k else { return };
        let given = match self.resolve(owner) {
            Ty::Adt(def, _) => {
                let known = self
                    .out
                    .conformances
                    .iter()
                    .find(|c| c.def == def && c.protocol == proto)
                    .map(|c| c.assoc.clone());
                let bindings = match known {
                    Some(b) => b,
                    None => self.assoc_bindings(def, proto, None),
                };
                bindings.get(k).cloned()
            }
            Ty::Param(_, param) => {
                let projected = format!("{param}.{name}");
                self.generics
                    .iter()
                    .rposition(|g| *g == projected)
                    .map(|i| Ty::Param(i as u32, projected.into()))
            }
            _ => None,
        };
        if let Some(given) = given {
            self.unify(assoc, &given);
        }
    }

    /// Whether `ty` conforms to the protocol `protocol` (by name): a conformance this file
    /// declares or one in scope (`T$$P`), a type parameter constrained to it, an `any P`.
    pub(super) fn conforms(&self, ty: &Ty, protocol: &str) -> bool {
        match self.resolve(ty) {
            Ty::Adt(def, _) => {
                let name = &self.out.defs[def].name;
                self.out
                    .conformances
                    .iter()
                    .any(|c| c.def == def && self.out.defs[c.protocol].name == protocol)
                    || self.lookup(&crate::extensions::mangle(name, protocol, true)).is_some()
            }
            Ty::Param(_, name) => self
                .bounds_in_scope
                .iter()
                .any(|(n, b)| n == &*name && matches!(b, Bound::Protocol(p) if &**p == protocol)),
            Ty::Any(def) => self.out.defs[def].name == protocol,
            _ => false,
        }
    }

    /// The protocol extension member `name` of `ty` (`Titled$shout`, Swift's static dispatch):
    /// of a protocol it conforms to, whose extension's other constraints (`where Self: Q`) it
    /// meets. The function's name and its local.
    pub(super) fn protocol_member(&self, ty: &Ty, name: &str) -> Option<(Rc<str>, super::LocalId)> {
        let protocols: Vec<String> = match self.resolve(ty) {
            Ty::Any(def) => vec![self.out.defs[def].name.clone()],
            Ty::Param(_, param) => self
                .bounds_in_scope
                .iter()
                .filter(|(n, _)| n == &*param)
                .filter_map(|(_, b)| match b {
                    Bound::Protocol(p) => Some(p.to_string()),
                    _ => None,
                })
                .collect(),
            // The protocols whose extension member `name` is in scope (`Titled$shout`, imported
            // where `.shout` is written, the protocol's name never), that the type conforms to.
            Ty::Adt(def, _) => {
                let own = &self.out.defs[def].name;
                let mut found: Vec<String> = self.scopes[0]
                    .keys()
                    .filter_map(|key| match crate::extensions::demangle(key) {
                        Some((owner, member, false)) if member == name && owner != own => {
                            Some(owner.to_string())
                        }
                        _ => None,
                    })
                    .filter(|p| self.conforms(ty, p))
                    .collect();
                found.sort();
                found.dedup();
                found
            }
            _ => return None,
        };
        for protocol in protocols {
            let func = crate::extensions::mangle(&protocol, name, false);
            let Some(local) = self.lookup(&func) else { continue };
            // `where Self: Q`: each other bound on `Self` (the first type parameter) holds.
            if let Ty::Fn(f) = &self.out.locals[local].ty {
                let meets = f.bounds.iter().all(|(t, p)| {
                    !matches!(t, Ty::Param(0, _))
                        || **p == *protocol
                        || self.conforms(ty, p)
                        || matches!(&**p, "Equatable" | "Hashable" | "Comparable" | "Codable")
                });
                if !meets {
                    continue;
                }
            }
            return Some((func.into(), local));
        }
        None
    }

    /// How `def` provides the member `name`: a field, or a lowered computed property or method.
    fn member_of(&self, def: DefId, name: &str) -> Option<Witnessed> {
        let d = &self.out.defs[def];
        if d.fields().iter().any(|f| f.name == name) {
            return Some(Witnessed::Field(name.to_string()));
        }
        let func = crate::extensions::mangle(&d.name, name, false);
        self.lookup(&func).map(|_| Witnessed::Fn(func))
    }

    /// Records that `object.name` was read: by the view being checked, or by a member
    /// of an `@Observable` class reading its own `self`.
    pub(super) fn observe(&mut self, object: &Expr, read: Read) {
        let ExprKind::Name(name) = &object.kind else { return };
        let Some(super::NameRes::Local(local)) = self.out.names.get(&object.id).cloned() else { return };
        let ty = self.resolve(&self.out.locals[local].ty.clone());
        let Ty::Adt(def, _) = ty else { return };
        if !self.out.defs[def].class.as_ref().is_some_and(|c| c.observable) {
            return;
        }
        // A member of another file's class, called only in a handler, an effect or a task
        // (`.refreshable { await model.refresh() }`): what it reads is never drawn, and it reads
        // every field (`observed`), so it subscribes the view to nothing.
        let elsewhere = matches!(&read, super::Read::Member(func) if !self.own_fns.contains(func.as_str()));
        let drawing = self.frames.last().is_some_and(|f| f.render);
        if let Some(view) = self.view
            && (drawing || !elsewhere)
        {
            self.view_reads.push((view, local, read.clone()));
            if drawing {
                self.out.observed_drawn.insert((view, local));
            }
        }
        if name == "self"
            && let Some(func) = self.member_fn.clone()
        {
            self.member_reads.entry(func).or_default().insert(read);
        }
    }

    /// The fields each view subscribes to, per model it holds: what it reads, and what the
    /// model's members it calls read (transitively). A member declared in another file (of
    /// its module or an imported one) reads every field.
    pub(super) fn observed(&mut self) {
        let reads = std::mem::take(&mut self.view_reads);
        let mut out: HashMap<usize, Vec<(super::LocalId, Vec<String>)>> = HashMap::default();
        for (view, local, read) in reads {
            let Ty::Adt(def, _) = self.resolve(&self.out.locals[local].ty.clone()) else { continue };
            let mut fields = Vec::new();
            let mut seen = HashSet::default();
            self.fields_read(def, &read, &mut seen, &mut fields);
            let entry = out.entry(view).or_default();
            match entry.iter_mut().find(|(l, _)| *l == local) {
                Some((_, existing)) => existing.extend(fields),
                None => entry.push((local, fields)),
            }
        }
        for entries in out.values_mut() {
            for (_, fields) in entries.iter_mut() {
                fields.sort();
                fields.dedup();
            }
        }
        self.out.observed = out;
    }

    fn fields_read(&self, def: DefId, read: &Read, seen: &mut HashSet<String>, out: &mut Vec<String>) {
        match read {
            Read::Field(name) => out.push(name.clone()),
            Read::Member(func) => {
                if !seen.insert(func.clone()) {
                    return;
                }
                match self.member_reads.get(func) {
                    Some(reads) => {
                        for read in reads {
                            self.fields_read(def, read, seen, out);
                        }
                    }
                    // One of this file's that reads nothing of its `self`.
                    None if self.own_fns.contains(func.as_str()) => {}
                    // One of another file's (`OxyAuthState$isAuthenticated`, imported): its body
                    // was not checked here, so it reads every field.
                    None => out.extend(self.out.defs[def].fields().iter().map(|f| f.name.clone())),
                }
            }
        }
    }

    /// The constraints of a function's (or a view's) type parameters that pass a witness.
    pub(super) fn bounds(
        &mut self,
        generics: &[Ident],
        constraints: &[(Ident, TypeExpr)],
    ) -> Vec<(u32, String, Bound)> {
        let mut out = Vec::new();
        for (param, protocol) in constraints {
            let Some(index) = generics.iter().position(|g| g.name == param.name) else {
                self.report(
                    Diagnostic::error(
                        "B0202",
                        param.span,
                        format!("`{}` is not a type parameter here", param.name),
                    )
                    .label("not declared in `<…>`")
                    .help("declare it in the type's or function's `<…>`")
                    .spec("46-generics"),
                );
                continue;
            };
            let TypeKind::Named { name, .. } = &protocol.kind else { continue };
            let bound = match name.name.as_str() {
                // `T: Comparable` refines `Equatable` (Swift's): its `==`, and its `<` as well.
                "Comparable" => {
                    out.push((index as u32, param.name.clone(), Bound::Equatable));
                    Bound::Comparable
                }
                "Equatable" | "Hashable" => Bound::Equatable,
                "Codable" | "Decodable" | "Encodable" => Bound::Codable,
                other => match self.type_names.get(other).cloned() {
                    Some(TypeName::Def(def)) if matches!(self.out.defs[def].kind, DefKind::Protocol(_)) => {
                        Bound::Protocol(other.into())
                    }
                    // A built-in protocol with no requirement a body reads (`Sendable`).
                    _ => continue,
                },
            };
            out.push((index as u32, param.name.clone(), bound));
        }
        out
    }

    /// The constraints of a function's (or a view's) type parameters that are shapes: a
    /// struct, a record type or a TS interface (`<T: ProfileGridEntry>`). A shape is
    /// structural, as TS's `T extends ProfileGridEntry` is: its fields are read from the value
    /// itself, and a call passes no witness for it. (A parameter not declared in `<…>` is
    /// reported by [`Self::bounds`].)
    pub(super) fn shapes(&mut self, generics: &[Ident], constraints: &[(Ident, TypeExpr)]) -> Vec<(u32, Ty)> {
        let mut out = Vec::new();
        for (param, bound) in constraints {
            let Some(index) = generics.iter().position(|g| g.name == param.name) else { continue };
            let shape = match &bound.kind {
                TypeKind::Named { name, .. } => match self.type_names.get(&name.name).cloned() {
                    Some(TypeName::Def(def)) if matches!(self.out.defs[def].kind, DefKind::Struct(_)) => true,
                    Some(TypeName::Alias(..) | TypeName::Ty(_)) => true,
                    // A protocol, `Equatable`, `Codable` or a built-in one (`Sendable`).
                    _ => false,
                },
                TypeKind::Record(_) => true,
                _ => false,
            };
            if !shape {
                continue;
            }
            let ty = self.resolve_type(bound);
            match self.resolve(&ty) {
                Ty::Adt(def, _) if matches!(self.out.defs[def].kind, DefKind::Struct(_)) => {
                    out.push((index as u32, ty));
                }
                Ty::Unknown => {}
                other => {
                    let shown = self.show(&other);
                    self.report(
                        Diagnostic::error("B0232", bound.span, format!("{shown} is not a protocol or a shape"))
                            .label("a type parameter is constrained by a protocol, a struct, a record type or a TS interface")
                            .help("constrain it by a protocol (`T: Equatable`) or a struct's shape")
                            .spec("46-generics"),
                    );
                }
            }
        }
        out
    }

    /// The shape a type parameter in scope has (`<T: ProfileGridEntry>`), if it has one.
    pub(super) fn shape_of(&self, ty: &Ty) -> Option<Ty> {
        let Ty::Param(_, name) = ty else { return None };
        self.shapes_in_scope.iter().rev().find(|(n, _)| n == &**name).map(|(_, shape)| shape.clone())
    }

    /// Whether `ty` has the fields of `shape` (each fitting): a call's check of a
    /// shape-bounded type parameter, once its type argument is known.
    pub(super) fn has_shape(&mut self, ty: &Ty, shape: &Ty, span: Span) {
        let ty = self.zonk(ty);
        let actual = match (&ty, self.shape_of(&ty)) {
            (Ty::Unknown | Ty::Var(_) | Ty::Foreign(_), _) => return,
            (Ty::Param(..), Some(inner)) => inner,
            _ => ty.clone(),
        };
        let fits = match (self.resolve(&actual), self.resolve(shape)) {
            (Ty::Adt(d1, x), Ty::Adt(d2, y))
                if matches!(self.out.defs[d1].kind, DefKind::Struct(_))
                    && matches!(self.out.defs[d2].kind, DefKind::Struct(_)) =>
            {
                // The same struct fits by its arguments (`Box<Int>` is not `Box<String>`).
                if d1 == d2 { self.coerce(&actual, shape) } else { self.fits_record(d1, &x, d2, &y) }
            }
            (a, e) => self.coerce(&a, &e),
        };
        if fits {
            return;
        }
        let shown = self.show(&ty);
        let wanted = self.show(shape);
        let missing: Vec<String> = match (self.resolve(&actual), self.resolve(shape)) {
            (Ty::Adt(d1, _), Ty::Adt(d2, _)) => {
                let have = self.out.defs[d1].fields().to_vec();
                self.out.defs[d2]
                    .fields()
                    .iter()
                    .filter(|w| {
                        w.default != FieldDefault::Undefined && !have.iter().any(|h| h.name == w.name)
                    })
                    .map(|w| format!("`{}`", w.name))
                    .collect()
            }
            _ => Vec::new(),
        };
        let help = if missing.is_empty() {
            format!("give it {wanted}'s fields, each of its type")
        } else {
            format!("it lacks {}", missing.join(", "))
        };
        self.report(
            Diagnostic::error("B0232", span, format!("{shown} does not have the shape of {wanted}"))
                .label("a constraint of the view or function called")
                .help(help)
                .spec("46-generics"),
        );
    }

    /// The witness a constraint is met with at a call, once its type argument is known.
    pub(super) fn witness_for(&mut self, ty: &Ty, bound: &Bound, span: Span) -> Option<WitnessArg> {
        let ty = self.zonk(ty);
        let protocol = bound.name();
        let refuse = |checker: &mut Self, ty: &Ty, help: Option<String>| {
            let shown = checker.show(ty);
            checker.report(
                Diagnostic::error("B0232", span, format!("{shown} does not conform to `{protocol}`"))
                    .label("a constraint of the function called")
                    .maybe_help(help)
                    .help("make the type conform to it (`extension T: P { … }`), or call with one that does")
                    .spec("48-protocols"),
            );
            None
        };
        match (bound, &ty) {
            (_, Ty::Unknown | Ty::Var(_)) => None,
            (_, Ty::Param(_, name)) => {
                if !self.bounds_in_scope.iter().any(|(n, b)| n == &**name && b == bound) {
                    let help = format!("constrain it: `<{name}: {protocol}>`");
                    return refuse(self, &ty, Some(help));
                }
                Some(WitnessArg::Param(witness_param(name, &protocol)))
            }
            // `<` of a `Comparable` type: JS's for numbers, strings and dates, else its order.
            (Bound::Comparable, Ty::Int | Ty::Float | Ty::Str | Ty::Strings(_) | Ty::Date) => {
                Some(WitnessArg::Lt(super::Ordering::Native))
            }
            (Bound::Comparable, _) => match self.ordering(&ty) {
                Some(order) => Some(WitnessArg::Lt(order)),
                None => refuse(self, &ty, Some("declare it `Comparable`, with a `static func <`".into())),
            },
            (Bound::Equatable, _) => match super::equality(&self.out.defs, &ty) {
                super::Equality::None(_) => refuse(self, &ty, None),
                _ => Some(WitnessArg::Equal(ty)),
            },
            (Bound::Codable, _) => match self.codec(&ty) {
                Some(codec) => Some(WitnessArg::Codec(codec)),
                None => refuse(self, &ty, Some("conform it to `Codable`".into())),
            },
            (Bound::Protocol(name), Ty::Adt(def, _)) => {
                let d = &self.out.defs[*def];
                let declared = self
                    .out
                    .conformances
                    .iter()
                    .any(|c| c.def == *def && self.out.defs[c.protocol].name == **name);
                if !declared && d.origin == Origin::Local {
                    let help = format!("declare it: `extension {}: {name} {{ … }}`", d.name);
                    return refuse(self, &ty, Some(help));
                }
                Some(WitnessArg::Conformance { ty: d.name.clone(), protocol: name.to_string() })
            }
            // An `any P` given to a protocol extension's member: its own witness.
            (Bound::Protocol(name), Ty::Any(def)) if self.out.defs[*def].name == **name => {
                Some(WitnessArg::Opened)
            }
            (Bound::Protocol(_), _) => refuse(self, &ty, None),
        }
    }

    /// `ty`'s codec as TS text: `Post$$self`, `String$$self`, a generic type's
    /// `Page$$codec(Post$$self)` and `Array$$codec(…)` (`None`: it has none in scope).
    fn codec(&self, ty: &Ty) -> Option<String> {
        let named = |owner: &str, args: &[Ty]| -> Option<String> {
            if args.is_empty() {
                let name = crate::extensions::mangle(owner, "self", true);
                return self.lookup(&name).map(|_| name);
            }
            let name = crate::extensions::mangle(owner, "codec", true);
            self.lookup(&name)?;
            let args: Option<Vec<String>> = args.iter().map(|a| self.codec(a)).collect();
            Some(format!("{name}({})", args?.join(", ")))
        };
        match self.resolve(ty) {
            Ty::Param(_, name) => self
                .bounds_in_scope
                .iter()
                .any(|(n, b)| n == &*name && *b == Bound::Codable)
                .then(|| witness_param(&name, "Codable")),
            Ty::Str | Ty::Strings(_) => named("String", &[]),
            Ty::Int => named("Int", &[]),
            Ty::Float => named("Double", &[]),
            Ty::Bool => named("Bool", &[]),
            Ty::Date => named("Date", &[]),
            Ty::List(t) => named("Array", &[*t]),
            Ty::Option(t) => named("Optional", &[*t]),
            Ty::Map(t) => named("Dictionary", &[*t]),
            // The type's own codec, by the type (`User$$self` is a `Codec<User>`): a local type
            // that shadows an imported one of its name never borrows the import's.
            Ty::Adt(def, args) => {
                let name = named(&self.out.defs[def].name.clone(), &args)?;
                if args.is_empty()
                    && let Some(local) = self.lookup(&name)
                    && let Ty::Adt(_, codec_args) = self.resolve(&self.out.locals[local].ty)
                    && let [Ty::Adt(of, _)] = codec_args.as_slice()
                    && *of != def
                {
                    return None;
                }
                Some(name)
            }
            _ => None,
        }
    }

    /// `T.self` in a function constrained `<T: Codable>`: its codec witness, a `Codec<T>`.
    pub(super) fn codec_param(&mut self, expr: &Expr, param: &str) -> Option<Ty> {
        if !self.bounds_in_scope.iter().any(|(n, b)| n == param && *b == Bound::Codable) {
            return None;
        }
        let index = self.generics.iter().rposition(|g| g == param)?;
        self.out.fields.insert(expr.id, super::FieldRes::Static(witness_param(param, "Codable").into()));
        let t = Ty::Param(index as u32, param.into());
        Some(match self.type_names.get("Codec").cloned() {
            Some(TypeName::Def(def)) => Ty::Adt(def, vec![t]),
            _ => Ty::Foreign(format!("Codec<{param}>").into()),
        })
    }

    /// `x.name` where `x` is a constrained type parameter's value or an `any P`: the
    /// requirement's type, read through the witness (`None`: not a requirement).
    pub(super) fn requirement(&mut self, ty: &Ty, name: &str) -> Option<(Option<String>, RequirementDef)> {
        let (param, protocols): (Option<String>, Vec<DefId>) = match ty {
            Ty::Param(_, param) => (
                Some(param.to_string()),
                self.bounds_in_scope
                    .iter()
                    .filter(|(n, _)| n == &**param)
                    .filter_map(|(_, b)| match b {
                        Bound::Protocol(p) => match self.type_names.get(&**p) {
                            Some(TypeName::Def(def)) => Some(*def),
                            _ => None,
                        },
                        _ => None,
                    })
                    .collect(),
            ),
            Ty::Any(protocol) => (None, vec![*protocol]),
            _ => return None,
        };
        for protocol in protocols {
            if let Some(requirement) = self.out.defs[protocol].requirements().iter().find(|r| r.name == name)
            {
                let witness = param.as_ref().map(|p| witness_param(p, &self.out.defs[protocol].name));
                // `Self` is the receiver's type: `T` for a `T: P`. Through an `any P` a `Self`
                // result would be the opened type, re-packed: not typed yet (unknown).
                let receiver = if param.is_some() { ty.clone() } else { Ty::Unknown };
                // An associated type is the receiver's: `C.Item` for a `C: Container`.
                let assoc: Vec<String> = self.out.defs[protocol]
                    .requirements()
                    .iter()
                    .filter(|r| r.assoc)
                    .map(|r| r.name.clone())
                    .collect();
                let projected: Vec<Ty> = assoc
                    .iter()
                    .map(|a| {
                        let name = format!("{}.{a}", param.as_deref().unwrap_or(""));
                        self.generics
                            .iter()
                            .rposition(|g| *g == name)
                            .map_or(Ty::Unknown, |i| Ty::Param(i as u32, name.as_str().into()))
                    })
                    .collect();
                let ty = crate::types::map_ty(&requirement.ty, &mut |t| match t {
                    Ty::Param(SELF_PARAM, _) => Some(receiver.clone()),
                    Ty::Param(i, _) => crate::types::assoc_index(*i)
                        .map(|k| projected.get(k).cloned().unwrap_or(Ty::Unknown)),
                    _ => None,
                });
                return Some((witness, RequirementDef { ty, ..requirement.clone() }));
            }
        }
        None
    }

    /// A constrained type's argument (`Cache<Key, Int>` of `struct Cache<K: Hashable, V>`) meets
    /// its parameter's constraint (B0232).
    pub(super) fn type_bound(&mut self, ty: &Ty, protocol: &str, span: Span) {
        let ty = self.zonk(ty);
        if matches!(ty, Ty::Param(..) | Ty::Unknown | Ty::Var(_) | Ty::Foreign(_)) {
            // A type parameter's own constraint is checked where its function is (B0232 there).
            return;
        }
        let fails = match protocol {
            "Hashable" => self.hashable(&ty).is_err(),
            "Equatable" | "Comparable" => {
                matches!(super::equality(&self.out.defs, &ty), super::Equality::None(_))
            }
            "Codable" | "Decodable" | "Encodable" => self.codec(&ty).is_none(),
            other => match self.type_names.get(other).cloned() {
                Some(TypeName::Def(def)) if matches!(self.out.defs[def].kind, DefKind::Protocol(_)) => {
                    !self.conforms(&ty, other)
                }
                _ => false,
            },
        };
        if fails {
            let shown = self.show(&ty);
            self.report(
                Diagnostic::error("B0232", span, format!("{shown} does not conform to `{protocol}`"))
                    .label("a constraint of the type's parameter")
                    .help("make the type conform to it (`extension T: P { … }`), or use one that does")
                    .spec("46-generics"),
            );
        }
    }

    /// Whether `ty` is a type parameter constrained `Equatable`: `==` calls its witness.
    pub(super) fn equatable_param(&self, ty: &Ty) -> Option<String> {
        let Ty::Param(_, name) = ty else { return None };
        self.bounds_in_scope
            .iter()
            .any(|(n, b)| n == &**name && *b == Bound::Equatable)
            .then(|| witness_param(name, "Equatable"))
    }
}

/// A protocol requirement's `Self`, the conforming type: a type parameter of no definition's,
/// read as the receiver's type where a requirement is (`Checker::requirement`), and written `Self`
/// in the witness's TS type (`P$Witness<Self>`).
pub const SELF_PARAM: u32 = u32::MAX;

/// A literal's type, for a stored property written without one (`var isLoading = false`).
pub(super) fn literal_type_of(value: &Expr) -> Option<Ty> {
    literal_type(value)
}

fn literal_type(value: &Expr) -> Option<Ty> {
    Some(match &value.kind {
        ExprKind::Int(_) => Ty::Int,
        ExprKind::Float(_) => Ty::Float,
        ExprKind::Bool(_) => Ty::Bool,
        ExprKind::Str { parts, .. } if parts.iter().all(|p| matches!(p, StrPart::Text(_))) => Ty::Str,
        ExprKind::Unary(UnaryOp::Neg, inner) => return literal_type(inner),
        _ => return None,
    })
}

/// A simple type's TS text (`number`, `string`, a struct's name), for a TS type Bloom writes.
pub fn ts_text(defs: &[Def], ty: &Ty) -> Option<String> {
    Some(match ty {
        Ty::Int | Ty::Float => "number".into(),
        Ty::Str => "string".into(),
        Ty::Bool => "boolean".into(),
        Ty::Option(inner) => format!("{} | undefined", ts_text(defs, inner)?),
        Ty::Adt(def, args) if args.is_empty() => defs.get(*def)?.name.clone(),
        _ => return None,
    })
}
