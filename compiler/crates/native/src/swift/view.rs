//! Views: `struct X: View` as SwiftUI's, its builders, and node chains.

use std::fmt::Write as _;

use bloom_lang::ast::*;
use bloom_language_compiler::spec::MODIFIER_CATEGORIES;

use super::nodes;
use super::{Emitter, Mode, kw, label, pad};

pub(crate) use crate::view_chain::{constructor, unwind};

impl Emitter<'_> {
    pub(crate) fn view_decl(&mut self, vis: &str, v: &ViewDecl) -> String {
        match v.surface.as_deref() {
            Some(surface) => self.struct_view(vis, v, surface),
            None => self.classic_view(vis, v),
        }
    }

    /// `struct PostRow: View { … }`: its members as written, with an `init` of its props.
    fn struct_view(&mut self, vis: &str, v: &ViewDecl, surface: &TypeBody) -> String {
        let conforms = self.conformances(&surface.conformances);
        let mut out = String::new();
        // `let content: View`: children, a type parameter of the view (`Content: View`) its
        // `init` takes as a `@ViewBuilder` closure.
        let mut children: Vec<(String, String, bool)> = Vec::new();
        let mut builders: Vec<(String, String, String)> = Vec::new();
        let saved = self.enter_type(&v.name.name, vis == "public ", &conforms);
        let was_in_view = std::mem::replace(&mut self.in_view, true);
        // A method with no parameters named as a stored member (`let words: String` and `func words() -> View`): Bloom tells them
        // apart by the call, Swift not; the method is `wordsMethod()` here, and so are its calls in the view.
        let stored: Vec<&str> = surface
            .members
            .iter()
            .filter_map(|m| match &m.kind {
                TypeMemberKind::Stored { name, .. } => Some(name.name.as_str()),
                _ => None,
            })
            .collect();
        let renames: std::collections::HashMap<String, String> = surface
            .members
            .iter()
            .filter_map(|m| match &m.kind {
                TypeMemberKind::Func(f) if f.params.is_empty() && stored.contains(&f.name.name.as_str()) => {
                    Some((f.name.name.clone(), format!("{}Method", f.name.name)))
                }
                _ => None,
            })
            .collect();
        let outer_renames = std::mem::replace(&mut self.method_renames, renames);
        let mut props: Vec<Param> = Vec::new();
        let mut hooks_of_view: Vec<(String, String)> = Vec::new();
        // The parser already lowers a keyed query to the checked fetch and
        // its options. The surface property is not SwiftData's @Query.
        let mut queries = Vec::new();
        for member in &v.members {
            if let Member::Let(binding) = member
                && let PatternKind::Bind(name) = &binding.pattern.kind
                && let ExprKind::Call(call) = &binding.value.kind
                && let ExprKind::Name(reader) = &call.callee.kind
                && matches!(reader.as_str(), "useKeyedQuery" | "useSelectedQuery" | "useQuerySpec")
            {
                queries.push((&name.name, binding, call, reader));
            }
        }
        let has_init = surface
            .members
            .iter()
            .any(|m| matches!(&m.kind, TypeMemberKind::Func(f) if f.name.name == "init"));
        // The view's props by name: a `@State` whose first value reads one (`@State var player = VideoPlayer(url: url)`) is made in
        // the `init`, after the props (a property's initializer runs before `self` exists).
        let prop_names: Vec<String> = surface
            .members
            .iter()
            .filter(|m| {
                m.modifiers.attrs.is_empty() || m.modifiers.attrs.iter().any(|a| a.name.name == "Binding")
            })
            .filter_map(|m| match &m.kind {
                TypeMemberKind::Stored { name, .. } => Some(name.name.clone()),
                _ => None,
            })
            .collect();
        let child_names: Vec<String> = surface
            .members
            .iter()
            .filter(|m| m.modifiers.attrs.is_empty())
            .filter_map(|m| match &m.kind {
                TypeMemberKind::Stored { name, ty: Some(t), .. } if view_prop(t).is_some() => {
                    Some(name.name.clone())
                }
                _ => None,
            })
            .collect();
        // The view's computed `let`s (`let channel = DeckChannel()`): a state made from one makes it again in the `init`.
        let computed_lets: Vec<(String, Expr)> = surface
            .members
            .iter()
            .filter(|m| m.modifiers.attrs.is_empty())
            .filter_map(|m| match &m.kind {
                TypeMemberKind::Stored { mutable: false, name, value: Some(v), ty, .. }
                    if ty.as_ref().and_then(view_prop).is_none() =>
                {
                    Some((name.name.clone(), v.clone()))
                }
                _ => None,
            })
            .collect();
        let binding_names: Vec<String> = surface
            .members
            .iter()
            .filter(|m| m.modifiers.attrs.iter().any(|a| a.name.name == "Binding"))
            .filter_map(|m| match &m.kind {
                TypeMemberKind::Stored { name, .. } => Some(name.name.clone()),
                _ => None,
            })
            .collect();
        for m in &surface.members {
            let mvis = Self::visibility(m.visibility);
            // `@query("screen")` names a route value in the address's query (`file_routes.rs`): the property is a plain prop here.
            let attr = m.modifiers.attrs.first().filter(|a| a.name.name != "query");
            match &m.kind {
                TypeMemberKind::Stored { mutable, name, ty, value, observers } => {
                    if let Some(o) = observers {
                        self.unsupported(o.span, "a view property with observers");
                    }
                    let ty_text = ty.as_ref().map(|t| self.ty(t));
                    let annotated = ty_text.as_ref().map(|t| format!(": {t}")).unwrap_or_default();
                    match attr.map(|a| a.name.name.as_str()) {
                        Some("State")
                            if !has_init
                                && value.as_ref().is_some_and(|v| {
                                    let text = self.source_of(v.span);
                                    prop_names.iter().any(|p| mentions_word(text, p))
                                }) =>
                        {
                            let v = value.as_ref().expect("a value");
                            let rt = ty_text
                                .clone()
                                .or_else(|| self.type_at(name.span).map(|t| self.swift_type_text(t)))
                                .or_else(|| self.type_at(v.span).map(|t| self.swift_type_text(t)));
                            let made = self.expr_value(v, 2);
                            // A `@Binding` prop it reads is the `init`'s binding: its value, by the same name.
                            let text = self.source_of(v.span).to_string();
                            let mut unwrapped: Vec<String> = binding_names
                                .iter()
                                .filter(|b| mentions_word(&text, b))
                                // Keep a writable projection for actions captured in a stateful view.
                                // A local value snapshot breaks actions such as opening a drawer.
                                .map(|b| format!("@Binding(projectedValue: {n}) var {n}; ", n = kw(b)))
                                .collect();
                            for (n, value) in &computed_lets {
                                if mentions_word(&text, n) {
                                    let made = self.expr_value(value, 2);
                                    unwrapped.push(format!("let {} = {made}; ", kw(n)));
                                }
                            }
                            // A view prop it reads is the `init`'s builder: the view it makes.
                            unwrapped.extend(
                                child_names
                                    .iter()
                                    .filter(|c| mentions_word(&text, c))
                                    .map(|c| format!("let {n} = {n}(); ", n = kw(c))),
                            );
                            let made = if unwrapped.is_empty() {
                                made
                            } else {
                                format!("{{ {}return {made} }}()", unwrapped.concat())
                            };
                            match rt {
                                Some(rt) => {
                                    let _ = writeln!(out, "  @State {mvis}var {}: {rt}", kw(&name.name));
                                    hooks_of_view
                                        .push((name.name.clone(), format!("State(initialValue: {made})")));
                                }
                                None => {
                                    self.unsupported(
                                        name.span,
                                        "a `@State` made from a prop whose type is unknown",
                                    );
                                }
                            }
                        }
                        Some("State") => {
                            let value = value.as_ref().map(|v| self.expr_value(v, 1)).unwrap_or_default();
                            let _ =
                                writeln!(out, "  @State {mvis}var {}{annotated} = {value}", kw(&name.name));
                        }
                        Some("Namespace") => {
                            let _ = writeln!(out, "  @SwiftUI.Namespace {mvis}var {}", kw(&name.name));
                        }
                        Some("Binding") => {
                            let _ = writeln!(out, "  @Binding {mvis}var {}{annotated}", kw(&name.name));
                            if let Some(t) = ty {
                                props.push(prop(name, binding_of(t), None, true));
                            }
                        }
                        Some("Query") if queries.iter().any(|(n, ..)| *n == &name.name) => {
                            let (_, binding, call, reader) =
                                queries.iter().find(|(n, ..)| *n == &name.name).unwrap();
                            let state = binding
                                .ty
                                .as_ref()
                                .map(|t| self.ty(t))
                                .or_else(|| self.type_at(name.span).map(|t| self.swift_type_text(t)));
                            let Some(inner) = state
                                .as_deref()
                                .and_then(|s| s.strip_prefix("QueryState<"))
                                .and_then(|s| s.strip_suffix('>'))
                            else {
                                self.unsupported(name.span, "a keyed query with an unknown result type");
                                continue;
                            };
                            let request = self.query_request(call, reader, inner);
                            let n = &name.name;
                            let _ = writeln!(
                                out,
                                "  @State private var __reader_{n} = Bloom.QueryReader<{inner}>()"
                            );
                            let _ = writeln!(
                                out,
                                "  private var __query_{n}: Bloom.QueryRequest<{inner}> {{ {request} }}"
                            );
                            let _ = writeln!(
                                out,
                                "  {mvis}var {}: Bloom.QueryState<{inner}> {{ __reader_{n}.state(__query_{n}) }}",
                                kw(n)
                            );
                        }
                        Some(attr_name @ ("Environment" | "Query")) => {
                            let a = attr.expect("an attribute");
                            // Bloom's built-in environment values are BloomUI's (`\.disabled` is
                            // `\.bloomDisabled`: SwiftUI's own `controlSize` is another type; `\.colorScheme` is
                            // `\.bloomColorScheme`, a `Tokens.ColorScopeMode` where SwiftUI's is its `ColorScheme`).
                            let mut a = a.clone();
                            for arg in &mut a.args {
                                if let ExprKind::KeyPath { root: None, path, .. } = &mut arg.value.kind
                                    && let [only] = path.as_mut_slice()
                                    && matches!(
                                        only.name.as_str(),
                                        "disabled"
                                            | "controlSize"
                                            | "buttonStyle"
                                            | "locale"
                                            | "screensaver"
                                            | "colorScheme"
                                            | "scrollToTop"
                                            | "scrollTo"
                                    )
                                {
                                    only.name = format!("bloom{}", crate::upper_first(&only.name));
                                }
                            }
                            let a = &a;
                            let args = self.args(&Call {
                                callee: Box::new(Expr { id: ExprId(0), kind: ExprKind::Unit, span: a.span }),
                                args: a.args.clone(),
                                parens: true,
                                trailing: None,
                                optional: false,
                            });
                            let _ = writeln!(
                                out,
                                "  @{attr_name}({args}) {mvis}var {}{annotated}",
                                kw(&name.name)
                            );
                        }
                        Some(other) => {
                            self.unsupported(a_span(attr), format!("`@{other}` on a view's property"));
                        }
                        // `let counter = useCounter(start)`: the hook's state, stored, read as its value.
                        None if !*mutable
                            && value.as_ref().is_some_and(|v| {
                                self.hooks.is_some_and(|h| super::hooks::hook_call(v, h).is_some())
                            }) =>
                        {
                            let hooks = self.hooks.cloned().unwrap_or_default();
                            let call = super::hooks::hook_call(value.as_ref().expect("a value"), &hooks)
                                .expect("a hook call");
                            let ExprKind::Name(callee) = &call.callee.kind else { unreachable!() };
                            let hook = super::hooks::hook_type(callee);
                            let construction = self.hook_construction(call);
                            let rt =
                                ty_text.or_else(|| self.type_at(name.span).map(|t| self.swift_type_text(t)));
                            let _ = writeln!(out, "  private let _{}: {hook}", name.name);
                            match rt {
                                Some(rt) => {
                                    let _ = writeln!(
                                        out,
                                        "  {mvis}var {}: {rt} {{ _{}.value }}",
                                        kw(&name.name),
                                        name.name
                                    );
                                }
                                None => {
                                    self.unsupported(name.span, "a view's hook `let` whose type is unknown");
                                }
                            }
                            hooks_of_view.push((name.name.clone(), construction));
                        }
                        // `let x = v`: computed each render, so a computed property.
                        None if !*mutable && value.is_some() => {
                            let value = self.expr_value(value.as_ref().expect("a value"), 2);
                            let rt =
                                ty_text.or_else(|| self.type_at(name.span).map(|t| self.swift_type_text(t)));
                            match rt {
                                Some(rt) => {
                                    let _ =
                                        writeln!(out, "  {mvis}var {}: {rt} {{ {value} }}", kw(&name.name));
                                }
                                None => {
                                    self.unsupported(name.span, "a view's `let` whose type is unknown");
                                }
                            }
                        }
                        // Children: a view-typed prop.
                        None if ty.as_ref().and_then(view_prop).is_some() => {
                            let optional = ty.as_ref().and_then(view_prop).unwrap_or(false);
                            let mut param = crate::upper_first(&name.name);
                            if param == v.name.name {
                                param.push_str("Content");
                            }
                            let q = if optional { "?" } else { "" };
                            let _ = writeln!(out, "  {mvis}let {}: {param}{q}", kw(&name.name));
                            children.push((name.name.clone(), param, optional));
                        }
                        // `let rows: (Post) -> View`: a view builder the view calls, generic too.
                        None if matches!(ty.as_ref().map(|t| &t.kind), Some(TypeKind::Fn { ret, .. }) if view_prop(ret) == Some(false)) =>
                        {
                            let Some(TypeKind::Fn { params, is_async, .. }) = ty.as_ref().map(|t| &t.kind)
                            else {
                                unreachable!()
                            };
                            let mut param = crate::upper_first(&name.name);
                            if param == v.name.name {
                                param.push_str("Content");
                            }
                            let args: Vec<String> = params.iter().map(|p| self.param_type(p)).collect();
                            let a = if *is_async { " async" } else { "" };
                            let fn_ty = format!("({}){a} -> {param}", args.join(", "));
                            let _ = writeln!(out, "  {mvis}let {}: {fn_ty}", kw(&name.name));
                            builders.push((name.name.clone(), param, fn_ty));
                        }
                        // A prop.
                        None => {
                            let word = if *mutable { "var" } else { "let" };
                            let _ = writeln!(out, "  {mvis}{word} {}{annotated}", kw(&name.name));
                            if let Some(t) = ty {
                                props.push(prop(name, t.clone(), value.clone(), false));
                            }
                        }
                    }
                }
                TypeMemberKind::Computed { name, body, .. } if name.name == "body" => {
                    let mvis = self.member_visibility(m.visibility, "body");
                    let drawn = if queries.is_empty() {
                        self.view_block(&body.stmts, 2)
                    } else {
                        let inner = self.view_block(&body.stmts, 3);
                        let mut drawn = format!("    Group {{\n{inner}    }}\n");
                        for (name, ..) in &queries {
                            let _ = writeln!(drawn, "    .bloomQuery(__reader_{name}, __query_{name})");
                        }
                        drawn
                    };
                    let builder = if body.stmts.len() > 1 { "@ViewBuilder " } else { "" };
                    let _ = write!(out, "\n  {builder}{mvis}var body: some View {{\n{drawn}  }}\n");
                }
                _ => out.push_str(&self.type_member(m, 1, false)),
            }
        }
        if !has_init
            && (!props.is_empty()
                || !vis.is_empty()
                || !children.is_empty()
                || !builders.is_empty()
                || !hooks_of_view.is_empty())
        {
            self.view_builders = builders.clone();
            self.view_hooks = hooks_of_view;
            out.push_str(&self.view_init(vis, &props, &children));
        }
        // `View, Equatable` without its own `==`: equal when the props that are values are (a
        // closure prop has no equality; a new one each render is the same view, as Mention's rows
        // write by hand).
        let declares_eq =
            surface.members.iter().any(|m| matches!(&m.kind, TypeMemberKind::Func(f) if f.name.name == "=="));
        if conforms.iter().any(|c| c == "Equatable")
            && !declares_eq
            && props.iter().any(|p| {
                matches!(p.ty.kind, TypeKind::Fn { .. })
                    || matches!(&p.ty.kind, TypeKind::Optional(i) if matches!(i.kind, TypeKind::Fn { .. }))
            })
        {
            let compared: Vec<String> = props
                .iter()
                .filter(|p| !p.rest)
                .filter(|p| {
                    !matches!(p.ty.kind, TypeKind::Fn { .. })
                        && !matches!(&p.ty.kind, TypeKind::Optional(i) if matches!(i.kind, TypeKind::Fn { .. }))
                })
                .map(|p| format!("a.{n} == b.{n}", n = kw(&p.name.name)))
                .collect();
            let body = if compared.is_empty() { "true".to_string() } else { compared.join(" && ") };
            let mvis = if vis == "public " { "public " } else { "" };
            let _ = write!(
                out,
                "\n  {mvis}nonisolated static func == (a: Self, b: Self) -> Bool {{\n    {body}\n  }}\n"
            );
        }
        out.push_str("}\n");
        self.witness_names = saved;
        self.in_view = was_in_view;
        self.method_renames = outer_renames;
        let mut generics = self.generics(&v.generics, &v.constraints);
        self.view_builders.clear();
        self.view_hooks.clear();
        if !children.is_empty() || !builders.is_empty() {
            let own: Vec<String> = children
                .iter()
                .map(|(_, p, _)| format!("{p}: View"))
                .chain(builders.iter().map(|(_, p, _)| format!("{p}: View")))
                .collect();
            generics = if generics.is_empty() {
                format!("<{}>", own.join(", "))
            } else {
                format!("{}, {}>", generics.trim_end_matches('>'), own.join(", "))
            };
        }
        format!("{vis}struct {}{generics}: {} {{\n{out}", kw(&v.name.name), conforms.join(", "))
    }

    // Keep an omitted signal (which the parser gives an anonymous parameter), a named
    // fetch or an SDK's query descriptor. Swift requires options in declaration order.
    fn query_request(&mut self, call: &Call, reader: &str, inner: &str) -> String {
        if reader == "useQuerySpec" {
            return format!("Bloom.QueryRequest<{inner}>({})", self.args(call));
        }
        let mut options = Vec::new();
        for label in [
            "key",
            "select",
            "enabled",
            "staleTime",
            "gcTime",
            "retry",
            "refetchInterval",
            "refetchOnFocus",
            "refetchOnScreenFocus",
            "keepsPrevious",
            "placeholder",
            "persists",
        ] {
            if let Some(arg) = call.args.iter().find(|a| a.label.as_ref().is_some_and(|l| l.name == label)) {
                let value =
                    if label == "key" { self.query_key(&arg.value) } else { self.arg_value(&arg.value) };
                options.push(format!("{label}: {value}"));
            }
        }
        if let Some(fetch) = &call.trailing {
            options.push(format!("fetch: {}", self.closure(fetch, fetch.span, 2)));
        } else if let Some(arg) = call.args.iter().find(|a| a.label.is_none()) {
            options.push(format!("fetch: {}", self.arg_value(&arg.value)));
        }
        format!("Bloom.QueryRequest<{inner}>({})", options.join(", "))
    }

    /// The view's `init`: each prop labelled by its name, a `@Binding`'s through `_name`, its
    /// children last as `@ViewBuilder` closures. An optional child defaults to none, its type then `EmptyView` (inferred from the
    /// default, SE-0347), so a call gives any of them (`FeedList(rows:, empty: { … }, footer: { … })`).
    fn view_init(&mut self, vis: &str, props: &[Param], children: &[(String, String, bool)]) -> String {
        let vis = if vis == "public " && props.iter().any(|p| self.names_internal(&p.ty)) { "" } else { vis };
        let mut params: Vec<String> = props
            .iter()
            .map(|p| {
                let ty = self.param_type(&p.ty);
                let default =
                    p.default.as_ref().map(|d| format!(" = {}", self.expr_value(d, 2))).unwrap_or_default();
                format!("{}: {ty}{default}", kw(&p.name.name))
            })
            .collect();
        for (name, param, optional) in children {
            let suffix = if *optional { "? = { Optional<EmptyView>.none }" } else { "" };
            params.push(format!("@ViewBuilder {}: () -> {param}{suffix}", kw(name)));
        }
        for (name, _, fn_ty) in self.view_builders.clone() {
            params.push(format!("@ViewBuilder {}: @escaping {fn_ty}", kw(&name)));
        }
        let vis = Self::synthesized_visibility(vis);
        let mut out = format!("\n  {vis}init({}) {{\n", params.join(", "));
        for (name, _, _) in self.view_builders.clone() {
            let _ = writeln!(out, "    self.{n} = {n}", n = kw(&name));
        }
        for (name, _, _) in children {
            let n = kw(name);
            let _ = writeln!(out, "    self.{n} = {n}()");
        }
        for p in props {
            let n = kw(&p.name.name);
            if p.rest {
                let _ = writeln!(out, "    self._{} = {n}", p.name.name);
            } else {
                let _ = writeln!(out, "    self.{n} = {n}");
            }
        }
        // The hooks last: their arguments read the props (the `init`'s parameters).
        for (name, construction) in self.view_hooks.clone() {
            let _ = writeln!(out, "    self._{name} = {construction}");
        }
        out.push_str("  }\n");
        out
    }

    /// A 0.x `view X(props) { @state …; body }`: a struct of its props, its states, and
    /// its effects on the body.
    fn classic_view(&mut self, vis: &str, v: &ViewDecl) -> String {
        let generics = self.generics(&v.generics, &v.constraints);
        let mut out = format!("{vis}struct {}{generics}: View {{\n", kw(&v.name.name));
        let props: Vec<Param> = v.params.clone().unwrap_or_default();
        for p in &props {
            let ty = self.ty(&p.ty);
            let _ = writeln!(out, "  let {}: {ty}", kw(&p.name.name));
        }
        let mut effects = Vec::new();
        for m in &v.members {
            match m {
                Member::State(s) if s.attr == StateAttr::Namespace => {
                    let _ = writeln!(out, "  @SwiftUI.Namespace private var {}", kw(&s.name.name));
                }
                Member::State(s) if s.attr == StateAttr::State => {
                    let ty = s.ty.as_ref().map(|t| format!(": {}", self.ty(t))).unwrap_or_default();
                    let value = self.expr_value(&s.value, 1);
                    let _ = writeln!(out, "  @State private var {}{ty} = {value}", kw(&s.name.name));
                }
                Member::State(s) => {
                    self.unsupported(s.span, format!("`@{}`", s.attr.word()));
                }
                Member::Let(l) => {
                    if let PatternKind::Bind(n) = &l.pattern.kind {
                        let rt =
                            l.ty.as_ref()
                                .map(|t| self.ty(t))
                                .or_else(|| self.type_at(n.span).map(|t| self.swift_type_text(t)));
                        let value = self.expr_value(&l.value, 2);
                        match rt {
                            Some(rt) => {
                                let _ = writeln!(out, "  private var {}: {rt} {{ {value} }}", kw(&n.name));
                            }
                            None => {
                                self.unsupported(l.span, "a view's `let` whose type is unknown");
                            }
                        }
                    } else {
                        self.unsupported(l.span, "a destructuring `let` in a view");
                    }
                }
                Member::Fn(f) => out.push_str(&format!("\n{}", self.func("", f, false, 1, None))),
                Member::Effect(e) => effects.push(e.clone()),
                Member::Equal(e) => {
                    let body = self.block(&e.body.stmts, 2, Mode::Value);
                    let _ = write!(
                        out,
                        "\n  static func == ({}: Self, {}: Self) -> Bool {{\n{body}  }}\n",
                        kw(&e.old.name),
                        kw(&e.new.name)
                    );
                }
            }
        }
        let drawn = self.view_block(&v.body.stmts, 3);
        let mut body = format!("    Group {{\n{drawn}    }}");
        for e in &effects {
            let was = std::mem::replace(&mut self.in_task, true);
            let inner = self.block(&e.body.stmts, 3, Mode::Unit);
            self.in_task = was;
            match &e.id {
                // `.onScreenFocus(initial: false)`: the runtime's modifier, only when the screen is in front again.
                _ if e.focus && !e.initial => {
                    let _ =
                        write!(body, "\n    .onScreenFocus(initial: false) {{ @MainActor in\n{inner}    }}");
                }
                Some(id) if !matches!(id.kind, ExprKind::Unit) => {
                    let _ =
                        write!(body, "\n    .task(id: {}) {{ @MainActor in\n{inner}    }}", self.expr(id));
                }
                _ => {
                    let _ = write!(body, "\n    .task {{ @MainActor in\n{inner}    }}");
                }
            }
        }
        let body_vis = if vis == "public " { "public " } else { "" };
        let _ = write!(out, "\n  {body_vis}var body: some View {{\n{body}\n  }}\n");
        if !props.is_empty() || !vis.is_empty() {
            out.push_str(&self.view_init(vis, &props, &[]));
        }
        out.push_str("}\n");
        out
    }

    /// A view builder's statements, drawn.
    pub(crate) fn view_block(&mut self, stmts: &[Stmt], indent: usize) -> String {
        let mut out = String::new();
        for stmt in stmts {
            match &stmt.kind {
                StmtKind::Expr(e) => out.push_str(&self.view_stmt(e, indent)),
                // `return MediaIllustration(…)` in a view function's arm: the arm's view (a builder takes no `return`).
                StmtKind::Return(Some(e)) => out.push_str(&self.view_stmt(e, indent)),
                StmtKind::For(f) => out.push_str(&self.for_each(f, indent)),
                _ => out.push_str(&self.stmt(stmt, indent, Mode::Unit)),
            }
        }
        if out.trim().is_empty() {
            out = format!("{}EmptyView()\n", pad(indent));
        }
        out
    }

    /// A view loop keeps its explicit row identity, falling back to position for unkeyed rows.
    fn for_each(&mut self, f: &ForStmt, indent: usize) -> String {
        let p = pad(indent);
        // `for (i, x) in xs.enumerated()`: the positions are the pairs' own.
        if let PatternKind::Tuple(items) = &f.pattern.kind
            && let [a, b] = items.as_slice()
            && let Some(base) = enumerated_base(&f.iter)
        {
            let base = self.postfix_base(base);
            let names: Vec<String> = [a, b]
                .iter()
                .map(|x| match &x.kind {
                    PatternKind::Bind(n) => kw(&n.name),
                    _ => "_".into(),
                })
                .collect();
            let body = self.view_block(&f.body.stmts, indent + 1);
            return format!(
                "{p}ForEach(Array({base}.enumerated()), id: \\.offset) {{ {}, {} in\n{body}{p}}}\n",
                names[0], names[1]
            );
        }
        let iter = self.postfix_base(&f.iter);
        let name = match &f.pattern.kind {
            PatternKind::Bind(n) => kw(&n.name),
            PatternKind::Wildcard => "_".into(),
            _ => self.unsupported(f.pattern.span, "this pattern in a builder's `for`"),
        };
        let body = self.view_block(&f.body.stmts, indent + 1);
        if let PatternKind::Bind(var) = &f.pattern.kind
            && let Some(field) = row_identity(f, &var.name)
        {
            return format!("{p}ForEach({iter}, id: \\.{field}) {{ {name} in\n{body}{p}}}\n");
        }
        format!("{p}ForEach(Array({iter}.enumerated()), id: \\.offset) {{ _, {name} in\n{body}{p}}}\n")
    }

    pub(crate) fn view_stmt(&mut self, e: &Expr, indent: usize) -> String {
        let saved = std::mem::replace(&mut self.indent, indent);
        let text = self.view_stmt_at(e, indent);
        self.indent = saved;
        text
    }

    fn view_stmt_at(&mut self, e: &Expr, indent: usize) -> String {
        let p = pad(indent);
        match &e.kind {
            ExprKind::None => format!("{p}EmptyView()\n"),
            ExprKind::If(i) => self.if_stmt(i, indent, Mode::View),
            ExprKind::Match(m) => self.switch_stmt(m, indent, Mode::View),
            ExprKind::Paren(inner) => self.view_stmt(inner, indent),
            _ => format!("{p}{}\n", self.view_expr(e, indent)),
        }
    }

    /// A view expression: its base, then its own modifiers (the node's methods), then the
    /// universal ones, each group in source order. A builder closure is drawn as a builder.
    pub(crate) fn view_expr(&mut self, e: &Expr, indent: usize) -> String {
        self.view_expr_with_composer(e, indent, &[])
    }

    /// The options are for this one synthetic PortableComposer call. A view in a
    /// builder (including another composer) always starts a fresh call.
    fn view_expr_with_composer(&mut self, e: &Expr, indent: usize, options: &[(&str, &Expr)]) -> String {
        // A node's view a `let` holds, given more of the node's own modifiers (`let row = ListItem(title).padding(.xs)`, then
        // `row.prefix(image)`): one chain, the `let`'s then these, so the node's modifiers configure the node wherever they are written,
        // as in a chain written whole. Held as a value it is erased (`AnyView`), which has none of the node's modifiers.
        if let Some(spliced) = self.spliced_view_let(e) {
            return self.view_expr(&spliced, indent);
        }
        // A node's own modifier in a `.when(flag)` variant (`HStack(spacing: .sm) { … }.when(collapsed) { v in v.spacing(.none) }`):
        // the node's own modifier, its value the variant's while the flag holds and the one before it otherwise, as Android takes it
        // (`spacing = if (collapsed) … else …`). The variant keeps its other modifiers.
        if let Some(lifted) = self.lifted_variant_own(e) {
            return self.view_expr(&lifted, indent);
        }
        let chain = self.view_chain(e);
        // SwiftUI takes the transform origin on each operation. Keep it local
        // to this chain, including held views, so a child never inherits it.
        let anchor = chain
            .mods
            .iter()
            .rfind(|(name, _, _)| name.name == "anchor")
            .and_then(|(_, call, _)| call.args.first())
            .map(|arg| &arg.value);
        // A view a value holds or makes (a stored `content`, `item.icon(selected, size)`, a view-typed parameter): erased to a
        // view whatever it is (`any View` does not conform to `View`), then its modifiers.
        // An optional view a function makes (`renderItem(cell)`, `(any View)?`): drawn when there is one.
        if chain.mods.is_empty()
            && matches!(chain.base.kind, ExprKind::Call(_))
            && matches!(self.file.checked.types.get(&chain.base.id), Some(bloom_lang::backend::Ty::Option(inner)) if matches!(**inner, bloom_lang::backend::Ty::View(_)))
        {
            return format!("{}.map {{ AnyView($0) }}", self.expr(chain.base));
        }
        if chain.mods.is_empty() && self.holds_view(chain.base) {
            return format!("AnyView({})", self.expr(chain.base));
        }
        if self.holds_view(chain.base) {
            let mut out = format!("AnyView({})", self.expr(chain.base));
            for (name, call, span) in &chain.mods {
                if let Some(pinch) = self.pinch_handler(&chain.mods, &name.name, call, indent) {
                    out.push_str(&pinch);
                } else if let Some(transform) = self.anchored_transform(&name.name, call, anchor, indent) {
                    out.push_str(&transform);
                } else {
                    out.push_str(&self.modifier(name, call, *span, indent, false, None));
                }
            }
            return out;
        }
        let ctor = constructor(chain.base).map(str::to_string);
        if let Some(name @ ("Composer" | "ChatComposer")) = ctor.as_deref()
            && !self.decls.views.contains_key(name)
            && !self.program_witnesses.is_some_and(|w| w.public_types.contains(name))
        {
            return match bloom_lang::portable_composer::native_call_with(e, true) {
                Ok(view) => {
                    let ExprKind::Call(call) = &chain.base.kind else { return self.view_expr(&view, indent) };
                    match bloom_lang::portable_composer::option_fields(call, name == "ChatComposer", true) {
                        Ok(fields) => self.view_expr_with_composer(&view, indent, &fields),
                        Err(reason) => self.unsupported(e.span, reason),
                    }
                }
                Err(reason) => self.unsupported(e.span, reason),
            };
        }
        // `HoverCard(trigger) { card }`: a touch screen has no hover, so the card is never presented here (the DOM's, `hover-card.ts`), and
        // the trigger is drawn alone, as the app draws it without the card. The card's view is never emitted, and the node's own modifiers
        // (when it opens, where, whether it is bound) say nothing on a screen that never shows it.
        if ctor.as_deref() == Some("HoverCard")
            && !self.decls.views.contains_key("HoverCard")
            && let ExprKind::Call(call) = &chain.base.kind
            && let Some(trigger) = call.args.first()
        {
            let mut out = self.view_arg(&trigger.value, indent);
            for (name, call, span) in &chain.mods {
                if nodes::is_own("HoverCard", &name.name)
                    || matches!(name.name.as_str(), "label" | "testID" | "id")
                {
                    continue;
                }
                if let Some(pinch) = self.pinch_handler(&chain.mods, &name.name, call, indent) {
                    out.push_str(&pinch);
                } else if let Some(transform) = self.anchored_transform(&name.name, call, anchor, indent) {
                    out.push_str(&transform);
                } else {
                    out.push_str(&self.modifier(name, call, *span, indent, false, None));
                }
            }
            return out;
        }
        let (mut own, mut rest) = (Vec::new(), Vec::new());
        let named = |m: &str| chain.mods.iter().any(|(n, _, _)| n.name == m);
        // `Button(icon: .close, label: "Close")` (`bloomui::icon_button`): the Button configured as Bloom's icon buttons are, as the
        // web's lowering writes it (each default before the modifiers written after it, which replace it), named by its label or the
        // glyph's word of Bloom's.
        let icon_button = match &chain.base.kind {
            ExprKind::Call(call)
                if ctor.as_deref() == Some("Button") && !self.decls.views.contains_key("Button") =>
            {
                bloom_lang::bloomui::icon_button(call)
            }
            _ => None,
        };
        let base = match &icon_button {
            Some(form) => {
                let q = pad(indent);
                own.push(format!("\n{q}.iconOnly()"));
                for (name, value) in bloom_lang::bloomui::ICON_BUTTON_DEFAULTS {
                    if !named(name) {
                        own.push(format!("\n{q}.{name}(.{value})"));
                    }
                }
                if !named("label") {
                    let label = match (form.label, form.word) {
                        (Some(label), _) => self.expr(label),
                        (None, word) => format!("String.common(.{})", word.unwrap_or("more")),
                    };
                    own.push(format!("\n{q}.{}({label})", swift_modifier("label", true)));
                }
                format!("Button(Icon({}))", self.expr(form.icon))
            }
            None => self.view_base(chain.base, ctor.as_deref(), indent, options),
        };
        // A toolbar that names no `.backLabel` names its Back with Bloom's word, in the person's language (the web's lowering).
        if ctor.as_deref() == Some("TopToolbar")
            && !self.decls.views.contains_key("TopToolbar")
            && !named("backLabel")
        {
            own.push(format!(
                "\n{}.{}(String.common(.back))",
                pad(indent),
                swift_modifier("backLabel", false)
            ));
        }
        // A Bloom border and adjacent corner describe one shape. SwiftUI propagates
        // the corner radius inward, so the border must be inside that corner.
        let mut mods = chain.mods;
        for i in 1..mods.len() {
            if mods[i - 1].0.name == "corner" && matches!(mods[i].0.name.as_str(), "border" | "glass") {
                mods.swap(i - 1, i);
            }
        }
        // A chain's own `.bottomToolbar(mode)` beside its own bar (`.bottomToolbar(view)`) is drawn outside that bar, whatever the order it is
        // written in: the bar steps aside only for a `.hidden` a view inside it declares (an app's foot bar around a full-screen route),
        // never for its own screen's (a compose screen's `.bottomToolbar(.hidden)` beside its Publish row), as Android's chrome and the
        // DOM's slot read it (docs/toolbar-contract.md §10).
        let is_mode = |this: &Self, call: &Call| {
            call.trailing.is_none()
                && matches!(call.args.as_slice(), [mode] if mode.label.is_none() && this.is_bottom_toolbar_mode(&mode.value))
        };
        let toolbar = |this: &Self, (name, call, _): &(&Ident, &Call, Span)| {
            (name.name == "bottomToolbar").then(|| is_mode(this, call))
        };
        if mods.iter().any(|m| toolbar(self, m) == Some(true))
            && mods.iter().any(|m| toolbar(self, m) == Some(false))
        {
            // Each mode goes out past the nearest bar of its own after it (a mode further in than one bar is that bar's, as the DOM writes it).
            let mut ordered = Vec::with_capacity(mods.len());
            let mut pending = Vec::new();
            for (i, m) in mods.iter().enumerate() {
                match toolbar(self, m) {
                    Some(true) if mods[i + 1..].iter().any(|later| toolbar(self, later) == Some(false)) => {
                        pending.push(*m)
                    }
                    Some(false) => {
                        ordered.push(*m);
                        ordered.append(&mut pending);
                    }
                    _ => ordered.push(*m),
                }
            }
            mods = ordered;
        }
        // One recipe and scheme per view. SwiftUI passes the environment inwards, so the first colour
        // modifier must also wrap any screen chrome declared later on this same view.
        let mut colour: Vec<(usize, String)> = Vec::new();
        let mut colour_at: Option<usize> = None;
        // Several `.corner`s on one view (`.corner(.xl).corner(.xs, .topTrailing)`): one shape set corner by corner, a later side over an
        // earlier one (`bloomCorners`), where two clips would cut each corner by the larger radius.
        let corner_count = mods.iter().filter(|(name, _, _)| name.name == "corner").count();
        // SwiftUI cannot undo a clip applied to an inner view. When the final explicit choice
        // is to let content overflow, round the fill and the press layer, leaving the label free.
        let overflow = corner_count > 0
            && !ctor.as_deref().is_some_and(|c| nodes::is_own(c, "clipped"))
            && mods
                .iter()
                .rfind(|(name, _, _)| matches!(name.name.as_str(), "corner" | "clipped"))
                .is_some_and(|(name, call, _)| {
                    name.name == "clipped"
                        && matches!(call.args.as_slice(), [arg] if matches!(arg.value.kind, ExprKind::Bool(false)))
                });
        let mut corner_layers: Vec<String> = Vec::new();
        if corner_count > 1 || overflow {
            for (name, call, span) in mods.iter().filter(|(name, _, _)| name.name == "corner") {
                let text = self.modifier(name, call, *span, indent, false, None);
                let args = text
                    .trim()
                    .strip_prefix(".bloomCorner(")
                    .and_then(|t| t.strip_suffix(')'))
                    .unwrap_or("0")
                    .to_string();
                corner_layers.push(format!("BloomCornerLayer({args})"));
            }
        }
        let fill_corners = overflow.then(|| corner_layers.join(", "));
        let mut wrote_corners = false;
        for (name, call, span) in &mods {
            if overflow && name.name == "clipped" {
                continue;
            }
            if !corner_layers.is_empty() && name.name == "corner" {
                if !wrote_corners {
                    let method = if overflow { "bloomUnclippedCorners" } else { "bloomCorners" };
                    rest.push(format!("\n{}.{method}([{}])", pad(indent), corner_layers.join(", ")));
                    wrote_corners = true;
                }
                continue;
            }
            // Pull options configure the Bloom node. The async closure is SwiftUI's
            // View.refreshable, which returns an opaque view with no onEndReached.
            let refresh_effect = name.name == "refreshable"
                && (call.trailing.is_some()
                    || call.args.first().is_some_and(|arg| {
                        matches!(arg.value.kind, ExprKind::Closure(_))
                            || matches!(
                                self.file.checked.types.get(&arg.value.id),
                                Some(bloom_lang::backend::Ty::Fn(_))
                            )
                    }));
            let is_own = (!refresh_effect && ctor.as_deref().is_some_and(|c| nodes::is_own(c, &name.name)))
                || (ctor.as_deref() == Some("Button") && matches!(name.name.as_str(), "onPress" | "label"))
                || (name.name == "when" && ctor.as_deref().is_some_and(|c| configures_node(c, call)));
            if !is_own && let Some(param) = colour_param(&name.name) {
                if let [argument] = call.args.as_slice() {
                    colour.push((param.0, format!("{}: {}", param.1, self.expr(&argument.value))));
                    colour_at.get_or_insert(rest.len());
                } else {
                    rest.push(self.unsupported(*span, format!("`.{}` without its one value", name.name)));
                }
                continue;
            }
            // A field's `.focused($on)` is its own (the text input's focus, the keyboard's), as on Android: the field's
            // `focused(_:)`, not the universal `bloomFocused` that any other view takes.
            if is_own
                && ctor.as_deref().is_some_and(|c| field_owns_focus(c, &name.name))
                && let [arg] = call.args.as_slice()
            {
                own.push(format!("\n{}.focused({})", pad(indent), self.expr(&arg.value)));
                continue;
            }
            if !is_own && let Some(pinch) = self.pinch_handler(&mods, &name.name, call, indent) {
                if !pinch.is_empty() {
                    rest.push(pinch);
                }
                continue;
            }
            if !is_own && let Some(transform) = self.anchored_transform(&name.name, call, anchor, indent) {
                if !transform.is_empty() {
                    rest.push(transform);
                }
                continue;
            }
            let text = self.modifier(name, call, *span, indent, is_own, fill_corners.as_deref());
            if is_own {
                own.push(text);
            } else {
                rest.push(text);
                if colour_at.is_some() && MODIFIER_CATEGORIES.contains(&(name.name.as_str(), "screen")) {
                    colour_at = Some(rest.len());
                }
            }
        }
        if let Some(at) = colour_at {
            // Swift reads labelled arguments in the order the function declares them.
            colour.sort_by_key(|(rank, _)| *rank);
            let arguments: Vec<&str> = colour.iter().map(|(_, text)| text.as_str()).collect();
            rest.insert(at, format!("\n{}.bloomColorScope({})", pad(indent), arguments.join(", ")));
        }
        // A tab (`.role(.tab)`, its selection is its state) and a `.pressFade` (TouchableOpacity: the fade is its feedback) take no layer.
        let no_layer = mods.iter().any(|(name, call, _)| {
            name.name == "pressFade"
                || (name.name == "role"
                    && matches!(call.args.first().map(|a| &a.value.kind), Some(ExprKind::ImplicitMember(m)) if m.name == "tab"))
        });
        press_states(&mut rest, &corner_layers, indent, no_layer);
        let mut out = base;
        // A long run of presentations (an app root's dozen sheets) is erased every fourth (`.bloomErased()`): each nests the view
        // before it in its type, and the whole type's metadata no longer fits the main thread's stack when SwiftUI asks for it.
        let mut presentations = 0;
        for m in own.into_iter().chain(rest) {
            if m.trim_start().starts_with(".bloomDetachedSheet(") || m.trim_start().starts_with(".sheet(") {
                presentations += 1;
                if presentations % 4 == 0 {
                    out.push_str(&format!("\n{}.bloomErased()", pad(indent)));
                }
            }
            out.push_str(&m);
        }
        out
    }

    /// A view expression unwound as [`unwind`] does, stopping at a receiver that is not a view (`item.icon(…)` of a struct is the
    /// struct's function, never a modifier `icon` on `item`).
    pub(crate) fn view_chain<'e>(&self, expr: &'e Expr) -> crate::view_chain::Chain<'e> {
        let mut mods = Vec::new();
        let mut at = expr;
        while let ExprKind::Call(call) = &at.kind
            && let ExprKind::Field(inner, name) = &call.callee.kind
            && !matches!(inner.kind, ExprKind::Name(ref n) if n.chars().next().is_some_and(char::is_uppercase))
            && !self.is_value(inner)
        {
            mods.push((name, call, at.span));
            at = inner;
        }
        mods.reverse();
        crate::view_chain::Chain { base: at, mods }
    }

    /// `e` with its base, a `let` holding a node's view, replaced by the `let`'s value, when `e` gives that node one of its own
    /// modifiers.
    fn spliced_view_let(&self, e: &Expr) -> Option<Expr> {
        let chain = self.view_chain(e);
        let ExprKind::Name(_) = &chain.base.kind else { return None };
        let bloom_lang::backend::NameRes::Local(id) = self.file.checked.names.get(&chain.base.id)?;
        let held = self.view_lets.get(&self.file.checked.locals.get(*id)?.span)?;
        let ctor = constructor(self.view_chain(held).base)?;
        if !chain.mods.iter().any(|(name, _, _)| nodes::is_own(ctor, &name.name)) {
            return None;
        }
        fn replace(e: &Expr, base: ExprId, with: &Expr) -> Expr {
            if e.id == base {
                return with.clone();
            }
            let mut out = e.clone();
            if let ExprKind::Call(call) = &mut out.kind
                && let ExprKind::Field(inner, _) = &mut call.callee.kind
            {
                **inner = replace(inner, base, with);
            }
            out
        }
        Some(replace(e, chain.base.id, held))
    }

    /// `e` with each node's own modifier of a `.when(flag)` variant written on the node, its value `flag ? variant's : before`, where
    /// before is the same modifier earlier in the chain or the node's argument of that name.
    fn lifted_variant_own(&self, e: &Expr) -> Option<Expr> {
        use bloom_lang::backend::Ty;
        // The chain's links, innermost first: the base, then each modifier's call expression.
        let mut links: Vec<&Expr> = Vec::new();
        let mut at = e;
        while let ExprKind::Call(call) = &at.kind
            && let ExprKind::Field(inner, _) = &call.callee.kind
            && !matches!(inner.kind, ExprKind::Name(ref n) if n.chars().next().is_some_and(char::is_uppercase))
            && !self.is_value(inner)
        {
            links.push(at);
            at = inner;
        }
        links.reverse();
        let base = at;
        let ctor = constructor(base)?;
        if !nodes::is_node(ctor) || self.decls.views.contains_key(ctor) {
            return None;
        }
        // A variant's chain on its parameter: its modifiers' calls, outermost last.
        fn variant(call: &Call) -> Option<(&Expr, &Closure)> {
            let flag = &call.args.first()?.value;
            let closure = call.trailing.as_deref().or_else(|| match &call.args.get(1)?.value.kind {
                ExprKind::Closure(c) => Some(c),
                _ => None,
            })?;
            Some((flag, closure))
        }
        let link_call = |x: &Expr| match &x.kind {
            ExprKind::Call(c) => Some(c.clone()),
            _ => None,
        };
        let name_of = |c: &Call| match &c.callee.kind {
            ExprKind::Field(_, n) => n.name.clone(),
            _ => String::new(),
        };
        let mut changed = false;
        let mut out = base.clone();
        let mut written: Vec<Call> = Vec::new();
        let wrap = |inner: Expr, mut call: Call, like: &Expr| -> Expr {
            if let ExprKind::Field(slot, _) = &mut call.callee.kind {
                **slot = inner;
            }
            Expr { kind: ExprKind::Call(call), ..like.clone() }
        };
        for link in links {
            let call = link_call(link)?;
            let name = name_of(&call);
            let flag_is_bool = name == "when"
                && variant(&call)
                    .is_some_and(|(flag, _)| matches!(self.file.checked.types.get(&flag.id), Some(Ty::Bool)));
            if !flag_is_bool {
                written.push(call.clone());
                out = wrap(out, call, link);
                continue;
            }
            let (flag, closure) = variant(&call)?;
            let [Stmt { kind: StmtKind::Expr(body), .. }] = closure.body.as_slice() else {
                written.push(call.clone());
                out = wrap(out, call, link);
                continue;
            };
            // The variant's modifiers, innermost first, down to its parameter.
            let mut inner_links: Vec<&Expr> = Vec::new();
            let mut v = body;
            while let ExprKind::Call(c) = &v.kind
                && let ExprKind::Field(inner, _) = &c.callee.kind
            {
                inner_links.push(v);
                v = inner;
            }
            inner_links.reverse();
            let mut kept: Vec<&Expr> = Vec::new();
            for m in inner_links {
                let mc = link_call(m)?;
                let mname = name_of(&mc);
                let before = written
                    .iter()
                    .rev()
                    .find(|w| name_of(w) == mname && w.args.len() == 1)
                    .map(|w| w.args[0].value.clone())
                    .or_else(|| match &base.kind {
                        ExprKind::Call(bc) => bc
                            .args
                            .iter()
                            .find(|a| a.label.as_ref().is_some_and(|l| l.name == mname))
                            .map(|a| a.value.clone()),
                        _ => None,
                    });
                match (nodes::is_own(ctor, &mname), mc.args.as_slice(), before) {
                    (true, [arg], Some(before)) => {
                        let mut own = mc.clone();
                        own.args[0].value = Expr {
                            kind: ExprKind::Ternary(
                                Box::new(flag.clone()),
                                Box::new(arg.value.clone()),
                                Box::new(before),
                            ),
                            ..arg.value.clone()
                        };
                        written.push(own.clone());
                        out = wrap(out, own, m);
                        changed = true;
                    }
                    _ => kept.push(m),
                }
            }
            if kept.is_empty() {
                continue;
            }
            // The variant with the modifiers it keeps, on its parameter.
            let mut body = v.clone();
            for m in kept {
                body = wrap(body, link_call(m)?, m);
            }
            let mut closure = closure.clone();
            closure.body = vec![Stmt { kind: StmtKind::Expr(body), ..closure.body[0].clone() }];
            let mut call = call.clone();
            if call.trailing.is_some() {
                call.trailing = Some(Box::new(closure));
            } else if let Some(a) = call.args.get_mut(1) {
                a.value = Expr { kind: ExprKind::Closure(closure), ..a.value.clone() };
            }
            written.push(call.clone());
            out = wrap(out, call, link);
        }
        changed.then_some(out)
    }

    /// Whether the checker typed `e` as something other than a view (a struct, a list, a string…).
    fn is_value(&self, e: &Expr) -> bool {
        use bloom_lang::backend::Ty;
        match self.file.checked.types.get(&e.id) {
            Some(Ty::View(_)) | None => false,
            Some(
                Ty::Adt(..)
                | Ty::List(_)
                | Ty::Str
                | Ty::Int
                | Ty::Float
                | Ty::Bool
                | Ty::Map(_)
                | Ty::Dict(..)
                | Ty::Option(_),
            ) => true,
            Some(_) => false,
        }
    }

    /// Whether `base` is a view held by a value rather than drawn by a constructor or a function: a name or field of view type
    /// (a stored view, a view parameter), or the call of a function-typed value (`item.icon(selected, size)`, `row(item)` of a
    /// closure parameter).
    fn holds_view(&self, base: &Expr) -> bool {
        use bloom_lang::backend::Ty;
        let is_view = matches!(self.file.checked.types.get(&base.id), Some(Ty::View(_)));
        if !is_view {
            return false;
        }
        match &base.kind {
            ExprKind::Field(object, _) => self.is_value(object),
            // A view held by a name (a function's `view: View` parameter, a local `let`): erased, whatever it is.
            ExprKind::Name(_) => true,
            ExprKind::Call(call) => match &call.callee.kind {
                ExprKind::Field(object, _) => self.is_value(object),
                // A closure the view holds (`footer(true)` of a `footer: (Bool) -> View` prop, a row builder's parameter): not a
                // function, view or node the program declares.
                ExprKind::Name(n) => {
                    n.chars().next().is_some_and(char::is_lowercase)
                        && !self.decls.funcs.contains_key(n.as_str())
                        && !self.decls.views.contains_key(n.as_str())
                        && !nodes::is_node(n)
                        && matches!(self.file.checked.types.get(&call.callee.id), Some(Ty::Fn(_)))
                }
                _ => false,
            },
            _ => false,
        }
    }

    // A pinch with a starting point uses a single recognizer. Independent SwiftUI
    // gestures could deliver the first update before the app learned the midpoint.
    fn pinch_handler(
        &mut self,
        mods: &[(&Ident, &Call, Span)],
        name: &str,
        call: &Call,
        indent: usize,
    ) -> Option<String> {
        let pinch = |n: &str| matches!(n, "onPinchBegan" | "pinch" | "onPinchEnded");
        if !pinch(name) || !mods.iter().any(|(n, _, _)| n.name == "onPinchBegan") {
            return None;
        }
        let (_, first, _) = mods.iter().find(|(n, _, _)| pinch(&n.name))?;
        if !std::ptr::eq(*first, call) {
            return Some(String::new());
        }
        let mut args = Vec::new();
        for (modifier, label) in
            [("onPinchBegan", ""), ("pinch", "onChange: "), ("onPinchEnded", "onEnded: ")]
        {
            let Some((_, handler, span)) = mods.iter().find(|(n, _, _)| n.name == modifier) else {
                continue;
            };
            let action = match handler.trailing.as_deref() {
                Some(c) => self.closure(c, c.span.to(*span), indent),
                None => self.expr(&handler.args.last()?.value),
            };
            args.push(format!("{label}{action}"));
        }
        Some(format!("\n{}.bloomOnPinchBegan({})", pad(indent), args.join(", ")))
    }

    fn anchored_transform(
        &mut self,
        name: &str,
        call: &Call,
        anchor: Option<&Expr>,
        indent: usize,
    ) -> Option<String> {
        let origin = anchor?;
        if name == "anchor" {
            return Some(String::new());
        }
        if !matches!(name, "scale" | "rotation" | "keyframes") {
            return None;
        }
        let args = call.args.iter().map(|arg| self.expr(&arg.value)).collect::<Vec<_>>().join(", ");
        Some(format!(
            "\n{}.{}({args}, anchor: {})",
            pad(indent),
            swift_modifier(name, false),
            self.expr(origin)
        ))
    }

    fn modifier(
        &mut self,
        name: &Ident,
        call: &Call,
        span: Span,
        indent: usize,
        own: bool,
        fill_corners: Option<&str>,
    ) -> String {
        // The web's pointer buttons. A finger scrolls the row directly.
        if own && name.name == "scrollButtons" {
            return String::new();
        }
        // The document's head is the web's (`.documentTitle`, `.documentMeta`, `.documentLink`, `.documentLanguage`, `.documentStructuredData`):
        // SwiftUI has no document, so they draw nothing.
        if !own
            && matches!(
                name.name.as_str(),
                "documentTitle"
                    | "documentMeta"
                    | "documentLink"
                    | "documentLanguage"
                    | "documentStructuredData"
                    // A colour's palette solved where it was saved: iOS solves a recipe on the device, in its first frame.
                    | "colorPalette"
            )
        {
            return String::new();
        }
        // `.when(.hovered) { v in v.background(.popover) }`, `.when(isOn) { v in v.opacity(1) }`: the variant's modifiers while the
        // condition holds (BloomUI's `bloomWhen`: a breakpoint is the window's width, `.dark` the scheme, `.hovered` a pointer over the
        // view, `.disabled` the environment's; a platform is known here).
        // `.environment(storyMarks, value)`, `.environment(\.storyMarks, value)`: what `@Environment(\.storyMarks)` reads inside, an
        // app's `EnvironmentKey` (SwiftUI's own modifier, its key path).
        if name.name == "environment"
            && !own
            && let [key, value] = call.args.as_slice()
        {
            let path = match &key.value.kind {
                ExprKind::Name(n) => format!("\\.{}", kw(n)),
                _ => self.expr(&key.value),
            };
            let value = self.expr(&value.value);
            return format!("\n{}.environment({path}, {value})", pad(indent));
        }
        if name.name == "when" {
            return self.when_modifier(call, span, indent, fill_corners, own);
        }
        // `.toastHost()`: the view hosts the toasts while it is on screen, BloomUI's `bloomHostsToasts()` (the app root's own stack is
        // `bloomToastHost()`, which the app's entry draws).
        if name.name == "toastHost" && !own {
            return format!("\n{}.bloomHostsToasts()", pad(indent));
        }
        // `.bottomToolbar(mode)`: what the screen asks of the app's one bottom toolbar (a `BottomToolbarMode`: `.tabs`, `.hidden`,
        // `.overlay`, `.search(…)`, `.reply(…)`), which the stack's toolbar reads and morphs to (docs/toolbar-contract.md §10).
        if name.name == "bottomToolbar"
            && !own
            && call.trailing.is_none()
            && let [mode] = call.args.as_slice()
            && mode.label.is_none()
            && self.is_bottom_toolbar_mode(&mode.value)
        {
            return format!("\n{}.bloomBottomToolbar({})", pad(indent), self.expr(&mode.value));
        }
        if name.name == "bottomToolbar" && !own && call.args.len() < 2 {
            let bar = if let Some(content) = &call.trailing {
                self.view_closure(content, indent)
            } else if let Some(content) = call.args.first() {
                format!("{{ {} }}", self.view_arg(&content.value, indent))
            } else {
                return self.unsupported(span, "a screen bottom toolbar without content");
            };
            return format!(
                "\n{}.bloomScreenBottomToolbar(placement: .inset, keyboard: .hide) {bar}",
                pad(indent)
            );
        }
        if name.name == "bottomToolbar" && !own && call.args.len() == 2 {
            let ExprKind::Record(options) = &call.args[1].value.kind else {
                return self.unsupported(span, "computed screen bottom toolbar options");
            };
            let mut placement = ".inset".to_string();
            let mut keyboard = ".hide".to_string();
            let mut scroll_edge = String::new();
            let mut tabs = String::new();
            for option in options {
                let RecordEntry::Field { key, value } = option else {
                    return self.unsupported(span, "spread screen bottom toolbar options");
                };
                // `scope: panel` (a phone's panel is its screen) and `role: bar` (the web shell's reservation) change nothing here,
                // The background of a SwiftUI bar also extends through the home
                // indicator for either foot. Its content keeps the safe area.
                if matches!(key.name.as_str(), "scope" | "role" | "foot") {
                    continue;
                }
                // The screen's own bar takes the tabs' place; `tabs: true` keeps the tabs under it.
                if key.name == "tabs" {
                    tabs = format!(", tabs: {}", self.expr(value));
                    continue;
                }
                let (ty, fallback, slot) = match key.name.as_str() {
                    "placement" => ("BloomBottomToolbarPlacement", "inset", &mut placement),
                    "keyboard" => ("BloomBottomToolbarKeyboard", "hide", &mut keyboard),
                    "scrollEdge" => ("Tokens.ScrollEdge", "auto", &mut scroll_edge),
                    name => {
                        return self
                            .unsupported(value.span, format!("screen bottom toolbar option `{name}`"));
                    }
                };
                let choice = match crate::sheet::toolbar_choice(&key.name, value) {
                    Ok(choice) => choice,
                    Err(message) => return self.unsupported(value.span, message),
                };
                *slot = choice.render(
                    &mut |e| self.expr(e),
                    &|token| format!(".{token}"),
                    &|value| format!("({ty}(rawValue: {value}) ?? .{fallback})"),
                    false,
                );
            }
            if !scroll_edge.is_empty() {
                scroll_edge = format!(", scrollEdge: {scroll_edge}");
            }
            let bottom_toolbar = self.view_arg(&call.args[0].value, indent + 1);
            return format!(
                "\n{}.bloomScreenBottomToolbar(placement: {placement}, keyboard: {keyboard}{scroll_edge}{tabs}) {{\n{}{bottom_toolbar}\n{}}}",
                pad(indent),
                pad(indent + 1),
                pad(indent)
            );
        }
        if name.name == "sheet" && call.args.first().is_some_and(|arg| arg.label.is_none()) {
            return self.sheet_presentation(call, span, indent);
        }
        // Bloom accepts a record or named arguments in any order. Swift needs declaration order.
        if !own && name.name == "accessibilityState" {
            let mut fields = Vec::new();
            for arg in &call.args {
                if let Some(key) = &arg.label {
                    fields.push((key, &arg.value));
                } else if let ExprKind::Record(entries) = &arg.value.kind {
                    for entry in entries {
                        match entry {
                            RecordEntry::Field { key, value } => fields.push((key, value)),
                            RecordEntry::Spread(value) => {
                                return self.unsupported(value.span, "a spread accessibility state");
                            }
                        }
                    }
                } else {
                    return self.unsupported(arg.value.span, "a dynamic accessibility state");
                }
            }
            let keys = ["selected", "checked", "busy", "expanded", "disabled", "current"];
            fields.sort_by_key(|(key, _)| keys.iter().position(|k| *k == key.name));
            let args = fields
                .into_iter()
                .map(|(key, value)| format!("{}: {}", key.name, self.expr(value)))
                .collect::<Vec<_>>();
            return format!("\n{}.bloomAccessibilityState({})", pad(indent), args.join(", "));
        }
        // `.labels({ play: "Reproducir", … })`: a node's own wording, its fields as the node's labelled arguments
        // (`.labels(play: "Reproducir")`; a word left out keeps the node's own).
        if name.name == "labels"
            && own
            && let [arg] = call.args.as_slice()
            && let ExprKind::Record(entries) = &arg.value.kind
        {
            let mut fields = Vec::new();
            for entry in entries {
                match entry {
                    RecordEntry::Field { key, value } => {
                        fields.push(format!("{}: {}", key.name, self.expr(value)))
                    }
                    RecordEntry::Spread(value) => return self.unsupported(value.span, "a spread `.labels`"),
                }
            }
            return format!("\n{}.labels({})", pad(indent), fields.join(", "));
        }
        let mut args: Vec<String> = call
            .args
            .iter()
            .enumerate()
            .map(|(index, a)| {
                let length = if name.name == "border" && index == 1 { "borderWidth" } else { &name.name };
                // A conditional toolbar slot is a ViewBuilder: a missing branch draws no control.
                let value = if matches!(name.name.as_str(), "toolbarLeading" | "toolbar" | "action")
                    && matches!(a.value.kind, ExprKind::If(_) | ExprKind::Match(_))
                {
                    let body = self.view_stmt(&a.value, indent + 1);
                    format!("Group {{\n{body}{}}}", pad(indent))
                } else if (name.name == "frame"
                    || (matches!(name.name.as_str(), "padding" | "margin") && index + 1 == call.args.len()))
                    && let ExprKind::Ternary(cond, yes, no) = &a.value.kind
                    && (is_token_arg(yes) || is_token_arg(no))
                {
                    // Both branches must be the same Swift type. A point value may come
                    // from a custom scale as well as from a layout measurement.
                    let branch = |em: &mut Self, e: &Expr| {
                        if matches!(
                            em.file.checked.types.get(&e.id),
                            Some(bloom_lang::backend::Ty::Float | bloom_lang::backend::Ty::Int)
                        ) && !is_token_arg(e)
                        {
                            format!("Tokens.Length(points: {})", em.expr(e))
                        } else if matches!(
                            em.file.checked.types.get(&e.id),
                            Some(bloom_lang::backend::Ty::Foreign(_))
                        ) && !is_token_arg(e)
                        {
                            // A defineTokens entry is opaque to the checker. Swift knows
                            // whether its scale stores points or a proportional length.
                            format!("Tokens.Length(resolving: {})", em.expr(e))
                        } else {
                            numeric_modifier_arg(length, e).unwrap_or_else(|| em.expr(e))
                        }
                    };
                    let (c, y, n) = (self.expr(cond), branch(self, yes), branch(self, no));
                    format!("{c} ? {y} : {n}")
                } else if matches!(name.name.as_str(), "task" | "onChange")
                    && let ExprKind::Tuple(items, _) = &a.value.kind
                {
                    // `.task(id: (locale, attempt))`: a tuple is no `Equatable` in Swift; its values are compared one by one
                    // (`BloomKey`), as Bloom compares the tuple.
                    let items: Vec<String> = items.iter().map(|i| self.expr(i)).collect();
                    format!("BloomKey({})", items.join(", "))
                } else {
                    self.options_at = Some(a.value.span);
                    numeric_modifier_arg(length, &a.value).unwrap_or_else(|| self.view_arg(&a.value, indent))
                };
                match &a.label {
                    Some(l) => format!("{}: {value}", label(&l.name)),
                    None => value,
                }
            })
            .collect();
        // Pass the same outline into a conditional fill or focus ring (`.when`), too.
        if let Some(corners) = fill_corners
            && !own
            && call.trailing.is_none()
            && (name.name == "ring" || (name.name == "background" && args.len() == 1))
        {
            args.push(format!("corners: [{corners}]"));
        }
        // A Bloom frame can set fixed and flexible dimensions together. SwiftUI has
        // separate overloads for these. Keep the full-width layout value on the outer view.
        if name.name == "frame" {
            let (fixed, bounds): (Vec<_>, Vec<_>) = call.args.iter().zip(&args).partition(|(a, _)| {
                a.label.as_ref().is_some_and(|l| matches!(l.name.as_str(), "width" | "height"))
            });
            if !fixed.is_empty() && !bounds.is_empty() {
                let group = |values: Vec<(&Arg, &String)>| {
                    values.into_iter().map(|(_, value)| value.as_str()).collect::<Vec<_>>().join(", ")
                };
                let prefix = pad(indent);
                return format!(
                    "\n{prefix}.bloomFrame({})\n{prefix}.bloomFrame({})",
                    group(bounds),
                    group(fixed)
                );
            }
        }
        if name.name == "role" {
            let [arg] = call.args.as_slice() else {
                return self.unsupported(span, "a role without a value");
            };
            let role = match &arg.value.kind {
                ExprKind::ImplicitMember(role) => role.name.as_str(),
                ExprKind::Str { parts, .. } => match parts.as_slice() {
                    [StrPart::Text(role)] => role,
                    _ => return format!("\n{}.bloomRole({})", pad(indent), self.expr(&arg.value)),
                },
                // A role chosen as the view draws (`.role(row.openable ? .button : .none)`): the runtime's table.
                _ => return format!("\n{}.bloomRole({})", pad(indent), self.role_text(&arg.value)),
            };
            let modifier = match role {
                // Traits and labels applied to a SwiftUI container propagate to each child.
                // An interactive Bloom role instead describes a single activation target.
                "button" => "accessibilityElement(children: .combine).accessibilityAddTraits(.isButton)",
                "imagebutton" => {
                    "accessibilityElement(children: .combine).accessibilityAddTraits([.isImage, .isButton])"
                }
                "link" => "accessibilityElement(children: .combine).accessibilityAddTraits(.isLink)",
                "header" => "accessibilityAddTraits(.isHeader)",
                "image" => "accessibilityAddTraits(.isImage)",
                "text" => "accessibilityAddTraits(.isStaticText)",
                "summary" => "accessibilityAddTraits(.isSummaryElement)",
                "list" | "listbox" | "radiogroup" | "region" | "navigation" | "group" | "menu" => {
                    "accessibilityElement(children: .contain)"
                }
                // VoiceOver has no alert, tab, radio or option of its own (`BloomRole` in the runtime says the same):
                // an alert is read as one element, a tab, radio, option or menu item is a button whose selection is
                // its state's, a checkbox or switch a toggle, a tab list a tab bar, a progress bar a value that changes.
                "alert" => "accessibilityElement(children: .combine)",
                "tab" | "radio" | "option" | "menuitem" => {
                    "accessibilityElement(children: .combine).accessibilityAddTraits(.isButton)"
                }
                "checkbox" | "switch" => {
                    "accessibilityElement(children: .combine).accessibilityAddTraits(.isToggle)"
                }
                "tablist" => "accessibilityElement(children: .contain).accessibilityAddTraits(.isTabBar)",
                "progressbar" => {
                    "accessibilityElement(children: .combine).accessibilityAddTraits(.updatesFrequently)"
                }
                "none" => return String::new(),
                _ => return self.unsupported(span, format!("the '{role}' accessibility role")),
            };
            return format!("\n{}.{modifier}", pad(indent));
        }
        let trailing = match call.trailing.as_deref() {
            Some(c)
                if matches!(
                    name.name.as_str(),
                    "overlay"
                        | "background"
                        | "trailing"
                        | "leadingView"
                        | "safeAreaInset"
                        | "toolbar"
                        | "toolbarLeading"
                        | "titleVisual"
                        | "accessory"
                        | "sheet"
                        | "contextMenu"
                ) =>
            {
                format!(" {}", self.view_closure(c, indent))
            }
            // A view's task runs on the main actor, as the view's code does (SwiftUI's `.task`
            // closure is `@isolated(any)`: written `@MainActor`, whatever the SDK infers).
            Some(c) if name.name == "task" => {
                let was = std::mem::replace(&mut self.in_task, true);
                let text = main_actor(&self.closure(c, c.span.to(span), indent));
                self.in_task = was;
                format!(" {text}")
            }
            // `.onPress { await load() }`: a press runs its work as a task of the view's (the main actor's), as Android launches it.
            Some(c)
                if matches!(name.name.as_str(), "onPress" | "onLongPress")
                    && super::expr::block_awaits(&c.body) =>
            {
                let was = std::mem::replace(&mut self.in_task, true);
                let body = self.block(&c.body, indent + 2, Mode::Unit);
                self.in_task = was;
                format!(
                    " {{\n{p1}Task {{ @MainActor in\n{body}{p1}}}\n{p0}}}",
                    p1 = pad(indent + 1),
                    p0 = pad(indent)
                )
            }
            Some(c) => format!(" {}", self.closure(c, c.span.to(span), indent)),
            None => String::new(),
        };
        let parens = if args.is_empty() && call.trailing.is_some() && !call.parens {
            String::new()
        } else {
            format!("({})", args.join(", "))
        };
        format!("\n{}.{}{parens}{trailing}", pad(indent), swift_modifier(&name.name, own))
    }

    /// Whether `e` is the standard library's `BottomToolbarMode` (`.bottomToolbar(mode)`, not a screen's own bar).
    fn is_bottom_toolbar_mode(&self, e: &Expr) -> bool {
        let Some(bloom_lang::backend::Ty::Adt(def, _)) = self.file.checked.types.get(&e.id) else {
            return false;
        };
        self.file.checked.defs.get(*def).is_some_and(|d| {
            d.name == "BottomToolbarMode"
                && matches!(&d.origin, bloom_lang::backend::Origin::Bloom { specifier }
                    if bloom_lang::stdlib::contains(std::path::Path::new(specifier)))
        })
    }

    fn when_modifier(
        &mut self,
        call: &Call,
        span: Span,
        indent: usize,
        fill_corners: Option<&str>,
        own: bool,
    ) -> String {
        let Some(first) = call.args.first() else {
            return self.unsupported(span, "a `.when` without its condition");
        };
        let token = match &first.value.kind {
            ExprKind::ImplicitMember(n) => Some(n.name.clone()),
            ExprKind::Str { parts, .. } => match parts.as_slice() {
                [StrPart::Text(t)] => Some(t.clone()),
                _ => None,
            },
            _ => None,
        };
        let condition = match token.as_deref() {
            Some("sm") => "Viewport.shared.fits(640)".to_string(),
            Some("md") => "Viewport.shared.fits(768)".to_string(),
            Some("lg") => "Viewport.shared.fits(1024)".to_string(),
            Some("xl") => "Viewport.shared.fits(1280)".to_string(),
            Some("2xl" | "xxl") => "Viewport.shared.fits(1536)".to_string(),
            Some("web" | "android") => "false".to_string(),
            Some("native" | "ios") => "true".to_string(),
            Some(state @ ("dark" | "light" | "hovered" | "focused" | "pressed" | "disabled")) => {
                format!("BloomWhen.{state}")
            }
            Some(other) => return self.unsupported(span, format!("`.when(.{other})`")),
            None => self.expr(&first.value),
        };
        let Some(variant) =
            call.trailing.as_deref().or_else(|| match call.args.get(1).map(|a| &a.value.kind) {
                Some(ExprKind::Closure(c)) => Some(c),
                _ => None,
            })
        else {
            return self.unsupported(span, "a `.when` without its variant");
        };
        let ([param], [Stmt { kind: StmtKind::Expr(body), .. }]) =
            (variant.params.as_slice(), variant.body.as_slice())
        else {
            return self.unsupported(span, "a `.when` whose variant is not one chain on its parameter");
        };
        let p = kw(&param.name.name);
        // The variant's chain on its parameter, innermost first.
        let mut mods = Vec::new();
        let mut at = body;
        while let ExprKind::Call(c) = &at.kind
            && let ExprKind::Field(inner, m) = &c.callee.kind
        {
            mods.push((m, c, at.span));
            at = inner;
        }
        if !matches!(&at.kind, ExprKind::Name(n) if *n == param.name.name) {
            return self.unsupported(span, "a `.when` whose variant is not one chain on its parameter");
        }
        mods.reverse();
        let mut chain = String::new();
        for (m, c, s) in mods {
            chain.push_str(&self.modifier(m, c, s, indent + 1, own, fill_corners));
        }
        let method =
            if own && !condition.starts_with("BloomWhen.") { "bloomConfigured" } else { "bloomWhen" };
        format!("\n{}.{method}({condition}) {{ {p} in {p}{chain} }}", pad(indent))
    }

    /// The positional Bloom presentation drives a single native sheet. Its closure builds
    /// the content each time SwiftUI needs it, and only a user dismissal writes to the owner.
    fn sheet_presentation(&mut self, call: &Call, span: Span, indent: usize) -> String {
        let sheet = match crate::sheet::Presentation::parse(call) {
            Ok(sheet) => sheet,
            Err(reason) => return self.unsupported(span, reason),
        };
        let level = pad(indent);
        let inner = pad(indent + 1);
        let is_open = self.expr(sheet.open);
        let binding = if let Some(handler) = sheet.on_dismiss {
            let body = match &handler.kind {
                ExprKind::Closure(c) => self.block(&c.body, indent + 1, Mode::Unit),
                _ => format!("{inner}({})()\n", self.expr(handler)),
            };
            format!(
                "Binding(get: {{ {is_open} }}, set: {{\n{inner}guard !$0 else {{ return }}\n{body}{level}}})"
            )
        } else if let ExprKind::Name(name) = &sheet.open.kind
            && let Some(bloom_lang::backend::NameRes::Local(id)) = self.file.checked.names.get(&sheet.open.id)
            && matches!(
                self.file.checked.locals[*id].kind,
                bloom_lang::backend::LocalKind::State | bloom_lang::backend::LocalKind::Bound
            )
        {
            format!("${name}")
        } else {
            format!("Binding(get: {{ {is_open} }}, set: {{ _ in }})")
        };
        let detached = match sheet.detached {
            None => "false".into(),
            Some(None) => "true".into(),
            Some(Some(value)) => self.expr(value),
        };
        // A token each modifier took, as written or chosen by a condition (`.sizing(creating ? .fill : .content)`).
        let material = match &sheet.material {
            Some(m) => m.render(&mut |c| self.expr(c), &|t| format!(".{t}"), &|v| v, false),
            None => ".surface".into(),
        };
        let indicator = |t: &str| format!("Tokens.DragIndicator.{t}");
        let show_drag_indicator =
            sheet.drag_indicator.is_not("hidden", &mut |c| self.expr(c), &indicator, false);
        let handle_only = if sheet.drag_indicator.always("handleOnly") == Some(false) {
            String::new()
        } else {
            let only = sheet.drag_indicator.is("handleOnly", &mut |c| self.expr(c), &indicator, false);
            format!(", handleOnly: {only}")
        };
        let label = sheet.label.map(|value| self.expr(value)).unwrap_or_else(|| "nil".into());
        let mut glass = String::new();
        let radius = sheet.corner_radius.map(|v| format!(", radius: {}", self.expr(v))).unwrap_or_default();
        if let Some((id, namespace)) = sheet.glass_id {
            let _ = write!(
                glass,
                ", glassIdentity: BloomSheetGlassIdentity({}, in: {})",
                self.expr(id),
                self.expr(namespace)
            );
        }
        if let Some(transition) = &sheet.glass_transition {
            let transition = transition.render(&mut |c| self.expr(c), &|t| format!(".{t}"), &|v| v, false);
            let _ = write!(glass, ", glassTransition: {transition}");
        }
        // `BottomSheet { … }.onDismissed { … }`: once the sheet has gone, its exit finished. The runtime's last parameter, written last.
        let mut dismissed = String::new();
        if let Some(call) = sheet.on_dismissed {
            let body = match (call.trailing.as_deref(), call.args.first().map(|a| &a.value)) {
                (Some(c), _) => self.block(&c.body, indent + 1, Mode::Unit),
                (None, Some(Expr { kind: ExprKind::Closure(c), .. })) => {
                    self.block(&c.body, indent + 1, Mode::Unit)
                }
                (None, Some(action)) => format!("{inner}({})()\n", self.expr(action)),
                (None, None) => return self.unsupported(span, "`.onDismissed` with no action"),
            };
            let _ = write!(dismissed, ", onDismissed: {{\n{body}{level}}}");
        }
        // `.sizing(.fullScreen)`: the window, edge to edge (SwiftUI's full-screen cover).
        if sheet.sizing.always("fullScreen") != Some(false) {
            let full = sheet.sizing.is(
                "fullScreen",
                &mut |c| self.expr(c),
                &|t| format!("Tokens.SheetSizing.{t}"),
                false,
            );
            let _ = write!(glass, ", fullScreen: {full}");
        }
        // `.presentationDetents([.medium, .fraction(0.3)], selection: $detent)`: SwiftUI's own sheet resting at them, the standard
        // library's `PresentationDetent`s (Swift's `BloomPresentationDetent`) as written, the selection their binding.
        if !sheet.detents.is_empty() {
            let detents: Vec<String> = sheet
                .detents
                .iter()
                .map(|d| match d {
                    crate::sheet::Detent::Medium => ".medium".to_string(),
                    crate::sheet::Detent::Large => ".large".to_string(),
                    crate::sheet::Detent::Fraction(x) => format!(".fraction({})", self.expr(x)),
                    crate::sheet::Detent::Height(x) => format!(".height({})", self.expr(x)),
                    crate::sheet::Detent::Value(x) => self.expr(x),
                })
                .collect();
            let _ = write!(glass, ", detents: [{}]", detents.join(", "));
        } else if let Some(list) = sheet.detents_value {
            let _ = write!(glass, ", detents: {}", self.expr(list));
        } else if sheet.sizing.always("fill") != Some(false) {
            // `.sizing(.fill)`: the card as tall as its room (a conversation's screen), SwiftUI's sheet at its large detent.
            let fill =
                sheet.sizing.is("fill", &mut |c| self.expr(c), &|t| format!("Tokens.SheetSizing.{t}"), false);
            let _ = write!(glass, ", detents: ({fill}) ? [.large] : []");
        }
        if (!sheet.detents.is_empty() || sheet.detents_value.is_some())
            && let Some(selection) = sheet.detent_selection
        {
            let _ = write!(glass, ", detentSelection: {}", self.expr(selection));
        }
        if let Some(bleed) = sheet.bleed {
            let value = bleed.map(|v| self.expr(v)).unwrap_or_else(|| "true".into());
            let _ = write!(glass, ", bleed: {value}");
        }
        if let Some(scrollable) = sheet.scrollable {
            let value = scrollable.map(|v| self.expr(v)).unwrap_or_else(|| "true".into());
            let _ = write!(glass, ", scrollable: {value}");
        }
        if let Some(color) = sheet.background {
            let _ = write!(glass, ", background: {}", self.expr(color));
        }
        if let Some(color) = sheet.backdrop {
            let _ = write!(glass, ", backdrop: {}", self.expr(color));
        }
        if let Some(related) = sheet.related {
            let _ = write!(glass, ", related: {}", self.expr(related));
        }
        if let Some(beside) = sheet.beside {
            let _ = write!(glass, ", beside: {}", self.expr(beside));
        }
        glass.push_str(&dismissed);
        let mut body = String::new();
        for child in &sheet.views {
            let _ = writeln!(body, "{inner}{}", self.view_arg(child, indent + 1));
        }
        if let Some(block) = sheet.block {
            body.push_str(&self.view_block(block, indent + 1));
        }
        // `.id(v)`: what the sheet draws is a new view for a new `v`, as `.id` on any view. `.keyboardAvoiding(false)`: the keyboard
        // rises over the content instead of lifting it (a story editor whose card stays put), SwiftUI's keyboard safe area ignored;
        // `.keyboardAvoiding()` keeps it, the default.
        let mut around = String::new();
        if let Some(id) = sheet.id {
            let _ = write!(around, ".id({})", self.expr(id));
        }
        if let Some(avoiding) = sheet.keyboard_avoiding {
            let avoiding = avoiding.map_or_else(|| "true".to_string(), |v| self.expr(v));
            let _ = write!(
                around,
                ".ignoresSafeArea(({avoiding}) ? SafeAreaRegions() : .keyboard, edges: .bottom)"
            );
        }
        let body = if around.is_empty() {
            body
        } else {
            let lines: String = body.lines().map(|l| format!("  {l}\n")).collect();
            format!("{inner}Group {{\n{lines}{inner}}}{around}\n")
        };
        format!(
            "\n{level}.bloomDetachedSheet(isPresented: {binding}{radius}, maxWidth: BloomSheetMetrics.panelMaxWidth, material: {material}, detached: {detached}, showDragIndicator: {show_drag_indicator}{handle_only}, label: {label}{glass}) {{\n{body}{level}}}",
        )
    }

    /// A role written as an expression, as the string the runtime's `bloomRole` reads: a written role (`.button`,
    /// `"tab"`) is its name, a ternary of them each branch's.
    fn role_text(&mut self, e: &Expr) -> String {
        match &e.kind {
            ExprKind::ImplicitMember(role) => format!("{:?}", role.name),
            ExprKind::Ternary(cond, a, b) => {
                let cond = self.expr(cond);
                format!("({cond} ? {} : {})", self.role_text(a), self.role_text(b))
            }
            ExprKind::Paren(inner) => self.role_text(inner),
            _ => self.expr(e),
        }
    }

    /// An argument that may be a view (`.trailing(Toggle(…).label(t))`): drawn as one.
    /// A view chosen by a condition or a fallback, as a builder's statements: `c ? a : b` is `if c { a } else { b }`, `x ?? y` is
    /// `if let x = x { x } else { y }`, `none` draws nothing.
    fn chosen_view(&mut self, e: &Expr, indent: usize) -> String {
        match &e.kind {
            ExprKind::Paren(inner) => self.chosen_view(inner, indent),
            ExprKind::None => "EmptyView()".into(),
            ExprKind::Ternary(c, a, b) => {
                let (c, a, b) = (self.expr(c), self.chosen_view(a, indent), self.chosen_view(b, indent));
                format!("if {c} {{ {a} }} else {{ {b} }}")
            }
            ExprKind::Binary(BinaryOp::Default, x, y) => {
                let (x, y) = (self.expr(x), self.chosen_view(y, indent));
                format!("if let chosen = {x} {{ chosen }} else {{ {y} }}")
            }
            _ => self.view_arg(e, indent),
        }
    }

    /// Data supplied alongside a composer occupies its existing builder slots.
    /// Keep the host's own preview when there are no files, and pass the original
    /// suggestion back to the handler so application fields survive selection.
    fn composer_argument(&mut self, label: &str, value: String, options: &[(&str, &Expr)]) -> String {
        let find = |name| options.iter().find_map(|&(key, e)| (key == name).then_some(e));
        let callback = |this: &mut Self, key, label: &str| {
            find(key).map(|e| format!(", {label}: {}", this.arg_value(e))).unwrap_or_default()
        };
        match label {
            "hasAttachments" if let Some(files) = find("attachments") => {
                let held = format!("!{}.isEmpty", self.postfix_base(files));
                if find("hasAttachments").is_some() { format!("{held} || ({value})") } else { held }
            }
            "above" if let Some(files) = find("attachments") => {
                let remove = callback(self, "onRemoveAttachment", "onRemove");
                // Generate key paths for the app's row. A file need not have an image source.
                use bloom_lang::backend::Ty;
                let image = match self.file.checked.types.get(&files.id) {
                    Some(Ty::List(element)) if let Ty::Adt(id, _) = element.as_ref() => self
                        .file
                        .checked
                        .defs
                        .get(*id)
                        .and_then(|d| self.decls.structs.get(&d.name))
                        .is_some_and(|fields| fields.iter().any(|f| f.name == "src")),
                    _ => false,
                };
                let source = if image { ", source: { $0.src }" } else { "" };
                let files = self.expr(files);
                format!(
                    r"{{ ComposerTiles({files}{remove}, id: \.id, name: \.name{source}, preview: {value}) }}"
                )
            }
            "outside" if let Some(rows) = find("suggestions") => {
                let select = callback(self, "onSelectSuggestion", "onSelect");
                let rows = self.expr(rows);
                format!("{{ ComposerSuggestionRows({rows}{select}) }}")
            }
            "recordingRow" if let Some(on) = find("recording") => {
                let active = self.expr(on);
                let levels = find("levels").map_or_else(|| "[]".into(), |e| self.expr(e));
                let cancel = callback(self, "onCancelRecording", "onCancel");
                let stop = callback(self, "onStopRecording", "onStop");
                let send = callback(self, "onSendRecording", "onSend");
                format!("{{ ({active}) ? ComposerRecordingRow(levels: {levels}{cancel}{stop}{send}) : nil }}")
            }
            _ => value,
        }
    }

    fn view_arg(&mut self, e: &Expr, indent: usize) -> String {
        let chain = self.view_chain(e);
        // A view a value holds or makes, passed to a node (`Button(mode.icon("17"))`): erased, as where it is drawn.
        if self.holds_view(chain.base) {
            return self.view_expr(e, indent + 1);
        }
        let chain = unwind(e);
        match constructor(chain.base) {
            Some(c) if nodes::is_node(c) || self.decls.views.contains_key(c) => self.view_expr(e, indent + 1),
            _ => match &e.kind {
                ExprKind::Closure(c) => self.closure(c, e.span, indent + 1),
                _ => self.expr(e),
            },
        }
    }

    fn view_base(
        &mut self,
        base: &Expr,
        ctor: Option<&str>,
        indent: usize,
        options: &[(&str, &Expr)],
    ) -> String {
        let ExprKind::Call(call) = &base.kind else { return self.expr(base) };
        let Some(name) = ctor else { return self.expr(base) };
        // These product controls are hosted by Bloom on React. Forwarding their names
        // as Swift initializers would report success and leave the linker an unknown view.
        if matches!(name, "Composer" | "ChatComposer" | "ComposerPill" | "ComposerPanel")
            && !self.decls.views.contains_key(name)
            && !self.program_witnesses.is_some_and(|w| w.public_types.contains(name))
        {
            return self.unsupported(base.span, format!("the `{name}` node"));
        }
        if name == "MessageContextMenu" && !self.decls.views.contains_key(name) {
            return self.message_menu(call, base.span, indent);
        }
        if name == "AiChatShell" && !self.decls.views.contains_key(name) {
            return self.chat_shell(call, base.span, indent);
        }
        // `ForEach(keys) { key in … }` over values that need not be `Identifiable` (an enum's cases): keyed as a `for`
        // in a builder is, by the row's `.id(…)` when it has one, else by position.
        if name == "ForEach"
            && !self.decls.views.contains_key(name)
            && let [items] = call.args.as_slice()
            && items.label.is_none()
            && let Some(rows) = call.trailing.as_deref()
            && rows.params.len() == 1
        {
            let p = pad(indent);
            let iter = self.postfix_base(&items.value);
            let row = kw(&rows.params[0].name.name);
            let body = self.view_block(&rows.body, indent + 1);
            return match rows_identity(&rows.body, &rows.params[0].name.name) {
                Some(field) => format!("ForEach({iter}, id: \\.{field}) {{ {row} in\n{body}{p}}}"),
                None => {
                    format!("ForEach(Array({iter}.enumerated()), id: \\.offset) {{ _, {row} in\n{body}{p}}}")
                }
            };
        }
        if name == "Menu" {
            let Some((trigger, rows)) = call.args.split_first() else {
                return self.unsupported(base.span, "a menu without its trigger");
            };
            let trigger = self.view_arg(&trigger.value, indent);
            let mut contents = String::new();
            for row in rows {
                let _ = writeln!(contents, "{}{}", pad(indent + 1), self.view_arg(&row.value, indent + 1));
            }
            if let Some(rows) = &call.trailing {
                contents.push_str(&self.view_block(&rows.body, indent + 1));
            }
            return format!("BloomPlatformMenu({trigger}) {{\n{contents}{}}}", pad(indent));
        }
        if name == "FAB" {
            // The leading glyph stays when an extended FAB collapses; the rest is its label.
            let mut arguments = call.args.iter();
            let leading = arguments
                .next()
                .map(|a| self.view_arg(&a.value, indent + 1))
                .unwrap_or_else(|| "EmptyView()".to_string());
            let mut contents = String::new();
            for child in arguments {
                let _ = writeln!(contents, "{}{}", pad(indent + 1), self.view_arg(&child.value, indent + 1));
            }
            if let Some(children) = &call.trailing {
                contents.push_str(&self.view_block(&children.body, indent + 1));
            }
            if contents.is_empty() {
                return format!("BloomUI.FAB({leading})");
            }
            return format!("BloomUI.FAB({leading}) {{\n{contents}{}}}", pad(indent));
        }
        if matches!(name, "BottomToolbar" | "ToolbarGroup") {
            let mut contents = String::new();
            for child in &call.args {
                let _ = writeln!(contents, "{}{}", pad(indent + 1), self.view_arg(&child.value, indent + 1));
            }
            if let Some(children) = &call.trailing {
                contents.push_str(&self.view_block(&children.body, indent + 1));
            }
            return format!("BloomUI.{name} {{\n{contents}{}}}", pad(indent));
        }
        // `ActivityHeatmap(days)`: the standard library's `ActivityHeatmapDay`s as they are, an app's own days (structs with a
        // `date` and a `count`) made into them, as Kotlin's backend does (BloomUI's `ActivityHeatmap` takes the typed days).
        if name == "ActivityHeatmap"
            && !self.decls.views.contains_key(name)
            && let [days] = call.args.as_slice()
            && days.label.is_none()
        {
            use bloom_lang::backend::Ty;
            let list = self.expr(&days.value);
            let own = match self.file.checked.types.get(&days.value.id) {
                Some(Ty::List(inner)) => !matches!(inner.as_ref(), Ty::Adt(id, _)
                    if self.file.checked.defs.get(*id).is_some_and(|d| d.name == "ActivityHeatmapDay")),
                _ => false,
            };
            return if own {
                format!(
                    "ActivityHeatmap({list}.map {{ ActivityHeatmapDay(date: $0.date, count: Int($0.count)) }})"
                )
            } else {
                format!("ActivityHeatmap({list})")
            };
        }
        if name == "PowerSelector" {
            let labels = ["level", "labels", "title", "onCommit"];
            let args = call
                .args
                .iter()
                .zip(labels)
                .map(|(arg, label)| format!("{label}: {}", self.expr(&arg.value)))
                .collect::<Vec<_>>();
            return format!("PortablePowerSelector({})", args.join(", "));
        }
        // `Avatar(url, { name: n, initials: i })`: the fallback disc's name and initials, the runtime's own parameters.
        if name == "Avatar"
            && !self.decls.views.contains_key(name)
            && let [source, options] = call.args.as_slice()
            && source.label.is_none()
            && options.label.is_none()
            && let ExprKind::Record(entries) = &options.value.kind
        {
            let (mut person, mut initials) = (None, None);
            for entry in entries {
                match entry {
                    RecordEntry::Field { key, value } if key.name == "name" => {
                        person = Some(self.expr(value))
                    }
                    RecordEntry::Field { key, value } if key.name == "initials" => {
                        initials = Some(self.expr(value))
                    }
                    RecordEntry::Field { key, .. } => {
                        return self.unsupported(key.span, format!("the avatar option `{}`", key.name));
                    }
                    RecordEntry::Spread(value) => {
                        return self.unsupported(value.span, "a spread avatar option");
                    }
                }
            }
            let source = self.expr(&source.value);
            let person = person.unwrap_or_else(|| "nil".into());
            let initials = initials.map(|i| format!(", initials: {i}")).unwrap_or_default();
            return format!("Avatar({source}, {person}{initials})");
        }
        if name == "Item" {
            return format!("BloomMenuItem({})", self.args(call));
        }
        if name == "Spacer" && call.args.is_empty() && call.trailing.is_none() {
            return "Spacer(minLength: 0).bloomGrow()".into();
        }
        let builder = match name {
            // `Button("Open") { … }` is an action; `Button { Icon(…) }` draws its children.
            "Button" => call.args.iter().all(|a| a.label.as_ref().is_some_and(|l| l.name == "action")),
            other => nodes::takes_children(other) || self.view_has_children(other),
        };
        // Synthesised Swift initializers place their @ViewBuilder slots after the ordinary
        // props. Move only the slot closures; the remaining arguments keep evaluation order.
        // The runtime's own views built from Bloom (`PortableComposer.generated.swift`) have their slots too.
        let runtime_slots: Option<Vec<String>> = match name {
            "PortableComposer" if !self.program_witnesses_slots(name) => Some(
                [
                    "leading",
                    "modeControl",
                    "compactModeControl",
                    "trailing",
                    "emptyAction",
                    "above",
                    "outside",
                    "recordingRow",
                ]
                .iter()
                .map(|s| s.to_string())
                .collect(),
            ),
            _ => None,
        };
        let inputs = self.view_inputs(name);
        let slots = inputs.map(|v| &v.builders).filter(|slots| !slots.is_empty()).or(runtime_slots.as_ref());
        let mut arguments: Vec<_> = call.args.iter().collect();
        // Labelled arguments in the order the view declares its props (Bloom takes them in any order, Swift in this one).
        if let Some(bloom_lang::backend::CallRes::Bloom { order, rest }) =
            self.file.checked.calls.get(&base.id)
            && rest.is_empty()
            && order.iter().flatten().count() == call.args.len()
            && call.args.iter().all(|a| a.label.is_some())
        {
            arguments = order.iter().flatten().filter_map(|i| call.args.get(*i)).collect();
        } else if let Some(props) = self.decls.views.get(name)
            // Every label one of its props (two modules' views may share a name: another's props are not this one's).
            && call.args.iter().all(|a| a.label.as_ref().is_some_and(|l| props.iter().any(|p| p.name == l.name)))
        {
            let at = |a: &&Arg| {
                props
                    .iter()
                    .position(|p| a.label.as_ref().is_some_and(|l| l.name == p.name))
                    .unwrap_or(usize::MAX)
            };
            arguments.sort_by_key(at);
        }
        if let Some(slots) = slots {
            arguments.sort_by_key(|a| {
                a.label
                    .as_ref()
                    .and_then(|label| slots.iter().position(|slot| slot == &label.name))
                    .map(|i| i + 1)
                    .unwrap_or(0)
            });
        }
        // Bloom's trailing view supplies content, even when other named builders
        // follow it in Swift's synthesised init. Swift would bind it to the last
        // slot. Pass it in place ahead of any such builders.
        let content_at = slots.and_then(|slots| {
            let content = slots.iter().position(|name| name == "content")?;
            let later = &slots[content + 1..];
            arguments.iter().position(|a| a.label.as_ref().is_some_and(|l| later.contains(&l.name)))
        });
        let mut args: Vec<String> = arguments
            .into_iter()
            .map(|a| {
                let value = match &a.value.kind {
                    // A picker can show its placeholder before the first choice while
                    // its callback only accepts an actual option, never nil.
                    ExprKind::Call(binding)
                        if name == "Picker"
                            && matches!(&binding.callee.kind, ExprKind::Name(n) if n == "Binding")
                            && binding.args.iter().any(|arg| {
                                arg.label.as_ref().is_some_and(|l| l.name == "get")
                                    && self.type_at(arg.value.span).is_some_and(|t| t.ends_with('?'))
                            }) => {
                        let get = binding.args.iter().find(|arg| arg.label.as_ref().is_some_and(|l| l.name == "get"));
                        let set = binding.args.iter().find(|arg| arg.label.as_ref().is_some_and(|l| l.name == "set"));
                        if let (Some(get), Some(set)) = (get, set) {
                            let value = self.arg_value(&get.value);
                            let change = self.arg_value(&set.value);
                            format!("BloomUI.bloomPickerBinding(get: {{ {value} }}, set: {change})")
                        } else {
                            self.expr(&a.value)
                        }
                    }
                    // An optional function cannot take @ViewBuilder. Its literal must still return one
                    // view when it draws several menu rows, including conditional rows.
                    ExprKind::Closure(c) if c.params.is_empty() && inputs.is_some_and(|v| {
                        a.label.as_ref().is_some_and(|l| v.factories.contains(&l.name))
                    }) => {
                        let body = self.view_block(&c.body, indent + 2);
                        format!("{{\n{}Group {{\n{body}{}}}\n{}}}", pad(indent+1),pad(indent+1),pad(indent))
                    }
                    // `VirtualList(posts, { row in PostRow(…) })`: a row builder.
                    ExprKind::Closure(c)
                        if matches!(name, "VirtualList" | "List" | "ForEach" | "NavigationStack")
                            // An optional view builder is a regular function parameter. Its
                            // literal still draws a view, but forwarding its value must not
                            // wrap that function in AnyView or reorder the argument.
                            || matches!(self.file.checked.types.get(&a.value.id),
                                Some(bloom_lang::backend::Ty::Fn(f)) if matches!(f.ret, bloom_lang::backend::Ty::View(_)))
                            || a.label
                                .as_ref()
                                .is_some_and(|l| slots.is_some_and(|v| v.contains(&l.name))) =>
                    {
                        self.view_closure(c, indent)
                    }
                    // A view passed to a slot of a view's synthesised `init` (`emptyAction: emptyAction`, a view-typed
                    // prop of the caller) is the slot's `@ViewBuilder` closure's content, never the view itself: Swift
                    // finds no overload for a value where the closure goes.
                    // A builder the caller holds (`content: content` of its own `content: () -> View` prop) is passed as it is.
                    _ if a.label.as_ref().is_some_and(|l| slots.is_some_and(|v| v.contains(&l.name)))
                        && matches!(
                            self.file.checked.types.get(&a.value.id),
                            Some(bloom_lang::backend::Ty::Fn(_))
                        ) =>
                    {
                        // Only the view's own builder props are generic (`() -> Content`); any other builder (an optional
                        // prop unwrapped, `if let actions = actions`) is `() -> any View`, which no slot's type parameter
                        // takes ("type 'any View' cannot conform to 'View'"): it is erased.
                        let generic = matches!(&a.value.kind, ExprKind::Name(n)
                            if self.view_builders.iter().any(|(name, _, _)| name == n));
                        // The builder's parameters are handed on (`item: item` of an `(Int) -> View` prop: `{ p0 in
                        // AnyView(item(p0)) }`).
                        let arity = match self.file.checked.types.get(&a.value.id) {
                            Some(bloom_lang::backend::Ty::Fn(f)) => f.params.len(),
                            _ => 0,
                        };
                        if generic || !matches!(a.value.kind, ExprKind::Name(_)) {
                            self.expr(&a.value)
                        } else if arity == 0 {
                            format!("{{ AnyView({}()) }}", self.expr(&a.value))
                        } else {
                            let params: Vec<String> = (0..arity).map(|i| format!("p{i}")).collect();
                            format!(
                                "{{ {} in AnyView({}({})) }}",
                                params.join(", "),
                                self.expr(&a.value),
                                params.join(", ")
                            )
                        }
                    }
                    // An empty slot (`above: none`): a slot of no view, so Swift reads its type as `EmptyView`.
                    _ if a.label.as_ref().is_some_and(|l| slots.is_some_and(|v| v.contains(&l.name)))
                        && matches!(a.value.kind, ExprKind::None) =>
                    {
                        "{ Optional<EmptyView>.none }".to_string()
                    }
                    // An optional view a function makes (`storyViewerMark(viewer)`, `(any View)?`): erased where there is one.
                    _ if a.label.as_ref().is_some_and(|l| slots.is_some_and(|v| v.contains(&l.name)))
                        && matches!(a.value.kind, ExprKind::Call(_))
                        && matches!(self.file.checked.types.get(&a.value.id), Some(bloom_lang::backend::Ty::Option(inner)) if matches!(**inner, bloom_lang::backend::Ty::View(_))) =>
                    {
                        format!("{{ {}.map {{ AnyView($0) }} }}", self.expr(&a.value))
                    }
                    // A slot whose view is chosen (`footer: fullScreen ? none : (dock ?? signedOutBar)`): the choice as the slot's
                    // builder (`if … { } else if let … { }`), each branch its own view, none drawing nothing.
                    _ if a.label.as_ref().is_some_and(|l| slots.is_some_and(|v| v.contains(&l.name)))
                        && matches!(a.value.kind, ExprKind::Ternary(..) | ExprKind::Binary(BinaryOp::Default, ..)) =>
                    {
                        format!("{{ {} }}", self.chosen_view(&a.value, indent))
                    }
                    _ if a.label.as_ref().is_some_and(|l| slots.is_some_and(|v| v.contains(&l.name))) => {
                        format!("{{ {} }}", self.view_arg(&a.value, indent))
                    }
                    _ if name == "VStack" || name == "HStack" => a
                        .label
                        .as_ref()
                        .and_then(|label| numeric_modifier_arg(&label.name, &a.value))
                        .unwrap_or_else(|| self.view_arg(&a.value, indent)),
                    // A function passed by name, or chosen by a ternary (`onMore: more ? loadMore : nil`): a closure.
                    ExprKind::Name(_) | ExprKind::Ternary(..) if self.fn_valued(&a.value) => self.arg_value(&a.value),
                    _ => {
                        self.options_at = Some(a.value.span);
                        self.options_node = Some(name.to_string());
                        let value = self.view_arg(&a.value, indent);
                        self.options_node = None;
                        value
                    }
                };
                match &a.label {
                    Some(l) if name == "PortableComposer" && !options.is_empty() => {
                        let value = self.composer_argument(&l.name, value, options);
                        format!("{}: {value}", label(&l.name))
                    }
                    Some(l) => format!("{}: {value}", label(&l.name)),
                    None => value,
                }
            })
            .collect();
        if name == "SettingsSelect" && args.len() == 3 {
            // Bloom choices are structural records. Pass typed key paths rather than
            // boxing every item or requiring app-owned structs to conform to a protocol.
            args.push(r"value: \.value".into());
            args.push(r"label: \.label".into());
        }
        // Bloom's `Shape` is BloomUI's `BloomShape`: SwiftUI's own `Shape` is a protocol.
        let callee = if name == "Shape" { "BloomShape".to_string() } else { self.expr(&call.callee) };
        let trailing = match call.trailing.as_deref() {
            Some(c) if builder && let Some(at) = content_at => {
                args.insert(at, format!("content: {}", self.view_closure(c, indent)));
                String::new()
            }
            Some(c) if builder => format!(" {}", self.view_closure(c, indent)),
            Some(c) => format!(" {}", self.closure(c, c.span, indent)),
            None => String::new(),
        };
        if args.is_empty() && call.trailing.is_some() && !call.parens {
            format!("{callee}{trailing}")
        } else {
            format!("{callee}({}){trailing}", args.join(", "))
        }
    }

    /// Whether a view of the program takes children (a `content` prop of a builder type).
    /// A chat shell owns views in its options. Lower those slots as views rather than
    /// materializing a dictionary that erases their modifiers and their binding.
    /// Pass records and a module's own action structs through the same
    /// boundary. The runtime must not depend on a particular chat module.
    fn message_menu(&mut self, call: &Call, span: Span, indent: usize) -> String {
        let [content, actions, options @ ..] = call.args.as_slice() else {
            return self.unsupported(span, "a message menu without content and actions");
        };
        let view = self.view_arg(&content.value, indent);
        let actions = match &actions.value.kind {
            ExprKind::List(items) if items.iter().all(|v| matches!(v.kind, ExprKind::Record(_))) => {
                let mut rows = Vec::new();
                let fields = ["label", "icon", "hidden", "destructive", "startsGroup", "onPress"];
                for item in items {
                    let ExprKind::Record(entries) = &item.kind else { unreachable!() };
                    let mut args = Vec::new();
                    for pair in entries {
                        let RecordEntry::Field { key, value } = pair else {
                            return self.unsupported(item.span, "a spread message action");
                        };
                        let Some(index) = fields.iter().position(|&f| f == key.name) else {
                            return self
                                .unsupported(value.span, format!("a message action's `{}`", key.name));
                        };
                        args.push((index, format!("{}: {}", key.name, self.expr(value))));
                    }
                    args.sort_by_key(|&(i, _)| i);
                    let row = args.into_iter().map(|(_, arg)| arg).collect::<Vec<_>>().join(", ");
                    rows.push(format!("BloomMessageAction({row})"));
                }
                format!("[{}]", rows.join(", "))
            }
            _ => {
                let items = self.expr(&actions.value);
                format!(
                    "({items}).map {{ BloomMessageAction(label: $0.label, icon: $0.icon, hidden: $0.hidden, destructive: $0.destructive, startsGroup: $0.startsGroup, onPress: $0.onPress) }}"
                )
            }
        };
        let mut args = vec![view, actions];
        if let Some(options) = options.first() {
            let ExprKind::Record(entries) = &options.value.kind else {
                return self.unsupported(options.value.span, "message menu options outside a record literal");
            };
            let mut fields = Vec::new();
            for pair in entries {
                let RecordEntry::Field { key, value } = pair else {
                    return self.unsupported(options.value.span, "spread options in a message menu");
                };
                let value = match key.name.as_str() {
                    "picker" => format!(
                        "BloomMessagePicker.from({}) {{ BloomMessagePicker(label: $0.label, icon: $0.icon, content: $0.content) }}",
                        self.expr(value)
                    ),
                    "label" | "speaker" | "reactionTint" | "mine" | "reactionLabel" | "reactions"
                    | "selected" | "selection" | "onReact" | "onOpen" => self.expr(value),
                    other => return self.unsupported(value.span, format!("message menu option `{other}`")),
                };
                fields.push(format!("$0.{} = {value}", key.name));
            }
            if !fields.is_empty() {
                args.push(format!("BloomMessageOptions {{ {} }}", fields.join("; ")));
            }
        }
        format!("MessageContextMenu({})", args.join(", "))
    }

    fn chat_shell(&mut self, call: &Call, span: Span, indent: usize) -> String {
        let [content, options] = call.args.as_slice() else {
            return self.unsupported(span, "AiChatShell needs content and named sidebar options");
        };
        let ExprKind::Record(fields) = &options.value.kind else {
            return self.unsupported(options.value.span, "computed native AiChatShell options");
        };
        let mut args = vec![self.view_arg(&content.value, indent)];
        let mut options = std::collections::BTreeMap::new();
        for field in fields {
            let RecordEntry::Field { key, value } = field else {
                return self.unsupported(span, "spread options on AiChatShell");
            };
            let argument = match key.name.as_str() {
                "sidebar" | "mobileSidebar" | "rail" => {
                    format!("{{ AnyView({}) }}", self.view_arg(value, indent))
                }
                "sidebarWidth"
                | "sidebarCollapsed"
                | "collapsedSidebarWidth"
                | "railWidth"
                | "pageMaxWidth"
                | "paneGap"
                | "plain"
                | "drawerOnly" => self.expr(value),
                "labels" => {
                    let ExprKind::Record(labels) = &value.kind else {
                        return self.unsupported(value.span, "computed native AiChatShell labels");
                    };
                    for field in labels {
                        if let RecordEntry::Field { key, value } = field
                            && key.name == "closeNavigation"
                        {
                            options.insert("closeLabel", self.expr(value));
                        }
                    }
                    continue;
                }
                name => {
                    return self.unsupported(value.span, format!("the native AiChatShell option `{name}`"));
                }
            };
            options.insert(key.name.as_str(), argument);
        }
        for key in [
            "sidebar",
            "mobileSidebar",
            "sidebarWidth",
            "sidebarCollapsed",
            "collapsedSidebarWidth",
            "closeLabel",
            "rail",
            "railWidth",
            "pageMaxWidth",
            "paneGap",
            "plain",
            "drawerOnly",
        ] {
            if let Some(value) = options.get(key) {
                args.push(format!("{key}: {value}"));
            }
        }
        format!("BloomUI.AiChatShell({})", args.join(", "))
    }

    fn view_has_children(&self, name: &str) -> bool {
        self.decls
            .views
            .get(name)
            .is_some_and(|props| props.iter().any(|p| p.name == "content" || p.name == "children"))
            || self.takes_view_children(name)
    }

    /// `{ route in switch route { … } }`: a closure that draws.
    pub(crate) fn view_closure(&mut self, c: &Closure, indent: usize) -> String {
        let params: Vec<String> = c.params.iter().map(|q| kw(&q.name.name)).collect();
        let shorthand = !c.has_in && c.params.iter().all(|q| q.name.name.starts_with('$'));
        let head =
            if params.is_empty() || shorthand { String::new() } else { format!(" {} in", params.join(", ")) };
        let body = self.view_block(&c.body, indent + 1);
        format!("{{{head}\n{body}{}}}", pad(indent))
    }
}

