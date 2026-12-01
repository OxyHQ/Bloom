//! Views, functions and statements.
//!
//! A `view(function X(props) { … })` is `view X(params) { members; body { … } }`:
//! the props type's fields are the parameters, the hooks and derived values
//! before the first `return` are members (`useState` is `@state`,
//! `useMemo`/`useCallback` are dropped: bloomc memoises), and the returns are
//! the body, an early `if (c) return A` becoming `if c { A } else { … }`.

use oxc_ast::ast::{
    Argument, ArrowFunctionExpression, AssignmentOperator, AssignmentTarget, BindingPattern, CallExpression,
    Declaration, Expression, FormalParameters, Function, ObjectPattern, PropertyKey, SimpleAssignmentTarget,
    Statement, TSSignature, TSType, TSTypeName, VariableDeclarationKind, VariableDeclarator,
};
use std::collections::HashSet;

use oxc_span::{GetSpan, Span};
use oxc_syntax::operator::{LogicalOperator, UnaryOperator};

use crate::expr::is_nothing;
use crate::module::{Setter, Tr, optional_ty};

/// A function's body: an arrow's expression or statements.
#[derive(Clone, Copy)]
pub enum Body<'b, 'a> {
    Expr(&'b Expression<'a>),
    Block(&'b [Statement<'a>], u32),
}

impl<'b, 'a> Body<'b, 'a> {
    fn of_arrow(arrow: &'b ArrowFunctionExpression<'a>) -> Self {
        match arrow.get_expression() {
            Some(e) => Body::Expr(e),
            None => Body::Block(arrow_statements(arrow), arrow_end(arrow)),
        }
    }

    fn of_function(f: &'b Function<'a>) -> Option<Self> {
        f.body.as_ref().map(|b| Body::Block(&b.statements, b.span.end))
    }
}

/// TanStack Query's hooks: a type argument is the data's type, not the result's.
const QUERY_HOOKS: &[&str] = &[
    "useQuery",
    "useInfiniteQuery",
    "useSuspenseQuery",
    "useSuspenseInfiniteQuery",
    "useMutation",
    "useQueries",
];

/// React hooks the codemod rewrites; every other React hook is a refusal.
fn react_hook(tr: &Tr, call: &CallExpression) -> Option<String> {
    match &call.callee {
        Expression::Identifier(id) => tr.react.get(id.name.as_str()).cloned(),
        Expression::StaticMemberExpression(m) => match &m.object {
            Expression::Identifier(id)
                if tr.react.get(id.name.as_str()).is_some_and(|e| e == "default" || e == "*") =>
            {
                Some(m.property.name.to_string())
            }
            _ => None,
        },
        _ => None,
    }
}

/// `infer_ret`'s answer when bloomc infers the result (a closure `let`).
const INFERRED: &str = "_";

