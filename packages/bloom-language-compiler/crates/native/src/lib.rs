//! Native backends for `.bloom` (ADR 0003, accepted: full native, Android and iOS).
//!
//! bloomc's main pipeline emits TypeScript that runs on Hermes and draws React Native views.
//! This crate is a measured prototype of the other road: the same checked program emitted as
//! **Kotlin + Jetpack Compose** (`--target kotlin-compose`) or **SwiftUI** (`--target swiftui`),
//! with no JavaScript in between.
//!
//! It reads a `bloom` package (`Package.bloom` plus `Sources/<Module>/*.bloom`), checks every
//! file with the main checker (`bloom_lang::check`: a file with an error is not emitted), and
//! emits from the tree as the parser wrote it, before the TypeScript lowerings: Bloom's
//! surface is SwiftUI's, so `Toggle`, `List`, `VStack(spacing:)` map to the platforms' own
//! views more directly than the language nodes they lower to for React Native. The checker's
//! types (by span) qualify what the tree leaves implicit (`.ready` is `LoadState.ready`).
//!
//! It covers the subset two screens need (Settings → Notifications and a feed of PostItem
//! rows); anything else is a diagnostic naming the construct, so coverage is measurable. The
//! main compiler stack does not depend on it.

use std::collections::{BTreeMap, BTreeSet, HashMap};
use std::path::{Path, PathBuf};

use bloom_lang::Ast;
use bloom_lang::ast::*;

pub mod android;
pub mod kotlin;
pub mod natives;
pub mod swift;
pub mod vm;

/// Where a backend's output goes.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Target {
    KotlinCompose,
    SwiftUI,
}

impl Target {
    pub fn parse(text: &str) -> Option<Target> {
        match text {
            "kotlin-compose" | "kotlin" | "compose" => Some(Target::KotlinCompose),
            "swiftui" | "swift" => Some(Target::SwiftUI),
            _ => None,
        }
    }
}

/// One `.bloom` file, parsed and checked.
pub struct SourceFile {
    pub path: PathBuf,
    pub source: String,
    pub ast: Ast,
    /// The checker's type of each expression and binding, by span, as Bloom writes it.
    pub types: HashMap<Span, String>,
    /// The checked IR: the checker's side tables (each expression's type, what each call,
    /// field and name resolved to, the definitions), keyed by the parser's expression ids,
    /// exactly what the TypeScript emitter reads (`bloom_lang::backend`).
    pub checked: bloom_lang::backend::CheckResult,
    /// The tree the checker checked (`Checked::lowered`): the parser's items with 2.0's type
    /// members lowered to free functions, plus what the compiler derives (`Codable`'s
    /// `T$$decode`, `T$$encode`, `T$$self`), with synthetic spans the checker typed.
    pub lowered: Ast,
}

/// A directory module: `Sources/Feed/*.bloom` is `Feed`.
pub struct Module {
    pub name: String,
    pub files: Vec<SourceFile>,
    /// The standard library's module (`Bloom`): emitted into the runtime's package.
    pub std: bool,
}

/// A checked package, ready for a backend.
pub struct Program {
    /// `Package.bloom`'s `name:`.
    pub name: String,
    pub modules: Vec<Module>,
    pub decls: Decls,
    /// The modules hosted as Compose islands in a React Native app (`--module`, from
    /// `bloom build`'s `native: .island` modules): each gets `<Module>__island(props, emit)`.
    pub islands: Vec<String>,
    /// The package's directory.
    pub root: PathBuf,
    /// A patchable store build (Bloom Updates, ADR 0004 D4): each patchable function gets its
    /// entry guard, and the build its VM bindings (`vm.rs`).
    pub patchable: bool,
    /// A patchable build's std natives bound through Bloom wrappers ([`natives`]): each native's
    /// symbol and its wrappers' symbols in the module [`natives::MODULE`], in signature order.
    pub vm_natives: Vec<(String, Vec<String>)>,
}

/// A construct a backend does not cover yet, or a check error.
#[derive(Debug, Clone)]
pub struct Problem {
    pub file: PathBuf,
    pub span: Span,
    pub message: String,
}

impl Problem {
    pub fn render(&self, source: Option<&str>) -> String {
        let (line, col) = match source {
            Some(text) => line_col(text, self.span.start),
            None => (0, 0),
        };
        format!("{}:{}:{}: {}", self.file.display(), line, col, self.message)
    }
}

fn line_col(text: &str, offset: u32) -> (usize, usize) {
    let upto = &text[..(offset as usize).min(text.len())];
    let line = upto.matches('\n').count() + 1;
    let col = upto.len() - upto.rfind('\n').map(|i| i + 1).unwrap_or(0) + 1;
    (line, col)
}