/// The parameter of `.bloomColorScope(…)` a colour modifier is, with its place among them: the recipe's parts and the scheme.
fn colour_param(modifier: &str) -> Option<(usize, &'static str)> {
    Some(match modifier {
        "colorPreset" => (0, "preset"),
        "seed" => (1, "seed"),
        "secondarySeed" => (2, "secondarySeed"),
        "tertiarySeed" => (3, "tertiarySeed"),
        "colorVariant" => (4, "variant"),
        "contrast" => (5, "contrast"),
        "colorScope" => (6, "scheme"),
        "imageSeed" => (7, "imageSeed"),
        _ => return None,
    })
}

/// A modifier's Swift name: SwiftUI's for an effect, `bloom<Name>` for a universal modifier
/// (kept out of SwiftUI's overloads of `padding`, `frame`, `font`…), whether or not the node
/// gives it its own meaning (then it is the node's method of that name: `GroupedSection`'s
/// `bloomTitle`), and the spec's name for a node's own modifier (its method in BloomUI).
/// Whether a field takes `.focused` as its own (the binding of its text input's focus, BloomUI's `focused(_:)` on TextField,
/// TextEditor and Search), as Android's `node_owns` does, rather than as the universal focus of any view (`bloomFocused`).
fn field_owns_focus(node: &str, name: &str) -> bool {
    name == "focused" && matches!(node, "TextField" | "TextEditor" | "Search")
}