impl Tr<'_> {
    // ---- views -----------------------------------------------------------------

    pub fn view_item(
        &mut self,
        name: &str,
        call: &CallExpression,
        vis: &'static str,
        body: &[Statement],
    ) -> String {
        let Expression::Identifier(callee) = &call.callee else { unreachable!("a view call") };
        let kind = match self.lang.get(callee.name.as_str()).map(String::as_str) {
            Some("screen") => "screen",
            Some("layout") => "layout",
            _ => "view",
        };
        // A `screen()` beside the file's default export (the route, `export default function
        // X()` drawing it inside a wrapper such as a feature gate): its chrome is the inner
        // screen's, and a file has one route. It waits on `ViewModifier` (the wrapper as a
        // modifier of the screen's content that also hides the chrome while it holds it back).
        // …unless the wrapper is a gate with a `.bloom` ViewModifier (`<Gate><X /></Gate>`): the
        // screen is the route's, `X().modifier(Gate())`, and the gate's held states hide its chrome.
        let gated = (kind == "screen" && !vis.contains("default"))
            .then(|| self.gated_route(body))
            .flatten()
            .filter(|g| g.screen == name);
        if let Some(gate) = gated {
            self.used.insert(gate.name.clone());
            if !self.gate_imports.iter().any(|(n, ..)| *n == gate.name) {
                self.gate_imports.push((gate.name.clone(), gate.specifier.clone(), gate.bloom.clone()));
            }
            let view = self.view_item(name, call, "pub default ", body);
            return gated_body(&view, &format!(".modifier({}({}))", gate.name, gate.args));
        }
        // …or a wrapper that draws a state of its own before the screen (`if (!c) return A;
        // return <X />;`): that is a file-local ViewModifier the screen applies.
        if kind == "screen"
            && !vis.contains("default")
            && let Some((test, held)) = local_gate(body, name)
        {
            let cond = self.expr(test);
            let held = self.expr(held);
            let held = if [" ? ", " ?? ", " || ", " && "].iter().any(|op| held.contains(op)) {
                format!("({held})")
            } else {
                held
            };
            let gate = format!("{name}Gate");
            let view = self.view_item(name, call, "pub default ", body);
            let modifier = format!(
                "/// What the route drew before its screen: a state of its own, without the screen.\n\
                 private struct {gate}: ViewModifier {{\n\
                 func body(content: Content) -> some View {{\n\
                 if {cond} {{ {held}.ownScreen() }} else {{ content }}\n}}\n}}\n\n"
            );
            return modifier + &gated_body(&view, &format!(".modifier({gate}())"));
        }
        // …unless the route only hands it its props (`<EventDetail id={id} key={…} />`): then it is
        // a view the route's screen draws, its chrome rising to that screen as a view's does.
        let handed = kind == "screen" && !vis.contains("default") && plain_route_draws(body, name);
        let kind = if handed { "view" } else { kind };
        if kind != "view"
            && !vis.contains("default")
            && body.iter().any(|s| matches!(s, Statement::ExportDefaultDeclaration(d)
                if !matches!(&d.declaration, oxc_ast::ast::ExportDefaultDeclarationKind::Identifier(i) if i.name == name)))
        {
            return self.refuse(
                "route:wrapped-screen",
                format!("the `screen()` `{name}` drawn inside the route's own wrapper"),
                call.span,
            );
        }
        if call.arguments.len() != 1 {
            return self.refuse("view:options", format!("`{}(…)` with options", callee.name), call.span);
        }
        match call.arguments[0].as_expression().map(|e| e.without_parentheses()) {
            Some(Expression::FunctionExpression(f)) => match Body::of_function(f) {
                Some(b) => self.view_decl(kind, name, vis, &f.params, b, body, f.span),
                None => self.refuse("view:body", "a view without a body", f.span),
            },
            Some(Expression::ArrowFunctionExpression(arrow)) => {
                self.view_decl(kind, name, vis, &arrow.params, Body::of_arrow(arrow), body, arrow.span)
            }
            Some(Expression::Identifier(id)) => {
                let target = body.iter().find_map(|s| match s {
                    Statement::FunctionDeclaration(f) if f.id.as_ref().is_some_and(|i| i.name == id.name) => {
                        Some(f)
                    }
                    _ => None,
                });
                match target.and_then(|f| Body::of_function(f).map(|b| (f, b))) {
                    Some((f, b)) => self.view_decl(kind, name, vis, &f.params, b, body, f.span),
                    None => self.refuse(
                        "view:wrapped",
                        format!("`view({})` of a function not in this module", id.name),
                        id.span,
                    ),
                }
            }
            _ => self.refuse("view:wrapped", "a view of something other than a function", call.span),
        }
    }

    /// An Expo Router route file (under `app/`): `layout` for `_layout`, else `screen`.
    pub fn route_kind(&self) -> Option<&'static str> {
        let path = self.filename.replace('\\', "/");
        let in_app = path.starts_with("app/") || path.starts_with("./app/") || path.contains("/app/");
        if !in_app {
            return None;
        }
        let stem = path.rsplit('/').next().unwrap_or_default();
        Some(if stem.starts_with("_layout") { "layout" } else { "screen" })
    }

    /// `export default function X()` in a route file, as `pub default screen X`.
    pub fn route_fn(&mut self, kind: &str, name: &str, f: &Function, module: &[Statement]) -> String {
        if !f.params.items.is_empty() {
            return self.refuse("route:props", format!("the route component `{name}` takes props"), f.span);
        }
        match Body::of_function(f) {
            Some(b) => {
                let view = self.view_decl(kind, name, "pub default ", &f.params, b, module, f.span);
                // A plain route component whose TS draws no Screen of Bloom's (`<Screen>`,
                // `Screen(…)`, `screen(…)`, `.ownScreen()`): its roots are surfaces of their own,
                // `.ownScreen()`, or the screen host would add chrome (a header, its inset) the TS
                // never drew.
                let text = &self.src[f.span.start as usize..f.span.end as usize];
                // A module `screen()` it hands props to is a view its chrome rises from.
                let draws_module_screen = screens_of(module)
                    .iter()
                    .any(|s| text.contains(&format!("<{s}")) || text.contains(&format!("{s}(")));
                // Bloom's TS `<Screen>` (`@oxy.so/bloom/screen`) kept as an element is that
                // component, which draws the screen itself: the route is a surface of its own, or
                // the language's host would draw a second Screen around it.
                let draws_ts_screen = self.import_sources.iter().any(|(local, source)| {
                    source == "@oxy.so/bloom/screen"
                        && local == "Screen"
                        && [" ", ">", "\n"].iter().any(|end| text.contains(&format!("<Screen{end}")))
                });
                if kind == "screen" && (draws_ts_screen || (!draws_screen(text) && !draws_module_screen)) {
                    gated_body(&view, ".ownScreen()")
                } else {
                    view
                }
            }
            None => self.refuse("fn:declare", "a function without a body", f.span),
        }
    }

    #[allow(clippy::too_many_arguments)]
    fn view_decl(
        &mut self,
        kind: &str,
        name: &str,
        vis: &'static str,
        params: &FormalParameters,
        fn_body: Body,
        module: &[Statement],
        span: Span,
    ) -> String {
        self.view_decl_typed(kind, name, vis, params, None, fn_body, module, span)
    }

    /// A view whose props type may come from elsewhere (`const X: React.FC<P> = (…) =>`).
    #[allow(clippy::too_many_arguments)]
    pub fn view_decl_typed(
        &mut self,
        kind: &str,
        name: &str,
        vis: &'static str,
        params: &FormalParameters,
        props_ty: Option<&TSType>,
        fn_body: Body,
        module: &[Statement],
        span: Span,
    ) -> String {
        let equal = self.pending_equal.take().or_else(|| self.equal_for.remove(name));
        self.scope = Default::default();
        let params = self.view_params(name, params, props_ty, module, span);
        let (members, body) = match fn_body {
            Body::Expr(e) => (String::new(), self.view_value(e)),
            Body::Block(statements, end) => self.view_members(statements, end),
        };
        // Written-out props with a TS destructure default: `name: T = value`.
        let params = if self.scope.field_defaults.is_empty() {
            params
        } else {
            let defaults = std::mem::take(&mut self.scope.field_defaults);
            self.view_defaults.insert(name.to_string(), defaults.clone());
            let fields = std::mem::take(&mut self.scope.props_field_types);
            let out: Vec<String> = fields
                .into_iter()
                .map(|(name, ty, optional)| match defaults.iter().find(|(k, _)| *k == name) {
                    Some((_, value)) => format!("{name}: {ty} = {value}"),
                    None if optional => format!("{name}: {} = none", optional_ty(&ty)),
                    None => format!("{name}: {ty}"),
                })
                .collect();
            Some(out.join(", "))
        };
        // A defaulted prop a caller may pass `undefined`, resolved before any member reads it.
        let resolved = std::mem::take(&mut self.scope.resolved_defaults);
        let members = match (resolved.is_empty(), members.is_empty()) {
            (true, _) => members,
            (false, true) => resolved.join("\n"),
            (false, false) => format!("{}\n{members}", resolved.join("\n")),
        };
        let members = match equal {
            Some(equal) if members.is_empty() => equal,
            Some(equal) => format!("{equal}\n\n{members}"),
            None => members,
        };
        self.scope = Default::default();
        let params = params.map_or(String::new(), |p| format!("({p})"));
        let members = if members.is_empty() { String::new() } else { format!("{members}\n\n") };
        format!("{vis}{kind} {name}{params} {{\n{members}body {{\n{body}\n}}\n}}")
    }

    /// A defaulted optional prop a caller may pass `undefined` (`durationDays={item.days}`, with
    /// `durationDays = 7` in the destructure): the stored property is `durationDays: T? = none`,
    /// and `let durationDaysOrDefault = durationDays ?? 7` is the view's first member, which every
    /// read of the prop reads (main's ruling: Swift's way, no `none`-means-default call).
    fn resolved_default(&mut self, field: &str, ty: &str, value: String) -> String {
        let resolved = format!("{field}OrDefault");
        // A local the destructure renamed (`{ durationDays: days = 7 }`) reads the resolved value too.
        for to in self.scope.renames.values_mut().filter(|to| to.as_str() == field) {
            *to = resolved.clone();
        }
        self.scope.renames.insert(field.to_string(), resolved.clone());
        self.scope.decl.insert(field.to_string(), optional_ty(ty));
        self.scope.decl.insert(resolved.clone(), ty.to_string());
        self.used.insert(resolved.clone());
        self.scope.resolved_defaults.push(format!("let {resolved} = {field} ?? {value}"));
        format!("{field}: {} = none", optional_ty(ty))
    }

    /// The props as parameters, from the props type's fields.
    fn view_params(
        &mut self,
        view: &str,
        params: &FormalParameters,
        props_ty: Option<&TSType>,
        module: &[Statement],
        span: Span,
    ) -> Option<String> {
        let param = match params.items.as_slice() {
            [] => return None,
            [param] => param,
            _ => {
                return Some(self.refuse(
                    "view:params",
                    "a view function with more than one parameter",
                    span,
                ));
            }
        };
        let Some(annotation) = param.type_annotation.as_ref().map(|t| &t.type_annotation).or(props_ty) else {
            return Some(self.refuse("view:untyped-props", "untyped props", param.span));
        };
        // `function X(props: P)` that hands `props` on whole (`<Y {...props} />`): `..props: P`
        // spreads P's fields and names the whole value.
        if let BindingPattern::BindingIdentifier(id) = &param.pattern
            && let TSType::TSTypeReference(reference) = annotation
            && reference.type_arguments.is_none()
            && let TSTypeName::IdentifierReference(ty) = &reference.type_name
            && crate::module::props_used_whole(self.src, span, &id.name)
        {
            self.scope.props = Some(id.name.to_string());
            // Its fields written out when the codemod can read them (2.0 has no `..props`): a
            // call that hands `props` on passes each (`Tr::whole_props_fields`).
            let fields: Option<Vec<(String, String, bool)>> = match local_object(module, &ty.name) {
                Some(members) => Some(members.iter().filter_map(|m| self.field(m)).collect()),
                None if self.imported.contains(ty.name.as_str()) => self
                    .external_props(&ty.name)
                    .map(|fields| fields.into_iter().map(|f| (f.name, f.ty, f.optional)).collect()),
                None => None,
            };
            if let Some(fields) = fields.filter(|f| !f.is_empty()) {
                let mut out = Vec::new();
                self.scope.props_field_types = fields.clone();
                for (name, ty, optional) in fields {
                    let declared = if optional { optional_ty(&ty) } else { ty.clone() };
                    self.scope.decl.insert(name.clone(), declared.clone());
                    out.push(if optional {
                        format!("{name}: {declared} = none")
                    } else {
                        format!("{name}: {ty}")
                    });
                    self.scope.props_fields.push(name);
                }
                return Some(out.join(", "));
            }
            self.scope.whole_props = true;
            let ty = self.name(&ty.name, ty.span);
            let name = self.bind_param(&id.name, id.span);
            return Some(format!("..{name}: {ty}"));
        }
        let mut spread = None;
        // Fields of a props type written in another TS file, written out (2.0 has no `..Props`).
        let mut external: Vec<crate::props::Field> = Vec::new();
        let mut members: Vec<&TSSignature> = match annotation {
            TSType::TSTypeLiteral(literal) => literal.members.iter().collect(),
            TSType::TSTypeReference(reference)
                if !matches!(&reference.type_name, TSTypeName::IdentifierReference(u)
                    if matches!(u.name.as_str(), "Pick" | "Omit") && reference.type_arguments.is_some()) =>
            {
                let TSTypeName::IdentifierReference(id) = &reference.type_name else {
                    return Some(self.refuse("view:props-type", "props of a qualified type", reference.span));
                };
                match local_object(module, &id.name) {
                    Some(members) => members,
                    // `interface P extends Q { … }` with `Q` imported: `..Q`, then P's own fields.
                    None if let Some((members, base)) = local_extends(module, &id.name)
                        && self.imported.contains(base.as_str())
                        && reference.type_arguments.is_none() =>
                    {
                        match self.external_props(&base) {
                            Some(fields) => external = fields,
                            None => spread = Some(self.name(&base, id.span)),
                        }
                        members
                    }
                    // Props typed elsewhere (`X.types.ts`): their fields written out when the
                    // codemod can read them, else spread in (`..XProps`, which stays 0.x).
                    None if self.imported.contains(id.name.as_str())
                        && reference.type_arguments.is_none() =>
                    {
                        match self.external_props(&id.name) {
                            Some(fields) => external = fields,
                            None => spread = Some(self.name(&id.name, id.span)),
                        }
                        Vec::new()
                    }
                    None => {
                        return Some(self.refuse(
                            "view:imported-props",
                            format!(
                                "props typed by `{}`, which is not an object type of this module",
                                id.name
                            ),
                            reference.span,
                        ));
                    }
                }
            }
            // `P & { label: string }`: the local object types' fields, and one imported
            // type's spread (`..P`). `Omit<P, 'k'>` alone is one such part.
            TSType::TSIntersectionType(_) | TSType::TSTypeReference(_) => {
                let parts: &[TSType] = match annotation {
                    TSType::TSIntersectionType(intersection) => &intersection.types,
                    one => std::slice::from_ref(one),
                };
                let mut members = Vec::new();
                for part in parts {
                    match part {
                        TSType::TSTypeLiteral(literal) => members.extend(literal.members.iter()),
                        TSType::TSTypeReference(r)
                            if r.type_arguments.is_none()
                                && let TSTypeName::IdentifierReference(id) = &r.type_name =>
                        {
                            if let Some(local) = local_object(module, &id.name) {
                                members.extend(local);
                            } else if let Some(interface) = local_interface(module, &id.name)
                                && let Some(fields) = self.imported_bases(interface)
                            {
                                // `interface P extends Omit<Q, 'k'>` with `Q` imported: Q's fields
                                // written out, then P's own.
                                for f in fields {
                                    external.retain(|e| e.name != f.name);
                                    external.push(f);
                                }
                                members.extend(interface.body.body.iter());
                            } else if self.imported.contains(id.name.as_str())
                                // `{ label, ...menu }: P & { label }` keeps P whole: `menu: P`.
                                && !matches!(&param.pattern, BindingPattern::ObjectPattern(o) if o.rest.is_some())
                                && let Some(fields) = self.external_props(&id.name)
                            {
                                // Written out (2.0 has no `..P`); a later part's field wins.
                                for f in fields {
                                    external.retain(|e| e.name != f.name);
                                    external.push(f);
                                }
                            } else if spread.is_none() && self.imported.contains(id.name.as_str()) {
                                spread = Some(self.name(&id.name, id.span));
                            } else {
                                return Some(self.refuse(
                                    "view:props-type",
                                    "props of an intersection of types from elsewhere",
                                    part.span(),
                                ));
                            }
                        }
                        // `Omit<P, 'k'>` of a local object type: its fields but those.
                        TSType::TSTypeReference(r)
                            if let TSTypeName::IdentifierReference(omit) = &r.type_name
                                && omit.name == "Omit"
                                && let Some(args) = &r.type_arguments
                                && let [TSType::TSTypeReference(base), keys] = args.params.as_slice()
                                && base.type_arguments.is_none()
                                && let TSTypeName::IdentifierReference(base) = &base.type_name
                                && let Some(local) = local_object(module, &base.name)
                                && let Some(omitted) = string_literals(keys) =>
                        {
                            members.extend(local.into_iter().filter(|m| match m {
                                TSSignature::TSPropertySignature(p) => {
                                    key_name(&p.key).is_none_or(|k| !omitted.contains(&k))
                                }
                                _ => true,
                            }));
                        }
                        // `Pick<P, 'a' | 'b'>` (or `Omit` of an imported P): P's fields, those or but those.
                        TSType::TSTypeReference(r)
                            if let TSTypeName::IdentifierReference(util) = &r.type_name
                                && matches!(util.name.as_str(), "Pick" | "Omit")
                                && let Some(args) = &r.type_arguments
                                && let [TSType::TSTypeReference(base), keys] = args.params.as_slice()
                                && base.type_arguments.is_none()
                                && let TSTypeName::IdentifierReference(base) = &base.type_name
                                && let Some(keys) = string_literals(keys) =>
                        {
                            let pick = util.name == "Pick";
                            let keep = |k: &str| keys.iter().any(|x| x == k) == pick;
                            if let Some(local) = local_object(module, &base.name) {
                                members.extend(local.into_iter().filter(|m| match m {
                                    TSSignature::TSPropertySignature(p) => {
                                        key_name(&p.key).is_none_or(|k| keep(&k))
                                    }
                                    TSSignature::TSMethodSignature(m) => {
                                        key_name(&m.key).is_none_or(|k| keep(&k))
                                    }
                                    _ => !pick,
                                }));
                            } else if self.imported.contains(base.name.as_str())
                                && let Some(fields) = self.external_props(&base.name)
                            {
                                for f in fields.into_iter().filter(|f| keep(&f.name)) {
                                    external.retain(|e| e.name != f.name);
                                    external.push(f);
                                }
                            } else if let Some(field) = self.native_style_pick(&base.name, pick, &keys) {
                                external.retain(|e| e.name != field.name);
                                external.push(field);
                            } else {
                                return Some(self.refuse(
                                    "view:props-type",
                                    "props of an intersection with a computed type",
                                    part.span(),
                                ));
                            }
                        }
                        other => {
                            return Some(self.refuse(
                                "view:props-type",
                                "props of an intersection with a computed type",
                                other.span(),
                            ));
                        }
                    }
                }
                // A field the intersection names twice (`Omit<P, 't'> & { profileData: ProfileData }`)
                // is its last one, TS's narrower.
                let mut seen = HashSet::new();
                let mut kept: Vec<_> = members
                    .into_iter()
                    .rev()
                    .filter(|m| match m {
                        TSSignature::TSPropertySignature(p) => {
                            key_name(&p.key).is_none_or(|k| seen.insert(k))
                        }
                        _ => true,
                    })
                    .collect();
                kept.reverse();
                kept
            }
            other => {
                return Some(self.refuse(
                    "view:props-type",
                    "props of an intersection or computed type",
                    other.span(),
                ));
            }
        };
        // Destructured props: their local names and defaults.
        let mut defaults: Vec<(String, &Expression)> = Vec::new();
        let mut rest_field: Option<String> = None;
        match &param.pattern {
            BindingPattern::BindingIdentifier(id) => self.scope.props = Some(id.name.to_string()),
            BindingPattern::ObjectPattern(pattern) => {
                // `{ label, ...menu }: P & { label }`: the rest is exactly the imported
                // type's fields when the pattern takes exactly the local ones: `..menu: P`.
                if let Some(rest) = &pattern.rest {
                    let own: Vec<String> = members
                        .iter()
                        .filter_map(|m| match m {
                            TSSignature::TSPropertySignature(p) => key_name(&p.key),
                            _ => None,
                        })
                        .collect();
                    let mut taken: Vec<String> =
                        pattern.properties.iter().filter_map(|p| key_name(&p.key)).collect();
                    let mut own_sorted = own.clone();
                    taken.sort();
                    own_sorted.sort();
                    match (&rest.argument, &spread) {
                        (BindingPattern::BindingIdentifier(id), Some(base))
                            if taken == own_sorted && taken.len() == pattern.properties.len() =>
                        {
                            // 2.0: the rest is one stored property of `P` (no `..menu`); a call's
                            // fields other than the own props are its record (`Tr::rest_args`).
                            let name = self.bind_param(&id.name, id.span);
                            self.rest_views.insert(view.to_string(), (name.clone(), taken.clone()));
                            rest_field = Some(format!("{name}: {base}"));
                            spread = None;
                        }
                        // `{ kind, ...visual }: P` with `interface P extends B` (B an object type
                        // here) and the rest exactly B's fields: the rest is one stored property
                        // of `B`, and B's fields are not the view's own.
                        (BindingPattern::BindingIdentifier(id), None)
                            if taken.len() == pattern.properties.len()
                                && let TSType::TSTypeReference(r) = annotation
                                && let TSTypeName::IdentifierReference(props_ty) = &r.type_name
                                && let Some(base) = local_base(module, &props_ty.name)
                                && let Some(base_members) = local_object(module, &base)
                                && let base_keys = base_members
                                    .iter()
                                    .filter_map(|m| match m {
                                        TSSignature::TSPropertySignature(p) => key_name(&p.key),
                                        _ => None,
                                    })
                                    .collect::<Vec<_>>()
                                && base_keys.len() == base_members.len()
                                && {
                                    let mut rest_keys: Vec<&String> =
                                        own.iter().filter(|k| !taken.contains(k)).collect();
                                    let mut sorted: Vec<&String> = base_keys.iter().collect();
                                    rest_keys.sort();
                                    sorted.sort();
                                    rest_keys == sorted && !taken.iter().any(|k| base_keys.contains(k))
                                } =>
                        {
                            let name = self.bind_param(&id.name, id.span);
                            self.rest_views.insert(view.to_string(), (name.clone(), taken.clone()));
                            self.rest_bases.insert(view.to_string(), base_keys.clone());
                            let ty = self.name(&base, id.span);
                            rest_field = Some(format!("{name}: {ty}"));
                            members.retain(|m| match m {
                                TSSignature::TSPropertySignature(p) => {
                                    key_name(&p.key).is_none_or(|k| !base_keys.contains(&k))
                                }
                                _ => true,
                            });
                        }
                        _ => {
                            return Some(self.refuse(
                                "view:rest-props",
                                "rest props `{ a, ...rest }` that are not exactly an imported props type",
                                pattern.span,
                            ));
                        }
                    }
                }
                for property in &pattern.properties {
                    let Some(key) = key_name(&property.key) else {
                        return Some(self.refuse(
                            "view:props-pattern",
                            "a computed prop name",
                            property.span,
                        ));
                    };
                    match &property.value {
                        BindingPattern::BindingIdentifier(local) => {
                            if local.name != key.as_str() {
                                self.scope.renames.insert(local.name.to_string(), key.clone());
                            }
                        }
                        BindingPattern::AssignmentPattern(a) => {
                            let BindingPattern::BindingIdentifier(local) = &a.left else {
                                return Some(self.refuse(
                                    "view:props-pattern",
                                    "a nested props pattern",
                                    property.span,
                                ));
                            };
                            if local.name != key.as_str() {
                                self.scope.renames.insert(local.name.to_string(), key.clone());
                            }
                            defaults.push((key, &a.right));
                        }
                        _ => {
                            return Some(self.refuse(
                                "view:props-pattern",
                                "a nested props pattern",
                                property.span,
                            ));
                        }
                    }
                }
            }
            _ => return Some(self.refuse("view:props-pattern", "an array props pattern", param.span)),
        }
        let mut out = Vec::new();
        if let Some(spread) = spread {
            let own = |key: &str| {
                members.iter().any(|m| matches!(m, TSSignature::TSPropertySignature(p) if key_name(&p.key).as_deref() == Some(key)))
            };
            if let Some((key, value)) = defaults.iter().find(|(key, _)| !own(key)) {
                return Some(self.refuse(
                    "view:spread-default",
                    format!("a default for `{key}`, a prop of an imported props type"),
                    value.span(),
                ));
            }
            out.push(format!("..{spread}"));
        }
        let own: Vec<String> = members
            .iter()
            .filter_map(|m| match m {
                TSSignature::TSPropertySignature(p) => key_name(&p.key),
                TSSignature::TSMethodSignature(m) => key_name(&m.key),
                _ => None,
            })
            .collect();
        for member in members {
            if let TSSignature::TSPropertySignature(p) = member
                && let Some(t) = &p.type_annotation
                && let TSType::TSTypeReference(r) = &t.type_annotation
                && let TSTypeName::IdentifierReference(id) = &r.type_name
                && let Some(key) = key_name(&p.key)
            {
                self.scope.types.insert(key, id.name.to_string());
            }
            let Some((field, ty, optional)) = self.field(member) else { continue };
            let default = defaults.iter().find(|(k, _)| *k == field).map(|(_, e)| *e);
            let declared = if optional && default.is_none() { optional_ty(&ty) } else { ty.clone() };
            self.scope.decl.insert(field.clone(), declared);
            let text = match (default, optional) {
                (Some(value), true) if passes_maybe_undefined(&self.filename, view, &field) => {
                    let value = self.typed_value(value, self.scope.types.get(&field).cloned());
                    self.resolved_default(&field, &ty, value)
                }
                (Some(value), _) => {
                    let value = self.typed_value(value, self.scope.types.get(&field).cloned());
                    format!("{field}: {ty} = {value}")
                }
                (None, true) => format!("{field}: {} = none", optional_ty(&ty)),
                (None, false) => format!("{field}: {ty}"),
            };
            out.push(text);
        }
        out.extend(rest_field);
        for field in external.into_iter().filter(|f| !own.contains(&f.name)) {
            let default = defaults.iter().find(|(k, _)| *k == field.name).map(|(_, e)| *e);
            let ty = field.ty;
            let declared = if field.optional && default.is_none() { optional_ty(&ty) } else { ty.clone() };
            self.scope.decl.insert(field.name.clone(), declared);
            let name = field.name;
            out.push(match (default, field.optional) {
                (Some(value), true) if passes_maybe_undefined(&self.filename, view, &name) => {
                    let value = self.expr(value);
                    self.resolved_default(&name, &ty, value)
                }
                (Some(value), _) => {
                    let value = self.expr(value);
                    format!("{name}: {ty} = {value}")
                }
                (None, true) => format!("{name}: {} = none", optional_ty(&ty)),
                (None, false) => format!("{name}: {ty}"),
            });
        }
        Some(out.join(", "))
    }

    /// `Pick<ViewProps, 'style'>` of React Native's props (`ViewProps`, `TextProps`,
    /// `ImageProps`): the `style` field, `StyleProp<ViewStyle>?` as a written `style?:` is.
    fn native_style_pick(&mut self, base: &str, pick: bool, keys: &[String]) -> Option<crate::props::Field> {
        let style = match base {
            "ViewProps" => "ViewStyle",
            "TextProps" => "TextStyle",
            "ImageProps" => "ImageStyle",
            _ => return None,
        };
        if !pick
            || keys != ["style"]
            || self.import_sources.get(base).map(String::as_str) != Some("react-native")
        {
            return None;
        }
        for ty in ["StyleProp", style] {
            self.used.insert(ty.to_string());
            if !self.imported.contains(ty) && !self.extra_imports.iter().any(|(_, t)| t == ty) {
                self.extra_imports.push(("react-native".to_string(), ty.to_string()));
            }
        }
        Some(crate::props::Field { name: "style".into(), ty: format!("StyleProp<{style}>"), optional: true })
    }

    /// The fields of a props type imported from another TS file, with the types they
    /// name imported here (`None`: they cannot be written out).
    pub fn external_props(&mut self, name: &str) -> Option<Vec<crate::props::Field>> {
        let specifier = self.import_sources.get(name)?.clone();
        let (fields, imports) = crate::props::external_fields(&self.path, &specifier, name)?;
        for (source, ty) in imports {
            if source == "react" {
                self.react_types.insert(ty);
                continue;
            }
            self.used.insert(ty.clone());
            if !self.imported.contains(&ty) && !self.extra_imports.contains(&(source.clone(), ty.clone())) {
                self.extra_imports.push((source, ty));
            }
        }
        Some(fields)
    }

    /// A value where a local union is expected: its string literal is the case.
    fn typed_value(&mut self, value: &Expression, ty: Option<String>) -> String {
        if let Expression::StringLiteral(s) = value
            && let Some(cases) = ty.and_then(|t| self.unions.get(&t))
            && cases.iter().any(|c| c == s.value.as_str().unwrap_or_default())
        {
            return format!(".{}", s.value.as_str().unwrap_or_default());
        }
        self.expr(value)
    }

    /// The view function's statements as members and a body.
    fn view_members(&mut self, statements: &[Statement], end: u32) -> (String, String) {
        let mut members: Vec<String> = Vec::new();
        let mut previous: Option<u32> = None;
        let mut skip_to = 0;
        // JS hoists a `function`: one read above its place is translated there, Swift's local
        // functions being seen from their place on (when it reads nothing declared from there).
        let declared: Vec<Vec<String>> = statements.iter().map(declared_names).collect();
        let mut hoisted: HashSet<usize> = HashSet::new();
        for (i, statement) in statements.iter().enumerate() {
            if i < skip_to || hoisted.contains(&i) {
                continue;
            }
            for (j, later) in statements.iter().enumerate().skip(i + 1) {
                let Statement::FunctionDeclaration(f) = later else { continue };
                let (Some(id), Some(body)) = (&f.id, Body::of_function(f)) else { continue };
                if hoisted.contains(&j) || !referenced_names(statement).contains(id.name.as_str()) {
                    continue;
                }
                let reads = referenced_names(later);
                let blocked = declared[i..]
                    .iter()
                    .flatten()
                    .any(|n| n != id.name.as_str() && reads.contains(n.as_str()));
                if blocked {
                    continue;
                }
                let note = self.note(f.span.start);
                let name = id.name.to_string();
                self.scope.member_fns.insert(name.clone());
                let text = self.fn_text(
                    &name,
                    "",
                    f.r#async,
                    &f.params,
                    f.return_type.as_deref().map(|t| &t.type_annotation),
                    body,
                );
                members.push(format!("{note}{}{text}", self.take_reviews()));
                hoisted.insert(j);
            }
            let span = statement.span();
            // `let x = init` and the statements after it that build `x` (`if (c) x = …`,
            // `xs.push(…)`): one value, computed by a closure called in place.
            if let Some((name, last)) = self.built_value(statements, i) {
                let note = self.note(span.start);
                let blank = previous.is_some_and(|p| self.blank_between(p, span.start));
                previous = Some(statements[last].span().end);
                skip_to = last + 1;
                let member = self.built_member(&name, statements, i, last);
                let member = self.take_reviews() + &member;
                if blank {
                    members.push(String::new());
                }
                members.push(format!("{note}{member}"));
                continue;
            }
            let returns = match statement {
                Statement::ReturnStatement(_) => true,
                Statement::IfStatement(s) => branch_returns(&s.consequent),
                _ => false,
            };
            if returns {
                let body = self.view_lines(&statements[i..], end);
                return (members.join("\n"), body);
            }
            let note = self.note(span.start);
            let blank = previous.is_some_and(|p| self.blank_between(p, span.start));
            previous = Some(span.end);
            let member = match statement {
                // `if (prev !== x) { setPrev(x); setY(…) }`: state adjusted while drawing,
                // an effect after the render here (its test re-checked there).
                Statement::IfStatement(s) if only_state_writes(self, statement) => {
                    let _ = s;
                    let saved = self.scope.clone();
                    let text = self.block_stmts(std::slice::from_ref(statement), span.end, false);
                    self.scope = saved;
                    self.review(
                        "TS adjusted state while drawing; here an effect does it after the render (one render with the earlier state)"
                            .into(),
                    );
                    format!("{}effect {{\n{text}\n}}", self.take_reviews())
                }
                // `if (q.isError) logger.warn(…)` while drawing: what TS did on each render the test
                // held, done after the render it turns true in.
                Statement::IfStatement(s) if s.alternate.is_none() && only_side_calls(&s.consequent) => {
                    let saved = self.scope.clone();
                    let id = self.expr(&s.test);
                    let text = self.block_stmts(std::slice::from_ref(statement), span.end, false);
                    self.scope = saved;
                    self.review(
                        "TS did this on every render while the test held; here after the render it turns true in".into(),
                    );
                    format!("{}effect(id: {id}) {{\n{text}\n}}", self.take_reviews())
                }
                Statement::VariableDeclaration(v) => {
                    if v.kind != VariableDeclarationKind::Const {
                        self.refuse(
                            "view:mutable",
                            "a `let` in a view (a view's values are immutable)",
                            v.span,
                        )
                    } else {
                        let parts: Vec<String> = v.declarations.iter().map(|d| self.member(d)).collect();
                        parts.into_iter().filter(|p| !p.is_empty()).collect::<Vec<_>>().join("\n")
                    }
                }
                Statement::FunctionDeclaration(f) => match (&f.id, Body::of_function(f)) {
                    (Some(id), Some(body)) => {
                        let name = id.name.to_string();
                        self.scope.member_fns.insert(name.clone());
                        self.fn_text(
                            &name,
                            "",
                            f.r#async,
                            &f.params,
                            f.return_type.as_deref().map(|t| &t.type_annotation),
                            body,
                        )
                    }
                    _ => self.refuse("fn:anonymous", "an anonymous function", f.span),
                },
                Statement::ExpressionStatement(s) => match &s.expression {
                    Expression::CallExpression(call)
                        if react_hook(self, call).as_deref() == Some("useEffect") =>
                    {
                        self.effect(call)
                    }
                    // `useLayoutEffect`: 2.0's effects run after the frame is drawn, not before.
                    Expression::CallExpression(call)
                        if react_hook(self, call).as_deref() == Some("useLayoutEffect") =>
                    {
                        self.review(
                            "TS ran this before the frame was drawn (`useLayoutEffect`); 2.0's effects run after it".into(),
                        );
                        self.effect(call)
                    }
                    Expression::CallExpression(call) if react_hook(self, call).is_some() => {
                        let hook = react_hook(self, call).unwrap_or_default();
                        self.refuse(&format!("react:{hook}"), format!("React's `{hook}`"), call.span)
                    }
                    // `useFocusEffect(useCallback(() => { … }, deps))`: the callback is a
                    // member `fn` (memoised on what it reads, as the deps did), handed to the hook.
                    Expression::CallExpression(call)
                        if let Expression::Identifier(hook) = &call.callee
                            && is_hook_name(&hook.name)
                            && let [Argument::CallExpression(inner)] = call.arguments.as_slice()
                            && react_hook(self, inner).as_deref() == Some("useCallback")
                            && let Some(Argument::ArrowFunctionExpression(arrow)) =
                                inner.arguments.first()
                            && arrow.params.items.is_empty()
                            && !arrow.r#async
                            && arrow.get_expression().is_none()
                            && {
                                let mut returns = Vec::new();
                                collect_returns(arrow_statements(arrow), &mut returns);
                                returns.iter().all(|r| r.argument.is_none())
                            } =>
                    {
                        let base = hook.name.trim_start_matches("use");
                        let mut name = format!("{}{}Callback", base[..1].to_lowercase(), &base[1..]);
                        while self.scope.member_fns.contains(&name) {
                            name.push('_');
                        }
                        self.scope.member_fns.insert(name.clone());
                        if let Some(deps) = inner.arguments.get(1) {
                            let span = deps.span();
                            self.comments.skip_within(span.start, span.end);
                        }
                        let mut f =
                            self.fn_text(&name, "", false, &arrow.params, None, Body::of_arrow(arrow));
                        // React Navigation's effect callback returns its cleanup or nothing.
                        if hook.name == "useFocusEffect"
                            && let Some(open) = f.find(") {")
                            && f.ends_with('}')
                        {
                            f = format!(
                                "{}) -> (() -> Unit)? {{{}\nreturn none\n}}",
                                &f[..open],
                                &f[open + 3..f.len() - 1]
                            );
                        }
                        let hook = self.name(&hook.name, hook.span);
                        format!("{f}\nlet _ = {hook}({name})")
                    }
                    // `latest.current = value` while drawing (a ref kept to the render's value, read
                    // later by a stable handler): set after each render whose value changed.
                    Expression::AssignmentExpression(a)
                        if a.operator == oxc_syntax::operator::AssignmentOperator::Assign
                            && let AssignmentTarget::StaticMemberExpression(m) = &a.left
                            && m.property.name == "current"
                            && matches!(&m.object, Expression::Identifier(o) if self.scope.refs.contains(o.name.as_str())) =>
                    {
                        let saved = self.scope.clone();
                        let id = self.expr(&a.right);
                        let text = self.block_stmts(std::slice::from_ref(statement), span.end, false);
                        self.scope = saved;
                        self.review(
                            "TS set the ref while drawing; here after the render that changed its value"
                                .into(),
                        );
                        format!("{}effect(id: {id}) {{\n{text}\n}}", self.take_reviews())
                    }
                    // A TS hook called for what it does: a member whose value is unused.
                    Expression::CallExpression(call) if matches!(&call.callee, Expression::Identifier(id) if is_hook_name(&id.name)) =>
                    {
                        format!("let _ = {}", self.expr(&s.expression))
                    }
                    _ => self.refuse(
                        "view:statement",
                        "a statement in a view body (a view computes, it does not do)",
                        s.span,
                    ),
                },
                other => self.refuse("view:statement", "a statement in a view body", other.span()),
            };
            if member.is_empty() {
                members.push(note.trim_end().to_string());
                continue;
            }
            if blank {
                members.push(String::new());
            }
            let reviews = self.take_reviews();
            members.push(format!("{note}{reviews}{member}"));
        }
        let body = self.refuse("view:no-return", "a view that does not return", Span::new(end, end));
        (members.join("\n"), body)
    }

    /// One `const` of a view body as a member.
    fn member(&mut self, d: &VariableDeclarator) -> String {
        let Some(init) = &d.init else {
            return self.refuse("view:uninitialised", "a constant without a value", d.span);
        };
        let init = init.without_parentheses();
        if let Expression::CallExpression(call) = init
            && let Some(hook) = react_hook(self, call)
        {
            return self.react_member(d, call, &hook);
        }
        match (&d.id, init) {
            (BindingPattern::BindingIdentifier(id), Expression::ArrowFunctionExpression(arrow)) => {
                let name = id.name.to_string();
                // `const f: Reporter = (event, position) => …`: its type types its parameters.
                if let Some(t) = &d.type_annotation
                    && let Some(text) = self.typed_closure(&name, id.span, &t.type_annotation, arrow)
                {
                    return text;
                }
                self.scope.member_fns.insert(name.clone());
                self.arrow_fn(&name, "", arrow)
            }
            (BindingPattern::ObjectPattern(pattern), Expression::Identifier(source))
                if self.scope.props.as_deref() == Some(source.name.as_str()) =>
            {
                // `const { a, b: c } = props`: the parameters are already in scope.
                let mut lines = Vec::new();
                for property in &pattern.properties {
                    if let (Some(key), BindingPattern::BindingIdentifier(local)) =
                        (key_name(&property.key), &property.value)
                    {
                        if local.name != key.as_str() {
                            self.scope.renames.insert(local.name.to_string(), key);
                        }
                    } else if let (Some(key), BindingPattern::AssignmentPattern(a)) =
                        (key_name(&property.key), &property.value)
                        && let BindingPattern::BindingIdentifier(local) = &a.left
                    {
                        // `{ isNested = false } = props` of written-out props, a constant default:
                        // the stored property's own (`Scope::field_defaults`).
                        if local.name == key.as_str()
                            && self.scope.props_fields.contains(&key)
                            && is_constant(&a.right)
                        {
                            let value = self.expr(&a.right);
                            self.scope.field_defaults.push((key, value));
                            continue;
                        }
                        // `{ isNested = false } = props`: the prop, or the default when absent.
                        let value = self.expr(&a.right);
                        self.scope.renames.remove(local.name.as_str());
                        let name = self.bind(&local.name, local.span);
                        self.scope.decl.remove(&name);
                        lines.push(format!("let {name} = {key} ?? {value}"));
                    } else {
                        return self.refuse(
                            "view:props-pattern",
                            "a nested or defaulted props pattern",
                            property.span,
                        );
                    }
                }
                if pattern.rest.is_some() {
                    return self.refuse("view:rest-props", "rest props `{ a, ...rest }`", pattern.span);
                }
                lines.join("\n")
            }
            _ => self.let_decl(d, init, true),
        }
    }

    /// `const [v, setV] = useState<T>(init)` in a hook function: its hook-local state,
    /// `@State var v: T = init`, read as `v` and written as `v = …` (`setV(x)` and `setV(f)`
    /// are assignments, as a view's `@state` setter calls are).
    fn hook_state(&mut self, pattern: &oxc_ast::ast::ArrayPattern, call: &CallExpression) -> String {
        let identity = |e: &Expression| {
            matches!(
                e.without_parentheses(),
                Expression::ObjectExpression(_) | Expression::ArrayExpression(_)
            )
        };
        let held = match call.arguments.first().and_then(|a| a.as_expression()) {
            Some(Expression::ArrowFunctionExpression(arrow)) => arrow.get_expression().is_some_and(identity),
            Some(e) => {
                identity(e)
                    && matches!(e.without_parentheses(), Expression::ObjectExpression(o) if o.properties.is_empty())
            }
            None => false,
        };
        if held {
            return self.hook_state_ts(pattern, call);
        }
        if pattern.rest.is_some() || pattern.elements.len() > 2 {
            return self.refuse(
                "react:useState",
                "`useState` destructured beyond `[value, setValue]`",
                pattern.span,
            );
        }
        let mut names = Vec::new();
        for i in 0..2 {
            names.push(match pattern.elements.get(i) {
                Some(Some(BindingPattern::BindingIdentifier(id))) => (id.name.to_string(), id.span),
                None | Some(None) => ("_".to_string(), pattern.span),
                Some(Some(other)) => {
                    return self.refuse("react:useState", "a nested `useState` pattern", other.span());
                }
            });
        }
        if names[0].0 == "_" {
            return self.refuse("react:useState", "`useState` without a value name", pattern.span);
        }
        let value = self.bind(&names[0].0, names[0].1);
        if names[1].0 != "_" {
            self.scope.setters.insert(names[1].0.clone(), Setter { state: value.clone() });
        }
        let arg = call.arguments.first().and_then(|a| a.as_expression());
        let ty = match call.type_arguments.as_ref().and_then(|a| a.params.first()) {
            Some(t) if arg.is_none() => Some(optional_ty(&self.ty(t))),
            Some(t) => Some(self.ty(t)),
            None => match arg.map(|a| a.without_parentheses()) {
                Some(Expression::NumericLiteral(_)) => Some("Float".into()),
                _ => None,
            },
        };
        let init = match arg {
            // `useState(() => …)`: the value the closure gives, computed once.
            Some(Expression::ArrowFunctionExpression(arrow)) if arrow.params.items.is_empty() => {
                match arrow.get_expression() {
                    Some(e) => self.expr(e),
                    None => {
                        let saved = self.scope.clone();
                        let body = self.block_stmts(arrow_statements(arrow), arrow_end(arrow), true);
                        self.scope = saved;
                        format!("{{\n{body}\n}}()")
                    }
                }
            }
            Some(e) => self.expr(e),
            None if ty.as_deref().is_some_and(|t| t.ends_with('?')) => "none".into(),
            None => {
                return self.refuse("react:useState", "`useState()` without an initial value", call.span);
            }
        };
        let name = self.name(&value, pattern.span);
        match ty {
            Some(ty) => format!("@State var {name}: {ty} = {init}"),
            None => format!("@State var {name} = {init}"),
        }
    }

    /// Whether every read of the `useQueryClient()` bound to `name` is one
    /// `QueryCache.shared` spells (`crate::expr` writes them): `name.invalidateQueries({ queryKey:
    /// k })`, with `exact: true` or `refetchType: 'none'`, awaited or not.
    pub fn query_client_reads(&self, name: &str) -> bool {
        if self.hook_fn || !crate::expr::swift_forms() || self.imported.contains("QueryCache") {
            return false;
        }
        let decl = format!("const {name} = useQueryClient()");
        let reads: Vec<usize> = self
            .src
            .match_indices(name)
            .filter(|(i, _)| {
                let before = self.src[..*i].chars().next_back();
                let after = self.src[i + name.len()..].chars().next();
                let word = |c: Option<char>| c.is_some_and(|c| c.is_alphanumeric() || c == '_' || c == '$');
                let line = self.src[..*i].rsplit('\n').next().unwrap_or("").trim_start();
                let comment = line.starts_with("//") || line.starts_with('*') || line.starts_with("/*");
                !word(before) && before != Some('.') && !word(after) && !comment
            })
            .map(|(i, _)| i)
            .collect();
        reads.iter().all(|&i| {
            let rest = &self.src[i + name.len()..];
            self.src[..i + name.len()].ends_with(&decl[..decl.len() - " = useQueryClient()".len()])
                && rest.starts_with(" = useQueryClient()")
                || rest.starts_with(".invalidateQueries({ queryKey: ")
                    && rest.find("})").is_some_and(|end| {
                        let inner = &rest[".invalidateQueries({ queryKey: ".len()..end];
                        !inner.contains("predicate") && !inner.contains("type:")
                    })
                // `invalidateQueries({ queryKey })`, a local key by its own name.
                || rest.starts_with(".invalidateQueries({ queryKey })")
                // A dependency list's element (`[queryClient, key]`).
                || matches!(self.src[..i].trim_end().chars().next_back(), Some('[' | ','))
                    && matches!(rest.trim_start().chars().next(), Some(']' | ','))
        })
    }

    /// TanStack's `useMutation({ mutationFn: (x: T) => f(x), onSuccess, onError, onSettled })` in a
    /// view: Bloom's `Mutation` (#1195), `@State private var m = Mutation(onSuccess: { data, x in … })
    /// { (x: T) in try await f(x) }`, with `m.mutate(x)` as `m.start(x)`, `await
    /// m.mutateAsync(x)` as `try await m(x)` and `m.isPending` as itself.
    fn keyed_mutation(&mut self, d: &VariableDeclarator, init: &Expression) -> Option<String> {
        let Expression::CallExpression(call) = init.without_parentheses() else { return None };
        if self.hook_fn
            || self.closures > 0
            || !crate::expr::swift_forms()
            || self.import_sources.get("useMutation").map(String::as_str) != Some("@tanstack/react-query")
            || !matches!(&call.callee, Expression::Identifier(id) if id.name == "useMutation")
        {
            return None;
        }
        let BindingPattern::BindingIdentifier(id) = &d.id else { return None };
        let [Argument::ObjectExpression(o)] = call.arguments.as_slice() else { return None };
        // Every read: `m.mutate(x)`, `m.mutateAsync(x)` awaited, `m.isPending`, `m.error`.
        let name = id.name.as_str();
        let ok_read = |i: usize| {
            let rest = &self.src[i + name.len()..];
            rest.starts_with(".mutate(")
                || rest.starts_with(".isPending")
                || rest.starts_with(".error")
                || rest.starts_with(".isError")
                || rest.starts_with(".variables")
                || rest.starts_with(".mutateAsync(") && self.src[..i].ends_with("await ")
                || rest.starts_with(" = useMutation")
                // A dependency list's element (`[t, unban]`).
                || matches!(self.src[..i].trim_end().chars().next_back(), Some('[' | ','))
                    && matches!(rest.trim_start().chars().next(), Some(']' | ','))
        };
        let word = |c: Option<char>| c.is_some_and(|c| c.is_alphanumeric() || c == '_' || c == '$');
        if !self.src.match_indices(name).all(|(i, _)| {
            word(self.src[..i].chars().next_back())
                || self.src[..i].ends_with('.')
                || word(self.src[i + name.len()..].chars().next())
                || ok_read(i)
        }) {
            return None;
        }
        // `m.mutate(x, { onSuccess })`: a call's own handlers are not Bloom's.
        if self.src.contains(&format!("{name}.mutate(")) {
            let at = self.src.find(&format!("{name}.mutate("))?;
            let line = &self.src[at..self.src[at..].find('\n').map_or(self.src.len(), |e| at + e)];
            if line.contains("{ on") {
                return None;
            }
        }
        let input_arg = call.type_arguments.as_ref().and_then(|a| a.params.get(2));
        let input_ty = input_arg.map(|t| self.ty(t));
        let mut handlers = Vec::new();
        let (mut mutation_fn, mut on_mutate) = (None, None);
        for property in &o.properties {
            let oxc_ast::ast::ObjectPropertyKind::ObjectProperty(p) = property else { return None };
            let key = key_name(&p.key)?;
            let Expression::ArrowFunctionExpression(arrow) = &p.value else { return None };
            match key.as_str() {
                "mutationFn" => {
                    mutation_fn = Some(&**arrow);
                    continue;
                }
                "onMutate" => {
                    on_mutate = Some(&**arrow);
                    continue;
                }
                _ => {}
            }
            let saved = self.scope.clone();
            let mut names = Vec::new();
            for param in &arrow.params.items {
                let BindingPattern::BindingIdentifier(pid) = &param.pattern else {
                    self.scope = saved;
                    return None;
                };
                names.push(self.bind_param(&pid.name, pid.span));
            }
            let text = match key.as_str() {
                "onSuccess" | "onError" | "onSettled" => {
                    let arity = if key == "onSettled" { 0 } else { 2 };
                    if names.len() > arity {
                        self.scope = saved;
                        return None;
                    }
                    let mut params = names.clone();
                    while params.len() < arity {
                        params.push("_".into());
                    }
                    let body = self.closure_body(arrow);
                    let head =
                        if params.is_empty() { String::new() } else { format!(" {} in", params.join(", ")) };
                    format!("{key}: {{{head}\n{body}\n}}")
                }
                _ => {
                    self.scope = saved;
                    return None;
                }
            };
            self.scope = saved;
            handlers.push(text);
        }
        // `m.variables` (the last call's input, TanStack's): a state the perform's start sets.
        let variables = self.src.contains(&format!("{name}.variables")).then(|| format!("{name}Variables"));
        let (perform, ty) =
            self.mutation_perform(mutation_fn?, on_mutate, input_arg, input_ty, variables.as_deref())?;
        crate::expr::wrote_swift_form();
        let bound = self.bind(&id.name, id.span);
        self.scope.mutations.insert(bound.clone());
        let args = if handlers.is_empty() { String::new() } else { format!("({})", handlers.join(", ")) };
        let state = match variables {
            Some(v) => format!("@state {v}: {} = none\n", crate::module::optional_ty(&ty)),
            None => String::new(),
        };
        Some(format!("{state}@state {bound} = Mutation{args} {perform}"))
    }

    /// A mutation's `perform`, `{ (x: T) in try await f(x) }`, from TanStack's `mutationFn`:
    /// its input one name, or TS's destructured object (`({ id, action }: { id: string; action:
    /// JobAction })`, a record bound by its pattern, `{ (arg: { … }) in let { id, action } = arg …`).
    /// `onMutate` (TanStack runs it before `mutationFn`) is the perform's start, its parameter
    /// bound to the same input; its result is TanStack's context, which only a handler's third
    /// parameter reads (refused). `o[action](id)` over a local union is a `switch` of its cases.
    fn mutation_perform(
        &mut self,
        arrow: &oxc_ast::ast::ArrowFunctionExpression,
        on_mutate: Option<&oxc_ast::ast::ArrowFunctionExpression>,
        input_arg: Option<&TSType>,
        input_ty: Option<String>,
        variables: Option<&str>,
    ) -> Option<(String, String)> {
        let saved = self.scope.clone();
        let out = self.mutation_perform_in(arrow, on_mutate, input_arg, input_ty, variables);
        self.scope = saved;
        out
    }

    fn mutation_perform_in(
        &mut self,
        arrow: &oxc_ast::ast::ArrowFunctionExpression,
        on_mutate: Option<&oxc_ast::ast::ArrowFunctionExpression>,
        input_arg: Option<&TSType>,
        input_ty: Option<String>,
        variables: Option<&str>,
    ) -> Option<(String, String)> {
        let [param] = arrow.params.items.as_slice() else { return None };
        let annotation = param.type_annotation.as_ref().map(|t| &t.type_annotation).or(input_arg);
        let ty = match param.type_annotation.as_ref() {
            Some(t) => self.ty(&t.type_annotation),
            None => input_ty?,
        };
        // The input's fields that are a local union (`action: JobAction`), for `o[action](…)`.
        let union_fields: Vec<(String, String)> = match annotation {
            Some(TSType::TSTypeLiteral(literal)) => literal
                .members
                .iter()
                .filter_map(|m| match m {
                    oxc_ast::ast::TSSignature::TSPropertySignature(p) if !p.optional => {
                        let field = key_name(&p.key)?;
                        let Some(TSType::TSTypeReference(r)) =
                            p.type_annotation.as_ref().map(|t| &t.type_annotation)
                        else {
                            return None;
                        };
                        let oxc_ast::ast::TSTypeName::IdentifierReference(alias) = &r.type_name else {
                            return None;
                        };
                        self.union_cases
                            .contains_key(alias.name.as_str())
                            .then(|| (field, alias.name.to_string()))
                    }
                    _ => None,
                })
                .collect(),
            _ => Vec::new(),
        };
        // The fields TS's pattern names, by their TS names: (field, local).
        let pattern_fields = |pattern: &oxc_ast::ast::ObjectPattern| -> Option<Vec<(String, String)>> {
            if pattern.rest.is_some() {
                return None;
            }
            pattern
                .properties
                .iter()
                .map(|p| match &p.value {
                    BindingPattern::BindingIdentifier(local) => {
                        Some((key_name(&p.key)?, local.name.to_string()))
                    }
                    _ => None,
                })
                .collect()
        };
        let mut start = Vec::new();
        let (input, fields) = match &param.pattern {
            BindingPattern::BindingIdentifier(pid) => (self.bind_param(&pid.name, pid.span), None),
            BindingPattern::ObjectPattern(pattern) => {
                let fields = pattern_fields(pattern)?;
                for (field, local) in &fields {
                    if let Some((_, alias)) = union_fields.iter().find(|(f, _)| f == field) {
                        self.scope.types.insert(local.clone(), alias.clone());
                    }
                }
                let pattern = self.record_pattern(pattern);
                start.push(format!("let {pattern} = arg"));
                ("arg".to_string(), Some(fields))
            }
            _ => return None,
        };
        if let Some(v) = variables {
            start.insert(0, format!("{v} = {input}"));
        }
        if let Some(m) = on_mutate {
            match m.params.items.as_slice() {
                [] => {}
                [p] => match (&p.pattern, &fields, &param.pattern) {
                    (BindingPattern::BindingIdentifier(id), None, BindingPattern::BindingIdentifier(own))
                        if id.name == own.name => {}
                    (BindingPattern::BindingIdentifier(id), _, _) => {
                        let name = self.bind_param(&id.name, id.span);
                        start.push(format!("let {name} = {input}"));
                    }
                    // `({ id }) => …` of the fields the perform's pattern binds, by the same names.
                    (BindingPattern::ObjectPattern(op), Some(fields), _) => {
                        let mine = pattern_fields(op)?;
                        if !mine.iter().all(|f| fields.contains(f)) {
                            return None;
                        }
                    }
                    (BindingPattern::ObjectPattern(op), None, _) => {
                        let pattern = self.record_pattern(op);
                        start.push(format!("let {pattern} = {input}"));
                    }
                    _ => return None,
                },
                _ => return None,
            }
            start.push(self.closure_body(m));
        }
        let propagate = std::mem::replace(&mut self.propagate, false);
        self.closures += 1;
        let body = match arrow.get_expression() {
            Some(e) => {
                let e = match e.without_parentheses() {
                    Expression::AwaitExpression(a) => &a.argument,
                    other => other,
                };
                match self.union_member_call(e) {
                    Some(switch) => switch,
                    None => format!("try await {}", self.expr(e)),
                }
            }
            None => self.block_stmts(arrow_statements(arrow), arrow_end(arrow), true),
        };
        self.closures -= 1;
        self.propagate = propagate;
        start.push(body);
        Some((format!("{{ ({input}: {ty}) in\n{}\n}}", start.join("\n")), ty))
    }

    /// `o[action](id)` where `action` is a local union (`'publish' | 'pause'`): a `switch` that
    /// calls each case's method, `case "publish": return try await o.publish(id)` (a literal of
    /// the union, as the enum pass reads it when it makes the union an enum).
    fn union_member_call(&mut self, e: &Expression) -> Option<String> {
        let Expression::CallExpression(call) = e.without_parentheses() else { return None };
        let Expression::ComputedMemberExpression(m) = &call.callee else { return None };
        let Expression::Identifier(key) = &m.expression else { return None };
        let union = self.scope.types.get(key.name.as_str())?.clone();
        let cases = self.union_cases.get(&union)?.clone();
        let ident = |c: &str| {
            c.chars().next().is_some_and(|f| f.is_ascii_alphabetic() || f == '_')
                && c.chars().all(|c| c.is_ascii_alphanumeric() || c == '_')
        };
        if cases.is_empty() || !cases.iter().all(|c| ident(c)) || call.optional || m.optional {
            return None;
        }
        let object = self.expr(&m.object);
        let subject = self.expr(&m.expression);
        let args: Vec<String> =
            call.arguments.iter().map(|a| a.as_expression().map(|a| self.expr(a))).collect::<Option<_>>()?;
        let args = args.join(", ");
        let arms: Vec<String> =
            cases.iter().map(|c| format!("case \"{c}\": return try await {object}.{c}({args})")).collect();
        Some(format!("switch {subject} {{\n{}\n}}", arms.join("\n")))
    }

    /// TanStack's `useQuery({ queryKey, queryFn, … })` in a view: Bloom's keyed query (#1195),
    ///
    /// ```text
    /// @Query(key: k, enabled: e, staleTime: .minutes(5), retry: .count(1))
    /// private var query = { signal in try await f(x) }
    /// ```
    ///
    /// its `QueryState` read as TanStack's result was (`data` is `value`, `isPending` is
    /// `isLoading`, v5's `isLoading` is `isLoading && isFetching`). A destructured result
    /// (`const { data: xs = [], isPending } = useQuery<T>(…)`) is a `@Query` named for it and one
    /// `let` per field. Only the options and fields `Tr::scan_tanstack` vetted, in a view.
    fn keyed_query(&mut self, d: &VariableDeclarator, init: &Expression) -> Option<String> {
        let Expression::CallExpression(call) = init.without_parentheses() else { return None };
        if self.hook_fn
            || self.closures > 0
            || !crate::expr::swift_forms()
            || !self.tanstack.contains(&call.span.start)
            || !matches!(&call.callee, Expression::Identifier(id) if id.name == "useQuery" || id.name == "useInfiniteQuery")
        {
            return None;
        }
        // `useInfiniteQuery`: Bloom's `@PagedQuery(key:, initialPage:, nextPage:)`.
        let paged = matches!(&call.callee, Expression::Identifier(id) if id.name == "useInfiniteQuery");
        if paged && !paged_queries() {
            return None;
        }
        let [Argument::ObjectExpression(o)] = call.arguments.as_slice() else { return None };
        let ty = call.type_arguments.as_ref().and_then(|a| a.params.first()).map(|t| self.ty(t));
        // The query's name, and the `let`s of a destructured result.
        enum Bound<'b, 'a> {
            Name(&'b oxc_ast::ast::BindingIdentifier<'a>),
            Fields(&'b oxc_ast::ast::ObjectPattern<'a>),
        }
        let bound = match &d.id {
            BindingPattern::BindingIdentifier(id) => Bound::Name(id),
            BindingPattern::ObjectPattern(p) if p.rest.is_none() => Bound::Fields(p),
            _ => return None,
        };
        let mut args = Vec::new();
        let mut fetch = None;
        // The fetch closure's parameters: `signal`, and a page's `pageParam` first.
        let mut fetch_params: Vec<String> = Vec::new();
        let (mut initial_page, mut next_page) = (None, None);
        // `...membershipQueryPolicy`: a policy object another module exports, its options inlined
        // (the query's own keys after it win).
        let mut spread_args: Vec<String> = Vec::new();
        for property in &o.properties {
            let p = match property {
                oxc_ast::ast::ObjectPropertyKind::ObjectProperty(p) => p,
                oxc_ast::ast::ObjectPropertyKind::SpreadProperty(spread) => {
                    let Expression::Identifier(policy) = spread.argument.without_parentheses() else {
                        return None;
                    };
                    let specifier = self.import_sources.get(policy.name.as_str())?.clone();
                    spread_args.extend(crate::props::query_policy(
                        &self.path,
                        &specifier,
                        &policy.name,
                        paged,
                    )?);
                    continue;
                }
            };
            let key = key_name(&p.key)?;
            match key.as_str() {
                "queryKey" => args.insert(0, format!("key: {}", self.expr(&p.value))),
                "queryFn" => {
                    let Expression::ArrowFunctionExpression(arrow) = &p.value else { return None };
                    let propagate = std::mem::replace(&mut self.propagate, false);
                    let saved = self.scope.clone();
                    // `({ pageParam, signal })`: the closure's own parameters, by their names.
                    let (mut page_name, mut signal_name) = (None, None);
                    match arrow.params.items.as_slice() {
                        [] => {}
                        [param] => {
                            let BindingPattern::ObjectPattern(o) = &param.pattern else {
                                self.scope = saved;
                                self.propagate = propagate;
                                return None;
                            };
                            for f in &o.properties {
                                let field = key_name(&f.key);
                                let BindingPattern::BindingIdentifier(local) = &f.value else {
                                    self.scope = saved;
                                    self.propagate = propagate;
                                    return None;
                                };
                                match field.as_deref() {
                                    Some("pageParam") if paged => {
                                        page_name = Some(self.bind_param(&local.name, local.span));
                                    }
                                    Some("signal") => {
                                        signal_name = Some(self.bind_param(&local.name, local.span));
                                    }
                                    _ => {
                                        self.scope = saved;
                                        self.propagate = propagate;
                                        return None;
                                    }
                                }
                            }
                        }
                        _ => {
                            self.scope = saved;
                            self.propagate = propagate;
                            return None;
                        }
                    }
                    if paged {
                        fetch_params.push(page_name.unwrap_or_else(|| "_".into()));
                    }
                    fetch_params.push(signal_name.unwrap_or_else(|| "signal".into()));
                    self.closures += 1;
                    let body = match arrow.get_expression() {
                        Some(e) => {
                            let e = match e.without_parentheses() {
                                Expression::AwaitExpression(a) => &a.argument,
                                other => other,
                            };
                            format!("try await {}", self.expr(e))
                        }
                        None => self.block_stmts(arrow_statements(arrow), arrow_end(arrow), true),
                    };
                    self.closures -= 1;
                    self.scope = saved;
                    self.propagate = propagate;
                    fetch = Some(body);
                }
                "enabled" => {
                    let test = self.test(&p.value, false);
                    args.push(format!("enabled: {}", crate::expr::strip_parens(&test)));
                }
                "initialPageParam" if paged => {
                    let mut value = p.value.without_parentheses();
                    while let Expression::TSAsExpression(a) = value {
                        value = a.expression.without_parentheses();
                    }
                    initial_page = Some(match value {
                        Expression::NullLiteral(_) => "none".to_string(),
                        Expression::Identifier(id) if id.name == "undefined" => "none".to_string(),
                        other => self.expr(other),
                    });
                }
                // `(lastPage, pages) => next`: `nextPage: { lastPage, pages in next }`; `undefined`
                // (no next page) is `none`.
                "getNextPageParam" if paged => match &p.value {
                    // A TS function that reads the page params too (TanStack's whole signature,
                    // `getNextJobApplicationPage(page, pages, lastPageParam, pageParams)`) is
                    // `nextPage` itself, as Bloom's takes all four (#1246).
                    Expression::Identifier(f)
                        if self
                            .import_sources
                            .get(f.name.as_str())
                            .and_then(|spec| crate::props::exported_fn_arity(&self.path, spec, &f.name))
                            .is_some_and(|n| n > 2) =>
                    {
                        next_page = Some(self.ident(&f.name, f.span));
                    }
                    Expression::Identifier(f) => {
                        let name = self.ident(&f.name, f.span);
                        next_page = Some(format!("{{ last, _ in {name}(last) }}"));
                    }
                    Expression::ArrowFunctionExpression(arrow) => {
                        let saved = self.scope.clone();
                        let mut names = Vec::new();
                        for param in &arrow.params.items {
                            let BindingPattern::BindingIdentifier(pid) = &param.pattern else {
                                self.scope = saved;
                                return None;
                            };
                            names.push(self.bind_param(&pid.name, pid.span));
                        }
                        // `(last, pages, lastPageParam, pageParams)`: TanStack's four, Bloom's (#1246).
                        if names.is_empty() || names.len() > 4 {
                            self.scope = saved;
                            return None;
                        }
                        while names.len() < 2 {
                            names.push("_".into());
                        }
                        let body = self.closure_body(arrow);
                        self.scope = saved;
                        next_page = Some(if body.contains('\n') {
                            format!("{{ {} in\n{body}\n}}", names.join(", "))
                        } else {
                            format!("{{ {} in {body} }}", names.join(", "))
                        });
                    }
                    _ => return None,
                },
                "refetchInterval" if paged => return None,
                "placeholderData" if !paged => match &p.value {
                    Expression::Identifier(id) if id.name == "keepPreviousData" => {
                        args.push("keepsPrevious: true".into());
                    }
                    _ => return None,
                },
                "staleTime" | "gcTime" | "refetchInterval" => {
                    let value = duration(&p.value)
                        .unwrap_or_else(|| format!(".milliseconds({})", self.expr(&p.value)));
                    args.push(format!("{key}: {value}"));
                }
                "retry" => args.push(format!("retry: {}", query_retry(&p.value)?)),
                _ => match query_option(&key, &p.value) {
                    Some(arg) => args.push(arg),
                    None => return None,
                },
            }
        }
        for arg in spread_args {
            let label = arg.split(':').next().unwrap_or_default();
            if !args.iter().any(|a| a.split(':').next() == Some(label)) {
                args.push(arg);
            }
        }
        // Labelled arguments in the order the property's lowering declares them.
        if !spread_args_sorted(&mut args) {
            return None;
        }
        let fetch = fetch?;
        if !args.first().is_some_and(|a| a.starts_with("key: ")) {
            return None;
        }
        if paged {
            args.insert(1, format!("initialPage: {}", initial_page?));
            args.insert(2, format!("nextPage: {}", next_page?));
        }
        // `q.refetch()` is TanStack's promise that never rejects; `QueryState.refetch()` throws.
        // Only calls of `q.refetch()` (TanStack's promise never rejects): `try? await q.refetch()`
        // awaited, `task { try? await q.refetch() }` not. A page's `fetchNextPage()` likewise.
        let calls_only = |local: &str| {
            self.src.match_indices(local).all(|(i, _)| {
                let word = |c: Option<char>| c.is_some_and(|c| c.is_alphanumeric() || c == '_' || c == '$');
                let after = &self.src[i + local.len()..];
                let before = self.src[..i].chars().next_back();
                word(before)
                    || word(after.chars().next())
                    // A string's text (`'more'`) is no read.
                    || matches!(before, Some('\'' | '"' | '`')) && matches!(after.chars().next(), Some('\'' | '"' | '`'))
                    || after.starts_with("()")
                    || after.trim_start().starts_with(['}', ','])
                    || after.trim_start().starts_with(':')
            })
        };
        // A page's `data` is read only for its pages: `data?.pages` / `data.pages` (`pageParams`
        // too), or as a dependency list's element.
        let pages_only = |local: &str| {
            self.src.match_indices(local).all(|(i, _)| {
                let word = |c: Option<char>| c.is_some_and(|c| c.is_alphanumeric() || c == '_' || c == '$');
                let after = &self.src[i + local.len()..];
                let field = after.strip_prefix("?.").or_else(|| after.strip_prefix('.'));
                word(self.src[..i].chars().next_back())
                    || word(after.chars().next())
                    || field.is_some_and(|f| f.starts_with("pages") || f.starts_with("pageParams"))
                    || matches!(self.src[..i].trim_end().chars().next_back(), Some('[' | ',' | '{'))
                        && matches!(after.trim_start().chars().next(), Some(']' | ',' | '}' | ':'))
            })
        };
        if let Bound::Name(id) = &bound
            && (!calls_only(&format!("{}.refetch", id.name))
                || paged
                    && (!calls_only(&format!("{}.fetchNextPage", id.name))
                        || !pages_only(&format!("{}.data", id.name))))
        {
            return None;
        }
        if let Bound::Fields(p) = &bound
            && p.properties.iter().any(|f| {
                let field = key_name(&f.key);
                match field.as_deref() {
                    Some("refetch") | Some("fetchNextPage") => {
                        !matches!(&f.value, BindingPattern::BindingIdentifier(l) if calls_only(&l.name))
                    }
                    Some("data") if paged => {
                        !matches!(&f.value, BindingPattern::BindingIdentifier(l) if pages_only(&l.name))
                    }
                    _ => false,
                }
            })
        {
            return None;
        }
        crate::expr::wrote_swift_form();
        if paged {
            WROTE_PAGED_QUERY.with(|v| v.set(true));
        }
        self.keyed.insert(call.span.start);
        let params = fetch_params.join(", ");
        let closure = if fetch.contains('\n') {
            format!("{{ {params} in\n{fetch}\n}}")
        } else {
            format!("{{ {params} in {fetch} }}")
        };
        let annotation = ty.map(|t| format!(": {t}")).unwrap_or_default();
        // The 0.x draft has no `@Query`/`@PagedQuery`: the call it lowers onto, which the 2.0 text
        // turns into the property (`crate::keyed_query_members`).
        let state = if paged { ": PagedQueryState<" } else { ": QueryState<" };
        let annotation = annotation.replacen(": ", state, 1);
        let annotation = if annotation.is_empty() { annotation } else { format!("{annotation}>") };
        let lowered = if paged { PAGED_QUERY } else { KEYED_QUERY };
        let head = |name: &str| format!("let {name}{annotation} = {lowered}({closure}, {})", args.join(", "));
        let field_read = |field: &str| if paged { paged_field(field) } else { query_field(field) };
        match bound {
            Bound::Name(id) => {
                let name = self.bind(&id.name, id.span);
                if paged {
                    self.scope.paged.insert(name.clone());
                } else {
                    self.scope.queries.insert(name.clone());
                }
                Some(head(&name))
            }
            Bound::Fields(p) => {
                let mut lets = Vec::new();
                let mut refetches: Vec<String> = Vec::new();
                let mut more: Vec<String> = Vec::new();
                let mut data: Option<String> = None;
                let mut first: Option<String> = None;
                for f in &p.properties {
                    let field = key_name(&f.key)?;
                    let (local, default) = match &f.value {
                        BindingPattern::BindingIdentifier(id) => (id, None),
                        BindingPattern::AssignmentPattern(a) => match &a.left {
                            BindingPattern::BindingIdentifier(id) => (id, Some(&a.right)),
                            _ => return None,
                        },
                        _ => return None,
                    };
                    if field == "refetch" {
                        refetches.push(local.name.to_string());
                        continue;
                    }
                    if paged && field == "fetchNextPage" {
                        more.push(local.name.to_string());
                        continue;
                    }
                    if paged && field == "data" {
                        if default.is_some() {
                            return None;
                        }
                        let local_name = self.bind(&local.name, local.span);
                        first.get_or_insert_with(|| local_name.clone());
                        data = Some(local_name);
                        continue;
                    }
                    let local_name = self.bind(&local.name, local.span);
                    first.get_or_insert_with(|| local_name.clone());
                    let read = field_read(&field)?;
                    let default = default.map(|e| self.expr(e));
                    lets.push((local_name, read, default));
                }
                let base = first.or_else(|| more.first().cloned()).or_else(|| refetches.first().cloned())?;
                let name = self.name(&format!("{base}Query"), p.span);
                for local in refetches {
                    self.scope.query_refetch.insert(local, name.clone());
                }
                for local in more {
                    self.scope.query_load_more.insert(local, name.clone());
                }
                let mut out = vec![head(&name)];
                // TanStack's `data`: `undefined` until the first page, then the pages.
                if let Some(local) = data {
                    out.push(format!("let {local} = {name}.isLoading ? none : {name}"));
                }
                for (local, read, default) in lets {
                    let read = read.replace("$q", &name);
                    out.push(match default {
                        Some(d) => format!("let {local} = {read} ?? {d}"),
                        None => format!("let {local} = {read}"),
                    });
                }
                Some(out.join("\n"))
            }
        }
    }

    /// `const [v, setV] = useState({})` in a hook function, an object TS holds for its identity
    /// (a per-instance token, compared with `===`): React's hook called as TS, `let (v, setV): (T, Foreign) = useState(init)`; the
    /// setter is TS's (`Dispatch<SetStateAction<T>>`, tsc checks its calls).
    fn hook_state_ts(&mut self, pattern: &oxc_ast::ast::ArrayPattern, call: &CallExpression) -> String {
        if pattern.rest.is_some() || pattern.elements.len() > 2 {
            return self.refuse(
                "react:useState",
                "`useState` destructured beyond `[value, setValue]`",
                pattern.span,
            );
        }
        let mut names = Vec::new();
        for i in 0..2 {
            names.push(match pattern.elements.get(i) {
                Some(Some(BindingPattern::BindingIdentifier(id))) => self.bind(&id.name, id.span),
                None | Some(None) => "_".to_string(),
                Some(Some(other)) => {
                    return self.refuse("react:useState", "a nested `useState` pattern", other.span());
                }
            });
        }
        let arg = call.arguments.first().and_then(|a| a.as_expression());
        let ty = match call.type_arguments.as_ref().and_then(|a| a.params.first()) {
            Some(t) if arg.is_none() => optional_ty(&self.ty(t)),
            Some(t) => self.ty(t),
            None => match arg.map(|a| a.without_parentheses()) {
                Some(Expression::BooleanLiteral(_)) => "Bool".into(),
                Some(Expression::StringLiteral(_)) => "String".into(),
                Some(Expression::NumericLiteral(_)) => "Float".into(),
                _ => "Foreign".into(),
            },
        };
        let init = arg.map(|a| self.expr(a)).unwrap_or_default();
        let name = self.name(&names[0], pattern.span);
        let Expression::Identifier(callee) = &call.callee else { unreachable!() };
        // Imported under a name of its own: a hook-local `@State` emits React's `useState` itself.
        let _ = callee;
        let state = "useStateOfTS".to_string();
        self.react_values.insert(format!("useState as {state}"));
        // The setter is TS's `Dispatch<SetStateAction<T>>`, written so tsc can check its calls.
        let ts = match call.type_arguments.as_ref().and_then(|a| a.params.first()) {
            Some(t) if arg.is_none() => Some(format!("{} | undefined", self.slice(t.span()))),
            Some(t) => Some(self.slice(t.span()).to_string()),
            None => match ty.as_str() {
                "Bool" => Some("boolean".into()),
                "String" => Some("string".into()),
                "Float" => Some("number".into()),
                _ => None,
            },
        };
        let setter = match ts.filter(|t| !t.contains(['"', '\n', '\\'])) {
            Some(t) => format!("Foreign<\"import('react').Dispatch<import('react').SetStateAction<{t}>>\">"),
            None => "Foreign".to_string(),
        };
        format!("let ({name}, {}): ({ty}, {setter}) = {state}({init})", names[1])
    }

    fn react_member(&mut self, d: &VariableDeclarator, call: &CallExpression, hook: &str) -> String {
        match hook {
            "useState" => {
                let BindingPattern::ArrayPattern(pattern) = &d.id else {
                    return self.refuse(
                        "react:useState",
                        "`useState` not destructured as `[value, setValue]`",
                        d.span,
                    );
                };
                let value = match pattern.elements.first() {
                    // A state named by a keyword (`body`) is renamed in the view (`body_`).
                    Some(Some(BindingPattern::BindingIdentifier(id))) => self.bind(&id.name, id.span),
                    _ => return self.refuse("react:useState", "`useState` without a value name", d.span),
                };
                if let Some(Some(BindingPattern::BindingIdentifier(setter))) = pattern.elements.get(1) {
                    self.scope.setters.insert(setter.name.to_string(), Setter { state: value.clone() });
                }
                let empty = call.arguments.is_empty();
                let ty = call.type_arguments.as_ref().and_then(|a| a.params.first()).map(|t| {
                    if let TSType::TSTypeReference(r) = t
                        && let TSTypeName::IdentifierReference(id) = &r.type_name
                    {
                        self.scope.types.insert(value.clone(), id.name.to_string());
                    }
                    // `useState<T>()`: a `T | undefined`, `none` until it is set.
                    if empty { optional_ty(&self.ty(t)) } else { self.ty(t) }
                });
                let init = match call.arguments.first().and_then(|a| a.as_expression()) {
                    Some(Expression::ArrowFunctionExpression(arrow)) if arrow.params.items.is_empty() => {
                        match arrow.get_expression() {
                            Some(e) => self.typed_value(e, self.scope.types.get(&value).cloned()),
                            // `useState(() => { … })`: its value, from a closure called in place.
                            None => {
                                let saved = self.scope.clone();
                                let body = self.block_stmts(arrow_statements(arrow), arrow_end(arrow), true);
                                self.scope = saved;
                                format!("{{\n{body}\n}}()")
                            }
                        }
                    }
                    Some(e) => self.typed_value(e, self.scope.types.get(&value).cloned()),
                    None if ty.as_deref().is_some_and(|t| t.ends_with('?')) => "none".into(),
                    None => {
                        return self.refuse(
                            "react:useState",
                            "`useState()` without an initial value",
                            call.span,
                        );
                    }
                };
                let name = self.name(&value, d.span);
                match ty {
                    Some(ty) => format!("@state {name}: {ty} = {init}"),
                    None => format!("@state {name} = {init}"),
                }
            }
            // `const id = useId()`: the view's identity, a `UniqueID` state (one per view, kept
            // across renders, never set), read as its string.
            "useId" if call.arguments.is_empty() => {
                let BindingPattern::BindingIdentifier(id) = &d.id else {
                    return self.refuse("react:useId", "a destructured `useId`", d.span);
                };
                let name = self.bind(&id.name, id.span);
                self.scope.renames.insert(id.name.to_string(), format!("{name}.string"));
                format!("@state {name} = UniqueID()")
            }
            "useRef" => {
                let BindingPattern::BindingIdentifier(id) = &d.id else {
                    return self.refuse("react:useRef", "a destructured `useRef`", d.span);
                };
                let name = self.bind(&id.name, id.span);
                let init = call.arguments.first().and_then(|a| a.as_expression());
                let ty = call.type_arguments.as_ref().and_then(|a| a.params.first()).map(|t| {
                    let ty = self.ty(t);
                    // `useRef<T>(null)`: a ref that holds a `T` once it is set.
                    if init.is_none_or(is_nothing) { optional_ty(&ty) } else { ty }
                });
                let init = match init {
                    Some(e) => self.expr(e),
                    None => "none".into(),
                };
                self.scope.refs.insert(id.name.to_string());
                match ty {
                    Some(ty) => format!("@ref {name}: {ty} = {init}"),
                    None => format!("@ref {name} = {init}"),
                }
            }
            // `const { a, b } = useMemo(() => …, deps)`: the value destructured (bloomc memoises).
            "useMemo"
                if let BindingPattern::ObjectPattern(pattern) = &d.id
                    && let Some(Argument::ArrowFunctionExpression(arrow)) = call.arguments.first() =>
            {
                let value = match arrow.get_expression() {
                    Some(e) => Some(e),
                    None => match crate::view::arrow_statements(arrow) {
                        [Statement::ReturnStatement(r)] => r.argument.as_ref(),
                        _ => None,
                    },
                };
                let value = match value {
                    Some(value) => {
                        let text = self.expr(value);
                        if crate::expr::is_postfix_text(&text) { text } else { format!("({text})") }
                    }
                    None => {
                        let saved = self.scope.clone();
                        let body = self.block_stmts(arrow_statements(arrow), arrow_end(arrow), true);
                        self.scope = saved;
                        format!("{{\n{body}\n}}()")
                    }
                };
                let destructure = self.record_pattern(pattern);
                if let Some(deps) = call.arguments.get(1) {
                    let span = deps.span();
                    self.comments.skip_within(span.start, span.end);
                }
                format!("let {destructure} = {value}")
            }
            "useMemo" | "useCallback" => {
                let BindingPattern::BindingIdentifier(id) = &d.id else {
                    return self.refuse(&format!("react:{hook}"), format!("a destructured `{hook}`"), d.span);
                };
                let Some(Argument::ArrowFunctionExpression(arrow)) = call.arguments.first() else {
                    return self.refuse(
                        &format!("react:{hook}"),
                        format!("`{hook}` of something other than an arrow"),
                        call.span,
                    );
                };
                let name = id.name.to_string();
                if let Some(Some(Expression::ArrayExpression(deps))) =
                    call.arguments.get(1).map(|d| d.as_expression().map(|e| e.without_parentheses()))
                    && deps.elements.iter().all(|e| e.as_expression().is_some())
                {
                    let deps: Vec<String> =
                        deps.elements.iter().flat_map(|e| self.effect_dep(e.to_expression())).collect();
                    self.scope.callback_deps.insert(name.clone(), deps);
                }
                // `useCallback<Reporter>((event, position) => …)`: the type types its parameters.
                let typed = match call.type_arguments.as_deref().map(|t| t.params.as_slice()) {
                    Some([ty]) if hook == "useCallback" => self.typed_closure(&name, id.span, ty, arrow),
                    _ => None,
                };
                let out = if let Some(typed) = typed {
                    typed
                } else if hook == "useCallback" {
                    self.scope.member_fns.insert(name.clone());
                    if self.arrow_builds_ui(arrow) {
                        self.scope.row_fns.insert(name.clone());
                    }
                    self.arrow_fn(&name, "", arrow)
                } else {
                    let value = match arrow.get_expression() {
                        Some(e) => Some(e),
                        None => match crate::view::arrow_statements(arrow) {
                            [Statement::ReturnStatement(r)] => r.argument.as_ref(),
                            _ => None,
                        },
                    };
                    match value {
                        Some(value) => {
                            if self.is_view(value) {
                                self.scope.view_values.insert(name.clone());
                            }
                            // `useMemo<T>(() => …)`: the value's type is `T` (its literals check
                            // against it, as Swift's context types them).
                            let ty = d
                                .type_annotation
                                .as_ref()
                                .map(|t| &t.type_annotation)
                                .or_else(|| {
                                    match call.type_arguments.as_deref().map(|t| t.params.as_slice()) {
                                        Some([ty]) => Some(ty),
                                        _ => None,
                                    }
                                })
                                .map(|t| format!(": {}", self.ty(t)));
                            let value = self.expr(value);
                            let name = self.name(&name, id.span);
                            format!("let {name}{} = {value}", ty.unwrap_or_default())
                        }
                        // A computation with statements: a closure called in place (bloomc memoises it).
                        None => {
                            let ty = d
                                .type_annotation
                                .as_ref()
                                .map(|t| format!(": {}", self.ty(&t.type_annotation)));
                            let saved = self.scope.clone();
                            let body = self.block_stmts(arrow_statements(arrow), arrow_end(arrow), true);
                            self.scope = saved;
                            let name = self.bind(&name, id.span);
                            format!("let {name}{} = {{\n{body}\n}}()", ty.unwrap_or_default())
                        }
                    }
                };
                if let Some(deps) = call.arguments.get(1) {
                    let span = deps.span();
                    self.comments.skip_within(span.start, span.end);
                }
                out
            }
            other => self.refuse(&format!("react:{other}"), format!("React's `{other}`"), call.span),
        }
    }

    /// `const pattern = value` as `let`: a name, or a record pattern.
    fn let_decl(&mut self, d: &VariableDeclarator, init: &Expression, immutable: bool) -> String {
        if let Some(text) = self.keyed_query(d, init) {
            return text;
        }
        if let Some(text) = self.keyed_mutation(d, init) {
            return text;
        }
        // `const { hasNextPage, fetchNextPage } = q;` of a query now `@Query`/`@PagedQuery`: one
        // `let` per field read, and its calls where they are made.
        if let BindingPattern::ObjectPattern(p) = &d.id
            && p.rest.is_none()
            && let Expression::Identifier(q) = init.without_parentheses()
            && (self.scope.paged.contains(q.name.as_str()) || self.scope.queries.contains(q.name.as_str()))
        {
            let paged = self.scope.paged.contains(q.name.as_str());
            let fields: Option<Vec<(String, &oxc_ast::ast::BindingIdentifier)>> = p
                .properties
                .iter()
                .map(|f| match (&f.value, key_name(&f.key)) {
                    (BindingPattern::BindingIdentifier(local), Some(field))
                        if matches!(field.as_str(), "refetch")
                            || paged && matches!(field.as_str(), "fetchNextPage" | "data")
                            || (if paged { paged_field(&field) } else { query_field(&field) }).is_some() =>
                    {
                        Some((field, &**local))
                    }
                    _ => None,
                })
                .collect();
            if let Some(fields) = fields {
                let name = self.ident(&q.name, q.span);
                let mut out = Vec::new();
                for (field, local) in fields {
                    match field.as_str() {
                        "refetch" => {
                            self.scope.query_refetch.insert(local.name.to_string(), name.clone());
                        }
                        "fetchNextPage" => {
                            self.scope.query_load_more.insert(local.name.to_string(), name.clone());
                        }
                        "data" => {
                            let local_name = self.bind(&local.name, local.span);
                            out.push(format!("let {local_name} = {name}.isLoading ? none : {name}"));
                        }
                        _ => {
                            let read = if paged { paged_field(&field) } else { query_field(&field) };
                            let local_name = self.bind(&local.name, local.span);
                            out.push(format!(
                                "let {local_name} = {}",
                                read.unwrap_or("$q").replace("$q", &name)
                            ));
                        }
                    }
                }
                return out.join("\n");
            }
        }
        // `const queryClient = useQueryClient()` whose every use is now `QueryCache.shared`'s.
        if let BindingPattern::BindingIdentifier(id) = &d.id
            && let Expression::CallExpression(call) = init.without_parentheses()
            && matches!(&call.callee, Expression::Identifier(c) if c.name == "useQueryClient")
            && self.query_client_reads(&id.name)
        {
            return String::new();
        }
        if self.hook_fn
            && let Expression::CallExpression(call) = init.without_parentheses()
            && let Expression::Identifier(callee) = &call.callee
            && self.react.get(callee.name.as_str()).is_some_and(|e| e == "useState")
            && let BindingPattern::ArrayPattern(pattern) = &d.id
        {
            return self.hook_state(pattern, call);
        }
        if immutable && let Some(text) = self.promise_all_let(d, init) {
            return text;
        }
        // A `Map`/`Set` changed in place (`s.add(x)`) is a `var` its changes reassign.
        let mut immutable = immutable;
        if let (BindingPattern::BindingIdentifier(id), Expression::NewExpression(n)) =
            (&d.id, init.without_parentheses())
            && matches!(&n.callee, Expression::Identifier(c) if matches!(c.name.as_str(), "Map" | "Set"))
        {
            let Expression::Identifier(c) = &n.callee else { unreachable!() };
            self.scope.collections.insert(id.name.to_string(), c.name.to_string());
            if mutates(self.src, &id.name) {
                immutable = false;
            }
        }
        // An object literal whose fields are written after: a `var` each write reassigns.
        if let (BindingPattern::BindingIdentifier(id), Expression::ObjectExpression(_)) =
            (&d.id, init.without_parentheses())
            && let Some(by_key) = field_writes(self.src, &id.name)
        {
            self.scope.grown.insert(id.name.to_string(), by_key);
            immutable = false;
        }
        // A list literal grown in place (`xs.push(x)`): a `var` each push reassigns.
        if let (BindingPattern::BindingIdentifier(id), Expression::ArrayExpression(_)) =
            (&d.id, init.without_parentheses())
            && pushes(self.src, &id.name)
        {
            self.scope.collections.insert(id.name.to_string(), "Array".to_string());
            immutable = false;
        }
        // `const d = new Date(s)`: its reads are the standard library's (`crate::dates`).
        if let BindingPattern::BindingIdentifier(id) = &d.id
            && let Some(kind) = self.date_local_kind(init)
        {
            self.scope.dates.insert(id.name.to_string(), kind);
            // `d.setHours(…)` reassigns it.
            if self.src.contains(&format!("{}.setHours(", id.name)) {
                immutable = false;
            }
            if self.is_midnight(init) {
                self.scope.midnights.insert(id.name.to_string());
                // `d.setDate(n)` reassigns it.
                if self.src.contains(&format!("{}.setDate(", id.name)) {
                    immutable = false;
                }
            }
        }
        // `const next = { ...base, [key]: value }` of a key path (`crate::keypaths`).
        if let BindingPattern::BindingIdentifier(id) = &d.id
            && d.type_annotation.is_none()
            && let Some(text) = {
                let name = id.name.to_string();
                self.key_path_update(&name, init)
            }
        {
            self.scope.renames.remove(id.name.as_str());
            let _ = self.bind(&id.name, id.span);
            return text;
        }
        let keyword = if immutable { "let" } else { "var" };
        let mut ty = d
            .type_annotation
            .as_ref()
            .map(|t| format!(": {}", self.ty(&t.type_annotation)))
            .unwrap_or_default();
        // `const xs = ys as readonly T[]` (TS widening a list's element type): the binding is
        // annotated `[T]`, which is what the cast said.
        if ty.is_empty()
            && matches!(d.id, BindingPattern::BindingIdentifier(_))
            && let Expression::TSAsExpression(a) = init.without_parentheses()
            && named_list_type(&a.type_annotation)
        {
            ty = format!(": {}", self.ty(&a.type_annotation));
        }
        // `const songSearch = useInfiniteCatalogSearch<SongSearchResult>(…)` of a TS function
        // declared `<T>(…): InfiniteCatalogSearch<T>`: the binding is annotated with that type, its
        // arguments substituted, and the type is imported from the function's module.
        if ty.is_empty()
            && matches!(d.id, BindingPattern::BindingIdentifier(_))
            && let Expression::CallExpression(call) = init.without_parentheses()
            && let Some(args) = &call.type_arguments
            && let Expression::Identifier(callee) = &call.callee
            && let Some(specifier) = self.import_sources.get(callee.name.as_str()).cloned()
            && let Some((name, indices)) = crate::props::declared_return(&self.path, &specifier, &callee.name)
            && indices.iter().all(|i| *i < args.params.len())
            && args.params.len() == indices.iter().max().map_or(0, |m| m + 1)
        {
            let arguments: Vec<String> = indices.iter().map(|i| self.ty(&args.params[*i])).collect();
            ty = if arguments.is_empty() {
                format!(": {name}")
            } else {
                format!(": {name}<{}>", arguments.join(", "))
            };
            self.typed_calls.insert(call.span.start);
            self.used.insert(name.clone());
            if !self.imported.contains(&name)
                && !self.extra_imports.contains(&(specifier.clone(), name.clone()))
            {
                self.extra_imports.push((specifier, name));
            }
        }
        // `const x = f<T>(…)`: the type argument types the binding (`let x: T = f(…)`).
        if ty.is_empty()
            && let Expression::CallExpression(call) = init.without_parentheses()
            && let Some(args) = &call.type_arguments
            && let [only] = args.params.as_slice()
            // `useQuery<T>()` types its data, not what it returns (a query result).
            && !matches!(&call.callee, Expression::Identifier(c) if QUERY_HOOKS.contains(&c.name.as_str()))
            // A record pattern takes the type argument only when it is a record type
            // (`useLocalSearchParams<{ id: string }>()`, not `useQuery<Lane[]>()`).
            && (matches!(d.id, BindingPattern::BindingIdentifier(_)) || matches!(only, TSType::TSTypeLiteral(_)))
            // A hook's type argument types what it holds (`useInfiniteCatalogSearch<T>()` gives
            // `InfiniteCatalogSearch<T>`), not the hook's result, unless it is a record of params.
            && !(matches!(&call.callee, Expression::Identifier(c) if c.name.starts_with("use"))
                && !matches!(only, TSType::TSTypeLiteral(_)))
        {
            ty = format!(": {}", self.ty(only));
            self.typed_calls.insert(call.span.start);
            // `const { id } = useLocalSearchParams<{ id: string }>()` whose TS tests `id` (`if (id)`,
            // `!id`, `id && …`, `id || …`, `Boolean(id)`, `typeof id`): TS's type argument is not
            // checked against what the hook gives, and the guard says the field can be absent, so
            // it is declared optional (`{ id: String? }`), as a `??` guard makes it.
            if let BindingPattern::ObjectPattern(p) = &d.id
                && matches!(&call.callee, Expression::Identifier(c) if c.name.starts_with("use"))
                && let TSType::TSTypeLiteral(literal) = only
            {
                let rest = &self.src[d.span.end as usize..];
                let rest = &rest[..function_end(rest)];
                for property in &p.properties {
                    let (Some(key), BindingPattern::BindingIdentifier(local)) =
                        (key_name(&property.key), &property.value)
                    else {
                        continue;
                    };
                    let optional = literal.members.iter().any(|m| {
                        matches!(m,
                        oxc_ast::ast::TSSignature::TSPropertySignature(s)
                            if s.optional && key_name(&s.key).as_deref() == Some(key.as_str()))
                    });
                    if !optional && tests_presence(rest, &local.name) {
                        ty = optional_field(&ty, &key);
                    }
                }
            }
        }
        let pattern = match &d.id {
            BindingPattern::BindingIdentifier(id) => {
                if self.is_view(init) {
                    self.scope.view_values.insert(id.name.to_string());
                }
                let json = if ty.is_empty() { self.json_kind(init) } else { None };
                self.scope.renames.remove(id.name.as_str());
                let name = self.bind(&id.name, id.span);
                // A JSON read (`x["k"]`) is a `JSONValue?` (`crate::json`).
                if let Some(kind) = json {
                    self.scope.decl.insert(name.clone(), kind.ty().to_string());
                }
                name
            }
            BindingPattern::ObjectPattern(pattern) if immutable => self.record_pattern(pattern),
            // `const [x] = xs.splice(i, 1)`: the element, then the list without it.
            BindingPattern::ArrayPattern(p)
                if immutable
                    && p.rest.is_none()
                    && let [Some(BindingPattern::BindingIdentifier(id))] = p.elements.as_slice()
                    && let Expression::CallExpression(call) = init.without_parentheses()
                    && let Expression::StaticMemberExpression(m) = &call.callee
                    && m.property.name == "splice"
                    && let Expression::Identifier(list) = &m.object
                    && self.scope.collections.get(list.name.as_str()).is_some_and(|k| k == "Array")
                    && let [index, count] = call.arguments.as_slice()
                    && matches!(count.as_expression(), Some(Expression::NumericLiteral(n)) if n.value == 1.0) =>
            {
                let item = self.bind(&id.name, id.span);
                let name = self.name(&list.name, list.span);
                let index = index.as_expression().map_or_else(String::new, |e| self.expr(e));
                return format!("let {item} = {name}[{index}]\n{name} = {name}.removing(at: {index})");
            }
            // `const [whole = '0', fraction = ''] = s.split('.')`: a list's elements, each read as
            // JS reads one past the end (`undefined`, so its default): `parts.at(i) ?? d`.
            BindingPattern::ArrayPattern(p)
                if immutable
                    && p.rest.is_none()
                    && p.elements.iter().any(|e| matches!(e, Some(BindingPattern::AssignmentPattern(_))))
                    && p.elements.iter().all(|e| match e {
                        None | Some(BindingPattern::BindingIdentifier(_)) => true,
                        Some(BindingPattern::AssignmentPattern(a)) => {
                            matches!(a.left, BindingPattern::BindingIdentifier(_))
                        }
                        _ => false,
                    }) =>
            {
                let value = self.expr(init);
                let mut names = Vec::new();
                let mut lines = Vec::new();
                for (i, element) in p.elements.iter().enumerate() {
                    let (id, default) = match element {
                        Some(BindingPattern::BindingIdentifier(id)) => (id, None),
                        Some(BindingPattern::AssignmentPattern(a)) => match &a.left {
                            BindingPattern::BindingIdentifier(id) => (id, Some(&a.right)),
                            _ => unreachable!(),
                        },
                        _ => continue,
                    };
                    let name = self.bind(&id.name, id.span);
                    names.push(name.clone());
                    let read = match default {
                        Some(d) => format!("{{list}}.at({i}) ?? {}", self.expr(d)),
                        None => format!("{{list}}.at({i})"),
                    };
                    lines.push(format!("let {name} = {read}"));
                }
                let list = format!(
                    "{}{}",
                    names.first().cloned().unwrap_or_default(),
                    names.iter().skip(1).map(|n| n[..1].to_uppercase() + &n[1..]).collect::<String>()
                ) + "Parts";
                let lines: Vec<String> = lines.iter().map(|l| l.replace("{list}", &list)).collect();
                return format!("let {list} = {value}\n{}", lines.join("\n"));
            }
            // `const [hours, minutes] = time.split(':').map(Number)`: a list (not a TS tuple), so its
            // elements are read one by one, each as JS reads one past the end (main's ruling):
            // `let parts = …`, `let hours = parts.first`, `let minutes = parts.count > 1 ? parts[1] : none`.
            BindingPattern::ArrayPattern(p)
                if immutable
                    && p.rest.is_none()
                    && is_list_call(init)
                    && p.elements
                        .iter()
                        .all(|e| matches!(e, None | Some(BindingPattern::BindingIdentifier(_))))
                    && p.elements.iter().any(|e| e.is_some()) =>
            {
                let value = self.expr(init);
                let mut names = Vec::new();
                let mut lines = Vec::new();
                for (i, element) in p.elements.iter().enumerate() {
                    let Some(BindingPattern::BindingIdentifier(id)) = element else { continue };
                    let name = self.bind(&id.name, id.span);
                    names.push(name.clone());
                    let read = if i == 0 {
                        "{list}.first".to_string()
                    } else {
                        format!("{{list}}.count > {i} ? {{list}}[{i}] : none")
                    };
                    lines.push(format!("let {name} = {read}"));
                }
                let list = format!(
                    "{}{}",
                    names.first().cloned().unwrap_or_default(),
                    names.iter().skip(1).map(|n| n[..1].to_uppercase() + &n[1..]).collect::<String>()
                ) + "Parts";
                let lines: Vec<String> = lines.iter().map(|l| l.replace("{list}", &list)).collect();
                return format!("let {list} = {value}\n{}", lines.join("\n"));
            }
            BindingPattern::ArrayPattern(p) if immutable => {
                // `const [a, b] = f()`: a tuple pattern (a TS tuple is a Bloom tuple).
                if p.rest.is_some() {
                    return self.refuse("destructure:rest", "a rest element in an array pattern", p.span);
                }
                let mut items = Vec::new();
                for element in &p.elements {
                    match element {
                        None => items.push("_".to_string()),
                        Some(BindingPattern::BindingIdentifier(id)) => {
                            items.push(self.bind(&id.name, id.span))
                        }
                        Some(other) => items.push(self.refuse(
                            "destructure:array",
                            "a nested array pattern",
                            other.span(),
                        )),
                    }
                }
                format!("({})", items.join(", "))
            }
            other => return self.refuse("destructure", "a destructuring pattern", other.span()),
        };
        // The pattern's defaults before its value: a declaration in a closure there
        // takes its own.
        let defaults = std::mem::take(&mut self.pattern_defaults);
        let value = self.expr(init);
        // `const { a, b: c } = item` of a name or a member path: one `let` per field, Swift's way
        // (`let a = item.a`, `let c = item.b`); a record pattern is not Swift's.
        let fields = match &d.id {
            BindingPattern::ObjectPattern(_) if ty.is_empty() && crate::expr::is_postfix_text(&value) => {
                pattern
                    .strip_prefix("{ ")
                    .and_then(|p| p.strip_suffix(" }"))
                    .filter(|p| !p.contains(['{', '(', '[']))
                    .map(|p| {
                        p.split(", ")
                            .map(|part| match part.split_once(": ") {
                                Some((key, bound)) => format!("{keyword} {bound} = {value}.{key}"),
                                None => format!("{keyword} {part} = {value}.{part}"),
                            })
                            .collect::<Vec<_>>()
                            .join("\n")
                    })
            }
            _ => None,
        };
        let mut out = match fields {
            Some(lines) => lines,
            None => format!("{keyword} {pattern}{ty} = {value}"),
        };
        for line in defaults {
            out.push('\n');
            out.push_str(&line);
        }
        out
    }

    pub fn record_pattern(&mut self, pattern: &ObjectPattern) -> String {
        if pattern.rest.is_some() {
            return self.refuse("destructure:rest", "a rest pattern `{ a, ...rest }`", pattern.span);
        }
        let mut parts = Vec::new();
        for property in &pattern.properties {
            let Some(key) = key_name(&property.key) else {
                parts.push(self.refuse("destructure:computed", "a computed key in a pattern", property.span));
                continue;
            };
            match &property.value {
                BindingPattern::BindingIdentifier(local) => {
                    let bound = self.bind(&local.name, local.span);
                    parts.push(if bound == key { key } else { format!("{key}: {bound}") });
                }
                BindingPattern::ObjectPattern(inner) => {
                    let inner = self.record_pattern(inner);
                    parts.push(format!("{key}: {inner}"));
                }
                // `{ data: lanes = [] }`: bound as `lanesOrNone`, then `let lanes = lanesOrNone ?? []`
                // (one name per binding: no `let` shadows another in its own scope).
                BindingPattern::AssignmentPattern(a) => match &a.left {
                    BindingPattern::BindingIdentifier(local) => {
                        let bound = self.bind(&local.name, local.span);
                        // A `null`/`undefined` default is the value itself.
                        if crate::expr::is_nothing(&a.right) {
                            parts.push(if bound == key { key } else { format!("{key}: {bound}") });
                        } else {
                            let value = self.expr(&a.right);
                            parts.push(format!("{key}: {bound}OrNone"));
                            self.pattern_defaults.push(format!("let {bound} = {bound}OrNone ?? {value}"));
                        }
                    }
                    other => parts.push(self.refuse(
                        "destructure:default",
                        "a default on a nested pattern",
                        other.span(),
                    )),
                },
                BindingPattern::ArrayPattern(a) => {
                    parts.push(self.refuse("destructure:array", "array destructuring", a.span));
                }
            }
        }
        format!("{{ {} }}", parts.join(", "))
    }

    /// The returns of a view (or of a function returning UI), as builder lines.
    fn view_lines(&mut self, statements: &[Statement], end: u32) -> String {
        let mut lines = Vec::new();
        let mut i = 0;
        while i < statements.len() {
            let statement = &statements[i];
            let note = self.note(statement.span().start);
            if !note.is_empty() {
                lines.push(note.trim_end().to_string());
            }
            if let Some((name, last)) = self.built_value(statements, i) {
                let member = self.built_member(&name, statements, i, last);
                lines.push(self.take_reviews() + &member);
                i = last + 1;
                continue;
            }
            match statement {
                Statement::ReturnStatement(r) => {
                    if let Some(value) = &r.argument {
                        let value = self.view_value(value);
                        lines.push(self.take_reviews() + &value);
                    }
                    return lines.join("\n");
                }
                Statement::IfStatement(s) if branch_returns(&s.consequent) => {
                    let empty = branch(&s.consequent)
                        .iter()
                        .all(|st| matches!(st, Statement::ReturnStatement(r) if r.argument.as_ref().is_none_or(is_nothing)));
                    let test = if empty { self.test_negated(&s.test) } else { self.test(&s.test, true) };
                    let test = crate::expr::strip_parens(&test).to_string();
                    let then = self.view_lines(branch(&s.consequent), s.consequent.span().end);
                    let otherwise = match &s.alternate {
                        Some(alternate) => self.view_lines(branch(alternate), alternate.span().end),
                        None => self.view_lines(&statements[i + 1..], end),
                    };
                    if empty {
                        // `if (c) return null; …`: the rest, under the negated condition.
                        lines.push(format!("if {test} {{\n{otherwise}\n}}"));
                    } else if is_single_if(&otherwise) {
                        lines.push(format!("if {test} {{\n{then}\n}} else {otherwise}"));
                    } else {
                        lines.push(format!("if {test} {{\n{then}\n}} else {{\n{otherwise}\n}}"));
                    }
                    return lines.join("\n");
                }
                Statement::VariableDeclaration(v) if v.kind == VariableDeclarationKind::Const => {
                    for d in &v.declarations {
                        let Some(init) = &d.init else {
                            lines.push(self.refuse(
                                "view:uninitialised",
                                "a constant without a value",
                                d.span,
                            ));
                            continue;
                        };
                        if let Expression::CallExpression(call) = init.without_parentheses()
                            && (react_hook(self, call).is_some() || is_hook_call(call))
                        {
                            lines.push(self.refuse(
                                "hook:after-return",
                                "a hook after an early return",
                                call.span,
                            ));
                            continue;
                        }
                        // `const { a } = props` after a return: the props are in scope.
                        let line = if matches!(init.without_parentheses(), Expression::Identifier(s) if self.scope.props.as_deref() == Some(s.name.as_str()))
                        {
                            self.member(d)
                        } else {
                            self.let_decl(d, init, true)
                        };
                        lines.push(self.take_reviews() + &line);
                    }
                }
                other => lines.push(self.refuse(
                    "view:statement",
                    "a statement among a view's returns",
                    other.span(),
                )),
            }
            i += 1;
        }
        let tail = self.note(end);
        if !tail.is_empty() {
            lines.push(tail.trim_end().to_string());
        }
        lines.join("\n")
    }

    /// A returned UI value as builder lines: nothing is no line, a conditional an `if`.
    fn view_value(&mut self, value: &Expression) -> String {
        if is_nothing(value) {
            return String::new();
        }
        // A component's `return toElement(tree)`: the tree is the body.
        if let Expression::CallExpression(call) = value.without_parentheses()
            && let Expression::Identifier(id) = &call.callee
            && self.is_lang(&id.name, "toElement")
            && let [arg] = call.arguments.as_slice()
            && let Some(tree) = arg.as_expression()
        {
            return self.child(tree);
        }
        // A menu's rows, `return [a, c && b, xs.map(…)]`: one builder line each.
        if self.in_menu
            && let Expression::ArrayExpression(rows) = value.without_parentheses()
        {
            return self.menu_rows(rows);
        }
        self.child(value)
    }

    /// A menu's row list as builder lines: `c && [a, b]` is `if c { a; b }`, `c ? [a] : [b]`
    /// an `if`/`else`, a spread a `for`.
    fn menu_rows(&mut self, rows: &oxc_ast::ast::ArrayExpression) -> String {
        let mut lines = Vec::new();
        for row in &rows.elements {
            match row {
                oxc_ast::ast::ArrayExpressionElement::SpreadElement(spread) => {
                    let list = self.head_expr(&spread.argument);
                    lines.push(format!("for row in {list} {{ row }}"));
                }
                oxc_ast::ast::ArrayExpressionElement::Elision(_) => {}
                other => {
                    if let Some(e) = other.as_expression() {
                        lines.push(self.menu_row(e));
                    }
                }
            }
        }
        lines.join("\n")
    }

    fn menu_row(&mut self, e: &Expression) -> String {
        match e.without_parentheses() {
            Expression::ArrayExpression(rows) => self.menu_rows(rows),
            Expression::LogicalExpression(l)
                if l.operator == LogicalOperator::And
                    && matches!(l.right.without_parentheses(), Expression::ArrayExpression(_)) =>
            {
                let test = self.test(&l.left, false);
                let test = crate::expr::strip_parens(&test).to_string();
                let then = self.menu_row(&l.right);
                format!("if {test} {{\n{then}\n}}")
            }
            Expression::ConditionalExpression(c)
                if matches!(c.consequent.without_parentheses(), Expression::ArrayExpression(_))
                    || matches!(c.alternate.without_parentheses(), Expression::ArrayExpression(_)) =>
            {
                let test = self.test(&c.test, false);
                let test = crate::expr::strip_parens(&test).to_string();
                let then = self.menu_row(&c.consequent);
                let otherwise = self.menu_row(&c.alternate);
                format!("if {test} {{\n{then}\n}} else {{\n{otherwise}\n}}")
            }
            other => self.child(other),
        }
    }

    /// The lines of a `for` built from `xs.map((x) => …)`.
    pub fn arrow_view_lines(&mut self, arrow: &ArrowFunctionExpression) -> String {
        match arrow.get_expression() {
            Some(e) => self.view_value(e),
            None => self.view_lines(crate::view::arrow_statements(arrow), crate::view::arrow_end(arrow)),
        }
    }

    // ---- functions -------------------------------------------------------------

    pub fn function_item(
        &mut self,
        name: &str,
        f: &Function,
        vis: &'static str,
        module: &[Statement],
    ) -> String {
        self.function_item_typed(name, f, vis, None, module)
    }

    /// A module function; a component's props type may come from elsewhere (`memo<P>(function …)`).
    pub fn function_item_typed(
        &mut self,
        name: &str,
        f: &Function,
        vis: &'static str,
        props_ty: Option<&TSType>,
        module: &[Statement],
    ) -> String {
        if self.components.contains(name) {
            return match Body::of_function(f) {
                Some(body) => {
                    let draft =
                        self.view_decl_typed("view", name, vis, &f.params, props_ty, body, module, f.span);
                    match f.type_parameters.as_deref() {
                        Some(p) if !p.params.is_empty() => {
                            let generics: Vec<String> =
                                p.params.iter().map(|t| t.name.name.to_string()).collect();
                            self.generic_view(draft, vis, name, &generics)
                        }
                        _ => draft,
                    }
                }
                None => self.refuse("fn:declare", "a function without a body", f.span),
            };
        }
        if let Some(refusal) = self.module_fn_kind(name, f.span) {
            return refusal;
        }
        match Body::of_function(f) {
            Some(body) => {
                self.scope = Default::default();
                let out = self.fn_text(
                    name,
                    vis,
                    f.r#async,
                    &f.params,
                    f.return_type.as_deref().map(|t| &t.type_annotation),
                    body,
                );
                self.scope = Default::default();
                // `function f<T>(…)`: a generic `fn f<T>(…)`.
                self.generic_fn(name, out, f.type_parameters.as_deref(), f.span)
            }
            None => self.refuse("fn:declare", "a function without a body", f.span),
        }
    }

    pub fn arrow_item(
        &mut self,
        name: &str,
        arrow: &ArrowFunctionExpression,
        vis: &'static str,
        props_ty: Option<&TSType>,
        module: &[Statement],
    ) -> String {
        if self.components.contains(name) {
            let body = Body::of_arrow(arrow);
            return self.view_decl_typed(
                "view",
                name,
                vis,
                &arrow.params,
                props_ty,
                body,
                module,
                arrow.span,
            );
        }
        if let Some(refusal) = self.module_fn_kind(name, arrow.span) {
            return refusal;
        }
        self.scope = Default::default();
        let out = self.arrow_fn(name, vis, arrow);
        self.scope = Default::default();
        out
    }

    /// A TS hook or a React component at module level: neither is a `.bloom` function
    /// (hooks are view members; a component that returns JSX is still React).
    fn module_fn_kind(&mut self, name: &str, span: Span) -> Option<String> {
        // A TS hook is a hook function (`fn useX`): its `let`s may call hooks; React's
        // memo hooks stay calls (`useMemo({ … }, [deps])`), since a hook function is not
        // memoised by bloomc.
        self.hook_fn = is_hook_name(name);
        if self.hook_fn {
            return None;
        }
        if name.starts_with(|c: char| c.is_ascii_uppercase()) && has_jsx(self.src, span) {
            return Some(self.refuse(
                "component:react",
                format!("`{name}` is a React component (it returns JSX)"),
                span,
            ));
        }
        None
    }

    /// A closure whose parameters TS types from its declared function type: `let f: F = { a, b in … }`.
    /// `None` when a parameter has a type, a default or a pattern of its own.
    fn typed_closure(
        &mut self,
        name: &str,
        span: Span,
        ty: &TSType,
        arrow: &ArrowFunctionExpression,
    ) -> Option<String> {
        if arrow.r#async
            || arrow.type_parameters.is_some()
            || arrow.params.rest.is_some()
            || arrow.params.items.is_empty()
            || !matches!(ty, TSType::TSTypeReference(_))
        {
            return None;
        }
        // A parameter is a name, or an object pattern of names (`{ cleared }`), read from `argN`.
        type Param = (String, Span, Option<Vec<(String, Span)>>);
        let mut names: Vec<Param> = Vec::new();
        for (i, p) in arrow.params.items.iter().enumerate() {
            if p.type_annotation.is_some() || p.initializer.is_some() || p.optional {
                return None;
            }
            match &p.pattern {
                BindingPattern::BindingIdentifier(id) => names.push((id.name.to_string(), id.span, None)),
                BindingPattern::ObjectPattern(o) if o.rest.is_none() => {
                    let mut fields = Vec::new();
                    for prop in &o.properties {
                        let BindingPattern::BindingIdentifier(id) = &prop.value else { return None };
                        if !prop.shorthand {
                            return None;
                        }
                        fields.push((id.name.to_string(), id.span));
                    }
                    names.push((format!("arg{i}"), p.span, Some(fields)));
                }
                _ => return None,
            }
        }
        let ty = self.ty(ty);
        let saved = self.scope.clone();
        let mut prelude = Vec::new();
        let params: Vec<String> = names
            .iter()
            .map(|(n, s, fields)| {
                let bound = self.bind(n, *s);
                if let Some(fields) = fields {
                    let fields: Vec<String> = fields.iter().map(|(f, fs)| self.bind(f, *fs)).collect();
                    prelude.push(format!("let {{ {} }} = {bound}", fields.join(", ")));
                }
                bound
            })
            .collect();
        let body = self.closure_body(arrow);
        self.scope = saved;
        let name = self.bind(name, span);
        let body = if prelude.is_empty() { body } else { format!("{}\n{body}", prelude.join("\n")) };
        Some(format!("let {name}: {ty} = {{ {} in\n{body}\n}}", params.join(", ")))
    }

    fn arrow_fn(&mut self, name: &str, vis: &'static str, arrow: &ArrowFunctionExpression) -> String {
        let ret = arrow.return_type.as_deref().map(|t| &t.type_annotation);
        let text = self.fn_text(name, vis, arrow.r#async, &arrow.params, ret, Body::of_arrow(arrow));
        // `const f = <T,>(…) => …`: a generic `fn f<T>(…)` (a closure `let` takes no type parameters).
        self.generic_fn(name, text, arrow.type_parameters.as_deref(), arrow.span)
    }

    /// `fn name(` of `text` with the TS type parameters: `fn name<T>(`.
    fn generic_fn(
        &mut self,
        name: &str,
        text: String,
        params: Option<&oxc_ast::ast::TSTypeParameterDeclaration>,
        span: Span,
    ) -> String {
        match params {
            Some(p) if !p.params.is_empty() => {
                // `T extends string` (or `number`): compared with `==`, so `T: Equatable`.
                let names: Vec<String> = p
                    .params
                    .iter()
                    .map(|t| match &t.constraint {
                        Some(TSType::TSStringKeyword(_) | TSType::TSNumberKeyword(_)) => {
                            format!("{}: Equatable", t.name.name)
                        }
                        _ => t.name.name.to_string(),
                    })
                    .collect();
                let head = format!("fn {}(", self.name(name, Span::default()));
                match text.find(&head) {
                    Some(at) => {
                        let mut text = text;
                        text.insert_str(at + head.len() - 1, &format!("<{}>", names.join(", ")));
                        text
                    }
                    None => self.refuse("fn:generic", "a generic arrow function without a return type", span),
                }
            }
            _ => text,
        }
    }

    pub fn fn_text(
        &mut self,
        name: &str,
        vis: &'static str,
        is_async: bool,
        params: &FormalParameters,
        ret: Option<&TSType>,
        body: Body,
    ) -> String {
        let saved = self.scope.clone();
        let labels = self.labelled.get(name).cloned();
        let js_options = self.js_options.get(name).cloned();
        let (params, prelude) = match (&labels, js_options.as_ref().and_then(|o| o.as_deref())) {
            // `f(input: Options)` read as `input.x`: labels, and `input` the record of them.
            (Some(labels), Some(record)) => {
                let mut out = Vec::new();
                let mut fields = Vec::new();
                for (key, ty, optional) in labels {
                    let label = self.bind_param(key, Span::default());
                    out.push(if *optional {
                        format!("{label}: {} = none", optional_ty(ty))
                    } else {
                        format!("{label}: {ty}")
                    });
                    fields.push(format!("{key}: {label}"));
                }
                let record = self.bind(record, Span::default());
                (out.join(", "), vec![format!("let {record} = {{ {} }}", fields.join(", "))])
            }
            _ => self.fn_params(params, labels),
        };
        let ts_ret = ret;
        // `(…): Promise<void>` returning chained promises: `async throws` (`promise_fn`).
        let promise = !is_async && self.promise_fns.contains(name) && matches!(body, Body::Block(..));
        let is_async = is_async || promise;
        let promise_returns = std::mem::replace(&mut self.promise_returns, promise);
        let ret = match ret {
            _ if promise => None,
            Some(t) => self.ret_type(t, is_async),
            None => self.infer_ret(body),
        };
        // `(…): Child` that returns `null` on a path: `View?` (TS's `Child` takes `null`).
        let ret = match (ret, &body) {
            (Some(r), Body::Block(statements, _)) if r == "View" => {
                let mut returns = Vec::new();
                collect_returns(statements, &mut returns);
                let nothing = returns.iter().any(|r| r.argument.as_ref().is_none_or(is_nothing));
                Some(if nothing { "View?".to_string() } else { r })
            }
            (ret, _) => ret,
        };
        // A result type bloomc infers: a closure `let` (a `fn` signature is required).
        let closure = ret.as_deref() == Some(INFERRED);
        // A hook function without `->` has its last line's type (bloomc infers it).
        let inferred_hook = closure && self.hook_fn;
        let closure = closure && !inferred_hook;
        if closure && (is_async || params.contains(" = ")) {
            self.promise_returns = promise_returns;
            self.scope = saved;
            return self.refuse(
                "fn:return-type",
                "a function returning a value without a return type",
                match body {
                    Body::Expr(e) => e.span(),
                    Body::Block(_, end) => Span::new(end, end),
                },
            );
        }
        // TS's rejection of an await here rejects the function's promise: `async throws`.
        let throws = is_async
            && !ret.as_deref().is_some_and(|r| r.starts_with("View"))
            && self.throwing.contains(name);
        let text = match body {
            Body::Expr(e) => {
                if ret.is_some() {
                    if ret.as_deref().is_some_and(|r| r.starts_with("View")) {
                        self.view_value(e)
                    } else {
                        self.expr(e)
                    }
                } else {
                    self.stmt_expr(e)
                }
            }
            Body::Block(statements, end) => {
                if ret.as_deref().is_some_and(|r| r.starts_with("View")) && is_view_returns(statements) {
                    self.view_lines(statements, end)
                } else if throws {
                    let in_do = std::mem::replace(&mut self.in_do, true);
                    let text = self.block_stmts(statements, end, ret.is_some());
                    self.in_do = in_do;
                    text
                } else {
                    self.block_stmts(statements, end, ret.is_some())
                }
            }
        };
        let ret = if inferred_hook { None } else { ret };
        // The last `return` of a promise function is its end.
        let text = match text.strip_suffix("\nreturn") {
            Some(t) if promise => t.to_string(),
            _ if promise && text.trim() == "return" => String::new(),
            _ => text,
        };
        self.promise_returns = promise_returns;
        self.scope = saved;
        let text = if prelude.is_empty() { text } else { format!("{}\n{text}", prelude.join("\n")) };
        let name = self.name(name, Span::default());
        if closure {
            let head = if params.is_empty() { String::new() } else { format!(" {params} in") };
            return format!("{vis}let {name} = {{{head}\n{text}\n}}");
        }
        let keyword = if is_async { "async fn" } else { "fn" };
        let ret = ret.map(|r| format!(" -> {r}")).unwrap_or_default();
        let throws = if throws { " throws" } else { "" };
        let attr = if js_options.is_some() { "@jsOptions " } else { "" };
        // `(…): T | null` exported, whose `null` a TS module tells from `undefined`
        // (`toBeNull()`, `=== null`): `@jsNull`, so `none` is JS's `null` there (main's ruling).
        let attr = if !vis.is_empty()
            && ret.ends_with('?')
            && ts_ret.is_some_and(returns_null)
            && null_observed(&self.filename, &name)
        {
            format!("{attr}@jsNull ")
        } else {
            attr.to_string()
        };
        format!("{attr}{vis}{keyword} {name}({params}){throws}{ret} {{\n{text}\n}}")
    }

    /// A function's parameters, and the `let`s that destructure a typed object parameter.
    fn fn_params(
        &mut self,
        params: &FormalParameters,
        labels: Option<Vec<(String, String, bool)>>,
    ) -> (String, Vec<String>) {
        let mut out = Vec::new();
        let mut prelude = Vec::new();
        // `f({ a, b: local = 1 }: P)` called only with an object or a name: `a: A, b: B? = none`,
        // then `let local = b ?? 1` (TS's default applies to an absent field).
        if let Some(labels) = labels
            && let [param] = params.items.as_slice()
            && let BindingPattern::ObjectPattern(pattern) = &param.pattern
        {
            for (property, (key, ty, optional)) in pattern.properties.iter().zip(labels) {
                let (local, default) = match &property.value {
                    BindingPattern::BindingIdentifier(id) => (id, None),
                    BindingPattern::AssignmentPattern(a) => match &a.left {
                        BindingPattern::BindingIdentifier(id) => (id, Some(&a.right)),
                        _ => unreachable!("scan_labelled takes plain names"),
                    },
                    _ => unreachable!("scan_labelled takes plain names"),
                };
                let default = default.filter(|d| !crate::expr::is_nothing(d));
                self.scope.renames.remove(local.name.as_str());
                let label = self.bind_param(&key, property.span);
                let bound = self.bind(&local.name, local.span);
                let opt = optional_ty(&ty);
                // A default re-binds the value; the parameter takes an inner name, so the JS
                // has one binding of each (`isNested givenIsNested: Bool? = none`).
                let given = if default.is_some() && bound == label {
                    let mut chars = label.chars();
                    let first =
                        chars.next().map(|c| c.to_uppercase().collect::<String>()).unwrap_or_default();
                    format!("given{first}{}", chars.as_str())
                } else {
                    label.clone()
                };
                let head = if given == label { label.clone() } else { format!("{label} {given}") };
                out.push(if optional || default.is_some() {
                    format!("{head}: {opt} = none")
                } else {
                    format!("{head}: {ty}")
                });
                match default {
                    Some(value) => {
                        let value = self.expr(value);
                        prelude.push(format!("let {bound} = {given} ?? {value}"));
                        self.scope.decl.insert(bound.clone(), ty.clone());
                    }
                    None => {
                        if bound != label {
                            prelude.push(format!("let {bound} = {label}"));
                        }
                        self.scope.decl.insert(bound.clone(), if optional { opt } else { ty.clone() });
                    }
                }
            }
            return (out.join(", "), prelude);
        }
        let several = params.items.len() > 1;
        for (index, param) in params.items.iter().enumerate() {
            if let (BindingPattern::ObjectPattern(pattern), Some(t)) =
                (&param.pattern, &param.type_annotation)
            {
                let name = if several { format!("arg{index}") } else { "arg".to_string() };
                let ty = self.ty(&t.type_annotation);
                let pattern = self.record_pattern(pattern);
                prelude.push(format!("let {pattern} = {name}"));
                prelude.append(&mut self.pattern_defaults);
                // `{ isThread }: { isThread?: boolean } = {}`: a call may leave the record out.
                let default = match &param.initializer {
                    Some(value) if matches!(&**value, Expression::ObjectExpression(o) if o.properties.is_empty()) => {
                        " = {}".to_string()
                    }
                    Some(value) => format!(" = {}", self.expr(value)),
                    None => String::new(),
                };
                out.push(format!("{name}: {ty}{default}"));
                continue;
            }
            let BindingPattern::BindingIdentifier(id) = &param.pattern else {
                let (pattern, default) = match &param.pattern {
                    BindingPattern::AssignmentPattern(a) => (&a.left, Some(&a.right)),
                    other => (other, None),
                };
                if let (BindingPattern::BindingIdentifier(id), Some(default)) = (pattern, default) {
                    let ty = match &param.type_annotation {
                        Some(t) => self.ty(&t.type_annotation),
                        None => match literal_type(default) {
                            Some(t) => t.to_string(),
                            None => {
                                out.push(self.refuse(
                                    "param:untyped",
                                    format!("`{}` has no type", id.name),
                                    param.span,
                                ));
                                continue;
                            }
                        },
                    };
                    let value = self.expr(default);
                    out.push(format!("{}: {ty} = {value}", self.bind_param(&id.name, id.span)));
                    continue;
                }
                out.push(self.refuse("param:destructure", "a destructured parameter", param.span));
                continue;
            };
            self.scope.renames.remove(id.name.as_str());
            let name = self.bind_param(&id.name, id.span);
            let Some(t) = &param.type_annotation else {
                // `tallRow = false`: the default's literal type.
                if let Some(default) = &param.initializer
                    && let Some(ty) = literal_type(default)
                {
                    let value = self.expr(default);
                    self.scope.decl.insert(name.clone(), ty.to_string());
                    out.push(format!("{name}: {ty} = {value}"));
                    continue;
                }
                out.push(self.refuse("param:untyped", format!("`{}` has no type", id.name), param.span));
                continue;
            };
            if let TSType::TSTypeReference(r) = &t.type_annotation
                && let TSTypeName::IdentifierReference(tid) = &r.type_name
            {
                self.scope.types.insert(id.name.to_string(), tid.name.to_string());
            }
            let ty = match self.key_path_param(param) {
                Some(path) => path,
                None => self.ty(&t.type_annotation),
            };
            // A function's `ReactNode` parameter takes nothing too (`undefined`, `null`): `View?`.
            // One that every call gives text and that only goes to a TS component's prop is that
            // text (`Tr::text_params`): the component draws it in its own `Text`, as the TS did.
            let ty = if ty == "View" && self.is_react_node(&t.type_annotation) {
                if self.text_params.contains(&param.span.start) { "String?" } else { "View?" }.to_string()
            } else {
                ty
            };
            let declared =
                if param.optional && param.initializer.is_none() { optional_ty(&ty) } else { ty.clone() };
            self.scope.decl.insert(name.clone(), declared);
            let text = match &param.initializer {
                Some(default) => format!(
                    "{name}: {ty} = {}",
                    self.typed_value(default, self.scope.types.get(id.name.as_str()).cloned())
                ),
                None if param.optional => format!("{name}: {} = none", optional_ty(&ty)),
                None => format!("{name}: {ty}"),
            };
            out.push(text);
        }
        if let Some(rest) = &params.rest {
            out.push(self.rest_param(rest));
        }
        (out.join(", "), prelude)
    }

    /// A written return type; `void` (and an async function's `Promise<void>`) is none.
    fn ret_type(&mut self, t: &TSType, is_async: bool) -> Option<String> {
        if matches!(t, TSType::TSVoidKeyword(_)) {
            return None;
        }
        if is_async
            && let TSType::TSTypeReference(r) = t
            && let TSTypeName::IdentifierReference(id) = &r.type_name
            && id.name == "Promise"
            && let Some(inner) = r.type_arguments.as_ref().and_then(|a| a.params.first())
        {
            if matches!(inner, TSType::TSVoidKeyword(_)) {
                return None;
            }
            return Some(self.ty(inner));
        }
        Some(self.ty(t))
    }

    /// The return type left unwritten: UI, nothing, or a refusal.
    /// The imported TS function `e` calls (`f(…)`), when it is one.
    fn ts_call_of(&self, e: &Expression) -> Option<String> {
        let Expression::CallExpression(call) = e.without_parentheses() else { return None };
        let Expression::Identifier(id) = &call.callee else { return None };
        (self.imported.contains(id.name.as_str()) && !self.lang.contains_key(id.name.as_str()))
            .then(|| id.name.to_string())
    }

    /// `t(…)` of `const { t } = useTranslation()`.
    fn is_translation(&self, e: &Expression) -> bool {
        matches!(e.without_parentheses(), Expression::CallExpression(c)
            if matches!(&c.callee, Expression::Identifier(id) if id.name == "t")
                && self.imported.contains("useTranslation"))
    }

    fn infer_ret(&mut self, body: Body) -> Option<String> {
        match body {
            Body::Expr(e) => {
                if self.is_view(e) {
                    Some(if may_be_nothing(e) { "View?".into() } else { "View".into() })
                } else if is_effect(e)
                    && !matches!(e.without_parentheses(), Expression::CallExpression(c)
                        if !matches!(&c.callee, Expression::Identifier(id)
                            if self.scope.setters.contains_key(id.name.as_str())))
                {
                    // A call's value is the function's (`(r) => t(key(r))`); a setter's is
                    // a statement.
                    None
                } else if let Some(ty) = value_type(e) {
                    Some(ty.to_string())
                } else {
                    Some(INFERRED.into())
                }
            }
            Body::Block(statements, end) => {
                let values = return_values(statements);
                if values.is_empty() {
                    None
                } else if values.iter().all(|v| self.is_view(v) || is_nothing(v)) {
                    Some(if values.iter().any(|v| is_nothing(v) || may_be_nothing(v)) {
                        "View?".into()
                    } else {
                        "View".into()
                    })
                } else if let Some(ty) =
                    value_type(values[0]).filter(|t| values.iter().all(|v| value_type(v) == Some(t)))
                {
                    Some(ty.to_string())
                } else if values.iter().any(|v| self.is_translation(v))
                    && values.iter().all(|v| self.is_translation(v) || value_type(v) == Some("String"))
                {
                    // i18next's `t(key, …)` (of `useTranslation()`) is a string, as a literal is.
                    Some("String".into())
                } else if let Some(callee) = self.ts_call_of(values[0])
                    && values.iter().all(|v| self.ts_call_of(v).as_deref() == Some(callee.as_str()))
                {
                    // Every return is a call of one imported TS function: its result type.
                    Some(format!("Foreign<\"ReturnType<typeof {callee}>\">"))
                } else {
                    let _ = end;
                    Some(INFERRED.into())
                }
            }
        }
    }

    // ---- statements ------------------------------------------------------------

    /// A block's statements; with `tail`, a last `return e` is the result `e`.
    pub fn block_stmts(&mut self, statements: &[Statement], end: u32, tail: bool) -> String {
        let loop_block = std::mem::replace(&mut self.loop_block, false);
        let mut lines = Vec::new();
        let mut previous: Option<u32> = None;
        let mut skip = 0;
        for (i, statement) in statements.iter().enumerate() {
            let span = statement.span();
            let note = self.note(span.start);
            if previous.is_some_and(|p| self.blank_between(p, span.start)) {
                lines.push(String::new());
            }
            previous = Some(span.end);
            let last = i + 1 == statements.len();
            if skip > 0 {
                skip -= 1;
                continue;
            }
            // `const [h, m] = s.split(':').map(Number); if (!Number.isInteger(h) || …) return x;`:
            // one `guard let`, each element read as JS reads past the end and then `Int(exactly:)`.
            if let Some((text, taken)) = self.integer_parts_guard(statements, i) {
                let reviews = self.take_reviews();
                lines.push(format!("{note}{reviews}{text}"));
                skip = taken - 1;
                continue;
            }
            // A JSON value narrowed by its kind (`crate::json`): `if let x = x.string`, `guard let`.
            if let Some((text, taken)) = self.json_statement(statements, i) {
                let reviews = self.take_reviews();
                lines.push(format!("{note}{reviews}{text}"));
                skip = taken - 1;
                continue;
            }
            // `if (c) continue;` in a loop's body: the rest of the body runs when `!c`.
            if loop_block
                && let Statement::IfStatement(s) = statement
                && s.alternate.is_none()
                && is_continue(&s.consequent)
            {
                let test = self.test_negated(&s.test);
                let test = crate::expr::strip_parens(&test).to_string();
                let reviews = self.take_reviews();
                self.loop_block = true;
                let rest = self.block_stmts(&statements[i + 1..], end, tail);
                lines.push(format!("{note}{reviews}if {test} {{\n{rest}\n}}"));
                return lines.join("\n");
            }
            let text = match statement {
                Statement::ReturnStatement(r) if last && tail => match &r.argument {
                    Some(value) => self.expr(value),
                    None => String::new(),
                },
                Statement::TryStatement(t) => self.try_stmt(t, last),
                // The last statement's bare block: nothing after it sees its names, and a
                // name may be declared again, so its statements are this block's (its `return`
                // stays the function's tail).
                Statement::BlockStatement(b) if last => self.block_stmts(&b.body, b.span.end, tail),
                other => self.stmt(other),
            };
            let reviews = self.take_reviews();
            lines.push(format!("{note}{reviews}{text}"));
        }
        let note = self.note(end);
        if !note.is_empty() {
            lines.push(note.trim_end().to_string());
        }
        lines.join("\n")
    }

    pub fn stmt(&mut self, statement: &Statement) -> String {
        match statement {
            Statement::VariableDeclaration(v) => {
                let immutable = v.kind == VariableDeclarationKind::Const;
                if !immutable && v.kind != VariableDeclarationKind::Let {
                    return self.refuse("statement:var", "a `var`", v.span);
                }
                let mut out = Vec::new();
                for d in &v.declarations {
                    match &d.init {
                        Some(init) => out.push(self.let_decl(d, init, immutable)),
                        // `let host: string;` assigned on every path after (tsc checked
                        // it): a `var` from any start value of its type.
                        None => {
                            let ty = d.type_annotation.as_ref().map(|t| self.ty(&t.type_annotation));
                            let start = match ty.as_deref() {
                                Some("String") => Some("\"\""),
                                Some("Float") | Some("Int") => Some("0"),
                                Some("Bool") => Some("false"),
                                Some(t) if t.ends_with('?') => Some("none"),
                                _ => None,
                            };
                            match (&d.id, start, ty) {
                                (BindingPattern::BindingIdentifier(id), Some(start), Some(ty)) => {
                                    let name = self.bind(&id.name, id.span);
                                    out.push(format!("var {name}: {ty} = {start}"));
                                }
                                _ => out.push(self.refuse(
                                    "statement:uninitialised",
                                    "a `let` without a value or a simple type",
                                    d.span,
                                )),
                            }
                        }
                    }
                }
                out.join("\n")
            }
            Statement::ExpressionStatement(s) => self.stmt_expr(&s.expression),
            Statement::IfStatement(s) => {
                let parts = self.test_parts(&s.test, true);
                // Only a plain `if let` rebinds (an optional `String`'s test is spelled `s != none && …`).
                let (bound, then) = match &parts {
                    crate::expr::Test::Bind(_, None) => {
                        self.unwrapped_branch(&parts, s.consequent.span(), |tr| tr.block_of(&s.consequent))
                    }
                    _ => (None, self.block_of(&s.consequent)),
                };
                let test = match (parts, bound) {
                    (crate::expr::Test::Plain(text), _) => text,
                    (crate::expr::Test::Bind(name, None), bound) => {
                        format!("let {} = {name}", bound.unwrap_or_else(|| name.clone()))
                    }
                    (crate::expr::Test::Bind(..), _) => self.test(&s.test, false),
                };
                let test = crate::expr::strip_parens(&test).to_string();
                match &s.alternate {
                    None => format!("if {test} {{\n{then}\n}}"),
                    Some(Statement::IfStatement(_)) => {
                        let otherwise = self.stmt(s.alternate.as_ref().expect("an else"));
                        format!("if {test} {{\n{then}\n}} else {otherwise}")
                    }
                    Some(alternate) => {
                        let otherwise = self.block_of(alternate);
                        format!("if {test} {{\n{then}\n}} else {{\n{otherwise}\n}}")
                    }
                }
            }
            // In a promise function (`promise_fn`): the returned promise's steps, then `return`.
            Statement::ReturnStatement(r)
                if self.promise_returns
                    && let Some(value) = &r.argument
                    && let Some(steps) = promise_return(value, &self.promise_fns) =>
            {
                let (head, arrow) = match steps {
                    PromiseReturn::Yield(arrow) => ("await Task.yield()".to_string(), Some(arrow)),
                    PromiseReturn::Then(p, arrow) => (format!("try await {}", self.expr(p)), Some(arrow)),
                    PromiseReturn::Await(call) => (format!("try await {}", self.expr(call)), None),
                };
                let body = arrow.map(|a| self.closure_body(a)).unwrap_or_default();
                let body = body.trim();
                if body.is_empty() { format!("{head}\nreturn") } else { format!("{head}\n{body}\nreturn") }
            }
            Statement::ReturnStatement(r) => match &r.argument {
                Some(value) => format!("return {}", self.expr(value)),
                None if self.loop_return => "continue".into(),
                None if self.try_return => "return ok(())".into(),
                None => "return".into(),
            },
            Statement::ForOfStatement(f) => {
                let item = match &f.left {
                    oxc_ast::ast::ForStatementLeft::VariableDeclaration(v) => match v.declarations.as_slice()
                    {
                        [d] => match &d.id {
                            BindingPattern::BindingIdentifier(id) => {
                                Some((self.bind(&id.name, id.span), None))
                            }
                            // `for (const { a } of xs)`: the item, then its fields.
                            BindingPattern::ObjectPattern(p) => {
                                Some(("item".to_string(), Some(self.record_pattern(p))))
                            }
                            // `for (const [k, v] of entries)`: a tuple.
                            BindingPattern::ArrayPattern(p)
                                if p.rest.is_none()
                                    && p.elements.iter().all(|e| {
                                        e.as_ref()
                                            .is_none_or(|e| matches!(e, BindingPattern::BindingIdentifier(_)))
                                    }) =>
                            {
                                let names: Vec<String> = p
                                    .elements
                                    .iter()
                                    .map(|e| match e {
                                        Some(BindingPattern::BindingIdentifier(id)) => {
                                            self.bind(&id.name, id.span)
                                        }
                                        _ => "_".to_string(),
                                    })
                                    .collect();
                                Some((format!("({})", names.join(", ")), None))
                            }
                            _ => None,
                        },
                        _ => None,
                    },
                    _ => None,
                };
                let Some((item, pattern)) = item else {
                    return self.refuse("statement:for-pattern", "a `for…of` over a pattern", f.span);
                };
                let list = self.head_expr(&f.right);
                // An item of a JSON array is a JSON value (`crate::json`).
                if pattern.is_none() && self.json_kind(&f.right) == Some(crate::json::Json::Array) {
                    self.scope.decl.insert(item.clone(), crate::json::VALUE.to_string());
                }
                self.loop_block = true;
                self.loops += 1;
                let body = self.block_of(&f.body);
                self.loops -= 1;
                self.loop_block = false;
                let body = match pattern {
                    Some(p) => format!("let {p} = {item}\n{body}"),
                    None => body,
                };
                format!("for {item} in {list} {{\n{body}\n}}")
            }
            Statement::TryStatement(t) => self.try_stmt(t, false),
            // In a `Result` closure (a `try` written as one): its error. In `catching` or a closure
            // TS calls (`mutationFn`, `queryFn`): `fail(e)`, TS's throw (bloomc checks
            // that TS calls it, B0222).
            Statement::ThrowStatement(t) if self.in_do => format!("throw {}", self.expr(&t.argument)),
            Statement::ThrowStatement(t) if self.try_return => {
                format!("return err({})", self.expr(&t.argument))
            }
            Statement::ThrowStatement(t) if self.propagate || self.closures > 0 => {
                format!("fail({})", self.expr(&t.argument))
            }
            Statement::ThrowStatement(t) => {
                self.refuse("statement:throw", "`throw` outside a closure (return a `Result`)", t.span)
            }
            Statement::SwitchStatement(s) => self.switch(s),
            // A bare block is a scope: `do { … }`. (The last statement's block is spliced, in
            // `block_stmts`.)
            Statement::BlockStatement(b) => {
                let body = self.block_stmts(&b.body, b.span.end, false);
                format!("do {{\n{body}\n}}")
            }
            Statement::FunctionDeclaration(f) => {
                self.refuse("fn:nested", "a function inside a function", f.span)
            }
            // A C-style `for` with no `continue`: a `while` over its counter, in a scope of its own.
            Statement::ForStatement(f) => match self.counting_for(f) {
                Some(text) => text,
                None => self.refuse("statement:for", "a C-style `for`", f.span),
            },
            Statement::WhileStatement(w) => {
                let test = self.head_expr(&w.test);
                self.loops += 1;
                let body = self.block_of(&w.body);
                self.loops -= 1;
                format!("while {test} {{\n{body}\n}}")
            }
            // Swift's `break` and `continue` of the loop they are in.
            Statement::BreakStatement(b) if b.label.is_none() && self.loops > 0 => "break".into(),
            Statement::ContinueStatement(c) if c.label.is_none() && self.loops > 0 => "continue".into(),
            Statement::EmptyStatement(_) => String::new(),
            other => self.refuse("statement", "a statement with no `.bloom` form", other.span()),
        }
    }

    /// `statements[i]` declaring a value the statements after it build: its name and
    /// the index of the last statement that writes it. Each statement in between
    /// writes it (and no state); none returns.
    fn built_value(&self, statements: &[Statement], i: usize) -> Option<(String, usize)> {
        let Statement::VariableDeclaration(v) = &statements[i] else { return None };
        let [d] = v.declarations.as_slice() else { return None };
        let BindingPattern::BindingIdentifier(id) = &d.id else { return None };
        let name = id.name.as_str();
        let built = v.kind == VariableDeclarationKind::Let
            || matches!(
                d.init.as_ref().map(|e| e.without_parentheses()),
                Some(Expression::ArrayExpression(_))
            );
        if !built {
            return None;
        }
        let text = |s: &Statement| &self.src[s.span().start as usize..s.span().end as usize];
        let mut last = None;
        // Local closures that build it (`const push = (…) => { x.push(…) }`), and their calls.
        let mut writers: Vec<&str> = Vec::new();
        for (j, statement) in statements.iter().enumerate().skip(i + 1) {
            let t = text(statement);
            if let Statement::VariableDeclaration(w) = statement
                && w.kind == VariableDeclarationKind::Const
                && let [wd] = w.declarations.as_slice()
                && let BindingPattern::BindingIdentifier(wid) = &wd.id
                && matches!(
                    wd.init.as_ref().map(|e| e.without_parentheses()),
                    Some(Expression::ArrowFunctionExpression(_))
                )
                && writes_name(t, name)
            {
                writers.push(wid.name.as_str());
                last = Some(j);
                continue;
            }
            let calls_writer = matches!(statement, Statement::ExpressionStatement(_))
                && writers.iter().any(|w| t.strip_prefix(w).is_some_and(|r| r.starts_with('(')));
            if calls_writer {
                last = Some(j);
                continue;
            }
            if !writes_name(t, name) {
                break;
            }
            let mut returns = Vec::new();
            collect_returns(std::slice::from_ref(statement), &mut returns);
            if !returns.is_empty()
                || matches!(statement, Statement::VariableDeclaration(_) | Statement::FunctionDeclaration(_))
                || writes_state(self, statement)
            {
                break;
            }
            last = Some(j);
        }
        let last = last?;
        // Read after it is built (a `let` never written after is a plain member).
        Some((name.to_string(), last))
    }

    /// The member for [`Tr::built_value`]: `let x = { var x = init … return x }()`.
    fn built_member(&mut self, name: &str, statements: &[Statement], first: usize, last: usize) -> String {
        let Statement::VariableDeclaration(v) = &statements[first] else { unreachable!() };
        let d = &v.declarations[0];
        let saved = self.scope.clone();
        let declared = match &d.init {
            Some(init) => self.let_decl(d, init, false),
            // `let body; if (c) { body = a } else { body = b }`: the branches give it.
            None if first + 1 == last && assigns_every_branch(&statements[last], name) => {
                let saved_assign = self.scope.assign_returns.replace(name.to_string());
                let body = self.block_stmts(&statements[last..=last], statements[last].span().end, false);
                self.scope.assign_returns = saved_assign;
                self.scope = saved;
                let outer = self.bind(name, d.span);
                return format!("let {outer} = {{\n{body}\n}}()");
            }
            // `let label: string;` then assigned on every path (TS checks it): any start value.
            None => {
                let ty = d.type_annotation.as_ref().map(|t| self.ty(&t.type_annotation));
                let start = match ty.as_deref() {
                    Some("String") => "\"\"",
                    Some("Float") | Some("Int") => "0",
                    Some("Bool") => "false",
                    Some(t) if t.ends_with('?') => "none",
                    _ => {
                        self.scope = saved;
                        return self.refuse("view:mutable", "a `let` without a value in a view", d.span);
                    }
                };
                format!("var {name}: {} = {start}", ty.unwrap_or_default())
            }
        };
        let declared = declared.replacen("let ", "var ", 1);
        let body = self.block_stmts(&statements[first + 1..=last], statements[last].span().end, false);
        self.scope = saved;
        let outer = self.bind(name, d.span);
        format!("let {outer} = {{\n{declared}\n{body}\nreturn {name}\n}}()")
    }

    /// A `switch` as a `match` on its literals (an `if` chain on other cases): each
    /// case group ends in `break`, `return` or `throw`; a fallthrough into a case
    /// with statements of its own is refused.
    fn switch(&mut self, s: &oxc_ast::ast::SwitchStatement) -> String {
        // The groups: the tests, whether `default` is among them, and what they run.
        let mut groups: Vec<(Vec<&Expression>, bool, &[Statement])> = Vec::new();
        let mut tests = Vec::new();
        let mut default = false;
        let mut checked = false;
        for (i, case) in s.cases.iter().enumerate() {
            match &case.test {
                Some(t) => tests.push(t),
                None => default = true,
            }
            if case.consequent.is_empty() && i + 1 < s.cases.len() {
                continue;
            }
            let mut body: &[Statement] = &case.consequent;
            // A block body (`case x: { … }`) is its statements.
            if let [Statement::BlockStatement(b)] = body {
                body = &b.body;
            }
            let ends = match body.last() {
                Some(Statement::BreakStatement(b)) if b.label.is_none() => {
                    body = &body[..body.len() - 1];
                    true
                }
                Some(Statement::ReturnStatement(_) | Statement::ThrowStatement(_)) => true,
                None => true,
                _ => i + 1 == s.cases.len(),
            };
            if !ends || body.iter().any(has_break) {
                return self.refuse(
                    "statement:switch",
                    "a `switch` case that falls through or breaks early",
                    case.span,
                );
            }
            // `default: { const unhandled: never = action; throw … }`: TS's exhaustiveness check.
            // Swift's `switch` checks it itself (bloomc), so the arm is not written.
            if default
                && tests.is_empty()
                && let Some(Statement::VariableDeclaration(v)) = body.first()
                && v.declarations.iter().any(|d| {
                    d.type_annotation
                        .as_ref()
                        .is_some_and(|t| matches!(t.type_annotation, TSType::TSNeverKeyword(_)))
                })
            {
                default = false;
                checked = true;
                continue;
            }
            groups.push((std::mem::take(&mut tests), std::mem::replace(&mut default, false), body));
        }
        let literal = |e: &Expression| {
            matches!(e.without_parentheses(), Expression::StringLiteral(_) | Expression::NumericLiteral(_))
        };
        let subject = self.head_expr(&s.discriminant);
        let end = s.span.end;
        let all_literal = groups.iter().all(|(tests, ..)| tests.iter().all(|t| literal(t)));
        let mut arms = Vec::new();
        let mut fallback = None;
        for (tests, default, body) in &groups {
            let saved = self.scope.clone();
            let text = self.block_stmts(body, end, false);
            self.scope = saved;
            if *default {
                fallback = Some(text);
                continue;
            }
            let values: Vec<String> = tests.iter().map(|t| self.expr(t)).collect();
            arms.push((values, text));
        }
        // Every case returns a value and there is no `default`: TS's exhaustive `switch` on a
        // literal union (a function that returns from it), so no `case _` (bloomc checks it).
        let exhaustive = fallback.is_none()
            && (checked
                || groups.iter().all(|(_, _, body)| {
                    matches!(body.last(), Some(Statement::ReturnStatement(r)) if r.argument.is_some())
                }));
        if all_literal {
            let mut lines: Vec<String> = arms
                .into_iter()
                .map(|(v, text)| format!("case {} => {{\n{text}\n}}", v.join(" | ")))
                .collect();
            if !exhaustive {
                lines.push(format!("case _ => {{\n{}\n}}", fallback.unwrap_or_default()));
            }
            return format!("match {subject} {{\n{}\n}}", lines.join("\n"));
        }
        // Cases of TS values: an `if` chain on `==` (the `switch`'s `===`).
        if !crate::expr::is_postfix_text(&subject) {
            return self.refuse(
                "statement:switch",
                "a `switch` on a computed value with cases that are not literals",
                s.span,
            );
        }
        let branches: Vec<String> = arms
            .into_iter()
            .map(|(values, text)| {
                let test: Vec<String> = values.iter().map(|v| format!("{subject} == {v}")).collect();
                format!("if {} {{\n{text}\n}}", test.join(" || "))
            })
            .collect();
        let mut out = branches.join(" else ");
        if let Some(f) = fallback {
            out = if out.is_empty() { f } else { format!("{out} else {{\n{f}\n}}") };
        }
        out
    }

    pub fn block_of(&mut self, statement: &Statement) -> String {
        match statement {
            Statement::BlockStatement(b) => self.block_stmts(&b.body, b.span.end, false),
            other => self.stmt(other),
        }
    }

    /// An expression in statement position: a setter call is an assignment.
    /// Whether `e` (a branch of a statement's `?:` or `&&`) calls a state setter.
    /// (Or calls a local async function, whose promise no one reads: blocked's `onPress={() =>
    /// !isBlocking && handleBlock(user)}`. An arrow's body may be a value, `find((t) => a && f(t))`,
    /// so other calls keep their `&&`.)
    fn writes_state(&self, e: &Expression) -> bool {
        match e.without_parentheses() {
            Expression::CallExpression(call) => matches!(
                &call.callee,
                Expression::Identifier(id) if self.scope.setters.contains_key(id.name.as_str())
                    || self.async_fns.contains(id.name.as_str())
            ),
            Expression::ConditionalExpression(c) => {
                self.writes_state(&c.consequent) || self.writes_state(&c.alternate)
            }
            _ => false,
        }
    }

    pub fn stmt_expr(&mut self, e: &Expression) -> String {
        if let Some(timer) = self.timeout_stmt(e) {
            return timer;
        }
        match e {
            Expression::CallExpression(call)
                if let Expression::StaticMemberExpression(m) = &call.callee
                    && let Expression::Identifier(object) = &m.object
                    && let Some(kind) = self.scope.collections.get(object.name.as_str())
                    && (kind == "Array")
                        == matches!(m.property.name.as_str(), "push" | "unshift" | "splice")
                    && matches!(
                        m.property.name.as_str(),
                        "add" | "set" | "delete" | "clear" | "push" | "unshift" | "splice"
                    ) =>
            {
                // `s.add(x)` changes `s` in place; a Bloom `Set` is a value, so it is reassigned.
                let name = self.name(&object.name, object.span);
                let args: Vec<String> = call
                    .arguments
                    .iter()
                    .map(|a| a.as_expression().map_or_else(String::new, |e| self.expr(e)))
                    .collect();
                let method = match m.property.name.as_str() {
                    // `xs.push(a, b)`: a Bloom list is a value too.
                    "push" => return format!("{name} = [..{name}, {}]", args.join(", ")),
                    "unshift" => return format!("{name} = [{}, ..{name}]", args.join(", ")),
                    // `xs.splice(i, 1)`: the list without its `i`th element.
                    "splice" if args.len() == 2 && args[1] == "1" => {
                        return format!("{name} = {name}.removing(at: {})", args[0]);
                    }
                    "splice" => return self.refuse("mutation", "`splice` other than `(i, 1)`", call.span),
                    "add" => "inserting",
                    "set" => "setting",
                    "delete" => "removing",
                    _ => return format!("{name} = {}()", self.scope.collections[object.name.as_str()]),
                };
                format!("{name} = {name}.{method}({})", args.join(", "))
            }
            // `xs.forEach((x) => …)` is a `for`; `(x, i)` iterates `xs.enumerated()`.
            Expression::CallExpression(call)
                if let Expression::StaticMemberExpression(m) = &call.callee
                    && m.property.name == "forEach"
                    && !m.optional
                    && let [Argument::ArrowFunctionExpression(arrow)] = call.arguments.as_slice()
                    && !arrow.r#async
                    && arrow.params.rest.is_none()
                    && arrow
                        .params
                        .items
                        .iter()
                        .all(|p| matches!(p.pattern, BindingPattern::BindingIdentifier(_)))
                    && matches!(arrow.params.items.len(), 1 | 2)
                    // A bare `return` in the callback is a `continue` in a `for` (none inside
                    // a loop of the callback, where it would continue that loop).
                    && loop_safe_returns(crate::view::arrow_statements(arrow), false) =>
            {
                let list = self.head_expr(&m.object);
                let names: Vec<String> = arrow
                    .params
                    .items
                    .iter()
                    .map(|p| {
                        let BindingPattern::BindingIdentifier(id) = &p.pattern else { unreachable!() };
                        self.bind(&id.name, id.span)
                    })
                    .collect();
                self.pending_loop_return = true;
                let body = self.closure_body(arrow);
                match names.as_slice() {
                    [x] => format!("for {x} in {list} {{\n{body}\n}}"),
                    [x, i] => format!("for ({i}, {x}) in {list}.enumerated() {{\n{body}\n}}"),
                    _ => unreachable!(),
                }
            }
            Expression::CallExpression(call) => {
                if let Expression::Identifier(id) = &call.callee
                    && let Some(setter) = self.scope.setters.get(id.name.as_str()).cloned()
                {
                    return self.set_state(&setter.state, call);
                }
                // `router.push(c ? { pathname, params } : "/search")`: a TS union argument whose
                // branches have no one Bloom type, so the call is made in each branch.
                if let [Argument::ConditionalExpression(c)] = call.arguments.as_slice()
                    && {
                        let kind = |e: &Expression| match e.without_parentheses() {
                            Expression::ObjectExpression(_) => 1,
                            Expression::StringLiteral(_) | Expression::TemplateLiteral(_) => 2,
                            _ => 0,
                        };
                        let (a, b) = (kind(&c.consequent), kind(&c.alternate));
                        a != 0 && b != 0 && a != b
                    }
                {
                    let callee = self.expr(&call.callee);
                    let test = self.test(&c.test, false);
                    let test = crate::expr::strip_parens(&test).to_string();
                    let a = self.expr(&c.consequent);
                    let b = self.expr(&c.alternate);
                    return format!("if {test} {{\n{callee}({a})\n}} else {{\n{callee}({b})\n}}");
                }
                self.expr(e)
            }
            // `() => (c ? setStep('edit') : back())`: the parentheses say nothing here.
            Expression::ParenthesizedExpression(p)
                if self.writes_state(&p.expression)
                    || matches!(p.expression.without_parentheses(), Expression::LogicalExpression(l)
                        if l.operator == LogicalOperator::And && self.writes_state(&l.right)) =>
            {
                self.stmt_expr(p.expression.without_parentheses())
            }
            // `c ? setStep('edit') : back?.()` as a statement (a handler's body): its value is
            // unused, so it is an `if`, and each branch a statement (a setter writes the state).
            Expression::ConditionalExpression(c)
                if self.writes_state(&c.consequent) || self.writes_state(&c.alternate) =>
            {
                let test = self.test(&c.test, false);
                let test = crate::expr::strip_parens(&test).to_string();
                let then = self.stmt_expr(c.consequent.without_parentheses());
                let otherwise = self.stmt_expr(c.alternate.without_parentheses());
                format!("if {test} {{\n{then}\n}} else {{\n{otherwise}\n}}")
            }
            // `ready && setOpen(true)` as a statement: an `if`.
            Expression::LogicalExpression(l)
                if l.operator == LogicalOperator::And && self.writes_state(&l.right) =>
            {
                let test = self.test(&l.left, false);
                let test = crate::expr::strip_parens(&test).to_string();
                let then = self.stmt_expr(l.right.without_parentheses());
                format!("if {test} {{\n{then}\n}}")
            }
            Expression::UnaryExpression(u) if u.operator == UnaryOperator::Void => match &u.argument {
                // `void (async () => { … })()`: Swift's `task { … }`, the body in place.
                Expression::CallExpression(c)
                    if c.arguments.is_empty()
                        && let Expression::ArrowFunctionExpression(a) = c.callee.without_parentheses()
                        && a.r#async
                        && a.params.items.is_empty()
                        && a.params.rest.is_none() =>
                {
                    format!("task {{\n{}\n}}", self.closure_body(a))
                }
                // TS's unawaited promise may reject: `try await` (unhandled, as TS's was), unless
                // it is a local Bloom function that does not throw.
                Expression::CallExpression(c) => {
                    // A query's `refetch()`/`fetchNextPage()` or a mutation's call: already a
                    // statement of its own (`task { try? await q.loadMore() }`).
                    if let Some(text) = self.query_cache_call(c, false) {
                        return text;
                    }
                    let call = self.expr(&u.argument);
                    let bloom = self.awaits_bloom(&u.argument) && !self.awaits_throwing(&u.argument);
                    if bloom {
                        format!("task {{ await {call} }}")
                    } else {
                        format!("task {{ try await {call} }}")
                    }
                }
                other => self.refuse("operator:void", "`void` of something other than a call", other.span()),
            },
            Expression::AssignmentExpression(a) => {
                let op = match a.operator {
                    AssignmentOperator::Assign => "=",
                    AssignmentOperator::Addition => "+=",
                    AssignmentOperator::Subtraction => "-=",
                    AssignmentOperator::Multiplication => "*=",
                    op => {
                        return self.refuse(
                            &format!("operator:{}", op.as_str()),
                            format!("`{}`", op.as_str()),
                            a.span,
                        );
                    }
                };
                let target = match &a.left {
                    // A branch's last write of a value the branches give: its `return`.
                    AssignmentTarget::AssignmentTargetIdentifier(id)
                        if op == "=" && self.scope.assign_returns.as_deref() == Some(id.name.as_str()) =>
                    {
                        return format!("return {}", self.expr(&a.right));
                    }
                    AssignmentTarget::AssignmentTargetIdentifier(id) => self.name(&id.name, id.span),
                    // `r.current = v`: a `@ref` is written by its name.
                    AssignmentTarget::StaticMemberExpression(m)
                        if m.property.name == "current"
                            && matches!(&m.object, Expression::Identifier(o) if self.scope.refs.contains(o.name.as_str())) =>
                    {
                        let Expression::Identifier(o) = &m.object else { unreachable!() };
                        self.name(&o.name, o.span)
                    }
                    // `r.current[k] = v`: a keyed write into a ref's value, a subscript set.
                    AssignmentTarget::ComputedMemberExpression(m)
                        if let Expression::StaticMemberExpression(inner) = m.object.without_parentheses()
                            && inner.property.name == "current"
                            && let Expression::Identifier(o) = &inner.object
                            && self.scope.refs.contains(o.name.as_str())
                            && op == "=" =>
                    {
                        let name = self.name(&o.name, o.span);
                        let key = self.expr(&m.expression);
                        let value = self.expr(&a.right);
                        return format!("{name}[{key}] = {value}");
                    }
                    // `params.q = v` on a local object literal: `params = { ..params, q: v }`.
                    AssignmentTarget::StaticMemberExpression(m)
                        if let Expression::Identifier(o) = &m.object
                            && self.scope.grown.get(o.name.as_str()) == Some(&false)
                            && op != "*=" =>
                    {
                        let name = self.name(&o.name, o.span);
                        let field = m.property.name.as_str();
                        let value = self.expr(&a.right);
                        let value = match op {
                            "=" => value,
                            op => format!("{name}.{field} {} {value}", &op[..1]),
                        };
                        return format!("{name} = {{ ..{name}, {field}: {value} }}");
                    }
                    // `counts[k] = v` on a local object literal: Swift's subscript set, `counts[k] = v`
                    // (inside a closure too, which writes the captured `var`).
                    AssignmentTarget::ComputedMemberExpression(m)
                        if let Expression::Identifier(o) = &m.object
                            && self.scope.grown.get(o.name.as_str()) == Some(&true)
                            && op != "*=" =>
                    {
                        let name = self.name(&o.name, o.span);
                        let key = self.expr(&m.expression);
                        let value = self.expr(&a.right);
                        let value = match op {
                            "=" => value,
                            op => format!("({name}[{key}] ?? 0) {} {value}", &op[..1]),
                        };
                        return format!("{name}[{key}] = {value}");
                    }
                    // `player.loop = true`: a field of a TS value is TS's to write (spec 4.6);
                    // on a Bloom value the checker refuses it.
                    AssignmentTarget::StaticMemberExpression(m) => {
                        format!("{}.{}", self.expr(&m.object), m.property.name)
                    }
                    other => {
                        return self.refuse(
                            "mutation",
                            "a write to an object's field (values are immutable)",
                            other.span(),
                        );
                    }
                };
                let value = self.expr(&a.right);
                format!("{target} {op} {value}")
            }
            Expression::UpdateExpression(u) => match &u.argument {
                SimpleAssignmentTarget::AssignmentTargetIdentifier(id) => {
                    let op = if u.operator == oxc_syntax::operator::UpdateOperator::Increment {
                        "+="
                    } else {
                        "-="
                    };
                    format!("{} {op} 1", self.name(&id.name, id.span))
                }
                SimpleAssignmentTarget::StaticMemberExpression(m) => {
                    let op = if u.operator == oxc_syntax::operator::UpdateOperator::Increment {
                        "+="
                    } else {
                        "-="
                    };
                    format!("{}.{} {op} 1", self.expr(&m.object), m.property.name)
                }
                other => self.refuse("mutation", "`++` on an object's field", other.span()),
            },
            Expression::ChainExpression(chain) => match &chain.expression {
                oxc_ast::ast::ChainElement::CallExpression(call) => self.optional_call(call),
                _ => self.expr(e),
            },
            _ => self.expr(e),
        }
    }

    /// `setX(v)` as `x = v`; a functional update `setX((p) => f(p))` as `x = f(x)`.
    /// `setTimeout(() => f(), ms)` whose timer id nothing keeps: work that outlives the view, as
    /// JS's timer does, `Task.run { _ in try await sleep(for: .milliseconds(ms)) … }` (stdlib).
    fn timeout_stmt(&mut self, e: &Expression) -> Option<String> {
        let Expression::CallExpression(call) = e.without_parentheses() else { return None };
        let Expression::Identifier(id) = &call.callee else { return None };
        if id.name != "setTimeout"
            || self.imported.contains("setTimeout")
            || self.bound.contains("setTimeout")
        {
            return None;
        }
        let [Argument::ArrowFunctionExpression(arrow), delay] = call.arguments.as_slice() else {
            return None;
        };
        if !arrow.params.items.is_empty() || arrow.params.rest.is_some() || arrow.r#async {
            return None;
        }
        let ms = match delay.as_expression()?.without_parentheses() {
            Expression::NumericLiteral(n) if n.value >= 0.0 && n.value.fract() == 0.0 => {
                format!("{}", n.value as u64)
            }
            _ => return None,
        };
        let body = match arrow.get_expression() {
            Some(e) => self.stmt_expr(e),
            None => self.block_stmts(arrow_statements(arrow), arrow_end(arrow), false),
        };
        Some(format!("Task.run {{ _ in\ntry await sleep(for: .milliseconds({ms}))\n{body}\n}}"))
    }

    /// `const [a, b] = await Promise.all([x, y])`: Swift's concurrent bindings, each started at
    /// once and awaited together (`async let`), a rejection thrown as `Promise.all`'s is.
    fn promise_all_let(&mut self, d: &VariableDeclarator, init: &Expression) -> Option<String> {
        let BindingPattern::ArrayPattern(pattern) = &d.id else { return None };
        let Expression::AwaitExpression(awaited) = init.without_parentheses() else { return None };
        let Expression::CallExpression(call) = awaited.argument.without_parentheses() else { return None };
        let Expression::StaticMemberExpression(m) = &call.callee else { return None };
        if m.property.name != "all"
            || !matches!(&m.object, Expression::Identifier(o) if o.name == "Promise")
            || self.imported.contains("Promise")
            || self.bound.contains("Promise")
            || pattern.rest.is_some()
        {
            return None;
        }
        let [Argument::ArrayExpression(list)] = call.arguments.as_slice() else { return None };
        if list.elements.len() != pattern.elements.len() {
            return None;
        }
        let mut names = Vec::new();
        for element in &pattern.elements {
            let Some(BindingPattern::BindingIdentifier(id)) = element else { return None };
            names.push((id.name.to_string(), id.span));
        }
        let mut lines = Vec::new();
        let mut started = Vec::new();
        for ((name, _), element) in names.iter().zip(&list.elements) {
            let e = element.as_expression()?;
            let value = self.expr(e);
            let task = format!("{name}Value");
            lines.push(format!("async let {task} = {value}"));
            started.push(task);
        }
        let bound: Vec<String> = names.iter().map(|(name, span)| self.bind(name, *span)).collect();
        lines.push(format!("let ({}) = try await ({})", bound.join(", "), started.join(", ")));
        Some(lines.join("\n"))
    }

    fn set_state(&mut self, state: &str, call: &CallExpression) -> String {
        let [arg] = call.arguments.as_slice() else {
            return self.refuse("state:setter", "a state setter with other than one argument", call.span);
        };
        let value = match arg {
            Argument::ArrowFunctionExpression(arrow) => {
                let param = match arrow.params.items.as_slice() {
                    [p] => match &p.pattern {
                        BindingPattern::BindingIdentifier(id) => Some(id.name.to_string()),
                        _ => None,
                    },
                    _ => None,
                };
                let value = match arrow.get_expression() {
                    Some(e) => Some(e),
                    None => match crate::view::arrow_statements(arrow) {
                        [Statement::ReturnStatement(r)] => r.argument.as_ref(),
                        _ => None,
                    },
                };
                // `setX((prev) => { …; return next })`: the statements, then `x = next`.
                let statements = crate::view::arrow_statements(arrow);
                if let (Some(param), None, [init @ .., Statement::ReturnStatement(last)]) =
                    (&param, value, statements)
                    && let Some(result) = &last.argument
                {
                    let mut returns = Vec::new();
                    collect_returns(init, &mut returns);
                    if let Some(r) = returns.first() {
                        return self.refuse("state:update", "a functional update that returns early", r.span);
                    }
                    let saved = self.scope.renames.insert(param.clone(), state.to_string());
                    let lines = self.block_stmts(init, last.span.start, false);
                    let value = self.expr(result);
                    match saved {
                        Some(s) => self.scope.renames.insert(param.clone(), s),
                        None => self.scope.renames.remove(param),
                    };
                    return format!("{lines}\n{state} = {value}");
                }
                match (param, value) {
                    (Some(param), Some(value)) => {
                        let saved = self.scope.renames.insert(param.clone(), state.to_string());
                        let text = self.expr(value);
                        match saved {
                            Some(s) => self.scope.renames.insert(param, s),
                            None => self.scope.renames.remove(&param),
                        };
                        text
                    }
                    _ => {
                        return self.refuse(
                            "state:update",
                            "a functional update with statements",
                            arrow.span,
                        );
                    }
                }
            }
            other => {
                let ty = self.scope.types.get(state).cloned();
                self.typed_value(other.to_expression(), ty)
            }
        };
        format!("{state} = {value}")
    }

    /// `useEffect(() => { …; return cleanup }, deps)` as an `effect` member: `[x]` is
    /// `effect(id: x)`, `[]` (once) `effect(id: 0)`; other deps are bloomc's inferred
    /// reads, under review. The returned cleanup is a `defer` where it was set.
    /// An effect's (or a callback's) dependency, translated: a `useCallback`/`useMemo` of the
    /// view is the deps it was made with, the rest themselves.
    fn effect_dep(&mut self, e: &Expression) -> Vec<String> {
        if let Expression::Identifier(id) = e.without_parentheses() {
            if let Some(deps) = self.scope.callback_deps.get(id.name.as_str()) {
                return deps.clone();
            }
            // A `useQueryClient()` whose reads are all `QueryCache.shared`'s is gone from the
            // view (React's client is one value for its life): no dependency.
            if self.src.contains(&format!("const {} = useQueryClient()", id.name))
                && self.query_client_reads(&id.name)
            {
                return Vec::new();
            }
        }
        vec![self.expr(e)]
    }

    fn effect(&mut self, call: &CallExpression) -> String {
        let (Some(Argument::ArrowFunctionExpression(arrow)), deps) =
            (call.arguments.first(), call.arguments.get(1))
        else {
            return self.refuse(
                "react:useEffect",
                "a `useEffect` of something other than an arrow",
                call.span,
            );
        };
        if arrow.r#async || !arrow.params.items.is_empty() {
            return self.refuse("effect:async", "an async `useEffect` (async work is `.task`)", arrow.span);
        }
        let head = match deps.map(|d| d.as_expression().map(|e| e.without_parentheses())) {
            None => {
                return self.refuse(
                    "effect:every-render",
                    "a `useEffect` without dependencies (it runs after every render)",
                    call.span,
                );
            }
            Some(Some(Expression::ArrayExpression(a)))
                if a.elements.iter().all(|e| e.as_expression().is_some()) =>
            {
                // `[a, b]`: re-run when any changes, as React's deps (a tuple `id:` is flat). A
                // `useCallback` listed is its own deps: bloomc's function is new each render.
                let mut deps: Vec<String> = Vec::new();
                for e in &a.elements {
                    for dep in self.effect_dep(e.to_expression()) {
                        if !deps.contains(&dep) {
                            deps.push(dep);
                        }
                    }
                }
                match deps.as_slice() {
                    [] => "effect(id: 0)".to_string(),
                    [only] => format!("effect(id: {only})"),
                    _ => format!("effect(id: ({}))", deps.join(", ")),
                }
            }
            Some(Some(Expression::ArrayExpression(a))) => match a.elements.as_slice() {
                _ => {
                    let deps = self.slice(a.span).to_string();
                    self.review(format!("its deps were {deps}: bloomc infers them from what it reads"));
                    "effect".to_string()
                }
            },
            Some(_) => {
                return self.refuse(
                    "effect:deps",
                    "a `useEffect` whose deps are not a list literal",
                    call.span,
                );
            }
        };
        let saved = self.scope.clone();
        let body = match arrow.get_expression() {
            Some(e) => self.stmt_expr(e),
            None => {
                let statements = arrow_statements(arrow);
                let (body, cleanup) = match statements.split_last() {
                    Some((Statement::ReturnStatement(r), rest)) if r.argument.is_some() => {
                        (rest, r.argument.as_ref())
                    }
                    _ => (statements, None),
                };
                let mut text = self.block_stmts(body, arrow_end(arrow), false);
                if let Some(cleanup) = cleanup {
                    let deferred = match cleanup.without_parentheses() {
                        Expression::ArrowFunctionExpression(c) if c.params.items.is_empty() => {
                            match c.get_expression() {
                                Some(e) => self.stmt_expr(e),
                                None => self.block_stmts(arrow_statements(c), arrow_end(c), false),
                            }
                        }
                        other => format!("{}()", self.expr(other)),
                    };
                    text.push_str(&format!("\ndefer {{\n{deferred}\n}}"));
                }
                text
            }
        };
        self.scope = saved;
        format!("{head} {{\n{body}\n}}")
    }

    /// A `memo` comparator as the view's `equal(old, new) { … }` member: a module
    /// function is called with both; an arrow's parameters are the member's.
    pub fn equal_member(&mut self, comparator: &Expression) -> String {
        let saved = std::mem::take(&mut self.scope);
        let out = match comparator.without_parentheses() {
            Expression::Identifier(_) => {
                let f = self.expr(comparator);
                format!("equal(old, new) {{ {f}(old, new) }}")
            }
            Expression::ArrowFunctionExpression(arrow) => match arrow.params.items.as_slice() {
                [a, b] if arrow.params.rest.is_none() => match (&a.pattern, &b.pattern) {
                    (BindingPattern::BindingIdentifier(a), BindingPattern::BindingIdentifier(b)) => {
                        let (a, b) = (self.bind(&a.name, a.span), self.bind(&b.name, b.span));
                        let body = match arrow.get_expression() {
                            Some(e) => self.expr(e),
                            None => self.block_stmts(arrow_statements(arrow), arrow_end(arrow), true),
                        };
                        format!("equal({a}, {b}) {{\n{body}\n}}")
                    }
                    _ => self.refuse(
                        "react:memo-compare",
                        "a comparator with destructured parameters",
                        arrow.span,
                    ),
                },
                _ => self.refuse("react:memo-compare", "a comparator without two parameters", arrow.span),
            },
            other => self.refuse(
                "react:memo-compare",
                format!("the comparator `{}`", self.slice(other.span())),
                other.span(),
            ),
        };
        self.scope = saved;
        out
    }

    fn optional_call(&mut self, call: &CallExpression) -> String {
        self.optional_call_expr(call)
    }

    /// `for (let i = a; test; update) { … }` as JS runs it, the counter in a scope of its own:
    /// `do { var i = a; while test { …; update } }`. The test is read each turn and the counter
    /// keeps its TS type, as in JS. A body with `continue` (which would skip the update) is `None`.
    fn counting_for(&mut self, f: &oxc_ast::ast::ForStatement) -> Option<String> {
        use oxc_ast::ast::ForStatementInit;
        let body = &self.src[f.body.span().start as usize..f.body.span().end as usize];
        if body.split(|c: char| !(c.is_alphanumeric() || c == '_')).any(|w| w == "continue") {
            return None;
        }
        let mut lines = Vec::new();
        match &f.init {
            Some(ForStatementInit::VariableDeclaration(init)) => {
                for decl in &init.declarations {
                    let BindingPattern::BindingIdentifier(id) = &decl.id else { return None };
                    let value = self.head_expr(decl.init.as_ref()?);
                    let name = self.bind(&id.name, id.span);
                    lines.push(format!("var {name} = {value}"));
                }
            }
            None => {}
            Some(_) => return None,
        }
        let test = match &f.test {
            Some(t) => self.head_expr(t),
            None => "true".to_string(),
        };
        let update = f.update.as_ref().map(|u| self.stmt_expr(u));
        self.loop_block = true;
        self.loops += 1;
        let text = self.block_of(&f.body);
        self.loops -= 1;
        self.loop_block = false;
        let step = update.map(|u| format!("\n{u}")).unwrap_or_default();
        lines.push(format!("while {test} {{\n{text}{step}\n}}"));
        Some(format!("do {{\n{}\n}}", lines.join("\n")))
    }

    /// `try { await x } catch (e) { … } finally { … }`: a `match` on the awaited
    /// `Result` and a `defer`, under a review marker (the TS caught a throw anywhere
    /// in the block; the match handles the awaited call's rejection).
    fn try_stmt(&mut self, t: &oxc_ast::ast::TryStatement, last: bool) -> String {
        let finalizer = match &t.finalizer {
            Some(f) if !last => {
                return self.refuse(
                    "try:finally",
                    "a `finally` with statements after the `try` (a `defer` runs at the block's end)",
                    f.span,
                );
            }
            Some(f) => {
                let body = self.block_stmts(&f.body, f.span.end, false);
                Some(format!("defer {{\n{body}\n}}"))
            }
            None => None,
        };
        let Some(handler) = &t.handler else {
            // `try { … } finally { … }` is exactly a `defer`.
            let body = self.block_stmts(&t.block.body, t.block.span.end, false);
            return format!("{}\n{body}", finalizer.unwrap_or_default());
        };
        // TS's `try`/`catch` is 2.0's `do`/`catch`: a TS `await` in it is `try await`, a throw
        // anywhere in it (sync or a rejection) is caught, and a `return` returns from the function.
        self.do_catch(t, handler, finalizer)
    }

    /// `try { … } catch (e) { … }` as `do { … } catch let e { … }` (`catch { … }` when the error
    /// is unnamed, Swift's implicit `error`).
    fn do_catch(
        &mut self,
        t: &oxc_ast::ast::TryStatement,
        handler: &oxc_ast::ast::CatchClause,
        finalizer: Option<String>,
    ) -> String {
        // A state named like the caught error (`error`, Swift's implicit one too): the handler's
        // `error = …` writes the state, so the caught value takes another name.
        let state_named = |tr: &Self, name: &str| tr.scope.setters.values().any(|s| s.state == name);
        let shadow = match handler.param.as_ref().map(|p| &p.pattern) {
            Some(BindingPattern::BindingIdentifier(id)) if state_named(self, &id.name) => {
                Some(id.name.to_string())
            }
            None if state_named(self, "error") => Some(String::new()),
            _ => None,
        };
        let catch = match handler.param.as_ref().map(|p| &p.pattern) {
            _ if shadow.is_some() => "catch let caught".to_string(),
            Some(BindingPattern::BindingIdentifier(id)) => {
                let name = self.bind(&id.name, id.span);
                if name == "error" { "catch".to_string() } else { format!("catch let {name}") }
            }
            None => "catch".into(),
            Some(other) => {
                return self.refuse("try:pattern", "a destructured `catch` parameter", other.span());
            }
        };
        if finalizer.is_none()
            && let Some(text) = self.url_guard(t, handler)
        {
            return text;
        }
        let propagate = std::mem::replace(&mut self.propagate, false);
        let returning = std::mem::replace(&mut self.try_return, false);
        let in_do = std::mem::replace(&mut self.in_do, true);
        let block = self.block_stmts(&t.block.body, t.block.span.end, false);
        self.in_do = in_do;
        let renamed = shadow.as_ref().map(|ts| {
            let previous = (!ts.is_empty()).then(|| self.scope.renames.insert(ts.clone(), "caught".into()));
            (ts.clone(), previous)
        });
        let err = self.block_stmts(&handler.body.body, handler.body.span.end, false);
        if let Some((ts, previous)) = renamed {
            match previous {
                Some(Some(p)) => {
                    self.scope.renames.insert(ts, p);
                }
                Some(None) => {
                    self.scope.renames.remove(&ts);
                }
                None => {}
            }
        }
        self.propagate = propagate;
        self.try_return = returning;
        let defer = finalizer.map(|f| format!("{f}\n")).unwrap_or_default();
        format!("{defer}do {{\n{block}\n}} {catch} {{\n{err}\n}}")
    }

    /// `try { const u = new URL(s); … } catch { return x }`, where only the `new URL`s at the
    /// block's head can throw: Swift's `guard let u = URL(string: s) else { return x }`. The
    /// stdlib's failable `URL(string:)` is `none` exactly where JS's `new URL(s)` throws (text
    /// that is no absolute URL), and the catch, which leaves the function, is the guard's else.
    /// Anything else in the block that may throw (a `try`, a `throw`) keeps the `do`/`catch`.
    fn url_guard(
        &mut self,
        t: &oxc_ast::ast::TryStatement,
        handler: &oxc_ast::ast::CatchClause,
    ) -> Option<String> {
        if self.imported.contains("URL") || self.bound.contains("URL") || !crate::expr::swift_forms() {
            return None;
        }
        // The caught error must go unread: the guard has none.
        if let Some(p) = &handler.param {
            let BindingPattern::BindingIdentifier(id) = &p.pattern else { return None };
            let body = self.src.get(handler.body.span.start as usize..handler.body.span.end as usize)?;
            if body.match_indices(id.name.as_str()).any(|(i, _)| {
                let before = body[..i].chars().next_back();
                let after = body[i + id.name.len()..].chars().next();
                !before.is_some_and(|c| c.is_alphanumeric() || c == '_' || c == '.')
                    && !after.is_some_and(|c| c.is_alphanumeric() || c == '_')
            }) {
                return None;
            }
        }
        // The catch leaves the function, as a guard's else must.
        if !matches!(handler.body.body.last(), Some(Statement::ReturnStatement(_))) {
            return None;
        }
        let mut urls: Vec<(&oxc_ast::ast::BindingIdentifier, &Expression)> = Vec::new();
        for statement in &t.block.body {
            let Statement::VariableDeclaration(v) = statement else { break };
            let [d] = v.declarations.as_slice() else { break };
            let (BindingPattern::BindingIdentifier(id), Some(Expression::NewExpression(n))) =
                (&d.id, d.init.as_ref().map(|i| i.without_parentheses()))
            else {
                break;
            };
            let (Expression::Identifier(c), [arg]) = (&n.callee, n.arguments.as_slice()) else { break };
            let Some(arg) = arg.as_expression() else { break };
            if c.name != "URL" || v.kind != VariableDeclarationKind::Const {
                break;
            }
            urls.push((id, arg));
        }
        if urls.is_empty() {
            return None;
        }
        let rest = &t.block.body[urls.len()..];
        let rest_src = rest
            .first()
            .and_then(|f| self.src.get(f.span().start as usize..t.block.span.end as usize))
            .unwrap_or("");
        // Another `new URL`, an `await` or a `throw` after the head is a throw the guard would not catch.
        if rest_src.contains("new URL") || rest_src.contains("await") || rest_src.contains("throw") {
            return None;
        }
        crate::expr::wrote_swift_form();
        let clauses: Vec<String> = urls
            .iter()
            .map(|(id, arg)| {
                let text = self.expr(arg);
                let name = self.bind(&id.name, id.span);
                format!("let {name} = URL(string: {text})")
            })
            .collect();
        let err = self.block_stmts(&handler.body.body, handler.body.span.end, false);
        let block = self.block_stmts(rest, t.block.span.end, false);
        let clauses = clauses.join(", ");
        // What the block calls may still throw (a TS call the codemod marks `try`): the `do` stays,
        // and a text that is no URL throws into its catch as JS's `new URL` did.
        if block.contains("try ") || block.contains("throw ") || block.contains("fail(") {
            return Some(format!(
                "do {{\nguard {clauses} else {{ throw RuntimeError(message: \"Invalid URL\") }}\n{block}\n}} catch {{\n{err}\n}}"
            ));
        }
        Some(format!("guard {clauses} else {{\n{err}\n}}\n{block}"))
    }
}