/// A parameter as a call site sees it.
#[derive(Debug, Clone)]
pub struct ParamInfo {
    /// The argument label (`None` for `_`).
    pub label: Option<String>,
    pub name: String,
    pub has_default: bool,
}

/// An enum's cases and their payloads' field names.
#[derive(Debug, Clone, Default)]
pub struct EnumInfo {
    pub cases: Vec<(String, Vec<String>)>,
}

impl EnumInfo {
    /// Whether any case carries a payload (a sealed hierarchy, not a plain enum).
    pub fn has_payload(&self) -> bool {
        self.cases.iter().any(|(_, p)| !p.is_empty())
    }

    pub fn payload(&self, case: &str) -> Option<&[String]> {
        self.cases.iter().find(|(n, _)| n == case).map(|(_, p)| p.as_slice())
    }
}

/// The program's declarations, for call sites: argument labels, enum shapes, views.
#[derive(Debug, Clone, Default)]
pub struct Decls {
    pub structs: BTreeMap<String, Vec<ParamInfo>>,
    pub enums: BTreeMap<String, EnumInfo>,
    pub funcs: BTreeMap<String, Vec<ParamInfo>>,
    /// Free functions overloaded by their labels (Swift's, `stride(from:to:)` beside
    /// `stride(from:through:)`): each is declared and called by its overload's Kotlin name
    /// ([`overload_kotlin`]), its parameters in `funcs` under that name.
    pub overloaded: BTreeSet<String>,
    /// `(type, method)`: an extension's or a type's methods.
    pub methods: BTreeMap<(String, String), Vec<ParamInfo>>,
    /// `(type, property)`: computed properties of extensions.
    pub computed: BTreeMap<(String, String), ()>,
    /// Views and their props.
    pub views: BTreeMap<String, Vec<ParamInfo>>,
    /// The structs, enums and classes the program declares: their members (their own and
    /// every extension's in the program) are emitted inside the Kotlin class.
    pub declared: BTreeSet<String>,
    /// `extension T { … }` / `extension T: P { … }` bodies, by `T`, each with its file: one
    /// in `T`'s own file is emitted inside `T`'s class, one elsewhere in its own file (its
    /// expressions are typed by that file's checker).
    pub extensions: BTreeMap<String, Vec<(PathBuf, TypeBody)>>,
    /// The file that declares each struct, enum and class.
    pub declared_in: BTreeMap<String, PathBuf>,
    /// Each type's protocols: its declaration's and its extensions'.
    pub conforms: BTreeMap<String, Vec<String>>,
    /// Each protocol's requirements' names, with its inherited protocols' (an implementation
    /// of one is an `override`).
    pub protocols: BTreeMap<String, Vec<String>>,
    /// The protocols whose requirements name `Self` (`func with(…) -> Self`): Kotlin's
    /// `interface P<Self : P<Self>>`, each conformer giving itself.
    pub self_protocols: BTreeSet<String>,
    /// `public let Row = RowContent` (a module constant naming a view): the view it is, which a
    /// call of `Row(…)` draws. Read from every `let` naming a name, kept where that is a view.
    pub view_aliases: BTreeMap<String, String>,
    /// `typealias PQ = P & Q` (a protocol composition, which declares no type): its protocols.
    pub compositions: BTreeMap<String, Vec<TypeExpr>>,
    /// Protocols' direct parents, resolved into `protocols` once every file is read.
    pub inherits: BTreeMap<String, Vec<String>>,
    /// The classes (reference types: their fields are written in place).
    pub classes: BTreeSet<String>,
    /// The app's environment keys (`let session = EnvironmentKey(…)`).
    pub env_keys: BTreeSet<String>,
    /// Every static member, by its lowered name (`Post$$decode`, `String$$self`): a static
    /// function is a top-level Kotlin function `Post__decode`, a static `let` a top-level `val`.
    pub static_fns: BTreeSet<String>,
    pub static_lets: BTreeSet<String>,
    /// Static computed properties, lowered `T$$get$m` (Kotlin's `val T__m`).
    pub static_getters: BTreeSet<String>,
}

/// Derived code's spans (`codable.rs`'s `SYNTHETIC`): at or past `0xF000_0000`.
pub fn is_synthetic(span: Span) -> bool {
    span.start >= 0xF000_0000
}

