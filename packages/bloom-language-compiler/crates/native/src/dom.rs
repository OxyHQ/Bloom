//! The web backend without React (ADR 0004, prototype): `.bloom` → JavaScript that builds the
//! DOM directly, with fine-grained reactivity (`runtime/web/reactive.js`) and Bloom's tokens as
//! CSS classes (`runtime/web/bloom.css`).
//!
//! A view is a function called once: it creates its `@State` signals, builds its DOM nodes, and
//! returns them. Every place its body reads state (a text, a control's value, a branch) is a
//! getter the runtime binds with its own computation, so a write updates those nodes and
//! nothing else. There is no virtual tree, no render, no diff and no memo cache: the
//! compiler knows, from the checked program, which reads are state.
//!
//! The rest of the language (structs as frozen objects, fieldless enums as strings, lowered
//! extension members `T$name(self, …)`, async functions) is emitted as the TypeScript
//! backend emits it, and the standard library's modules are imported from the TypeScript
//! backend's own output (`../../.bloom/std/Bloom/<Module>.bloom`): on the web only the view
//! lowering changes.
//!
//! It covers the subset Settings → Notifications needs; anything else is a [`Problem`] naming
//! the construct, as the Kotlin backend's prototype did.

use std::collections::{BTreeMap, BTreeSet};
use std::fmt::Write as _;
use std::path::PathBuf;

use bloom_lang::ast::*;
use bloom_lang::backend::Ty;

use crate::{Decls, Emitted, Problem, Program, SourceFile};

/// The BloomUI nodes the DOM runtime draws (`runtime/web/ui.js`).
const NODES: &[&str] = &[
    "VStack",
    "HStack",
    "ScrollView",
    "Text",
    "ProgressView",
    "GroupedSection",
    "GroupedSectionItem",
    "Toggle",
    "Button",
];

/// The standard library's names this subset calls, by the module that declares them (the
/// TypeScript backend's lowered names). A complete backend reads the module from the checker's
/// definition, as the TypeScript emitter does.
const STD: &[(&str, &str)] = &[
    ("sleep", "Concurrency"),
    ("print", "Logger"),
    ("Duration$$milliseconds", "Time"),
    ("ContinuousClock$$get$now", "Time"),
];

pub fn emit(program: &Program) -> Result<Vec<Emitted>, Vec<Problem>> {
    let mut out = Vec::new();
    let mut problems = Vec::new();
    for module in program.modules.iter().filter(|m| !m.std) {
        for file in &module.files {
            let mut e = Emitter::new(&program.decls, file);
            let text = e.file();
            problems.extend(e.problems);
            let stem = file.path.file_stem().unwrap_or_default().to_string_lossy().into_owned();
            out.push(Emitted { path: PathBuf::from(&module.name).join(format!("{stem}.js")), text });
        }
    }
    if problems.is_empty() { Ok(out) } else { Err(problems) }
}

struct Emitter<'a> {
    decls: &'a Decls,
    file: &'a SourceFile,
    problems: Vec<Problem>,
    /// The `@State`s of the view being emitted: read `x()`, written `setX(v)`.
    signals: BTreeSet<String>,
    /// The structs the file declares, with their fields' defaults.
    structs: BTreeMap<String, Vec<(String, Option<Expr>)>>,
    /// What the file imports from the runtime and the standard library.
    runtime: BTreeSet<&'static str>,
    ui: BTreeSet<String>,
    std: BTreeMap<&'static str, BTreeSet<&'static str>>,
    /// Equatable structs whose `==` the file uses (`.onChange(of:)`).
    equals: BTreeSet<String>,
    /// Emitting a `.task`'s body: after an `await`, it stops if the view went away.
    in_task: bool,
}

fn pad(n: usize) -> String {
    "  ".repeat(n)
}

fn setter(name: &str) -> String {
    let mut c = name.chars();
    format!("set{}{}", c.next().map(|f| f.to_uppercase().collect::<String>()).unwrap_or_default(), c.as_str())
}

/// A view expression unwound: the node or view at its base, and its modifiers in source order.
struct Chain<'e> {
    name: &'e str,
    call: &'e Call,
    mods: Vec<(&'e str, &'e Call)>,
}

fn unwind(expr: &Expr) -> Option<Chain<'_>> {
    let mut mods = Vec::new();
    let mut at = expr;
    loop {
        let ExprKind::Call(call) = &at.kind else { return None };
        match &call.callee.kind {
            ExprKind::Field(inner, name) => {
                mods.push((name.name.as_str(), call));
                at = inner;
            }
            ExprKind::Name(name) => {
                mods.reverse();
                return Some(Chain { name, call, mods });
            }
            _ => return None,
        }
    }
}