/// Whether the module changes the collection `name` in place (`name.add(…)`).
/// Whether `name`'s fields are written in `src`: `Some(true)` when only by key
/// (`name[k] = v`), `Some(false)` when only by name (`name.f = v`), `None` when
/// neither or both.
fn field_writes(src: &str, name: &str) -> Option<bool> {
    let mut by_key = false;
    let mut by_name = false;
    for (i, _) in src.match_indices(name) {
        if src[..i].ends_with(|c: char| c.is_alphanumeric() || c == '_' || c == '.') {
            continue;
        }
        let rest = &src[i + name.len()..];
        let target_end = if let Some(r) = rest.strip_prefix('[') {
            r.find(']').map(|j| (true, j + 2))
        } else if let Some(r) = rest.strip_prefix('.') {
            let j = r.find(|c: char| !(c.is_alphanumeric() || c == '_')).unwrap_or(r.len());
            (j > 0).then_some((false, j + 1))
        } else {
            None
        };
        let Some((keyed, end)) = target_end else { continue };
        let after = rest[end..].trim_start();
        let assigns = (after.starts_with('=') && !after.starts_with("==") && !after.starts_with("=>"))
            || after.starts_with("+=")
            || after.starts_with("-=");
        if assigns {
            if keyed { by_key = true } else { by_name = true }
        }
    }
    match (by_key, by_name) {
        (true, false) => Some(true),
        (false, true) => Some(false),
        _ => None,
    }
}

