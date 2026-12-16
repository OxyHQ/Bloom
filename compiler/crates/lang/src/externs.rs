//! `extern module "pkg" { … }`: a binding module's view of a JS package
//! (ADR 0002, section 4), lowered to what the checker and emitter know.
//!
//! ```swift
//! extern module "@sentry/react-native" {
//!   public struct Options { public var dsn: String }
//!   @extern("init") public func initialize(_ options: Options)
//!   @extern("captureException") public func capture(_ error: Error) -> String
//!   public let SDK_VERSION: String
//! }
//! ```
//!
//! becomes an import of the package as a namespace (whose names are `Foreign`)
//! and ordinary items: a function's body calls the package's function with its
//! parameters, and a constant is the package's value. Each crossing is the
//! declared Bloom type, which the emitted TS states (`satisfies`), so
//! `bloom check --tsc` checks the binding against the package's own declarations. Types (`struct`, `enum`,
//! `type`) stay as they are: the package's values are checked against them.

use std::sync::atomic::{AtomicU32, Ordering};

use crate::ast::*;
use crate::diagnostic::Diagnostic;

/// Fresh expression ids for what the lowering writes: far above any parser's.
static NEXT_ID: AtomicU32 = AtomicU32::new(3_000_000_000);

fn id() -> ExprId {
    ExprId(NEXT_ID.fetch_add(1, Ordering::Relaxed))
}

/// The namespace the `index`th extern module's package is imported as.
pub fn namespace(index: usize) -> String {
    format!("__extern{index}")
}

/// Whether `name` is an extern module's namespace (`namespace`). The emitter imports from
/// it only the names the module reads (`import { a as __extern0$a }`), never the namespace
/// whole: a bundler keeps every export of a module imported as `* as`, and with them everything
/// those exports import.
pub fn is_namespace(name: &str) -> bool {
    name.strip_prefix("__extern")
        .is_some_and(|index| !index.is_empty() && index.bytes().all(|b| b.is_ascii_digit()))
}

/// Whether `item` is an extern module's binding as `lower` writes it: a function whose body
/// calls the package, or a constant that is the package's value. The emitter exports it even
/// when the module keeps it to itself: a bundler drops an export nothing reads, and with it the
/// package's names it imports, but keeps a module's own top-level function (Expo's tree shaking
/// removes exports and imports only), which would hold every name it reads.
pub fn is_binding(item: &Item) -> bool {
    fn reads_package(e: &Expr) -> bool {
        match &e.kind {
            ExprKind::Await(inner) | ExprKind::Throwing(_, inner) => reads_package(inner),
            ExprKind::Call(call) => reads_package(&call.callee),
            ExprKind::Field(base, _) => matches!(&base.kind, ExprKind::Name(n) if is_namespace(n)),
            _ => false,
        }
    }
    match &item.kind {
        ItemKind::Fn(f) => {
            matches!(f.body.stmts.as_slice(), [Stmt { kind: StmtKind::Expr(e), .. }] if reads_package(e))
        }
        ItemKind::Const(c) => reads_package(&c.value),
        _ => false,
    }
}

fn expr(kind: ExprKind, span: Span) -> Expr {
    Expr { id: id(), kind, span }
}

/// The package's name for `item`: `@extern("init")`, else the item's own.
fn extern_name(item: &Item) -> String {
    for attr in &item.modifiers.attrs {
        if attr.name.name == "extern"
            && let Some(arg) = attr.args.first()
            && let ExprKind::Str { parts, .. } = &arg.value.kind
            && let [StrPart::Text(text)] = parts.as_slice()
        {
            return text.clone();
        }
    }
    item.kind.name().name.clone()
}

/// The `@worker` attribute of `item`, when it has one.
fn worker_attr(item: &Item) -> Option<Span> {
    item.modifiers.attrs.iter().find(|a| a.name.name == "worker").map(|a| a.span)
}