/// A token's class suffix (`.lg` is `lg`, `.xxl` is `2xl`).
fn token(e: &Expr) -> Option<String> {
    match &e.kind {
        ExprKind::ImplicitMember(id) => Some(match id.name.as_str() {
            "xxs" => "2xs".into(),
            "xxl" => "2xl".into(),
            "xxxl" => "3xl".into(),
            n => n.to_string(),
        }),
        _ => None,
    }
}

impl<'a> Emitter<'a> {
    fn new(decls: &'a Decls, file: &'a SourceFile) -> Self {
        let mut structs = BTreeMap::new();
        for item in &file.ast.items {
            if let ItemKind::Struct(s) = &item.kind {
                structs.insert(
                    s.name.name.clone(),
                    s.fields.iter().map(|f| (f.name.name.clone(), f.default.clone())).collect(),
                );
            }
        }
        Emitter {
            decls,
            file,
            problems: Vec::new(),
            signals: BTreeSet::new(),
            structs,
            runtime: BTreeSet::new(),
            ui: BTreeSet::new(),
            std: BTreeMap::new(),
            equals: BTreeSet::new(),
            in_task: false,
        }
    }

    fn unsupported(&mut self, span: Span, what: impl Into<String>) -> String {
        self.problems.push(Problem {
            file: self.file.path.clone(),
            span,
            message: format!("the DOM backend does not cover {} yet", what.into()),
        });
        "undefined".into()
    }

    fn def_name(&self, e: &Expr) -> Option<String> {
        match self.file.checked.types.get(&e.id)? {
            Ty::Adt(id, _) => self.file.checked.defs.get(*id).map(|d| d.name.clone()),
            _ => None,
        }
    }

    fn std_name(&mut self, name: &'static str) -> String {
        if let Some((_, module)) = STD.iter().find(|(n, _)| *n == name) {
            self.std.entry(module).or_default().insert(name);
        }
        name.to_string()
    }

    fn file(&mut self) -> String {
        let mut body = String::new();
        for item in &self.file.ast.items.clone() {
            body.push_str(&self.item(item));
        }
        for name in self.equals.clone() {
            let fields = self.structs.get(&name).cloned().unwrap_or_default();
            let test: Vec<String> = fields.iter().map(|(f, _)| format!("a.{f} === b.{f}")).collect();
            let _ = writeln!(body, "function {name}$$eq(a, b) {{\n  return {};\n}}\n", test.join(" && "));
        }
        let mut head =
            String::from("// Generated by bloom-native --target dom (ADR 0004 prototype). Do not edit.\n");
        if !self.runtime.is_empty() {
            let names: Vec<&str> = self.runtime.iter().copied().collect();
            let _ = writeln!(head, "import {{ {} }} from \"@bloom/dom/reactive\";", names.join(", "));
        }
        if !self.ui.is_empty() {
            let names: Vec<String> = self.ui.iter().cloned().collect();
            let _ = writeln!(head, "import {{ {} }} from \"@bloom/dom/ui\";", names.join(", "));
        }
        for (module, names) in &self.std {
            let names: Vec<&str> = names.iter().copied().collect();
            let _ = writeln!(
                head,
                "import {{ {} }} from \"../../.bloom/std/Bloom/{module}.bloom\";",
                names.join(", ")
            );
        }
        format!("{head}\n{body}")
    }

    fn item(&mut self, item: &Item) -> String {
        let export = if matches!(item.visibility, Visibility::Public) { "export " } else { "" };
        match &item.kind {
            // A fieldless enum is its cases' names, as the TypeScript backend's string unions.
            ItemKind::Enum(e) if e.variants.iter().all(|v| v.payload.is_empty()) => String::new(),
            ItemKind::Struct(s) => {
                // Its memberwise init: the defaults the call does not give, in a frozen object.
                let mut params = Vec::new();
                for f in &s.fields {
                    match &f.default {
                        Some(d) => {
                            let d = self.expr(d);
                            params.push(format!("{} = {d}", f.name.name));
                        }
                        None => params.push(f.name.name.clone()),
                    }
                }
                let names: Vec<&str> = s.fields.iter().map(|f| f.name.name.as_str()).collect();
                format!(
                    "{export}function {}$init({{ {} }} = {{}}) {{\n  return Object.freeze({{ {} }});\n}}\n\n",
                    s.name.name,
                    params.join(", "),
                    names.join(", ")
                )
            }
            ItemKind::Extension(x) => {
                let mut out = String::new();
                for m in &x.body.members {
                    match &m.kind {
                        TypeMemberKind::Func(f) => out.push_str(&self.func(
                            export,
                            &format!("{}${}", x.name.name, f.name.name),
                            f,
                            true,
                        )),
                        _ => {
                            self.unsupported(m.span, "this extension member");
                        }
                    }
                }
                out
            }
            ItemKind::Fn(f) => self.func(export, &f.name.name, f, false),
            ItemKind::View(v) => self.view(export, v),
            _ => {
                self.unsupported(item.span, "this declaration");
                String::new()
            }
        }
    }