/// Whether `name.push(` occurs in `src` (as a name of its own, not `a.name.push(`).
fn pushes(src: &str, name: &str) -> bool {
    ["push", "unshift", "splice"].iter().any(|m| {
        let needle = format!("{name}.{m}(");
        src.match_indices(&needle)
            .any(|(i, _)| !src[..i].ends_with(|c: char| c.is_alphanumeric() || c == '_' || c == '.'))
    })
}

fn mutates(src: &str, name: &str) -> bool {
    ["add", "set", "delete", "clear"].iter().any(|m| {
        let needle = format!("{name}.{m}(");
        src.match_indices(&needle)
            .any(|(i, _)| !src[..i].ends_with(|c: char| c.is_alphanumeric() || c == '_' || c == '.'))
    })
}

/// What a non-async `(…): Promise<void>` function returns, as an `async throws` function's steps.
pub enum PromiseReturn<'b, 'a> {
    /// `Promise.resolve().then(() => body)`: one microtask, then `body` (`await Task.yield()`).
    Yield(&'b ArrowFunctionExpression<'a>),
    /// `p.then(() => body)`: `try await p`, then `body`.
    Then(&'b Expression<'a>, &'b ArrowFunctionExpression<'a>),
    /// `f(x)` of another such function: `try await f(x)`.
    Await(&'b Expression<'a>),
}