/// A variant made entirely of a node's own methods must reach the node, not
/// an outer frame or padding. Unlike a ternary lift it needs no previous
/// value for the field: the node's own default survives the false case.
fn configures_node(ctor: &str, call: &Call) -> bool {
    let Some(variant) = call.trailing.as_deref().or_else(|| match &call.args.get(1)?.value.kind {
        ExprKind::Closure(c) => Some(c),
        _ => None,
    }) else {
        return false;
    };
    let ([param], [Stmt { kind: StmtKind::Expr(body), .. }]) =
        (variant.params.as_slice(), variant.body.as_slice())
    else {
        return false;
    };
    let chain = unwind(body);
    matches!(&chain.base.kind, ExprKind::Name(n) if *n == param.name.name)
        && !chain.mods.is_empty()
        && chain.mods.iter().all(|(m, _, _)| nodes::is_own(ctor, &m.name))
}

fn swift_modifier(name: &str, own: bool) -> String {
    if matches!(name, "id" | "accessibilityHidden") || nodes::is_effect(name) {
        return name.to_string();
    }
    let spec = nodes::spec_name(name);
    // A standalone BottomSheet carries these settings until the presenter reads it.
    // The universal source modifier would erase the node before the other settings.
    if own && matches!(name, "glassID" | "glassTransition") {
        return kw(spec);
    }
    if nodes::is_universal(name) { format!("bloom{}", crate::upper_first(spec)) } else { kw(spec) }
}

