//! `@Model`, derived at compile time beside `Codable` (ADR 0002, section 3: BloomData).
//!
//! ```swift
//! @Model public struct Post: Codable {
//!   @Attribute(.unique) public let id: String
//!   public var likes: Int
//! }
//! ```
//!
//! gets, beside it:
//!
//! ```swift
//! public static let store: ModelStore<Post> = modelStore("Post", key: \Post.id, codec: Post.self)   // Post$$store
//! ```
//!
//! the data layer's records of the type (`stdlib/Bloom/Data.bloom`), keyed by the field
//! marked `@Attribute(.unique)`, else by `id`. A view reads them with `@Query(Post.self)`
//! (lowered with the view's members, in the parser).

use std::collections::BTreeSet;

use crate::ast::*;
use crate::codable::Gen;
use crate::diagnostic::Diagnostic;

/// `@Attribute(.unique)` on a stored property.
fn is_unique(attrs: &[Attr]) -> bool {
    attrs.iter().any(|a| {
        a.name.name == "Attribute"
            && a.args
                .iter()
                .any(|arg| matches!(&arg.value.kind, ExprKind::ImplicitMember(m) if m.name == "unique"))
    })
}

fn is_string(ty: &TypeExpr) -> bool {
    matches!(&ty.kind, TypeKind::Named { name, args, .. } if name.name == "String" && args.is_empty())
}

fn error(span: Span, ty: &str, what: &str, label: &str) -> Diagnostic {
    Diagnostic::error("B0831", span, format!("`@Model struct {ty}` {what}"))
        .label(label)
        .help(
            "mark one `String` property `@Attribute(.unique)` (or name it `id`): its records are kept by it",
        )
        .spec("44-structs")
}

/// What `item` derives for `@Model` (nothing unless it is a `@Model` struct).
pub fn derive(item: &Item, names: &mut BTreeSet<String>, diagnostics: &mut Vec<Diagnostic>) -> Vec<Item> {
    let ItemKind::Struct(s) = &item.kind else { return Vec::new() };
    let Some(attr) = item.modifiers.attrs.iter().find(|a| a.name.name == "Model") else {
        return Vec::new();
    };
    let ty = &s.name.name;
    if !s.generics.is_empty() {
        diagnostics.push(error(s.name.span, ty, "is generic", "a model's records are of one type"));
        return Vec::new();
    }
    let Some(surface) = &s.surface else { return Vec::new() };
    let unique: Vec<&TypeMember> = surface
        .members
        .iter()
        .filter(|m| matches!(m.kind, TypeMemberKind::Stored { .. }) && is_unique(&m.modifiers.attrs))
        .collect();
    if unique.len() > 1 {
        diagnostics.push(error(unique[1].span, ty, "has two unique keys", "a second `@Attribute(.unique)`"));
        return Vec::new();
    }
    let key = match unique.first().map(|m| &m.kind) {
        Some(TypeMemberKind::Stored { name, .. }) => name.name.clone(),
        _ => "id".to_string(),
    };
    let Some(field) = s.fields.iter().find(|f| f.name.name == key) else {
        diagnostics.push(error(attr.span, ty, "has no key", "no `@Attribute(.unique)` property and no `id`"));
        return Vec::new();
    };
    if !is_string(&field.ty) {
        diagnostics.push(error(field.ty.span, ty, "has a key that is not a `String`", "not a `String`"));
        return Vec::new();
    }
    let mut g = Gen { span: s.name.span, names: BTreeSet::new() };
    let self_ty = g.named_type(ty, Vec::new());
    let store_ty = g.named_type("ModelStore", vec![self_ty]);
    let path = g.expr(ExprKind::KeyPath {
        root: Some(g.ident(ty)),
        path: vec![g.ident(&key)],
        chained: vec![false],
    });
    let ctor = g.name("modelStore");
    let name = g.str(ty);
    let mut args = vec![(None, name), (Some("key"), path)];
    // A `Codable` model's codec (`Post.self`): how a store that keeps records as text writes them.
    let codable = |c: &TypeExpr| matches!(&c.kind, TypeKind::Named { name, .. } if name.name == "Codable");
    if surface.conformances.iter().any(codable) {
        let owner = g.name(ty);
        let codec = g.expr(ExprKind::Field(Box::new(owner), g.ident("self")));
        args.push((Some("codec"), codec));
    }
    let value = g.call(ctor, args);
    let span = g.fresh();
    names.extend(g.names);
    vec![Item {
        visibility: item.visibility,
        modifiers: Modifiers::default(),
        kind: ItemKind::Const(ConstDecl {
            mutable: false,
            name: Ident { name: crate::extensions::mangle(ty, "store", true), span },
            ty: Some(store_ty),
            value,
            span,
        }),
        span,
    }]
}

/// The hooks `@Query` and `@PagedQuery` members lower onto (`parser::query`, `keyed_query`).
const QUERY_HOOKS: &[&str] = &[
    "useQuery",
    "useRecordQuery",
    "useSource",
    "useKeyedQuery",
    "useSelectedQuery",
    "useQuerySpec",
    "usePagedQuery",
];

/// A keyed query hook's reader with no renderer (`stdlib/Bloom/Data.bloom`), which the DOM
/// renderer calls in its place (`emit::dom`'s `dom_observe`): the same arguments, then
/// `onChange:` and `reusing:`.
pub fn query_observer(hook: &str) -> Option<&'static str> {
    match hook {
        "useKeyedQuery" => Some("observeKeyedQuery"),
        "useSelectedQuery" => Some("observeSelectedQuery"),
        "useQuerySpec" => Some("observeQuerySpec"),
        "usePagedQuery" => Some("observePagedQuery"),
        _ => None,
    }
}

/// What `@Query` members lowered onto (in the parser), to import as written names are:
/// the source never spells them. Built for the DOM, also each keyed query's reader with no
/// renderer (`query_observer`), which the DOM view calls.
pub fn query_names(file: &File, dom: bool) -> BTreeSet<String> {
    let mut names = BTreeSet::new();
    for item in &file.items {
        let ItemKind::View(view) = &item.kind else { continue };
        for member in &view.members {
            if let Member::Let(l) = member
                && let ExprKind::Call(call) = &l.value.kind
                && let ExprKind::Name(name) = &call.callee.kind
                && QUERY_HOOKS.contains(&name.as_str())
            {
                names.insert(name.clone());
                if let Some(observer) = query_observer(name).filter(|_| dom) {
                    names.insert(observer.to_string());
                }
                // A keyed query's declared type, wrapped (`QueryState<Feed>`).
                if let Some(TypeExpr { kind: TypeKind::Named { name: ty, .. }, .. }) = &l.ty
                    && matches!(ty.name.as_str(), "QueryState" | "PagedQueryState")
                {
                    names.insert(ty.name.clone());
                }
            }
        }
    }
    names
}
