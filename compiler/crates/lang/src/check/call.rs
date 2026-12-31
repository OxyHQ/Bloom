//! Calls: Bloom and TS functions, construction, enum cases, nodes and their
//! modifiers (checked against the spec tables), components, views, the
//! prelude and the standard library.

use std::rc::Rc;

use super::{
    AssignRes, CALL_AS_FUNCTION, CallRes, Checker, ClosureInfo, FieldRes, LocalId, LocalKind, NameRes, Recv,
    TypeName, callable_call,
};
use crate::ast::*;
use crate::diagnostic::{Diagnostic, closest};
use crate::types::*;
use crate::ui::{self, ParamKind};

impl Checker<'_> {
    pub(super) fn call(&mut self, expr: &Expr, call: &Call, expected: Option<&Ty>) -> Ty {
        // `f({ clearCachedData })`: JS's object shorthand to the eye, a closure to Bloom.
        for arg in &call.args {
            if let ExprKind::Closure(c) = &arg.value.kind
                && c.params.is_empty()
                && !c.has_in
                && c.ret.is_none()
                && c.operator.is_none()
                && let [stmt] = c.body.as_slice()
                && matches!(&stmt.kind, StmtKind::Expr(Expr { kind: ExprKind::Name(_), .. }))
            {
                self.shorthand_args.insert(arg.value.id);
            }
        }
        let hook_allowed = std::mem::take(&mut self.hook_allowed) | self.hook_args.remove(&expr.id);
        // A hook given as an argument of a call that may call one is unconditional too.
        // Not in an optional chain (`title?.contains(useTerm())`): its arguments run only when
        // the chain does, so a hook there is conditional.
        if hook_allowed && !call.optional && !optionally_chained(&call.callee) {
            for arg in &call.args {
                if let ExprKind::Call(inner) = &arg.value.kind
                    && !inner.optional
                    && matches!(&inner.callee.kind, ExprKind::Name(name) if super::is_hook_name(name))
                {
                    self.hook_args.insert(arg.value.id);
                }
            }
        }
        // `await Task.yield()` (Swift's): lets other work run, one turn of the event loop's
        // microtasks on the web. Async: awaited (B0215 outside an async function) or dropped (B0430).
        if let ExprKind::Field(object, member) = &call.callee.kind
            && let ExprKind::Name(task) = &object.kind
            && task == "Task"
            && member.name == "yield"
            && self.lookup("Task").is_none()
        {
            self.args_unchecked(call);
            if !call.args.is_empty() || call.trailing.is_some() {
                self.report(
                    Diagnostic::error("B0206", call.callee.span, "`Task.yield()` takes no arguments")
                        .label("written with some")
                        .help("write `await Task.yield()`")
                        .spec("8-effects-tasks-and-concurrency"),
                );
            }
            self.out.calls.insert(expr.id, CallRes::TaskYield);
            return Ty::Async(Box::new(Ty::Unit));
        }
        // `toast.error(m)`: Bloom's typed toast, as the TS the corpus migrates from writes it
        // (`toast(m, type: "error")` is the callable's own spelling; each is emitted as written).
        if let ExprKind::Field(object, member) = &call.callee.kind
            && let ExprKind::Name(name) = &object.kind
            && name == "toast"
            && self.lookup("toast").is_none()
            && let Some(kind) = super::TOAST_KINDS.iter().find(|kind| **kind == member.name)
        {
            self.out.calls.insert(expr.id, CallRes::ToastKind(kind));
            for (index, arg) in call.args.iter().enumerate() {
                let hint = (index == 0 && arg.label.is_none()).then_some(Ty::Str);
                self.boundary(&arg.value, hint.as_ref());
            }
            return Ty::Unit;
        }
        // `Color(red: 0.5, green: 0.4, blue: 0.9)`, `Color(hex: "#8b5cf6")`: an app colour, unless
        // the file names a `Color` of its own.
        if let ExprKind::Name(name) = &call.callee.kind
            && name == "Color"
            && self.lookup("Color").is_none()
            && !self.type_names.contains_key("Color")
        {
            return self.color_init(expr, call);
        }
        let task_allowed = std::mem::take(&mut self.task_allowed);
        // What the call is expected to give, for a generic method's result (`uris.map { … }` where
        // `[Item]` is expected: the closure gives `Item`s).
        let inferred = self.inferred_expected.remove(&expr.id);
        if let Some(expected) = expected
            && !inferred
        {
            self.call_expected.insert(expr.id, expected.clone());
        }
        // `let all: [Item] = { … return a … return b }()`: the closure, called at once, gives what
        // is expected (Swift reads the binding's type into it), so each `return` is checked against
        // `[Item]`, not against the first one's.
        if let ExprKind::Closure(closure) = &call.callee.kind
            && closure.params.is_empty()
            && call.args.is_empty()
            && call.trailing.is_none()
            && !call.optional
            && !inferred
            && let Some(expected) = expected
            && !matches!(self.resolve(expected), Ty::Var(_) | Ty::Unknown)
        {
            let fn_ty = Ty::Fn(Rc::new(FnTy {
                params: Vec::new(),
                ret: expected.clone(),
                is_async: false,
                generics: 0,
                ts: false,
                options: false,
                throws: false,
                bounds: Vec::new(),
                shapes: Vec::new(),
                ret_null: false,
            }));
            let ty = self.expr(&call.callee, Some(&fn_ty));
            return self.value_call(expr, call, &ty);
        }
        if call.optional {
            // `f?.(…)`: the call of `f`'s value when it is not `none`.
            let ty = self.expr(&call.callee, None);
            let end = call.callee.span.end;
            // `props.onOpen?.()` where TS says `onOpen` is always there: kept.
            let ty = match self.resolve(&ty) {
                Ty::Option(_) | Ty::Foreign(_) | Ty::Unknown => ty,
                other if self.ts_claimed(&call.callee, &ty) => {
                    self.claim_only.insert(call.callee.id);
                    Ty::Option(Box::new(other))
                }
                _ => ty,
            };
            return match self.optional_target(&ty, call.callee.span, (Span::new(end, end + 2), "")) {
                Some(inner) => {
                    let ret = self.value_call(expr, call, &inner);
                    let claim = self.claim_only.contains(&call.callee.id);
                    self.claim_link(expr, claim, &ret);
                    self.rechain(expr, ret)
                }
                None => {
                    let ty = self.resolve(&ty);
                    self.value_call(expr, call, &ty)
                }
            };
        }
        match &call.callee.kind {
            ExprKind::OptField(object, member) => {
                // `x?.m(…)`: the method of `x`'s value when it is not `none`.
                let recv = self.expr(object, None);
                let fix = (Span::new(member.span.start - 2, member.span.start), ".");
                // `viewPost.authors?.map(…)` where TS says `authors` is always there: kept.
                let mut claim = self.is_claim_only(object);
                let recv = match self.resolve(&recv) {
                    Ty::Option(_) | Ty::Foreign(_) | Ty::Unknown => recv,
                    other if self.ts_claimed(object, &recv) => {
                        claim = true;
                        Ty::Option(Box::new(other))
                    }
                    _ => recv,
                };
                match self.optional_target(&recv, member.span, fix) {
                    Some(inner) => {
                        let ret = self.member_call(expr, call, &inner, member, object.span, false, true);
                        self.claim_link(expr, claim, &ret);
                        self.rechain(expr, ret)
                    }
                    None => {
                        let recv = self.resolve(&recv);
                        self.member_call(expr, call, &recv, member, object.span, false, true)
                    }
                }
            }
            ExprKind::Name(name) if self.href_move(name, call) => {
                self.out.calls.insert(expr.id, CallRes::NavigateHref { replace: name == "replace" });
                let href = &call.args[0].value;
                let ty = self.expr(href, Some(&Ty::Str));
                if !self.coerce(&ty, &Ty::Str) {
                    self.mismatch(href.span, &ty, &Ty::Str);
                }
                Ty::Unit
            }
            ExprKind::Name(name) => {
                // `describe(count: 2)` beside `describe(name:)`: the overload its labels name.
                let found = match self.lookup(name) {
                    Some(local) => Some(local),
                    None => match self.overload(name, call, false) {
                        Some(None) => return Ty::Unknown,
                        Some(found) => found,
                        None => None,
                    },
                };
                if let Some(local) = found {
                    let declared = self.out.locals[local].name.clone();
                    self.used_value(&declared, local, call.callee.span);
                    if self.out.lazy_views.contains(&local) && self.deferred_depth == 0 {
                        self.report(
                            Diagnostic::error(
                                "B0612",
                                call.callee.span,
                                format!("`{name}` loads lazily: draw it inside a `Deferred`"),
                            )
                            .label("its module may not be loaded here")
                            .help(format!("`Deferred {{ {name}(…) }} placeholder: {{ … }}` draws the placeholder until it loads"))
                            .spec("10-modules-and-interop"),
                        );
                    }
                    if matches!(self.out.locals[local].kind, LocalKind::ModuleFn)
                        && self.main_fns.contains(&declared)
                    {
                        self.main_hop(call.callee.span, &format!("`{declared}`"));
                    }
                    self.out.names.insert(call.callee.id, NameRes::Local(local));
                    let info = self.out.locals[local].clone();
                    self.out.types.insert(call.callee.id, info.ty.clone());
                    return match &info.kind {
                        LocalKind::Component { props } => self.component_call(expr, call, props),
                        LocalKind::View => self.view_call(expr, call, &info.ty),
                        // An imported hook, or a module function or constant named `use[A-Z]…`
                        // (`private let useTextStyles = createTokenStyles { … }`): it runs on
                        // every render, never cached behind the memo's sentinel.
                        LocalKind::Import { hook: true } | LocalKind::ModuleFn | LocalKind::ModuleConst
                            if matches!(info.kind, LocalKind::Import { .. }) || super::is_hook_name(name) =>
                        {
                            if !hook_allowed {
                                self.report(
                                    Diagnostic::error(
                                        "B0420",
                                        call.callee.span,
                                        format!("the hook `{name}` is called outside a view member"),
                                    )
                                    .label("a hook runs on every render, in the same order")
                                    .help(format!(
                                        "call it as a view member (`let value = {name}(…)`), or at the top level of a hook function (`fn useX`)"
                                    ))
                                    .spec("73-reactivity-compile-time"),
                                );
                            }
                            self.was_hook = true;
                            let ty = self.instantiate(&info.ty);
                            self.value_call(expr, call, &ty)
                        }
                        // An UpperCamel TS value Bloom could not type, used as a node, is a component.
                        LocalKind::Import { hook: false }
                            if matches!(self.resolve(&info.ty), Ty::Foreign(_))
                                && name.starts_with(|c: char| c.is_ascii_uppercase())
                                && !self.out.constructors.contains(&local)
                                && !self.js_globals.contains(&local) =>
                        {
                            self.component_call(expr, call, &Ty::Foreign("".into()))
                        }
                        _ => {
                            let ty = self.instantiate(&info.ty);
                            let ret = self.value_call(expr, call, &ty);
                            // `URL(x)` is `new URL(x)`: an instance, not what a call returns.
                            match (&ret, self.out.constructors.contains(&local)) {
                                (Ty::Foreign(text), true) => match text.strip_prefix("ReturnType<") {
                                    Some(inner) => Ty::Foreign(format!("InstanceType<{inner}").into()),
                                    None => ret,
                                },
                                _ => ret,
                            }
                        }
                    };
                }
                // `Old(…)`, `Old.make()`: a use of the type.
                if self.type_names.contains_key(name.as_str()) {
                    self.used(name, call.callee.span);
                }
                match name.as_str() {
                    // `Deferred { X(…) } placeholder: { … }`: lazy views drawn once loaded.
                    "Deferred" if call.trailing.is_some() => return self.deferred(expr, call),
                    "preload" => return self.preload(expr, call),
                    // `Task { … }` (2.0): starts the work and goes on, as 0.x `task { … }`.
                    "Task" if call.args.is_empty() && call.trailing.is_some() => {
                        let closure = call.trailing.as_deref().expect("checked");
                        self.spawn(&closure.body, closure.span);
                        self.out.calls.insert(expr.id, CallRes::Spawn);
                        return Ty::Unit;
                    }
                    "ok" | "err" => return self.result_ctor(expr, call, name == "ok", expected),
                    "toast" | "navigate" => {
                        self.out.calls.insert(
                            expr.id,
                            if name == "toast" { CallRes::Toast } else { CallRes::Navigate },
                        );
                        for (index, arg) in call.args.iter().enumerate() {
                            // `navigate("/search", q: text, replace: true)`: in place of the screen
                            // in front, as `router.replace`; a Bool, never a route parameter.
                            if name == "navigate" && arg.label.as_ref().is_some_and(|l| l.name == "replace") {
                                let given = self.expr(&arg.value, Some(&Ty::Bool));
                                if !matches!(self.resolve(&given), Ty::Bool | Ty::Unknown) {
                                    self.mismatch(arg.value.span, &given, &Ty::Bool);
                                }
                                continue;
                            }
                            let hint = (index == 0 && arg.label.is_none()).then_some(Ty::Str);
                            self.boundary(&arg.value, hint.as_ref());
                        }
                        if name == "navigate" {
                            self.route(call);
                        }
                        return if name == "toast" { Ty::Unit } else { Ty::Foreign("Navigation".into()) };
                    }
                    // `Redirect(to: "/login")`: a view that draws nothing and, when it appears,
                    // replaces the route on screen with the path (expo-router's `<Redirect href>`).
                    "Redirect" => return self.redirect(expr, call),
                    // `Slot()`: where a layout draws the route below it, with no navigator of its
                    // own (expo-router's `<Slot />`).
                    "Slot" => return self.slot(expr, call),
                    "fail" => return self.fail(expr, call),
                    "sleep" => {
                        self.out.calls.insert(expr.id, CallRes::Sleep);
                        self.positional(call, &[Ty::Int]);
                        return Ty::Async(Box::new(Ty::Unit));
                    }
                    "all" | "race" => return self.all_or_race(expr, call, name == "all"),
                    "Map" | "Set" => return self.collection(expr, call, name == "Map", None, expected),
                    "min" | "max" | "abs" | "round" | "floor" | "ceil" => return self.math(expr, call, name),
                    // `String(42)`, `String(ch)`: the value as text, as `"\(x)"` writes it.
                    "String"
                        if matches!(call.args.as_slice(), [arg] if arg.label.is_none() && !arg.spread)
                            && call.trailing.is_none() =>
                    {
                        self.expr(&call.args[0].value, None);
                        self.out.calls.insert(expr.id, CallRes::Describe);
                        return Ty::Str;
                    }
                    // `Int(exactly: x)` (Swift's): `x` when it is a whole number, else `none` (NaN,
                    // an infinity or a fraction), JS's `Number.isInteger`.
                    "Int"
                        if matches!(call.args.as_slice(), [arg] if arg.label.as_ref().is_some_and(|l| l.name == "exactly"))
                            && call.trailing.is_none() =>
                    {
                        let value = &call.args[0].value;
                        let given = self.expr(value, Some(&Ty::Float));
                        if !matches!(self.resolve(&given), Ty::Int | Ty::Float | Ty::Unknown) {
                            self.mismatch(value.span, &given, &Ty::Float);
                        }
                        self.out.calls.insert(expr.id, CallRes::Exactly);
                        return Ty::Option(Box::new(Ty::Int));
                    }
                    "Int" | "Float" | "Double" => {
                        let int = name == "Int";
                        // `Int(3.7)` / `Double(n)`: a number converted (Swift's), never `none`.
                        if let [arg] = call.args.as_slice()
                            && arg.label.is_none()
                            && !arg.spread
                            && call.trailing.is_none()
                        {
                            let given = self.expr(&arg.value, None);
                            match self.resolve(&given) {
                                Ty::Int | Ty::Float => {
                                    self.out.calls.insert(expr.id, CallRes::Convert { int });
                                    return if int { Ty::Int } else { Ty::Float };
                                }
                                Ty::Str | Ty::Strings(_) | Ty::Unknown => {}
                                ref other => {
                                    if !self.coerce(other, &Ty::Str) {
                                        self.report(
                                            Diagnostic::error(
                                                "B0201",
                                                arg.value.span,
                                                format!(
                                                    "`{name}(…)` takes a number or a string, and this is {}",
                                                    self.show(other)
                                                ),
                                            )
                                            .label("not a number or a string")
                                            .help("convert it: `String(x)` for text, `Int(s)` / `Double(s)` to read a number")
                                            .spec("12-standard-library-surface-draft"),
                                        );
                                    }
                                }
                            }
                            self.out.calls.insert(expr.id, CallRes::Parse { int });
                            return Ty::Option(Box::new(if int { Ty::Int } else { Ty::Float }));
                        }
                        // `Int(s)` / `Float(s)`: a string's number, or `none`.
                        self.positional(call, &[Ty::Str]);
                        self.out.calls.insert(expr.id, CallRes::Parse { int });
                        return Ty::Option(Box::new(if int { Ty::Int } else { Ty::Float }));
                    }
                    "Binding" => return self.binding_ctor(expr, call, expected),
                    // The standard library's `Date`, by its `init`'s labels (Swift's
                    // `Date(timeIntervalSince1970:)`, `Date(_:strategy:)`, `Date()`), in place of
                    // JS's `Date` (which a TS import of it no longer shadows).
                    "Date" if !self.type_names.contains_key("Date") => {
                        let init = crate::extensions::init_name(
                            "Date",
                            call.args.iter().map(|a| Some(a.label.as_ref().map_or("_", |l| l.name.as_str()))),
                        );
                        if let Some(local) = self.lookup(&init) {
                            self.out.names.insert(call.callee.id, NameRes::Local(local));
                            let ty = self.out.locals[local].ty.clone();
                            let ty = self.instantiate(&ty);
                            return self.value_call(expr, call, &ty);
                        }
                        if self.lookup("Date$$get$now").is_some() {
                            self.report(
                                Diagnostic::error("B0207", call.callee.span, "`Date` has no `init` with these labels")
                                    .label("not one of its initializers")
                                    .help(
                                        "write `Date()`, `Date(timeIntervalSince1970: s)`, \
                                         `Date(millisecondsSince1970: ms)` or `try Date(text, strategy: .iso8601)`",
                                    )
                                    .spec("10-modules-and-interop"),
                            );
                            self.args_unchecked(call);
                            return Ty::Date;
                        }
                    }
                    // `EnvironmentKey("session", default: Session.signedOut)`: an app's own
                    // environment value, which `@Environment(\.session)` reads.
                    "EnvironmentKey" => return self.environment_key_value(expr, call),
                    // The standard library's `Regex` struct, where it is in scope, is constructed.
                    "Regex" if !self.type_names.contains_key("Regex") => {
                        // `Regex("^www\\.", "g")`: a JS `RegExp`, for `replace`/`match` and its `test`.
                        if call.args.is_empty() || call.args.len() > 2 || call.trailing.is_some() {
                            self.report(
                                Diagnostic::error(
                                    "B0207",
                                    call.callee.span,
                                    "`Regex` takes a pattern and its flags",
                                )
                                .label("`Regex(\"…\")` or `Regex(\"…\", \"g\")`")
                                .help(
                                    "write `Regex(\"pattern\")`, or `Regex(\"pattern\", \"gi\")` with flags",
                                )
                                .spec("12-standard-library-surface-draft"),
                            );
                        }
                        for arg in &call.args {
                            self.expr(&arg.value, Some(&Ty::Str));
                        }
                        self.out.calls.insert(expr.id, CallRes::Regex);
                        return Ty::Foreign("RegExp".into());
                    }
                    // `Array(0..<n)`, `Array(xs)`, `Array(set)`: a new array of the elements.
                    // `Array(repeating: v, count: n)`: `n` copies of `v`, evaluated once.
                    "Array"
                        if self.lookup("Array").is_none()
                            && call.trailing.is_none()
                            && call.args.len() == 2
                            && call.args.iter().zip(["repeating", "count"]).all(|(a, l)| {
                                !a.spread && a.label.as_ref().is_some_and(|label| label.name == l)
                            }) =>
                    {
                        self.out.calls.insert(expr.id, CallRes::ArrayRepeating);
                        let element = match expected.map(|e| self.resolve(e)) {
                            Some(Ty::List(item)) => Some(*item),
                            _ => None,
                        };
                        let ty = self.expr(&call.args[0].value, element.as_ref());
                        self.expr(&call.args[1].value, Some(&Ty::Int));
                        return Ty::List(Box::new(element.unwrap_or(ty)));
                    }
                    "Array" if self.lookup("Array").is_none() => {
                        self.out.calls.insert(expr.id, CallRes::ArrayOf);
                        let [arg] = call.args.as_slice() else {
                            self.report(
                                Diagnostic::error("B0207", call.callee.span, "`Array` takes one collection")
                                    .label("`Array(0..<n)`, `Array(xs)` or `Array(set)`")
                                    .help("pass one collection: `Array(0..<n)`, `Array(xs)` or `Array(set)`")
                                    .spec("63-ranges"),
                            );
                            self.args_unchecked(call);
                            return Ty::Unknown;
                        };
                        let ty = self.expr(&arg.value, None);
                        return match self.resolve(&ty) {
                            Ty::List(elem) | Ty::Set(elem) if arg.label.is_none() && !arg.spread => {
                                Ty::List(elem)
                            }
                            // `Array(0..<n)`: the range's `Int`s, built once.
                            range @ Ty::Range(..) if arg.label.is_none() && !arg.spread => {
                                let Ty::Range(bound, closed) = &range else { unreachable!() };
                                let elem = self.range_elements(&arg.value, arg.value.span, bound, *closed);
                                self.elements_of(&arg.value, range.clone());
                                Ty::List(Box::new(elem))
                            }
                            Ty::Unknown => Ty::Unknown,
                            other => {
                                self.report(
                                    Diagnostic::error(
                                        "B0201",
                                        arg.value.span,
                                        format!(
                                            "`Array` takes a range, a list or a set, not {}",
                                            self.show(&other)
                                        ),
                                    )
                                    .label("not a collection")
                                    .help("pass a range (`0..<n`), a list or a set")
                                    .spec("63-ranges"),
                                );
                                Ty::Unknown
                            }
                        };
                    }
                    "catching" => return self.catching(expr, call),
                    // `import("./X")`: the module's promise, TS's to type.
                    "import" if self.lookup("import").is_none() => {
                        self.out.calls.insert(expr.id, CallRes::Ts);
                        let spec = match call.args.as_slice() {
                            [arg] if arg.label.is_none() => match &arg.value.kind {
                                ExprKind::Str { parts, .. } => match parts.as_slice() {
                                    [StrPart::Text(s)] => Some(s.clone()),
                                    [] => Some(String::new()),
                                    _ => None,
                                },
                                _ => None,
                            },
                            _ => None,
                        };
                        let Some(spec) = spec else {
                            self.report(
                                Diagnostic::error(
                                    "B0207",
                                    call.callee.span,
                                    "`import(…)` takes one module path",
                                )
                                .label("a string literal")
                                .help("write `import(\"./Screen\")`, one path")
                                .spec("10-modules-and-interop"),
                            );
                            self.args_unchecked(call);
                            return Ty::Unknown;
                        };
                        self.boundary(&call.args[0].value, None);
                        return Ty::Foreign(
                            format!("Promise<typeof import({})>", crate::emit::string_literal(&spec)).into(),
                        );
                    }
                    _ => {}
                }
                if let Some(TypeName::Def(def)) = self.type_names.get(name).cloned() {
                    if self.out.defs[def].class.is_some() {
                        return self.construct_class(expr, call, def, name);
                    }
                    if matches!(self.out.defs[def].kind, DefKind::Struct(_)) {
                        // `Regex("\\d+")`: an `init` of an extension, beside the memberwise one
                        // (Swift keeps both), when the arguments are not the fields by name.
                        let init = crate::extensions::init_name(
                            name,
                            call.args.iter().map(|a| Some(a.label.as_ref().map_or("_", |l| l.name.as_str()))),
                        );
                        // An extension's `init` a call fits with its defaults left out or a
                        // trailing closure (`QuerySpec(key: k) { signal in … }`): the memberwise
                        // one takes neither a positional argument nor a trailing closure.
                        let fitting = || {
                            let positional =
                                call.trailing.is_some() || call.args.iter().any(|a| a.label.is_none());
                            positional.then(|| self.fitting_init(name, call)).flatten()
                        };
                        if !call.args.iter().any(|a| a.spread)
                            && let Some(local) = self.lookup(&init).or_else(fitting)
                        {
                            self.out.names.insert(call.callee.id, NameRes::Local(local));
                            let ty = self.out.locals[local].ty.clone();
                            let ty = self.instantiate(&ty);
                            return self.value_call(expr, call, &ty);
                        }
                        // Swift's rule: a struct whose own body declares an `init` has no
                        // memberwise one (an `init` in an extension keeps it). A copy with
                        // changes (`P(..p, x: 1)`) is Bloom's, and stays.
                        if self.out.defs[def].own_init && !call.args.iter().any(|a| a.spread) {
                            let labels: String = call
                                .args
                                .iter()
                                .map(|a| format!("{}:", a.label.as_ref().map_or("_", |l| l.name.as_str())))
                                .collect();
                            self.report(
                                Diagnostic::error(
                                    "B0207",
                                    call.callee.span,
                                    format!("`{name}` has no `init({labels})`"),
                                )
                                .label("not one of its initializers")
                                .help(format!(
                                    "`{name}` declares its own `init`, so it has no memberwise one (Swift's rule): \
                                     call one of its `init`s, or declare this one in an `extension {name}`"
                                ))
                                .spec("44-structs"),
                            );
                            self.args_unchecked(call);
                            return Ty::Adt(
                                def,
                                (0..self.out.defs[def].generics.len()).map(|_| self.fresh()).collect(),
                            );
                        }
                        return self.construct(expr, call, def, Vec::new(), expected, false);
                    }
                    // `Tab(rawValue: s)` of a raw-value enum (Swift's): the case of that raw value, or
                    // `none`.
                    if let [arg] = call.args.as_slice()
                        && arg.label.as_ref().is_some_and(|l| l.name == "rawValue")
                        && let Some(raw) = self.raw_type(def)
                    {
                        self.expr(&arg.value, Some(&raw));
                        self.out.calls.insert(expr.id, CallRes::RawInit(def));
                        return Ty::Option(Box::new(Ty::Adt(def, Vec::new())));
                    }
                    // An enum's `init` (Swift's `Size(count: 3)`), by its labels.
                    let init = crate::extensions::init_name(
                        name,
                        call.args.iter().map(|a| Some(a.label.as_ref().map_or("_", |l| l.name.as_str()))),
                    );
                    if let Some(local) = self.lookup(&init) {
                        self.out.names.insert(call.callee.id, NameRes::Local(local));
                        let ty = self.out.locals[local].ty.clone();
                        let ty = self.instantiate(&ty);
                        return self.value_call(expr, call, &ty);
                    }
                    self.report(
                        Diagnostic::error(
                            "B0208",
                            call.callee.span,
                            format!("`{name}` is an enum: construct one of its cases"),
                        )
                        .label("an enum is not called")
                        .help(format!("write `{name}.case(…)`"))
                        .spec("45-enums-option-and-result"),
                    );
                    return Ty::Unknown;
                }
                if let Some(spec) = ui::node_by_constructor(name) {
                    return self.node_call(expr, call, spec.kind);
                }
                self.unknown_name(call.callee.span, name);
                self.args_unchecked(call);
                Ty::Unknown
            }
            // `[Int]()`, `[String: Int]()`: an empty collection of the type.
            ExprKind::TypeApply { name, args } if name.name == "[]" && args.len() == 1 => {
                let ty = self.resolve_type(&args[0]);
                if !call.args.is_empty() || call.trailing.is_some() {
                    self.report(
                        Diagnostic::error("B0207", call.callee.span, "`[T]()` takes no arguments")
                            .label("an empty collection")
                            .help("write the elements as a literal: `[a, b]`")
                            .spec("41-the-types"),
                    );
                    self.args_unchecked(call);
                }
                self.out.empty_inits.insert(expr.id, ty.clone());
                ty
            }
            ExprKind::TypeApply { name, args } if matches!(name.name.as_str(), "Map" | "Set") => {
                let ty = self.resolve_type(&TypeExpr {
                    kind: TypeKind::Named { name: name.clone(), args: args.clone(), split: Vec::new() },
                    span: call.callee.span,
                });
                self.collection(expr, call, name.name == "Map", Some(ty), expected)
            }
            ExprKind::TypeApply { name, args } => {
                let args: Vec<Ty> = args.iter().map(|a| self.resolve_type(a)).collect();
                if name.name == "Partial" {
                    return match args.first().map(|a| self.resolve(a)) {
                        Some(Ty::Adt(def, targs))
                            if matches!(self.out.defs[def].kind, DefKind::Struct(_)) =>
                        {
                            self.construct(expr, call, def, targs, expected, true)
                        }
                        _ => {
                            self.report(
                                Diagnostic::error("B0204", call.callee.span, "`Partial<…>` takes a struct")
                                    .label("not a struct")
                                    .help("write `Partial<S>(…)` of a struct `S`")
                                    .spec("44-structs"),
                            );
                            Ty::Unknown
                        }
                    };
                }
                match self.type_names.get(&name.name).cloned() {
                    // `LiveList<Message>(key: …)`: the class's `init`, its type arguments the ones written (as the inferred
                    // `LiveList(key: …)` is, never a struct's memberwise literal).
                    Some(TypeName::Def(def)) if self.out.defs[def].class.is_some() => {
                        // Met before the arguments, so a closure among them is checked with them (`{ $0.id }`).
                        let written = Ty::Adt(def, args);
                        self.call_expected.insert(expr.id, written.clone());
                        let ty = self.construct_class(expr, call, def, &name.name);
                        self.call_expected.remove(&expr.id);
                        if !self.unify(&ty, &written) {
                            self.mismatch(expr.span, &ty, &written);
                        }
                        written
                    }
                    Some(TypeName::Def(def)) if matches!(self.out.defs[def].kind, DefKind::Struct(_)) => {
                        self.construct(expr, call, def, args, expected, false)
                    }
                    _ => {
                        self.report(
                            Diagnostic::error(
                                "B0208",
                                call.callee.span,
                                format!("`{}<…>` cannot be called", name.name),
                            )
                            .label("not a struct")
                            .help("call a struct of it (`Box<Int>(…)`), or a function")
                            .spec("44-structs"),
                        );
                        Ty::Unknown
                    }
                }
            }
            ExprKind::Field(object, member) => {
                // `Skeleton.Region(…) { … }` on `import * as Skeleton`: a member the module
                // exports as a component is drawn as one (its builder its `children`).
                // `Button.Group(…) { … }`: an UpperCamel static of a TS component is one too
                // (`Button: … & { Group: typeof Group }`); TS checks its props.
                if let ExprKind::Name(ns) = &object.kind
                    && member.name.starts_with(|c: char| c.is_ascii_uppercase())
                    && let Some(local) = self.lookup(ns)
                {
                    let props = match self.out.locals[local].kind {
                        LocalKind::Import { .. } => match self.ts_namespaces.get(ns).cloned() {
                            Some(file) => self.namespace_component(&file, ns, &member.name),
                            // An UpperCamel TS value Bloom could not type is a component (as
                            // `Button(…)` is), and so is its UpperCamel static.
                            None => (ns.starts_with(|c: char| c.is_ascii_uppercase())
                                && matches!(
                                    self.resolve(&self.out.locals[local].ty.clone()),
                                    Ty::Foreign(_)
                                )
                                && !self.out.constructors.contains(&local))
                            .then(|| Ty::Foreign("".into())),
                        },
                        LocalKind::Component { .. } => Some(Ty::Foreign("".into())),
                        _ => None,
                    };
                    if let Some(props) = props {
                        // The callee is a TS path (`Button.Group`), read as is.
                        self.out.names.insert(object.id, NameRes::Local(local));
                        self.out.types.insert(object.id, self.out.locals[local].ty.clone());
                        self.out.fields.insert(call.callee.id, FieldRes::Field);
                        self.out.types.insert(call.callee.id, Ty::Foreign("".into()));
                        return self.component_call(expr, call, &props);
                    }
                }
                // `Task.run { … }`: its work keeps the main actor (`task_work`).
                let outer_work = self.task_work;
                if matches!(&object.kind, ExprKind::Name(t) if t == "Task")
                    && member.name == "run"
                    && self.lookup("Task").is_none()
                {
                    let work = call.trailing.as_deref().map(|c| c.span).or_else(|| match call.args.first() {
                        Some(Arg { value: Expr { kind: ExprKind::Closure(c), .. }, .. }) => Some(c.span),
                        _ => None,
                    });
                    self.task_work = work.or(outer_work);
                }
                // `Type.m(…)`: an extension's static function.
                if let ExprKind::Name(type_name) = &object.kind
                    && self.lookup(type_name).is_none()
                    && let Some(ty) = self.static_call_member(call, type_name, member)
                {
                    // `Task.run { … }` on the main actor: its work runs there too (Swift's
                    // `Task { }` inherits its actor).
                    if type_name == "Task"
                        && member.name == "run"
                        && self.frames.last().is_some_and(|f| f.main)
                    {
                        self.out.main_tasks.insert(call.callee.id);
                    }
                    self.out.types.insert(call.callee.id, ty.clone());
                    let ty = self.value_call(expr, call, &ty);
                    self.task_work = outer_work;
                    return ty;
                }
                self.task_work = outer_work;
                // `Result.success(v)` / `Result.failure(e)` (Swift's), `Result.ok(v)`: the constructor.
                if let ExprKind::Name(type_name) = &object.kind
                    && type_name == "Result"
                    && self.lookup(type_name).is_none()
                    && !self.type_names.contains_key(type_name.as_str())
                    && let Some(case) = super::result_case(&member.name)
                {
                    return self.result_ctor(expr, call, case == "ok", expected);
                }
                // `Type.case(…)`, `Type<T>.case(…)`.
                let case_def = match &object.kind {
                    ExprKind::Name(type_name) if self.lookup(type_name).is_none() => {
                        match self.type_names.get(type_name).cloned() {
                            Some(TypeName::Def(def)) => Some((def, Vec::new())),
                            _ => None,
                        }
                    }
                    ExprKind::TypeApply { name, args } => match self.type_names.get(&name.name).cloned() {
                        Some(TypeName::Def(def)) => {
                            Some((def, args.iter().map(|a| self.resolve_type(a)).collect()))
                        }
                        _ => None,
                    },
                    _ => None,
                };
                if let Some((def, targs)) = case_def {
                    // `S.patch(field: v)` builds a `Partial<S>`.
                    if member.name == "patch" && matches!(self.out.defs[def].kind, DefKind::Struct(_)) {
                        if keyed(call) {
                            let targs = if targs.is_empty() {
                                (0..self.out.defs[def].generics.len()).map(|_| self.fresh()).collect()
                            } else {
                                targs
                            };
                            return self.keyed(expr, call, def, targs, true);
                        }
                        return self.construct(expr, call, def, targs, expected, true);
                    }
                    return self.case_call(expr, call, def, member, targs, expected);
                }
                // The receiver is the same chain: `.task` may sit anywhere in the root's chain.
                self.task_allowed = task_allowed;
                let recv = self.expr(object, None);
                self.task_allowed = false;
                if let Some(inner) = self.unchain(object, &recv) {
                    let inner = self.resolve(&inner);
                    self.main_member(&inner, member);
                    let ret = self.member_call(expr, call, &inner, member, object.span, false, false);
                    return self.rechain(expr, ret);
                }
                let recv = self.resolve(&recv);
                self.main_member(&recv, member);
                self.member_call(expr, call, &recv, member, object.span, task_allowed, false)
            }
            ExprKind::ImplicitMember(name) => {
                // The base of a chain (`.linear(duration: 300).delay(80)`): the chain's expected type.
                let chained = self.implicit_chains.remove(&expr.id);
                let expected = expected.or(chained.as_ref());
                let target = match expected.map(|e| self.resolve(e)) {
                    Some(Ty::Option(inner)) => self.resolve(&inner),
                    Some(other) => other,
                    None => Ty::Unknown,
                };
                match target {
                    Ty::Adt(def, targs) => self.case_call(expr, call, def, name, targs, expected),
                    // `.ok(v)` / `.err(e)` where a `Result` is expected: `ok(v)` / `err(e)`.
                    Ty::Result(..) if let Some(case) = super::result_case(&name.name) => {
                        self.result_ctor(expr, call, case == "ok", expected)
                    }
                    _ => {
                        self.report(
                            Diagnostic::error(
                                "B0212",
                                call.callee.span,
                                format!("which type's case is `.{}`?", name.name),
                            )
                            .label("no enum type is expected here")
                            .help(format!("name the type: `Type.{}(…)`", name.name))
                            .spec("3-grammar-ebnf"),
                        );
                        self.args_unchecked(call);
                        Ty::Unknown
                    }
                }
            }
            _ => {
                let ty = self.expr(&call.callee, None);
                let ty = self.resolve(&ty);
                self.value_call(expr, call, &ty)
            }
        }
    }

    /// `recv.member(…)` once `recv` is typed; `optional`: written `recv?.member(…)`.
    #[allow(clippy::too_many_arguments)]
    fn member_call(
        &mut self,
        expr: &Expr,
        call: &Call,
        recv: &Ty,
        member: &Ident,
        object_span: Span,
        task_allowed: bool,
        optional: bool,
    ) -> Ty {
        // `d.map { $0.key }`, `d.sorted(by: …)`, `s.map { … }` (Swift's `Sequence`): a dictionary's
        // or a set's sequence methods are its elements' array's (`elements_of`); `filter` gives
        // back the receiver's kind (`collected`).
        if !optional
            && let ExprKind::Field(object, _) = &call.callee.kind
            && let Some(elem) = self.sequence_element(recv, member, call)
        {
            let own = self.resolve(recv);
            self.elements_of(object, own.clone());
            let list = Ty::List(Box::new(elem));
            let ret = self.member_call(expr, call, &list, member, object_span, task_allowed, false);
            // Swift's `Range.filter` is an array (a range is not built back).
            if member.name == "filter" && !matches!(own, Ty::Range(..)) {
                self.out.collected.insert(expr.id, own.clone());
                return own;
            }
            return ret;
        }
        // `s.startsWith(x)`: a JS spelling of a member Bloom spells as Swift does (B0951).
        let resolved_recv = self.resolve(recv);
        if !self.in_standard_library()
            && let Some((swift, rewrite)) = js_spelling(self.source, &resolved_recv, call, member)
        {
            // `@…` rewrites the whole call (`Int(s)`); otherwise from the member's name on. A
            // conversion in an optional chain is mapped over it (`a?.s.toInt()` is
            // `(a?.s).flatMap { Int($0) }`): `flatMap` where the conversion may fail (a string's).
            let chained = optional
                || matches!(&call.callee.kind, ExprKind::Field(object, _) if self.out.chain_links.contains(&object.id));
            let fix = match rewrite.strip_prefix('@') {
                _ if rewrite == "!" => None,
                Some(whole) if chained => {
                    let (convert, _) = whole.split_once('(').unwrap_or((whole, ""));
                    let receiver = match &call.callee.kind {
                        ExprKind::Field(object, _) | ExprKind::OptField(object, _) => {
                            let text = self
                                .source
                                .get(object.span.start as usize..object.span.end as usize)
                                .unwrap_or("");
                            if optional { text.to_string() } else { format!("({text})") }
                        }
                        _ => String::new(),
                    };
                    let map =
                        if matches!(resolved_recv, Ty::Str | Ty::Strings(_)) { "flatMap" } else { "map" };
                    (!receiver.is_empty())
                        .then(|| (expr.span, format!("{receiver}.{map} {{ {convert}($0) }}")))
                }
                Some(whole) => Some((expr.span, whole.to_string())),
                None if call.trailing.is_some() && call.args.is_empty() => Some((member.span, rewrite)),
                None => Some((Span::new(member.span.start, expr.span.end), rewrite)),
            };
            let mut diagnostic = Diagnostic::warning(
                "B0951",
                member.span,
                format!("`{}` is deprecated: Bloom spells it as Swift does, `{swift}`", member.name),
            )
            .help("write the Swift name (`bloom fmt --fix` rewrites it); the JS name is an error in the next major")
            .label("a JS name")
            .spec("12-standard-library-surface-draft");
            if let Some((span, text)) = fix {
                diagnostic = diagnostic.fix(span, text);
            }
            self.report(diagnostic);
        }
        // `(0..<n).contains(i)`: between its bounds (Swift's `RangeExpression.contains`).
        if let Ty::Range(bound, _) = self.resolve(recv)
            && member.name == "contains"
            && call.trailing.is_none()
            && let [arg] = call.args.as_slice()
            && arg.label.is_none()
            && !arg.spread
        {
            let ty = self.expr(&arg.value, Some(&bound));
            if !self.coerce(&ty, &bound) {
                self.mismatch(arg.value.span, &ty, &bound);
            }
            // A `Comparable` struct's bounds compare through its `<`.
            if let Some(order) = self.ordering(&bound)
                && order != super::Ordering::Native
            {
                self.out.orderings.insert(expr.id, order);
            }
            self.out.calls.insert(expr.id, CallRes::Method { recv: Recv::Range, name: "contains" });
            return Ty::Bool;
        }
        // `x.formatted(fractionDigits: 2)`: `x` with exactly that many decimals, as JS's
        // `toFixed` writes it (`"3.14"`, never localized; `formatted(digits:)` is the
        // localized one).
        if matches!(self.resolve(recv), Ty::Int | Ty::Float)
            && member.name == "formatted"
            && call.trailing.is_none()
            && let [arg] = call.args.as_slice()
            && arg.label.as_ref().is_some_and(|l| l.name == "fractionDigits")
            && !arg.spread
            // `formatted(fractionDigits: 0...3)` is the localized one, a `ClosedRange` (stdlib).
            && !matches!(&arg.value.kind, ExprKind::Binary(op, ..) if op.is_range())
        {
            self.expr(&arg.value, Some(&Ty::Int));
            let recv_kind = if self.resolve(recv) == Ty::Int { Recv::Int } else { Recv::Float };
            self.out.calls.insert(expr.id, CallRes::Method { recv: recv_kind, name: "toFixed" });
            return Ty::Str;
        }
        if let Some(ret) = self.extension_call(expr, call, recv, member) {
            if let (Some(CallRes::Extension { func, .. }), ExprKind::Field(object, _)) =
                (self.out.calls.get(&expr.id).cloned(), &call.callee.kind)
            {
                self.observe(object, super::Read::Member(func.to_string()));
            }
            return ret;
        }
        if matches!(recv, Ty::Param(..) | Ty::Any(_))
            && let Some((witness, requirement)) = self.requirement(recv, &member.name)
        {
            let Ty::Fn(f) = requirement.ty.clone() else {
                let ty = requirement.ty.clone();
                self.out
                    .fields
                    .insert(call.callee.id, FieldRes::Witness { witness, member: member.name.clone() });
                return self.value_call(expr, call, &ty);
            };
            self.throwing_call(expr.span, &f);
            let (order, rest) = self.bloom_args(call, &f, false);
            self.out
                .calls
                .insert(expr.id, CallRes::Witness { witness, member: member.name.clone(), order, rest });
            return if f.is_async { Ty::Async(Box::new(f.ret.clone())) } else { f.ret.clone() };
        }
        // A protocol extension's member (Swift's static dispatch), for a type that conforms and
        // has no member of the name itself: `Titled$shout(post, Post$$Titled)`.
        if let Some((func, local)) = self.protocol_member(recv, &member.name) {
            return self.protocol_member_call(expr, call, recv, member, func, local);
        }
        match recv {
            Ty::View(kind) if !optional => self.modifier(expr, call, *kind, member, recv, task_allowed),
            Ty::Adt(def, targs)
                if !optional
                    && member.name == "with"
                    && matches!(self.out.defs[*def].kind, DefKind::Struct(_)) =>
            {
                let (def, targs) = (*def, targs.clone());
                self.with_update(expr, call, def, targs)
            }
            // `v.rounded()` of a value Bloom could not type (an untyped closure parameter, a TS
            // value of no type or a JS primitive's): a Bloom method JS does not have, which TS
            // would keep as written and which would throw when it runs ("v.rounded is not a
            // function"). A TS value's list methods are the arm below's.
            recv @ (Ty::Unknown | Ty::Foreign(_))
                if untyped_value(recv)
                    && (SWIFT_ONLY_VALUE_MEMBERS.contains(&member.name.as_str())
                        || (matches!(recv, Ty::Unknown)
                            && SWIFT_ONLY_MEMBERS.contains(&member.name.as_str()))) =>
            {
                self.report(
                    Diagnostic::error(
                        "B0601",
                        member.span,
                        format!("`.{}` is Bloom's, and this value's type is not known here", member.name),
                    )
                    .label("JS has no such method, so it would throw when it runs")
                    .help(format!(
                        "give the value its type (`{{ v: Float in … }}` for a closure's parameter, \
                         `let x: Float = …`), and `.{}` is the type's",
                        member.name
                    ))
                    .spec("47-the-foreign-boundary"),
                );
                self.args_unchecked(call);
                Ty::Unknown
            }
            // `trends.enumerated()` on a TS value Bloom could not type (`Foreign`): a Bloom list's
            // method JS does not have, which would throw at run time ("enumerated is not a
            // function"). TS's own members (`map`, `filter`, `slice`) stay TS's to check.
            Ty::Foreign(text)
                if SWIFT_ONLY_MEMBERS.contains(&member.name.as_str())
                    && !super::is_element(&Ty::Foreign(text.clone())) =>
            {
                let help = format!(
                    "give it its Bloom type first (`let items: [Item] = …`), and `.{}` is the list's",
                    member.name
                );
                self.report(
                    Diagnostic::error(
                        "B0601",
                        member.span,
                        format!(
                            "`.{}` is a Bloom list's, and this is a TS value Bloom could not type",
                            member.name
                        ),
                    )
                    .label("a JS array has no such method")
                    .help(help)
                    .spec("47-the-foreign-boundary"),
                );
                self.args_unchecked(call);
                Ty::Unknown
            }
            Ty::Foreign(_) | Ty::Adt(..) => {
                let field = self.member(&call.callee, recv, member, object_span);
                self.out.types.insert(call.callee.id, field.clone());
                self.value_call(expr, call, &field)
            }
            Ty::Unknown => {
                self.args_unchecked(call);
                Ty::Unknown
            }
            _ => self.method_call(expr, call, recv, member),
        }
    }

    fn protocol_member_call(
        &mut self,
        expr: &Expr,
        call: &Call,
        recv: &Ty,
        member: &Ident,
        func: Rc<str>,
        local: LocalId,
    ) -> Ty {
        let fn_ty = self.out.locals[local].ty.clone();
        let Ty::Fn(f) = self.instantiate(&fn_ty) else { return Ty::Unknown };
        let Some((first, params)) = f.params.split_first() else { return Ty::Unknown };
        self.used(&func, member.span);
        if !self.unify(&first.ty, recv) {
            self.mismatch(member.span, recv, &first.ty);
        }
        self.throwing_call(expr.span, &f);
        self.witnesses_of(expr, member.span, &f);
        let rest = FnTy { params: params.to_vec(), ..(*f).clone() };
        let (order, rest_args) = self.bloom_args(call, &rest, false);
        self.task_signal(expr, &rest.params, &order);
        // The member as the call sees it, its receiver given: what each argument crosses as (`ParamTy::null`).
        self.out.types.entry(call.callee.id).or_insert_with(|| Ty::Fn(Rc::new(rest.clone())));
        if matches!(self.resolve(recv), Ty::Any(_))
            && let ExprKind::Field(object, _) = &call.callee.kind
        {
            self.out.opened.insert(object.id);
        }
        self.out.calls.insert(expr.id, CallRes::Extension { func, order, rest: rest_args });
        if f.is_async { Ty::Async(Box::new(f.ret.clone())) } else { f.ret.clone() }
    }

    fn environment_key_value(&mut self, expr: &Expr, call: &Call) -> Ty {
        let (Some(name), Some(default)) = (
            call.args.iter().find(|a| a.label.is_none()),
            call.args.iter().find(|a| a.label.as_ref().is_some_and(|l| l.name == "default")),
        ) else {
            self.report(
                Diagnostic::error("B0207", call.callee.span, "`EnvironmentKey` takes a name and its default")
                    .label("`EnvironmentKey(\"session\", default: …)`")
                    .help("write `EnvironmentKey(\"session\", default: value)`")
                    .spec("74-environment"),
            );
            self.args_unchecked(call);
            return Ty::Unknown;
        };
        self.expr(&name.value, Some(&Ty::Str));
        let ty = self.expr(&default.value, None);
        let ty = self.zonk(&ty);
        self.out.calls.insert(expr.id, CallRes::EnvironmentKey);
        self.env_values.insert(expr.id, ty.clone());
        let text = crate::check::members::ts_text(&self.out.defs, &ty).unwrap_or_else(|| "unknown".into());
        Ty::Foreign(format!("import(\"@oxy.so/bloom-language\").EnvironmentKey<{text}>").into())
    }

    /// `Model(…)`: a class's `init` (`T$$init`), or `new T()` when it has none.
    fn construct_class(&mut self, expr: &Expr, call: &Call, def: DefId, name: &str) -> Ty {
        let init = crate::extensions::mangle(name, "init", true);
        if let Some(local) = self.lookup(&init) {
            self.out.names.insert(call.callee.id, NameRes::Local(local));
            let ty = self.out.locals[local].ty.clone();
            let ty = self.instantiate(&ty);
            return self.value_call(expr, call, &ty);
        }
        if !call.args.is_empty() || call.trailing.is_some() {
            self.report(
                Diagnostic::error(
                    "B0207",
                    call.callee.span,
                    format!("class `{name}` has no `init` taking arguments"),
                )
                .label("its fields start at their values")
                .help(format!("write `{name}()`, or add `init(…)` to it"))
                .spec("49-classes-and-observable-models"),
            );
            self.args_unchecked(call);
        }
        self.out.calls.insert(expr.id, CallRes::New(def));
        let count = self.out.defs[def].generics.len();
        let args = (0..count).map(|_| self.fresh()).collect();
        Ty::Adt(def, args)
    }

    /// `x.m(…)` with `m` an extension method of `x`'s type (`crate::extensions`), unless the
    /// type has a field, a built-in method or a modifier of that name.
    /// The element of a dictionary or a set whose sequence method `member` is (`d.map`,
    /// `d.sorted(by:)`, `s.filter`): `(key: K, value: V)`, or the set's element.
    /// `expr` read as the array of its elements (`elements_of`), through its parentheses (where a
    /// range literal is built as that array).
    fn elements_of(&mut self, expr: &Expr, own: Ty) {
        self.out.elements_of.insert(expr.id, own.clone());
        if let ExprKind::Paren(inner) = &expr.kind
            && matches!(own, Ty::Range(..))
        {
            self.elements_of(inner, own);
        }
    }

    fn sequence_element(&mut self, recv: &Ty, member: &Ident, call: &Call) -> Option<Ty> {
        let labelled = |label: &str| {
            call.args.iter().any(|a| a.label.as_ref().is_some_and(|l| l.name == label))
                || (call.args.is_empty() && call.trailing.is_some())
        };
        let (elem, set) = match self.resolve(recv) {
            Ty::Map(value) => (Ty::entry(Ty::Str, *value), false),
            Ty::Dict(key, value) | Ty::JsMap(key, value) => (Ty::entry(*key, *value), false),
            Ty::Set(elem) => (*elem, true),
            // A range's members are its `Int`s' array's, but its own `contains(x)` (two bounds).
            Ty::Range(bound, closed) => {
                if member.name == "contains" && !labelled("where") {
                    return None;
                }
                // `extension ClosedRange { func describe() … }`: the range's own member.
                let range = Ty::Range(bound.clone(), closed);
                if self.extension_fn(&range, &member.name, false).is_some() {
                    return None;
                }
                let ExprKind::Field(object, _) = &call.callee.kind else { return None };
                return Some(self.range_elements(object, member.span, &bound, closed));
            }
            _ => return None,
        };
        let sequence = match member.name.as_str() {
            "map" | "compactMap" | "flatMap" | "filter" | "sorted" | "reduce" | "forEach" | "allSatisfy"
            | "enumerated" | "reversed" => true,
            "contains" | "first" | "count" => labelled("where"),
            // A set's `min()` and `max()` are its elements' (a `Comparable` element).
            "min" | "max" => set || labelled("by"),
            _ => false,
        };
        sequence.then_some(elem)
    }

    pub(super) fn extension_call(
        &mut self,
        expr: &Expr,
        call: &Call,
        recv: &Ty,
        member: &Ident,
    ) -> Option<Ty> {
        let shadowed = match recv {
            _ if swift_builtin(recv, &member.name, call).is_some() => true,
            Ty::Adt(def, _) => self.out.defs[*def].fields().iter().any(|f| f.name == member.name),
            Ty::View(_) | Ty::Foreign(_) | Ty::Unknown => true,
            // Swift's `s.contains(regex)` and `s.split(separator: regex)`: the standard
            // library's `Regex` overloads of the string's own methods.
            Ty::Str if member.name == "contains" && self.regex_arg(call) => false,
            // `xs.min(by:)` / `xs.max(by:)`: the standard library's; `xs.min()` is the list's own.
            Ty::List(_) if matches!(member.name.as_str(), "min" | "max") => {
                call.args.is_empty() && call.trailing.is_none()
            }
            Ty::Str
                if member.name == "split"
                    && call.args.iter().any(|a| a.label.as_ref().is_some_and(|l| l.name == "separator")) =>
            {
                false
            }
            // `xs.contains(where: { … })` and `xs.contains { … }` (Swift's): the standard
            // library's, beside `contains(x)`.
            Ty::List(_)
                if member.name == "contains"
                    && (call.args.iter().any(|a| a.label.as_ref().is_some_and(|l| l.name == "where"))
                        || (call.args.is_empty() && call.trailing.is_some())) =>
            {
                false
            }
            other => method_names(other).contains(&member.name.as_str()),
        };
        if shadowed {
            return None;
        }
        let (func, local) = match self.extension_fn(recv, &member.name, false) {
            Some(found) => found,
            // `x.formatted(digits: 2)` beside `formatted(currency:)`: the overload its labels name.
            None => {
                let owner = self.extension_owner(recv)?;
                let base = crate::extensions::mangle(&owner, &member.name, false);
                let local = self.overload(&base, call, true)?;
                let Some(local) = local else { return Some(Ty::Unknown) };
                (self.out.locals[local].name.as_str().into(), local)
            }
        };
        let fn_ty = self.out.locals[local].ty.clone();
        let Ty::Fn(f) = self.instantiate(&fn_ty) else { return None };
        let (first, params) = f.params.split_first()?;
        self.used(&func, member.span);
        if !self.unify(&first.ty, recv) {
            self.mismatch(member.span, recv, &first.ty);
        }
        // A `mutating func` (its `self` is `inout`): the receiver is a `var`'s place, written back.
        if first.inout
            && let ExprKind::Field(object, _) | ExprKind::OptField(object, _) = &call.callee.kind
        {
            let target = AssignStmt {
                target: (**object).clone(),
                op: AssignOp::Set,
                value: Expr { id: ExprId(u32::MAX), kind: ExprKind::Error, span: object.span },
                span: call.callee.span,
            };
            self.mutating_receiver = Some(true);
            self.assign(&target);
            self.mutating_receiver = None;
            match self.out.assigns.remove(&call.callee.span) {
                Some(res) => {
                    self.out.mutating_receivers.insert(expr.id, res);
                }
                None => {
                    self.report(
                        Diagnostic::error(
                            "B0403",
                            object.span,
                            format!("`{}` is `mutating`: it changes a `var`, and this is none", member.name),
                        )
                        .label("not a `var`'s place")
                        .help("copy it into a `var` first: `var next = …`, then `next.m(…)`")
                        .spec("44-structs"),
                    );
                }
            }
        }
        self.throwing_call(expr.span, &f);
        self.witnesses_of(expr, member.span, &f);
        let rest = FnTy { params: params.to_vec(), ..(*f).clone() };
        let (order, rest_args) = self.bloom_args(call, &rest, false);
        self.task_signal(expr, &rest.params, &order);
        // The member as the call sees it, its receiver given: what each argument crosses as (`ParamTy::null`).
        self.out.types.entry(call.callee.id).or_insert_with(|| Ty::Fn(Rc::new(rest.clone())));
        self.out.calls.insert(expr.id, CallRes::Extension { func, order, rest: rest_args });
        Some(if f.is_async { Ty::Async(Box::new(f.ret.clone())) } else { f.ret.clone() })
    }

    /// Whether a call's one argument is a `Regex` (a name or a field holding one, or a
    /// `Regex(…)` built in place), read without checking it: what picks `String.contains(_: Regex)`.
    fn regex_arg(&self, call: &Call) -> bool {
        let [arg] = call.args.as_slice() else { return false };
        if arg.label.is_some() {
            return false;
        }
        let mut value = &arg.value;
        // `s.contains(try! Regex("…"))`: through `try`, `try!` and parentheses.
        while let ExprKind::Try(inner) | ExprKind::Paren(inner) | ExprKind::Throwing(_, inner) = &value.kind {
            value = inner;
        }
        let is_regex =
            |ty: &Ty| matches!(self.resolve(ty), Ty::Adt(def, _) if self.out.defs[def].name == "Regex");
        match &value.kind {
            ExprKind::Name(name) => self.lookup(name).is_some_and(|l| is_regex(&self.out.locals[l].ty)),
            ExprKind::Call(c) => {
                matches!(&c.callee.kind, ExprKind::Name(n) if n == "Regex")
                    || matches!(&c.callee.kind, ExprKind::Field(object, _) if matches!(&object.kind, ExprKind::Name(n) if n == "Regex"))
            }
            _ => false,
        }
    }

    /// What `?.` reaches: the value of an optional; `None` (reported) when `ty` is never `none`.
    fn optional_target(&mut self, ty: &Ty, span: Span, fix: (Span, &str)) -> Option<Ty> {
        match self.resolve(ty) {
            Ty::Option(inner) => Some(self.resolve(&inner)),
            Ty::Foreign(_) | Ty::Unknown => None,
            // `f?()` of a function that is always there: nothing to read as written.
            other if fix.1.is_empty() => {
                self.report(
                    Diagnostic::error(
                        "B0201",
                        span,
                        format!("`?.` reads an optional, and this is {}", self.show(&other)),
                    )
                    .label("never `none`")
                    .help("call it: `f(…)`")
                    .fix(fix.0, fix.1)
                    .spec("45-enums-option-and-result"),
                );
                None
            }
            // `post?.title()` of a `Post`: read as `.`, which `fmt --fix` and `migrate` write.
            other => {
                let shown = self.show(&other);
                self.warn_optional_chain(span, &shown, fix.0);
                None
            }
        }
    }

    /// `Map(entries)` / `Set(values)`, or empty: `Map()`, `Map<K, V>()`, typed by
    /// what is expected when the type is not written.
    fn collection(
        &mut self,
        expr: &Expr,
        call: &Call,
        map: bool,
        written: Option<Ty>,
        expected: Option<&Ty>,
    ) -> Ty {
        let ty = match written.or_else(|| expected.map(|e| self.resolve(e))) {
            Some(Ty::Option(inner)) => self.resolve(&inner),
            Some(ty @ (Ty::JsMap(..) | Ty::Set(_) | Ty::Unknown)) => ty,
            _ if map => Ty::JsMap(Box::new(self.fresh()), Box::new(self.fresh())),
            _ => Ty::Set(Box::new(self.fresh())),
        };
        let items = match &ty {
            Ty::JsMap(k, v) => Ty::List(Box::new(Ty::entry((**k).clone(), (**v).clone()))),
            Ty::Set(t) => Ty::List(t.clone()),
            _ => Ty::Unknown,
        };
        if call.args.len() > 1
            || call.trailing.is_some()
            || call.args.iter().any(|a| a.label.is_some() || a.spread)
        {
            let what = if map {
                "`Map(entries)` takes one list of `(key, value)`"
            } else {
                "`Set(values)` takes one list"
            };
            self.report(
                Diagnostic::error("B0207", call.callee.span, what)
                    .label("one positional argument, or none")
                    .help("pass one value, or none")
                    .spec("12-standard-library-surface-draft"),
            );
        }
        if let Some(arg) = call.args.first() {
            self.expr(&arg.value, Some(&items));
        }
        self.out.calls.insert(expr.id, CallRes::Collection(ty.clone()));
        ty
    }

    /// `catching { … }`: runs the block; its value is `ok`, and what TS code in it threw is
    /// `err` (an `Error`). The block is inlined, so it cannot `return`.
    fn catching(&mut self, expr: &Expr, call: &Call) -> Ty {
        let Some(block) = call.trailing.as_deref().filter(|c| c.params.is_empty() && call.args.is_empty())
        else {
            self.report(
                Diagnostic::error("B0207", call.callee.span, "`catching` takes a block: `catching { … }`")
                    .label("a trailing block, no arguments")
                    .help("write `catching { … }`, a trailing block and no arguments")
                    .spec("12-standard-library-surface-draft"),
            );
            self.args_unchecked(call);
            return Ty::Unknown;
        };
        if let Some(ret) = block.body.iter().find(|s| matches!(s.kind, StmtKind::Return(_))) {
            self.report(
                Diagnostic::error("B0207", ret.span, "`return` inside `catching { … }`")
                    .label("the block's last line is its value")
                    .help("end the block with its value instead of `return` (its last line is what `catching` gives)")
                    .spec("12-standard-library-surface-draft"),
            );
        }
        self.closure_throws = true;
        let ty = self.closure(block, None, false);
        self.out.calls.insert(expr.id, CallRes::Catching);
        let value = match self.resolve(&ty) {
            Ty::Fn(f) => f.ret.clone(),
            _ => Ty::Unknown,
        };
        Ty::Result(Box::new(value), Box::new(Ty::JsError))
    }

    /// `min(a, b, …)`, `max`, `abs(x)`, `round`, `floor`, `ceil`: the prelude's numbers.
    fn math(&mut self, expr: &Expr, call: &Call, name: &str) -> Ty {
        let name: &'static str = match name {
            "min" => "min",
            "max" => "max",
            "abs" => "abs",
            "round" => "round",
            "floor" => "floor",
            _ => "ceil",
        };
        let many = matches!(name, "min" | "max");
        if call.trailing.is_some()
            || call.args.iter().any(|a| a.label.is_some())
            || (!many && call.args.len() != 1)
            || (many && call.args.len() < 2 && !call.args.iter().any(|a| a.spread))
        {
            let what = if many {
                format!("`{name}` takes two or more numbers (or `..xs`)")
            } else {
                format!("`{name}` takes one number")
            };
            self.report(
                Diagnostic::error("B0207", call.callee.span, what)
                    .label("its arguments")
                    .help("pass the arguments its signature takes")
                    .spec("12-standard-library-surface-draft"),
            );
        }
        let mut ty = Ty::Int;
        for arg in &call.args {
            let t = self.expr(&arg.value, None);
            let t = match self.resolve(&t) {
                Ty::List(e) if arg.spread => self.resolve(&e),
                other => other,
            };
            match t {
                Ty::Float => ty = Ty::Float,
                Ty::Int | Ty::Unknown => {}
                other => self.operand_error(arg.value.span, &format!("`{name}`"), &other),
            }
        }
        self.out.calls.insert(expr.id, CallRes::Math(name));
        match name {
            "round" | "floor" | "ceil" => Ty::Int,
            _ => ty,
        }
    }

    /// Checks the arguments of a call that already failed, so their own errors show.
    fn args_unchecked(&mut self, call: &Call) {
        for arg in &call.args {
            self.boundary(&arg.value, None);
        }
        if let Some(trailing) = &call.trailing {
            self.closure(trailing, None, true);
        }
    }

    /// Positional arguments of fixed types (prelude functions, methods).
    /// Checks the arguments against `params`: whether one is a function that throws (a function
    /// named, or a closure whose `try` nothing in it catches).
    /// `Slot()`: no arguments; a view (an embedded TS element on TS).
    fn slot(&mut self, expr: &Expr, call: &Call) -> Ty {
        self.out.calls.insert(expr.id, CallRes::Slot);
        if !call.args.is_empty() || call.trailing.is_some() {
            let span = call
                .args
                .first()
                .map_or_else(|| call.trailing.as_deref().map_or(call.callee.span, |c| c.span), |a| a.span);
            self.report(
                Diagnostic::error("B0207", span, "`Slot` takes no arguments")
                    .label("the route below the layout is what it draws")
                    .help("write `Slot()`")
                    .spec("9-navigation"),
            );
        }
        for arg in &call.args {
            self.expr(&arg.value, None);
        }
        if let Some(trailing) = &call.trailing {
            self.closure(trailing, None, false);
        }
        Ty::View(Some("embed"))
    }

    /// `Redirect(to: href)`: one `to:`, a `String` path; a view (an embedded TS element on TS).
    fn redirect(&mut self, expr: &Expr, call: &Call) -> Ty {
        self.out.calls.insert(expr.id, CallRes::Redirect);
        let well_formed = call.trailing.is_none()
            && matches!(call.args.as_slice(), [arg] if !arg.spread && arg.label.as_ref().is_some_and(|l| l.name == "to"));
        if !well_formed {
            let span = call.args.first().map_or(call.callee.span, |a| a.span);
            self.report(
                Diagnostic::error("B0207", span, "`Redirect` takes one argument, `to:`, the path to go to")
                    .label("not `to: path`")
                    .help("write `Redirect(to: \"/login\")`")
                    .spec("9-navigation"),
            );
        }
        for arg in &call.args {
            let ty = self.expr(&arg.value, Some(&Ty::Str));
            if well_formed && !self.coerce(&ty, &Ty::Str) {
                self.mismatch(arg.value.span, &ty, &Ty::Str);
            }
        }
        if let Some(trailing) = &call.trailing {
            self.closure(trailing, None, false);
        }
        Ty::View(Some("embed"))
    }

    /// `push(href: path)`, `replace(href: path)`: the language router's moves, unless a function
    /// of that name in scope takes an `href:` itself (the file's own wins). The standard library's
    /// `push(route)` of a `Routable` takes its route unlabelled, so the label tells them apart.
    fn href_move(&self, name: &str, call: &Call) -> bool {
        if !matches!(name, "push" | "replace")
            || call.trailing.is_some()
            || !matches!(call.args.as_slice(), [arg] if !arg.spread && arg.label.as_ref().is_some_and(|l| l.name == "href"))
        {
            return false;
        }
        let own = |ty: &Ty| match self.resolve(ty) {
            Ty::Fn(f) => f.params.iter().any(|p| p.labelled && p.name.as_deref() == Some("href")),
            _ => false,
        };
        match self.lookup(name) {
            Some(local) => !own(&self.out.locals[local].ty),
            None => true,
        }
    }

    fn positional(&mut self, call: &Call, params: &[Ty]) -> bool {
        self.positional_in(call, params, false)
    }

    /// [`Self::positional`], the first argument checked last when `first_last`: `xs.reduce(0, +)`
    /// over `[Double]` types its initial `0` by what the combining function makes it (Swift's
    /// literal in context), not `Int` before the function is seen.
    fn positional_in(&mut self, call: &Call, params: &[Ty], first_last: bool) -> bool {
        let count = call.args.len() + usize::from(call.trailing.is_some());
        if count != params.len() {
            let span = call.args.first().map_or(call.callee.span, |a| a.span);
            self.report(
                Diagnostic::error(
                    "B0207",
                    span,
                    format!("this takes {} argument(s), not {count}", params.len()),
                )
                .label("wrong number of arguments")
                .help("pass its parameters in order (`f(a, b)`), a labelled one by its label (`f(a, of: b)`)")
                .spec("5-values-functions-and-closures"),
            );
        }
        let throws = |this: &Self, ty: &Ty| matches!(this.resolve(ty), Ty::Fn(f) if f.throws);
        let mut throwing = false;
        for (index, (arg, ty)) in call.args.iter().zip(params).enumerate() {
            if first_last && index == 0 {
                continue;
            }
            self.expr(&arg.value, Some(ty));
            // A throwing function given by any expression (`map(h.f)`, `map((load))`), by its type.
            throwing |= match (&arg.value.kind, self.out.names.get(&arg.value.id)) {
                (ExprKind::Name(_), Some(NameRes::Local(local))) => throws(self, &self.out.locals[*local].ty),
                (ExprKind::Closure(c), _) => self.throwing_closures.contains(&c.span),
                _ => self.out.types.get(&arg.value.id).cloned().is_some_and(|ty| throws(self, &ty)),
            };
        }
        if let (Some(trailing), Some(ty)) = (&call.trailing, params.get(call.args.len())) {
            let closure = self.closure(trailing, Some(ty), false);
            if !self.coerce(&closure, ty) {
                self.mismatch(trailing.span, &closure, ty);
            }
            throwing |= throws(self, &closure);
        }
        if first_last && let (Some(arg), Some(ty)) = (call.args.first(), params.first()) {
            self.expr(&arg.value, Some(ty));
        }
        throwing
    }

    /// `fail(e)`: throws `e` from a closure TS calls (or `catching { … }`'s block),
    /// where a thrown error is how TS hears of it. Elsewhere a failure is a value.
    fn fail(&mut self, expr: &Expr, call: &Call) -> Ty {
        self.out.calls.insert(expr.id, CallRes::Fail);
        self.positional(call, &[Ty::JsError]);
        if !self.frames.last().is_some_and(|f| f.throws) {
            let ret = self.frames.last().map(|f| self.resolve(&f.ret));
            let help = match ret {
                Some(Ty::Result(..)) => "return the error: `return err(e)`".to_string(),
                _ => "return a `Result` and `return err(e)`; only a closure TS calls throws".to_string(),
            };
            self.report(
                Diagnostic::error("B0222", expr.span, "`fail(e)` throws, and nothing here catches a throw")
                    .label("not a closure TS calls, nor `catching { … }`")
                    .help(help)
                    .spec("8-effects-tasks-and-concurrency"),
            );
        }
        Ty::Never
    }

    /// In a `.task`, work that takes a cancellation (`cancellation: TaskSignal?`) and is given
    /// none takes the task's, as Swift's child work is cancelled with its task.
    fn task_signal(&mut self, expr: &Expr, params: &[ParamTy], order: &[Option<usize>]) {
        if self.frames.iter().any(|frame| frame.task)
            && let Some(slot) = params.iter().position(|p| {
                p.labelled
                    && p.name.as_deref() == Some("cancellation")
                    && matches!(&p.ty, Ty::Option(inner) if matches!(&**inner, Ty::Foreign(t) if &**t == "AbortSignal"))
            })
            && order.get(slot) == Some(&None)
        {
            self.out.implicit_signals.insert(expr.id, slot);
        }
    }

    /// Calling a value of type `ty`: a Bloom function, a TS function, or a foreign value.
    fn value_call(&mut self, expr: &Expr, call: &Call, ty: &Ty) -> Ty {
        match self.resolve(ty) {
            Ty::Fn(f) if f.ts => {
                self.ts_args(expr, call, &f);
                f.ret.clone()
            }
            Ty::Fn(f) => {
                self.throwing_call(expr.span, &f);
                self.witnesses_of(expr, call.callee.span, &f);
                // A generic result met with what is expected first (`Mutation<String, String>`
                // for `Mutation(…) { name in … }`), so the closures are checked in that context,
                // as Swift checks them, and a later coercion (`String` to `String?`) does not fix
                // a type argument.
                if let Some(expected) = self.call_expected.remove(&expr.id)
                    && contains_var(&self.zonk(&f.ret))
                    && matches!(self.resolve(&expected), Ty::Adt(..))
                    && matches!(self.resolve(&f.ret), Ty::Adt(..))
                {
                    let _ = self.unify(&f.ret, &expected);
                }
                let (order, rest) = self.bloom_args(call, &f, false);
                self.task_signal(expr, &f.params, &order);
                self.out.calls.insert(expr.id, CallRes::Bloom { order, rest });
                if f.is_async { Ty::Async(Box::new(f.ret.clone())) } else { f.ret.clone() }
            }
            // A value typed a TS component (`let Playground: ComponentType? = …`): drawn as an
            // element (`createElement(Playground)`), as an imported TS component is; its props are
            // TS's to check.
            Ty::Foreign(text)
                if crate::ts::is_component_type(&text) || self.component_aliases.contains(&*text) =>
            {
                self.component_call(expr, call, &Ty::Foreign("".into()))
            }
            // `navigate("/t/[name]", name: term)()`: a place to go, called, goes there now through
            // the app's router, as a press of it does. It takes nothing and gives nothing.
            Ty::Foreign(text) if &*text == "Navigation" => {
                self.out.calls.insert(expr.id, CallRes::Ts);
                self.args_unchecked(call);
                if !call.args.is_empty() || call.trailing.is_some() {
                    self.report(
                        Diagnostic::error(
                            "B0207",
                            call.callee.span,
                            "a `navigate(…)` takes no arguments when called",
                        )
                        .label("written with some")
                        .help(
                            "give the route's values to `navigate` itself: `navigate(\"/p/[id]\", id: id)()`",
                        )
                        .spec("9-navigation"),
                    );
                }
                Ty::Unit
            }
            Ty::Foreign(text) => {
                self.out.calls.insert(expr.id, CallRes::Ts);
                // A literal given to a TS function Bloom cannot read (`StyleSheet.create(video:
                // { minHeight: web ? "var(…)" : 384 })`): TS's to check against the parameter, as
                // any literal where a TS type is expected, element by element.
                let positional = call.args.iter().filter(|a| a.label.is_none() && !a.spread).count();
                let mut index = 0;
                for arg in &call.args {
                    let context = if arg.spread || !super::literal_shaped(&arg.value) || text.is_empty() {
                        None
                    } else if let Some(label) = &arg.label {
                        Some(format!(
                            "NonNullable<Parameters<{text}>[{positional}]>[{}]",
                            crate::emit::string_literal(&label.name)
                        ))
                    } else {
                        Some(format!("NonNullable<Parameters<{text}>[{index}]>"))
                    };
                    if arg.label.is_none() && !arg.spread {
                        index += 1;
                    }
                    let context = context.map(|c| Ty::Foreign(c.into()));
                    self.boundary(&arg.value, context.as_ref());
                }
                if let Some(trailing) = &call.trailing {
                    self.closure(trailing, None, true);
                }
                foreign_of(&text, |t| format!("ReturnType<{t}>"))
            }
            // A TS value callable by its call signatures beside its members (zustand's store
            // hook: `useStore()`, `useStore { s in s.items }`, `useStore.getState()`), as a Swift
            // value with `callAsFunction` overloads is: the signature the arguments fit, by count
            // (TS's overloads differ in it), first one first; generic, so `U` is the closure's.
            Ty::Adt(def, args) if self.out.defs[def].fields().iter().any(|f| f.name == crate::ts::CALL) => {
                let named = call.args.iter().any(|a| a.label.is_some());
                let given = call.args.iter().filter(|a| a.label.is_none()).count()
                    + usize::from(named)
                    + usize::from(call.trailing.is_some());
                let signatures: Vec<Ty> = self.out.defs[def]
                    .fields()
                    .iter()
                    .filter(|f| f.name == crate::ts::CALL)
                    .map(|f| substitute(&f.ty, &args))
                    .collect();
                let fits = |ty: &Ty| match ty {
                    Ty::Fn(f) => {
                        let required = f.params.iter().filter(|p| !p.optional && !p.rest).count();
                        required <= given && (given <= f.params.len() || f.params.iter().any(|p| p.rest))
                    }
                    _ => false,
                };
                let chosen = signatures.iter().find(|t| fits(t)).or(signatures.last()).cloned();
                let ty = chosen.map_or(Ty::Unknown, |t| self.instantiate(&t));
                self.value_call(expr, call, &ty)
            }
            Ty::Unknown => {
                self.args_unchecked(call);
                Ty::Unknown
            }
            // `like(id)` of a value whose type has a `callAsFunction` (Swift's): that member,
            // `Mutation$callAsFunction(like, id)`, an overload by the call's labels included.
            other @ Ty::Adt(..) if self.callable_as_function(&other) => {
                let member = Ident { name: CALL_AS_FUNCTION.into(), span: call.callee.span };
                let as_member = callable_call(call);
                self.out.callable_calls.insert(expr.id);
                let ret = self.extension_call(expr, &as_member, &other, &member).unwrap_or(Ty::Unknown);
                if let Some(CallRes::Extension { func, .. }) = self.out.calls.get(&expr.id).cloned() {
                    self.observe(&call.callee, super::Read::Member(func.to_string()));
                }
                ret
            }
            other => {
                self.report(
                    Diagnostic::error(
                        "B0208",
                        call.callee.span,
                        format!("{} cannot be called", self.show(&other)),
                    )
                    .label("not a function")
                    .help("call a function, a struct or an enum case")
                    .spec("5-values-functions-and-closures"),
                );
                self.args_unchecked(call);
                Ty::Unknown
            }
        }
    }

    /// Named arguments in any order after the positional ones (spec 5);
    /// a trailing closure is the next parameter that takes a function.
    /// `props`: a view's call, where `..r` spreads a record's fields as its props (JSX's
    /// `{...r}`); a later prop of the same name wins.
    /// `T.m(…)` with `m` a static function of an extension of `T`, an overload by the call's
    /// labels included (`T$$make$0$from`).
    fn static_call_member(&mut self, call: &Call, type_name: &str, name: &Ident) -> Option<Ty> {
        let base = crate::extensions::mangle(crate::extensions::key(type_name), &name.name, true);
        if self.lookup(&base).is_none()
            && let Some(found) = self.overload(&base, call, false)
        {
            let Some(local) = found else { return Some(Ty::Unknown) };
            let func: Rc<str> = self.out.locals[local].name.as_str().into();
            self.used(&func, name.span);
            self.out.fields.insert(call.callee.id, FieldRes::Static(func));
            let ty = self.out.locals[local].ty.clone();
            return Some(self.instantiate(&ty));
        }
        self.static_member(&call.callee, type_name, name)
    }

    /// The overloads of `base` in scope, as Swift writes them (`describe(count:)`).
    pub(super) fn overloads_of(&self, base: &str) -> Vec<String> {
        let mut shown: Vec<String> = self
            .overload_locals(base)
            .into_iter()
            .map(|l| crate::extensions::overload_display(&self.out.locals[l].name))
            .collect();
        shown.sort();
        shown
    }

    /// The extension `init` of the struct `name` whose labels `call` fits (its defaults left out,
    /// a trailing closure taking its last function parameter), the one leaving out fewest.
    fn fitting_init(&self, name: &str, call: &Call) -> Option<LocalId> {
        let base = crate::extensions::mangle(name, "init", true);
        let prefix = format!("{base}$");
        let mut names: Vec<&String> = self
            .scopes
            .iter()
            .flat_map(|s| s.keys())
            .filter(|k| **k == base || k.starts_with(&prefix))
            .collect();
        names.sort();
        names.dedup();
        let mut fitting: Vec<(usize, LocalId)> = names
            .into_iter()
            .filter_map(|n| self.lookup(n))
            .filter_map(|local| {
                let Ty::Fn(f) = self.resolve(&self.out.locals[local].ty) else { return None };
                self.fits_labels(call, &f.params).map(|defaulted| (defaulted, local))
            })
            .collect();
        fitting.sort_by_key(|(defaulted, _)| *defaulted);
        match fitting.as_slice() {
            [(_, local)] => Some(*local),
            [(a, local), (b, _), ..] if a < b => Some(*local),
            _ => None,
        }
    }

    pub(super) fn overload_locals(&self, base: &str) -> Vec<LocalId> {
        let mut names: Vec<&String> = self
            .scopes
            .iter()
            .flat_map(|s| s.keys())
            .filter(|k| crate::extensions::overload_base(k) == Some(base))
            .collect();
        names.sort();
        names.dedup();
        names.into_iter().filter_map(|n| self.lookup(n)).collect()
    }

    /// Swift's overloading by labels: the overload of `base` a call's labels name (`skip_self`:
    /// a member's, whose first parameter is its receiver). `None` when `base` is not
    /// overloaded; `Some(None)` when no overload, or more than one, fits (reported).
    /// Whether values of `ty` are called as functions: its type has a `callAsFunction` member
    /// (or overloads of one).
    fn callable_as_function(&self, ty: &Ty) -> bool {
        if self.extension_fn(ty, CALL_AS_FUNCTION, false).is_some() {
            return true;
        }
        self.extension_owner(ty).is_some_and(|owner| {
            self.overloaded.contains(&crate::extensions::mangle(&owner, CALL_AS_FUNCTION, false))
        })
    }

    pub(super) fn overload(&mut self, base: &str, call: &Call, skip_self: bool) -> Option<Option<LocalId>> {
        if !self.overloaded.contains(base) {
            return None;
        }
        let mut fitting: Vec<(usize, LocalId)> = Vec::new();
        for local in self.overload_locals(base) {
            let ty = self.out.locals[local].ty.clone();
            let Ty::Fn(f) = self.resolve(&ty) else { continue };
            let params = if skip_self { f.params.get(1..).unwrap_or_default() } else { &f.params[..] };
            if let Some(defaulted) = self.fits_labels(call, params) {
                fitting.push((defaulted, local));
            }
        }
        fitting.sort_by_key(|(defaulted, _)| *defaulted);
        let shown = || -> String {
            let member = crate::extensions::demangle(base).map_or(base, |(_, m, _)| m);
            member.to_string()
        };
        match fitting.as_slice() {
            [(_, local)] => Some(Some(*local)),
            [(a, local), (b, _), ..] if a < b => Some(Some(*local)),
            [] => {
                let written: String = call
                    .args
                    .iter()
                    .map(|a| a.label.as_ref().map_or("_:".to_string(), |l| format!("{}:", l.name)))
                    .collect();
                let candidates = self.overloads_of(base).join("`, `");
                self.report(
                    Diagnostic::error(
                        "B0207",
                        call.callee.span,
                        format!("no `{}` takes the labels `({written})`", shown()),
                    )
                    .label("not one of its overloads")
                    .help(format!("its overloads are `{candidates}`"))
                    .spec("5-values-functions-and-closures"),
                );
                self.args_unchecked(call);
                Some(None)
            }
            _ => {
                let candidates: Vec<String> = fitting
                    .iter()
                    .map(|(_, l)| crate::extensions::overload_display(&self.out.locals[*l].name))
                    .collect();
                self.report(
                    Diagnostic::error(
                        "B0207",
                        call.callee.span,
                        format!("this call of `{}` is ambiguous", shown()),
                    )
                    .label("more than one overload takes these labels")
                    .help(format!("`{}` all fit: write the labels of one in full", candidates.join("`, `")))
                    .spec("5-values-functions-and-closures"),
                );
                self.args_unchecked(call);
                Some(None)
            }
        }
    }

    /// Whether a call's labels fit `params` (by Swift's rules, without checking the values): the
    /// number of defaulted parameters it leaves out, or `None` when it does not fit.
    fn fits_labels(&self, call: &Call, params: &[ParamTy]) -> Option<usize> {
        let mut filled = vec![false; params.len()];
        let rest = params.last().is_some_and(|p| p.rest);
        let mut next = 0;
        for arg in &call.args {
            if arg.spread {
                if rest {
                    continue;
                }
                return None;
            }
            match &arg.label {
                Some(label) => {
                    let slot = params.iter().enumerate().position(|(i, p)| {
                        !filled[i] && !p.positional && p.name.as_deref() == Some(label.name.as_str())
                    })?;
                    filled[slot] = true;
                }
                None => {
                    while next < params.len() && filled[next] {
                        next += 1;
                    }
                    if next >= params.len() || params[next].rest {
                        if rest {
                            continue;
                        }
                        return None;
                    }
                    if params[next].labelled {
                        return None;
                    }
                    filled[next] = true;
                }
            }
        }
        if call.trailing.is_some() {
            let slot = (0..params.len())
                .rev()
                .find(|&i| !filled[i] && matches!(self.resolve(&params[i].ty), Ty::Fn(_)))?;
            filled[slot] = true;
        }
        let mut defaulted = 0;
        for (i, p) in params.iter().enumerate() {
            if !filled[i] {
                if !(p.optional || p.rest) {
                    return None;
                }
                defaulted += 1;
            }
        }
        Some(defaulted)
    }

    fn bloom_args(&mut self, call: &Call, f: &FnTy, props: bool) -> (Vec<Option<usize>>, Vec<usize>) {
        let mut order: Vec<Option<usize>> = vec![None; f.params.len()];
        let mut spread_given = vec![false; f.params.len()];
        let mut rest = Vec::new();
        let rest_slot = f.params.last().filter(|p| p.rest).map(|_| f.params.len() - 1);
        let mut next = 0;
        let mut deferred = Vec::new();
        for (index, arg) in call.args.iter().enumerate() {
            if props && arg.spread && arg.label.is_none() {
                self.spread_arg(arg, f, index, &mut order, &mut spread_given);
                continue;
            }
            // Positional arguments past the others go to the rest parameter.
            if arg.label.is_none()
                && let Some(slot) = rest_slot
                && (arg.spread || (next..slot).all(|i| order[i].is_some()))
            {
                let element = f.params[slot].ty.clone();
                self.rest_arg(arg, &element, false);
                rest.push(index);
                next = slot;
                continue;
            }
            if arg.spread {
                self.spread_not_rest(arg);
                continue;
            }
            let slot = match &arg.label {
                Some(label) => {
                    match f
                        .params
                        .iter()
                        .position(|p| !p.positional && p.name.as_deref() == Some(label.name.as_str()))
                    {
                        Some(slot) => slot,
                        None => {
                            let names: Vec<&str> = f
                                .params
                                .iter()
                                .filter(|p| !p.positional)
                                .filter_map(|p| p.name.as_deref())
                                .collect();
                            let help = closest(&label.name, names.iter().copied())
                                .map(|near| format!("did you mean `{near}:`?"))
                                .unwrap_or_else(|| {
                                    format!(
                                        "the parameters are {}",
                                        names.iter().map(|n| format!("`{n}`")).collect::<Vec<_>>().join(", ")
                                    )
                                });
                            self.report(
                                Diagnostic::error(
                                    "B0207",
                                    label.span,
                                    format!("no parameter is named `{}`", label.name),
                                )
                                .label("unknown label")
                                .help(help)
                                .spec("5-values-functions-and-closures"),
                            );
                            self.boundary(&arg.value, None);
                            continue;
                        }
                    }
                }
                None => {
                    while next < order.len() && order[next].is_some() {
                        next += 1;
                    }
                    if next >= rest_slot.unwrap_or(order.len()) {
                        self.report(
                            Diagnostic::error(
                                "B0207",
                                arg.span,
                                format!("this takes {} argument(s); this one is extra", f.params.len()),
                            )
                            .label("an extra argument")
                            .help("remove it")
                            .fix(arg.span, "")
                            .spec("5-values-functions-and-closures"),
                        );
                        self.boundary(&arg.value, None);
                        continue;
                    }
                    // A `func`'s labelled parameter is named by the call (Swift's labels).
                    if f.params[next].labelled
                        && let Some(name) = f.params[next].name.as_deref()
                    {
                        self.report(
                            Diagnostic::error(
                                "B0207",
                                arg.span,
                                format!("missing argument label `{name}:`"),
                            )
                            .label(format!("this argument is `{name}`"))
                            .help(format!(
                                "write `{name}: …`, or declare the parameter `_ {name}` to call it by position"
                            ))
                            .fix(Span::new(arg.span.start, arg.span.start), format!("{name}: "))
                            .spec("5-values-functions-and-closures"),
                        );
                    }
                    next
                }
            };
            if order[slot].is_some() && !std::mem::take(&mut spread_given[slot]) {
                self.report(
                    Diagnostic::error("B0207", arg.span, "this parameter is given twice")
                        .label("already given")
                        .help("give each parameter once")
                        .spec("5-values-functions-and-closures"),
                );
                continue;
            }
            order[slot] = Some(index);
            let ty = f.params[slot].ty.clone();
            // String literals given for a generic parameter (`choices(["a", "b"], chosen, …)`)
            // are checked after the other arguments: `T` is then what a typed one says (a TS
            // literal union), not the `String` the literals alone would make it.
            if literal_strings(&arg.value) && self.has_var(&ty) {
                deferred.push((index, ty));
                continue;
            }
            // An `inout` parameter takes `&place`, and only it does.
            match (&arg.value.kind, f.params[slot].inout) {
                (ExprKind::InOut(_), true) => {
                    self.inout_allowed.insert(arg.value.id);
                }
                (_, true) => {
                    let name = f.params[slot].name.clone().unwrap_or_default();
                    self.report(
                        Diagnostic::error(
                            "B0406",
                            arg.value.span,
                            format!("`{name}` is `inout`: pass a `var`'s place with `&`"),
                        )
                        .label("written back when the call returns")
                        .fix(Span::new(arg.value.span.start, arg.value.span.start), "&")
                        .help("pass a `var`'s place with `&`: `f(&count)`")
                        .spec("5-values-functions-and-closures"),
                    );
                }
                _ => {}
            }
            self.expr(&arg.value, Some(&ty));
        }
        for (index, ty) in deferred {
            self.expr(&call.args[index].value, Some(&ty));
        }
        if let Some(trailing) = &call.trailing {
            let slot = (0..order.len())
                .rev()
                .find(|&i| order[i].is_none() && matches!(self.resolve(&f.params[i].ty), Ty::Fn(_)));
            // A view's stored `View`/`View?` (`children`, `content`) takes the trailing
            // builder, as Swift's `@ViewBuilder let content: Content` does: its lines are
            // the children, passed as the prop's value.
            let builder = slot.is_none() && props;
            let slot = slot.or_else(|| {
                builder
                    .then(|| {
                        (0..order.len()).rev().find(|&i| {
                            order[i].is_none()
                                && match self.resolve(&f.params[i].ty) {
                                    Ty::View(_) => true,
                                    Ty::Option(inner) => matches!(self.resolve(&inner), Ty::View(_)),
                                    _ => false,
                                }
                        })
                    })
                    .flatten()
            });
            match slot {
                Some(slot) if builder => {
                    order[slot] = Some(call.args.len());
                    self.builder_closure(trailing);
                    self.out.builder_props.insert(trailing.span);
                }
                Some(slot) => {
                    order[slot] = Some(call.args.len());
                    let ty = f.params[slot].ty.clone();
                    let closure = self.closure(trailing, Some(&ty), false);
                    if !self.coerce(&closure, &ty) {
                        self.mismatch(trailing.span, &closure, &ty);
                    }
                }
                None => {
                    self.report(
                        Diagnostic::error("B0207", trailing.span, "no parameter takes this trailing closure")
                            .label(if props {
                                "a trailing closure fills a function parameter, or a view's `View` property"
                            } else {
                                "a trailing closure fills a function parameter"
                            })
                            .help("pass the closure by its label (`f(onTap: { … })`), or give the function a closure parameter last")
                            .spec("5-values-functions-and-closures"),
                    );
                    self.closure(trailing, None, false);
                }
            }
        }
        let missing: Vec<String> = f
            .params
            .iter()
            .zip(&order)
            .filter(|(p, given)| given.is_none() && !p.optional && !p.rest)
            .enumerate()
            .map(|(index, (p, _))| match &p.name {
                Some(name) if !p.positional => format!("`{name}`"),
                _ => format!("the {} (unlabelled)", ordinal(index + 1)),
            })
            .collect();
        if !missing.is_empty() {
            let at = call.args.last().map_or(call.callee.span, |a| a.span);
            self.report(
                Diagnostic::error("B0207", at, format!("missing argument(s): {}", missing.join(", ")))
                    .label("this call leaves them out")
                    .help(format!("pass them: `{}: …`", missing[0].trim_matches('`')))
                    .spec("5-values-functions-and-closures"),
            );
        }
        (order, rest)
    }

    /// `..r` among a view's props: each of the record's fields a prop takes, checked
    /// against it; the record may have more.
    fn spread_arg(
        &mut self,
        arg: &Arg,
        f: &FnTy,
        index: usize,
        order: &mut [Option<usize>],
        spread_given: &mut [bool],
    ) {
        let ty = self.expr(&arg.value, None);
        let fields = match self.resolve(&ty) {
            Ty::Adt(def, targs) if matches!(self.out.defs[def].kind, DefKind::Struct(_)) => self.out.defs
                [def]
                .fields()
                .iter()
                .map(|field| (field.name.clone(), substitute(&field.ty, &targs)))
                .collect::<Vec<_>>(),
            Ty::Unknown => return,
            other => {
                self.report(
                    Diagnostic::error(
                        "B0207",
                        arg.span,
                        format!(
                            "`..` spreads a record's fields as props, and {} is not one",
                            self.show(&other)
                        ),
                    )
                    .label("not a struct or record")
                    .help("spread a record or a struct (`..props`)")
                    .spec("71-views-and-state"),
                );
                return;
            }
        };
        for (name, field) in fields {
            let Some(slot) = f.params.iter().position(|p| p.name.as_deref() == Some(name.as_str())) else {
                continue;
            };
            let param = f.params[slot].ty.clone();
            if !self.coerce(&field, &param) {
                self.mismatch(arg.span, &field, &param);
            }
            order[slot] = Some(index);
            spread_given[slot] = true;
        }
    }

    /// An argument a rest parameter of `element`s takes: one element, or `..xs` of a list of them.
    fn rest_arg(&mut self, arg: &Arg, element: &Ty, ts: bool) {
        let list;
        let ty = if arg.spread {
            list = Ty::List(Box::new(element.clone()));
            &list
        } else {
            element
        };
        if ts {
            self.boundary(&arg.value, Some(ty));
        } else {
            self.expr(&arg.value, Some(ty));
        }
    }

    /// `..value` where no rest parameter takes it.
    fn spread_not_rest(&mut self, arg: &Arg) {
        self.report(
            Diagnostic::error(
                "B0207",
                arg.span,
                "`..` spreads a list into a rest parameter, and none is here",
            )
            .label("no rest parameter takes it")
            .help("a struct spreads into a construction: `S(..s, field: v)`")
            .spec("5-values-functions-and-closures"),
        );
        self.boundary(&arg.value, None);
    }

    /// A TS function: positional arguments in order (a rest parameter takes the
    /// rest), named ones form one options object passed last (spec 5).
    /// The soft context of an argument given for a TS function's constrained type parameter
    /// (`useAnimatedStyle(() => ({ transform: [...] }))`, `<Style extends DefaultStyle>`): a
    /// literal for it, or a closure's result literal, is checked against the constraint, TS's
    /// type, element by element (as any literal where a TS type is expected), while the type
    /// parameter itself is left to TS to infer from it, with no excess-field check.
    fn soft_context(&mut self, f: &FnTy, param: &Ty, value: &Expr) -> Option<Ty> {
        if f.shapes.is_empty() {
            return None;
        }
        match &value.kind {
            ExprKind::Closure(_) => self.soft_callback(f, param),
            _ if super::literal_shaped(value) => self.constraint_of(f, param),
            _ => None,
        }
    }

    /// `param`, a function whose result is a constrained type parameter, with the constraint
    /// as its result.
    fn soft_callback(&mut self, f: &FnTy, param: &Ty) -> Option<Ty> {
        let Ty::Fn(callback) = self.resolve(param) else { return None };
        let ret = self.constraint_of(f, &callback.ret)?;
        Some(Ty::Fn(Rc::new(FnTy { ret, ..(*callback).clone() })))
    }

    /// The constraint of `ty` when it is one of `f`'s constrained type parameters.
    fn constraint_of(&mut self, f: &FnTy, ty: &Ty) -> Option<Ty> {
        let Ty::Var(var) = self.resolve(ty) else { return None };
        f.shapes.iter().find_map(|(param, shape)| match self.resolve(param) {
            Ty::Var(v) if v == var => Some(shape.clone()),
            _ => None,
        })
    }

    fn ts_args(&mut self, expr: &Expr, call: &Call, f: &FnTy) {
        self.out.calls.insert(expr.id, CallRes::Ts);
        let positional: Vec<&Arg> = call.args.iter().filter(|a| a.label.is_none()).collect();
        let named: Vec<&Arg> = call.args.iter().filter(|a| a.label.is_some()).collect();
        let mut slot = 0;
        for arg in &positional {
            let param = f
                .params
                .get(slot.min(f.params.len().saturating_sub(1)))
                .filter(|p| slot < f.params.len() || p.rest);
            if arg.spread {
                // `..xs` fills the rest parameter; the ones before it are given or optional.
                let rest = f.params.iter().position(|p| p.rest).filter(|&r| r >= slot);
                match rest {
                    Some(r) => {
                        let element = f.params[r].ty.clone();
                        self.rest_arg(arg, &element, true);
                        slot = r;
                    }
                    None => self.spread_not_rest(arg),
                }
                continue;
            }
            match param {
                Some(param) => {
                    // A TS optional parameter (`locale?: string`) takes an optional as well, as
                    // TS's `undefined` is `none` (R2); a closure still reads the function type.
                    let ty = match self.resolve(&param.ty) {
                        Ty::Option(_) | Ty::Foreign(_) | Ty::Unknown => param.ty.clone(),
                        _ if param.optional
                            && !param.rest
                            && !matches!(arg.value.kind, ExprKind::Closure(_)) =>
                        {
                            Ty::Option(Box::new(param.ty.clone()))
                        }
                        _ => param.ty.clone(),
                    };
                    match self.soft_context(f, &ty, &arg.value) {
                        Some(soft) => {
                            self.boundary(&arg.value, Some(&soft));
                        }
                        None => {
                            self.boundary(&arg.value, Some(&ty));
                        }
                    }
                }
                None => {
                    self.report(
                        Diagnostic::error(
                            "B0207",
                            arg.span,
                            format!("this takes {} argument(s); this one is extra", f.params.len()),
                        )
                        .label("an extra argument")
                        .fix(arg.span, "")
                        .help("remove it, or give the function a parameter for it")
                        .spec("5-values-functions-and-closures"),
                    );
                    self.boundary(&arg.value, None);
                }
            }
            if !f.params.get(slot).is_some_and(|p| p.rest) {
                slot += 1;
            }
        }
        if !named.is_empty() {
            let options = f.params.get(slot).map(|p| self.resolve(&p.ty));
            match options {
                Some(Ty::Adt(def, targs)) if matches!(self.out.defs[def].kind, DefKind::Struct(_)) => {
                    let fields = self.out.defs[def].fields().to_vec();
                    for arg in &named {
                        let label = arg.label.as_ref().expect("named");
                        match fields.iter().find(|f| f.name == label.name) {
                            Some(field) => {
                                let ty = substitute(&field.ty, &targs);
                                self.boundary(&arg.value, Some(&ty));
                            }
                            None => {
                                self.unknown_field(label, &Ty::Adt(def, targs.clone()));
                                self.boundary(&arg.value, None);
                            }
                        }
                    }
                }
                Some(Ty::Option(inner)) if matches!(self.resolve(&inner), Ty::Adt(..)) => {
                    let inner = self.resolve(&inner);
                    let Ty::Adt(def, targs) = inner else { unreachable!() };
                    let fields = self.out.defs[def].fields().to_vec();
                    for arg in &named {
                        let label = arg.label.as_ref().expect("named");
                        let ty =
                            fields.iter().find(|f| f.name == label.name).map(|f| substitute(&f.ty, &targs));
                        if ty.is_none() {
                            self.unknown_field(label, &Ty::Adt(def, targs.clone()));
                        }
                        self.boundary(&arg.value, ty.as_ref());
                    }
                }
                Some(options) => {
                    // The options object for a constrained type parameter (`StyleSheet.create(
                    // video: { … })`, `<T extends NamedStyles<T>>`): each named value is checked
                    // against its member of the constraint, TS's type, as a literal's fields are.
                    let soft = self.constraint_of(f, &options);
                    for arg in &named {
                        let label = arg.label.as_ref().expect("named");
                        let member = soft.as_ref().and_then(|soft| match soft {
                            Ty::Foreign(path) => Some(Ty::Foreign(
                                format!("{path}[{}]", crate::emit::string_literal(&label.name)).into(),
                            )),
                            _ => None,
                        });
                        self.boundary(&arg.value, member.as_ref());
                    }
                }
                None => {
                    let label = named[0].label.as_ref().expect("named");
                    self.report(
                        Diagnostic::error("B0207", label.span, "this TS function takes no options object")
                            .label("named arguments form one object, passed last")
                            .help("pass the values in order")
                            .spec("5-values-functions-and-closures"),
                    );
                    for arg in &named {
                        self.boundary(&arg.value, None);
                    }
                }
            }
            slot += 1;
        }
        if let Some(trailing) = &call.trailing {
            let ty = f.params.get(slot).map(|p| p.ty.clone());
            // A trailing closure past a TS function's parameters is an argument it never reads
            // (and a builder's nodes in it are never drawn).
            if ty.is_none() && !f.params.last().is_some_and(|p| p.rest) {
                self.report(
                    Diagnostic::error("B0207", trailing.span, "no parameter takes this trailing closure")
                        .label(format!("this TS function takes {} argument(s)", f.params.len()))
                        .help(
                            "a TS component takes a builder as its `children`: declare it to return a React \
                             element (`JSX.Element`, `ReactNode`), or pass the closure as an argument",
                        )
                        .spec("5-values-functions-and-closures"),
                );
            }
            self.closure_throws = true;
            let soft = ty.as_ref().and_then(|t| self.soft_callback(f, t));
            let closure = self.closure(
                trailing,
                soft.as_ref().or(ty.as_ref()).filter(|t| matches!(self.resolve(t), Ty::Fn(_))),
                ty.is_none(),
            );
            if soft.is_none()
                && let Some(ty) = ty
                && !self.coerce(&closure, &ty)
            {
                self.mismatch(trailing.span, &closure, &ty);
            }
        }
        let given = positional.len() + usize::from(!named.is_empty()) + usize::from(call.trailing.is_some());
        let required = f.params.iter().filter(|p| !p.optional && !p.rest).count();
        if given < required {
            let names: Vec<String> = f.params[given..required]
                .iter()
                .filter_map(|p| p.name.clone())
                .map(|n| format!("`{n}`"))
                .collect();
            self.report(
                Diagnostic::error(
                    "B0207",
                    call.callee.span,
                    format!("missing argument(s): {}", names.join(", ")),
                )
                .label("this TS function needs them")
                .help("pass them in order; a TS parameter written `p?` may be left out")
                .spec("5-values-functions-and-closures"),
            );
        }
    }

    /// `{ key: value, ..spread }`: a struct's construction when a struct (or a patch of
    /// one) is expected; a TS value's object when a TS type is; else a record of its own
    /// type, its fields' types inferred.
    pub(super) fn record_literal(
        &mut self,
        expr: &Expr,
        entries: &[RecordEntry],
        expected: Option<&Ty>,
    ) -> Ty {
        let target = match expected.map(|e| self.resolve(e)) {
            Some(Ty::Option(inner)) => Some(self.resolve(&inner)),
            target => target,
        };
        let is_struct = |this: &Self, def: DefId| matches!(this.out.defs[def].kind, DefKind::Struct(_));
        match &target {
            Some(Ty::Adt(def, args)) if is_struct(self, *def) => {
                let call = record_call(expr.span, entries);
                return self.construct(expr, &call, *def, args.clone(), target.as_ref(), false);
            }
            Some(Ty::Partial(inner)) => {
                if let Ty::Adt(def, args) = self.resolve(inner)
                    && is_struct(self, def)
                {
                    let call = record_call(expr.span, entries);
                    return self.construct(expr, &call, def, args, target.as_ref(), true);
                }
            }
            // `{ k: v }` where a `[String: V]` is expected: a dictionary literal, each value a `V`.
            Some(Ty::Map(value)) => {
                let value = (**value).clone();
                let map = Ty::Map(Box::new(value.clone()));
                let mut keys: Vec<&str> = Vec::new();
                for entry in entries {
                    match entry {
                        RecordEntry::Field { key, value: v } => {
                            if keys.contains(&key.name.as_str()) {
                                self.report(
                                    Diagnostic::error(
                                        "B0208",
                                        key.span,
                                        format!("`{}` is given twice", key.name),
                                    )
                                    .label("a record has each key once")
                                    .help("give each field once")
                                    .spec("44-structs"),
                                );
                            }
                            keys.push(&key.name);
                            self.expr(v, Some(&value));
                        }
                        RecordEntry::Spread(v) => {
                            self.expr(v, Some(&map));
                        }
                    }
                }
                return map;
            }
            _ => {}
        }
        let mut fields: Vec<FieldDef> = Vec::new();
        // The keys written out: a key written twice is B0208, while a key written after a
        // spread replaces the spread's field (copy-and-change, as JS's `{ ...d, k: v }`).
        let mut explicit: Vec<&str> = Vec::new();
        // `{ ..s, k: v }` whose first entry spreads a struct: its fields keep their types, and
        // when every key written is one of them the literal is that struct, as it is when the
        // struct is expected.
        let mut base: Option<(DefId, Vec<Ty>)> = None;
        let mut spreads = 0;
        for (index, entry) in entries.iter().enumerate() {
            match entry {
                RecordEntry::Field { key, value } => {
                    if explicit.contains(&key.name.as_str()) {
                        self.report(
                            Diagnostic::error("B0208", key.span, format!("`{}` is given twice", key.name))
                                .label("a record has each key once")
                                .help("give each field once")
                                .spec("44-structs"),
                        );
                    }
                    explicit.push(&key.name);
                    let field_ty = base.as_ref().and_then(|(def, args)| {
                        self.out.defs[*def]
                            .fields()
                            .iter()
                            .find(|f| f.name == key.name)
                            .map(|f| substitute(&f.ty, args))
                    });
                    let ty = match field_ty {
                        Some(field_ty) => {
                            self.expr(value, Some(&field_ty));
                            field_ty
                        }
                        // A field of a TS object (`{ transform: [{ scale }, { translateY }] }`
                        // where a TS type is expected): its literal is TS's to check.
                        None if matches!(target, Some(Ty::Foreign(_)))
                            && (super::literal_shaped(value)
                                || matches!(value.kind, ExprKind::Ternary(..))) =>
                        {
                            self.expr(value, Some(&Ty::Foreign("".into())))
                        }
                        None => {
                            // A module constant's record (`let SIZES = { small: "8" }`): its
                            // literals' types, as TS's `as const` (R6). Only its own fields, not
                            // nested values.
                            let literal = std::mem::take(&mut self.literal_record);
                            let hint = if literal { super::string_literal(value) } else { None };
                            let ty = self.boundary(value, hint.as_ref());
                            self.literal_record = literal;
                            ty
                        }
                    };
                    fields.retain(|f| f.name != key.name);
                    fields.push(FieldDef {
                        name: key.name.clone(),
                        ty,
                        default: FieldDefault::None,
                        mutable: true,
                        null: false,
                        nullable: false,
                        rest: false,
                    });
                }
                RecordEntry::Spread(value) => {
                    spreads += 1;
                    let ty = self.expr(value, None);
                    match self.resolve(&ty) {
                        Ty::Adt(def, args) if is_struct(self, def) => {
                            if index == 0 {
                                base = Some((def, args.clone()));
                            }
                            for field in self.out.defs[def].fields().to_vec() {
                                fields.retain(|f| f.name != field.name);
                                let ty = substitute(&field.ty, &args);
                                fields.push(FieldDef {
                                    name: field.name,
                                    ty,
                                    default: FieldDefault::None,
                                    mutable: true,
                                    null: false,
                                    nullable: false,
                                    rest: false,
                                });
                            }
                        }
                        Ty::Foreign(_) | Ty::Unknown => {}
                        other => self.report(
                            Diagnostic::error(
                                "B0205",
                                value.span,
                                format!("cannot spread {} into a record", self.show(&other)),
                            )
                            .label("not a record")
                            .help("spread a struct or a record: `..base`")
                            .spec("44-structs"),
                        ),
                    }
                }
            }
        }
        if let Some(foreign @ Ty::Foreign(_)) = target {
            return foreign;
        }
        if let Some((def, args)) = base
            && spreads == 1
            && explicit.iter().all(|k| self.out.defs[def].fields().iter().any(|f| f.name == *k))
        {
            let ty = Ty::Adt(def, args);
            if let Some(target) = &target
                && !self.coerce(&ty, target)
            {
                self.mismatch(expr.span, &ty, target);
            }
            self.out.calls.insert(expr.id, CallRes::Struct(def));
            return ty;
        }
        let ty = self.record_type(fields);
        if let Some(target) = &target {
            let fits = self.coerce(&ty, target);
            if !fits {
                self.mismatch(expr.span, &ty, target);
            }
        }
        ty
    }

    /// A modifier's object literal (`.topToolbar({ right: saveAction })`), a list of them or either
    /// branch of a ternary: the views in its `fields` (those TS types `ReactNode`) cross as
    /// React elements, as a view given to a TS prop does.
    fn element_fields(&mut self, value: &Expr, fields: &[&str]) {
        if fields.is_empty() {
            return;
        }
        match &value.kind {
            ExprKind::Record(entries) => {
                for entry in entries {
                    if let RecordEntry::Field { key, value } = entry
                        && fields.contains(&key.name.as_str())
                    {
                        self.element(value);
                    }
                }
            }
            ExprKind::List(items) => items.iter().for_each(|item| self.element_fields(item, fields)),
            ExprKind::Paren(inner) => self.element_fields(inner, fields),
            ExprKind::Ternary(_, then, otherwise) => {
                self.element_fields(then, fields);
                self.element_fields(otherwise, fields);
            }
            _ => {}
        }
    }

    /// `S(field: v, ..spread)`; `partial`: `Partial<S>(…)`, every field optional.
    fn construct(
        &mut self,
        expr: &Expr,
        call: &Call,
        def: DefId,
        targs: Vec<Ty>,
        expected: Option<&Ty>,
        partial: bool,
    ) -> Ty {
        let d = self.out.defs[def].clone();
        // `UniqueID()`: a view's stable identity, a `@State`'s initial value and nothing else.
        if !partial
            && call.args.is_empty()
            && call.trailing.is_none()
            && d.name == "UniqueID"
            && self.out.transparent.contains(&def)
        {
            if self.unique_id_state == Some(expr.id) {
                self.out.unique_ids.insert(expr.id);
            } else {
                self.report(
                    Diagnostic::error("B0420", expr.span, "`UniqueID()` is a view's identity, made once for its life")
                        .label("not a `@State`'s initial value")
                        .help("declare it as a view's state, `@State private var id = UniqueID()`, and read `id.string`")
                        .spec("73-reactivity-compile-time"),
                );
            }
            return Ty::Adt(def, Vec::new());
        }
        let targs = if !targs.is_empty() {
            targs
        } else {
            match expected.map(|e| self.resolve(e)) {
                Some(Ty::Adt(e, args)) if e == def => args,
                _ => d.generics.iter().map(|_| self.fresh()).collect(),
            }
        };
        let ty = Ty::Adt(def, targs.clone());
        let fields = d.fields().to_vec();
        let mut given: Vec<&str> = Vec::new();
        let mut full_spread = false;
        for arg in &call.args {
            if arg.spread {
                if !given.is_empty() {
                    self.report(
                        Diagnostic::error(
                            "B0207",
                            arg.span,
                            "a spread comes before the fields it is overridden by",
                        )
                        .label("move it first")
                        .help(
                            "write the spread first, then the fields that override it: `S(..base, name: v)`",
                        )
                        .spec("44-structs"),
                    );
                }
                let spread = self.expr(&arg.value, None);
                // A `Partial<S>?` spreads nothing when it is `none`.
                let spread_ty = match self.resolve(&spread) {
                    Ty::Option(inner) if matches!(self.resolve(&inner), Ty::Partial(_)) => {
                        self.resolve(&inner)
                    }
                    other => other,
                };
                match spread_ty {
                    Ty::Adt(other, args) if other == def => {
                        for (a, b) in args.iter().zip(&targs) {
                            self.unify(a, b);
                        }
                        full_spread = true;
                    }
                    Ty::Partial(inner) => {
                        if !self.unify(&inner, &ty) {
                            self.mismatch(arg.value.span, &spread, &Ty::Partial(Box::new(ty.clone())));
                        }
                    }
                    Ty::Unknown => {}
                    _ => self.mismatch(arg.value.span, &spread, &Ty::Partial(Box::new(ty.clone()))),
                }
                continue;
            }
            let Some(label) = &arg.label else {
                let next = fields.get(given.len()).map_or("field".to_string(), |f| f.name.clone());
                self.report(
                    Diagnostic::error(
                        "B0207",
                        arg.span,
                        format!("a struct's fields are named: write `{next}: …`"),
                    )
                    .label("a field without its name")
                    .fix(Span::new(arg.span.start, arg.span.start), format!("{next}: "))
                    .help("name each argument by its field")
                    .spec("44-structs"),
                );
                self.boundary(&arg.value, None);
                continue;
            };
            match fields.iter().find(|f| f.name == label.name) {
                Some(field) if field.fixed().is_some() && d.origin != Origin::Record => {
                    self.report(
                        Diagnostic::error(
                            "B0207",
                            label.span,
                            format!("`{}` is fixed: a `let` with a literal default is not given", label.name),
                        )
                        .label(format!("`{}` is always {}", label.name, field.fixed().unwrap_or_default()))
                        .help("leave it out, or declare it `var` (or with no default) to give it here")
                        .spec("44-structs"),
                    );
                    given.push(&field.name);
                    self.boundary(&arg.value, None);
                }
                Some(field) => {
                    if given.contains(&field.name.as_str()) {
                        self.report(
                            Diagnostic::error(
                                "B0207",
                                label.span,
                                format!("`{}` is given twice", label.name),
                            )
                            .label("already given")
                            .help("give each field once")
                            .spec("44-structs"),
                        );
                    }
                    given.push(&field.name);
                    let field_ty = substitute(&field.ty, &targs);
                    self.expr(&arg.value, Some(&field_ty));
                    // A TS object's `ReactNode` field (`rows: [{ trailing: Text("1") }]`): a view
                    // there crosses as an element.
                    if matches!(d.origin, Origin::Ts { .. }) && super::is_element(&field_ty) {
                        self.element(&arg.value);
                    }
                }
                // A callback's result (`xs.map { x in ({ id: x.id, color: x.color }) }` where
                // `[AvatarGroupItem]` is expected) may have more fields: TS checks no excess
                // property there, only on a literal written where the type is declared.
                None if self.callback_results.contains(&expr.id) => {
                    self.boundary(&arg.value, None);
                }
                None => {
                    self.unknown_field(label, &ty);
                    self.boundary(&arg.value, None);
                }
            }
        }
        if let Some(trailing) = &call.trailing {
            self.report(
                Diagnostic::error("B0207", trailing.span, format!("`{}` takes no trailing closure", d.name))
                    .label("a struct's fields are named arguments")
                    .help("pass its fields by name; a struct is no function of a closure")
                    .spec("44-structs"),
            );
        }
        if !partial && !full_spread {
            let missing: Vec<String> = fields
                .iter()
                .filter(|f| {
                    f.default == FieldDefault::None
                        && !given.contains(&f.name.as_str())
                        && !matches!(f.ty, Ty::Option(_))
                })
                .map(|f| format!("`{}`", f.name))
                .collect();
            if !missing.is_empty() {
                let first = missing[0].trim_matches('`').to_string();
                self.report(
                    Diagnostic::error(
                        "B0206",
                        call.callee.span,
                        format!("`{}` needs {}", d.name, missing.join(", ")),
                    )
                    .label("missing field(s) without a default")
                    .help(if d.origin == Origin::Record {
                        format!("write it: `{{ {first}: … }}`")
                    } else {
                        format!("pass it: `{}({first}: …)`, or give the field a default", d.name)
                    })
                    .spec("44-structs"),
                );
            }
        }
        self.out.calls.insert(expr.id, if partial { CallRes::Partial(def) } else { CallRes::Struct(def) });
        if partial { Ty::Partial(Box::new(ty)) } else { ty }
    }

    /// `S.patch(key, value)` and `s.with(key, value)`: one field, named by a key path.
    fn keyed(&mut self, expr: &Expr, call: &Call, def: DefId, targs: Vec<Ty>, partial: bool) -> Ty {
        let ty = Ty::Adt(def, targs);
        let value = self.fresh();
        self.expr(
            &call.args[0].value,
            Some(&Ty::KeyPath(Box::new(ty.clone()), Box::new(value.clone()), false)),
        );
        self.expr(&call.args[1].value, Some(&value));
        self.out.calls.insert(expr.id, CallRes::Keyed { partial });
        if partial { Ty::Partial(Box::new(ty)) } else { ty }
    }

    fn with_update(&mut self, expr: &Expr, call: &Call, def: DefId, targs: Vec<Ty>) -> Ty {
        if keyed(call) {
            return self.keyed(expr, call, def, targs, false);
        }
        let fields = self.out.defs[def].fields().to_vec();
        let ty = Ty::Adt(def, targs.clone());
        for arg in &call.args {
            match &arg.label {
                Some(label) => match fields.iter().find(|f| f.name == label.name) {
                    Some(field) => {
                        let field_ty = substitute(&field.ty, &targs);
                        self.expr(&arg.value, Some(&field_ty));
                    }
                    None => {
                        self.unknown_field(label, &ty);
                        self.boundary(&arg.value, None);
                    }
                },
                None => {
                    self.report(
                        Diagnostic::error("B0207", arg.span, "`.with` takes the fields it changes by name")
                            .label("a value without its field's name")
                            .help("write `.with(field: value)`")
                            .spec("44-structs"),
                    );
                    self.boundary(&arg.value, None);
                }
            }
        }
        self.out.calls.insert(expr.id, CallRes::With(def));
        ty
    }

    fn case_call(
        &mut self,
        expr: &Expr,
        call: &Call,
        def: DefId,
        name: &Ident,
        targs: Vec<Ty>,
        expected: Option<&Ty>,
    ) -> Ty {
        let d = self.out.defs[def].clone();
        // `.milliseconds(300)` where a `Duration` is expected: the type's static function, as
        // Swift's implicit member expression reads any static member giving the type.
        if !d.variants().iter().any(|v| v.name == name.name)
            && let Some(ty) = self.static_call_member(call, &d.name, name)
        {
            // The callee's type, as `Duration.milliseconds`'s written in full: a backend converts an argument by it.
            self.out.types.insert(call.callee.id, ty.clone());
            let ret = self.value_call(expr, call, &ty);
            if let Some(want) = expected
                && !self.coerce(&ret, want)
            {
                self.mismatch(name.span, &ret, want);
            }
            return ret;
        }
        let Some(index) = d.variants().iter().position(|v| v.name == name.name) else {
            if matches!(d.kind, DefKind::Struct(_)) {
                self.report(
                    Diagnostic::error(
                        "B0205",
                        name.span,
                        format!("`{}` is a struct, with no `{}`", d.name, name.name),
                    )
                    .label("structs have no cases")
                    .help("read a field the struct declares")
                    .spec("44-structs"),
                );
            } else {
                let names: Vec<&str> = d.variants().iter().map(|v| v.name.as_str()).collect();
                self.unknown_case(name, &names, &Ty::Adt(def, targs.clone()));
            }
            self.args_unchecked(call);
            return Ty::Unknown;
        };
        let targs = if !targs.is_empty() {
            targs
        } else {
            let expected = match expected.map(|e| self.resolve(e)) {
                Some(Ty::Option(inner)) => Some(self.resolve(&inner)),
                other => other,
            };
            match expected {
                Some(Ty::Adt(e, args)) if e == def => args,
                _ => d.generics.iter().map(|_| self.fresh()).collect(),
            }
        };
        let variant = &d.variants()[index];
        let count = call.args.len() + usize::from(call.trailing.is_some());
        if count != variant.payload.len() {
            self.report(
                Diagnostic::error(
                    "B0207",
                    expr.span,
                    format!("`.{}` carries {} value(s), not {count}", variant.name, variant.payload.len()),
                )
                .label("wrong number of values")
                .help("pass one value per payload the case carries")
                .spec("45-enums-option-and-result"),
            );
        }
        for (position, arg) in call.args.iter().enumerate() {
            let slot = match &arg.label {
                Some(label) => {
                    variant.payload.iter().position(|(n, _)| n.as_deref() == Some(label.name.as_str()))
                }
                None => Some(position),
            };
            match slot.and_then(|s| variant.payload.get(s)) {
                Some((_, ty)) => {
                    let ty = substitute(ty, &targs);
                    self.expr(&arg.value, Some(&ty));
                }
                None => {
                    // A label the case does not declare (Orbit's `.ok(out: out)` of `case ok(fields: …)`): the value was
                    // stored under that label on the web and dropped by kotlinc's named argument, never the case's own.
                    if let Some(label) = &arg.label {
                        let labels: Vec<String> = variant
                            .payload
                            .iter()
                            .filter_map(|(n, _)| n.as_ref().map(|n| format!("`{n}:`")))
                            .collect();
                        self.report(
                            Diagnostic::error(
                                "B0207",
                                label.span,
                                format!("`.{}` has no value labelled `{}`", variant.name, label.name),
                            )
                            .label("not a label of this case")
                            .help(if labels.is_empty() {
                                format!("`.{}` takes its values without labels", variant.name)
                            } else {
                                format!("`.{}` takes {}", variant.name, labels.join(", "))
                            })
                            .spec("45-enums-option-and-result"),
                        );
                    }
                    self.boundary(&arg.value, None);
                }
            }
        }
        if let (Some(trailing), Some((_, ty))) = (&call.trailing, variant.payload.get(call.args.len())) {
            let ty = substitute(ty, &targs);
            self.closure(trailing, Some(&ty), false);
        }
        self.out.calls.insert(expr.id, CallRes::EnumCase(def, index));
        self.out.types.insert(call.callee.id, Ty::Adt(def, targs.clone()));
        Ty::Adt(def, targs)
    }

    fn result_ctor(&mut self, expr: &Expr, call: &Call, ok: bool, expected: Option<&Ty>) -> Ty {
        // `let v: Result<S, E>? = .ok(x)`: the optional's `Result`.
        let expected = expected.map(|e| match self.resolve(e) {
            Ty::Option(inner) => self.resolve(&inner),
            other => other,
        });
        let (ok_ty, err_ty) = match expected {
            Some(Ty::Result(a, b)) => (*a, *b),
            _ => (self.fresh(), self.fresh()),
        };
        self.out.calls.insert(expr.id, if ok { CallRes::Ok } else { CallRes::Err });
        self.positional(call, &[if ok { ok_ty.clone() } else { err_ty.clone() }]);
        Ty::Result(Box::new(ok_ty), Box::new(err_ty))
    }

    fn binding_ctor(&mut self, expr: &Expr, call: &Call, expected: Option<&Ty>) -> Ty {
        // Where a `Binding<T>` is expected (`Segmented(Binding(…))`), its `T`: the setter's
        // parameter is typed by it, as Swift's is.
        let value = match expected.map(|e| self.resolve(e)) {
            Some(Ty::Binding(inner)) => *inner,
            Some(Ty::Option(inner)) => match self.resolve(&inner) {
                Ty::Binding(inner) => *inner,
                _ => self.fresh(),
            },
            _ => self.fresh(),
        };
        let setter = Ty::Fn(Rc::new(FnTy {
            params: vec![ParamTy {
                labelled: false,
                positional: false,
                name: Some("value".into()),
                ty: value.clone(),
                optional: false,
                rest: false,
                inout: false,
                null: false,
            }],
            ret: Ty::Unit,
            is_async: false,
            generics: 0,
            ts: false,
            options: false,
            throws: false,
            bounds: Vec::new(),
            shapes: Vec::new(),
            ret_null: false,
        }));
        let labels: Vec<Option<&str>> =
            call.args.iter().map(|a| a.label.as_ref().map(|l| l.name.as_str())).collect();
        if labels != [Some("get"), Some("set")] || call.trailing.is_some() {
            self.report(
                Diagnostic::error("B0207", expr.span, "a binding is `Binding(get: value, set: { v in … })`")
                    .label("give `get:` and `set:`, in that order")
                    .help("write `Binding(get: value, set: { v in … })`")
                    .spec("72-builders-modifiers-and-tokens"),
            );
            self.args_unchecked(call);
            return Ty::Unknown;
        }
        // The setter first when the getter needs a type to read (`.anyone`, `none`): the setter
        // says what a chosen value is (`{ value in onChange([value]) }`, a `ReplyPermission`).
        // The getter may be that or `none`, as SwiftUI's optional selection is
        // (`.selection(Binding(get: c ? "anyone" : none, set: …))`: no row chosen). A getter
        // that types itself (`"\(days)"`, `draft.title`) goes first, so a setter's untyped
        // parameter is the getter's type (`{ value in value.trimmed() }`).
        let optional = Ty::Option(Box::new(value.clone()));
        let got = if self_typed(&call.args[0].value) && matches!(self.resolve(&value), Ty::Var(_)) {
            let got = self.expr(&call.args[0].value, Some(&optional));
            let inner = match self.resolve(&got) {
                Ty::Option(inner) => *inner,
                other => other,
            };
            if !matches!(inner, Ty::Unknown | Ty::Var(_)) {
                let _ = self.unify(&value, &inner);
            }
            self.expr(&call.args[1].value, Some(&setter));
            got
        } else {
            self.expr(&call.args[1].value, Some(&setter));
            self.expr(&call.args[0].value, Some(&optional))
        };
        // The getter may be `none` while the value is never: what a native backend binds as the optional value (`optionalBinding`).
        let optional_get =
            !matches!(self.resolve(&value), Ty::Option(_)) && self.may_be_none(&call.args[0].value, &got);
        self.out.calls.insert(expr.id, CallRes::Binding { optional_get });
        Ty::Binding(Box::new(value))
    }

    /// Whether a binding's getter may be `none` by its own type, not by the optional it was checked against (which lifts a
    /// `Double` to a `Double?`): `none`, a branch that may be, or a value whose own type is optional (`selected`, a `String?`).
    /// `part.start` and `part.end > 0.0 ? part.end : part.duration`, `Double`s, may not.
    fn may_be_none(&mut self, getter: &Expr, got: &Ty) -> bool {
        match &getter.kind {
            ExprKind::None => true,
            ExprKind::Paren(inner) => self.may_be_none(inner, got),
            ExprKind::Ternary(_, a, b) => self.may_be_none(a, got) || self.may_be_none(b, got),
            _ => {
                let own = self.out.types.get(&getter.id).cloned().unwrap_or_else(|| got.clone());
                matches!(self.resolve(&own), Ty::Option(_))
            }
        }
    }

    /// `navigate("/path", param: v)`: a path written out names a route of the app's
    /// `app/` tree, and a route's parameters are given by name, each a string or a number.
    fn route(&mut self, call: &Call) {
        let Some(first) = call.args.first().filter(|arg| arg.label.is_none()) else { return };
        let ExprKind::Str { parts, .. } = &first.value.kind else { return };
        if parts.iter().any(|part| matches!(part, StrPart::Interp(_))) {
            return;
        }
        let path = super::plain_text(parts);
        if !path.starts_with('/') {
            return;
        }
        let Some(routes) = crate::routes::routes(self.options) else { return };
        self.out.dependencies.extend(routes.folders.iter().map(|(folder, _)| folder.clone()));
        let Some(pattern) = crate::routes::find(&routes, &path) else {
            let help = match closest(&path, routes.patterns.iter().map(String::as_str)) {
                Some(near) => format!("did you mean `{near}`?"),
                None => format!("the app's routes: {}", routes.patterns.join(", ")),
            };
            self.report(
                Diagnostic::error("B0701", first.value.span, format!("no route `{path}` in the app"))
                    .label("not a file of `app/`")
                    .help(help)
                    .spec("9-navigation"),
            );
            return;
        };
        // A pattern written out (`/posts/[id]`) takes its parameters by name.
        let wanted: Vec<&str> = if path.split(['?', '#']).next().unwrap_or_default().contains('[') {
            crate::routes::params(pattern)
        } else {
            Vec::new()
        };
        let given: Vec<&str> =
            call.args.iter().filter_map(|a| a.label.as_ref()).map(|l| l.name.as_str()).collect();
        // A route's parameter misspelled (`ids:` for a missing `[id]`): reported once, as the
        // misspelling, not also as the parameter not given.
        let mut misspelled: Vec<&str> = Vec::new();
        for arg in call.args.iter().skip(1) {
            let Some(label) = &arg.label else { continue };
            // `replace: true` is navigate's option, never a route or query parameter.
            if label.name == "replace" {
                continue;
            }
            let segment = wanted.contains(&label.name.as_str());
            // Any other label is the URL's query (`navigate("/search", q: text)` is
            // `/search?q=…`), unless it is one edit from a `[param]` the call leaves out.
            if !segment
                && let Some(near) = wanted
                    .iter()
                    .find(|p| !given.contains(p) && crate::diagnostic::edit_distance(&label.name, p) <= 1)
            {
                misspelled.push(near);
                self.report(
                    Diagnostic::error(
                        "B0702",
                        label.span,
                        format!("`{pattern}` has no parameter `{}`", label.name),
                    )
                    .label("not a parameter of this route")
                    .help(format!(
                        "did you mean `{near}`? (a label that is not a `[param]` is a query parameter)"
                    ))
                    .spec("9-navigation"),
                );
                continue;
            }
            let ty = self.out.types.get(&arg.value.id).cloned().unwrap_or(Ty::Unknown);
            if !matches!(
                self.resolve(&ty),
                Ty::Str | Ty::Strings(_) | Ty::Int | Ty::Float | Ty::Foreign(_) | Ty::Unknown
            ) {
                let (what, label) = if segment {
                    ("a route parameter", "in the path")
                } else {
                    ("a query parameter", "in the query")
                };
                self.report(
                    Diagnostic::error(
                        "B0702",
                        arg.value.span,
                        format!("{what} is a string or a number, not {}", self.show(&ty)),
                    )
                    .label(label)
                    .help("pass the field the route names (`id: post.id`)")
                    .spec("9-navigation"),
                );
            }
        }
        let missing: Vec<String> = wanted
            .iter()
            .filter(|p| !given.contains(p) && !misspelled.contains(p))
            .map(|p| format!("`{p}`"))
            .collect();
        if !missing.is_empty() {
            self.report(
                Diagnostic::error(
                    "B0702",
                    first.value.span,
                    format!("`{pattern}` needs {}", missing.join(", ")),
                )
                .label("a parameter of the route is not given")
                .help(format!("navigate(\"{pattern}\", {}: …)", wanted[0]))
                .spec("9-navigation"),
            );
        }
    }

    /// A node constructor: positional arguments, checked against the
    /// constructor's signature (`spec::SIGNATURES`); a trailing closure is its children.
    /// B0424: an argument the native backends read as written, given as a value, in a package that builds for Android or iOS.
    fn literal_argument(&mut self, arg: &Expr, written: crate::literal_args::Written, what: &str) {
        if !self.options.native_targets || crate::literal_args::is_written(arg, written) {
            return;
        }
        let shape = match written {
            crate::literal_args::Written::Record => "a record literal (`{ … }`)",
            crate::literal_args::Written::List => "a list literal (`[ … ]`)",
            crate::literal_args::Written::ListOfRecords => {
                "a list literal of record literals (`[{ … }, { … }]`)"
            }
        };
        self.report(
            Diagnostic::error("B0424", arg.span, format!("{what} must be written out as {shape}"))
                .label("a value, which Android and iOS cannot read")
                .help("write the fields here; this package builds for Android or iOS, whose backends read them as written")
                .spec("43-soundness-rules"),
        );
    }

    fn node_call(&mut self, expr: &Expr, call: &Call, kind: &'static str) -> Ty {
        let ExprKind::Name(name) = &call.callee.kind else { unreachable!("a node is called by name") };
        let ctor = ui::node(kind)
            .and_then(|n| n.constructors.iter().find(|c| **c == name.as_str()))
            .copied()
            .unwrap_or("Embed");
        self.out.calls.insert(expr.id, CallRes::Node(ctor));
        let params = ui::signature(ctor);
        // `VirtualList(posts) { post in … }` (SwiftUI's `List(data) { item in … }`): the
        // trailing closure is the row, handed each item; its items are the one argument.
        let row = ctor == "VirtualList"
            && call.args.len() == 1
            && call.trailing.as_ref().is_some_and(|t| t.has_in && !t.params.is_empty());
        // `Pager($page, count) { index in … }` (Compose's `HorizontalPager(pageCount) { page -> … }`): a page for each index below `count`,
        // which the closure draws only while it is in front or beside the page in front; the pager holds the others' room itself.
        if ctor == "Pager"
            && call.args.len() == 2
            && call.args.iter().all(|a| a.label.is_none())
            && let Some(pages) = call.trailing.as_ref().filter(|t| t.has_in && t.params.len() == 1)
        {
            self.node_arg(&call.args[0].value, "binding");
            let count = self.expr(&call.args[1].value, Some(&Ty::Int));
            if !self.coerce(&count, &Ty::Int) {
                self.mismatch(call.args[1].value.span, &count, &Ty::Int);
            }
            let expected = Ty::Fn(Rc::new(FnTy {
                params: vec![ParamTy {
                    labelled: false,
                    positional: true,
                    name: None,
                    ty: Ty::Int,
                    optional: false,
                    rest: false,
                    inout: false,
                    null: false,
                }],
                // A page may draw nothing (a person with no stories): the pager's box is there all the same.
                ret: Ty::Option(Box::new(Ty::View(None))),
                is_async: false,
                generics: 0,
                ts: false,
                options: false,
                throws: false,
                bounds: Vec::new(),
                shapes: Vec::new(),
                ret_null: false,
            }));
            self.closure(pages, Some(&expected), false);
            self.out.pager_pages.insert(pages.span);
            return Ty::View(Some(kind));
        }
        // `Avatar(url)` with no options: with no picture it can only draw Bloom's person glyph, never the person's letter, so the
        // same person drew two fallbacks where one call passed the name and another did not (Mention's post rows and its profile).
        // A warning, not an error: a cover that is not a person (a feed's, a list's) is written so too, and is an `Image`.
        if ctor == "Avatar"
            && call.trailing.is_none()
            && matches!(call.args.as_slice(), [arg] if arg.label.is_none())
        {
            self.report(
                Diagnostic::warning("B0532", call.callee.span, "an `Avatar` with no name")
                    .label("no `{ name: … }`: with no picture it draws no letter")
                    .help(
                        "give it the person's name, `Avatar(url, { name: name })`, so a person with no picture shows their letter; \
                         a cover that is not a person (a feed's, a list's) is an `Image`",
                    )
                    .docs(ui::node_docs(kind)),
            );
        }
        // A shell's builder is checked for its one page below (B0507).
        if !row && !(ctor == "AppLayout" && call.trailing.is_some()) {
            self.node_arity(call, ctor, kind, params);
        }
        for (arg, written, what) in crate::literal_args::constructor_arguments(ctor, call) {
            self.literal_argument(arg, written, what);
        }
        // `AppLayout { content }`: a shell holds one page, the builder's one line.
        if ctor == "AppLayout"
            && let Some(trailing) = &call.trailing
        {
            let lines: Vec<&Stmt> =
                trailing.body.iter().filter(|stmt| !matches!(stmt.kind, StmtKind::Let(_))).collect();
            let one = matches!(lines.as_slice(), [line] if !matches!(line.kind, StmtKind::For(_)));
            if !one {
                self.report(
                    Diagnostic::error("B0507", trailing.span, "a shell holds one page")
                        .label(if lines.is_empty() { "no page here" } else { "more than one page here" })
                        .help("give the shell the page it draws, one view: `AppLayout { content }`")
                        .docs(ui::node_docs(kind)),
                );
            }
        }
        let fixed: Vec<&str> = params.iter().filter(|p| !p.starts_with("...")).copied().collect();
        // `Video(player: p)` and `Video(url: u, poster: q)` (AVKit's shape): the standard
        // library's `VideoPlayer`, or a URL whose player the view owns, and its poster.
        if ctor == "Video" && self.video_args(call) {
            return Ty::View(Some(kind));
        }
        // `LinearGradient(colors: […], startPoint: .top, endPoint: .bottom)` and
        // `LinearGradient(stops: [Gradient.Stop(color:location:), …], …)` (SwiftUI's).
        if ctor == "LinearGradient" {
            self.gradient_args(call, kind);
            return Ty::View(Some(kind));
        }
        // `RadialGradient(colors: […], center: .center, startRadius: 0, endRadius: 120)` and
        // `RadialGradient(stops: […], …)` (SwiftUI's): from a unit point of its box, between two radii in points.
        if ctor == "RadialGradient" {
            self.radial_gradient_args(call, kind);
            return Ty::View(Some(kind));
        }
        // `EdgeScrim(.bottom)`: the edge its colour is solid at, a written `scrimEdge` token.
        if ctor == "EdgeScrim" {
            self.edge_scrim_args(call, kind);
            return Ty::View(Some(kind));
        }
        for (index, arg) in call.args.iter().enumerate() {
            if let Some(label) = &arg.label {
                self.report(
                    Diagnostic::error(
                        "B0207",
                        label.span,
                        format!("`{name}` takes its arguments in order, without labels"),
                    )
                    .label("a node's arguments are positional")
                    .help(format!(
                        "remove `{}:`; options of a node are modifiers (`.{}(…)`)",
                        label.name, label.name
                    ))
                    .fix(Span::new(label.span.start, arg.value.span.start), "")
                    .docs(ui::node_docs(kind)),
                );
            }
            let param = fixed.get(index).map_or("...", |p| p.trim_end_matches('?'));
            // `VirtualList(posts, { row in … })`: the row closure is handed FlashList's
            // `{ item, index }` (`VirtualListRow<T>`), never the item itself.
            if ctor == "VirtualList"
                && index == 1
                && let Some(row) = self.virtual_list_row(call, &arg.value)
            {
                self.boundary(&arg.value, Some(&row));
                continue;
            }
            // `VirtualList(people, renderRow)`, a Bloom function of the item (Swift's
            // `List(people, rowContent:)`): it is called with the item, `{ item } => renderRow(item)`.
            if ctor == "VirtualList"
                && index == 1
                && let ExprKind::Name(name) = &arg.value.kind
                && let Some(local) = self.lookup(name)
                && matches!(self.resolve(&self.out.locals[local].ty.clone()), Ty::Fn(f) if !f.ts && f.params.len() == 1)
                && let Some(item) = self.virtual_list_item(call)
            {
                let ty = self.expr(&arg.value, None);
                {
                    let want = Ty::Fn(Rc::new(FnTy {
                        params: vec![ParamTy {
                            labelled: false,
                            positional: true,
                            name: None,
                            ty: item,
                            optional: false,
                            rest: false,
                            inout: false,
                            null: false,
                        }],
                        ret: Ty::Option(Box::new(Ty::View(None))),
                        is_async: false,
                        generics: 0,
                        ts: false,
                        options: false,
                        throws: false,
                        bounds: Vec::new(),
                        shapes: Vec::new(),
                        ret_null: false,
                    }));
                    if !self.coerce(&ty, &want) {
                        self.mismatch(arg.value.span, &ty, &want);
                    }
                    self.out.row_values.insert(arg.value.id);
                    continue;
                }
            }
            // A child's place: a list of views is a child there (`Embed(c ? a : xs.map(f))`).
            if param == "..." || param == "view" || ctor == "Embed" {
                self.child_slots.insert(arg.value.id);
            }
            if param == "..." && matches!(ctor, "Text" | "RawText") {
                self.run_slots.insert(arg.value.id);
            }
            self.node_arg(&arg.value, param);
            // `Section("Sort by") { … }`: a menu section's arguments are its rows, and a string is none (the web drew it as a row,
            // Android passed it as the section's selection); its heading is `.title(…)`.
            if ctor == "Section"
                && param == "..."
                && let Some(ty) = self.out.types.get(&arg.value.id).cloned()
                && matches!(self.resolve(&ty), Ty::Str | Ty::Strings(_))
            {
                self.report(
                    Diagnostic::error(
                        "B0201",
                        arg.value.span,
                        "a menu `Section`'s heading is not one of its rows",
                    )
                    .label("a string, where the section's rows go")
                    .help("give the heading as `.title(…)`: `Section { Item(…) }.title(\"Sort by\")`")
                    .docs(ui::node_docs(kind)),
                );
            }
            // `Embed(c ? Text(…) : rows)`: Embed takes a React node, so Bloom views (one, or a
            // list of them) cross as one, `toElement(…)`, as where any TS takes an element. A TS
            // component's call (`Embed(Chart(…))`) and an `Embed(…)` are views too (each is an
            // `Embed` node at run time): its element is the TS element itself (`ts_tree`), never
            // the node, which React cannot draw ("Objects are not valid as a React child").
            if ctor == "Embed"
                && let Some(ty) = self.out.types.get(&arg.value.id).cloned()
                && (self.is_view(&ty) || self.child_list(&ty).is_some())
            {
                self.out.elements.insert(arg.value.id);
            }
        }
        if let Some(trailing) = &call.trailing {
            if row {
                self.trailing_row(call, trailing);
            } else {
                self.builder_closure(trailing);
            }
        }
        Ty::View(Some(kind))
    }

    /// `VirtualList(posts) { post in … }`: the row closure, handed the item (the emitter reads it
    /// from FlashList's `{ item }`); `VirtualList(posts.enumerated()) { i, post in … }` is
    /// handed its index too (`{ item, index }`), with no pairs built.
    fn trailing_row(&mut self, call: &Call, row: &Closure) {
        let items = &call.args[0].value;
        let enumerated = matches!(
            self.out.calls.get(&items.id),
            Some(CallRes::Method { recv: Recv::List, name: "enumerated" })
        );
        let item = self.virtual_list_item(call).unwrap_or(Ty::Unknown);
        let param = |ty: Ty| ParamTy {
            labelled: false,
            positional: true,
            name: None,
            ty,
            optional: false,
            rest: false,
            inout: false,
            null: false,
        };
        let params = match (enumerated, row.params.len()) {
            (true, 2) => vec![param(Ty::Int), param(item)],
            (false, 1) => vec![param(item)],
            // `{ item, index in … }`: the item and its index, FlashList's `{ item, index }`.
            (false, 2) => {
                self.out.indexed_rows.insert(row.span);
                vec![param(item), param(Ty::Int)]
            }
            (_, count) => {
                let want = if enumerated {
                    "two parameters, its index and its item (`{ i, post in … }`)"
                } else {
                    "one parameter, its item (`{ post in … }`), or two, its item and its index"
                };
                self.report(
                    Diagnostic::error("B0503", row.span, format!("a row takes {want}, not {count}"))
                        .label("the row's parameters")
                        .help("`VirtualList(posts) { post in … }`, or `VirtualList(posts.enumerated()) { i, post in … }` with its index")
                        .docs(ui::node_docs("virtualList")),
                );
                return;
            }
        };
        let expected = Ty::Fn(Rc::new(FnTy {
            params,
            ret: Ty::View(None),
            is_async: false,
            generics: 0,
            ts: false,
            options: false,
            throws: false,
            bounds: Vec::new(),
            shapes: Vec::new(),
            ret_null: false,
        }));
        self.closure(row, Some(&expected), false);
        self.out.row_closures.insert(row.span, enumerated);
    }

    /// The element of a `VirtualList`'s items (`[T]` or `[T]?`).
    fn virtual_list_item(&mut self, call: &Call) -> Option<Ty> {
        let items = call.args.first()?;
        let items = self.out.types.get(&items.value.id).cloned()?;
        let item = match self.resolve(&items) {
            Ty::List(item) => *item,
            Ty::Option(inner) => match self.resolve(&inner) {
                Ty::List(item) => *item,
                _ => return None,
            },
            _ => return None,
        };
        // A trailing row over enumerated() receives the index separately.
        // Its key and reuse type also take the item, never the (index, item) pair.
        let item = self.resolve(&item);
        if call.trailing.is_some()
            && matches!(
                self.out.calls.get(&call.args[0].value.id),
                Some(CallRes::Method { recv: Recv::List, name: "enumerated" })
            )
            && let Ty::Tuple(pair, _) = &item
            && pair.len() == 2
        {
            return Some(pair[1].clone());
        }
        Some(item)
    }

    /// The type of a `VirtualList`'s row closure written in place with one untyped parameter
    /// (`{ row in … }`): `(VirtualListRow<T>) -> View?`, `T` the items' element, so `row.item` is
    /// the item and `row.index` its index. `None` for any other row (a function value, a typed
    /// closure), which TypeScript checks against `VirtualListRowFn<T>`.
    fn virtual_list_row(&mut self, call: &Call, row: &Expr) -> Option<Ty> {
        let ExprKind::Closure(closure) = &row.kind else { return None };
        if closure.tuple || closure.params.len() != 1 || closure.params[0].ty.is_some() {
            return None;
        }
        let item = self.virtual_list_item(call)?;
        let name = format!("VirtualListRow<{}>", self.show(&item).trim_matches('`'));
        let fields = vec![
            FieldDef {
                name: "item".into(),
                ty: item,
                default: FieldDefault::None,
                mutable: true,
                null: false,
                nullable: false,
                rest: false,
            },
            FieldDef {
                name: "index".into(),
                ty: Ty::Int,
                default: FieldDefault::None,
                mutable: true,
                null: false,
                nullable: false,
                rest: false,
            },
        ];
        let row = self.object_type(&name, fields);
        Some(Ty::Fn(Rc::new(FnTy {
            params: vec![ParamTy {
                labelled: false,
                positional: true,
                name: Some("row".into()),
                ty: row,
                optional: false,
                rest: false,
                inout: false,
                null: false,
            }],
            // `VirtualListRowFn<T>` gives a `Child`, which may be nothing: a row may be `none`
            // (Swift's `Optional<View>` is a view), `if item == "tabs" { stickyTabs } else { … }`
            // of optional views.
            ret: Ty::Option(Box::new(Ty::View(None))),
            is_async: false,
            generics: 0,
            ts: false,
            options: false,
            throws: false,
            bounds: Vec::new(),
            shapes: Vec::new(),
            ret_null: false,
        })))
    }

    /// A node takes as many arguments (a builder's lines among them) as its signature has.
    fn node_arity(&mut self, call: &Call, ctor: &str, kind: &'static str, params: &[&str]) {
        let rest = params.iter().any(|p| p.starts_with("..."));
        let fixed = params.iter().filter(|p| !p.starts_with("...")).count();
        let required = params.iter().filter(|p| !p.starts_with("...") && !p.ends_with('?')).count();
        let lines = call.trailing.as_ref().map_or(0, |trailing| {
            trailing.body.iter().filter(|stmt| !matches!(stmt.kind, StmtKind::Let(_))).count()
        });
        let count = call.args.len() + lines;
        if count >= required && (rest || count <= fixed) {
            return;
        }
        let expected = match (rest, required == fixed) {
            (true, _) => format!("at least {required}"),
            (false, true) => required.to_string(),
            (false, false) => format!("{required} to {fixed}"),
        };
        // Past the signature: the first argument too many; short of it: the node's name.
        let span =
            call.args.get(fixed).filter(|_| count > fixed).map_or(call.callee.span, |extra| extra.span);
        self.report(
            Diagnostic::error("B0503", span, format!("`{ctor}` takes {expected} argument(s), not {count}"))
                .label("wrong number of arguments")
                .help(format!("write `{ctor}({})`: a parameter marked ? is optional", params.join(", ")))
                .docs(ui::node_docs(kind)),
        );
    }

    /// A typed object's field type (`number?`, `range`, a token set): what a value given to it is
    /// checked against, optional when it may be left out.
    fn field_type(&mut self, kind: &str) -> Ty {
        let optional = kind.ends_with('?');
        let ty = match kind.trim_end_matches('?') {
            "string" => Ty::Str,
            "number" => Ty::Float,
            "boolean" => Ty::Bool,
            "action" => Ty::Fn(Rc::new(FnTy {
                params: Vec::new(),
                ret: Ty::Unit,
                is_async: false,
                generics: 0,
                ts: false,
                options: false,
                throws: false,
                bounds: Vec::new(),
                shapes: Vec::new(),
                ret_null: false,
            })),
            "value" => Ty::Unknown,
            // `id: $current` (`.scrollPosition(id:)`): a binding of any value, checked as one where
            // the object's field is read (`binding_field`).
            "binding" => Ty::Unknown,
            // `over: 0...170`: Swift's `ClosedRange<Double>`, `{ lowerBound, upperBound }`.
            "range" => Ty::Range(Box::new(Ty::Float), true),
            set => Ty::Strings(ui::str_set(set)),
        };
        if optional && ty != Ty::Unknown { Ty::Option(Box::new(ty)) } else { ty }
    }

    /// An object's `binding` field (`.scrollPosition(id: $current)`): the node reads and writes
    /// it, so it is a `Binding` (`$name`, `Binding(get:set:)`), as a node's `binding` argument is.
    /// `.scrollPosition`'s holds an optional id, as SwiftUI's `Binding<(some Hashable)?>`: the
    /// list has none until an item settles.
    fn binding_field(&mut self, modifier: &str, field: &str, value: &Expr) {
        let ty = self.boundary(value, None);
        match self.resolve(&ty) {
            Ty::Binding(inner) => {
                if modifier == "scrollPosition"
                    && !matches!(self.resolve(&inner), Ty::Option(_) | Ty::Unknown | Ty::Var(_))
                {
                    self.report(
                        Diagnostic::error(
                            "B0201",
                            value.span,
                            format!(
                                "`.{modifier}({field}:)` holds an optional id, not {}",
                                self.show(&inner)
                            ),
                        )
                        .label("the list has none until an item settles")
                        .help(format!(
                            "declare it optional: `@State private var current: {}? = none`",
                            self.show(&inner).trim_matches('`')
                        ))
                        .docs(ui::modifier_docs(modifier)),
                    );
                }
            }
            Ty::Foreign(_) | Ty::Unknown => {}
            _ => self.report(
                Diagnostic::error("B0201", value.span, format!("{} is not a binding", self.show(&ty)))
                    .label("this modifier reads and writes the value")
                    .help("pass a binding: `$name`, or `Binding(get: …, set: …)`")
                    .spec("72-builders-modifiers-and-tokens"),
            ),
        }
    }

    /// The type a literal given to an object parameter is checked against (`[dialogButton]`
    /// when `list`), as Swift checks a literal against its context: each list element and
    /// ternary branch on its own. `None` for any other value, which TypeScript checks.
    fn object_expected(&mut self, object: &str, list: bool, value: &Expr) -> Option<Ty> {
        if !super::literal_shaped(value) {
            return None;
        }
        let fields = ui::object_fields(object)?;
        let fields = fields
            .into_iter()
            .map(|(key, kind)| {
                let optional = kind.ends_with('?');
                let ty = self.field_type(kind);
                let default = if optional { FieldDefault::Undefined } else { FieldDefault::None };
                FieldDef {
                    name: key.to_string(),
                    ty,
                    default,
                    mutable: true,
                    null: false,
                    nullable: false,
                    rest: false,
                }
            })
            .collect();
        let ty = self.object_type(object, fields);
        Some(if list { Ty::List(Box::new(ty)) } else { ty })
    }

    /// A node's argument: a primitive its signature names is checked here, a literal given to an
    /// object parameter against the object; any other value TypeScript checks against the
    /// constructor on the emitted code.
    fn node_arg(&mut self, value: &Expr, param: &str) {
        // A token set (`Panel(.main)`, a `panelId`): a token by its Swift name, as a modifier's.
        if !matches!(param, "string" | "number" | "boolean" | "binding" | "value" | "view" | "icon")
            && crate::ui::token_set(param).is_some()
        {
            let set = crate::ui::str_set(param);
            // Enums only: a node's token is written as one (`.main`), never as a string.
            if let ExprKind::Str { parts, .. } = &value.kind
                && parts.iter().all(|p| matches!(p, StrPart::Text(_)))
            {
                let text = super::plain_text(parts);
                let token =
                    ui::swift_names(&set.name).find(|n| ui::swift_token(&set.name, n) == Some(text.as_str()));
                let help = match token {
                    Some(name) => format!("write the token: `.{name}`"),
                    None => format!("write one of the {} tokens", set.name),
                };
                let mut diagnostic = Diagnostic::error(
                    "B0502",
                    value.span,
                    format!("a {} is a token, not a string", set.name),
                )
                .label("a string written out")
                .help(help)
                .docs(ui::token_docs(&set));
                if let Some(name) = token {
                    diagnostic = diagnostic.fix(value.span, format!(".{name}"));
                }
                self.report(diagnostic);
                self.boundary(value, None);
                return;
            }
            self.token_arg(value, &set, param);
            return;
        }
        let expected = match param {
            "string" => Some(Ty::Str),
            "number" => Some(Ty::Float),
            "boolean" => Some(Ty::Bool),
            param => match param.strip_prefix('[').and_then(|p| p.strip_suffix(']')) {
                Some(object) => self.object_expected(object, true, value),
                None => self.object_expected(param, false, value),
            },
        };
        let ty = self.boundary(value, expected.as_ref());
        if param == "binding" && !matches!(self.resolve(&ty), Ty::Binding(_) | Ty::Foreign(_) | Ty::Unknown) {
            self.report(
                Diagnostic::error("B0201", value.span, format!("{} is not a binding", self.show(&ty)))
                    .label("this node reads and writes the value")
                    .help("pass a binding: `$name`, or `Binding(get: …, set: …)`")
                    .spec("72-builders-modifiers-and-tokens"),
            );
            return;
        }
        // A `value` is TypeScript's to check: its declaration may take `undefined`
        // (`SettingsSection(label: string | undefined, …)`).
        if param != "value"
            && let Ty::Option(inner) = self.resolve(&ty)
            && !matches!(self.resolve(&inner), Ty::View(_))
        {
            self.report(
                Diagnostic::error("B0201", value.span, format!("{} may be `none` here", self.show(&ty)))
                    .label("a node's argument is a value")
                    .help("unwrap it: `?? \"\"`, or draw the node under `if let`")
                    .spec("45-enums-option-and-result"),
            );
        }
    }

    /// `Deferred { X(…) } placeholder: { … }`: the content, where a lazy view (`import lazy`)
    /// may be drawn, and an optional placeholder, drawn until each has loaded (itself eager).
    /// `Deferred(after: preloadTagField()) { … }` also waits for that pending value to settle.
    fn deferred(&mut self, expr: &Expr, call: &Call) -> Ty {
        self.out.calls.insert(expr.id, CallRes::Deferred);
        // A labelled closure written after the content (`} placeholder: { … }`) is the
        // placeholder; `after:` is written in the parentheses before it.
        let content_end = call.trailing.as_ref().map_or(u32::MAX, |c| c.span.end);
        let mut after = false;
        for arg in &call.args {
            let trailing = arg.span.start >= content_end;
            match (&arg.label, &arg.value.kind) {
                (Some(label), ExprKind::Closure(placeholder)) if label.name == "placeholder" && trailing => {
                    self.builder_closure(placeholder);
                }
                (Some(label), _) if label.name == "after" && !trailing && !after && !arg.spread => {
                    after = true;
                    self.deferred_after(arg);
                }
                _ => {
                    self.report(
                        Diagnostic::error(
                            "B0207",
                            arg.span,
                            "`Deferred` takes its content, a `placeholder:` and one `after:`",
                        )
                        .label("not its content, its placeholder or what it waits for")
                        .help("`Deferred(after: load()) { Panel(…) } placeholder: { Skeleton() }`")
                        .spec("10-modules-and-interop"),
                    );
                    self.expr(&arg.value, None);
                }
            }
        }
        if let Some(content) = &call.trailing {
            self.deferred_depth += 1;
            self.builder_closure(content);
            self.deferred_depth -= 1;
        }
        Ty::View(Some("embed"))
    }

    /// `Deferred(after: preloadTagField())`: one pending value (a Bloom `async` call, a TS
    /// promise), started once when the `Deferred` is first drawn; its placeholder stays until it
    /// settles, a failure included (B0614).
    fn deferred_after(&mut self, arg: &Arg) {
        let ty = self.expr(&arg.value, None);
        let pending = match self.resolve(&ty) {
            Ty::Async(_) | Ty::Promise(_) | Ty::Foreign(_) | Ty::Unknown => true,
            Ty::Option(inner) => matches!(self.resolve(&inner), Ty::Promise(_)),
            _ => false,
        };
        if !pending {
            let shown = self.show(&ty);
            self.report(
                Diagnostic::error(
                    "B0614",
                    arg.value.span,
                    format!("`Deferred(after:)` waits for a pending async value, and this is {shown}"),
                )
                .label("nothing to wait for")
                .help(
                    "pass the pending call itself, without `await`: `Deferred(after: preloadTagField()) { … }` \
                     (a Bloom `async` function's call or a TS `Promise`)",
                )
                .spec("10-modules-and-interop"),
            );
        }
    }

    /// `preload(X)`: starts loading a lazy view's module (B0613), as drawing it would.
    fn preload(&mut self, expr: &Expr, call: &Call) -> Ty {
        self.out.calls.insert(expr.id, CallRes::Preload);
        let lazy = match (call.args.as_slice(), &call.trailing) {
            ([arg], None) if arg.label.is_none() && !arg.spread => match &arg.value.kind {
                ExprKind::Name(name) => {
                    self.lookup(name).filter(|l| self.out.lazy_views.contains(l)).map(|l| (arg, l))
                }
                _ => None,
            },
            _ => None,
        };
        match lazy {
            Some((arg, local)) => {
                self.out.names.insert(arg.value.id, NameRes::Local(local));
                let ty = self.out.locals[local].ty.clone();
                self.out.types.insert(arg.value.id, ty);
            }
            None => {
                self.report(
                    Diagnostic::error(
                        "B0613",
                        call.callee.span,
                        "`preload` takes one view of an `import lazy`",
                    )
                    .label("not a lazily imported view")
                    .help("`import lazy { Panel } from \"./Panel\"`, then `preload(Panel)`")
                    .spec("10-modules-and-interop"),
                );
                for arg in &call.args {
                    self.expr(&arg.value, None);
                }
            }
        }
        Ty::Unit
    }

    /// A builder closure: each line is a child.
    pub(super) fn builder_closure(&mut self, closure: &Closure) {
        if !closure.params.is_empty() {
            self.report(
                Diagnostic::error("B0504", closure.span, "a builder takes no parameters")
                    .label("children are listed, not computed from parameters")
                    .help("list the builder's children: `VStack { Text(a); Text(b) }`, no `x in`")
                    .spec("72-builders-modifiers-and-tokens"),
            );
        }
        self.builder(&closure.body);
        self.out.closures.insert(
            closure.span,
            ClosureInfo {
                params: Vec::new(),
                is_async: false,
                ret: Ty::View(None),
                builder: true,
                null_ret: false,
                returns_first: false,
                fires: false,
            },
        );
    }

    /// `.sidebar(value)` on an `AppLayout`: `value` is a `Sidebar` node, whose rows, look and
    /// bottom toolbar Bloom's `AppShell` draws as its sidebar, rail and drawer. Any other view is B0502,
    /// with no machine fix: a `Sidebar`'s arguments are its rows' data, never a view. (A
    /// destination's `.sidebar(Bool)` is another.)
    fn shell_sidebar(&mut self, value: &Expr) {
        self.child_slots.insert(value.id);
        // A node's chain keeps its kind (`Sidebar().surface(.plain)` is a `sidebar` view), and so
        // does a `let` or a property bound to one.
        let ty = self.expr(value, None);
        if matches!(self.resolve(&ty), Ty::View(Some("sidebar")) | Ty::Unknown) {
            return;
        }
        self.report(
            Diagnostic::error("B0502", value.span, "an `AppLayout`'s `.sidebar` takes a `Sidebar`")
                .label("not a `Sidebar` node")
                .help("the shell draws a `Sidebar` as its sidebar, rail and drawer: `.sidebar(Sidebar()…)`")
                .docs(ui::modifier_docs("sidebar")),
        );
    }

    /// A builder of one parameter of type `ty` (a sidebar's `.bottomToolbar { collapsed in … }`): each
    /// line a child, as `builder_closure`'s, drawn again from the value it is handed.
    fn param_builder(&mut self, closure: &Closure, ty: Ty) {
        self.push();
        let params: Vec<LocalId> = closure
            .params
            .iter()
            .map(|param| self.declare(&param.name, ty.clone(), LocalKind::Param))
            .collect();
        self.builder(&closure.body);
        self.pop();
        self.out.closures.insert(
            closure.span,
            ClosureInfo {
                params,
                is_async: false,
                ret: Ty::View(None),
                builder: true,
                null_ret: false,
                returns_first: false,
                fires: false,
            },
        );
    }

    /// The props of `ns.name` when the module `file` exports it as a component.
    fn namespace_component(&mut self, file: &Rc<crate::ts::TsFile>, ns: &str, name: &str) -> Option<Ty> {
        let mut mapper = crate::ts::Mapper {
            defs: &mut self.out.defs,
            options: self.options,
            named: &mut self.ts_named,
            reads: &mut self.out.dependencies,
            module: None,
            from: Some(&self.path),
        };
        mapper.export(file, name, &format!("{ns}.{name}"), 0)?.component
    }

    fn component_call(&mut self, expr: &Expr, call: &Call, props: &Ty) -> Ty {
        self.out.calls.insert(expr.id, CallRes::Component);
        let props = self.resolve(props);
        let fields = match &props {
            Ty::Adt(def, _) => Some(self.out.defs[*def].fields().to_vec()),
            Ty::Unit => Some(Vec::new()),
            _ => None,
        };
        let mut given = Vec::new();
        let mut spread = false;
        for arg in &call.args {
            // `..r`: JSX's `{...r}`, its fields as props (tsc checks them).
            if arg.spread && arg.label.is_none() {
                spread = true;
                self.boundary(&arg.value, None);
                continue;
            }
            let Some(label) = &arg.label else {
                self.report(
                    Diagnostic::error("B0207", arg.span, "a component takes its props by name")
                        .label("a prop without its name")
                        .help("write `prop: value`")
                        .spec("72-builders-modifiers-and-tokens"),
                );
                self.boundary(&arg.value, None);
                continue;
            };
            given.push(label.name.clone());
            let ty = fields
                .as_ref()
                .and_then(|fields| fields.iter().find(|f| f.name == label.name))
                .map(|f| f.ty.clone());
            if ty.is_none() && fields.is_some() {
                self.unknown_field(label, &props);
            }
            // `ref: input` gives a TS component the `@ref` itself, as `.ref(input)` gives a node.
            // A literal given to a prop Bloom cannot read (`style: [TABS, { borderColor }]` on React
            // Native's `ScrollView`, whose props extend `ViewProps`) is TS's to check, each element
            // on its own.
            let ty = ty.or_else(|| {
                (fields.is_none() && super::literal_shaped(&arg.value)).then(|| Ty::Foreign("".into()))
            });
            let ref_object = label.name == "ref" && matches!(arg.value.kind, ExprKind::Name(_));
            self.ref_object = ref_object;
            self.boundary(&arg.value, ty.as_ref());
            self.ref_object = false;
            // Props Bloom cannot read (`ScreenProps extends ViewProps`) are a React component's:
            // a Bloom view given to one is an element there (`topToolbar: toElement(TopToolbar(…))`).
            if fields.is_none() {
                self.element(&arg.value);
                // A callback prop of one (`FlatList`'s `renderItem`): the view it gives, too,
                // a closure's and a function value's (`renderItem: renderRow`, a `func` or a
                // `let` closure giving a view), which crosses through a wrapper.
                if let ExprKind::Closure(c) = &arg.value.kind {
                    self.element_tail(c);
                } else if let Some(ty) = self.out.types.get(&arg.value.id).cloned()
                    && let Ty::Fn(given) = self.resolve(&ty)
                    && match self.resolve(&given.ret) {
                        Ty::View(_) => true,
                        Ty::Option(inner) => matches!(self.resolve(&inner), Ty::View(_)),
                        _ => false,
                    }
                {
                    self.out.elements.insert(arg.value.id);
                }
            }
        }
        if let Some(fields) = fields.as_ref().filter(|_| !spread) {
            let missing: Vec<String> = fields
                .iter()
                .filter(|f| {
                    f.default == FieldDefault::None && !given.contains(&f.name) && f.name != "children"
                })
                .map(|f| format!("`{}`", f.name))
                .collect();
            if !missing.is_empty() {
                self.report(
                    Diagnostic::error(
                        "B0206",
                        call.callee.span,
                        format!("this component needs {}", missing.join(", ")),
                    )
                    .label("missing required props")
                    .help("pass each prop it needs by name")
                    .spec("72-builders-modifiers-and-tokens"),
                );
            }
        }
        if let Some(trailing) = &call.trailing {
            self.component_builder(call.callee.span, trailing, fields.as_deref(), &given);
            // `TextFieldLabel { label }`: one line of text is the component's text children,
            // as JSX's `<TextFieldLabel>{label}</TextFieldLabel>` (a builder line is a view).
            match trailing.body.as_slice() {
                [Stmt { kind: StmtKind::Expr(line), .. }]
                    if trailing.params.is_empty()
                        && !matches!(line.kind, ExprKind::If(_) | ExprKind::Match(_)) =>
                {
                    // Typed on its own first; anything but text is read again as a child, as
                    // any builder line is (what the first reading reported is dropped).
                    let mark = self.out.diagnostics.len();
                    self.push();
                    let ty = self.expr(line, None);
                    self.pop();
                    // A value of a TS type Bloom cannot read (`lane.name` of a hook whose return TS
                    // infers) is TS's to place, as JSX's `{lane.name}` is: the children as given,
                    // checked by `satisfies ComponentProps<…>`. Drawn as a node, a string would be
                    // dropped (a Bloom view type is `View`, never `Foreign`).
                    if matches!(self.resolve(&ty), Ty::Str | Ty::Strings(_) | Ty::Foreign(_)) {
                        self.out.text_children.insert(trailing.span);
                        self.out.closures.insert(
                            trailing.span,
                            ClosureInfo {
                                params: Vec::new(),
                                is_async: false,
                                ret: Ty::View(None),
                                builder: true,
                                null_ret: false,
                                returns_first: false,
                                fires: false,
                            },
                        );
                    } else {
                        for diagnostic in self.out.diagnostics.split_off(mark) {
                            self.reported.remove(&diagnostic.span);
                        }
                        self.builder_closure(trailing);
                    }
                }
                _ => self.builder_closure(trailing),
            }
        }
        Ty::View(Some("embed"))
    }

    /// Where a TS component's trailing builder goes: its `children` (JSX children), or the
    /// one node prop it declares in their place (`content: ReactNode`), as a view's builder
    /// fills its `View` property. A component with neither cannot draw the builder's nodes,
    /// so that is an error, never a silent drop. Props Bloom cannot read are TS's to check
    /// (`satisfies ComponentProps<…>`), so the builder is their `children`.
    fn component_builder(
        &mut self,
        callee: Span,
        trailing: &Closure,
        fields: Option<&[FieldDef]>,
        given: &[String],
    ) {
        if given.iter().any(|g| g == "children") {
            self.report(
                Diagnostic::error("B0207", trailing.span, "`children` is given twice")
                    .label("the trailing builder is the component's `children`")
                    .help("pass the children by name or as the trailing builder, not both")
                    .spec("72-builders-modifiers-and-tokens"),
            );
            return;
        }
        let Some(fields) = fields else { return };
        if fields.iter().any(|f| f.name == "children") {
            return;
        }
        let slots: Vec<&str> = fields
            .iter()
            .filter(|f| !given.contains(&f.name) && self.is_node_ty(&f.ty))
            .map(|f| f.name.as_str())
            .collect();
        if let [slot] = slots.as_slice() {
            self.out.component_slots.insert(trailing.span, (*slot).to_string());
            return;
        }
        let help = if slots.is_empty() {
            "draw the nodes beside it, or give it a `children` prop".to_string()
        } else {
            format!(
                "it has several node props ({}): pass each by name, as `{}: VStack {{ … }}`",
                slots.iter().map(|s| format!("`{s}`")).collect::<Vec<_>>().join(", "),
                slots[0]
            )
        };
        self.report(
            Diagnostic::error("B0506", trailing.span, "this component takes no children")
                .label("these nodes would never be drawn")
                .with_label(callee, "its props have no `children`, and no node prop is left for them")
                .help(help)
                .spec("72-builders-modifiers-and-tokens"),
        );
    }

    /// A TS prop that holds a node: `ReactNode`, `ReactElement`, a Bloom view, or one of those
    /// optional.
    fn is_node_ty(&self, ty: &Ty) -> bool {
        match self.resolve(ty) {
            Ty::View(_) => true,
            Ty::Option(inner) => self.is_node_ty(&inner),
            Ty::Foreign(text) => {
                text.ends_with(".ReactNode")
                    || text.ends_with(".ReactElement")
                    || text.ends_with("JSX.Element")
            }
            _ => false,
        }
    }

    fn view_call(&mut self, expr: &Expr, call: &Call, ty: &Ty) -> Ty {
        // A view built by name as written (not a call the compiler made, which has no source).
        if let ExprKind::Name(name) = &call.callee.kind
            && self.source.get(call.callee.span.start as usize..call.callee.span.end as usize)
                == Some(name.as_str())
            && !self.lookup(name).is_some_and(|l| self.out.locals[l].span == call.callee.span)
        {
            self.out.built_views.insert(name.to_string());
        }
        let Ty::Fn(generic) = ty else { return Ty::Unknown };
        // A `struct X: ViewModifier` is applied to a view, never drawn itself.
        if generic.ret == Ty::View(Some("viewModifier")) && self.modifier_arg != Some(expr.id) {
            let name = match &call.callee.kind {
                ExprKind::Name(name) => name.clone(),
                _ => "X".into(),
            };
            self.report(
                Diagnostic::error("B0421", expr.span, format!("`{name}` is a modifier, applied to a view"))
                    .label("a `ViewModifier` is not a view")
                    .help(format!("apply it: `content.modifier({name}(…))`"))
                    .spec("72b-view-modifiers"),
            );
        }
        // A generic view's witness props, by its type parameters' names (`$w_T_Titled`).
        let witnesses: Vec<String> = generic
            .bounds
            .iter()
            .filter_map(|(param, protocol)| match param {
                Ty::Param(_, name) => Some(super::witness_param(name, protocol)),
                _ => None,
            })
            .collect();
        let Ty::Fn(f) = self.instantiate(ty) else { return Ty::Unknown };
        let params: Vec<String> = f.params.iter().filter_map(|p| p.name.clone()).collect();
        let (order, _) = self.bloom_args(call, &f, true);
        let trailing = order
            .iter()
            .position(|o| *o == Some(call.args.len()))
            .and_then(|slot| f.params[slot].name.clone());
        self.witnesses_of(expr, call.callee.span, &f);
        self.out.calls.insert(expr.id, CallRes::View { params, trailing, witnesses });
        f.ret.clone()
    }

    /// `view.modifier(Gate(…))` with `struct Gate: ViewModifier`. A stateful one (its members
    /// keep state or call hooks) is called once per render at the top of the view applying it,
    /// so it is applied in the view's `body` itself, from names declared before the body.
    fn view_modifier(&mut self, expr: &Expr, arg: &Arg, callee: &str, stateful: bool) -> Ty {
        let saved = self.modifier_arg.replace(arg.value.id);
        self.expr(&arg.value, None);
        self.modifier_arg = saved;
        if stateful {
            let in_closure = self.frames.last().is_some_and(|f| f.closure);
            match self.modifier_site.filter(|_| !in_closure) {
                None => self.report(
                    Diagnostic::error(
                        "B0422",
                        arg.value.span,
                        format!("`{callee}` keeps state, so it is applied in a view's `body`"),
                    )
                    .label("in a closure, a `for` row or a member, which may run any number of times")
                    .help(format!(
                        "apply it outside the rows (`VStack {{ … }}.modifier({callee}(…))`), or make `{callee}` keep no state"
                    ))
                    .spec("72b-view-modifiers"),
                ),
                Some(first) => {
                    let mut late: Vec<(String, Span)> = Vec::new();
                    super::walk_names(&arg.value, &mut |name, id| {
                        if let Some(super::NameRes::Local(local)) = self.out.names.get(&id)
                            && *local >= first
                            && !late.iter().any(|(n, _)| n == name)
                        {
                            late.push((name.to_string(), self.out.locals[*local].span));
                        }
                    });
                    if let Some((name, declared)) = late.first() {
                        self.report(
                            Diagnostic::error(
                                "B0422",
                                arg.value.span,
                                format!("`{callee}(…)` reads `{name}`, declared in the body"),
                            )
                            .label("a modifier that keeps state is set up before the body runs")
                            .with_label(*declared, "declared here")
                            .help(format!("make `{name}` a member of the view (`let {name} = …` beside the props)"))
                            .spec("72b-view-modifiers"),
                        );
                    }
                }
            }
        }
        self.out.view_modifiers.insert(expr.id, stateful);
        self.out.calls.insert(expr.id, CallRes::Modifier { object: false });
        Ty::View(None)
    }

    /// `.name(…)` on a view: the node takes it, with that many arguments, each
    /// a valid token where the spec takes a token.
    fn modifier(
        &mut self,
        expr: &Expr,
        call: &Call,
        kind: Option<&'static str>,
        name: &Ident,
        recv: &Ty,
        task_allowed: bool,
    ) -> Ty {
        if name.name == "task" {
            return self.task(expr, call, name, recv, task_allowed);
        }
        // `.ref(x)`, `.inputRef(x)`: the `@ref` itself, for the node to fill.
        if (name.name == "ref" || name.name.ends_with("Ref"))
            && let [arg] = call.args.as_slice()
            && matches!(arg.value.kind, ExprKind::Name(_))
        {
            self.ref_object = true;
            self.boundary(&arg.value, None);
            self.ref_object = false;
            self.out.calls.insert(expr.id, CallRes::Modifier { object: false });
            return recv.clone();
        }
        if name.name == "onChange" {
            return self.on_change(expr, call, name, recv, task_allowed);
        }
        // `.modifier(Gate(…))`, a `struct Gate: ViewModifier`: its body wraps the view.
        if name.name == "modifier"
            && let [arg] = call.args.as_slice()
            && arg.label.is_none()
            && let ExprKind::Call(inner) = &arg.value.kind
            && let ExprKind::Name(callee) = &inner.callee.kind
            && let Some(&stateful) = self.modifier_decls.get(callee.as_str())
        {
            return self.view_modifier(expr, arg, callee, stateful);
        }
        let kind = kind.unwrap_or("view");
        let Some(spec) = ui::node(kind) else { return recv.clone() };
        let ctor = spec.constructors.first().copied().unwrap_or(match kind {
            "menuActions" => "MenuActions",
            "menuContent" => "MenuContent",
            _ => "A view",
        });
        // A name the toolbar rename retired: B0952 with the new one, and the call is checked as the new one.
        let renamed_name;
        let name =
            match crate::retired::modifier(&name.name).filter(|r| ui::modifier_params(spec, r).is_some()) {
                Some(renamed) => {
                    self.report(crate::retired::diagnostic(&format!(".{}", name.name), renamed, name.span));
                    renamed_name = Ident { name: renamed.to_string(), span: name.span };
                    &renamed_name
                }
                None => name,
            };
        if let Some((arg, written, what)) = crate::literal_args::modifier_argument(ctor, &name.name, call) {
            self.literal_argument(arg, written, what);
        }
        let Some(params) = ui::modifier_params(spec, &name.name) else {
            let takers = ui::takers(&name.name);
            let help = match closest(&name.name, spec.modifiers.iter().copied()) {
                Some(near) => format!("did you mean `.{near}`?"),
                None if !takers.is_empty() => format!(
                    "{} take(s) `.{}`; `{ctor}` does not",
                    takers.iter().take(3).map(|t| format!("`{t}`")).collect::<Vec<_>>().join(", "),
                    name.name
                ),
                None => format!("see the modifiers `{ctor}` takes"),
            };
            let mut diagnostic =
                Diagnostic::error("B0501", name.span, format!("`{ctor}` has no modifier `.{}`", name.name))
                    .label("not a modifier of this node")
                    .help(help)
                    .docs(ui::node_docs(kind));
            if let Some(near) = closest(&name.name, spec.modifiers.iter().copied()) {
                diagnostic = diagnostic.fix(name.span, near);
            }
            self.report(diagnostic);
            self.args_unchecked(call);
            return recv.clone();
        };
        // A view is placed by the stack it is in (its `spacing:`) and by its container (`.padding` at the edges), never by a number of its own:
        // Bloom lays it out in the flow, the same on every platform, and a margin, an offset, a position or a z-index is a compensation for
        // a layout that is not said. An error, but for an offset the view computes (a drag's distance, a rail an animation moves): that is
        // motion, not placement, and stays a warning.
        if matches!(name.name.as_str(), "margin" | "offset" | "position" | "zIndex") {
            let motion = name.name == "offset"
                && !call.args.is_empty()
                && call.args.iter().all(|a| {
                    !matches!(a.value.kind, ExprKind::Str { .. } | ExprKind::ImplicitMember(_))
                        && written_number(&a.value).is_none()
                });
            let instead = match name.name.as_str() {
                "margin" => {
                    "the stack's `spacing:` between siblings, or the container's `.padding` at its edges"
                }
                "offset" | "position" => {
                    "the flow (a stack, its `spacing:`, `.padding`), or a `ZStack` where views are layered"
                }
                _ => "the order of the views: what is drawn later is over what is drawn before",
            };
            let message = format!("`.{}` places a view by a number of its own", name.name);
            let help = format!("use {instead}");
            let diagnostic = if motion || !self.strict_layout() {
                Diagnostic::warning("B0508", name.span, message).help(help)
            } else {
                Diagnostic::error("B0508", name.span, message).help(help)
            };
            self.report(diagnostic.label("out of the flow"));
        }
        let named: Vec<&Arg> = call.args.iter().filter(|a| a.label.is_some()).collect();
        let positional: Vec<&Expr> =
            call.args.iter().filter(|a| a.label.is_none()).map(|a| &a.value).collect();
        let object = !named.is_empty();
        // `.frame(width: "full")`: the named arguments are the object parameter's keys.
        if object {
            let object_param = params
                .iter()
                .map(|p| p.trim_end_matches('?'))
                .find(|p| matches!(ui::param_kind(spec, p), ParamKind::Object { .. }));
            match object_param.map(|p| ui::param_kind(spec, p)) {
                Some(ParamKind::Object { name: object_name, keys, set, points }) => {
                    // A typed object's fields (`.scrollLinked(over:scale:…)`): each its own type.
                    let typed = ui::object_fields(object_name).filter(|_| set.is_none());
                    for arg in &named {
                        let label = arg.label.as_ref().expect("named");
                        if !keys.contains(&label.name.as_str()) {
                            let help = closest(&label.name, keys.iter().copied()).map_or_else(
                                || format!("its keys are {}", keys.join(", ")),
                                |near| format!("did you mean `{near}:`?"),
                            );
                            self.report(
                                Diagnostic::error(
                                    "B0501",
                                    label.span,
                                    format!("`.{}` has no `{}`", name.name, label.name),
                                )
                                .label("not one of its keys")
                                .help(help)
                                .docs(ui::modifier_docs(&name.name)),
                            );
                            continue;
                        }
                        // `.frame(height: .window(0.75))`: a share of the window's height (SwiftUI's `containerRelativeFrame` of
                        // the window), for a height and its bounds only.
                        if name.name == "frame"
                            && let Some(share) = window_length(&arg.value)
                        {
                            self.window_length(&arg.value, share, &label.name);
                            continue;
                        }
                        match &set {
                            Some(set) if points => self.points_arg(&arg.value, set, &name.name),
                            Some(set) => self.token_arg(&arg.value, set, &name.name),
                            None => {
                                let kind = typed.as_ref().and_then(|fields| {
                                    fields.iter().find(|(key, _)| *key == label.name).map(|(_, kind)| *kind)
                                });
                                if kind.is_some_and(|kind| kind.trim_end_matches('?') == "binding") {
                                    self.binding_field(&name.name, &label.name, &arg.value);
                                    continue;
                                }
                                let expected = kind.map(|kind| self.field_type(kind));
                                let found = self.boundary(&arg.value, expected.as_ref());
                                if let Some(expected) = &expected
                                    && !matches!(expected, Ty::Unknown)
                                    && !self.coerce(&found, expected)
                                {
                                    self.mismatch(arg.value.span, &found, expected);
                                }
                            }
                        }
                    }
                    // A typed object's required field (`over:` of `.scrollLinked`, no `?`) is
                    // written, or the value it builds is missing one (read at the draw).
                    if let Some(fields) = &typed {
                        let missing: Vec<&str> = fields
                            .iter()
                            .filter(|(_, kind)| !kind.ends_with('?'))
                            .map(|(key, _)| *key)
                            .filter(|key| {
                                !named.iter().any(|a| a.label.as_ref().is_some_and(|l| l.name == *key))
                            })
                            .collect();
                        if !missing.is_empty() {
                            let list =
                                missing.iter().map(|k| format!("`{k}:`")).collect::<Vec<_>>().join(", ");
                            self.report(
                                Diagnostic::error(
                                    "B0207",
                                    name.span,
                                    format!("`.{}` needs {list}", name.name),
                                )
                                .help(format!("write `.{}({}: …)`", name.name, missing[0]))
                                .label("missing a required argument")
                                .docs(ui::modifier_docs(&name.name)),
                            );
                        }
                    }
                }
                _ => {
                    let label = named[0].label.as_ref().expect("named");
                    self.report(
                        Diagnostic::error(
                            "B0503",
                            label.span,
                            format!("`.{}` takes its arguments in order", name.name),
                        )
                        .label("no labels here")
                        .help(format!("write `.{}({})`", name.name, params.join(", ")))
                        .docs(ui::modifier_docs(&name.name)),
                    );
                    for arg in &named {
                        self.boundary(&arg.value, None);
                    }
                }
            }
        }
        let count = positional.len() + usize::from(call.trailing.is_some()) + usize::from(object);
        let (required, total) = ui::arity(params);
        if count < required || total.is_some_and(|t| count > t) {
            let expected = match total {
                Some(t) if t == required => required.to_string(),
                Some(t) => format!("{required} to {t}"),
                None => format!("{required} or more"),
            };
            self.report(
                Diagnostic::error(
                    "B0503",
                    call.args.first().map_or(name.span, |a| a.span),
                    format!("`.{}` takes {expected} argument(s), not {count}", name.name),
                )
                .label("wrong number of arguments")
                .help(format!(
                    "write `.{}({})`: a parameter marked ? is optional",
                    name.name,
                    params.join(", ")
                ))
                .docs(ui::modifier_docs(&name.name)),
            );
        }
        let node_kind = kind;
        let pairs = ui::paired(params, positional.len() + usize::from(call.trailing.is_some()));
        // `.environment(key, value)`: the value is the type the key holds.
        let mut environment_value: Option<Ty> = None;
        for (index, param) in pairs {
            let kind = ui::param_kind(spec, param);
            if index == positional.len() {
                // The trailing closure.
                let trailing = call.trailing.as_ref().expect("counted");
                match kind {
                    // `Sidebar().bottomToolbar { collapsed in … }`: drawn from whether the sidebar is folded.
                    ParamKind::View
                        if name.name == "bottomToolbar"
                            && trailing.params.len() == 1
                            && matches!(self.resolve(recv), Ty::View(Some("sidebar"))) =>
                    {
                        self.param_builder(trailing, Ty::Bool)
                    }
                    ParamKind::Children | ParamKind::View => self.builder_closure(trailing),
                    _ => {
                        let expected = modifier_closure(node_kind, &name.name, trailing.params.len(), recv)
                            .or_else(|| {
                                self.node_closure(call, node_kind, &name.name, trailing.params.len())
                            });
                        let ty = self.closure(trailing, expected.as_ref(), true);
                        let _ = ty;
                    }
                }
                continue;
            }
            let value = positional[index];
            // An `AppLayout`'s `.sidebar(Sidebar()…)`: the shell's sidebar is a `Sidebar` node, never
            // any view.
            if name.name == "sidebar" && matches!(self.resolve(recv), Ty::View(Some("appLayout"))) {
                self.shell_sidebar(value);
                continue;
            }
            if name.name == "environment" && index == 0 {
                environment_value = self.environment_key_arg(value);
                continue;
            }
            if name.name == "environment"
                && index == 1
                && let Some(ty) = environment_value.take()
            {
                self.boundary(value, Some(&ty));
                continue;
            }
            // `.drag(.horizontal) { d in … }`: the one axis the finger moves the view along (an `axis` token), the other left to the
            // scroll under it. (The spec's first parameter is a React motion value; a closure there is the drag's own.)
            if name.name == "drag" && index == 0 && call.trailing.is_some() {
                self.token_arg(value, &ui::str_set("axis"), &name.name);
                continue;
            }
            // `.help("Share this post")`: words (a tooltip and the view's description), or `none` for none.
            if name.name == "help" && index == 0 {
                let words = Ty::Option(Box::new(Ty::Str));
                let found = self.boundary(value, Some(&words));
                if !self.coerce(&found, &words) {
                    self.mismatch(value.span, &found, &words);
                }
                continue;
            }
            // `.glyphBadge(item.badge, selected)`: a destination's mark (`TabBadge`, or `none` for none) and whether the glyph sits on the
            // accent's fill.
            if name.name == "glyphBadge" {
                let expected = if index == 0 {
                    match self.type_names.get("TabBadge").cloned() {
                        Some(TypeName::Def(def)) => Some(Ty::Option(Box::new(Ty::Adt(def, Vec::new())))),
                        _ => None,
                    }
                } else {
                    Some(Ty::Bool)
                };
                let found = self.boundary(value, expected.as_ref());
                if let Some(expected) = &expected
                    && !self.coerce(&found, expected)
                {
                    self.mismatch(value.span, &found, expected);
                }
                continue;
            }
            // `.bottomToolbar(.reply("Reply to @nate", text: draft, onText: { … }).onSubmit { … })`: what the screen asks of the app's
            // one bottom toolbar, the standard library's `BottomToolbarMode` (`docs/toolbar-contract.md` §10); a view there is the
            // screen's own bar (`.bottomToolbar(view, options)`).
            if name.name == "bottomToolbar"
                && index == 0
                && positional.len() == 1
                && call.trailing.is_none()
                && let Some(TypeName::Def(def)) = self.type_names.get("BottomToolbarMode").cloned()
            {
                let mode = Ty::Adt(def, Vec::new());
                if self.names_toolbar_mode(value, &mode) {
                    let found = self.boundary(value, Some(&mode));
                    if !self.coerce(&found, &mode) {
                        self.mismatch(value.span, &found, &mode);
                    }
                    self.out.toolbar_modes.insert(value.id);
                    continue;
                }
            }
            // `.onVisible(0.6) { visible in … }`: the share of the view that is on screen when it counts as visible.
            if name.name == "onVisible" && index == 0 && call.trailing.is_some() {
                let found = self.boundary(value, Some(&Ty::Float));
                if !self.coerce(&found, &Ty::Float) {
                    self.mismatch(value.span, &found, &Ty::Float);
                }
                continue;
            }
            // `.presentationDetents([.medium, .fraction(0.3)])`: a list of the standard library's `PresentationDetent`, so each
            // `.medium`, `.large`, `.fraction(…)` and `.height(…)` is one of its members, as SwiftUI's `Set<PresentationDetent>`.
            if name.name == "presentationDetents"
                && index == 0
                && let Some(TypeName::Def(def)) = self.type_names.get("PresentationDetent").cloned()
            {
                let detents = Ty::List(Box::new(Ty::Adt(def, Vec::new())));
                let found = self.boundary(value, Some(&detents));
                if !self.coerce(&found, &detents) {
                    self.mismatch(value.span, &found, &detents);
                }
                continue;
            }
            match kind {
                ParamKind::Token(set) => self.token_arg(value, &set, &name.name),
                ParamKind::TokenOrPoints(set) => self.points_arg(value, &set, &name.name),
                ParamKind::Bool => {
                    self.expr(value, Some(&Ty::Bool));
                }
                ParamKind::View | ParamKind::Children => self.child(value),
                // `.accessory(if open { row })`: an `if` without `else` is an optional child.
                ParamKind::Object { .. } | ParamKind::Any if matches!(&value.kind, ExprKind::If(i) if i.otherwise.is_none()) => {
                    self.child(value)
                }
                ParamKind::Object { name: object, set, .. } => {
                    let ty = self.object_expected(object, false, value);
                    // An object of tokens (`.presentAt(.bottom, { md: .right })`): a value written as a token is one of its set, as a
                    // modifier's own argument is; any other value is the object's to check.
                    if ty.is_none()
                        && let Some(set) = &set
                        && let ExprKind::Record(entries) = &value.kind
                        && entries.iter().any(|e| matches!(e, RecordEntry::Field { value: v, .. } if matches!(v.kind, ExprKind::ImplicitMember(_))))
                    {
                        for entry in entries {
                            if let RecordEntry::Field { value: field, .. } = entry {
                                if matches!(field.kind, ExprKind::ImplicitMember(_)) {
                                    self.token_arg(field, set, &name.name);
                                } else {
                                    self.boundary(field, None);
                                }
                            }
                        }
                        continue;
                    }
                    self.boundary(value, ty.as_ref());
                }
                ParamKind::ObjectList(object) => {
                    let ty = self.object_expected(object, true, value);
                    self.boundary(value, ty.as_ref());
                }
                ParamKind::Any => {
                    let expected = match &value.kind {
                        ExprKind::Closure(c) => modifier_closure(node_kind, &name.name, c.params.len(), recv)
                            .or_else(|| self.node_closure(call, node_kind, &name.name, c.params.len())),
                        _ => None,
                    };
                    self.boundary(value, expected.as_ref());
                    self.element_fields(value, crate::ui::element_fields(&name.name));
                }
            }
        }
        self.out.calls.insert(expr.id, CallRes::Modifier { object });
        recv.clone()
    }

    /// Whether `.bottomToolbar`'s one argument is a `BottomToolbarMode` (`mode`) rather than a view: one of its members
    /// (`.tabs`, `.reply(…)`, `BottomToolbarMode.hidden`), its builders chained on one (`.reply(…).onSubmit { … }`), a choice of
    /// them (`searching ? .search(…) : .tabs`), or a value already typed as one.
    fn names_toolbar_mode(&self, value: &Expr, mode: &Ty) -> bool {
        match &value.kind {
            ExprKind::ImplicitMember(_) => true,
            ExprKind::Name(name) if name == "BottomToolbarMode" => true,
            ExprKind::Name(name) => {
                self.lookup(name).is_some_and(|local| self.resolve(&self.out.locals[local].ty) == *mode)
            }
            ExprKind::Paren(inner) | ExprKind::Field(inner, _) => self.names_toolbar_mode(inner, mode),
            ExprKind::Call(call) => self.names_toolbar_mode(&call.callee, mode),
            ExprKind::Ternary(_, then, otherwise) => {
                self.names_toolbar_mode(then, mode) || self.names_toolbar_mode(otherwise, mode)
            }
            _ => false,
        }
    }

    /// `.environment(\.k, v)` or `.environment(k, v)`: the environment key `k` this file declares or
    /// imports, and the type of the value it holds. `\.k` is the key, as `@Environment(\.k)` reads it
    /// (never a field of a struct), so it asks for no struct.
    fn environment_key_arg(&mut self, value: &Expr) -> Option<Ty> {
        let ExprKind::KeyPath { root: None, path, chained } = &value.kind else {
            self.boundary(value, None);
            return match &value.kind {
                ExprKind::Name(name) => {
                    let local = self.lookup(name)?;
                    self.environment_value_ty(local)
                }
                _ => None,
            };
        };
        let [key] = path.as_slice() else {
            self.report(
                Diagnostic::error("B0212", value.span, "an environment key is one name")
                    .label("a key path of several fields")
                    .help("name the key: `.environment(\\.session, value)`")
                    .spec("74-environment"),
            );
            return None;
        };
        let Some(local) = self.lookup(&key.name).filter(|_| !chained.first().copied().unwrap_or(false))
        else {
            self.report(
                Diagnostic::error(
                    "B0202",
                    key.span,
                    format!("no environment key `\\.{}` in scope", key.name),
                )
                .label("not a key declared or imported here")
                .help(
                    "import the module that declares it, or set a built-in value with its own modifier \
                         (`.disabled()`, `.controlSize(…)`, `.buttonStyle(…)`)",
                )
                .spec("74-environment"),
            );
            return None;
        };
        self.out.env_key_paths.insert(value.id, local);
        self.environment_value_ty(local)
    }

    /// `.md`, `.caption1`, `.primary.opacity(0.1)` (2.0): a token by its Swift name, recorded
    /// for the emitter as the token string. False when `value` is not written so.
    /// `subject` names what takes it in a diagnostic (`` `.padding` ``).
    fn swift_token(&mut self, value: &Expr, set: &Rc<StrSet>, subject: &str) -> bool {
        let (member, opacity) = match &value.kind {
            ExprKind::ImplicitMember(member) => (member, None),
            // `.primary.opacity(0.1)`: a colour role at an opacity (`"primary/10"`).
            ExprKind::Call(call)
                if (set.name == "color" || set.name == "ring")
                    && let ExprKind::Field(inner, method) = &call.callee.kind
                    && method.name == "opacity"
                    && let ExprKind::ImplicitMember(member) = &inner.kind
                    && let [arg] = call.args.as_slice() =>
            {
                (member, Some(arg))
            }
            _ => return false,
        };
        let Some(token) = ui::swift_token(&set.name, &member.name) else {
            if !set.token && set.values.iter().any(|v| v == &member.name) {
                return false;
            }
            let help = match closest(&member.name, ui::swift_names(&set.name)) {
                Some(near) => format!("did you mean `.{near}`?"),
                None => format!("write one of the {} tokens", set.name),
            };
            self.report(
                Diagnostic::error(
                    "B0502",
                    member.span,
                    format!("{subject} takes {} tokens, and `.{}` is not one", set.name, member.name),
                )
                .label("not a token of this set")
                .help(help)
                .docs(ui::token_docs(set)),
            );
            return true;
        };
        let token = match opacity {
            None => token.to_string(),
            Some(arg) => {
                let percent = match &arg.value.kind {
                    ExprKind::Float(f) => Some((f * 100.0).round() as i64),
                    _ => None,
                };
                match percent
                    .map(|p| p.to_string())
                    .filter(|p| ui::token_set("opacity").is_some_and(|o| o.contains(&p.as_str())))
                {
                    Some(p) => format!("{token}/{p}"),
                    None => {
                        self.report(
                            Diagnostic::error(
                                "B0502",
                                arg.value.span,
                                "`.opacity(…)` takes an opacity token",
                            )
                            .label("not an opacity Bloom names")
                            .help("write a fraction of the opacity scale: 0.05, 0.1, 0.2, 0.25, …")
                            .docs(ui::token_docs(set)),
                        );
                        return true;
                    }
                }
            }
        };
        self.out.swift_tokens.insert(value.id, token);
        true
    }

    /// Whether `value` is an app's own colour: `Color(hex:)`, `Color(mix:with:by:)`, `Color(light:dark:)` or any value typed as a
    /// colour (a `Color` a view or a struct holds). A string is a token written as text, never one.
    fn app_color(&mut self, value: &Expr) -> bool {
        if matches!(value.kind, ExprKind::Str { .. } | ExprKind::ImplicitMember(_)) {
            return false;
        }
        let color = Ty::Strings(ui::str_set("color"));
        let found = self.expr(value, Some(&color));
        let ok = matches!(self.resolve(&found), Ty::Strings(set) if set.name == "color");
        if ok {
            self.out.types.insert(value.id, found);
        }
        ok
    }

    /// A token parameter: a literal in the set, or a value of the set's type.
    fn token_arg(&mut self, value: &Expr, set: &Rc<StrSet>, modifier: &str) {
        // `.font(.display)`: the display face named by hand. Bloom's `Text` sets it itself, for the titles of the ramp and a
        // heading; an app that wants other faces packs them (`bloom.json`'s `app.fonts`, `assets/fonts/`).
        if modifier == "font" && names_display_face(value) {
            self.report(
                Diagnostic::error("B0510", value.span, "a view does not name its face: Bloom's `Text` sets the display face")
                    .label("the display face, named by hand")
                    .help("make the text a title: a title step (`.font(.title1)`, `.largeTitle`, `.display1`…) or a heading (`.headingLevel(1)`); an app that wants another face packs it under Bloom's file name (`assets/fonts/BlomusModernus-Regular.ttf`, `bloom.json`'s `app.fonts`)")
                    .docs(ui::token_docs(set)),
            );
            self.out.types.insert(value.id, Ty::Strings(set.clone()));
            return;
        }
        // `.tint(support ? .success : none)`: where TS takes `undefined`, `none` leaves the
        // modifier unapplied (R4).
        if let Some(handled) = self.none_token(value, set, modifier) {
            if handled {
                let ty = Ty::Option(Box::new(Ty::Strings(set.clone())));
                self.out.types.insert(value.id, ty.clone());
                self.span_type((value.span, ty));
            }
            return;
        }
        // `.animation(.linear(duration: 300).delay(80), value: x)`: a motion is a token or the standard library's
        // `Animation`, a timing of the app's own (SwiftUI's `timingCurve`, `linear`, `easeIn`…, `delay`).
        if set.name == "motion" && self.animation_arg(value) {
            return;
        }
        // `isLiked ? .danger : .neutral`: a token each way.
        if let ExprKind::Ternary(cond, then, otherwise) = &value.kind
            && [then, otherwise].iter().any(|b| matches!(b.kind, ExprKind::ImplicitMember(_)))
        {
            self.expr(cond, Some(&Ty::Bool));
            self.token_arg(then, set, modifier);
            self.token_arg(otherwise, set, modifier);
            let ty = Ty::Strings(set.clone());
            self.out.types.insert(value.id, ty.clone());
            self.span_type((value.span, ty));
            return;
        }
        // `.supportingLines(2)`: a count the runtime takes as a number, its range TypeScript's.
        if ui::takes_number(&set.name)
            && written_number(value).is_some_and(|number| number.parse::<u32>().is_ok())
        {
            self.expr(value, Some(&Ty::Int));
            return;
        }
        // `.padding(.horizontal, "13")`, `.spacing(6)`, `.corner("15")`: a padding, a gap, an inset and a corner take a step of
        // Bloom's one scale, never a number between two steps.
        if let Some(scale) = ui::step_scale(modifier) {
            let written = match &value.kind {
                ExprKind::Str { parts, .. } if parts.iter().all(|p| matches!(p, StrPart::Text(_))) => {
                    Some((super::plain_text(parts), true))
                }
                _ => written_number(value).map(|n| (n, false)),
            };
            if let Some((text, quoted)) = written
                && let Ok(points) = text.parse::<f64>()
            {
                self.off_step(value, set, modifier, scale, &text, points, quoted);
                return;
            }
        }
        if let Some(number) = written_number(value) {
            // `.opacity(0.5)`: the rung of that value (`half`; `0.4` is `"40"`).
            let token =
                if set.values.contains(&number) { Some(number.clone()) } else { opacity_token(&number, set) };
            let help = match &token {
                Some(token) => format!("write the token: `\"{token}\"`"),
                None => format!("write one of the {} tokens", set.name),
            };
            let mut diagnostic = Diagnostic::error(
                "B0502",
                value.span,
                format!("{} takes {} tokens, not the number {number}", modifier_subject(modifier), set.name),
            )
            .help(help)
            .label("a number written out")
            .docs(ui::token_docs(set));
            if let Some(token) = token {
                diagnostic = diagnostic.fix(value.span, format!("\"{token}\""));
            }
            self.report(diagnostic);
            return;
        }
        // `.size(logoSize)`: a number the view computes, where the set takes one written out too (an avatar's diameter in points);
        // anything else of the set's type (`let size: AvatarSize`) is its token.
        if ui::takes_number(&set.name)
            && !matches!(value.kind, ExprKind::Str { .. } | ExprKind::ImplicitMember(_))
        {
            let ty = self.boundary(value, None);
            if matches!(self.resolve(&ty), Ty::Int | Ty::Float) {
                return;
            }
            self.out.types.remove(&value.id);
        }
        let expected = Ty::Strings(set.clone());
        if self.swift_token(value, set, &modifier_subject(modifier)) {
            self.out.types.insert(value.id, expected);
            return;
        }
        // A set whose TS type also takes a boolean (`HitTesting`, `Condition | boolean`).
        if ui::takes_bool(&set.name) && !matches!(value.kind, ExprKind::Str { .. }) {
            let ty = self.boundary(value, None);
            let ty = match self.resolve(&ty) {
                Ty::Option(inner) => self.resolve(&inner),
                other => other,
            };
            if matches!(ty, Ty::Bool | Ty::Foreign(_) | Ty::Unknown) {
                return;
            }
            self.out.types.remove(&value.id);
        }
        if let ExprKind::Str { parts, .. } = &value.kind
            && parts.iter().all(|p| matches!(p, StrPart::Text(_)))
        {
            let text = super::plain_text(parts);
            if !ui::token_ok(set, &text) {
                self.bad_token(value.span, set, &text, Some(modifier));
                self.out.types.insert(value.id, expected);
                return;
            }
        }
        // A `Tone?` where TS takes `undefined`.
        let expected = if ui::takes_none(modifier) { Ty::Option(Box::new(expected)) } else { expected };
        self.expr(value, Some(&expected));
    }

    /// Whether the layout rules (B0511, B0508) are errors here: a file of the package being checked (`strict_layout`), not one
    /// of a package it depends on, which its own `bloom check` holds to them, with the compiler it pins.
    fn strict_layout(&self) -> bool {
        self.options.strict_layout
            && self.options.package.as_ref().is_none_or(|root| {
                let file = std::path::absolute(&self.path).unwrap_or_else(|_| self.path.clone());
                let root = std::path::absolute(root).unwrap_or_else(|_| root.clone());
                file.starts_with(&root)
            })
    }

    /// A number written where a step of a scale goes (`.padding(.horizontal, "13")`, `.spacing(6)`, `.corner("15")`): B0511, which
    /// names the nearest step and rewrites the number to it (`bloom fmt --fix-only`). A written number (`6`) is B0502 as any
    /// number where a token goes, with the same fix.
    #[allow(clippy::too_many_arguments)]
    fn off_step(
        &mut self,
        value: &Expr,
        set: &Rc<StrSet>,
        modifier: &str,
        scale: &str,
        text: &str,
        points: f64,
        quoted: bool,
    ) {
        let (step, step_points) = ui::nearest_step(scale, points.abs());
        let negative = points < 0.0 && step_points > 0.0;
        let written = if negative {
            format!("\"-{step}\"")
        } else {
            crate::swift_token_name(&set.name, step)
                .map_or_else(|| format!("\"{step}\""), |name| format!(".{name}"))
        };
        let shown = if quoted { format!("`\"{text}\"`") } else { format!("the number {text}") };
        let step_shown = format!("{}{}", if negative { "-" } else { "" }, step_points);
        let subject = modifier_subject(modifier);
        let what = if scale == "corner" { "a corner" } else { "a padding, a gap or an inset" };
        let message = format!("{subject} takes a step of the {scale} scale, not {shown}");
        let help = format!(
            "the nearest step is `{written}` ({step_shown}); {what} is a step of Bloom's one scale, and a component whose geometry needs \
             another number names it once (`defineTokens`)"
        );
        let diagnostic = if quoted && !self.strict_layout() {
            Diagnostic::warning("B0511", value.span, message).help(help)
        } else if quoted {
            Diagnostic::error("B0511", value.span, message).help(help)
        } else {
            Diagnostic::error("B0502", value.span, message).help(help)
        };
        self.report(
            diagnostic.label("between the scale's steps").fix(value.span, written).docs(ui::token_docs(set)),
        );
        self.out.types.insert(value.id, Ty::Strings(set.clone()));
    }

    /// A motion argument that is an `Animation` (the standard library's timing): checked as one, true. A call rooted in an
    /// implicit member (`.linear(duration: 300)`, `.easeIn(duration: 150).delay(80)`) is `Animation`'s static function; a
    /// name, a field or an explicit call whose type is `Animation` is taken as it is. False: a token, checked as one.
    fn animation_arg(&mut self, value: &Expr) -> bool {
        let Some(TypeName::Def(def)) = self.type_names.get("Animation").cloned() else { return false };
        let want = Ty::Adt(def, Vec::new());
        // `.linear(duration: d)`, `.timingCurve(…).delay(…)`, `Animation.easeIn(duration: 150)`: a static call of
        // `Animation`, possibly chained.
        fn implicit_call(e: &Expr) -> bool {
            match &e.kind {
                ExprKind::Call(call) => match &call.callee.kind {
                    ExprKind::ImplicitMember(_) => true,
                    ExprKind::Field(inner, _) => {
                        implicit_call(inner) || matches!(&inner.kind, ExprKind::Name(n) if n == "Animation")
                    }
                    _ => false,
                },
                ExprKind::Paren(inner) => implicit_call(inner),
                // `traveling ? .linear(duration: d) : .linear(duration: 0)`: a timing each way.
                ExprKind::Ternary(_, then, otherwise) => implicit_call(then) || implicit_call(otherwise),
                _ => false,
            }
        }
        if implicit_call(value) {
            self.expr(value, Some(&want));
            self.out.types.insert(value.id, want.clone());
            return true;
        }
        if !matches!(value.kind, ExprKind::Name(_) | ExprKind::Field(..) | ExprKind::Call(_)) {
            return false;
        }
        let ty = self.boundary(value, None);
        let ty = match self.resolve(&ty) {
            Ty::Option(inner) => self.resolve(&inner),
            other => other,
        };
        if matches!(ty, Ty::Adt(d, _) if d == def) {
            return true;
        }
        self.out.types.remove(&value.id);
        false
    }

    /// A token argument that is `none`, or a conditional with a `none` branch: checked, each
    /// other branch a token (`Some(true)`), or refused where TS takes no `undefined`
    /// (`Some(false)`). `None`: not such an argument.
    fn none_token(&mut self, value: &Expr, set: &Rc<StrSet>, modifier: &str) -> Option<bool> {
        let (cond, then, otherwise) = match &value.kind {
            ExprKind::None => (None, None, None),
            ExprKind::Paren(inner) => return self.none_token(inner, set, modifier),
            ExprKind::Ternary(cond, then, otherwise) if super::ends_in_none(value) => {
                (Some(cond), Some(then), Some(otherwise))
            }
            _ => return None,
        };
        if !ui::takes_none(modifier) {
            self.report(
                Diagnostic::error("B0502", value.span, format!("`.{modifier}` does not take `none`"))
                    .label("it may be `none`")
                    .help(format!(
                        "give it a {} token each way, or apply `.{modifier}` only where it has one",
                        set.name
                    ))
                    .docs(ui::token_docs(set)),
            );
            self.boundary(value, None);
            return Some(false);
        }
        if let Some(cond) = cond {
            self.expr(cond, Some(&Ty::Bool));
        }
        for branch in [then, otherwise].into_iter().flatten() {
            if !matches!(branch.kind, ExprKind::None) {
                self.token_arg(branch, set, modifier);
            }
        }
        Some(true)
    }

    /// `.window(share)` as a frame's `key`: a height (`height`, `minHeight`, `maxHeight`) that is `share` of the window's, a
    /// `Double` from 0 to 1 (a written one is checked here).
    fn window_length(&mut self, value: &Expr, share: &Expr, key: &str) {
        self.expr(share, Some(&Ty::Float));
        if !matches!(key, "height" | "minHeight" | "maxHeight") {
            self.report(
                Diagnostic::error(
                    "B0502",
                    value.span,
                    format!("`.window(_)` is a share of the window's height, and `{key}:` is no height"),
                )
                .label("a height only")
                .help("write it as `height:`, `minHeight:` or `maxHeight:`; a width relative to the parent is a fraction (`\"1/2\"`, `\"48%\"`)")
                .docs(ui::modifier_docs("frame")),
            );
            return;
        }
        if let Some(n) = written_number(share).and_then(|n| n.parse::<f64>().ok())
            && !(0.0..=1.0).contains(&n)
        {
            self.report(
                Diagnostic::error("B0502", share.span, format!("`.window({n})` is no share of the window"))
                    .label("from 0 to 1")
                    .help("a share of the window's height is from 0 to 1: three quarters is `.window(0.75)`")
                    .docs(ui::modifier_docs("frame")),
            );
        }
        self.out.window_lengths.insert(value.id);
        self.out.types.insert(value.id, Ty::Unknown);
    }

    /// A parameter that takes points (a computed number) or a token.
    fn points_arg(&mut self, value: &Expr, set: &Rc<StrSet>, modifier: &str) {
        // `.tracking(0.5)`: a letter spacing written in points (SwiftUI's `.tracking(_:)`), beside the em tokens (`.wide`); `.flex(2)`:
        // a weight in its stack (twice a `.flex(1)` sibling's share), beside the flex tokens.
        if (modifier == "flex" && written_number(value).is_some())
            || (modifier == "tracking" && written_number(value).is_some_and(|n| !set.values.contains(&n)))
        {
            self.expr(value, Some(&Ty::Float));
            return;
        }
        if written_number(value).is_some() || matches!(value.kind, ExprKind::ImplicitMember(_)) {
            self.token_arg(value, set, modifier);
            return;
        }
        // `width: w == "100%" ? "full" : w`: each branch a token or points of its own, the
        // test narrowing each as in any conditional.
        let token = |e: &Expr| matches!(e.kind, ExprKind::Str { .. } | ExprKind::ImplicitMember(_));
        if let ExprKind::Ternary(cond, then, otherwise) = &value.kind
            && (token(then) || token(otherwise))
        {
            self.expr(cond, Some(&Ty::Bool));
            self.push();
            self.narrow_present(cond);
            self.points_arg(then, set, modifier);
            self.pop();
            self.push();
            self.narrow(cond, BinaryOp::Eq, BinaryOp::Or);
            self.points_arg(otherwise, set, modifier);
            self.pop();
            self.out.types.insert(value.id, Ty::Unknown);
            return;
        }
        let ty = self.boundary(value, None);
        let ty = match self.resolve(&ty) {
            // A frame's side may be `none` (Swift's `frame(width: CGFloat?)`): left out.
            Ty::Option(inner) if modifier == "frame" => self.resolve(&inner),
            other => other,
        };
        match ty {
            Ty::Int | Ty::Float | Ty::Foreign(_) | Ty::Unknown => {}
            _ => {
                self.out.types.remove(&value.id);
                self.token_arg(value, set, modifier);
            }
        }
    }

    /// `Color(red:green:blue:)`, `Color(red:green:blue:opacity:)` (SwiftUI's sRGB, each channel a
    /// `Double` from 0 to 1), `Color(hex:)` (Bloom's, a `String`) or `Color(mix:with:by:)`: an
    /// app colour, typed as a colour (`Color`), so it goes wherever a colour token does. Written
    /// out, its value is known here (`CallRes::Color`'s `argb`), and a hex that is none, or a
    /// channel outside 0 to 1, is an error.
    fn color_init(&mut self, expr: &Expr, call: &Call) -> Ty {
        let color = Ty::Strings(ui::str_set("color"));
        let labels: Vec<&str> =
            call.args.iter().map(|a| a.label.as_ref().map_or("_", |l| l.name.as_str())).collect();
        let hex = match labels.as_slice() {
            ["mix", "with", "by"] => return self.color_mix(expr, call),
            ["light", "dark"] => return self.color_pair(expr, call),
            ["hex"] => true,
            ["red", "green", "blue"] | ["red", "green", "blue", "opacity"] => false,
            _ => {
                // A mix's colours are tokens even where its labels are not right.
                let set = ui::str_set("color");
                for arg in &call.args {
                    match arg.label.as_ref().map(|l| l.name.as_str()) {
                        Some("mix" | "with") => self.token_arg(&arg.value, &set, "Color(mix:with:by:)"),
                        Some("light" | "dark") => self.token_arg(&arg.value, &set, "Color(light:dark:)"),
                        _ => {
                            self.boundary(&arg.value, None);
                        }
                    }
                }
                if let Some(trailing) = &call.trailing {
                    self.closure(trailing, None, true);
                }
                self.report(
                    Diagnostic::error(
                        "B0207",
                        call.callee.span,
                        "`Color(…)` takes `red:green:blue:` (and `opacity:`), `hex:`, `mix:with:by:` or `light:dark:`",
                    )
                    .label("no such initializer")
                    .help("write `Color(red: 0.55, green: 0.36, blue: 0.96)`, `Color(hex: \"#8b5cf6\")` `Color(mix: .muted, with: Color(hex: \"#0095f6\"), by: 0.5)` or `Color(light: Color(hex: \"#9b6b00\"), dark: Color(hex: \"#e5b544\"))`")
                    .docs(ui::token_docs(&ui::str_set("color"))),
                );
                self.out.types.insert(expr.id, color.clone());
                return color;
            }
        };
        if call.trailing.is_some() {
            self.report(
                Diagnostic::error("B0207", call.callee.span, "`Color(…)` takes no closure")
                    .label("a trailing closure")
                    .help("write its channels or its hex as arguments: `Color(hex: \"#8b5cf6\")`")
                    .docs(ui::token_docs(&ui::str_set("color"))),
            );
        }
        let argb = if hex {
            let value = &call.args[0].value;
            self.expr(value, Some(&Ty::Str));
            match &value.kind {
                ExprKind::Str { parts, .. } if parts.iter().all(|p| matches!(p, StrPart::Text(_))) => {
                    let text = super::plain_text(parts);
                    let argb = hex_argb(&text);
                    if argb.is_none() {
                        self.report(
                            Diagnostic::error("B0502", value.span, format!("`{text}` is no hex colour"))
                                .label("not `#rgb`, `#rgba`, `#rrggbb` or `#rrggbbaa`")
                                .help(
                                    "write the colour's hex, its alpha last: `\"#8b5cf6\"`, `\"#8b5cf680\"`",
                                )
                                .docs(ui::token_docs(&ui::str_set("color"))),
                        );
                    }
                    argb
                }
                _ => None,
            }
        } else {
            let mut bytes = Vec::new();
            for arg in &call.args {
                self.expr(&arg.value, Some(&Ty::Float));
                let written = match &arg.value.kind {
                    ExprKind::Int(n) => Some(*n as f64),
                    ExprKind::Float(f) => Some(*f),
                    ExprKind::Unary(UnaryOp::Neg, inner) => match inner.kind {
                        ExprKind::Int(n) => Some(-(n as f64)),
                        ExprKind::Float(f) => Some(-f),
                        _ => None,
                    },
                    _ => None,
                };
                if let Some(v) = written
                    && !(0.0..=1.0).contains(&v)
                {
                    let label = arg.label.as_ref().map_or("", |l| l.name.as_str());
                    self.report(
                        Diagnostic::error(
                            "B0502",
                            arg.value.span,
                            format!("`{label}:` is a fraction from 0 to 1, not {v}"),
                        )
                        .label("outside 0 to 1")
                        .help(if v > 1.0 && v <= 255.0 {
                            format!("a byte is the fraction {v} / 255, or write the colour as `Color(hex:)`")
                        } else {
                            "write a fraction from 0 to 1".to_string()
                        })
                        .docs(ui::token_docs(&ui::str_set("color"))),
                    );
                }
                bytes.push(written.map(channel_byte));
            }
            if bytes.len() == 3 {
                bytes.push(Some(255));
            }
            match bytes.as_slice() {
                [Some(r), Some(g), Some(b), Some(a)] => Some(a << 24 | r << 16 | g << 8 | b),
                _ => None,
            }
        };
        self.out.calls.insert(expr.id, CallRes::Color { hex, argb });
        color
    }

    /// `Color(mix: a, with: b, by: t)` (SwiftUI's `Color.mix(with:by:)`): `a` mixed toward `b`
    /// by the fraction `t`, from 0 (`a`) to 1 (`b`), computed where the view runs because a
    /// role colour (`.muted`) is only a colour once the theme in scope has answered. Either
    /// colour is anything a colour is (a role, `Color(hex:)`, another mix), `t` any `Double`; one
    /// written out must lie from 0 to 1.
    fn color_mix(&mut self, expr: &Expr, call: &Call) -> Ty {
        let color = Ty::Strings(ui::str_set("color"));
        let set = ui::str_set("color");
        if call.trailing.is_some() {
            self.report(
                Diagnostic::error("B0207", call.callee.span, "`Color(…)` takes no closure")
                    .label("a trailing closure")
                    .help("write the colours and the fraction as arguments: `Color(mix: .muted, with: .primary, by: 0.5)`")
                    .docs(ui::token_docs(&set)),
            );
        }
        for arg in &call.args[..2] {
            self.token_arg(&arg.value, &set, "Color(mix:with:by:)");
        }
        let fraction = &call.args[2].value;
        self.expr(fraction, Some(&Ty::Float));
        let written = match &fraction.kind {
            ExprKind::Int(n) => Some(*n as f64),
            ExprKind::Float(f) => Some(*f),
            ExprKind::Unary(UnaryOp::Neg, inner) => match inner.kind {
                ExprKind::Int(n) => Some(-(n as f64)),
                ExprKind::Float(f) => Some(-f),
                _ => None,
            },
            _ => None,
        };
        if let Some(v) = written
            && !(0.0..=1.0).contains(&v)
        {
            self.report(
                Diagnostic::error(
                    "B0502",
                    fraction.span,
                    format!("`by:` is a fraction from 0 to 1, not {v}"),
                )
                .label("outside 0 to 1")
                .help("write the share of the second colour, from 0 (the first colour) to 1 (the second)")
                .docs(ui::token_docs(&set)),
            );
        }
        self.out.calls.insert(expr.id, CallRes::ColorMix);
        color
    }

    /// `Color(light: a, dark: b)`: `a` in the light scheme, `b` in the dark one, chosen where the
    /// view runs because only there is the scheme known. Either colour is anything a colour is (a
    /// role, `Color(hex:)`, a mix).
    fn color_pair(&mut self, expr: &Expr, call: &Call) -> Ty {
        let color = Ty::Strings(ui::str_set("color"));
        let set = ui::str_set("color");
        if call.trailing.is_some() {
            self.report(
                Diagnostic::error("B0207", call.callee.span, "`Color(…)` takes no closure")
                    .label("a trailing closure")
                    .help(
                        "write the two colours as arguments: `Color(light: .foreground, dark: .background)`",
                    )
                    .docs(ui::token_docs(&set)),
            );
        }
        for arg in &call.args {
            self.token_arg(&arg.value, &set, "Color(light:dark:)");
        }
        self.out.calls.insert(expr.id, CallRes::ColorPair);
        color
    }

    fn task(&mut self, expr: &Expr, call: &Call, name: &Ident, recv: &Ty, allowed: bool) -> Ty {
        if !allowed {
            self.report(
                Diagnostic::error("B0431", name.span, "`.task` goes on the body's root view")
                    .label("a task belongs to the view that runs it")
                    .help("move it to the end of the body's outermost chain")
                    .spec("8-effects-tasks-and-concurrency"),
            );
        }
        for arg in &call.args {
            match arg.label.as_ref().map(|l| l.name.as_str()) {
                Some("id") => {
                    self.expr(&arg.value, None);
                }
                _ => self.report(
                    Diagnostic::error("B0207", arg.span, "`.task` takes `id:` and a closure")
                        .label("not `id:`")
                        .help("write `.task { … }` or `.task(id: value) { … }`")
                        .spec("8-effects-tasks-and-concurrency"),
                ),
            }
        }
        match &call.trailing {
            Some(trailing) => {
                self.frames.last_mut().expect("a frame").task = true;
                self.closure(
                    trailing,
                    Some(&Ty::Fn(Rc::new(FnTy {
                        params: Vec::new(),
                        ret: Ty::Unit,
                        is_async: false,
                        generics: 0,
                        ts: false,
                        options: false,
                        throws: false,
                        bounds: Vec::new(),
                        shapes: Vec::new(),
                        ret_null: false,
                    }))),
                    false,
                );
                self.frames.last_mut().expect("a frame").task = false;
            }
            None => self.report(
                Diagnostic::error("B0207", name.span, "`.task` needs the work to run")
                    .label("no closure")
                    .help("write `.task { … }`")
                    .spec("8-effects-tasks-and-concurrency"),
            ),
        }
        self.out.calls.insert(expr.id, CallRes::Task);
        recv.clone()
    }

    /// `.onChange(of: value) { old, new in … }` on the body's root: runs after
    /// `value` changes (compared as `==` does), not on the first render.
    fn on_change(&mut self, expr: &Expr, call: &Call, name: &Ident, recv: &Ty, allowed: bool) -> Ty {
        if !allowed {
            self.report(
                Diagnostic::error("B0431", name.span, "`.onChange` goes on the body's root view")
                    .label("an effect belongs to the view that runs it")
                    .help("move it to the end of the body's outermost chain")
                    .spec("8-effects-tasks-and-concurrency"),
            );
        }
        let value = match call.args.as_slice() {
            [arg] if arg.label.as_ref().is_some_and(|l| l.name == "of") => self.expr(&arg.value, None),
            _ => {
                let at = call.args.first().map_or(name.span, |a| a.span);
                self.report(
                    Diagnostic::error("B0207", at, "`.onChange` takes the value it watches as `of:`")
                        .label("not `of: value`")
                        .help("write `.onChange(of: value) { old, new in … }`")
                        .spec("8-effects-tasks-and-concurrency"),
                );
                self.args_unchecked(call);
                Ty::Unknown
            }
        };
        let value = self.zonk(&value);
        if let super::Equality::None(part) = super::equality(&self.out.defs, &value) {
            self.report(
                Diagnostic::error(
                    "B0210",
                    call.args[0].value.span,
                    format!("`.onChange` compares values, and {} has no equality", self.show(&part)),
                )
                .label("cannot tell whether it changed")
                .help("watch what it holds (a field, an id) instead")
                .spec("43-soundness-rules"),
            );
        }
        match &call.trailing {
            Some(trailing) => {
                let params = match trailing.params.len() {
                    0 => Vec::new(),
                    2 => vec![value.clone(), value.clone()],
                    _ => {
                        self.report(
                            Diagnostic::error(
                                "B0207",
                                trailing.span,
                                "`.onChange` gives the old and the new value",
                            )
                            .label("one parameter")
                            .help("write `{ old, new in … }`, or `{ … }` without parameters")
                            .spec("8-effects-tasks-and-concurrency"),
                        );
                        vec![value.clone(); trailing.params.len()]
                    }
                };
                let params = params
                    .into_iter()
                    .map(|ty| ParamTy {
                        labelled: false,
                        positional: false,
                        name: None,
                        ty,
                        optional: false,
                        rest: false,
                        inout: false,
                        null: false,
                    })
                    .collect();
                let handler = Ty::Fn(Rc::new(FnTy {
                    params,
                    ret: Ty::Unit,
                    is_async: false,
                    generics: 0,
                    ts: false,
                    options: false,
                    throws: false,
                    bounds: Vec::new(),
                    shapes: Vec::new(),
                    ret_null: false,
                }));
                self.closure(trailing, Some(&handler), false);
            }
            None => self.report(
                Diagnostic::error("B0207", name.span, "`.onChange` needs the work to run")
                    .label("no closure")
                    .help("write `.onChange(of: value) { old, new in … }`")
                    .spec("8-effects-tasks-and-concurrency"),
            ),
        }
        self.out.calls.insert(expr.id, CallRes::OnChange(value));
        recv.clone()
    }

    /// `all(a(), b())`: both results, as a tuple; `race(a(), b())`: the first.
    /// Each is a pending Bloom call or a TS promise; with a promise among them
    /// the whole is a promise (awaiting it gives a `Result`).
    fn all_or_race(&mut self, expr: &Expr, call: &Call, all: bool) -> Ty {
        let word = if all { "all" } else { "race" };
        if call.args.len() < 2
            || call.trailing.is_some()
            || call.args.iter().any(|a| a.label.is_some() || a.spread)
        {
            self.report(
                Diagnostic::error(
                    "B0207",
                    call.callee.span,
                    format!("`{word}` takes two or more pending calls"),
                )
                .label("in order, without labels")
                .help(format!("write `await {word}(loadA(), loadB())`"))
                .spec("8-effects-tasks-and-concurrency"),
            );
        }
        let mut promise = false;
        let mut results = Vec::new();
        let raced = self.fresh();
        for arg in &call.args {
            let ty = self.expr(&arg.value, None);
            let result = match self.resolve(&ty) {
                Ty::Async(t) => *t,
                Ty::Promise(t) => {
                    promise = true;
                    *t
                }
                Ty::Foreign(text) => {
                    promise = true;
                    foreign_of(&text, |t| format!("Awaited<{t}>"))
                }
                Ty::Unknown => Ty::Unknown,
                other => {
                    self.report(
                        Diagnostic::error(
                            "B0215",
                            arg.value.span,
                            format!("`{word}` waits for pending calls, and this is {}", self.show(&other)),
                        )
                        .label("nothing to wait for")
                        .help("pass the call itself, without `await`: `all(loadA(), loadB())`")
                        .spec("8-effects-tasks-and-concurrency"),
                    );
                    Ty::Unknown
                }
            };
            if !all && !self.unify(&raced, &result) {
                self.mismatch(arg.value.span, &result, &raced);
            }
            results.push(result);
        }
        self.out.calls.insert(expr.id, if all { CallRes::All } else { CallRes::Race });
        let value = if all { Ty::tuple(results) } else { raced };
        if promise { Ty::Promise(Box::new(value)) } else { Ty::Async(Box::new(value)) }
    }

    fn method_call(&mut self, expr: &Expr, call: &Call, recv: &Ty, name: &Ident) -> Ty {
        if let Some(ret) = self.mutating_call(expr, call, recv, name) {
            return ret;
        }
        // `s.hasPrefix(x)`, `xs.first(where: p)`: Swift's spelling of a built-in member, checked
        // and emitted as that member.
        let aliased;
        let name = match swift_builtin(&self.resolve(recv), &name.name, call) {
            Some(builtin) => {
                aliased = Ident { name: builtin.into(), span: name.span };
                &aliased
            }
            None => name,
        };
        // `xs.reduce(into: 0) { acc, x in acc += x }` (Swift's): the closure's first parameter is
        // the result, a `var` it changes, given back after each element.
        if name.name == "reduce"
            && let Ty::List(elem) = self.resolve(recv)
            && let [first] = call.args.as_slice()
            && first.label.as_ref().is_some_and(|l| l.name == "into")
            && let Some(update) = call.trailing.as_deref()
        {
            let result = self.expr(&first.value, None);
            let param = |ty: Ty| ParamTy {
                labelled: false,
                positional: false,
                name: None,
                ty,
                optional: false,
                rest: false,
                inout: false,
                null: false,
            };
            let expected = Ty::Fn(Rc::new(FnTy {
                params: vec![param(result.clone()), param(*elem)],
                ret: Ty::Unit,
                is_async: false,
                generics: 0,
                ts: false,
                options: false,
                throws: false,
                bounds: Vec::new(),
                shapes: Vec::new(),
                ret_null: false,
            }));
            self.mutable_first_param = true;
            self.closure(update, Some(&expected), false);
            self.mutable_first_param = false;
            if let Some(info) = self.out.closures.get_mut(&update.span) {
                info.returns_first = true;
            }
            self.out.calls.insert(expr.id, CallRes::Method { recv: Recv::List, name: "reduceInto" });
            return result;
        }
        let Some((recv_kind, method, params, ret)) = self.method_sig(recv, &name.name) else {
            let methods = method_names(recv);
            let optional = match recv {
                Ty::Option(inner) => method_names(&self.resolve(inner)).contains(&name.name.as_str()),
                _ => false,
            };
            let help = if optional {
                Some(format!("it may be `none`: write `?.{}`", name.name))
            } else {
                closest(&name.name, methods.iter().copied()).map(|near| format!("did you mean `.{near}`?"))
            };
            self.report(
                Diagnostic::error(
                    "B0209",
                    name.span,
                    format!("{} has no method `{}`", self.show(recv), name.name),
                )
                .label("no such method")
                .maybe_help(help)
                .help("call a method the type declares, or extend it (`extension T { func … }`)")
                .spec("12-standard-library-surface-draft"),
            );
            self.args_unchecked(call);
            return Ty::Unknown;
        };
        // A generic method's result met with what is expected first (`[Item]` for `map`'s `[U]`), so
        // its closure's literals are checked against `Item`, as Swift checks them in context.
        if let Some(expected) = self.call_expected.remove(&expr.id)
            && contains_var(&self.zonk(&ret))
            && !matches!(self.resolve(&expected), Ty::Var(_) | Ty::Unknown | Ty::Foreign(_))
        {
            let target = match self.resolve(&expected) {
                Ty::Option(inner) if !matches!(self.resolve(&ret), Ty::Option(_)) => *inner,
                other => other,
            };
            let _ = self.unify(&ret, &target);
        }
        // `xs.sorted()`, `xs.min()`, `xs.max()` (Swift's, for `Comparable` elements): numbers,
        // strings and dates, in their natural order.
        let natural = recv_kind == Recv::List
            && matches!(method, "sorted" | "min" | "max")
            && call.args.is_empty()
            && call.trailing.is_none();
        if natural {
            let element = match self.resolve(recv) {
                Ty::List(item) => self.resolve(&item),
                _ => Ty::Unknown,
            };
            // A `Comparable` type's values: in its order.
            let ordered = self.ordering(&element);
            if let Some(order) = &ordered {
                self.out.orderings.insert(expr.id, order.clone());
            }
            if ordered.is_none()
                && !matches!(
                    element,
                    Ty::Int | Ty::Float | Ty::Str | Ty::Strings(_) | Ty::Date | Ty::Unknown | Ty::Var(_)
                )
            {
                let shown = self.show(&element);
                self.report(
                    Diagnostic::error(
                        "B0201",
                        name.span,
                        format!("`{}()` compares the elements, and {shown} is not `Comparable`", name.name),
                    )
                    .label("numbers, strings and dates compare")
                    .help(format!("pass the order: `.{}(by: {{ $0.x < $1.x }})`", name.name))
                    .spec("12-standard-library-surface-draft"),
                );
            }
            self.out.natural_orders.insert(expr.id);
            self.out.calls.insert(expr.id, CallRes::Method { recv: recv_kind, name: method });
            return if method == "sorted" { ret } else { Ty::Option(Box::new(element)) };
        }
        // `xs.dropFirst()` / `xs.dropLast()`: one element, Swift's default.
        let params = if recv_kind == Recv::List
            && matches!(method, "dropFirst" | "dropLast")
            && call.args.is_empty()
            && call.trailing.is_none()
        {
            Vec::new()
        } else {
            params
        };
        // `xs.reduce(0, +)`: an initial number literal is typed by the combining function.
        let first_last = recv_kind == Recv::List
            && method == "reduce"
            && call.args.first().is_some_and(|a| a.label.is_none() && number_literal(&a.value));
        // Swift's `rethrows`: `try xs.map(parse)` with a function that throws throws itself.
        if self.positional_in(call, &params, first_last) {
            self.throwing_span(expr.span);
        }
        // A value search compares elements as `==` does. The predicate overloads are `any` and `findIndex`.
        if recv_kind == Recv::List && matches!(method, "contains" | "indexOf") {
            let element = self.zonk(&params[0]);
            if let Some(witness) = self.equatable_param(&element) {
                self.out.witness_eq.insert(expr.id, witness);
            } else if super::equality(&self.out.defs, &element) == super::Equality::Structural {
                self.out.structural.insert(expr.id, element);
            }
        }
        self.out.calls.insert(expr.id, CallRes::Method { recv: recv_kind, name: method });
        ret
    }

    /// `Video(player:)` / `Video(url:poster:)`: `true` when the call is written so, its
    /// arguments then checked (a `VideoPlayer`; a `URL` and an optional one). Backends read the
    /// labels from the call (`CallRes::Node("Video")`).
    fn video_args(&mut self, call: &Call) -> bool {
        let labels: Vec<Option<&str>> =
            call.args.iter().map(|a| a.label.as_ref().map(|l| l.name.as_str())).collect();
        let named = |this: &Self, name: &str| match this.type_names.get(name) {
            Some(TypeName::Def(def)) => Some(Ty::Adt(*def, Vec::new())),
            _ => None,
        };
        let expected: Vec<Option<Ty>> = match labels.as_slice() {
            [Some("player")] => vec![named(self, "VideoPlayer")],
            [Some("url")] => vec![named(self, "URL")],
            [Some("url"), Some("poster")] => {
                let url = named(self, "URL");
                vec![url.clone(), url.map(|u| Ty::Option(Box::new(u)))]
            }
            _ => return false,
        };
        for (arg, ty) in call.args.iter().zip(expected) {
            match ty {
                Some(ty) => {
                    let found = self.expr(&arg.value, Some(&ty));
                    if !self.coerce(&found, &ty) {
                        self.mismatch(arg.value.span, &found, &ty);
                    }
                }
                None => {
                    self.boundary(&arg.value, None);
                }
            }
        }
        true
    }

    /// `LinearGradient(colors:startPoint:endPoint:)` / `LinearGradient(stops:startPoint:endPoint:)`
    /// (SwiftUI's): the colours as colour tokens (`.clear`, `.black.opacity(0.6)`), each stop a
    /// `Gradient.Stop(color:location:)` (or `.init(color:location:)`), and the two ends unit
    /// points (`.top`, `.bottomTrailing`). The colours and stops are written in the list, as
    /// tokens are. Backends read the arguments in that order (`CallRes::Node("LinearGradient")`),
    /// a stop from [`CheckResult::gradient_stops`].
    fn gradient_args(&mut self, call: &Call, kind: &'static str) {
        let labels: Vec<Option<&str>> =
            call.args.iter().map(|a| a.label.as_ref().map(|l| l.name.as_str())).collect();
        let stops = match labels.as_slice() {
            [Some("colors"), Some("startPoint"), Some("endPoint")] => false,
            [Some("stops"), Some("startPoint"), Some("endPoint")] => true,
            _ => {
                let span = call.args.first().map_or(call.callee.span, |a| a.span);
                self.report(
                    Diagnostic::error(
                        "B0207",
                        span,
                        "`LinearGradient` takes `colors:` or `stops:`, then `startPoint:` and `endPoint:`",
                    )
                    .label("SwiftUI's labels, in this order")
                    .help("write `LinearGradient(colors: [.clear, .black], startPoint: .top, endPoint: .bottom)`")
                    .docs(ui::node_docs(kind)),
                );
                // Its arguments' tokens have no set to be read in until the labels are right.
                return;
            }
        };
        let anchor = ui::str_set("anchor");
        let [list, start, end] = call.args.as_slice() else { return };
        for (point, label) in [(start, "startPoint"), (end, "endPoint")] {
            self.gradient_token(
                "LinearGradient",
                &point.value,
                &anchor,
                label,
                "a unit point (`.top`, `.bottomTrailing`, …)",
            );
        }
        self.gradient_colors("LinearGradient", list, stops, kind);
    }

    /// `RadialGradient(colors:center:startRadius:endRadius:)` / `RadialGradient(stops:center:startRadius:endRadius:)`
    /// (SwiftUI's): the colours or stops as `LinearGradient`'s, the centre a unit point (`.center`, `.topLeading`, or
    /// `UnitPoint(x: 0.37, y: 0.32)`, its fractions of the box), and the two radii in points, the first colour at
    /// `startRadius` from the centre and the last at `endRadius`.
    fn radial_gradient_args(&mut self, call: &Call, kind: &'static str) {
        let labels: Vec<Option<&str>> =
            call.args.iter().map(|a| a.label.as_ref().map(|l| l.name.as_str())).collect();
        let stops = match labels.as_slice() {
            [Some("colors"), Some("center"), Some("startRadius"), Some("endRadius")] => false,
            [Some("stops"), Some("center"), Some("startRadius"), Some("endRadius")] => true,
            _ => {
                let span = call.args.first().map_or(call.callee.span, |a| a.span);
                self.report(
                    Diagnostic::error(
                        "B0207",
                        span,
                        "`RadialGradient` takes `colors:` or `stops:`, then `center:`, `startRadius:` and `endRadius:`",
                    )
                    .label("SwiftUI's labels, in this order")
                    .help("write `RadialGradient(colors: [.primary, .clear], center: .center, startRadius: 0, endRadius: 120)`")
                    .docs(ui::node_docs(kind)),
                );
                return;
            }
        };
        let anchor = ui::str_set("anchor");
        let [list, center, start, end] = call.args.as_slice() else { return };
        if !self.unit_point(&center.value) {
            self.gradient_token(
                "RadialGradient",
                &center.value,
                &anchor,
                "center",
                "a unit point (`.center`, `.topLeading`, …, or `UnitPoint(x:y:)`)",
            );
        }
        for radius in [start, end] {
            let found = self.expr(&radius.value, Some(&Ty::Float));
            if !self.coerce(&found, &Ty::Float) {
                self.mismatch(radius.value.span, &found, &Ty::Float);
            }
        }
        self.gradient_colors("RadialGradient", list, stops, kind);
    }

    /// `UnitPoint(x: 0.37, y: 0.32)` (SwiftUI's): a point of a box by its fractions, each a number, recorded for the TS emitter
    /// ([`CheckResult::unit_points`]). False for anything else, which is then read as a unit point's token.
    fn unit_point(&mut self, value: &Expr) -> bool {
        let ExprKind::Call(point) = &value.kind else { return false };
        let ExprKind::Name(name) = &point.callee.kind else { return false };
        if name.as_str() != "UnitPoint" {
            return false;
        }
        let labels: Vec<Option<&str>> =
            point.args.iter().map(|a| a.label.as_ref().map(|l| l.name.as_str())).collect();
        if labels.as_slice() != [Some("x"), Some("y")] || point.trailing.is_some() {
            self.report(
                Diagnostic::error(
                    "B0207",
                    value.span,
                    "a unit point is `UnitPoint(x:y:)`, the fractions of its box",
                )
                .label("SwiftUI's labels, in this order")
                .help("write `UnitPoint(x: 0.37, y: 0.32)`, or a token: `.center`, `.topLeading`, …"),
            );
            return true;
        }
        for part in &point.args {
            let found = self.expr(&part.value, Some(&Ty::Float));
            if !self.coerce(&found, &Ty::Float) {
                self.mismatch(part.value.span, &found, &Ty::Float);
            }
        }
        self.out.types.insert(value.id, Ty::Unknown);
        self.out.unit_points.insert(value.id);
        true
    }

    /// A gradient's colours (`[.clear, .black.opacity(0.6)]`) or stops (`[Gradient.Stop(color:location:), …]`), written in the list.
    fn gradient_colors(&mut self, node: &str, list: &Arg, stops: bool, kind: &'static str) {
        let color = ui::str_set("color");
        let ExprKind::List(items) = &list.value.kind else {
            self.report(
                Diagnostic::error(
                    "B0207",
                    list.value.span,
                    format!(
                        "`{}`'s {} are written in the list",
                        node,
                        if stops { "stops" } else { "colors" }
                    ),
                )
                .label("a list literal goes here")
                .help(if stops {
                    "write `[Gradient.Stop(color: .clear, location: 0), …]`: a stop's colour is a token"
                } else {
                    "write `[.clear, .black.opacity(0.6)]`: a colour is a token"
                })
                .docs(ui::node_docs(kind)),
            );
            self.boundary(&list.value, None);
            return;
        };
        self.out.types.insert(list.value.id, Ty::Unknown);
        for item in items {
            if !stops {
                self.gradient_token(node, item, &color, "colors", "a colour token");
                continue;
            }
            // `Gradient.Stop(color: c, location: l)` or `.init(color: c, location: l)`.
            let stop = match &item.kind {
                ExprKind::Call(stop)
                    if matches!(&stop.callee.kind,
                        ExprKind::Field(ty, name) if name.name == "Stop"
                            && matches!(&ty.kind, ExprKind::Name(n) if n == "Gradient"))
                        || matches!(&stop.callee.kind, ExprKind::ImplicitMember(name) if name.name == "init") =>
                {
                    Some(stop)
                }
                _ => None,
            };
            let labelled = stop.is_some_and(|stop| {
                stop.trailing.is_none()
                    && stop.args.len() == 2
                    && stop.args[0].label.as_ref().is_some_and(|l| l.name == "color")
                    && stop.args[1].label.as_ref().is_some_and(|l| l.name == "location")
            });
            let Some(stop) = stop.filter(|_| labelled) else {
                self.report(
                    Diagnostic::error(
                        "B0207",
                        item.span,
                        "a gradient's stop is `Gradient.Stop(color:location:)`",
                    )
                    .label("not a stop")
                    .help("write `Gradient.Stop(color: .black.opacity(0.6), location: 0.4)`")
                    .docs(ui::node_docs(kind)),
                );
                self.boundary(item, None);
                continue;
            };
            self.gradient_token(node, &stop.args[0].value, &color, "color", "a colour token");
            let at = &stop.args[1].value;
            let found = self.expr(at, Some(&Ty::Float));
            if !self.coerce(&found, &Ty::Float) {
                self.mismatch(at.span, &found, &Ty::Float);
            }
            self.out.types.insert(item.id, Ty::Unknown);
            self.out.gradient_stops.insert(item.id);
        }
    }

    /// `EdgeScrim(.bottom)` (Bloom's `EdgeScrim`): one positional argument, the edge its colour
    /// is solid at, a `scrimEdge` token (`.top`, `.bottom`) as a modifier's token is. Its height is its
    /// `.frame(height:)` and its colour `.color(…)`: modifiers, never arguments.
    fn edge_scrim_args(&mut self, call: &Call, kind: &'static str) {
        let [edge] = call.args.as_slice() else { return };
        if let Some(label) = &edge.label {
            self.report(
                Diagnostic::error("B0207", label.span, "`EdgeScrim` takes its edge without a label")
                    .label("a node's arguments are positional")
                    .help("write `EdgeScrim(.bottom)`")
                    .fix(Span::new(label.span.start, edge.value.span.start), "")
                    .docs(ui::node_docs(kind)),
            );
        }
        let set = ui::str_set("scrimEdge");
        if self.swift_token(&edge.value, &set, "`EdgeScrim`") {
            self.out.types.insert(edge.value.id, Ty::Strings(set));
            return;
        }
        // Not written as a token: a value of the set (a `ScrimEdge` the view is given).
        let want = Ty::Strings(set);
        let found = self.expr(&edge.value, Some(&want));
        if !self.coerce(&found, &want) {
            self.mismatch(edge.value.span, &found, &want);
        }
    }

    /// One of a gradient's tokens (a colour, a unit point), written as a token is (`.top`,
    /// `.black.opacity(0.6)`).
    fn gradient_token(&mut self, node: &str, value: &Expr, set: &Rc<StrSet>, label: &str, what: &str) {
        if self.swift_token(value, set, &format!("`{node}`'s `{label}:`")) {
            self.out.types.insert(value.id, Ty::Strings(set.clone()));
            // The surface's own fill (and the level above it) is painted by the surface's leaf: a
            // gradient has none.
            let read = (set.name == "color")
                .then(|| self.out.swift_tokens.get(&value.id))
                .flatten()
                .and_then(|t| match t.split('/').next() {
                    Some("surfaceFill") => Some("`.surfaceFill` is the fill of the surface it is drawn on"),
                    Some("raisedFill") => Some("`.raisedFill` is the level above the surface it is drawn on"),
                    _ => None,
                });
            if let Some(label) = read {
                self.report(
                    Diagnostic::error(
                        "B0502",
                        value.span,
                        "a gradient's colour is not the surface's own fill",
                    )
                    .label(label)
                    .help("name the colour: `.background`, `.card`, or a colour token at an opacity")
                    .docs(ui::token_docs(set)),
                );
            }
            return;
        }
        // An app's own colour (`Color(hex:)`, a mix, a pair, or a `Color` the view holds: a ring's palette) goes where a token
        // does, as it does in `.background` and `.foregroundStyle`; each backend draws it as it draws that colour there.
        if set.name == "color" && self.app_color(value) {
            return;
        }
        self.report(
            Diagnostic::error("B0502", value.span, format!("`{node}`'s `{label}:` takes {what}"))
                .label(format!("not one of the {} tokens", set.name))
                .help(format!(
                    "write one of the {} tokens by its Swift name (`.{}`)",
                    set.name,
                    ui::swift_names(&set.name).next().unwrap_or("top")
                ))
                .docs(ui::token_docs(set)),
        );
        self.boundary(value, None);
    }

    /// Swift's mutating members of an array (`append`, `insert(_:at:)`, `remove(at:)`, …) and
    /// of a dictionary (`removeValue(forKey:)`, `updateValue(_:forKey:)`, `removeAll()`), on a
    /// place a `var`, a `@State` or a class's field holds: the place is written as an assignment
    /// to it is ([`CheckResult::mutations`]). `None` when `name` is not one of them.
    fn mutating_call(&mut self, expr: &Expr, call: &Call, recv: &Ty, name: &Ident) -> Option<Ty> {
        let ExprKind::Field(object, _) = &call.callee.kind else { return None };
        let labels: Vec<Option<&str>> =
            call.args.iter().map(|a| a.label.as_ref().map(|l| l.name.as_str())).collect();
        let trailing = call.trailing.is_some();
        let f = |params: Vec<Ty>, ret: Ty| {
            Ty::Fn(Rc::new(FnTy {
                params: params
                    .into_iter()
                    .map(|ty| ParamTy {
                        labelled: false,
                        positional: false,
                        name: None,
                        ty,
                        optional: false,
                        rest: false,
                        inout: false,
                        null: false,
                    })
                    .collect(),
                ret,
                is_async: false,
                generics: 0,
                ts: false,
                options: false,
                throws: false,
                bounds: Vec::new(),
                shapes: Vec::new(),
                ret_null: false,
            }))
        };
        let (recv_kind, canonical, params, ret): (Recv, &'static str, Vec<Ty>, Ty) = match recv {
            Ty::List(elem) => {
                let t = (**elem).clone();
                let list = Ty::List(elem.clone());
                match (name.name.as_str(), labels.as_slice(), trailing) {
                    ("append", [None], false) => (Recv::List, "append", vec![t], Ty::Unit),
                    ("append", [Some("contentsOf")], false) => {
                        (Recv::List, "appendContentsOf", vec![list], Ty::Unit)
                    }
                    ("insert", [None, Some("at")], false) => {
                        (Recv::List, "insert", vec![t, Ty::Int], Ty::Unit)
                    }
                    ("remove", [Some("at")], false) => (Recv::List, "removeAt", vec![Ty::Int], t),
                    ("removeFirst", [], false) => (Recv::List, "removeFirst", vec![], t),
                    ("removeLast", [], false) => (Recv::List, "removeLast", vec![], t),
                    ("removeFirst", [None], false) => (Recv::List, "removeFirstN", vec![Ty::Int], Ty::Unit),
                    ("removeLast", [None], false) => (Recv::List, "removeLastN", vec![Ty::Int], Ty::Unit),
                    ("popLast", [], false) => (Recv::List, "popLast", vec![], Ty::Option(Box::new(t))),
                    ("removeAll", [], false) => (Recv::List, "removeAll", vec![], Ty::Unit),
                    ("removeAll", [Some("where")], false) | ("removeAll", [], true) => {
                        (Recv::List, "removeAllWhere", vec![f(vec![t], Ty::Bool)], Ty::Unit)
                    }
                    ("swapAt", [None, None], false) => {
                        (Recv::List, "swapAt", vec![Ty::Int, Ty::Int], Ty::Unit)
                    }
                    ("sort", [], false) => (Recv::List, "sort", vec![], Ty::Unit),
                    ("sort", [Some("by")], false) | ("sort", [], true) => {
                        (Recv::List, "sortBy", vec![f(vec![t.clone(), t], Ty::Bool)], Ty::Unit)
                    }
                    ("reverse", [], false) => (Recv::List, "reverse", vec![], Ty::Unit),
                    _ => return None,
                }
            }
            Ty::Map(value) => {
                let v = (**value).clone();
                match (name.name.as_str(), labels.as_slice(), trailing) {
                    ("removeValue", [Some("forKey")], false) => {
                        (Recv::Map, "removeValue", vec![Ty::Str], Ty::Option(Box::new(v)))
                    }
                    ("updateValue", [None, Some("forKey")], false) => {
                        (Recv::Map, "updateValue", vec![v.clone(), Ty::Str], Ty::Option(Box::new(v)))
                    }
                    ("removeAll", [], false) => (Recv::Map, "removeAll", vec![], Ty::Unit),
                    _ => return None,
                }
            }
            Ty::Dict(key, value) => {
                let (k, v) = ((**key).clone(), (**value).clone());
                match (name.name.as_str(), labels.as_slice(), trailing) {
                    ("removeValue", [Some("forKey")], false) => {
                        (Recv::Dict, "removeValue", vec![k], Ty::Option(Box::new(v)))
                    }
                    ("updateValue", [None, Some("forKey")], false) => {
                        (Recv::Dict, "updateValue", vec![v.clone(), k], Ty::Option(Box::new(v)))
                    }
                    ("removeAll", [], false) => (Recv::Dict, "removeAll", vec![], Ty::Unit),
                    _ => return None,
                }
            }
            // Swift's `Set`: `insert(x)`, `remove(x)` (the member, if it was there), `removeAll()`,
            // and `formUnion`, `formIntersection`, `subtract` of another set.
            Ty::Set(elem) => {
                let t = (**elem).clone();
                let set = Ty::Set(elem.clone());
                match (name.name.as_str(), labels.as_slice(), trailing) {
                    ("insert", [None], false) => (Recv::Set, "insert", vec![t], Ty::Unit),
                    ("remove", [None], false) => {
                        (Recv::Set, "remove", vec![t.clone()], Ty::Option(Box::new(t)))
                    }
                    ("removeAll", [], false) => (Recv::Set, "removeAll", vec![], Ty::Unit),
                    ("formUnion", [None], false) => (Recv::Set, "formUnion", vec![set], Ty::Unit),
                    ("formIntersection", [None], false) => {
                        (Recv::Set, "formIntersection", vec![set], Ty::Unit)
                    }
                    ("subtract", [None], false) => (Recv::Set, "subtract", vec![set], Ty::Unit),
                    _ => return None,
                }
            }
            _ => return None,
        };
        // `xs.sort()`: a `Comparable` element's natural order, as `sorted()`'s.
        if canonical == "sort" {
            let element = match recv {
                Ty::List(item) => self.resolve(item),
                _ => Ty::Unknown,
            };
            if !matches!(
                element,
                Ty::Int | Ty::Float | Ty::Str | Ty::Strings(_) | Ty::Date | Ty::Unknown | Ty::Var(_)
            ) {
                let shown = self.show(&element);
                self.report(
                    Diagnostic::error(
                        "B0201",
                        name.span,
                        format!("`sort()` compares the elements, and {shown} is not `Comparable`"),
                    )
                    .label("numbers, strings and dates compare")
                    .help("pass the order: `.sort(by: { $0.x < $1.x })`")
                    .spec("12-standard-library-surface-draft"),
                );
            }
        }
        self.positional(call, &params);
        // The receiver is a place, written as `place = …` writes it.
        let target = AssignStmt {
            target: (**object).clone(),
            op: AssignOp::Set,
            value: Expr { id: ExprId(u32::MAX), kind: ExprKind::Error, span: object.span },
            span: expr.span,
        };
        self.mutating_receiver = Some(true);
        self.assign(&target);
        self.mutating_receiver = None;
        let res = self.out.assigns.remove(&expr.span);
        // A member that gives nothing changes the state's current value through its updater, so
        // its receiver is not a stale read (B0410); one that gives a result reads the drawn value.
        if matches!(res, Some(AssignRes::State { .. })) && ret == Ty::Unit {
            let span = object.span;
            self.out
                .diagnostics
                .retain(|d| !(d.code == "B0410" && span.start <= d.span.start && d.span.end <= span.end));
        }
        match res {
            Some(AssignRes::State { local, fields, .. }) => {
                // An update of the state's current value, never of the render's.
                self.out.mutations.insert(expr.id, AssignRes::State { local, fields, functional: true });
            }
            Some(res) => {
                self.out.mutations.insert(expr.id, res);
            }
            None => {
                self.report(
                    Diagnostic::error(
                        "B0403",
                        object.span,
                        format!("cannot use the mutating member `{}` on an immutable value", name.name),
                    )
                    .label("not a `var`")
                    .help(format!("copy it into a `var` first: `var next = …`, then `next.{}(…)`", name.name))
                    .spec("43-soundness-rules"),
                );
            }
        }
        self.out.calls.insert(expr.id, CallRes::Mutating { recv: recv_kind, name: canonical });
        Some(ret)
    }

    /// A standard library method: its receiver kind, name, parameter and result types.
    fn method_sig(&mut self, recv: &Ty, name: &str) -> Option<(Recv, &'static str, Vec<Ty>, Ty)> {
        let f = |params: Vec<Ty>, ret: Ty| {
            Ty::Fn(Rc::new(FnTy {
                params: params
                    .into_iter()
                    .map(|ty| ParamTy {
                        labelled: false,
                        positional: false,
                        name: None,
                        ty,
                        optional: false,
                        rest: false,
                        inout: false,
                        null: false,
                    })
                    .collect(),
                ret,
                is_async: false,
                generics: 0,
                ts: false,
                options: false,
                // Swift's `rethrows`: a function that throws fits (the call then throws).
                throws: true,
                bounds: Vec::new(),
                shapes: Vec::new(),
                ret_null: false,
            }))
        };
        let opt = |t: Ty| Ty::Option(Box::new(t));
        let list = |t: Ty| Ty::List(Box::new(t));
        let name = method_names(recv).into_iter().find(|m| *m == name)?;
        Some(match recv {
            Ty::Str | Ty::Strings(_) => {
                let (params, ret) = match name {
                    "slice" => (vec![Ty::Int, Ty::Int], Ty::Str),
                    "contains" | "startsWith" | "endsWith" => (vec![Ty::Str], Ty::Bool),
                    "lowercased" | "uppercased" | "trimmed" => (vec![], Ty::Str),
                    "split" => (vec![Ty::Str], list(Ty::Str)),
                    // A pattern is a string (every match) or a JS `RegExp` (as JS's `replace`).
                    "replace" => (vec![Ty::Foreign("string | RegExp".into()), Ty::Str], Ty::Str),
                    "match" => (
                        vec![Ty::Foreign("string | RegExp".into())],
                        Ty::Foreign("RegExpMatchArray | null".into()),
                    ),
                    "toInt" => (vec![], opt(Ty::Int)),
                    _ => (vec![], opt(Ty::Float)),
                };
                (Recv::Str, name, params, ret)
            }
            Ty::Int | Ty::Float => {
                let num = recv.clone();
                let (params, ret) = match name {
                    "toFloat" => (vec![], Ty::Float),
                    // Swift's: a `Double` still (`Int(x.rounded())` is the `Int`).
                    "rounded" | "floor" | "ceil" | "truncated" => (vec![], Ty::Float),
                    "abs" => (vec![], num.clone()),
                    "min" | "max" => (vec![num.clone()], num.clone()),
                    _ => (vec![num.clone(), num.clone()], num.clone()),
                };
                (if *recv == Ty::Int { Recv::Int } else { Recv::Float }, name, params, ret)
            }
            Ty::List(elem) => {
                let t = (**elem).clone();
                let u = self.fresh();
                let (params, ret) = match name {
                    "map" => (vec![f(vec![t.clone()], u.clone())], list(u)),
                    "flatMap" => (vec![f(vec![t.clone()], list(u.clone()))], list(u)),
                    "any" | "all" => (vec![f(vec![t.clone()], Ty::Bool)], Ty::Bool),
                    "slice" => (vec![Ty::Int, Ty::Int], list(t)),
                    "indexOf" => (vec![t.clone()], opt(Ty::Int)),
                    "at" => (vec![Ty::Int], opt(t.clone())),
                    // Swift's `(offset: Int, element: Element)`.
                    "enumerated" => (
                        vec![],
                        list(Ty::Tuple(vec![Ty::Int, t.clone()], Labels::of(&["offset", "element"]))),
                    ),
                    "filter" => (vec![f(vec![t.clone()], Ty::Bool)], list(t)),
                    "compactMap" => (vec![f(vec![t.clone()], opt(u.clone()))], list(u)),
                    "reduce" => (vec![u.clone(), f(vec![u.clone(), t.clone()], u.clone())], u),
                    "find" => (vec![f(vec![t.clone()], Ty::Bool)], opt(t)),
                    "findIndex" => (vec![f(vec![t.clone()], Ty::Bool)], opt(Ty::Int)),
                    "contains" => (vec![t.clone()], Ty::Bool),
                    "sorted" => (vec![f(vec![t.clone(), t.clone()], Ty::Bool)], list(t)),
                    // `xs.min()` / `xs.max()`: a `Comparable` element's least or greatest.
                    "min" | "max" => (vec![], opt(t.clone())),
                    "reversed" => (vec![], list(t)),
                    "prefix" | "suffix" | "dropFirst" | "dropLast" => (vec![Ty::Int], list(t)),
                    "appending" => (vec![t.clone()], list(t)),
                    "inserting" => (vec![t.clone(), Ty::Int], list(t)),
                    "removing" => (vec![Ty::Int], list(t)),
                    _ => (vec![Ty::Str], Ty::Str),
                };
                (Recv::List, name, params, ret)
            }
            Ty::Map(value) => {
                let v = (**value).clone();
                let (params, ret) = match name {
                    "setting" => (vec![Ty::Str, v.clone()], Ty::Map(Box::new(v))),
                    _ => (vec![Ty::Str], Ty::Map(Box::new(v))),
                };
                (Recv::Map, name, params, ret)
            }
            Ty::JsMap(key, value) => {
                let (k, v) = ((**key).clone(), (**value).clone());
                let map = Ty::JsMap(key.clone(), value.clone());
                let (params, ret) = match name {
                    "get" => (vec![k], opt(v)),
                    "contains" => (vec![k], Ty::Bool),
                    "setting" => (vec![k, v], map),
                    _ => (vec![k], map),
                };
                (Recv::JsMap, name, params, ret)
            }
            Ty::Set(elem) => {
                let t = (**elem).clone();
                let (params, ret) = match name {
                    "contains" => (vec![t], Ty::Bool),
                    _ => (vec![t], Ty::Set(elem.clone())),
                };
                (Recv::Set, name, params, ret)
            }
            Ty::Option(inner) => {
                let t = (**inner).clone();
                let u = self.fresh();
                let (params, ret) = match name {
                    "map" => (vec![f(vec![t.clone()], u.clone())], opt(u)),
                    _ => (vec![t.clone()], t),
                };
                (Recv::Option, name, params, ret)
            }
            Ty::Result(ok, err) => {
                let (t, e) = ((**ok).clone(), (**err).clone());
                let u = self.fresh();
                let (params, ret) = match name {
                    "map" => (vec![f(vec![t.clone()], u.clone())], Ty::Result(Box::new(u), Box::new(e))),
                    "mapErr" => (vec![f(vec![e.clone()], u.clone())], Ty::Result(Box::new(t), Box::new(u))),
                    "unwrapOr" => (vec![t.clone()], t),
                    _ => (vec![], opt(t)),
                };
                (Recv::Result, name, params, ret)
            }
            _ => return None,
        })
    }
}