    fn params(f: &FnDecl, receiver: bool) -> String {
        let mut names: Vec<String> = Vec::new();
        if receiver {
            names.push("self".into());
        }
        names.extend(f.params.iter().map(|p| p.name.name.clone()));
        names.join(", ")
    }

    fn func(&mut self, export: &str, name: &str, f: &FnDecl, receiver: bool) -> String {
        let asyn = if f.is_async { "async " } else { "" };
        let body = self.block(&f.body.stmts, 1, f.ret.is_some());
        format!("{export}{asyn}function {name}({}) {{\n{body}}}\n\n", Self::params(f, receiver))
    }

    /// A view: its signals, its functions, its DOM, its effects; called once.
    fn view(&mut self, export: &str, v: &ViewDecl) -> String {
        self.signals.clear();
        let mut out = String::new();
        let props: Vec<String> = v.params.iter().flatten().map(|p| p.name.name.clone()).collect();
        let _ = writeln!(out, "{export}function {}({{ {} }} = {{}}) {{", v.name.name, props.join(", "));
        for m in &v.members {
            if let Member::State(s) = m
                && s.attr == StateAttr::State
            {
                self.signals.insert(s.name.name.clone());
            }
        }
        for m in &v.members {
            match m {
                Member::State(s) if s.attr == StateAttr::State => {
                    self.runtime.insert("signal");
                    let value = self.expr(&s.value);
                    let _ = writeln!(
                        out,
                        "  const [{}, {}] = signal({value});",
                        s.name.name,
                        setter(&s.name.name)
                    );
                }
                Member::Fn(f) => {
                    let views = f.ret.as_ref().is_some_and(|t| {
                        matches!(&t.kind, TypeKind::Named { name, .. } if name.name == "View" || name.name == "Child")
                    });
                    if views {
                        // A view-building member: called while the view builds, so its state
                        // reads are bound where they land.
                        let mut body = String::new();
                        let n = f.body.stmts.len();
                        for (i, s) in f.body.stmts.iter().enumerate() {
                            match &s.kind {
                                StmtKind::Expr(e) if i + 1 == n => {
                                    let _ = writeln!(body, "    return {};", self.node(e, 2));
                                }
                                _ => body.push_str(&self.stmt(s, 2, false)),
                            }
                        }
                        let _ = writeln!(
                            out,
                            "  function {}({}) {{\n{body}  }}",
                            f.name.name,
                            Self::params(f, false)
                        );
                    } else {
                        let text = self.func("", &f.name.name, f, false);
                        for line in text.trim_end().lines() {
                            let _ = writeln!(out, "  {line}");
                        }
                    }
                }
                _ => {
                    self.unsupported(m.span(), "this view member");
                }
            }
        }
        // The body: one view; `.task` and `.onChange` on it are the view's effects.
        let Some(Stmt { kind: StmtKind::Expr(root), .. }) = v.body.stmts.first() else {
            self.unsupported(v.body.span, "a body that is not one view");
            out.push_str("}\n");
            return out;
        };
        let mut effects = String::new();
        let mut at = root;
        // Peel the effects off the outside of the chain.
        while let ExprKind::Call(call) = &at.kind
            && let ExprKind::Field(inner, name) = &call.callee.kind
            && matches!(name.name.as_str(), "task" | "onChange")
        {
            let closure = call.trailing.as_deref();
            match name.name.as_str() {
                "task" => {
                    self.runtime.insert("task");
                    self.in_task = true;
                    let body = closure.map(|c| self.block(&c.body, 2, false)).unwrap_or_default();
                    self.in_task = false;
                    effects.insert_str(0, &format!("  task(async ($signal) => {{\n{body}  }});\n"));
                }
                _ => {
                    self.runtime.insert("onChange");
                    let of = call.args.first().map(|a| &a.value);
                    let (getter, equal) = match of {
                        Some(e) => {
                            let eq = match self.def_name(e) {
                                Some(t) if self.structs.contains_key(&t) => {
                                    self.equals.insert(t.clone());
                                    format!("{t}$$eq")
                                }
                                _ => "Object.is".into(),
                            };
                            (format!("() => {}", self.expr(e)), eq)
                        }
                        None => {
                            (self.unsupported(call.callee.span, "`.onChange` without a value"), String::new())
                        }
                    };
                    let names: Vec<String> = closure
                        .map(|c| c.params.iter().map(|p| js_name(&p.name.name)).collect())
                        .unwrap_or_default();
                    let names = if names.len() == 2 { names.join(", ") } else { "_old, _new".into() };
                    let body = closure.map(|c| self.block(&c.body, 2, false)).unwrap_or_default();
                    effects.insert_str(
                        0,
                        &format!("  onChange({getter}, {equal}, ({names}) => {{\n{body}  }});\n"),
                    );
                }
            }
            at = inner;
        }
        let drawn = self.node(at, 1);
        let _ = writeln!(out, "  const $view = {drawn};");
        out.push_str(&effects);
        out.push_str("  return $view;\n}\n\n");
        self.signals.clear();
        out
    }