/// Point-valued tokens become native numbers. Keep arbitrary text and named scale keys
/// (including opacity "70" and "5") as strings for their component's Swift type.
fn numeric_modifier_arg(modifier: &str, e: &Expr) -> Option<String> {
    if !matches!(
        modifier,
        "font"
            | "tracking"
            | "leading"
            | "spacing"
            | "padding"
            | "margin"
            | "corner"
            | "borderWidth"
            | "frame"
            | "offset"
            | "inset"
            | "size"
            | "aspectRatio"
            | "rotation"
    ) {
        return None;
    }
    let ExprKind::Str { parts, .. } = &e.kind else { return None };
    let [StrPart::Text(text)] = parts.as_slice() else { return None };
    if modifier == "tracking" {
        let (number, unit) = text
            .strip_suffix("em")
            .map(|n| (n, "em"))
            .or_else(|| text.strip_suffix("px").map(|n| (n, "points")))?;
        let n: f64 = number.parse().ok()?;
        return n.is_finite().then(|| format!(".{unit}({n:?})"));
    }
    // `.frame(width: "55%")`, `"4/5"`: a share of the parent's room, the `Tokens.Length` the literal makes (the spec's `lengths`).
    if modifier == "frame"
        && (text.strip_suffix('%').and_then(|n| n.parse::<f64>().ok()).is_some_and(f64::is_finite)
            || text.split_once('/').is_some_and(|(a, b)| {
                a.trim().parse::<f64>().is_ok() && b.trim().parse::<f64>().is_ok_and(|b| b != 0.0)
            }))
    {
        return Some(format!("{text:?}"));
    }
    let text = if modifier == "leading" { text.strip_suffix("px")? } else { text.as_str() };
    let n: f64 = text.parse().ok()?;
    n.is_finite().then(|| format!("{n:?}"))
}