/// The standard library's methods on `ty` (spec 12).
pub fn method_names(ty: &Ty) -> Vec<&'static str> {
    match ty {
        Ty::Str | Ty::Strings(_) => vec![
            "slice",
            "contains",
            "startsWith",
            "endsWith",
            "lowercased",
            "uppercased",
            "trimmed",
            "split",
            "replace",
            "match",
            "toInt",
            "toFloat",
        ],
        Ty::Int => vec!["toFloat", "abs", "min", "max", "clamp", "clamped"],
        Ty::Float => vec!["rounded", "floor", "ceil", "truncated", "abs", "min", "max", "clamp", "clamped"],
        Ty::List(_) => vec![
            "map",
            "filter",
            "compactMap",
            "reduce",
            "find",
            "findIndex",
            "contains",
            "sorted",
            "reversed",
            "prefix",
            "suffix",
            "dropFirst",
            "dropLast",
            "min",
            "max",
            "appending",
            "inserting",
            "removing",
            "joined",
            "flatMap",
            "any",
            "all",
            "slice",
            "indexOf",
            "at",
            "enumerated",
        ],
        Ty::Map(_) => vec!["setting", "removing"],
        Ty::JsMap(..) => vec!["get", "contains", "setting", "removing"],
        Ty::Set(_) => vec!["contains", "inserting", "removing"],
        Ty::Option(_) => vec!["map", "unwrapOr"],
        Ty::Result(..) => vec!["map", "mapErr", "unwrapOr", "ok"],
        _ => Vec::new(),
    }
}