/// Lowers every `extern module` of `file` in place.
///
/// `@worker extern module "./engine" { … }` runs the module in a worker of its own on the web (`worker-module.ts`): the package
/// is imported as `bloom-worker:./engine`, whose one export `call(name, …args)` runs the module's function there, so each
/// function's body is `call("name", its parameters…)`. A call crosses threads, so each function is `async throws` and there are
/// no constants; the values cross by structured clone.
pub fn lower(file: &mut File) -> Vec<Diagnostic> {
    let mut diagnostics = Vec::new();
    for item in &file.items {
        if let Some(span) = worker_attr(item)
            && !matches!(&item.kind, ItemKind::Extern(module) if !module.native)
        {
            diagnostics.push(
                Diagnostic::error("B0825", span, "`@worker` runs an `extern module` in a worker")
                    .label("not an `extern module`")
                    .help("write it before `extern module \"./path\" { … }`")
                    .toolchain("binding-modules"),
            );
        }
    }
    if !file.items.iter().any(|i| matches!(i.kind, ItemKind::Extern(_))) {
        return diagnostics;
    }
    let mut items = Vec::new();
    let mut modules_seen = 0;
    for item in std::mem::take(&mut file.items) {
        let worker = worker_attr(&item).is_some();
        let ItemKind::Extern(module) = item.kind else {
            items.push(item);
            continue;
        };
        let worker = worker && !module.native;
        // The package is imported whole: its names are `Foreign`, so each crossing is
        // the declared Bloom type, which the emitted TS checks (`satisfies`).
        let ns = namespace(modules_seen);
        modules_seen += 1;
        let member = |name: &str, span: Span| {
            let base = expr(ExprKind::Name(ns.clone()), span);
            expr(ExprKind::Field(Box::new(base), Ident { name: name.to_string(), span }), span)
        };
        let mut used = false;
        for mut inner in module.items {
            let span = inner.span;
            let name = extern_name(&inner);
            match &mut inner.kind {
                ItemKind::Fn(f) => {
                    if !f.body.stmts.is_empty() {
                        diagnostics.push(
                            Diagnostic::error("B0820", f.name.span, "an extern function has no body")
                                .label("the package implements it")
                                .help("remove the body, or move the function out of `extern module` and call the binding from it")
                                .toolchain("binding-modules"),
                        );
                        continue;
                    }
                    let args: Vec<Arg> = f
                        .params
                        .iter()
                        .map(|p| Arg {
                            label: None,
                            spread: false,
                            value: expr(ExprKind::Name(p.name.name.clone()), p.name.span),
                            span: p.name.span,
                        })
                        .collect();
                    let (callee, args) = if worker {
                        if !f.is_async {
                            diagnostics.push(
                                Diagnostic::error(
                                    "B0825",
                                    f.name.span,
                                    "a worker module's function is `async throws`",
                                )
                                .label("its call crosses to the module's worker")
                                .help("declare it `async throws`")
                                .toolchain("binding-modules"),
                            );
                            continue;
                        }
                        // `call("name", arguments…)`: the function of that name, in the module's worker.
                        let at = f.name.span;
                        let label =
                            expr(ExprKind::Str { parts: vec![StrPart::Text(name.clone())], raw: false }, at);
                        let first = Arg { label: None, spread: false, value: label, span: at };
                        (member("call", at), std::iter::once(first).chain(args).collect())
                    } else {
                        (member(&name, f.name.span), args)
                    };
                    let mut call = expr(
                        ExprKind::Call(Call {
                            callee: Box::new(callee),
                            args,
                            parens: true,
                            trailing: None,
                            optional: false,
                        }),
                        f.name.span,
                    );
                    if f.is_async {
                        call = expr(ExprKind::Await(Box::new(call)), f.name.span);
                        // `try await`: a rejected promise is the function's error.
                        if f.throws.is_some() {
                            call = expr(ExprKind::Throwing(TryKind::Plain, Box::new(call)), f.name.span);
                        } else {
                            diagnostics.push(
                                Diagnostic::error("B0821", f.name.span, "an async extern function throws")
                                    .label("a JS promise can reject")
                                    .help("declare it `async throws`")
                                    .toolchain("binding-modules"),
                            );
                        }
                    }
                    f.body = Block {
                        stmts: vec![Stmt { kind: StmtKind::Expr(call), span: f.body.span }],
                        span: f.body.span,
                    };
                    used = true;
                }
                ItemKind::Const(_)
                | ItemKind::Struct(_)
                | ItemKind::Enum(_)
                | ItemKind::Alias(_)
                | ItemKind::Protocol(_)
                    if module.native =>
                {
                    diagnostics.push(
                        Diagnostic::error("B0824", span, "a native module declares functions")
                            .label(
                                "its bridge carries strings, numbers, booleans, arrays of them and optionals",
                            )
                            .help("declare a `func` here, and the types over it outside `extern native`")
                            .toolchain("native-modules"),
                    );
                    continue;
                }
                ItemKind::Const(_) if worker => {
                    diagnostics.push(
                        Diagnostic::error("B0825", span, "a worker module declares functions and types")
                            .label("a constant cannot be read across to the module's worker")
                            .help("declare an `async throws` function that returns it")
                            .toolchain("binding-modules"),
                    );
                    continue;
                }
                ItemKind::Const(c) => {
                    if matches!(&c.value.kind, ExprKind::Name(n) if *n == c.name.name) {
                        if c.ty.is_none() {
                            diagnostics.push(
                                Diagnostic::error("B0820", c.name.span, "an extern constant has a type")
                                    .label("the Bloom type the package's value is")
                                    .help(format!("write `public let {}: Type`", c.name.name))
                                    .toolchain("binding-modules"),
                            );
                        }
                        c.value = member(&name, c.name.span);
                        used = true;
                    }
                }
                ItemKind::Struct(_) | ItemKind::Enum(_) | ItemKind::Alias(_) | ItemKind::Protocol(_) => {}
                ItemKind::View(_)
                | ItemKind::Extern(_)
                | ItemKind::Extension(_)
                | ItemKind::Class(_)
                | ItemKind::Test(_) => {
                    diagnostics.push(
                        Diagnostic::error(
                            "B0820",
                            span,
                            "an extern module declares functions, constants and types",
                        )
                        .label("not here")
                        .help(
                            "write views in the binding module, outside `extern module`, over its functions",
                        )
                        .toolchain("binding-modules"),
                    );
                    continue;
                }
            }
            items.push(inner);
        }
        if used {
            // A native module is reached through its generated bridge, beside the file
            // (`crate::native`): the TurboModule, its values in Bloom's forms.
            let source = if module.native {
                crate::native::bridge_import(&module.package.name)
            } else if worker {
                format!("{}{}", crate::dom_runtime::WORKER_PREFIX, module.package.name)
            } else {
                module.package.name.clone()
            };
            file.imports.push(Import {
                kind: ImportKind::Namespace(Ident { name: ns, span: module.package.span }),
                lazy: false,
                source,
                source_span: module.package.span,
                span: module.package.span,
                public: false,
            });
        }
    }
    file.items = items;
    diagnostics
}