    /// Whether `e` reads a `@State` (outside a closure, which reads it when it runs).
    fn reads_state(&self, e: &Expr) -> bool {
        let mut found = false;
        visit(e, &mut |x| {
            if let ExprKind::Name(n) = &x.kind
                && self.signals.contains(n)
            {
                found = true;
            }
        });
        found
    }

    /// A value where the view places it: a getter when it reads state, so the runtime binds it.
    fn placed(&mut self, e: &Expr) -> String {
        let text = self.expr(e);
        if self.reads_state(e) { format!("() => {text}") } else { text }
    }

    /// A view block's statements as a list of children (`[a, b, when(…)]`).
    fn children(&mut self, stmts: &[Stmt], indent: usize) -> String {
        let mut items = Vec::new();
        for s in stmts {
            match &s.kind {
                StmtKind::Expr(e) => items.push(self.child(e, indent + 1)),
                _ => items.push(self.unsupported(s.span, "this statement in a view")),
            }
        }
        let p = pad(indent + 1);
        format!("[\n{p}{}\n{}]", items.join(&format!(",\n{p}")), pad(indent))
    }

    fn child(&mut self, e: &Expr, indent: usize) -> String {
        match &e.kind {
            // `switch state { … }`: a branch keyed by the subject, drawn again when it changes.
            ExprKind::Match(m) => {
                self.ui.insert("when".into());
                let key = self.expr(&m.scrutinee);
                let mut cases = String::new();
                for arm in &m.arms {
                    let PatternKind::Case { name, args: None, .. } = &arm.pattern.kind else {
                        self.unsupported(arm.pattern.span, "this pattern in a view");
                        continue;
                    };
                    let drawn = match &arm.body {
                        ArmBody::Expr(x) => self.child(x, indent + 2),
                        ArmBody::Block(b) => self.children(&b.stmts, indent + 2),
                    };
                    let _ = writeln!(cases, "{}case {:?}: return {drawn};", pad(indent + 2), name.name);
                }
                format!(
                    "when(() => {key}, (k) => {{\n{}switch (k) {{\n{cases}{}}}\n{}}})",
                    pad(indent + 1),
                    pad(indent + 1),
                    pad(indent)
                )
            }
            // `if c { … }`: a branch keyed by the condition.
            ExprKind::If(i) => {
                self.ui.insert("when".into());
                let Cond::Expr(c) = &i.cond else {
                    return self.unsupported(e.span, "`if let` in a view");
                };
                let c = self.expr(c);
                let then = self.children(&i.then.stmts, indent + 1);
                let otherwise = match i.otherwise.as_deref() {
                    None => "null".to_string(),
                    Some(Else::Block(b)) => self.children(&b.stmts, indent + 1),
                    Some(Else::If(x)) => self.child(x, indent + 1),
                };
                format!("when(() => !!({c}), (on) => on ? {then} : {otherwise})")
            }
            _ => self.node(e, indent),
        }
    }