/// `(key, value)`: two arguments without labels, the first of them a key path
/// or not a field's value (a struct's fields are otherwise named).
/// A string literal, or a list literal of them (`["a", "b"]`).
fn literal_strings(expr: &Expr) -> bool {
    match &expr.kind {
        ExprKind::List(items) => {
            !items.is_empty() && items.iter().all(|i| super::string_literal(i).is_some())
        }
        _ => super::string_literal(expr).is_some(),
    }
}

fn keyed(call: &Call) -> bool {
    call.trailing.is_none()
        && call.args.len() == 2
        && call.args.iter().all(|a| a.label.is_none() && !a.spread)
}

/// `.display` or `"display"`: the display face (the spec's `fontFamily`), written where a `.font` goes.
fn names_display_face(value: &Expr) -> bool {
    match &value.kind {
        ExprKind::ImplicitMember(member) => member.name == "display",
        ExprKind::Str { parts, .. } => matches!(parts.as_slice(), [StrPart::Text(t)] if t == "display"),
        ExprKind::Paren(inner) => names_display_face(inner),
        _ => false,
    }
}

/// A number written out (`16`, `-8`) where a token goes.
/// The share of `.window(share)`, a frame's length that is a share of the window's height; none for any other value.
pub(crate) fn window_length(value: &Expr) -> Option<&Expr> {
    let ExprKind::Call(call) = &value.kind else { return None };
    let ExprKind::ImplicitMember(member) = &call.callee.kind else { return None };
    if member.name != "window" || call.trailing.is_some() {
        return None;
    }
    match call.args.as_slice() {
        [arg] if arg.label.is_none() => Some(&arg.value),
        _ => None,
    }
}