/// A function's argument labels as the checker tells its overloads apart (`extensions::overloads`):
/// each parameter's label, or its name, after a receiver `self`.
pub fn fn_labels(f: &FnDecl) -> Vec<String> {
    f.params
        .iter()
        .enumerate()
        .filter(|(i, p)| !(*i == 0 && p.name.name == "self"))
        .map(|(_, p)| p.label.as_ref().map_or(p.name.name.clone(), |l| l.name.clone()))
        .collect()
}

/// An overload's Kotlin name: the checker's lowered one (`stride$0$from$through$by`) with each
/// `$` an `_` (`stride_0_from_through_by`). Kotlin's own overloading is by types, not labels.
pub fn overload_kotlin(base: &str, labels: &[String]) -> String {
    bloom_lang::backend::overload_name(base, labels.iter().map(String::as_str)).replace('$', "_")
}

/// A lowered static member's Kotlin name: `Post$$decode` is `Post__decode`.
pub fn static_name(lowered: &str) -> String {
    // A nested type's (`Locale.HourCycle$$init`): `Locale_HourCycle__init`.
    lowered.replace("$$", "__").replace(['$', '.'], "_")
}

/// The members of a declaration as written (a struct's surface, an enum's, a class's body).
fn written_members(item: &Item) -> &[TypeMember] {
    match &item.kind {
        ItemKind::Struct(s) => s.surface.as_ref().map_or(&[][..], |b| &b.members[..]),
        ItemKind::Enum(e) => &e.members,
        ItemKind::Class(c) => &c.body.members,
        _ => &[],
    }
}

/// Swift's nested types (`struct Locale { enum HourCycle { … } }`), each named as the checker
/// names it (`Locale.HourCycle`), depth first.
pub fn nested_items(items: &[Item]) -> Vec<Item> {
    fn walk(prefix: &str, item: &Item, out: &mut Vec<Item>) {
        for m in written_members(item) {
            if let TypeMemberKind::Type(inner) = &m.kind {
                let mut renamed = (**inner).clone();
                let qualified = match &mut renamed.kind {
                    ItemKind::Struct(StructDecl { name, .. })
                    | ItemKind::Enum(EnumDecl { name, .. })
                    | ItemKind::Class(ClassDecl { name, .. }) => {
                        name.name = format!("{prefix}.{}", name.name);
                        name.name.clone()
                    }
                    _ => continue,
                };
                walk(&qualified, inner, out);
                out.push(renamed);
            }
        }
    }
    let mut out = Vec::new();
    for item in items {
        let name = match &item.kind {
            ItemKind::Struct(StructDecl { name, .. })
            | ItemKind::Enum(EnumDecl { name, .. })
            | ItemKind::Class(ClassDecl { name, .. }) => &name.name,
            _ => continue,
        };
        walk(name, item, &mut out);
    }
    out
}

/// A built-in type's `init` as the checker lowers it (`extensions::init_name`): `T$$init`, then
/// `$label` per parameter (`_` for none): `Date$$init$timeIntervalSince1970`.
pub fn init_name<'a>(owner: &str, labels: impl Iterator<Item = Option<&'a str>>) -> String {
    let mut name = bloom_lang::backend::mangle(owner, "init", true);
    for label in labels {
        name.push('$');
        name.push_str(label.unwrap_or("_"));
    }
    name
}

/// A written type's name (`Titled` in `extension Post: Titled`).
pub(crate) fn type_name(t: &TypeExpr) -> Option<String> {
    match &t.kind {
        TypeKind::Named { name, .. } => Some(name.name.clone()),
        _ => None,
    }
}

fn param_info(p: &Param, func: bool) -> ParamInfo {
    let label = match &p.label {
        Some(l) if l.name == "_" => None,
        Some(l) => Some(l.name.clone()),
        None if func => Some(p.name.name.clone()),
        None => None,
    };
    ParamInfo { label, name: p.name.name.clone(), has_default: p.default.is_some() }
}

impl Decls {
    /// Whether `ty` is declared in the file at `path` (its extensions there go in its class).
    pub fn declared_here(&self, ty: &str, path: &Path) -> bool {
        self.declared_in.get(ty).is_some_and(|p| p == path)
    }