/// `return …` of a promise function (`promise_fn`), by its shape.
pub fn promise_return<'b, 'a>(e: &'b Expression<'a>, fns: &HashSet<String>) -> Option<PromiseReturn<'b, 'a>> {
    let Expression::CallExpression(call) = e.without_parentheses() else { return None };
    match &call.callee {
        Expression::StaticMemberExpression(m) if m.property.name == "then" => {
            let [Argument::ArrowFunctionExpression(arrow)] = call.arguments.as_slice() else { return None };
            if !arrow.params.items.is_empty() || arrow.params.rest.is_some() || arrow.r#async {
                return None;
            }
            // `Promise.resolve()` (no value): a microtask, nothing to await.
            if let Expression::CallExpression(r) = m.object.without_parentheses()
                && r.arguments.is_empty()
                && let Expression::StaticMemberExpression(rm) = &r.callee
                && rm.property.name == "resolve"
                && matches!(&rm.object, Expression::Identifier(p) if p.name == "Promise")
            {
                return Some(PromiseReturn::Yield(arrow));
            }
            Some(PromiseReturn::Then(&m.object, arrow))
        }
        Expression::Identifier(f) if fns.contains(f.name.as_str()) => Some(PromiseReturn::Await(e)),
        _ => None,
    }
}

/// `function f(…): Promise<void>`, not `async`, whose every `return` chains a promise
/// (`promise_return`) and that ends in one: Swift's `async throws`, each return's promise
/// awaited, so a rejection propagates exactly as TS's chained promise rejects.
pub fn promise_fn(f: &oxc_ast::ast::Function, fns: &HashSet<String>) -> bool {
    if f.r#async || f.generator {
        return false;
    }
    let Some(TSType::TSTypeReference(r)) = f.return_type.as_ref().map(|t| &t.type_annotation) else {
        return false;
    };
    if !matches!(&r.type_name, TSTypeName::IdentifierReference(p) if p.name == "Promise")
        || !matches!(r.type_arguments.as_ref().map(|a| a.params.as_slice()), Some([TSType::TSVoidKeyword(_)]))
    {
        return false;
    }
    let Some(body) = &f.body else { return false };
    if !matches!(body.statements.last(), Some(Statement::ReturnStatement(_))) {
        return false;
    }
    let mut returns = Vec::new();
    collect_returns(&body.statements, &mut returns);
    !returns.is_empty()
        && returns.iter().all(|r| r.argument.as_ref().is_some_and(|v| promise_return(v, fns).is_some()))
}