fn written_number(value: &Expr) -> Option<String> {
    match &value.kind {
        ExprKind::Int(v) => Some(v.to_string()),
        ExprKind::Float(v) => Some(v.to_string()),
        ExprKind::Unary(UnaryOp::Neg, inner) => written_number(inner).map(|n| format!("-{n}")),
        _ => None,
    }
}

/// A colour written as a hex (`#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa`: CSS's, the alpha last) as
/// `0xAARRGGBB`; `None` when it is no hex.
pub(crate) fn hex_argb(text: &str) -> Option<u32> {
    let digits = text.strip_prefix('#')?;
    if !digits.chars().all(|c| c.is_ascii_hexdigit()) {
        return None;
    }
    let full: String = match digits.len() {
        3 | 4 => digits.chars().flat_map(|c| [c, c]).collect(),
        6 | 8 => digits.to_string(),
        _ => return None,
    };
    let rgb = u32::from_str_radix(&full[..6], 16).ok()?;
    let alpha = if full.len() == 8 { u32::from_str_radix(&full[6..], 16).ok()? } else { 0xff };
    Some(alpha << 24 | rgb)
}

/// A channel from 0 to 1 as a byte, clamped (SwiftUI's `Color(red:green:blue:)`).
pub(crate) fn channel_byte(value: f64) -> u32 {
    (value.clamp(0.0, 1.0) * 255.0).round() as u32
}