/// Key path for one explicitly keyed row, e.g. `.id(item.key)` or `.id(item)`.
fn row_identity<'a>(f: &'a ForStmt, variable: &str) -> Option<&'a str> {
    rows_identity(&f.body.stmts, variable)
}

/// The same, of a row builder's statements (`ForEach(xs) { x in Row(x).id(x.id) }`).
fn rows_identity<'a>(stmts: &'a [Stmt], variable: &str) -> Option<&'a str> {
    let [stmt] = stmts else { return None };
    let StmtKind::Expr(expr) = &stmt.kind else { return None };
    let chain = unwind(expr);
    let (_, call, _) = chain.mods.iter().rev().find(|(modifier, _, _)| modifier.name == "id")?;
    let [arg] = call.args.as_slice() else { return None };
    match &arg.value.kind {
        ExprKind::Name(n) if n == variable => Some("self"),
        ExprKind::Field(base, field) if matches!(&base.kind, ExprKind::Name(n) if n == variable) => {
            Some(field.name.as_str())
        }
        _ => None,
    }
}

/// `xs` of `xs.enumerated()`.
pub(crate) fn enumerated_base(e: &Expr) -> Option<&Expr> {
    let ExprKind::Call(call) = &e.kind else { return None };
    let ExprKind::Field(base, m) = &call.callee.kind else { return None };
    (m.name == "enumerated" && call.args.is_empty() && call.trailing.is_none()).then_some(&**base)
}