    /// A node or view call with its modifiers, as the runtime's DOM node.
    fn node(&mut self, e: &Expr, indent: usize) -> String {
        let Some(chain) = unwind(e) else {
            return self.unsupported(e.span, "this expression as a view");
        };
        if !NODES.contains(&chain.name) {
            // A view member of this view (`row(…)`), or another view of the app.
            let args: Vec<String> = chain.call.args.iter().map(|a| self.placed(&a.value)).collect();
            if !chain.mods.is_empty() {
                self.unsupported(chain.call.callee.span, "modifiers on a view of the app");
            }
            return format!("{}({})", chain.name, args.join(", "));
        }
        self.ui.insert(chain.name.to_string());
        let mut opts: Vec<String> = Vec::new();
        let mut classes: Vec<String> = Vec::new();
        let mut painted = false;
        for (name, call) in &chain.mods {
            let arg = call.args.first().map(|a| &a.value);
            match *name {
                // Universal modifiers with token values: classes, chosen at compile time.
                "padding" => {
                    if painted {
                        self.unsupported(call.callee.span, "padding outside a paint (it needs a wrapper)");
                    }
                    let edge_and_space: Vec<Option<String>> =
                        call.args.iter().map(|a| token(&a.value)).collect();
                    match edge_and_space.as_slice() {
                        [Some(s)] => classes.push(format!("p-{s}")),
                        [Some(edge), Some(s)] if edge == "horizontal" => classes.push(format!("px-{s}")),
                        [Some(edge), Some(s)] if edge == "vertical" => classes.push(format!("py-{s}")),
                        _ => {
                            self.unsupported(call.callee.span, "this padding");
                        }
                    }
                }
                "corner" => match arg.and_then(token) {
                    Some(t) => classes.push(format!("r-{t}")),
                    None => {
                        self.unsupported(call.callee.span, "this corner");
                    }
                },
                "glass" => {
                    painted = true;
                    classes.push("bl-glass".into())
                }
                "blur" => {
                    painted = true;
                    classes.push("bl-blur".into())
                }
                // A node's own options.
                "wrapControl" => opts.push("wrapControl: true".into()),
                "title" | "description" | "label" => {
                    let v = arg.map(|a| self.placed(a)).unwrap_or_default();
                    opts.push(format!("{name}: {v}"));
                }
                "trailing" => {
                    let v = arg.map(|a| self.node(a, indent + 1)).unwrap_or_default();
                    opts.push(format!("trailing: {v}"));
                }
                "size" | "style" | "controlSize" => match arg.and_then(token) {
                    Some(t) => opts.push(format!("{name}: {t:?}")),
                    None => {
                        self.unsupported(call.callee.span, format!("this `.{name}`"));
                    }
                },
                _ => {
                    self.unsupported(call.callee.span, format!("`.{name}` on {}", chain.name));
                }
            }
        }
        for a in &chain.call.args {
            if let Some(l) = &a.label
                && l.name == "spacing"
            {
                match token(&a.value) {
                    Some(t) => opts.push(format!("spacing: {t:?}")),
                    None => {
                        self.unsupported(a.span, "this spacing");
                    }
                }
            }
        }
        let opts = format!("{{ {} }}", opts.join(", "));
        let cls = if classes.is_empty() { String::new() } else { format!("{:?}", classes.join(" ")) };
        let drawn = match chain.name {
            "VStack" | "HStack" | "ScrollView" | "GroupedSection" => {
                let kids = match chain.call.trailing.as_deref() {
                    Some(c) => self.children(&c.body, indent),
                    None => "[]".into(),
                };
                format!("{}({opts}, {kids})", chain.name)
            }
            "Text" => {
                let content = chain.call.args.first().map(|a| self.placed(&a.value)).unwrap_or_default();
                let c = if cls.is_empty() { String::new() } else { format!(", {cls}") };
                return format!("Text({content}{c})");
            }
            "ProgressView" => format!("ProgressView({opts})"),
            "GroupedSectionItem" => {
                let title = chain.call.args.first().map(|a| self.placed(&a.value)).unwrap_or_default();
                format!("GroupedSectionItem({title}, {opts})")
            }
            "Toggle" => {
                let binding = match chain.call.args.first().map(|a| &a.value) {
                    Some(b) => self.binding(b),
                    None => self.unsupported(chain.call.callee.span, "a Toggle without a binding"),
                };
                format!("Toggle({binding}, {opts})")
            }
            "Button" => {
                let title = chain.call.args.first().map(|a| self.placed(&a.value)).unwrap_or_default();
                let action = match chain.call.trailing.as_deref() {
                    Some(c) => format!("() => {{ {} }}", self.block(&c.body, 0, false).trim()),
                    None => "null".into(),
                };
                format!("Button({title}, {action}, {opts})")
            }
            _ => unreachable!(),
        };
        if cls.is_empty() {
            drawn
        } else {
            self.ui.insert("mod".into());
            format!("mod({drawn}, {cls})")
        }
    }