/// `1st`, `2nd`, `3rd`, `4th`…
fn ordinal(n: usize) -> String {
    let suffix = match (n % 10, n % 100) {
        (1, 11) | (2, 12) | (3, 13) => "th",
        (1, _) => "st",
        (2, _) => "nd",
        (3, _) => "rd",
        _ => "th",
    };
    format!("{n}{suffix}")
}

/// Whether `ty` still has an unsolved type variable.
pub(super) fn contains_var(ty: &Ty) -> bool {
    let mut found = false;
    map_ty(ty, &mut |t| {
        if matches!(t, Ty::Var(_)) {
            found = true;
        }
        None
    });
    found
}

/// Swift collection methods a JS array does not have: called on a `Foreign` value they would
/// throw at run time (B0601).
const SWIFT_ONLY_MEMBERS: &[&str] = &[
    "enumerated",
    "compactMap",
    "firstIndex",
    "lastIndex",
    "allSatisfy",
    "dropFirst",
    "dropLast",
    "reversed",
    "sorted",
    "removingDuplicates",
    "chunked",
    "joined",
];

/// The function a slider's `.valueFormat { v in … }` or `.onCommit { v in … }` takes, for its
/// first `arity` parameters, so `v` is typed (a `Double`; a range slider's, its `[lower, upper]`)
/// and its methods lower (`v.rounded()` is `Math.round(v)`). Its result is the closure's own.
impl Checker<'_> {
    /// Context for callbacks whose parameter comes from a node's constructor or
    /// a library type. The modifier's receiver is a View, which erases the item
    /// type. Follow the checked chain to the list that supplied its rows.
    fn node_closure(&mut self, call: &Call, kind: &str, modifier: &str, arity: usize) -> Option<Ty> {
        if kind == "virtualList" && matches!(modifier, "itemKey" | "itemType") && (1..=2).contains(&arity) {
            let mut receiver = &*call.callee;
            loop {
                match &receiver.kind {
                    ExprKind::Field(inner, _) | ExprKind::Paren(inner) => receiver = inner,
                    ExprKind::Call(node) => match self.out.calls.get(&receiver.id) {
                        Some(CallRes::Node("VirtualList")) => {
                            let item = self.virtual_list_item(node)?;
                            let params = if arity == 1 { vec![item] } else { vec![item, Ty::Int] };
                            return Some(fn_of(params, Ty::Unknown));
                        }
                        Some(CallRes::Modifier { .. }) => receiver = &node.callee,
                        _ => return None,
                    },
                    _ => return None,
                }
            }
        }
        let name = match (kind, modifier) {
            ("activityHeatmap", "onPressDay") => "ActivityHeatmapDay",
            _ => return None,
        };
        let Some(TypeName::Def(def)) = self.type_names.get(name).cloned() else { return None };
        (arity <= 1)
            .then(|| fn_of(if arity == 1 { vec![Ty::Adt(def, Vec::new())] } else { Vec::new() }, Ty::Unknown))
    }
}