/// A closure with no parameters, isolated to the main actor (`{ @MainActor in … }`).
fn main_actor(closure: &str) -> String {
    match closure.strip_prefix('{') {
        Some(rest)
            if !rest.trim_start().starts_with('@') && !rest.lines().next().unwrap_or("").contains(" in") =>
        {
            format!("{{ @MainActor in{rest}")
        }
        _ => closure.to_string(),
    }
}

/// Whether a prop's type is a view (`View`), and whether it is optional (`View?`).
fn view_prop(t: &TypeExpr) -> Option<bool> {
    match &t.kind {
        TypeKind::Named { name, args, .. } if name.name == "View" && args.is_empty() => Some(false),
        TypeKind::Optional(inner) => view_prop(inner).filter(|o| !o).map(|_| true),
        _ => None,
    }
}

fn a_span(attr: Option<&Attr>) -> Span {
    attr.map(|a| a.span).unwrap_or_default()
}

/// A view's prop as its `init` takes it (`rest` marks a `@Binding`, set through `_name`).
fn prop(name: &Ident, ty: TypeExpr, default: Option<Expr>, binding: bool) -> Param {
    Param {
        label: None,
        name: name.clone(),
        rest: binding,
        spread: false,
        inout: false,
        whole: None,
        ty,
        default,
        span: name.span,
    }
}