    /// `Binding(get: v, set: { x in … })` or `$state`: a `{ get, set }` the control reads and writes.
    fn binding(&mut self, e: &Expr) -> String {
        match &e.kind {
            ExprKind::Binding(path) if path.len() == 1 && self.signals.contains(&path[0].name) => {
                let n = &path[0].name;
                format!("{{ get: {n}, set: {} }}", setter(n))
            }
            ExprKind::Call(call) if matches!(&call.callee.kind, ExprKind::Name(n) if n == "Binding") => {
                let mut get = None;
                let mut set = None;
                for a in &call.args {
                    match a.label.as_ref().map(|l| l.name.as_str()) {
                        Some("get") => get = Some(format!("() => {}", self.expr(&a.value))),
                        Some("set") => set = Some(self.expr(&a.value)),
                        _ => {}
                    }
                }
                format!("{{ get: {}, set: {} }}", get.unwrap_or_default(), set.unwrap_or_default())
            }
            _ => self.unsupported(e.span, "this binding"),
        }
    }

    /// Statements; `value`: the last expression is the block's value (Swift's implicit return).
    fn block(&mut self, stmts: &[Stmt], indent: usize, value: bool) -> String {
        let mut out = String::new();
        let n = stmts.len();
        for (i, s) in stmts.iter().enumerate() {
            out.push_str(&self.stmt(s, indent, value && i + 1 == n));
        }
        out
    }

    fn stmt(&mut self, s: &Stmt, indent: usize, value: bool) -> String {
        let p = pad(indent);
        match &s.kind {
            StmtKind::Expr(e) => match &e.kind {
                // `switch` as a statement, its arms each the value when `value`.
                ExprKind::Match(m) => self.switch(m, indent, value),
                ExprKind::If(i) if !value => {
                    let Cond::Expr(c) = &i.cond else {
                        return format!("{p}{};\n", self.unsupported(e.span, "`if let`"));
                    };
                    let c = self.expr(c);
                    let then = self.block(&i.then.stmts, indent + 1, false);
                    let otherwise = match i.otherwise.as_deref() {
                        None => String::new(),
                        Some(Else::Block(b)) => {
                            format!(" else {{\n{}{p}}}", self.block(&b.stmts, indent + 1, false))
                        }
                        Some(Else::If(x)) => {
                            format!(
                                " else {}",
                                self.stmt(
                                    &Stmt { kind: StmtKind::Expr(x.clone()), span: x.span },
                                    indent,
                                    false
                                )
                                .trim_start()
                            )
                        }
                    };
                    format!("{p}if ({c}) {{\n{then}{p}}}{otherwise}\n")
                }
                // `try? await f()` dropped: the error is swallowed.
                ExprKind::Throwing(TryKind::Optional, inner) if !value => {
                    format!("{p}try {{ {}; }} catch {{}}\n", self.expr(inner))
                }
                _ => {
                    let text = self.expr(e);
                    let abort = self.abort_after(e, indent);
                    if value { format!("{p}return {text};\n") } else { format!("{p}{text};\n{abort}") }
                }
            },
            StmtKind::Assign(a) => {
                let value = match a.op.binary() {
                    None => self.expr(&a.value),
                    Some(op) => format!("{} {} {}", self.expr(&a.target), op.text(), self.expr(&a.value)),
                };
                let abort = self.abort_after(&a.value, indent);
                match &a.target.kind {
                    ExprKind::Name(n) if self.signals.contains(n) => {
                        format!("{p}{}({value});\n{abort}", setter(n))
                    }
                    ExprKind::Name(n) => format!("{p}{n} = {value};\n{abort}"),
                    _ => format!("{p}{};\n", self.unsupported(a.span, "this assignment")),
                }
            }
            StmtKind::Let(l) => {
                let PatternKind::Bind(name) = &l.pattern.kind else {
                    return format!("{p}{};\n", self.unsupported(l.span, "this pattern"));
                };
                format!("{p}const {} = {};\n", js_name(&name.name), self.expr(&l.value))
            }
            StmtKind::Return(Some(e)) => format!("{p}return {};\n", self.expr(e)),
            StmtKind::Return(None) => format!("{p}return;\n"),
            _ => format!("{p}{};\n", self.unsupported(s.span, "this statement")),
        }
    }