fn modifier_closure(kind: &str, modifier: &str, arity: usize, recv: &Ty) -> Option<Ty> {
    // `.when(c) { v in v.padding(.md) }`: `v` is the view the variant is on, so its modifiers are
    // checked (and their tokens read) as the chain's own.
    if modifier == "when" {
        return (arity == 1).then(|| fn_of(vec![recv.clone()], recv.clone()));
    }
    // `SortableChipRow(…).onReorder { keys in … }`: the chips' keys in their new order; `.onDragChange { dragging in … }`.
    if kind == "sortableChipRow" {
        let params = match modifier {
            "onReorder" => vec![Ty::List(Box::new(Ty::Str))],
            "onDragChange" => vec![Ty::Bool],
            _ => return None,
        };
        return (arity <= params.len()).then(|| fn_of(params.into_iter().take(arity).collect(), Ty::Unknown));
    }
    // A selection drag identifies an item by its stable key, including in a virtual list.
    if modifier == "onSelectionDrag" {
        return (arity == 2).then(|| fn_of(vec![Ty::Str, Ty::Str], Ty::Unit));
    }
    // A gesture's value, on any view (`gestures.ts`, `LayerGestures.kt`): `.onTap { point in … }` and `.onDoubleTap { point in … }` the
    // point tapped, `.onPinchBegan` the starting midpoint, all from the view's top left corner;
    // `.drag { d in … }` and `.onDragEnded { d in … }` how far the finger has moved since it went down
    // and how fast (points a second), and where it went down (`startX`, `startY`, from the view's top leading corner); `.pinch { p in
    // … }` and `.onPinchEnded { p in … }` the fingers' spread as a factor of where it began, how fast it changes (a second) and their
    // turn since it began (`rotation`, degrees, clockwise). Labelled tuples, so `d.velocityY` reads as written on every backend.
    if let Some(value) = gesture_value(modifier) {
        return (arity <= 1).then(|| fn_of(if arity == 1 { vec![value] } else { Vec::new() }, Ty::Unknown));
    }
    let value = match kind {
        "slider" => Ty::Float,
        "rangeSlider" => Ty::List(Box::new(Ty::Float)),
        _ => return None,
    };
    let params = match modifier {
        // `(value, index)`: the index of the thumb drawn.
        "valueFormat" => vec![Ty::Float, Ty::Int],
        "onCommit" => vec![value],
        _ => return None,
    };
    if arity > params.len() {
        return None;
    }
    Some(fn_of(params.into_iter().take(arity).collect(), Ty::Unknown))
}