    fn collect(&mut self, file: &Ast, path: &Path) {
        // Nested types are declared under their qualified names (`Locale.HourCycle`).
        let nested = nested_items(&file.items);
        let all: Vec<&Item> = file.items.iter().chain(nested.iter()).collect();
        for item in all.iter().copied() {
            if let ItemKind::Struct(StructDecl { name, .. })
            | ItemKind::Enum(EnumDecl { name, .. })
            | ItemKind::Class(ClassDecl { name, .. }) = &item.kind
            {
                self.declared_in.insert(name.name.clone(), path.to_path_buf());
            }
        }
        for item in all.iter().copied() {
            match &item.kind {
                ItemKind::Struct(s) => {
                    let fields = s
                        .fields
                        .iter()
                        .map(|f| ParamInfo {
                            label: Some(f.name.name.clone()),
                            name: f.name.name.clone(),
                            has_default: f.default.is_some(),
                        })
                        .collect();
                    self.structs.insert(s.name.name.clone(), fields);
                    self.declared.insert(s.name.name.clone());
                    if let Some(surface) = &s.surface {
                        self.members(&s.name.name, surface);
                        self.conformances(&s.name.name, &surface.conformances);
                    }
                }
                ItemKind::Enum(e) => {
                    let cases = e
                        .variants
                        .iter()
                        .map(|v| {
                            let names = v
                                .payload
                                .iter()
                                .enumerate()
                                .map(|(i, p)| {
                                    p.name.as_ref().map(|n| n.name.clone()).unwrap_or(format!("_{i}"))
                                })
                                .collect();
                            (v.name.name.clone(), names)
                        })
                        .collect();
                    self.enums.insert(e.name.name.clone(), EnumInfo { cases });
                    self.declared.insert(e.name.name.clone());
                    self.conformances(&e.name.name, &e.conformances);
                }
                ItemKind::Class(c) => {
                    self.declared.insert(c.name.name.clone());
                    self.classes.insert(c.name.name.clone());
                    self.members(&c.name.name, &c.body);
                    self.conformances(&c.name.name, &c.body.conformances);
                }
                ItemKind::Alias(a) if let TypeKind::Composition(parts) = &a.ty.kind => {
                    self.compositions.insert(a.name.name.clone(), parts.clone());
                }
                ItemKind::Protocol(p) => {
                    let names_self = |t: &TypeExpr| format!("{t:?}").contains("name: \"Self\"");
                    if p.requirements.iter().any(|r| match r {
                        Requirement::Property { ty, .. } => names_self(ty),
                        Requirement::Func { decl, .. } => {
                            decl.ret.as_ref().is_some_and(names_self)
                                || decl.params.iter().any(|q| names_self(&q.ty))
                        }
                        Requirement::AssociatedType { .. } => false,
                    }) {
                        self.self_protocols.insert(p.name.name.clone());
                    }
                    let names = p.requirements.iter().map(|r| r.name().name.clone()).collect();
                    self.protocols.insert(p.name.name.clone(), names);
                    self.inherits
                        .insert(p.name.name.clone(), p.inherits.iter().filter_map(type_name).collect());
                }
                ItemKind::Fn(f) => {
                    let params: Vec<ParamInfo> = f.params.iter().map(|p| param_info(p, f.func)).collect();
                    // Two functions of one name with different labels: each by its overload's name.
                    let labels = fn_labels(f);
                    let overloaded = all.iter().any(|other| {
                        matches!(&other.kind, ItemKind::Fn(g) if g.name.name == f.name.name && fn_labels(g) != labels)
                    });
                    if overloaded {
                        self.overloaded.insert(f.name.name.clone());
                        self.funcs.insert(overload_kotlin(&f.name.name, &labels), params);
                    } else {
                        self.funcs.insert(f.name.name.clone(), params);
                    }
                }
                ItemKind::Const(c)
                    if matches!(&c.value.kind, ExprKind::Call(call)
                        if matches!(&call.callee.kind, ExprKind::Name(n) if n == "EnvironmentKey")) =>
                {
                    self.env_keys.insert(c.name.name.clone());
                }
                ItemKind::View(v) => {
                    let props = v.params.iter().flatten().map(|p| param_info(p, false)).collect();
                    self.views.insert(v.name.name.clone(), props);
                }
                ItemKind::Const(c)
                    if !c.mutable
                        && let ExprKind::Name(target) = &c.value.kind =>
                {
                    self.view_aliases.insert(c.name.name.clone(), target.clone());
                }
                ItemKind::Extension(x) => {
                    self.members(&x.name.name, &x.body);
                    self.conformances(&x.name.name, &x.body.conformances);
                    self.extensions
                        .entry(x.name.name.clone())
                        .or_default()
                        .push((path.to_path_buf(), x.body.clone()));
                }
                _ => {}
            }
        }
    }