fn binding_of(t: &TypeExpr) -> TypeExpr {
    TypeExpr {
        kind: TypeKind::Named {
            name: Ident { name: "Binding".into(), span: t.span },
            args: vec![t.clone()],
            split: Vec::new(),
        },
        span: Span::default(),
    }
}

/// Whether `text` names `word` as a whole identifier.
fn mentions_word(text: &str, word: &str) -> bool {
    let bytes = text.as_bytes();
    let is_ident = |b: u8| b.is_ascii_alphanumeric() || b == b'_';
    let mut from = 0;
    while let Some(at) = text[from..].find(word) {
        let start = from + at;
        let end = start + word.len();
        let before = start == 0 || !is_ident(bytes[start - 1]) && bytes[start - 1] != b'.';
        let after = end >= bytes.len() || !is_ident(bytes[end]);
        if before && after {
            return true;
        }
        from = end;
    }
    false
}

/// Whether an argument is written as a token (`.full`, `"md"`, `"55%"`), not a number.
fn is_token_arg(e: &Expr) -> bool {
    matches!(&e.kind, ExprKind::ImplicitMember(_) | ExprKind::Str { .. })
}

/// A press on a view of the app's (`.onPress`, the runtime's `BloomPressTarget`) lights it with Bloom's state layer
/// (`docs/interaction-states.mdx`) in the view's corner when it asks (`.interactionStates(true)`, a row), and `.interactionStates(…)` is
/// its own, whatever the order they are written in: both go right after the press, where the target takes them (a corner,
/// `bloomPressCorners`, as `BloomCornerLayer`s).
fn press_states(rest: &mut Vec<String>, corner_layers: &[String], indent: usize, no_layer: bool) {
    let is_press = |m: &String| {
        let m = m.trim_start();
        m.starts_with(".bloomOnPress(") || m.starts_with(".bloomOnPress {")
    };
    let Some(press) = rest.iter().position(is_press) else { return };
    // A label or another wrapper erases BloomPressTarget. Attach the double tap
    // while it can still take precedence over the same target's single press.
    let following = &mut rest[press + 1..];
    if let Some(double) = following.iter().position(|m| m.trim_start().starts_with(".bloomOnDoubleTap")) {
        following[..=double].rotate_right(1);
    }
    // SwiftUI applies an accessibility label to every child until the press
    // combines them. Name the assembled button once, after its gestures.
    if let Some(label) = rest[..press].iter().position(|m| m.trim_start().starts_with(".bloomLabel(")) {
        let spoken = rest.remove(label);
        let gestures = rest[press..]
            .iter()
            .take_while(|m| {
                let m = m.trim_start();
                m.starts_with(".bloomOnLongPress") || m.starts_with(".bloomOnDoubleTap")
            })
            .count();
        rest.insert(press + gestures, spoken);
    }
    let mut after = Vec::new();
    if let Some(at) = rest.iter().position(|m| m.trim_start().starts_with(".bloomInteractionStates(")) {
        after.push(rest.remove(at));
    }
    if no_layer {
        after.retain(|m| !m.trim_start().starts_with(".bloomInteractionStates("));
        after.push(format!("\n{}.bloomInteractionStates(false)", pad(indent)));
    }
    let layers: Vec<String> = if corner_layers.is_empty() {
        rest.iter()
            .filter_map(|m| m.trim_start().strip_prefix(".bloomCorner(").and_then(|r| r.strip_suffix(')')))
            .map(|args| format!("BloomCornerLayer({args})"))
            .collect()
    } else {
        corner_layers.to_vec()
    };
    if !layers.is_empty() {
        after.push(format!("\n{}.bloomPressCorners([{}])", pad(indent), layers.join(", ")));
    }
    if let Some(at) = rest.iter().position(is_press) {
        for (i, m) in after.into_iter().enumerate() {
            rest.insert(at + 1 + i, m);
        }
    }
}