/// The value a gesture modifier's closure is given (`modifier_closure`), none for any other modifier.
fn gesture_value(modifier: &str) -> Option<Ty> {
    let tuple = |labels: &[&str]| Ty::Tuple(vec![Ty::Float; labels.len()], Labels::of(labels));
    match modifier {
        "onTap" | "onDoubleTap" | "onPinchBegan" => Some(tuple(&["x", "y"])),
        "drag" | "onDragEnded" => Some(tuple(&["x", "y", "velocityX", "velocityY", "startX", "startY"])),
        "pinch" | "onPinchEnded" => Some(tuple(&["scale", "velocity", "rotation"])),
        // `.onVisible { visible in … }`: whether the view is on screen past its threshold.
        "onVisible" => Some(Ty::Bool),
        // `.onAwayFromTop { away in … }`: whether a list is scrolled away from its top.
        "onAwayFromTop" => Some(Ty::Bool),
        // `.onAwayFromBottom { away in … }`: whether a list is scrolled away from its end (a conversation's "new messages").
        "onAwayFromBottom" => Some(Ty::Bool),
        // `.onMoveCommand { direction in … }`: the D-pad's or the arrow keys' move (SwiftUI's `MoveCommandDirection`: `.up`, `.down`,
        // `.left`, `.right`).
        "onMoveCommand" => Some(Ty::Strings(crate::ui::str_set("moveCommandDirection"))),
        // `.onFocusChange { focused in … }`: whether the key's focus is in the view (SwiftUI's).
        "onFocusChange" => Some(Ty::Bool),
        _ => None,
    }
}