    /// The lowered tree's top-level `T$$m` items: every static member, written or derived.
    fn collect_statics(&mut self, lowered: &Ast) {
        for item in &lowered.items {
            match &item.kind {
                ItemKind::Fn(f) if f.name.name.contains("$$get$") => {
                    self.static_getters.insert(f.name.name.clone());
                }
                ItemKind::Fn(f) if f.name.name.contains("$$") => {
                    self.static_fns.insert(f.name.name.clone());
                    if let Some((owner, member, _)) = bloom_lang::backend::demangle(&f.name.name)
                        && is_synthetic(f.span)
                    {
                        // A derived member's labels, for its call sites (`Post.decode(v, at)`).
                        let params = f.params.iter().map(|p| param_info(p, f.func)).collect();
                        self.methods.entry((owner.to_string(), member.to_string())).or_insert(params);
                    }
                }
                ItemKind::Const(c) if c.name.name.contains("$$") => {
                    self.static_lets.insert(c.name.name.clone());
                }
                _ => {}
            }
        }
    }

    fn conformances(&mut self, ty: &str, written: &[TypeExpr]) {
        let list = self.conforms.entry(ty.to_string()).or_default();
        for name in written.iter().filter_map(type_name) {
            if !list.contains(&name) {
                list.push(name);
            }
        }
    }

    /// Folds each protocol's inherited requirements into it.
    fn resolve(&mut self) {
        // A view alias is one whose constant names a view; its calls take the view's props.
        let views = &self.views;
        self.view_aliases.retain(|_, target| views.contains_key(target));
        for (alias, target) in &self.view_aliases {
            if let Some(props) = self.views.get(target).cloned() {
                self.views.insert(alias.clone(), props);
            }
        }
        let names: Vec<String> = self.protocols.keys().cloned().collect();
        for name in names {
            let mut seen = BTreeSet::new();
            let mut stack = vec![name.clone()];
            let mut all = Vec::new();
            while let Some(p) = stack.pop() {
                if !seen.insert(p.clone()) {
                    continue;
                }
                all.extend(self.protocols.get(&p).cloned().unwrap_or_default());
                stack.extend(self.inherits.get(&p).cloned().unwrap_or_default());
            }
            self.protocols.insert(name, all);
        }
    }

    /// Whether `member` of `ty` implements a requirement of one of its protocols.
    pub fn is_requirement(&self, ty: &str, member: &str) -> bool {
        self.conforms.get(ty).into_iter().flatten().any(|p| {
            self.protocols.get(p).is_some_and(|r| r.iter().any(|n| n == member))
                || (p == "Identifiable" && member == "id")
        })
    }

    fn members(&mut self, ty: &str, body: &TypeBody) {
        for m in &body.members {
            match &m.kind {
                TypeMemberKind::Func(f) => {
                    let params = f.params.iter().map(|p| param_info(p, f.func)).collect();
                    self.methods.insert((ty.to_string(), f.name.name.clone()), params);
                }
                TypeMemberKind::Computed { name, .. } => {
                    self.computed.insert((ty.to_string(), name.name.clone()), ());
                }
                _ => {}
            }
        }
    }
}

/// `name: "Mention"` from `Package.bloom`, without evaluating it.
fn package_name(manifest: &str) -> Option<String> {
    let at = manifest.find("name:")?;
    let rest = &manifest[at + 5..];
    let open = rest.find('"')?;
    let close = rest[open + 1..].find('"')?;
    Some(rest[open + 1..open + 1 + close].to_string())
}

/// Reads, parses and checks the package at `dir`. Check errors are problems: a backend
/// never sees a program the main compiler rejects.
pub fn load(dir: &Path) -> Result<Program, Vec<Problem>> {
    load_with_std(dir, &[])
}

/// [`load`], with the standard library's modules `std` (`"JSON"`, `"Core"`) as the module
/// `Bloom`, which the Kotlin backend emits into `so.oxy.bloom.std`: the written-in-Bloom parts
/// of the standard library compile through the backend, and only their `extern`s are Kotlin.
pub fn load_with_std(dir: &Path, std: &[&str]) -> Result<Program, Vec<Problem>> {
    load_modules(dir, std, None)
}

/// The standard library modules a module's Bloom code calls into: `JSON`'s coders read `URL`s
/// and `Date`s (`Time`). `--std JSON` brings them.
const STD_DEPENDS: &[(&str, &[&str])] = &[
    ("JSON", &["Core", "URL", "Time"]),
    ("URL", &["Core"]),
    ("Time", &["Core", "Localization"]),
    ("Localization", &["Core"]),
];