    /// After an `await` in a `.task`, the view may be gone: stop if its signal aborted.
    fn abort_after(&self, e: &Expr, indent: usize) -> String {
        let mut awaits = false;
        visit(e, &mut |x| {
            if matches!(x.kind, ExprKind::Await(_)) {
                awaits = true;
            }
        });
        if awaits && self.in_task {
            format!("{}if ($signal.aborted) return;\n", pad(indent))
        } else {
            String::new()
        }
    }

    fn switch(&mut self, m: &MatchExpr, indent: usize, value: bool) -> String {
        let p = pad(indent);
        let mut out = format!("{p}switch ({}) {{\n", self.expr(&m.scrutinee));
        for arm in &m.arms {
            let label = match &arm.pattern.kind {
                PatternKind::Case { name, args: None, .. } => format!("case {:?}:", name.name),
                PatternKind::Wildcard => "default:".into(),
                _ => {
                    self.unsupported(arm.pattern.span, "this pattern");
                    continue;
                }
            };
            let body = match &arm.body {
                ArmBody::Expr(x) => {
                    let stmt = Stmt { kind: StmtKind::Expr(x.clone()), span: x.span };
                    self.stmt(&stmt, indent + 2, value)
                }
                ArmBody::Block(b) => self.block(&b.stmts, indent + 2, value),
            };
            let brk = if value { String::new() } else { format!("{}break;\n", pad(indent + 2)) };
            let _ = write!(out, "{}{label}\n{body}{brk}", pad(indent + 1));
        }
        out.push_str(&format!("{p}}}\n"));
        out
    }

    fn expr(&mut self, e: &Expr) -> String {
        match &e.kind {
            ExprKind::Int(n) => n.to_string(),
            ExprKind::Float(f) => {
                let s = f.to_string();
                if s.contains('.') || s.contains('e') { s } else { format!("{s}.0") }
            }
            ExprKind::Bool(b) => b.to_string(),
            ExprKind::None => "undefined".into(),
            ExprKind::Str { parts, .. } => {
                if parts.iter().all(|p| matches!(p, StrPart::Text(_))) {
                    let text: String = parts
                        .iter()
                        .map(|p| if let StrPart::Text(t) = p { t.as_str() } else { "" })
                        .collect();
                    return format!("{text:?}");
                }
                let mut out = String::from("`");
                for part in parts {
                    match part {
                        StrPart::Text(t) => {
                            out.push_str(&t.replace('\\', "\\\\").replace('`', "\\`").replace("${", "\\${"))
                        }
                        StrPart::Interp(x) => {
                            let _ = write!(out, "${{{}}}", self.expr(x));
                        }
                    }
                }
                out.push('`');
                out
            }
            ExprKind::Name(n) if self.signals.contains(n) => format!("{n}()"),
            ExprKind::Name(n) => js_name(n),
            ExprKind::ImplicitMember(id) => format!("{:?}", id.name),
            ExprKind::Paren(x) => format!("({})", self.expr(x)),
            ExprKind::Unary(op, x) => {
                let o = match op {
                    UnaryOp::Not => "!",
                    UnaryOp::Neg => "-",
                    UnaryOp::BitNot => "~",
                };
                format!("{o}{}", self.expr(x))
            }
            ExprKind::Binary(op, a, b) => {
                let o = match op {
                    BinaryOp::Eq => "===",
                    BinaryOp::Ne => "!==",
                    BinaryOp::Add
                    | BinaryOp::Sub
                    | BinaryOp::Mul
                    | BinaryOp::Div
                    | BinaryOp::Lt
                    | BinaryOp::Le
                    | BinaryOp::Gt
                    | BinaryOp::Ge
                    | BinaryOp::And
                    | BinaryOp::Or
                    | BinaryOp::Default => op.text(),
                    _ => return self.unsupported(e.span, format!("`{}`", op.text())),
                };
                if matches!(op, BinaryOp::Eq | BinaryOp::Ne)
                    && self.def_name(a).is_some_and(|t| self.structs.contains_key(&t))
                {
                    return self.unsupported(e.span, "`==` of structs");
                }
                format!("{} {o} {}", self.expr(a), self.expr(b))
            }
            ExprKind::Ternary(c, a, b) => format!("{} ? {} : {}", self.expr(c), self.expr(a), self.expr(b)),
            ExprKind::Await(x) => format!("await {}", self.expr(x)),
            ExprKind::Throwing(TryKind::Optional, x) => {
                format!(
                    "(await (async () => {{ try {{ return {}; }} catch {{ return undefined; }} }})())",
                    self.expr(x)
                )
            }
            ExprKind::Throwing(_, x) => self.expr(x),
            ExprKind::Field(base, field) => {
                if let ExprKind::Name(t) = &base.kind {
                    // An enum's case (`LoadState.ready`): its name.
                    if self.decls.enums.contains_key(t) {
                        return format!("{:?}", field.name);
                    }
                    // A standard library type's static getter (`ContinuousClock.now`).
                    if t == "ContinuousClock" && field.name == "now" {
                        return format!("{}()", self.std_name("ContinuousClock$$get$now"));
                    }
                }
                format!("{}.{}", self.expr(base), field.name)
            }
            ExprKind::Task(body) => {
                self.runtime.insert("spawn");
                format!("spawn(async () => {{ {} }})", self.block(&body.stmts, 0, false).trim())
            }
            ExprKind::Closure(c) => {
                let params: Vec<String> = c.params.iter().map(|p| js_name(&p.name.name)).collect();
                let body = self.block(&c.body, 0, false);
                format!("({}) => {{ {} }}", params.join(", "), body.trim())
            }
            ExprKind::Call(call) => self.call(e, call),
            _ => self.unsupported(e.span, "this expression"),
        }
    }

