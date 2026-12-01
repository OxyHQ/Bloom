//! The ABI record of a store build (`bloom abi`, docs/bloom-ir.mdx, "The ABI record").
//!
//! Emitted with each store build and kept with its artifacts, it is exactly what the device has:
//! every `.bloom` function, view and constant of the app's modules (its signature, its body's
//! hash, how hot it runs, what it calls), every type's layout, every native the build's code
//! reaches, and the app's capabilities (permissions, URL schemes, native modules). A patch is
//! compiled against it ([`crate::patch`]), and its VM binds a module against the same tables.
//! Its `id` is the SHA-256 of its canonical JSON without the `id`: the store build ID a patch's
//! manifest names.

use std::collections::{BTreeMap, BTreeSet};

use bloom_lang::ast::*;
use bloom_lang::backend::{CheckResult, Def, DefKind, display};

use crate::ir::{ImportKind, MAJOR, MINOR, Module};
use crate::json::{self, Value};
use crate::lower::{self, Heat, Lowered, UnitKind};
use crate::program::{Program, platform_name};

/// The format's version.
pub const FORMAT: i64 = 1;

/// A type's layout as the ABI records it and a module's `TypeRef` hashes it: its fields (name,
/// type, `var`) in declaration order, or its cases and their payloads.
pub fn layout_text(def: &Def, checked: &CheckResult) -> String {
    let ty = |t| display(t, checked);
    match &def.kind {
        DefKind::Struct(fields) => {
            let word = match &def.class {
                Some(c) if c.observable => "observable class",
                Some(_) => "class",
                None => "struct",
            };
            let fs: Vec<String> = fields
                .iter()
                .map(|f| format!("{} {}: {}", if f.mutable { "var" } else { "let" }, f.name, ty(&f.ty)))
                .collect();
            format!("{word} {} {{ {} }}", def.name, fs.join("; "))
        }
        DefKind::Enum(variants) => {
            let cs: Vec<String> = variants
                .iter()
                .map(|v| {
                    if v.payload.is_empty() {
                        v.name.clone()
                    } else {
                        let ps: Vec<String> = v
                            .payload
                            .iter()
                            .map(|(n, t)| match n {
                                Some(n) => format!("{n}: {}", ty(t)),
                                None => ty(t),
                            })
                            .collect();
                        format!("{}({})", v.name, ps.join(", "))
                    }
                })
                .collect();
            format!("enum {} {{ {} }}", def.name, cs.join("; "))
        }
        DefKind::Protocol(reqs) => {
            let rs: Vec<String> = reqs.iter().map(|r| format!("{}: {}", r.name, ty(&r.ty))).collect();
            format!("protocol {} {{ {} }}", def.name, rs.join("; "))
        }
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct FnEntry {
    pub module: String,
    pub kind: UnitKind,
    pub sig: String,
    pub body: String,
    /// Whether the IR covers it (a patch may replace it).
    pub ir: bool,
    pub heat: Heat,
    pub calls: BTreeSet<String>,
    pub natives: BTreeSet<String>,
    pub types: BTreeSet<String>,
    pub globals: BTreeSet<String>,
    pub views: BTreeSet<String>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct TypeEntry {
    pub module: String,
    pub layout: String,
}

#[derive(Debug, Clone, PartialEq)]
pub struct ViewEntry {
    pub module: String,
    pub sig: String,
    /// Its `@State`s and the AOT entry's other hoisted `remember`s, in slot order: each one's
    /// name, type and initializer. A change is a new slot layout: a cold start.
    pub states: Vec<String>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct NativeEntry {
    /// `std`, `ui` or `native` (an `extern native` module of the app's).
    pub kind: String,
    /// `arity n` as the build's code calls it; an `extern native`'s declared signature.
    pub sig: String,
    /// A standard library native's signatures as the checker typed the build's call sites
    /// (`([Post], (Post) -> Bool) -> Int?`): what a VM's adapters are generated from or checked
    /// against. Informational: compatibility is the symbol and its arity.
    pub typed: BTreeSet<String>,
}

#[derive(Debug, Clone, Default, PartialEq)]
pub struct Capabilities {
    pub app_id: String,
    pub permissions: BTreeSet<String>,
    pub schemes: BTreeSet<String>,
    /// The app's `.native` targets and `extern native` modules.
    pub native_modules: BTreeSet<String>,
    /// `.bindings` targets' npm packages and the stopgaps the build links.
    pub linked: BTreeSet<String>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Abi {
    /// The store build ID: the SHA-256 of the record without it.
    pub id: String,
    pub app: String,
    pub platform: String,
    pub version: String,
    pub build: u32,
    pub compiler: String,
    pub ir: (u16, u16),
    pub functions: BTreeMap<String, FnEntry>,
    pub types: BTreeMap<String, TypeEntry>,
    pub views: BTreeMap<String, ViewEntry>,
    pub globals: BTreeMap<String, String>,
    pub natives: BTreeMap<String, NativeEntry>,
    pub capabilities: Capabilities,
}

/// The compiler that wrote a record, `bloomc <version> ir <major.minor>`: a patch is compiled by
/// its store build's compiler (the language compiler package's version).
pub fn compiler() -> String {
    let manifest = include_str!("../../../package.json");
    let version = json::parse(manifest)
        .ok()
        .and_then(|v| v.str("version").map(str::to_string))
        .unwrap_or_else(|| "?".into());
    format!("bloomc {version} ir {MAJOR}.{MINOR}")
}

/// The ABI of `program`, lowered as `lowered`.
pub fn record(program: &Program, lowered: &Lowered) -> Abi {
    let mut functions = BTreeMap::new();
    for u in &lowered.units {
        let uses = u.uses(&lowered.natives);
        functions.insert(
            u.symbol.clone(),
            FnEntry {
                module: u.module.clone(),
                kind: u.kind,
                sig: u.sig.clone(),
                body: u.body.clone(),
                ir: u.ir.is_ok(),
                heat: u.heat,
                calls: uses.functions,
                natives: uses.natives.keys().cloned().collect(),
                types: uses.types,
                globals: uses.globals,
                views: uses.views,
            },
        );
    }
    propagate_heat(&mut functions, lowered);
    for s in crate::startup::loops(program) {
        if let Some(f) = functions.get_mut(&s) {
            f.heat = f.heat.max(Heat::Startup);
        }
    }
    let mut types = BTreeMap::new();
    let mut views = BTreeMap::new();
    let mut globals = BTreeMap::new();
    let mut native_modules = BTreeSet::new();
    let mut natives: BTreeMap<String, NativeEntry> = lowered
        .natives
        .iter()
        .map(|(s, sig)| {
            let kind = s.split('.').next().unwrap_or("std").to_string();
            (
                s.clone(),
                NativeEntry {
                    kind,
                    sig: sig.clone(),
                    typed: lowered.typed.get(s).cloned().unwrap_or_default(),
                },
            )
        })
        .collect();
    // BloomUI is never patched, and its runtime dispatches every node and modifier of the
    // language spec it was built from: all of them are on the device.
    for (name, _) in bloom_language_compiler::spec::SIGNATURES {
        natives.entry(format!("ui.node.{name}")).or_insert(NativeEntry {
            kind: "ui".into(),
            sig: "catalog".into(),
            typed: BTreeSet::new(),
        });
    }
    for (name, _) in bloom_language_compiler::spec::MODIFIERS {
        natives.entry(format!("ui.mod.{name}")).or_insert(NativeEntry {
            kind: "ui".into(),
            sig: "catalog".into(),
            typed: BTreeSet::new(),
        });
    }
    for name in UI_FORMS {
        natives.entry(format!("ui.node.{name}")).or_insert(NativeEntry {
            kind: "ui".into(),
            sig: "catalog".into(),
            typed: BTreeSet::new(),
        });
    }
    for name in UI_RUNTIME {
        natives.entry((*name).to_string()).or_insert(NativeEntry {
            kind: "ui".into(),
            sig: "runtime".into(),
            typed: BTreeSet::new(),
        });
    }
    for m in &program.modules {
        for f in &m.files {
            for item in &f.lowered.items {
                match &item.kind {
                    ItemKind::Struct(StructDecl { name, .. })
                    | ItemKind::Enum(EnumDecl { name, .. })
                    | ItemKind::Class(ClassDecl { name, .. })
                    | ItemKind::Protocol(ProtocolDecl { name, .. })
                        if !m.native =>
                    {
                        if let Some(def) =
                            f.checked.defs.iter().find(|d| {
                                d.name == name.name && d.origin == bloom_lang::backend::Origin::Local
                            })
                        {
                            types.insert(
                                lower::symbol(&m.name, &name.name),
                                TypeEntry { module: m.name.clone(), layout: layout_text(def, &f.checked) },
                            );
                        }
                    }
                    ItemKind::View(v) if !m.native => {
                        let index =
                            f.lowered.items.iter().position(|i| std::ptr::eq(i, item)).unwrap_or(usize::MAX);
                        views.insert(
                            lower::symbol(&m.name, &v.name.name),
                            ViewEntry {
                                module: m.name.clone(),
                                sig: lower::view_sig(v),
                                states: view_states(f, v, index),
                            },
                        );
                    }
                    ItemKind::Const(c) if !m.native => {
                        globals.insert(
                            lower::symbol(&m.name, &c.name.name),
                            format!(
                                "{} {}",
                                if c.mutable { "var" } else { "let" },
                                c.ty.as_ref().map_or("_".into(), lower::type_text)
                            ),
                        );
                    }
                    ItemKind::Fn(fd) if m.native => {
                        native_modules.insert(m.name.clone());
                        natives.insert(
                            format!("native.{}.{}", m.name, fd.name.name),
                            NativeEntry {
                                kind: "native".into(),
                                sig: lower::fn_sig(fd),
                                typed: BTreeSet::new(),
                            },
                        );
                    }
                    ItemKind::Extern(x) if x.native => {
                        native_modules.insert(x.package.name.clone());
                        for inner in &x.items {
                            if let ItemKind::Fn(fd) = &inner.kind {
                                natives.insert(
                                    format!("native.{}.{}", x.package.name, fd.name.name),
                                    NativeEntry {
                                        kind: "native".into(),
                                        sig: lower::fn_sig(fd),
                                        typed: BTreeSet::new(),
                                    },
                                );
                            }
                        }
                    }
                    _ => {}
                }
            }
        }
    }
    let manifest = &program.manifest;
    for t in &manifest.targets {
        if matches!(t.kind, bloom_lang::package::TargetKind::Native { .. }) {
            native_modules.insert(t.name.clone());
        }
    }
    let mut linked: BTreeSet<String> = manifest
        .targets
        .iter()
        .filter_map(|t| match &t.kind {
            bloom_lang::package::TargetKind::Bindings { npm } => Some(format!("npm:{npm}")),
            _ => None,
        })
        .collect();
    linked.extend(manifest.stopgaps.iter().map(|s| format!("expo:{}", s.name)));
    let settings = &manifest.app;
    let capabilities = Capabilities {
        app_id: settings.id.clone().unwrap_or_else(|| format!("so.bloom.{}", manifest.name.to_lowercase())),
        permissions: settings
            .permissions
            .iter()
            .flat_map(|p| permission_names(p, program.platform))
            .collect(),
        schemes: if settings.schemes.is_empty() {
            BTreeSet::from([manifest.name.to_lowercase()])
        } else {
            settings.schemes.iter().cloned().collect()
        },
        native_modules,
        linked,
    };
    let mut abi = Abi {
        id: String::new(),
        app: capabilities.app_id.clone(),
        platform: platform_name(program.platform).to_string(),
        version: settings.version.clone().unwrap_or_else(|| "1.0.0".into()),
        build: settings.build.unwrap_or(1),
        compiler: compiler(),
        ir: (MAJOR, MINOR),
        functions,
        types,
        views,
        globals,
        natives,
        capabilities,
    };
    abi.id = abi.compute_id();
    abi
}

/// BloomUI's SwiftUI forms (`List`, `ForEach`, …), drawn as written by the native runtimes.
pub const UI_FORMS: &[&str] =
    &["List", "ForEach", "Label", "Toggle", "Button", "VStack", "HStack", "Text", "ProgressView"];

/// The runtime's own UI entries a body reaches besides nodes and modifiers (each of
/// `ui.component.*`, its icons, and `ui.env.*`, its environment values, are the runtime's too).
pub const UI_RUNTIME: &[&str] =
    &["ui.modified(_:_:)", "ui.navigate(_:)", "ui.EnvironmentKey.init(_:default:)", "ui.task", "ui.onChange"];

/// The standard library natives a store build's VM binds by hand, over erased values: it calls
/// them at any signature. Every other one it binds per signature the store build's code calls it
/// with (the record's `typed`), through a Bloom wrapper for each, told apart by its arguments at run
/// time; at a signature the store build never called, it would pick none (a trap) or another
/// signature's. So the patch compiler refuses such a call (P012), unless the native is here.
/// The Kotlin VM's hand-written adapters are exactly this list (`bloom_native`'s `vm.rs`, which
/// binds nothing else by hand); the Swift VM has none yet.
pub fn vm_any_signature(platform: &str, native: &str) -> bool {
    platform == "android" && KOTLIN_VM_BY_HAND.contains(&native)
}

/// The Kotlin VM's hand-written std adapters ([`vm_any_signature`]).
pub const KOTLIN_VM_BY_HAND: &[&str] = &[
    "std.String.count",
    "std.Array.count",
    "std.Dictionary.count",
    "std.Array.isEmpty",
    "std.Dictionary.isEmpty",
    "std.String.isEmpty",
    "std.Array.append$mutating(_:)",
    "std.Array.appendContentsOf$mutating(contentsOf:)",
    "std.Array.insert$mutating(_:at:)",
    "std.Array.removeAll$mutating()",
    "std.Array.removeAllWhere$mutating(_:)",
    "std.Array.removeLastN$mutating(_:)",
    "std.Array.removeFirstN$mutating(_:)",
    "std.Array.reverse$mutating()",
    "std.Array.swapAt$mutating(_:_:)",
    "std.Array.sortBy$mutating(_:)",
    "std.Array.sort$mutating()",
    "std.Array.popLast$mutating()",
    "std.Array.removeAt$mutating(at:)",
    "std.Array.removeFirst$mutating()",
    "std.Array.removeLast$mutating()",
    "std.Dictionary.removeValue$mutating(forKey:)",
    "std.Dictionary.updateValue$mutating(_:forKey:)",
    "std.Dictionary.removeAll$mutating()",
    "std.Array.reduceInto(into:_:)",
    "std.Dictionary.replacing(_:forKey:)",
    "std.Dictionary.subscript(_:)",
    "std.Array.subscript(_:)",
    "std.Array.replacing(_:at:)",
    "std.Array.joined(_:_:)",
    "std.Array.init(repeating:count:)",
    "std.KeyPath.init(path:get:)",
    "std.WritableKeyPath.init(path:get:set:)",
    "std.Range.contains(_:)",
    "std.Range.init(_:_:closed:)",
    "std.Range.partial",
    "std.Sequence.elements",
    "std.Set.init(_:)",
    "std.Set.insert$mutating(_:)",
    "std.Set.remove$mutating(_:)",
    "std.Comparable.lessThan(_:_:)",
];

/// What a module's code draws that the store build's VM cannot draw yet: each node, modifier and
/// hook native its view driver does not perform, and each embedded view (`VIEW`) or environment read
/// (`ENV`), once. The Kotlin VM's driver performs exactly [`KOTLIN_VM_NODES`] and
/// [`KOTLIN_VM_MODIFIERS`] (`ViewDriver.kt`, which #1193's test keeps equal to these); the Swift VM
/// draws nothing yet. The patch compiler refuses such a body (P043) until the drivers' dispatch is
/// generated from the language spec.
pub fn vm_cannot_draw(platform: &str, m: &Module) -> Vec<String> {
    use crate::ir::op;
    let android = platform == "android";
    let mut out: Vec<String> = Vec::new();
    let mut add = |s: String| {
        if !out.contains(&s) {
            out.push(s);
        }
    };
    let native = |i: u32| m.imports.get(i as usize).map_or("?", |imp| m.string(imp.symbol)).to_string();
    for f in &m.functions {
        for i in &f.code {
            match i.op {
                op::NODE => {
                    let s = native(i.args[2]);
                    if !(android && KOTLIN_VM_NODES.contains(&s.as_str())) {
                        add(format!("the node `{s}`"));
                    }
                }
                op::MOD => {
                    let s = native(i.args[3]);
                    if !(android && KOTLIN_VM_MODIFIERS.contains(&s.as_str())) {
                        add(format!("the modifier `{s}`"));
                    }
                }
                op::HOOK => add(format!("the hook `{}`", native(i.args[2]))),
                op::VIEW => add("an embedded view".into()),
                op::ENV => add("an environment value".into()),
                _ => {}
            }
        }
    }
    out
}

/// The nodes the Kotlin VM's view driver draws ([`vm_cannot_draw`]).
pub const KOTLIN_VM_NODES: &[&str] = &[
    "ui.node.Text(_:)",
    "ui.node.Spacer()",
    "ui.node.HStack(_:)",
    "ui.node.VStack(_:)",
    "ui.node.VStack(spacing:_:)",
];

/// The modifiers the Kotlin VM's view driver applies ([`vm_cannot_draw`]).
pub const KOTLIN_VM_MODIFIERS: &[&str] = &["ui.mod.padding(_:)", "ui.mod.spacing(_:)"];

/// Whether the store build has the UI native `name`: a node or modifier of its catalog by name
/// (any of its parameters), one of its icons or environment values.
pub fn has_ui(store: &Abi, name: &str) -> bool {
    let base = name.split('(').next().unwrap_or(name);
    name.starts_with("ui.component.")
        || name.starts_with("ui.env.")
        || name.starts_with("ui.Toast.")
        || store.natives.keys().any(|k| k.split('(').next() == Some(base))
}

/// A permission as the platform names it.
fn permission_names(p: &bloom_lang::package::Permission, platform: bloom_lang::Platform) -> Vec<String> {
    match platform {
        bloom_lang::Platform::Android => p.android(),
        _ => vec![format!("{p:?}").to_lowercase()],
    }
}

/// A view's state slots: each `@State`'s (`@state`'s) name, type and initializer's text.
fn view_states(f: &crate::program::SourceFile, v: &ViewDecl, item: usize) -> Vec<String> {
    let text = |e: &Expr| -> String {
        if e.span.start >= 0xF000_0000 {
            crate::sha256::hex_digest(format!("{:?}", e.kind).as_bytes())
        } else {
            crate::sha256::hex_digest(
                f.source.get(e.span.start as usize..e.span.end as usize).unwrap_or("").as_bytes(),
            )
        }
    };
    let members = f.checked.views.get(&item).map(|i| i.members.clone()).unwrap_or_default();
    let mut out = Vec::new();
    for (mi, m) in v.members.iter().enumerate() {
        match m {
            // A state the lowering added (`.refreshable`'s) is no slot of the view's entry.
            Member::State(s) if s.name.name.starts_with("__") => {}
            Member::State(s) => {
                let ty = s.ty.as_ref().map_or("_".into(), lower::type_text);
                out.push(format!("@{} {}: {} = {}", s.attr.word(), s.name.name, ty, text(&s.value)));
            }
            // A hook member (`@Query`, `let x = useX()`) keeps its slots above the body too.
            Member::Let(l)
                if members.get(mi).is_some_and(|ls| {
                    ls.iter().any(|x| {
                        matches!(
                            f.checked.locals.get(*x).map(|l| &l.kind),
                            Some(bloom_lang::backend::LocalKind::Hook)
                        )
                    })
                }) =>
            {
                let name = match &l.pattern.kind {
                    PatternKind::Bind(n) => n.name.clone(),
                    _ => format!("#{mi}"),
                };
                out.push(format!("hook {name} = {}", text(&l.value)));
            }
            _ => {}
        }
    }
    // `.task` and `Task {}` keep a coroutine scope above the body: its presence is a slot.
    let body = f.source.get(v.body.span.start as usize..v.body.span.end as usize).unwrap_or("");
    if body.contains(".task") || body.contains("Task {") {
        out.push("scope".into());
    }
    out
}

/// A function's heat is at least each caller's: a view's body renders everything it calls; a
/// row's closure makes what it calls row-hot; a gesture's, frame-hot.
fn propagate_heat(functions: &mut BTreeMap<String, FnEntry>, lowered: &Lowered) {
    for u in &lowered.units {
        for (callee, heat) in &u.hot_calls {
            let callee = view_body(callee, functions);
            if let Some(f) = functions.get_mut(&callee) {
                f.heat = f.heat.max(*heat);
            }
        }
    }
    loop {
        let mut changed = false;
        let edges: Vec<(String, Heat)> = functions
            .values()
            .flat_map(|f| {
                let h = f.heat;
                f.calls.iter().chain(f.views.iter()).map(move |c| (c.clone(), h))
            })
            .collect();
        for (callee, heat) in edges {
            let callee = view_body(&callee, functions);
            if let Some(f) = functions.get_mut(&callee)
                && heat > f.heat
            {
                f.heat = heat;
                changed = true;
            }
        }
        if !changed {
            break;
        }
    }
}

/// A view's symbol is called through its body.
fn view_body(sym: &str, functions: &BTreeMap<String, FnEntry>) -> String {
    if functions.contains_key(sym) { sym.to_string() } else { format!("{sym}$body") }
}

impl Abi {
    /// Sets `id` to the record's hash (after a change to it, as a test makes).
    pub fn seal(&mut self) {
        self.id = self.compute_id();
    }

    fn compute_id(&self) -> String {
        let mut v = self.to_json();
        if let Value::Obj(m) = &mut v {
            m.remove("id");
        }
        crate::sha256::hex_digest(v.canonical().as_bytes())
    }

    pub fn to_json(&self) -> Value {
        let set = |s: &BTreeSet<String>| Value::Arr(s.iter().map(Value::from).collect());
        let mut functions = Value::obj();
        for (k, f) in &self.functions {
            functions = functions.with(
                k,
                Value::obj()
                    .with("module", &f.module)
                    .with("kind", f.kind.word())
                    .with("sig", &f.sig)
                    .with("body", &f.body)
                    .with("ir", f.ir)
                    .with("heat", f.heat.word())
                    .with("calls", set(&f.calls))
                    .with("natives", set(&f.natives))
                    .with("types", set(&f.types))
                    .with("globals", set(&f.globals))
                    .with("views", set(&f.views)),
            );
        }
        let mut types = Value::obj();
        for (k, t) in &self.types {
            types = types.with(k, Value::obj().with("module", &t.module).with("layout", &t.layout));
        }
        let mut views = Value::obj();
        for (k, v) in &self.views {
            views = views.with(
                k,
                Value::obj().with("module", &v.module).with("sig", &v.sig).with("states", v.states.clone()),
            );
        }
        let mut globals = Value::obj();
        for (k, g) in &self.globals {
            globals = globals.with(k, g.as_str());
        }
        let mut natives = Value::obj();
        for (k, n) in &self.natives {
            let mut entry = Value::obj().with("kind", &n.kind).with("sig", &n.sig);
            if !n.typed.is_empty() {
                entry = entry.with("typed", set(&n.typed));
            }
            natives = natives.with(k, entry);
        }
        let c = &self.capabilities;
        Value::obj()
            .with("format", "bloom-abi")
            .with("version", FORMAT)
            .with("id", &self.id)
            .with("app", &self.app)
            .with("platform", &self.platform)
            .with("appVersion", &self.version)
            .with("build", self.build)
            .with("compiler", &self.compiler)
            .with("ir", format!("{}.{}", self.ir.0, self.ir.1))
            .with("functions", functions)
            .with("types", types)
            .with("views", views)
            .with("globals", globals)
            .with("natives", natives)
            .with(
                "capabilities",
                Value::obj()
                    .with("appId", &c.app_id)
                    .with("permissions", set(&c.permissions))
                    .with("schemes", set(&c.schemes))
                    .with("nativeModules", set(&c.native_modules))
                    .with("linked", set(&c.linked)),
            )
    }

    pub fn from_json(v: &Value) -> Result<Abi, String> {
        if v.str("format") != Some("bloom-abi") {
            return Err("not a Bloom ABI record (`format` is not \"bloom-abi\")".into());
        }
        if v.int("version") != Some(FORMAT) {
            return Err(format!("an ABI record of version {:?}; this reads {FORMAT}", v.int("version")));
        }
        let s = |o: &Value, k: &str| {
            o.str(k).map(str::to_string).ok_or_else(|| format!("the ABI record has no `{k}`"))
        };
        let set = |o: &Value, k: &str| -> BTreeSet<String> {
            o.arr(k).iter().filter_map(|x| x.as_str().map(str::to_string)).collect()
        };
        let entries = |k: &str| -> Vec<(String, Value)> {
            match v.get(k) {
                Some(Value::Obj(m)) => m.iter().map(|(a, b)| (a.clone(), b.clone())).collect(),
                _ => Vec::new(),
            }
        };
        let mut functions = BTreeMap::new();
        for (k, f) in entries("functions") {
            let kind = match f.str("kind") {
                Some("view") => UnitKind::View,
                Some("global") => UnitKind::Global,
                _ => UnitKind::Function,
            };
            functions.insert(
                k,
                FnEntry {
                    module: s(&f, "module")?,
                    kind,
                    sig: s(&f, "sig")?,
                    body: s(&f, "body")?,
                    ir: f.bool("ir").unwrap_or(false),
                    heat: f.str("heat").and_then(Heat::parse).unwrap_or(Heat::Cold),
                    calls: set(&f, "calls"),
                    natives: set(&f, "natives"),
                    types: set(&f, "types"),
                    globals: set(&f, "globals"),
                    views: set(&f, "views"),
                },
            );
        }
        let mut types = BTreeMap::new();
        for (k, t) in entries("types") {
            types.insert(k, TypeEntry { module: s(&t, "module")?, layout: s(&t, "layout")? });
        }
        let mut views = BTreeMap::new();
        for (k, w) in entries("views") {
            views.insert(
                k,
                ViewEntry {
                    module: s(&w, "module")?,
                    sig: s(&w, "sig")?,
                    states: w.arr("states").iter().filter_map(|x| x.as_str().map(str::to_string)).collect(),
                },
            );
        }
        let globals = entries("globals")
            .into_iter()
            .filter_map(|(k, g)| g.as_str().map(|s| (k, s.to_string())))
            .collect();
        let mut natives = BTreeMap::new();
        for (k, n) in entries("natives") {
            natives
                .insert(k, NativeEntry { kind: s(&n, "kind")?, sig: s(&n, "sig")?, typed: set(&n, "typed") });
        }
        let c = v.get("capabilities").cloned().unwrap_or(Value::obj());
        let ir = v.str("ir").unwrap_or("0.0");
        let (major, minor) = ir.split_once('.').unwrap_or(("0", "0"));
        let abi = Abi {
            id: s(v, "id")?,
            app: s(v, "app")?,
            platform: s(v, "platform")?,
            version: s(v, "appVersion")?,
            build: v.int("build").unwrap_or(0) as u32,
            compiler: s(v, "compiler")?,
            ir: (major.parse().unwrap_or(0), minor.parse().unwrap_or(0)),
            functions,
            types,
            views,
            globals,
            natives,
            capabilities: Capabilities {
                app_id: c.str("appId").unwrap_or("").to_string(),
                permissions: set(&c, "permissions"),
                schemes: set(&c, "schemes"),
                native_modules: set(&c, "nativeModules"),
                linked: set(&c, "linked"),
            },
        };
        if abi.compute_id() != abi.id {
            return Err("the ABI record's `id` is not the hash of its content: it was edited".into());
        }
        Ok(abi)
    }

    pub fn parse(text: &str) -> Result<Abi, String> {
        Abi::from_json(&json::parse(text)?)
    }

    pub fn pretty(&self) -> String {
        self.to_json().pretty()
    }

    /// What a VM's loader checks of a module against the build it runs in: every import names
    /// something the build has, with the signature it has there, and every type a layout it has
    /// (or one the module defines).
    pub fn check_module(&self, m: &Module, patched: &BTreeSet<String>) -> Vec<String> {
        let mut out = Vec::new();
        for i in &m.imports {
            let s = m.string(i.symbol);
            let found = match i.kind {
                ImportKind::Function => self
                    .functions
                    .get(s)
                    .map(|f| f.sig.clone())
                    .or_else(|| patched.contains(s).then(String::new)),
                ImportKind::Native if s.starts_with("ui.") => {
                    has_ui(self, s).then(|| self.natives.get(s).map_or(String::new(), |n| n.sig.clone()))
                }
                ImportKind::Native => self.natives.get(s).map(|n| n.sig.clone()),
                ImportKind::Global => self.globals.get(s).cloned(),
                ImportKind::View => self.views.get(s).map(|v| v.sig.clone()),
                ImportKind::Env => Some(String::new()),
            };
            match found {
                None => out.push(format!("`{s}` ({}) is not in the store build", i.kind.word())),
                Some(sig)
                    if i.kind == ImportKind::Native
                        && !s.starts_with("ui.")
                        && crate::builder::hash8(&sig) != i.sig
                        && !sig.starts_with("func") =>
                {
                    out.push(format!("`{s}` has another signature in the store build ({sig})"))
                }
                _ => {}
            }
        }
        for t in &m.types {
            let s = m.string(t.symbol);
            if t.def.is_some() || s.starts_with("std.") {
                continue;
            }
            match self.types.get(s) {
                None => out.push(format!("the type `{s}` is not in the store build")),
                Some(e) if crate::builder::hash8(&e.layout) != t.layout => {
                    out.push(format!("the type `{s}` has another layout in the store build"))
                }
                _ => {}
            }
        }
        out
    }
}