/// `std` and the standard library modules they depend on, in a stable order.
fn std_closure(std: &[&str]) -> Vec<String> {
    let mut out: BTreeSet<String> = BTreeSet::new();
    let mut stack: Vec<&str> = std.to_vec();
    while let Some(m) = stack.pop() {
        if out.insert(m.to_string()) {
            stack.extend(STD_DEPENDS.iter().filter(|(n, _)| *n == m).flat_map(|(_, d)| d.iter().copied()));
        }
    }
    out.into_iter().collect()
}

/// The modules `only` names and every package module they import, transitively (`import Feed`).
fn module_closure(sets: &[(String, Vec<PathBuf>, bool)], only: &[String]) -> BTreeSet<String> {
    let mut keep: BTreeSet<String> = BTreeSet::new();
    let mut stack: Vec<String> = only.to_vec();
    while let Some(name) = stack.pop() {
        if !keep.insert(name.clone()) {
            continue;
        }
        let Some((_, paths, _)) = sets.iter().find(|(n, _, _)| *n == name) else { continue };
        for path in paths {
            let Ok(source) = std::fs::read_to_string(path) else { continue };
            let (ast, _, _) = bloom_lang::parse(&source, &path.to_string_lossy());
            for import in &ast.imports {
                if sets.iter().any(|(n, _, std)| !std && *n == import.source) {
                    stack.push(import.source.clone());
                }
            }
        }
    }
    keep
}

/// [`load_with_std`], with only the modules `only` names and the package modules they import
/// (`--module FeedIsland`): the others are neither checked nor emitted, so an island compiles
/// while the rest of the app is TypeScript the native backend cannot read.
pub fn load_modules(dir: &Path, std: &[&str], only: Option<&[String]>) -> Result<Program, Vec<Problem>> {
    load_inner(dir, std, only, None)
}

/// [`load_modules`] for a patchable store build: the program, plus the module [`natives::MODULE`]
/// of Bloom wrappers over the std natives its ABI record lists (each wrapper the checker refuses is
/// dropped, and its native stays unbound).
pub fn load_patchable(dir: &Path, std: &[&str], only: Option<&[String]>) -> Result<Program, Vec<Problem>> {
    let abs = std::fs::canonicalize(dir).unwrap_or_else(|_| dir.to_path_buf());
    let Ok(ir) = bloom_ir::program::load(&abs, bloom_lang::Platform::Android) else {
        return load_modules(dir, std, only).map(|mut p| {
            p.patchable = true;
            p
        });
    };
    let lowered = bloom_ir::lower::lower(&ir);
    let abi = bloom_ir::abi::record(&ir, &lowered);
    let natives: std::collections::BTreeMap<String, Vec<String>> = abi
        .natives
        .iter()
        .filter(|(k, n)| n.kind == "std" && !k.is_empty() && !n.typed.is_empty())
        .map(|(k, n)| (k.clone(), n.typed.iter().cloned().collect()))
        .collect();
    let mut modules: Vec<String> = std::fs::read_dir(abs.join("Sources"))
        .into_iter()
        .flatten()
        .filter_map(|e| e.ok().map(|e| e.path()))
        .filter(|p| p.is_dir())
        .filter_map(|p| p.file_name().map(|n| n.to_string_lossy().into_owned()))
        .collect();
    modules.sort();
    // Checked as a file of the app's target (else the first module's): the checker reads the
    // standard library through a file's target.
    let manifest = std::fs::read_to_string(abs.join("Package.bloom")).unwrap_or_default();
    let Some(target) =
        modules.iter().find(|m| manifest.contains(&format!(".app(\"{m}\""))).or_else(|| modules.first())
    else {
        return load_modules(dir, std, only);
    };
    let path = abs.join("Sources").join(target).join(format!("{}.bloom", natives::MODULE));
    // Other modules' types, which the wrappers' file may not name (internal), are type parameters.
    let app_types: BTreeSet<String> = abi
        .types
        .keys()
        .filter_map(|t| t.split_once('.'))
        .filter(|(m, _)| m != target)
        .map(|(_, n)| n.to_string())
        .collect();
    let options = bloom_lang::Options {
        root: Some(abs.clone()),
        platform: Some(bloom_lang::Platform::Android),
        ..Default::default()
    };
    // Until the file checks: a wrapper that throws gets `try`, one that does not check is left out.
    let mut fixes: std::collections::BTreeMap<String, natives::Fix> = std::collections::BTreeMap::new();
    let std_sources: Vec<String> = bloom_lang::stdlib::ensure(&abs)
        .iter()
        .filter(|p| p.extension().is_some_and(|x| x == "bloom"))
        .filter_map(|p| std::fs::read_to_string(p).ok())
        .collect();
    let foreign = natives::foreign_aliases(&std_sources);
    let mut w = natives::wrappers(&natives, &app_types, &foreign, &fixes, vm::bound_by_hand);
    // Each native's wrappers at the first attempt: one per call-site signature.
    let mut attempted: BTreeMap<String, usize> = BTreeMap::new();
    for (native, _) in w.lines.iter().flatten() {
        *attempted.entry(native.clone()).or_default() += 1;
    }
    for _ in 0..12 {
        if w.lines.iter().all(Option::is_none) {
            break;
        }
        let checked = bloom_lang::backend::checked(&w.source, &path.to_string_lossy(), &options);
        if checked.diagnostics.is_empty() {
            break;
        }
        let debug = std::env::var_os("BLOOM_NATIVE_WRAPPERS").is_some();
        let earlier = fixes.clone();
        for d in &checked.diagnostics {
            let line = line_col(&w.source, d.span.start).0 - 1;
            if debug {
                eprintln!("{}\n  {}", w.source.lines().nth(line).unwrap_or(""), d.rendered);
            }
            match w.lines.get(line) {
                // The wrapper's next attempt (once per round, however many diagnostics it has).
                Some(Some((_, name))) => {
                    fixes.insert(name.clone(), earlier.get(name).copied().unwrap_or(0) + 1);
                }
                // A diagnostic outside a wrapper (its import): no wrappers.
                _ => {
                    for (_, name) in w.lines.iter().flatten() {
                        fixes.insert(name.clone(), natives::DROP);
                    }
                }
            }
        }
        w = natives::wrappers(&natives, &app_types, &foreign, &fixes, vm::bound_by_hand);
    }
    if w.lines.iter().all(Option::is_none) {
        return load_modules(dir, std, only).map(|mut p| {
            p.patchable = true;
            p
        });
    }
    let mut program = load_inner(dir, std, only, Some((path, w.source.clone())))?;
    program.patchable = true;
    let mut by_native: Vec<(String, Vec<String>)> = Vec::new();
    for (native, name) in w.lines.into_iter().flatten() {
        let sym = format!("{}.{name}", natives::MODULE);
        match by_native.iter_mut().find(|(n, _)| *n == native) {
            Some((_, v)) => v.push(sym),
            None => by_native.push((native, vec![sym])),
        }
    }
    // A native whose call sites lost a wrapper stays unbound: the survivors' Kotlin would take the
    // other call sites' values (`[Priority].sorted()` through `[SemVersion]`'s comparator).
    by_native.retain(|(native, v)| attempted.get(native).copied().unwrap_or(0) == v.len());
    program.vm_natives = by_native;
    Ok(program)
}