    fn call(&mut self, e: &Expr, call: &Call) -> String {
        let args: Vec<String> = call.args.iter().map(|a| self.expr(&a.value)).collect();
        match &call.callee.kind {
            // A struct's memberwise init: its labels are its fields.
            ExprKind::Name(n) if self.structs.contains_key(n) => {
                let fields: Vec<String> = call
                    .args
                    .iter()
                    .zip(&args)
                    .map(|(a, v)| format!("{}: {v}", a.label.as_ref().map_or("_", |l| l.name.as_str())))
                    .collect();
                format!("{n}$init({{ {} }})", fields.join(", "))
            }
            ExprKind::Name(n) if n == "sleep" || n == "print" => {
                let f = if n == "sleep" { self.std_name("sleep") } else { self.std_name("print") };
                format!("{f}({})", args.join(", "))
            }
            ExprKind::Name(n) => format!("{}({})", js_name(n), args.join(", ")),
            ExprKind::Field(base, method) => {
                if let ExprKind::Name(t) = &base.kind
                    && t == "Duration"
                    && method.name == "milliseconds"
                {
                    return format!("{}({})", self.std_name("Duration$$milliseconds"), args.join(", "));
                }
                // An extension's member of the program's type: `Prefs$isOn(prefs, key)`.
                match self.def_name(base) {
                    Some(t) if self.decls.methods.contains_key(&(t.clone(), method.name.clone())) => {
                        let recv = self.expr(base);
                        let mut all = vec![recv];
                        all.extend(args);
                        format!("{t}${}({})", method.name, all.join(", "))
                    }
                    _ => self.unsupported(e.span, format!("the call `.{}`", method.name)),
                }
            }
            _ => self.unsupported(e.span, "this call"),
        }
    }
}

fn js_name(n: &str) -> String {
    match n {
        "new" | "default" | "class" | "function" | "var" | "delete" | "in" | "this" => format!("{n}_"),
        _ => n.to_string(),
    }
}

/// Every expression under `e`, outside closures (a closure reads its state when it runs).
fn visit(e: &Expr, f: &mut dyn FnMut(&Expr)) {
    f(e);
    let mut go = |x: &Expr| visit(x, f);
    match &e.kind {
        ExprKind::Paren(x) | ExprKind::Unary(_, x) | ExprKind::Await(x) | ExprKind::Throwing(_, x) => go(x),
        ExprKind::Field(x, _) | ExprKind::OptField(x, _) => go(x),
        ExprKind::Binary(_, a, b) => {
            go(a);
            go(b);
        }
        ExprKind::Ternary(a, b, c) => {
            go(a);
            go(b);
            go(c);
        }
        ExprKind::Str { parts, .. } => {
            for p in parts {
                if let StrPart::Interp(x) = p {
                    go(x);
                }
            }
        }
        ExprKind::Call(call) => {
            go(&call.callee);
            for a in &call.args {
                go(&a.value);
            }
        }
        ExprKind::List(xs) => xs.iter().for_each(go),
        _ => {}
    }
}