/// The `return`s of a block, outside nested functions.
fn collect_returns<'b, 'a>(
    statements: &'b [Statement<'a>],
    out: &mut Vec<&'b oxc_ast::ast::ReturnStatement<'a>>,
) {
    for statement in statements {
        match statement {
            Statement::ReturnStatement(r) => out.push(r),
            Statement::IfStatement(i) => {
                collect_returns(std::slice::from_ref(&i.consequent), out);
                if let Some(a) = &i.alternate {
                    collect_returns(std::slice::from_ref(a), out);
                }
            }
            Statement::BlockStatement(b) => collect_returns(&b.body, out),
            Statement::ForOfStatement(f) => collect_returns(std::slice::from_ref(&f.body), out),
            Statement::WhileStatement(w) => collect_returns(std::slice::from_ref(&w.body), out),
            Statement::TryStatement(t) => {
                collect_returns(&t.block.body, out);
                if let Some(h) = &t.handler {
                    collect_returns(&h.body.body, out);
                }
            }
            _ => {}
        }
    }
}

/// Whether every `return` of a `forEach` callback is bare and outside the callback's own loops.
fn loop_safe_returns(statements: &[Statement], in_loop: bool) -> bool {
    statements.iter().all(|statement| match statement {
        Statement::ReturnStatement(r) => r.argument.is_none() && !in_loop,
        Statement::IfStatement(i) => {
            loop_safe_returns(std::slice::from_ref(&i.consequent), in_loop)
                && i.alternate.as_ref().is_none_or(|a| loop_safe_returns(std::slice::from_ref(a), in_loop))
        }
        Statement::BlockStatement(b) => loop_safe_returns(&b.body, in_loop),
        Statement::ForOfStatement(f) => loop_safe_returns(std::slice::from_ref(&f.body), true),
        Statement::ForInStatement(f) => loop_safe_returns(std::slice::from_ref(&f.body), true),
        Statement::ForStatement(f) => loop_safe_returns(std::slice::from_ref(&f.body), true),
        Statement::WhileStatement(w) => loop_safe_returns(std::slice::from_ref(&w.body), true),
        Statement::DoWhileStatement(w) => loop_safe_returns(std::slice::from_ref(&w.body), true),
        Statement::SwitchStatement(sw) => sw.cases.iter().all(|c| loop_safe_returns(&c.consequent, in_loop)),
        Statement::TryStatement(t) => {
            loop_safe_returns(&t.block.body, in_loop)
                && t.handler.as_ref().is_none_or(|h| loop_safe_returns(&h.body.body, in_loop))
                && t.finalizer.as_ref().is_none_or(|f| loop_safe_returns(&f.body, in_loop))
        }
        Statement::LabeledStatement(_) => false,
        _ => true,
    })
}