fn load_inner(
    dir: &Path,
    std: &[&str],
    only: Option<&[String]>,
    extra: Option<(PathBuf, String)>,
) -> Result<Program, Vec<Problem>> {
    // Absolute: the checker resolves the standard library's own imports (`./URL.bloom`) from
    // each file's path, which a relative package path breaks.
    let dir = &std::fs::canonicalize(dir).unwrap_or_else(|_| dir.to_path_buf());
    let manifest_path = dir.join("Package.bloom");
    let manifest = std::fs::read_to_string(&manifest_path).map_err(|e| {
        vec![Problem { file: manifest_path.clone(), span: Span::default(), message: e.to_string() }]
    })?;
    let name = package_name(&manifest).unwrap_or_else(|| "App".into());
    let sources = dir.join("Sources");
    let mut module_dirs: Vec<PathBuf> = std::fs::read_dir(&sources)
        .map_err(|e| vec![Problem { file: sources.clone(), span: Span::default(), message: e.to_string() }])?
        .filter_map(|e| e.ok().map(|e| e.path()))
        .filter(|p| p.is_dir())
        .collect();
    module_dirs.sort();
    // The build is Android's (the kotlin-compose target): `#if os(Android)` holds, `#if os(web)` and
    // `#if os(iOS)` do not (#1152's compile conditions).
    let options = bloom_lang::Options {
        root: Some(dir.to_path_buf()),
        platform: Some(bloom_lang::Platform::Android),
        ..Default::default()
    };
    let mut problems = Vec::new();
    let mut modules = Vec::new();
    let mut decls = Decls::default();
    let mut sets: Vec<(String, Vec<PathBuf>, bool)> = Vec::new();
    for module_dir in module_dirs {
        let module_name = module_dir.file_name().unwrap_or_default().to_string_lossy().into_owned();
        let mut paths: Vec<PathBuf> = std::fs::read_dir(&module_dir)
            .into_iter()
            .flatten()
            .filter_map(|e| e.ok().map(|e| e.path()))
            .filter(|p| p.extension().is_some_and(|x| x == "bloom"))
            .collect();
        paths.sort();
        sets.push((module_name, paths, false));
    }
    if let Some((path, _)) = &extra {
        sets.push((natives::MODULE.to_string(), vec![path.clone()], false));
    }
    if !std.is_empty() {
        let std = std_closure(std);
        let std: Vec<&str> = std.iter().map(String::as_str).collect();
        let files = bloom_lang::stdlib::ensure(dir);
        let chosen = files
            .into_iter()
            .filter(|p| std.iter().any(|n| p.file_stem().is_some_and(|s| s == *n)))
            .collect();
        sets.push((bloom_lang::stdlib::MODULE.to_string(), chosen, true));
    }
    if let Some(only) = only {
        let missing: Vec<&String> = only.iter().filter(|m| !sets.iter().any(|(n, _, _)| n == *m)).collect();
        if !missing.is_empty() {
            return Err(missing
                .into_iter()
                .map(|m| Problem {
                    file: sources.clone(),
                    span: Span::default(),
                    message: format!("no module `{m}` in Sources/"),
                })
                .collect());
        }
        let keep = module_closure(&sets, only);
        sets.retain(|(n, _, is_std)| *is_std || keep.contains(n));
    }
    for (module_name, paths, is_std) in sets {
        let mut files = Vec::new();
        for path in paths {
            let virtual_source = extra.as_ref().filter(|(p, _)| *p == path).map(|(_, s)| Ok(s.clone()));
            let source = match virtual_source.unwrap_or_else(|| std::fs::read_to_string(&path)) {
                Ok(s) => s,
                Err(e) => {
                    problems.push(Problem { file: path, span: Span::default(), message: e.to_string() });
                    continue;
                }
            };
            let shown = path.to_string_lossy().into_owned();
            let checked = bloom_lang::backend::checked(&source, &shown, &options);
            for d in &checked.diagnostics {
                problems.push(Problem { file: path.clone(), span: d.span, message: d.rendered.clone() });
            }
            // The parser's tree under the checker's compile conditions (`#if os(Android)`'s
            // branches), so the backend emits the branches the checker checked.
            let (mut ast, _, syntax) = {
                let _conditions = bloom_lang::conditions::enter(bloom_lang::conditions::Conditions {
                    platform: options.platform,
                    debug: Some(options.debug.unwrap_or(options.dev)),
                });
                bloom_lang::parse(&source, &shown)
            };
            // Property wrappers are lowered before checking: the same nodes here, so the
            // backend emits the storage and the computed property the checker typed.
            bloom_lang::backend::lower_wrappers(&mut ast);
            for d in &syntax {
                problems.push(Problem { file: path.clone(), span: d.span, message: d.rendered.clone() });
            }
            decls.collect(&ast, &path);
            decls.collect_statics(&checked.lowered);
            let types = checked.result.types(&source).into_iter().collect();
            files.push(SourceFile {
                path,
                source,
                ast,
                types,
                checked: checked.result,
                lowered: checked.lowered,
            });
        }
        modules.push(Module { name: module_name, files, std: is_std });
    }
    decls.resolve();
    let islands = only.map(<[String]>::to_vec).unwrap_or_default();
    if problems.is_empty() {
        Ok(Program {
            name,
            modules,
            decls,
            islands,
            root: dir.to_path_buf(),
            patchable: false,
            vm_natives: Vec::new(),
        })
    } else {
        Err(problems)
    }
}

/// One emitted file: its path relative to the output root, and its text.
#[derive(Debug, Clone)]
pub struct Emitted {
    pub path: PathBuf,
    pub text: String,
}

/// Emits `program` for `target`: the generated sources, or the constructs it does not cover.
pub fn emit(program: &Program, target: Target) -> Result<Vec<Emitted>, Vec<Problem>> {
    match target {
        Target::KotlinCompose => kotlin::emit(program),
        Target::SwiftUI => swift::emit(program),
    }
}

/// Kotlin's and Swift's keywords a Bloom name may collide with.
pub(crate) fn escape(name: &str, keywords: &[&str]) -> String {
    if keywords.contains(&name) { format!("`{name}`") } else { name.to_string() }
}

/// `image` → `Image`: a payload case's class name.
pub(crate) fn upper_first(name: &str) -> String {
    let mut chars = name.chars();
    match chars.next() {
        Some(c) => c.to_uppercase().collect::<String>() + chars.as_str(),
        None => String::new(),
    }
}