/// A closure's expected type: these positional parameters, giving `ret`.
fn fn_of(params: Vec<Ty>, ret: Ty) -> Ty {
    let params = params
        .into_iter()
        .map(|ty| ParamTy {
            labelled: false,
            positional: false,
            name: None,
            ty,
            optional: false,
            rest: false,
            inout: false,
            null: false,
        })
        .collect();
    Ty::Fn(Rc::new(FnTy {
        params,
        ret,
        is_async: false,
        generics: 0,
        ts: false,
        options: false,
        throws: false,
        bounds: Vec::new(),
        shapes: Vec::new(),
        ret_null: false,
    }))
}

/// A value Bloom could not type: none at all, an untyped closure parameter (`Foreign("")`), or a
/// TS type with no Bloom methods (`any`, `unknown`, a JS `number` or `string`).
fn untyped_value(ty: &Ty) -> bool {
    match ty {
        Ty::Unknown => true,
        Ty::Foreign(text) => matches!(text.trim(), "" | "any" | "unknown" | "number" | "string"),
        _ => false,
    }
}

/// A number's or a string's Bloom methods JS has no method of the name for (`rounded`, not
/// `toFixed`, which JS has): left on a value Bloom could not type, they would throw at run time.
const SWIFT_ONLY_VALUE_MEMBERS: &[&str] = &[
    "rounded",
    "truncated",
    "clamped",
    "formatted",
    "lowercased",
    "uppercased",
    "trimmed",
    "hasPrefix",
    "hasSuffix",
    "toInt",
    "toFloat",
];

/// The opacity rung a written fraction equals (`0.5` is `half`, `0.4` the rung `"40"`): the scale
/// names `0`, `0.5` and `1` and every other rung by its percent (spec/language.json).
fn opacity_token(number: &str, set: &StrSet) -> Option<String> {
    if set.name != "opacity" {
        return None;
    }
    let value: f64 = number.parse().ok()?;
    let named = match value {
        0.0 => "transparent".to_string(),
        0.5 => "half".to_string(),
        1.0 => "opaque".to_string(),
        _ => {
            let percent = (value * 1000.0).round() / 10.0;
            if (percent / 100.0 - value).abs() > 1e-9 {
                return None;
            }
            let text = format!("{percent}");
            text.strip_suffix(".0").map_or(text.clone(), str::to_string)
        }
    };
    set.values.contains(&named).then_some(named)
}

/// `0`, `-1`, `0.5`: a number literal, typed by its context.
fn number_literal(expr: &Expr) -> bool {
    match &expr.kind {
        ExprKind::Int(_) | ExprKind::Float(_) => true,
        ExprKind::Unary(UnaryOp::Neg, inner) | ExprKind::Paren(inner) => number_literal(inner),
        _ => false,
    }
}

/// The built-in members spelled by their JS names, deprecated for their Swift ones (`js_spelling`).
pub const JS_SPELLED: &[&str] = &[
    "startsWith",
    "endsWith",
    "split",
    "replace",
    "toInt",
    "toFloat",
    "find",
    "findIndex",
    "any",
    "all",
    "indexOf",
    "at",
    "slice",
    "match",
];

/// A standard library member spelled by its JS name (`s.startsWith(x)`, `xs.find { … }`): the
/// Swift spelling Bloom keeps, and how the call is rewritten to it (B0951, a deprecation; an error
/// in the next major). `None` for a Swift name, or a JS one written in a shape Swift has too.
pub(super) fn js_spelling(
    source: &str,
    recv: &Ty,
    call: &Call,
    member: &Ident,
) -> Option<(&'static str, String)> {
    let (ExprKind::Field(receiver, _) | ExprKind::OptField(receiver, _)) = &call.callee.kind else {
        return None;
    };
    let text = |span: Span| source.get(span.start as usize..span.end as usize).unwrap_or("").to_string();
    // `(a + b).toFloat()` is `Double(a + b)`: the receiver without its parentheses.
    let mut bare = &**receiver;
    while let ExprKind::Paren(inner) = &bare.kind {
        bare = inner;
    }
    let recv_text = text(bare.span);
    // A subscript's receiver as written: `(xs ?? []).slice(0, 5)` is `(xs ?? [])[0..<5]`, never
    // `xs ?? [][0..<5]` (the slice of `[]`). A receiver of `.member` is a postfix operand already.
    let postfix = text(receiver.span);
    let plain: Vec<&Arg> = call.args.iter().filter(|a| a.label.is_none() && !a.spread).collect();
    let unlabelled = plain.len() == call.args.len();
    let arg = |i: usize| plain.get(i).map(|a| text(a.value.span));
    // A range's bound: in parentheses unless it is one operand already (`xs.slice(a ?? 0, n)` is
    // `xs[(a ?? 0)..<n]`; `a ?? 0..<n` is `a ?? (0..<n)`).
    let bound = |i: usize| {
        plain.get(i).map(|a| {
            let operand = matches!(
                a.value.kind,
                ExprKind::Int(_)
                    | ExprKind::Float(_)
                    | ExprKind::Name(_)
                    | ExprKind::Paren(_)
                    | ExprKind::Field(..)
                    | ExprKind::OptField(..)
                    | ExprKind::Index(..)
                    | ExprKind::OptIndex(..)
                    | ExprKind::Call(_)
                    | ExprKind::Force(_)
            );
            if operand { text(a.value.span) } else { format!("({})", text(a.value.span)) }
        })
    };
    // The call from its member's name to its end, as written.
    let tail = |name: &str, args: String| -> String { format!("{name}({args})") };
    let trailing = call.trailing.is_some();
    Some(match (recv, member.name.as_str(), plain.len(), unlabelled) {
        (Ty::Str | Ty::Strings(_), "startsWith", 1, true) => ("hasPrefix", tail("hasPrefix", arg(0)?)),
        (Ty::Str | Ty::Strings(_), "endsWith", 1, true) => ("hasSuffix", tail("hasSuffix", arg(0)?)),
        (Ty::Str | Ty::Strings(_), "split", 1, true) if !trailing => {
            ("components(separatedBy:)", tail("components", format!("separatedBy: {}", arg(0)?)))
        }
        (Ty::Str | Ty::Strings(_), "replace", 2, true) => (
            "replacingOccurrences(of:with:)",
            tail("replacingOccurrences", format!("of: {}, with: {}", arg(0)?, arg(1)?)),
        ),
        (Ty::Str | Ty::Strings(_), "toInt", 0, true) if !trailing => {
            ("Int(_:)", format!("@Int({recv_text})"))
        }
        (Ty::Str | Ty::Strings(_) | Ty::Int, "toFloat", 0, true) if !trailing => {
            ("Double(_:)", format!("@Double({recv_text})"))
        }
        (Ty::List(_), "find", 0, true) if trailing => ("first(where:)", "first".into()),
        (Ty::List(_), "find", 1, true) => ("first(where:)", tail("first", format!("where: {}", arg(0)?))),
        (Ty::List(_), "findIndex", 0, true) if trailing => ("firstIndex(where:)", "firstIndex".into()),
        (Ty::List(_), "findIndex", 1, true) => {
            ("firstIndex(where:)", tail("firstIndex", format!("where: {}", arg(0)?)))
        }
        (Ty::List(_), "any", 0, true) if trailing => ("contains(where:)", "contains".into()),
        (Ty::List(_), "any", 1, true) => {
            ("contains(where:)", tail("contains", format!("where: {}", arg(0)?)))
        }
        (Ty::List(_), "all", 0, true) if trailing => ("allSatisfy(_:)", "allSatisfy".into()),
        (Ty::List(_), "all", 1, true) => ("allSatisfy(_:)", tail("allSatisfy", arg(0)?)),
        (Ty::List(_), "indexOf", 1, true) => {
            ("firstIndex(of:)", tail("firstIndex", format!("of: {}", arg(0)?)))
        }
        (Ty::List(_), "at", 1, true) => ("element(at:)", tail("element", format!("at: {}", arg(0)?))),
        (Ty::List(_), "slice", 2, true) => {
            ("xs[a..<b]", format!("@{postfix}[{}..<{}]", bound(0)?, bound(1)?))
        }
        (Ty::Str | Ty::Strings(_), "slice", 2, true) => {
            ("s[a..<b]", format!("@{postfix}[{}..<{}]", bound(0)?, bound(1)?))
        }
        (Ty::Str | Ty::Strings(_), "slice", 1, true) => ("s[a...]", format!("@{postfix}[{}...]", bound(0)?)),
        // A JS match array has no Swift spelling to rewrite to: said, not fixed.
        (Ty::Str | Ty::Strings(_), "match", 1, true) => {
            ("firstMatch(of:)` or `matches(of:)` with a `Regex", "!".into())
        }
        _ => return None,
    })
}

/// The built-in member a Swift spelling names (`hasPrefix` is `startsWith`'s, `first(where:)`
/// `find`'s), by the receiver and the labels written: `None` for any other call.
pub(super) fn swift_builtin(recv: &Ty, name: &str, call: &Call) -> Option<&'static str> {
    let labels: Vec<Option<&str>> =
        call.args.iter().map(|a| a.label.as_ref().map(|l| l.name.as_str())).collect();
    let trailing = call.trailing.is_some();
    Some(match (recv, name, labels.as_slice(), trailing) {
        (Ty::Str | Ty::Strings(_), "hasPrefix", [None], false) => "startsWith",
        (Ty::Str | Ty::Strings(_), "hasSuffix", [None], false) => "endsWith",
        (Ty::Str | Ty::Strings(_), "components", [Some("separatedBy")], false) => "split",
        (Ty::Str | Ty::Strings(_), "replacingOccurrences", [Some("of"), Some("with")], false) => "replace",
        (Ty::List(_), "first", [Some("where")], false) | (Ty::List(_), "first", [], true) => "find",
        (Ty::List(_), "firstIndex", [Some("where")], false) | (Ty::List(_), "firstIndex", [], true) => {
            "findIndex"
        }
        (Ty::List(_), "firstIndex", [Some("of")], false) => "indexOf",
        (Ty::List(_), "contains", [Some("where")], false) | (Ty::List(_), "contains", [], true) => "any",
        (Ty::List(_), "allSatisfy", [None], false) | (Ty::List(_), "allSatisfy", [], true) => "all",
        (Ty::List(_), "element", [Some("at")], false) => "at",
        _ => return None,
    })
}

/// Whether `callee` is read through an optional chain (`a?.b.f`, `xs?[0].f`, `g?().f`).
fn optionally_chained(callee: &Expr) -> bool {
    match &callee.kind {
        ExprKind::OptField(..) | ExprKind::OptIndex(..) => true,
        ExprKind::Field(object, _) | ExprKind::Index(object, _) => optionally_chained(object),
        ExprKind::Call(call) => call.optional || optionally_chained(&call.callee),
        _ => false,
    }
}

/// Whether `expr` has a type of its own, without one expected: not an implicit member (`.anyone`),
/// `none`, a literal (`"anyone"` may be a case of a literal union, `1` a `Double`) or an empty
/// one. An interpolated string is a `String`. A conditional has one when its branches do, `none`
/// aside (`c ? title : none` is a `String?`).
fn self_typed(expr: &Expr) -> bool {
    let none = |e: &Expr| matches!(e.kind, ExprKind::None);
    match &expr.kind {
        ExprKind::ImplicitMember(_) | ExprKind::None | ExprKind::Int(_) | ExprKind::Float(_) => false,
        ExprKind::Str { parts, .. } => parts.iter().any(|p| matches!(p, StrPart::Interp(_))),
        ExprKind::List(items) if items.is_empty() => false,
        ExprKind::Map(entries) if entries.is_empty() => false,
        ExprKind::Ternary(_, a, b) => {
            (self_typed(a) || none(a)) && (self_typed(b) || none(b)) && !(none(a) && none(b))
        }
        ExprKind::Paren(inner) => self_typed(inner),
        _ => true,
    }
}

/// What takes a token argument, as a diagnostic names it: a modifier (`.padding`) or an
/// initializer (`Color(mix:with:by:)`).
fn modifier_subject(name: &str) -> String {
    if name.contains('(') { format!("`{name}`") } else { format!("`.{name}`") }
}