/// An arrow's statements (none when its body is an expression).
/// `T[]` or `readonly T[]` of a named, non-generic `T`.
fn named_list_type(ty: &TSType) -> bool {
    let array = match ty {
        TSType::TSTypeOperatorType(op) if op.operator == oxc_ast::ast::TSTypeOperatorOperator::Readonly => {
            &op.type_annotation
        }
        other => other,
    };
    matches!(array, TSType::TSArrayType(a)
        if matches!(&a.element_type, TSType::TSTypeReference(r) if r.type_arguments.is_none()))
}

pub fn arrow_statements<'b, 'a>(arrow: &'b ArrowFunctionExpression<'a>) -> &'b [Statement<'a>] {
    arrow.get_function_body().map_or(&[], |b| &b.statements)
}

/// Where an arrow's body ends.
pub fn arrow_end(arrow: &ArrowFunctionExpression) -> u32 {
    arrow.get_function_body().map_or(arrow.span.end, |b| b.span.end)
}

/// `!(test)`, written the short way when `test` is a comparison or a negation.
pub fn negate(test: &Expression, text: &str) -> String {
    use oxc_syntax::operator::BinaryOperator;
    match test.without_parentheses() {
        Expression::BinaryExpression(b) => {
            let swapped = match b.operator {
                BinaryOperator::StrictEquality | BinaryOperator::Equality => Some((" == ", " != ")),
                BinaryOperator::StrictInequality | BinaryOperator::Inequality => Some((" != ", " == ")),
                _ => None,
            };
            match swapped {
                Some((from, to)) if text.matches(from).count() == 1 => text.replacen(from, to, 1),
                _ => format!("!({text})"),
            }
        }
        Expression::UnaryExpression(u) if u.operator == UnaryOperator::LogicalNot => {
            text.strip_prefix('!').map_or_else(|| format!("!({text})"), str::to_string)
        }
        // A call written as an operator form (`Array.isArray(x)` is `x is [Foreign]`) is parenthesised.
        Expression::Identifier(_) | Expression::StaticMemberExpression(_) | Expression::CallExpression(_)
            if !text.contains(" is ") =>
        {
            format!("!{text}")
        }
        _ => format!("!({text})"),
    }
}

/// Whether builder lines are one `if … else …` chain (it can follow `else` directly).
fn is_single_if(lines: &str) -> bool {
    lines.starts_with("if ") && lines.ends_with('}') && {
        // Balanced braces that close only at the end: one statement.
        let mut depth = 0i32;
        let mut closed_early = false;
        let bytes: Vec<char> = lines.chars().collect();
        for (i, c) in bytes.iter().enumerate() {
            match c {
                '{' => depth += 1,
                '}' => {
                    depth -= 1;
                    if depth == 0 && i + 1 < bytes.len() {
                        let rest: String = bytes[i + 1..].iter().collect();
                        if !rest.trim_start().starts_with("else") {
                            closed_early = true;
                        }
                    }
                }
                _ => {}
            }
        }
        !closed_early
    }
}

/// The members of a module object type named `name` (an interface or an object alias).
/// `Pick<Q, 'a' | 'b'>` or `Omit<Q, 'k'>` of an object type `Q` of this module: Q's members,
/// those or but those.
fn local_pick<'b, 'a>(
    module: &'b [Statement<'a>],
    part: &'b TSType<'a>,
    name: &str,
) -> Option<Vec<&'b TSSignature<'a>>> {
    let TSType::TSTypeReference(r) = part else { return None };
    let TSTypeName::IdentifierReference(util) = &r.type_name else { return None };
    let pick = match util.name.as_str() {
        "Pick" => true,
        "Omit" => false,
        _ => return None,
    };
    let [TSType::TSTypeReference(base), keys] = r.type_arguments.as_ref()?.params.as_slice() else {
        return None;
    };
    let TSTypeName::IdentifierReference(base) = &base.type_name else { return None };
    if base.name == name {
        return None;
    }
    let keys = string_literals(keys)?;
    let members = local_object(module, &base.name)?;
    Some(
        members
            .into_iter()
            .filter(|m| {
                let key = match m {
                    TSSignature::TSPropertySignature(p) => key_name(&p.key),
                    TSSignature::TSMethodSignature(m) => key_name(&m.key),
                    _ => None,
                };
                key.is_none_or(|k| keys.contains(&k) == pick)
            })
            .collect(),
    )
}

/// The interface `name` declared in this module.
fn local_interface<'b, 'a>(
    module: &'b [Statement<'a>],
    name: &str,
) -> Option<&'b oxc_ast::ast::TSInterfaceDeclaration<'a>> {
    module.iter().find_map(|statement| {
        let declaration = match statement {
            Statement::ExportDeclaration(e) => Some(&e.declaration),
            other => other.as_declaration(),
        };
        match declaration {
            Some(Declaration::TSInterfaceDeclaration(i)) if i.id.name == name => Some(&**i),
            _ => None,
        }
    })
}

impl Tr<'_> {
    /// `const [h, m] = s.split(':').map(Number)` then `if (!Number.isInteger(h) || !Number.isInteger(m))
    /// return x;` (each name tested once, nothing else): Swift's `guard let hValue = parts.first,
    /// let h = Int(exactly: hValue), … else { return x }`. JS's past-the-end `undefined` fails
    /// `Number.isInteger` as `none` fails the `let`; NaN, ±Infinity and fractions fail both.
    fn integer_parts_guard(&mut self, statements: &[Statement], i: usize) -> Option<(String, usize)> {
        let Statement::VariableDeclaration(v) = &statements[i] else { return None };
        let [d] = v.declarations.as_slice() else { return None };
        let (BindingPattern::ArrayPattern(p), Some(init)) = (&d.id, &d.init) else { return None };
        if v.kind != VariableDeclarationKind::Const || p.rest.is_some() || !is_list_call(init) {
            return None;
        }
        let names: Vec<&str> = p
            .elements
            .iter()
            .map(|e| match e {
                Some(BindingPattern::BindingIdentifier(id)) => Some(id.name.as_str()),
                _ => None,
            })
            .collect::<Option<_>>()?;
        let Some(Statement::IfStatement(s)) = statements.get(i + 1) else { return None };
        if s.alternate.is_some() {
            return None;
        }
        let exit = match &s.consequent {
            Statement::ReturnStatement(r) => r,
            Statement::BlockStatement(b) => match b.body.as_slice() {
                [Statement::ReturnStatement(r)] => r,
                _ => return None,
            },
            _ => return None,
        };
        // `!Number.isInteger(a) || !Number.isInteger(b)`: the names tested, in order.
        fn tested<'b>(e: &'b Expression, out: &mut Vec<&'b str>) -> bool {
            match e.without_parentheses() {
                Expression::LogicalExpression(l) if l.operator == LogicalOperator::Or => {
                    tested(&l.left, out) && tested(&l.right, out)
                }
                Expression::UnaryExpression(u) if u.operator == UnaryOperator::LogicalNot => {
                    let Expression::CallExpression(c) = u.argument.without_parentheses() else {
                        return false;
                    };
                    let Expression::StaticMemberExpression(m) = &c.callee else { return false };
                    let ([arg], true) = (
                        c.arguments.as_slice(),
                        m.property.name == "isInteger"
                            && matches!(&m.object, Expression::Identifier(n) if n.name == "Number"),
                    ) else {
                        return false;
                    };
                    match arg.as_expression().map(|a| a.without_parentheses()) {
                        Some(Expression::Identifier(id)) => {
                            out.push(id.name.as_str());
                            true
                        }
                        _ => false,
                    }
                }
                _ => false,
            }
        }
        let mut names_tested = Vec::new();
        if self.imported.contains("Number") || !tested(&s.test, &mut names_tested) || names_tested != names {
            return None;
        }
        let value = self.expr(init);
        let mut bound = Vec::new();
        for id in p.elements.iter().flatten() {
            let BindingPattern::BindingIdentifier(id) = id else { return None };
            bound.push(self.bind(&id.name, id.span));
        }
        let list = format!(
            "{}{}",
            bound.first().cloned().unwrap_or_default(),
            bound.iter().skip(1).map(|n| n[..1].to_uppercase() + &n[1..]).collect::<String>()
        ) + "Parts";
        let lets: Vec<String> = bound
            .iter()
            .enumerate()
            .map(|(k, name)| {
                let read = if k == 0 {
                    format!("{list}.first")
                } else {
                    format!("{list}.count > {k} ? {list}[{k}] : none")
                };
                format!("let {name}Value = {read}, let {name} = Int(exactly: {name}Value)")
            })
            .collect();
        let exit = match &exit.argument {
            Some(e) => format!("return {}", self.expr(e)),
            None => "return".to_string(),
        };
        Some((format!("let {list} = {value}\nguard {} else {{ {exit} }}", lets.join(", ")), 2))
    }
}

/// `T | null` (with no `undefined`): a TS contract whose `null` its callers may test.
fn returns_null(t: &TSType) -> bool {
    let TSType::TSUnionType(u) = t else { return false };
    u.types.iter().any(|t| matches!(t, TSType::TSNullKeyword(_)))
        && !u.types.iter().any(|t| matches!(t, TSType::TSUndefinedKeyword(_)))
}

/// Whether a TS module of the package (a test too) calls `name` and tells `null` from
/// `undefined` (`toBeNull()`, `=== null`, `!== null`): the export's `null` is observed.
fn null_observed(filename: &str, name: &str) -> bool {
    let Ok(file) = std::path::Path::new(filename).canonicalize() else { return false };
    let Some(root) = file.ancestors().skip(1).find(|d| d.join("package.json").is_file()) else {
        return false;
    };
    let call = format!("{name}(");
    let mut stack = vec![root.to_path_buf()];
    while let Some(dir) = stack.pop() {
        let Ok(entries) = std::fs::read_dir(&dir) else { continue };
        for entry in entries.flatten() {
            let path = entry.path();
            let leaf = entry.file_name();
            let leaf = leaf.to_string_lossy();
            if path.is_dir() {
                if !matches!(leaf.as_ref(), "node_modules" | "__perf__" | ".expo" | "dist" | "build")
                    && !leaf.starts_with('.')
                {
                    stack.push(path);
                }
                continue;
            }
            if path == file || !(leaf.ends_with(".ts") || leaf.ends_with(".tsx")) || leaf.ends_with(".d.ts") {
                continue;
            }
            let Ok(text) = std::fs::read_to_string(&path) else { continue };
            if text.contains(&call)
                && (text.contains("toBeNull()") || text.contains("=== null") || text.contains("!== null"))
            {
                return true;
            }
        }
    }
    false
}

/// Whether a module of the package draws `view` with a `prop` whose value may be `undefined`:
/// a TS/TSX `<View prop={value} />` whose value is no literal (or a `{...spread}` on it), or a
/// `.bloom` call that labels it (`View(prop: value)`). Then TS's destructure default applies to
/// what that caller passes, and the Bloom prop must take `none` (main's ruling).
fn passes_maybe_undefined(filename: &str, view: &str, prop: &str) -> bool {
    use oxc_ast::ast::{
        JSXAttributeItem, JSXAttributeName, JSXAttributeValue, JSXElementName, JSXOpeningElement,
    };
    use oxc_ast_visit::Visit;
    let Ok(file) = std::path::Path::new(filename).canonicalize() else { return false };
    let Some(root) = file.ancestors().skip(1).find(|d| d.join("package.json").is_file()) else {
        return false;
    };
    struct Finder<'n> {
        view: &'n str,
        prop: &'n str,
        found: bool,
    }
    impl<'a> Visit<'a> for Finder<'_> {
        fn visit_jsx_opening_element(&mut self, e: &JSXOpeningElement<'a>) {
            if let JSXElementName::IdentifierReference(id) = &e.name
                && id.name == self.view
            {
                for attribute in &e.attributes {
                    match attribute {
                        JSXAttributeItem::SpreadAttribute(_) => self.found = true,
                        JSXAttributeItem::Attribute(a) => {
                            let JSXAttributeName::Identifier(name) = &a.name else { continue };
                            if name.name != self.prop {
                                continue;
                            }
                            if let Some(JSXAttributeValue::ExpressionContainer(c)) = &a.value
                                && let Some(e) = c.expression.as_expression()
                                && !matches!(
                                    e.without_parentheses(),
                                    Expression::NumericLiteral(_)
                                        | Expression::StringLiteral(_)
                                        | Expression::BooleanLiteral(_)
                                        | Expression::TemplateLiteral(_)
                                )
                            {
                                self.found = true;
                            }
                        }
                    }
                }
            }
            oxc_ast_visit::walk::walk_jsx_opening_element(self, e);
        }
    }
    let (tag, call, label) = (format!("<{view}"), format!("{view}("), format!("{prop}:"));
    let mut stack = vec![root.to_path_buf()];
    while let Some(dir) = stack.pop() {
        let Ok(entries) = std::fs::read_dir(&dir) else { continue };
        for entry in entries.flatten() {
            let path = entry.path();
            let leaf = entry.file_name();
            let leaf = leaf.to_string_lossy();
            if path.is_dir() {
                if !matches!(leaf.as_ref(), "node_modules" | "__perf__" | ".expo" | "dist" | "build")
                    && !leaf.starts_with('.')
                {
                    stack.push(path);
                }
                continue;
            }
            if path == file {
                continue;
            }
            let bloom = leaf.ends_with(".bloom");
            if !(bloom || leaf.ends_with(".tsx") || leaf.ends_with(".ts")) || leaf.ends_with(".d.ts") {
                continue;
            }
            let Ok(text) = std::fs::read_to_string(&path) else { continue };
            if bloom {
                if text.contains(&call) && text.contains(&label) {
                    return true;
                }
                continue;
            }
            if !text.contains(&tag) {
                continue;
            }
            let allocator = oxc_allocator::Allocator::default();
            let source_type =
                oxc_span::SourceType::from_path(&path).unwrap_or_else(|_| oxc_span::SourceType::tsx());
            let parsed = oxc_parser::Parser::new(&allocator, &text, source_type).parse();
            let mut finder = Finder { view, prop, found: false };
            finder.visit_program(&parsed.program);
            if finder.found {
                return true;
            }
        }
    }
    false
}

/// A call whose value is a JS array whatever its receiver is (`s.split(':')`, `xs.map(f)`): never
/// a TS tuple.
fn is_list_call(e: &Expression) -> bool {
    let Expression::CallExpression(call) = e.without_parentheses() else { return false };
    let Expression::StaticMemberExpression(m) = &call.callee else { return false };
    matches!(m.property.name.as_str(), "split" | "map" | "filter" | "slice" | "flatMap" | "concat")
}

/// A view function's `{ kind, ...visual }: P`, with `interface P extends B` (B an object type
/// here) and the rest exactly B's fields: the rest's name, the fields taken by name, and B's.
/// The props pass makes the same decision (`view:rest-props`); this one runs before any call.
pub fn rest_base_props(module: &[Statement], f: &Expression) -> Option<(String, Vec<String>, Vec<String>)> {
    let params = match f.without_parentheses() {
        Expression::FunctionExpression(f) => &f.params,
        Expression::ArrowFunctionExpression(a) => &a.params,
        _ => return None,
    };
    let [param] = params.items.as_slice() else { return None };
    let BindingPattern::ObjectPattern(pattern) = &param.pattern else { return None };
    let rest = pattern.rest.as_ref()?;
    let BindingPattern::BindingIdentifier(id) = &rest.argument else { return None };
    let TSType::TSTypeReference(r) = &param.type_annotation.as_ref()?.type_annotation else { return None };
    let TSTypeName::IdentifierReference(props_ty) = &r.type_name else { return None };
    let base = local_base(module, &props_ty.name)?;
    let keys = |members: Vec<&TSSignature>| -> Option<Vec<String>> {
        members
            .into_iter()
            .map(|m| match m {
                TSSignature::TSPropertySignature(p) => key_name(&p.key),
                _ => None,
            })
            .collect()
    };
    let base_keys = keys(local_object(module, &base)?)?;
    let own = keys(local_object(module, &props_ty.name)?)?;
    let taken: Vec<String> = pattern.properties.iter().filter_map(|p| key_name(&p.key)).collect();
    if taken.len() != pattern.properties.len() || taken.iter().any(|k| base_keys.contains(k)) {
        return None;
    }
    let mut rest_keys: Vec<&String> = own.iter().filter(|k| !taken.contains(k)).collect();
    let mut sorted: Vec<&String> = base_keys.iter().collect();
    rest_keys.sort();
    sorted.sort();
    (rest_keys == sorted).then(|| (id.name.to_string(), taken, base_keys))
}

/// `B` of a local `interface P extends B`, B an object type here.
pub fn local_base(module: &[Statement], name: &str) -> Option<String> {
    for statement in module {
        let declaration = match statement {
            Statement::ExportDeclaration(e) => Some(&e.declaration),
            other => other.as_declaration(),
        };
        if let Some(Declaration::TSInterfaceDeclaration(i)) = declaration
            && i.id.name == name
            && let [heritage] = i.extends.as_slice()
            && heritage.type_arguments.is_none()
            && let TSTypeName::IdentifierReference(base) = &heritage.type_name
            && base.name != name
            && local_object(module, &base.name).is_some()
        {
            return Some(base.name.to_string());
        }
    }
    None
}

pub fn local_object<'b, 'a>(module: &'b [Statement<'a>], name: &str) -> Option<Vec<&'b TSSignature<'a>>> {
    for statement in module {
        let declaration = match statement {
            Statement::ExportDeclaration(e) => Some(&e.declaration),
            other => other.as_declaration(),
        };
        match declaration {
            Some(Declaration::TSInterfaceDeclaration(i)) if i.id.name == name && i.extends.is_empty() => {
                return Some(i.body.body.iter().collect());
            }
            // `interface P extends Q { … }` with `Q` an object type here: Q's members, then P's.
            Some(Declaration::TSInterfaceDeclaration(i)) if i.id.name == name => {
                let [heritage] = i.extends.as_slice() else { return None };
                let TSTypeName::IdentifierReference(base) = &heritage.type_name else { return None };
                if heritage.type_arguments.is_some() || base.name == name {
                    return None;
                }
                let mut members = local_object(module, &base.name)?;
                members.extend(i.body.body.iter());
                return Some(members);
            }
            Some(Declaration::TSTypeAliasDeclaration(a)) if a.id.name == name => {
                match &a.type_annotation {
                    TSType::TSTypeLiteral(literal) => return Some(literal.members.iter().collect()),
                    // `type P = Omit<Q, 'k'>` of an object type here.
                    part @ TSType::TSTypeReference(_) if a.type_parameters.is_none() => {
                        return local_pick(module, part, name);
                    }
                    // `type P = Q & { t: T }` of object types here: one object of all their fields,
                    // in order, a field named twice being its last (TS's narrower) one.
                    TSType::TSIntersectionType(intersection) if a.type_parameters.is_none() => {
                        let mut members = Vec::new();
                        for part in &intersection.types {
                            match part {
                                TSType::TSTypeLiteral(literal) => members.extend(literal.members.iter()),
                                TSType::TSTypeReference(r)
                                    if r.type_arguments.is_none()
                                        && let TSTypeName::IdentifierReference(id) = &r.type_name
                                        && id.name != name =>
                                {
                                    members.extend(local_object(module, &id.name)?)
                                }
                                part => members.extend(local_pick(module, part, name)?),
                            }
                        }
                        let mut seen = HashSet::new();
                        let mut kept: Vec<_> = members
                            .into_iter()
                            .rev()
                            .filter(|m| match m {
                                TSSignature::TSPropertySignature(p) => {
                                    key_name(&p.key).is_none_or(|k| seen.insert(k))
                                }
                                _ => true,
                            })
                            .collect();
                        kept.reverse();
                        return Some(kept);
                    }
                    _ => return None,
                }
            }
            _ => {}
        }
    }
    None
}

/// A local `interface name extends Base { … }` (one base, a plain name): its own
/// members and the base's name.
fn local_extends<'b, 'a>(
    module: &'b [Statement<'a>],
    name: &str,
) -> Option<(Vec<&'b TSSignature<'a>>, String)> {
    for statement in module {
        let declaration = match statement {
            Statement::ExportDeclaration(e) => Some(&e.declaration),
            other => other.as_declaration(),
        };
        if let Some(Declaration::TSInterfaceDeclaration(i)) = declaration
            && i.id.name == name
            && let [heritage] = i.extends.as_slice()
            && heritage.type_arguments.is_none()
            && let TSTypeName::IdentifierReference(base) = &heritage.type_name
        {
            return Some((i.body.body.iter().collect(), base.name.to_string()));
        }
    }
    None
}

pub fn key_name(key: &PropertyKey) -> Option<String> {
    match key {
        PropertyKey::StaticIdentifier(id) => Some(id.name.to_string()),
        _ => None,
    }
}

/// Whether a branch ends in a `return`.
fn branch_returns(statement: &Statement) -> bool {
    match statement {
        Statement::ReturnStatement(_) => true,
        Statement::BlockStatement(b) => b.body.last().is_some_and(branch_returns),
        Statement::IfStatement(i) => {
            branch_returns(&i.consequent) && i.alternate.as_ref().is_some_and(branch_returns)
        }
        _ => false,
    }
}

fn branch<'b, 'a>(statement: &'b Statement<'a>) -> &'b [Statement<'a>] {
    match statement {
        Statement::BlockStatement(b) => &b.body,
        other => std::slice::from_ref(other),
    }
}

/// Whether the statements are only `const`s, early-return `if`s and returns.
fn is_view_returns(statements: &[Statement]) -> bool {
    statements.iter().all(|s| match s {
        Statement::ReturnStatement(_) => true,
        Statement::VariableDeclaration(v) => v.kind == VariableDeclarationKind::Const,
        Statement::IfStatement(i) => branch_returns(&i.consequent),
        _ => false,
    })
}

/// Every value a function's `return`s give (nested `if`s included).
fn return_values<'b, 'a>(statements: &'b [Statement<'a>]) -> Vec<&'b Expression<'a>> {
    let mut out = Vec::new();
    for statement in statements {
        match statement {
            Statement::ReturnStatement(r) => out.extend(r.argument.as_ref()),
            Statement::IfStatement(i) => {
                out.extend(return_values(branch(&i.consequent)));
                if let Some(alternate) = &i.alternate {
                    out.extend(return_values(branch(alternate)));
                }
            }
            Statement::BlockStatement(b) => out.extend(return_values(&b.body)),
            Statement::SwitchStatement(sw) => {
                for case in &sw.cases {
                    out.extend(return_values(&case.consequent));
                }
            }
            Statement::TryStatement(t) => {
                out.extend(return_values(&t.block.body));
                if let Some(h) = &t.handler {
                    out.extend(return_values(&h.body.body));
                }
            }
            _ => {}
        }
    }
    out
}

fn may_be_nothing(e: &Expression) -> bool {
    match e.without_parentheses() {
        Expression::ConditionalExpression(c) => {
            is_nothing(&c.consequent)
                || is_nothing(&c.alternate)
                || may_be_nothing(&c.consequent)
                || may_be_nothing(&c.alternate)
        }
        Expression::LogicalExpression(_) => true,
        other => is_nothing(other),
    }
}

/// An expression used for what it does: a call, an assignment, `void`.
fn is_effect(e: &Expression) -> bool {
    matches!(
        e.without_parentheses(),
        Expression::CallExpression(_)
            | Expression::ChainExpression(_)
            | Expression::AssignmentExpression(_)
            | Expression::UpdateExpression(_)
            | Expression::AwaitExpression(_)
    ) || matches!(e, Expression::UnaryExpression(u) if u.operator == UnaryOperator::Void)
}

/// The type a value's own shape gives it: a literal, a comparison, arithmetic.
fn value_type(e: &Expression) -> Option<&'static str> {
    use oxc_syntax::operator::BinaryOperator as B;
    match e.without_parentheses() {
        Expression::StringLiteral(_) | Expression::TemplateLiteral(_) => Some("String"),
        Expression::BooleanLiteral(_) => Some("Bool"),
        Expression::NumericLiteral(_) => Some("Float"),
        Expression::UnaryExpression(u) if u.operator == UnaryOperator::LogicalNot => Some("Bool"),
        // `() => { … }` with no value returned: a Unit callback (`withHaptic(h) => () => { … }`).
        Expression::ArrowFunctionExpression(a)
            if a.params.items.is_empty()
                && a.params.rest.is_none()
                && !a.r#async
                && a.get_expression().is_none()
                && return_values(arrow_statements(a)).is_empty() =>
        {
            Some("() -> Unit")
        }
        // `Boolean(x)`, `String(x)`: the JS conversions.
        Expression::CallExpression(c)
            if c.arguments.len() == 1
                && matches!(&c.callee, Expression::Identifier(id) if id.name == "Boolean" || id.name == "String") =>
        {
            match &c.callee {
                Expression::Identifier(id) if id.name == "Boolean" => Some("Bool"),
                _ => Some("String"),
            }
        }
        Expression::UnaryExpression(u) if u.operator == UnaryOperator::UnaryNegation => {
            value_type(&u.argument)
        }
        Expression::BinaryExpression(b) => match b.operator {
            B::StrictEquality
            | B::StrictInequality
            | B::Equality
            | B::Inequality
            | B::LessThan
            | B::LessEqualThan
            | B::GreaterThan
            | B::GreaterEqualThan => Some("Bool"),
            B::Addition
                if value_type(&b.left) == Some("String") || value_type(&b.right) == Some("String") =>
            {
                Some("String")
            }
            B::Addition | B::Subtraction | B::Multiplication | B::Division | B::Remainder
                if value_type(&b.left) == Some("Float") && value_type(&b.right) == Some("Float") =>
            {
                Some("Float")
            }
            _ => None,
        },
        Expression::LogicalExpression(l) => match l.operator {
            LogicalOperator::And | LogicalOperator::Or
                if value_type(&l.left) == Some("Bool") && value_type(&l.right) == Some("Bool") =>
            {
                Some("Bool")
            }
            LogicalOperator::Coalesce => value_type(&l.right),
            _ => None,
        },
        Expression::ConditionalExpression(c) => {
            let a = value_type(&c.consequent)?;
            (value_type(&c.alternate) == Some(a)).then_some(a)
        }
        _ => None,
    }
}

fn literal_type(e: &Expression) -> Option<&'static str> {
    match e {
        Expression::StringLiteral(_) | Expression::TemplateLiteral(_) => Some("String"),
        Expression::NumericLiteral(_) => Some("Float"),
        Expression::BooleanLiteral(_) => Some("Bool"),
        _ => None,
    }
}

/// A block of plain calls (a log, a report): no hook, no state setter, no write or `return`.
fn only_side_calls(statement: &Statement) -> bool {
    let call = |s: &Statement| match s {
        Statement::ExpressionStatement(e) => match &e.expression {
            Expression::CallExpression(c) => match &c.callee {
                Expression::Identifier(id) => {
                    let n = id.name.as_str();
                    !is_hook_name(n)
                        && !(n.len() > 3
                            && n.starts_with("set")
                            && n[3..].starts_with(|c: char| c.is_ascii_uppercase()))
                }
                Expression::StaticMemberExpression(_) => true,
                _ => false,
            },
            _ => false,
        },
        _ => false,
    };
    match statement {
        Statement::BlockStatement(b) => !b.body.is_empty() && b.body.iter().all(call),
        other => call(other),
    }
}

fn is_hook_call(call: &CallExpression) -> bool {
    matches!(&call.callee, Expression::Identifier(id) if is_hook_name(&id.name))
}

pub fn is_hook_name(name: &str) -> bool {
    name.starts_with("use") && name.chars().nth(3).is_some_and(|c| c.is_ascii_uppercase())
}

/// Whether the code in `span` holds JSX outside an `Embed(…)`.
pub fn has_jsx(source: &str, span: Span) -> bool {
    use oxc_ast_visit::Visit;
    struct Finder {
        found: bool,
    }
    impl<'a> Visit<'a> for Finder {
        fn visit_call_expression(&mut self, call: &CallExpression<'a>) {
            if matches!(&call.callee, Expression::Identifier(id) if id.name == "Embed") {
                return;
            }
            oxc_ast_visit::walk::walk_call_expression(self, call);
        }
        fn visit_jsx_element(&mut self, _: &oxc_ast::ast::JSXElement<'a>) {
            self.found = true;
        }
        fn visit_jsx_fragment(&mut self, _: &oxc_ast::ast::JSXFragment<'a>) {
            self.found = true;
        }
    }
    let text = &source[span.start as usize..span.end as usize];
    if !text.contains('<') {
        return false;
    }
    let allocator = oxc_allocator::Allocator::default();
    let wrapped = format!("({text})");
    let parsed = oxc_parser::Parser::new(&allocator, &wrapped, oxc_span::SourceType::tsx()).parse();
    let mut finder = Finder { found: false };
    finder.visit_program(&parsed.program);
    finder.found
}

/// Whether `statement` (an `if` that does not return) only writes states: each of
/// its branches' statements is a state setter's call.
fn only_state_writes(tr: &Tr, statement: &Statement) -> bool {
    match statement {
        Statement::IfStatement(s) => {
            only_state_writes(tr, &s.consequent)
                && s.alternate.as_ref().is_none_or(|a| only_state_writes(tr, a))
        }
        Statement::BlockStatement(b) => !b.body.is_empty() && b.body.iter().all(|s| only_state_writes(tr, s)),
        Statement::ExpressionStatement(e) => matches!(
            e.expression.without_parentheses(),
            Expression::CallExpression(call)
                if matches!(&call.callee, Expression::Identifier(id) if tr.scope.setters.contains_key(id.name.as_str()))
        ),
        _ => false,
    }
}

/// Whether a statement is `continue` (or a block of only that).
fn is_continue(statement: &Statement) -> bool {
    match statement {
        Statement::ContinueStatement(c) => c.label.is_none(),
        Statement::BlockStatement(b) => matches!(b.body.as_slice(), [only] if is_continue(only)),
        _ => false,
    }
}

/// Whether a `break` (of the enclosing `switch`) occurs in `statement`, outside loops.
fn has_break(statement: &Statement) -> bool {
    match statement {
        Statement::BreakStatement(_) => true,
        Statement::IfStatement(i) => has_break(&i.consequent) || i.alternate.as_ref().is_some_and(has_break),
        Statement::BlockStatement(b) => b.body.iter().any(has_break),
        Statement::TryStatement(t) => {
            t.block.body.iter().any(has_break)
                || t.handler.as_ref().is_some_and(|h| h.body.body.iter().any(has_break))
                || t.finalizer.as_ref().is_some_and(|f| f.body.iter().any(has_break))
        }
        _ => false,
    }
}

/// Whether `text` writes `name`: `name = …`, `name += …`, `name.f = …`,
/// `name[k] = …` or `name.push(…)`.
fn writes_name(text: &str, name: &str) -> bool {
    text.match_indices(name).any(|(i, _)| {
        if text[..i].ends_with(|c: char| c.is_alphanumeric() || c == '_' || c == '.') {
            return false;
        }
        let mut rest = &text[i + name.len()..];
        if rest.starts_with(|c: char| c.is_alphanumeric() || c == '_') {
            return false;
        }
        if rest.starts_with(".push(") {
            return true;
        }
        if let Some(r) = rest.strip_prefix('[') {
            let Some(j) = r.find(']') else { return false };
            rest = &r[j + 1..];
        } else if let Some(r) = rest.strip_prefix('.') {
            let j = r.find(|c: char| !(c.is_alphanumeric() || c == '_')).unwrap_or(r.len());
            rest = &r[j..];
        }
        let after = rest.trim_start();
        (after.starts_with('=') && !after.starts_with("==") && !after.starts_with("=>"))
            || after.starts_with("+=")
            || after.starts_with("-=")
    })
}

/// Whether `statement` is an `if`/`else` chain with a final `else` whose every branch
/// ends with `name = …` and writes `name` nowhere else.
fn assigns_every_branch(statement: &Statement, name: &str) -> bool {
    let ends_with_write = |s: &Statement| {
        let body = branch(s);
        let Some((last, rest)) = body.split_last() else { return false };
        let writes = |s: &Statement| {
            matches!(s, Statement::ExpressionStatement(e)
            if matches!(&e.expression, Expression::AssignmentExpression(a)
                if a.operator == AssignmentOperator::Assign
                    && matches!(&a.left, AssignmentTarget::AssignmentTargetIdentifier(id) if id.name == name)))
        };
        writes(last) && !rest.iter().any(writes)
    };
    match statement {
        Statement::IfStatement(s) => {
            ends_with_write(&s.consequent)
                && match &s.alternate {
                    Some(Statement::IfStatement(_)) => {
                        assigns_every_branch(s.alternate.as_ref().unwrap(), name)
                    }
                    Some(other) => ends_with_write(other),
                    None => false,
                }
        }
        _ => false,
    }
}

/// Whether `statement` calls a state setter while it runs (not in a closure it makes).
fn writes_state(tr: &Tr, statement: &Statement) -> bool {
    match statement {
        Statement::IfStatement(s) => {
            writes_state(tr, &s.consequent) || s.alternate.as_ref().is_some_and(|a| writes_state(tr, a))
        }
        Statement::BlockStatement(b) => b.body.iter().any(|s| writes_state(tr, s)),
        Statement::ForOfStatement(f) => writes_state(tr, &f.body),
        Statement::ExpressionStatement(e) => matches!(
            e.expression.without_parentheses(),
            Expression::CallExpression(call)
                if matches!(&call.callee, Expression::Identifier(id) if tr.scope.setters.contains_key(id.name.as_str()))
        ),
        _ => false,
    }
}

/// The awaited call an `if` tests: `await f()`, `!(await f())`, parenthesised.
/// A literal default (`false`, `0`, `-1`, `"x"`): it reads nothing, so it may be a stored
/// property's default.
fn is_constant(e: &Expression) -> bool {
    match e.without_parentheses() {
        Expression::BooleanLiteral(_) | Expression::NumericLiteral(_) | Expression::StringLiteral(_) => true,
        Expression::UnaryExpression(u) => {
            u.operator == oxc_syntax::operator::UnaryOperator::UnaryNegation
                && matches!(u.argument, Expression::NumericLiteral(_))
        }
        _ => false,
    }
}

/// The strings of `'a' | 'b'` (or one `'a'`).
pub fn string_literals(ty: &TSType) -> Option<Vec<String>> {
    match ty {
        TSType::TSLiteralType(l) => match &l.literal {
            oxc_ast::ast::TSLiteral::StringLiteral(s) => s.value.as_str().map(|v| vec![v.to_string()]),
            _ => None,
        },
        TSType::TSUnionType(u) => {
            u.types.iter().map(string_literals).collect::<Option<Vec<_>>>().map(|v| v.concat())
        }
        _ => None,
    }
}

/// A route whose default export only draws its screen inside a gate: `export default function
/// R() { return <Gate allowSupervised><X /></Gate>; }`, the gate a TS import with a `.bloom`
/// `struct Gate: ViewModifier` (`props::view_modifier_module`).
pub struct GatedRoute {
    pub screen: String,
    pub name: String,
    pub args: String,
    pub specifier: String,
    pub bloom: String,
}

impl Tr<'_> {
    pub fn gated_route(&self, module: &[Statement]) -> Option<GatedRoute> {
        use oxc_ast::ast::{
            ExportDefaultDeclarationKind, ImportDeclarationSpecifier, JSXAttributeItem, JSXAttributeName,
            JSXAttributeValue, JSXChild, JSXElementName,
        };
        let f = module.iter().find_map(|s| match s {
            Statement::ExportDefaultDeclaration(d) => match &d.declaration {
                ExportDefaultDeclarationKind::FunctionDeclaration(f) => Some(f),
                _ => None,
            },
            _ => None,
        })?;
        if !f.params.items.is_empty() {
            return None;
        }
        let [Statement::ReturnStatement(ret)] = f.body.as_ref()?.statements.as_slice() else { return None };
        let Expression::JSXElement(gate) = ret.argument.as_ref()?.without_parentheses() else { return None };
        let JSXElementName::IdentifierReference(gate_name) = &gate.opening_element.name else { return None };
        let mut inner = gate.children.iter().filter(|c| match c {
            JSXChild::Text(t) => !t.value.trim().is_empty(),
            _ => true,
        });
        let (Some(JSXChild::Element(screen)), None) = (inner.next(), inner.next()) else { return None };
        let JSXElementName::IdentifierReference(screen_name) = &screen.opening_element.name else {
            return None;
        };
        if !screen.opening_element.attributes.is_empty() || !screen.children.is_empty() {
            return None;
        }
        // Only a `screen(…)` of this module is written as the route (`X().modifier(Gate())`); a
        // plain component inside the gate is the route function's own drawing, never dropped.
        if !screens_of(module).iter().any(|s| s == screen_name.name.as_str()) {
            return None;
        }
        // Its props: `flag` (true) or `flag={true|false}`.
        let mut args = Vec::new();
        for attr in &gate.opening_element.attributes {
            let JSXAttributeItem::Attribute(a) = attr else { return None };
            let JSXAttributeName::Identifier(key) = &a.name else { return None };
            let value = match &a.value {
                None => "true".to_string(),
                Some(JSXAttributeValue::ExpressionContainer(c)) => match c.expression.as_expression() {
                    Some(Expression::BooleanLiteral(b)) => b.value.to_string(),
                    _ => return None,
                },
                _ => return None,
            };
            args.push(format!("{}: {value}", key.name));
        }
        let specifier = module.iter().find_map(|s| match s {
            Statement::ImportDeclaration(i)
                if i.specifiers.as_ref().is_some_and(|specs| {
                    specs.iter().any(|spec| {
                        matches!(spec, ImportDeclarationSpecifier::ImportSpecifier(x)
                    if x.local.name == gate_name.name && x.imported.name() == gate_name.name)
                    })
                }) =>
            {
                i.source.value.as_str().map(str::to_string)
            }
            _ => None,
        })?;
        let bloom = crate::props::view_modifier_module(&self.filename, &specifier, &gate_name.name)?;
        Some(GatedRoute {
            screen: screen_name.name.to_string(),
            name: gate_name.name.to_string(),
            args: args.join(", "),
            specifier,
            bloom,
        })
    }
}

/// The names of a module's `const X = screen(…)`.
pub fn screens_of(module: &[Statement]) -> Vec<String> {
    use oxc_ast::ast::BindingPattern;
    let mut out = Vec::new();
    // `screen`, or the name the module imports it as (`import { screen as Lscreen }`).
    let mut names = vec!["screen".to_string()];
    for s in module {
        let Statement::ImportDeclaration(i) = s else { continue };
        if !i.source.value.starts_with("@oxy.so/bloom-language") {
            continue;
        }
        for spec in i.specifiers.iter().flatten() {
            if let oxc_ast::ast::ImportDeclarationSpecifier::ImportSpecifier(spec) = spec
                && spec.imported.name() == "screen"
            {
                names.push(spec.local.name.to_string());
            }
        }
    }
    for s in module {
        let Statement::VariableDeclaration(v) = s else { continue };
        for d in &v.declarations {
            if let BindingPattern::BindingIdentifier(id) = &d.id
                && let Some(Expression::CallExpression(call)) = &d.init
                && matches!(&call.callee, Expression::Identifier(c) if names.iter().any(|n| n == c.name.as_str()))
            {
                out.push(id.name.to_string());
            }
        }
    }
    out
}

/// `export default function R() { if (test) return held; return <name />; }`: the test and the
/// state drawn before the screen.
pub fn local_gate<'a>(
    module: &'a [Statement<'a>],
    name: &str,
) -> Option<(&'a Expression<'a>, &'a Expression<'a>)> {
    use oxc_ast::ast::{ExportDefaultDeclarationKind, JSXElementName};
    let f = module.iter().find_map(|s| match s {
        Statement::ExportDefaultDeclaration(d) => match &d.declaration {
            ExportDefaultDeclarationKind::FunctionDeclaration(f) => Some(f),
            _ => None,
        },
        _ => None,
    })?;
    if !f.params.items.is_empty() {
        return None;
    }
    let [Statement::IfStatement(check), Statement::ReturnStatement(last)] =
        f.body.as_ref()?.statements.as_slice()
    else {
        return None;
    };
    if check.alternate.is_some() {
        return None;
    }
    let held = match &check.consequent {
        Statement::ReturnStatement(r) => r.argument.as_ref()?,
        Statement::BlockStatement(b) => match b.body.as_slice() {
            [Statement::ReturnStatement(r)] => r.argument.as_ref()?,
            _ => return None,
        },
        _ => return None,
    };
    let Expression::JSXElement(screen) = last.argument.as_ref()?.without_parentheses() else { return None };
    let JSXElementName::IdentifierReference(id) = &screen.opening_element.name else { return None };
    (id.name == name && screen.opening_element.attributes.is_empty() && screen.children.is_empty())
        .then_some((&check.test, held))
}

/// A `screen` declaration's body with `modifier` applied to its root (in a `Group` when the
/// body is a branch or holds statements).
/// Where the function a declaration sits in ends: its closing `}` at the line's start.
fn function_end(rest: &str) -> usize {
    rest.match_indices("\n}")
        .map(|(i, _)| i + 2)
        .find(|&i| !rest[i..].starts_with(|c: char| c.is_alphanumeric()))
        .unwrap_or(rest.len())
}

/// Whether TS code tests `name`'s presence: `if (name)`, `!name`, `name && …`, `name || …`,
/// `name ? … : …`, `Boolean(name)` or `typeof name`.
fn tests_presence(code: &str, name: &str) -> bool {
    let bytes = code.as_bytes();
    let word = |b: u8| b.is_ascii_alphanumeric() || b == b'_' || b == b'$';
    code.match_indices(name).any(|(at, _)| {
        let end = at + name.len();
        if at > 0 && (word(bytes[at - 1]) || bytes[at - 1] == b'.')
            || bytes.get(end).is_some_and(|&b| word(b))
        {
            return false;
        }
        let before = code[..at].trim_end();
        let after = code[end..].trim_start();
        let negated = before.ends_with('!') && !before.ends_with("!=");
        let tested_after = after.starts_with("&&")
            || after.starts_with("||")
            || (after.starts_with('?') && !after.starts_with("??") && !after.starts_with("?."));
        let whole_test = (before.ends_with("if (") || before.ends_with("Boolean(")) && after.starts_with(')');
        let not_member = !after.starts_with('.') && !after.starts_with('[') && !after.starts_with('(');
        (negated && not_member) || tested_after || whole_test || before.ends_with("typeof")
    })
}

/// A record type's field `key` made optional: `{ id: String }` → `{ id: String? }`.
fn optional_field(ty: &str, key: &str) -> String {
    for lead in ["{ ", ", "] {
        let head = format!("{lead}{key}: ");
        let Some(at) = ty.find(&head) else { continue };
        let from = at + head.len();
        let mut depth = 0i32;
        let mut until = ty.len();
        for (i, c) in ty[from..].char_indices() {
            match c {
                '{' | '[' | '(' | '<' => depth += 1,
                '}' | ']' | ')' | '>' if depth > 0 => depth -= 1,
                '}' => {
                    until = from + i;
                    break;
                }
                ',' if depth == 0 => {
                    until = from + i;
                    break;
                }
                _ => {}
            }
        }
        let field = ty[from..until].trim_end();
        if field.ends_with('?') || field.is_empty() {
            return ty.to_string();
        }
        let optional = if field.contains(" | ") || field.contains("->") {
            format!("({field})?")
        } else {
            format!("{field}?")
        };
        return format!("{}{optional}{}", &ty[..from], &ty[from + field.len()..]);
    }
    ty.to_string()
}

/// Whether the module's default export is a plain route function whose only return draws
/// `name` as one JSX element (no wrapper, no gate): `return <EventDetail id={id} … />`.
fn plain_route_draws(module: &[Statement], name: &str) -> bool {
    use oxc_ast::ast::{ExportDefaultDeclarationKind, JSXElementName};
    let Some(f) = module.iter().find_map(|s| match s {
        Statement::ExportDefaultDeclaration(d) => match &d.declaration {
            ExportDefaultDeclarationKind::FunctionDeclaration(f) => Some(f),
            _ => None,
        },
        _ => None,
    }) else {
        return false;
    };
    let Some(body) = &f.body else { return false };
    let returns: Vec<&Statement> =
        body.statements.iter().filter(|s| matches!(s, Statement::ReturnStatement(_))).collect();
    let [Statement::ReturnStatement(r)] = returns.as_slice() else { return false };
    // Only a last return, and no early ones inside branches.
    if !matches!(body.statements.last(), Some(Statement::ReturnStatement(_)))
        || body.statements.iter().any(|s| matches!(s, Statement::IfStatement(_)))
    {
        return false;
    }
    let Some(Expression::JSXElement(e)) = r.argument.as_ref().map(|a| a.without_parentheses()) else {
        return false;
    };
    matches!(&e.opening_element.name, JSXElementName::IdentifierReference(i) if i.name == name)
        && e.children
            .iter()
            .all(|c| matches!(c, oxc_ast::ast::JSXChild::Text(t) if t.value.trim().is_empty()))
}

/// Whether a route component's TS draws Bloom's screen itself: `<Screen`, `Screen(…)`,
/// `screen(…)` or `.ownScreen(…)` (a `ProfileScreen(…)` is another view, and a list's `.screen()`
/// modifier no screen).
fn draws_screen(text: &str) -> bool {
    let bytes = text.as_bytes();
    ["Screen", "screen"].iter().any(|word| {
        text.match_indices(word).any(|(at, _)| {
            let before = at.checked_sub(1).map(|i| bytes[i]);
            let after = bytes.get(at + word.len()).copied();
            // `.screen()` is a list's modifier (it scrolls the screen), not Bloom's screen.
            let starts = before.is_none_or(|b| !(b.is_ascii_alphanumeric() || b == b'_' || b == b'.'));
            let own = text[..at].ends_with(".own") && *word == "Screen";
            (starts || own)
                && match after {
                    Some(b'(') => true,
                    Some(b' ' | b'>' | b'\n' | b'/') => *word == "Screen" && before == Some(b'<'),
                    _ => false,
                }
        })
    })
}

fn gated_body(view: &str, modifier: &str) -> String {
    let Some(open) = view.find("body {\n") else { return view.to_string() };
    let start = open + "body {\n".len();
    // The body's own closing brace: the view ends with `\n}\n}`.
    let Some(end) = view[start..].rfind("\n}\n}").map(|i| start + i) else { return view.to_string() };
    let root = &view[start..end];
    let first = root.trim_start();
    let branch = ["if ", "match ", "let ", "var ", "//"].iter().any(|k| first.starts_with(k));
    let gated =
        if branch { format!("Group {{\n{root}\n}}\n{modifier}") } else { format!("{root}\n{modifier}") };
    format!("{}{gated}{}", &view[..start], &view[end..])
}

/// The names a view body's statement declares (`const a = …`, `const [x, setX] = …`, `function f`).
fn declared_names(statement: &Statement) -> Vec<String> {
    fn pattern(p: &BindingPattern, out: &mut Vec<String>) {
        match p {
            BindingPattern::BindingIdentifier(id) => out.push(id.name.to_string()),
            BindingPattern::ObjectPattern(o) => {
                for property in &o.properties {
                    pattern(&property.value, out);
                }
                if let Some(rest) = &o.rest {
                    pattern(&rest.argument, out);
                }
            }
            BindingPattern::ArrayPattern(a) => {
                for element in a.elements.iter().flatten() {
                    pattern(element, out);
                }
                if let Some(rest) = &a.rest {
                    pattern(&rest.argument, out);
                }
            }
            BindingPattern::AssignmentPattern(a) => pattern(&a.left, out),
        }
    }
    let mut out = Vec::new();
    match statement {
        Statement::VariableDeclaration(v) => {
            for d in &v.declarations {
                pattern(&d.id, &mut out);
            }
        }
        Statement::FunctionDeclaration(f) => out.extend(f.id.as_ref().map(|i| i.name.to_string())),
        _ => {}
    }
    out
}

/// Every name a statement reads (an over-approximation: an inner binding's reads count too).
fn referenced_names(statement: &Statement) -> HashSet<String> {
    use oxc_ast_visit::Visit;
    struct Names(HashSet<String>);
    impl<'a> Visit<'a> for Names {
        fn visit_identifier_reference(&mut self, id: &oxc_ast::ast::IdentifierReference<'a>) {
            self.0.insert(id.name.to_string());
        }
    }
    let mut names = Names(HashSet::new());
    names.visit_statement(statement);
    names.0
}

/// What a `@Query` property lowers onto, the draft's spelling of one (`crate::keyed_query_members`).
pub const KEYED_QUERY: &str = "useKeyedQuery";

/// What a `@PagedQuery` property lowers onto (`crate::keyed_query_members`).
pub const PAGED_QUERY: &str = "usePagedQuery";

thread_local! {
    /// Whether `useInfiniteQuery` is written as `@PagedQuery` (`crate::migrate` retries a file
    /// without, keeping the other Swift forms: TanStack's binding then reads it, as before).
    static PAGED_QUERIES: std::cell::Cell<bool> = const { std::cell::Cell::new(true) };
    /// Whether this migration wrote one.
    static WROTE_PAGED_QUERY: std::cell::Cell<bool> = const { std::cell::Cell::new(false) };
}

pub fn set_paged_queries(on: bool) {
    PAGED_QUERIES.with(|v| v.set(on));
}

pub fn paged_queries() -> bool {
    PAGED_QUERIES.with(|v| v.get())
}

pub fn reset_paged_queries() {
    WROTE_PAGED_QUERY.with(|v| v.set(false));
}

pub fn wrote_paged_queries() -> bool {
    WROTE_PAGED_QUERY.with(|v| v.get())
}

/// TanStack's `useInfiniteQuery` result field `f` as a `PagedQueryState` read (`$q` the query);
/// `data`, `fetchNextPage` and `refetch` are read where they are used.
pub fn paged_field(field: &str) -> Option<&'static str> {
    Some(match field {
        "hasNextPage" => "$q.hasMore",
        "isFetchingNextPage" => "$q.isLoadingMore",
        other => return query_field(other).filter(|_| other != "data"),
    })
}

/// TanStack's result field `f` as a `QueryState` read (`$q` the query).
pub fn query_field(field: &str) -> Option<&'static str> {
    Some(match field {
        "data" => "$q.value",
        "isPending" => "$q.isLoading",
        "isLoading" => "($q.isLoading && $q.isFetching)",
        "isFetching" => "$q.isFetching",
        "isError" => "($q.error != none)",
        "error" => "$q.error",
        _ => return None,
    })
}

/// A constant number of milliseconds (`5 * 60 * 1000`, `60_000`) as the `Duration` that reads it
/// best: whole minutes, whole seconds, or milliseconds.
/// TanStack's `retry` as Bloom's `QueryRetry`.
pub(crate) fn query_retry(e: &Expression) -> Option<String> {
    Some(match e.without_parentheses() {
        Expression::BooleanLiteral(b) if b.value => ".always".to_string(),
        Expression::BooleanLiteral(_) => ".never".to_string(),
        Expression::NumericLiteral(n) if n.value == 0.0 => ".never".to_string(),
        Expression::NumericLiteral(n) if n.value.fract() == 0.0 => format!(".count({})", n.value as i64),
        _ => return None,
    })
}

/// A query option with a literal value: `refetchOnWindowFocus: b` is `refetchOnFocus: b`, and
/// `meta: { persist: false }` (kept out of the app's persisted query storage) is `persists: false`.
pub(crate) fn query_option(key: &str, value: &Expression) -> Option<String> {
    match (key, value.without_parentheses()) {
        ("refetchOnWindowFocus", Expression::BooleanLiteral(b)) => {
            Some(format!("refetchOnFocus: {}", b.value))
        }
        ("meta", Expression::ObjectExpression(o)) => {
            let [oxc_ast::ast::ObjectPropertyKind::ObjectProperty(p)] = o.properties.as_slice() else {
                return None;
            };
            match (key_name(&p.key).as_deref(), p.value.without_parentheses()) {
                (Some("persist"), Expression::BooleanLiteral(b)) if !b.value => {
                    Some("persists: false".into())
                }
                _ => None,
            }
        }
        _ => None,
    }
}

/// `args` in `@Query`/`@PagedQuery`'s declared order; false when one has no place there.
fn spread_args_sorted(args: &mut [String]) -> bool {
    const ORDER: &[&str] = &[
        "key",
        "initialPage",
        "nextPage",
        "select",
        "enabled",
        "staleTime",
        "gcTime",
        "retry",
        "refetchInterval",
        "refetchOnFocus",
        "keepsPrevious",
        "placeholder",
        "persists",
    ];
    let rank = |a: &String| ORDER.iter().position(|o| a.split(':').next() == Some(*o));
    if args.iter().any(|a| rank(a).is_none()) {
        return false;
    }
    args.sort_by_key(|a| rank(a));
    true
}

pub(crate) fn duration(e: &Expression) -> Option<String> {
    fn value(e: &Expression) -> Option<f64> {
        match e.without_parentheses() {
            Expression::NumericLiteral(n) => Some(n.value),
            Expression::BinaryExpression(b) if b.operator == oxc_ast::ast::BinaryOperator::Multiplication => {
                Some(value(&b.left)? * value(&b.right)?)
            }
            _ => None,
        }
    }
    let ms = value(e)?;
    if ms.fract() != 0.0 || ms < 0.0 {
        return None;
    }
    let ms = ms as i64;
    Some(if ms != 0 && ms % 60_000 == 0 {
        format!(".minutes({})", ms / 60_000)
    } else if ms != 0 && ms % 1000 == 0 {
        format!(".seconds({})", ms / 1000)
    } else {
        format!(".milliseconds({ms})")
    })
}

#[cfg(test)]
mod gate_tests {
    use super::gated_body;

    #[test]
    fn a_gate_is_the_screen_roots_modifier() {
        let view =
            "pub default screen Lists {\nlet a = 1\n\nbody {\nVStack { Text(\"x\") }.title(\"Lists\")\n}\n}";
        assert_eq!(
            gated_body(view, ".modifier(Gate())"),
            "pub default screen Lists {\nlet a = 1\n\nbody {\nVStack { Text(\"x\") }.title(\"Lists\")\n.modifier(Gate())\n}\n}"
        );
        let branch = "pub default screen Lists {\nbody {\nif a { A() } else { B() }\n}\n}";
        assert_eq!(
            gated_body(branch, ".modifier(Gate())"),
            "pub default screen Lists {\nbody {\nGroup {\nif a { A() } else { B() }\n}\n.modifier(Gate())\n}\n}"
        );
    }
}
