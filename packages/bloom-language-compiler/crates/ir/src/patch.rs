//! The patch compiler (`bloom patch`, docs/bloom-ir.mdx, "Patches").
//!
//! It compiles the package's source against a store build's ABI record: what changed (a
//! function's body, a new function, a signature and the callers it takes along, a layout at a
//! cold start) becomes IR, merged by module; everything else stays the AOT code on the device.
//! It refuses what a store build cannot take over the air ([`Refusal`]): a new native, a
//! native's changed signature or a std native at a signature its VM does not bind, a new permission, URL scheme, native module or linked package, a
//! model's or a view's new layout outside a cold start, code the IR does not cover yet, and a
//! build from another app, platform, compiler or IR version. It flags each patched function that
//! runs per render, per row or per frame ([`Heat`]): the patch gates measure those before rollout.

use std::collections::{BTreeMap, BTreeSet};

use bloom_lang::backend::{Def, DefKind};

use crate::abi::{Abi, layout_text};
use crate::builder::hash8;
use crate::ir::{MAJOR, Module, TypeDef, TypeShape};
use crate::lower::{Heat, Lowered, Unit, UnitKind};
use crate::program::Program;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Apply {
    /// At the next safe point: a screen's functions rebound between frames.
    SafePoint,
    /// At the next cold start: new layouts (a model's fields, a view's states, a constant's value).
    ColdStart,
}

impl Apply {
    pub fn word(self) -> &'static str {
        match self {
            Apply::SafePoint => "safe-point",
            Apply::ColdStart => "cold-start",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub enum Change {
    /// Its body changed.
    Body,
    /// The store build does not have it.
    New,
    /// Its signature changed: its callers come along.
    Signature,
    /// It calls a function whose signature changed.
    Caller,
    /// It uses a type whose layout changes at this cold start.
    Layout,
}

impl Change {
    pub fn word(self) -> &'static str {
        match self {
            Change::Body => "body",
            Change::New => "new",
            Change::Signature => "signature",
            Change::Caller => "caller",
            Change::Layout => "layout",
        }
    }
}

/// Why a patch cannot ship over the air. Each has a code, for the patch's PR and CI.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Refusal {
    /// P001: the record is another app's, platform's, compiler's or IR version's.
    Build(String),
    /// P010: a native the store build does not have.
    NewNative { native: String, by: String },
    /// P011: a native whose signature changed.
    NativeSignature { native: String, store: String, now: String },
    /// P012: a standard library native called at a signature the store build's code never called
    /// it with: the store build's VM binds it per signature (`abi::vm_any_signature`).
    NativeAt { native: String, by: String, sig: String, store: Vec<String> },
    /// P020: a permission, URL scheme, native module or linked package the store build lacks.
    Capability { what: &'static str, name: String },
    /// P030: a model's stored fields (a struct's, an enum's cases, a class's) changed.
    Layout { ty: String, store: String, now: String },
    /// P031: a view's states (its slots) changed.
    ViewStates { view: String },
    /// P032: a module constant's value or type changed.
    Global { global: String },
    /// P040: code that changed and that Bloom IR does not cover yet.
    Uncovered { symbol: String, problems: Vec<String> },
    /// P041: a signature changed and a caller cannot come along.
    Caller { callee: String, caller: String },
    /// P050: the patch names something the store build does not have (an internal check).
    Missing { symbol: String, problem: String },
    /// P043: a view's body (or a builder of one) the store build's VM cannot draw yet: a node,
    /// modifier, hook, embedded view or environment read its view driver does not perform.
    VmDraw { symbol: String, what: Vec<String> },
    /// P060: a function that runs in a loop while the app starts (`crate::startup`) changed.
    StartupLoop { symbol: String },
}

impl Refusal {
    pub fn code(&self) -> &'static str {
        match self {
            Refusal::Build(_) => "P001",
            Refusal::NewNative { .. } => "P010",
            Refusal::NativeSignature { .. } => "P011",
            Refusal::NativeAt { .. } => "P012",
            Refusal::Capability { .. } => "P020",
            Refusal::Layout { .. } => "P030",
            Refusal::ViewStates { .. } => "P031",
            Refusal::Global { .. } => "P032",
            Refusal::Uncovered { .. } => "P040",
            Refusal::Caller { .. } => "P041",
            Refusal::Missing { .. } => "P050",
            Refusal::VmDraw { .. } => "P043",
            Refusal::StartupLoop { .. } => "P060",
        }
    }
}

impl std::fmt::Display for Refusal {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        let code = self.code();
        match self {
            Refusal::Build(why) => write!(f, "{code}: {why}"),
            Refusal::NewNative { native, by } => write!(
                f,
                "{code}: `{by}` calls the native `{native}`, which the store build does not have; a new native ships in a store release"
            ),
            Refusal::NativeSignature { native, store, now } => write!(
                f,
                "{code}: the native `{native}` changed its signature (store build: `{store}`; now: `{now}`); natives change in a store release"
            ),
            Refusal::NativeAt { native, by, sig, store } => write!(
                f,
                "{code}: `{by}` calls the native `{native}` as `{sig}`, and the store build only calls it as `{}`; its VM binds that native per signature, so a new one ships in a store release",
                store.join("`, `")
            ),
            Refusal::Capability { what, name } => write!(
                f,
                "{code}: the {what} `{name}` is not in the store build; it needs a store release (its review covers it)"
            ),
            Refusal::Layout { ty, store, now } => write!(
                f,
                "{code}: `{ty}`'s stored fields changed (store build: `{store}`; now: `{now}`); values on the device have the old layout, so this applies only at the next cold start: pass --cold-start"
            ),
            Refusal::ViewStates { view } => write!(
                f,
                "{code}: the view `{view}`'s states changed; its AOT entry holds the old slots, so this applies only at the next cold start: pass --cold-start"
            ),
            Refusal::Global { global } => write!(
                f,
                "{code}: the constant `{global}` changed; it was set when the app started, so this applies only at the next cold start: pass --cold-start"
            ),
            Refusal::Uncovered { symbol, problems } => {
                write!(f, "{code}: `{symbol}` changed, and Bloom IR does not cover it yet:")?;
                for p in problems {
                    write!(f, "\n    {p}")?;
                }
                Ok(())
            }
            Refusal::Caller { callee, caller } => write!(
                f,
                "{code}: `{callee}`'s signature changed and its caller `{caller}` cannot be patched with it"
            ),
            Refusal::VmDraw { symbol, what } => write!(
                f,
                "{code}: `{symbol}` draws what the store build's Bloom VM cannot draw yet ({}); it would trap on the device, so it ships in a store release",
                what.join(", ")
            ),
            Refusal::StartupLoop { symbol } => write!(
                f,
                "{code}: `{symbol}` runs in a loop while the app starts; in the Bloom VM it would slow the cold start the patch gates hold to the store build's, so it changes in a store release"
            ),
            Refusal::Missing { symbol, problem } => write!(f, "{code}: `{symbol}`: {problem}"),
        }
    }
}

pub struct Options {
    /// The patch applies at the next cold start: new layouts are allowed.
    pub cold_start: bool,
}

/// A compiled patch: what changed, its modules, its flags; or why it cannot ship.
pub struct Patch {
    pub app: String,
    pub platform: String,
    /// The store build ID (the ABI record's `id`) it is for.
    pub store_build: String,
    pub compiler: String,
    pub apply: Apply,
    /// Each patched function, why, and its heat.
    pub functions: BTreeMap<String, (Change, Heat)>,
    pub modules: BTreeMap<String, Module>,
    pub refusals: Vec<Refusal>,
}

impl Patch {
    pub fn ok(&self) -> bool {
        self.refusals.is_empty()
    }

    /// The patched functions that run per render, per row or per frame.
    pub fn hot(&self) -> Vec<(&str, Heat)> {
        self.functions
            .iter()
            .filter(|(_, (_, h))| *h >= Heat::Render)
            .map(|(s, (_, h))| (s.as_str(), *h))
            .collect()
    }

    /// What `bloom patch` prints.
    pub fn report(&self) -> String {
        let mut out = String::new();
        if self.functions.is_empty() && self.refusals.is_empty() {
            out.push_str("Nothing changed against the store build: no patch.\n");
            return out;
        }
        for (s, (c, h)) in &self.functions {
            out.push_str(&format!("  {:<9} {s}", c.word()));
            if *h >= Heat::Render {
                out.push_str(&format!("  [{}]", h.word()));
            }
            out.push('\n');
        }
        for (s, h) in self.hot() {
            let why = match h {
                Heat::Startup => "runs in a loop while the app starts",
                Heat::Frame => "runs every frame of a gesture, scroll or animation",
                Heat::Row => "runs for each list row bound while scrolling",
                _ => "runs each time its view redraws",
            };
            out.push_str(&format!(
                "warning: `{s}` {why}: the patch moves it into the Bloom VM; the patch gates measure it\n"
            ));
        }
        for r in &self.refusals {
            out.push_str(&format!("error[{r}]\n"));
        }
        out
    }
}

/// Compiles `program` (lowered, and its own ABI `now`) as a patch of the store build `store`.
pub fn compile(store: &Abi, program: &Program, lowered: &Lowered, now: &Abi, options: &Options) -> Patch {
    let mut refusals = Vec::new();
    if now.app != store.app {
        refusals.push(Refusal::Build(format!(
            "the ABI record is `{}`'s, and this package is `{}`",
            store.app, now.app
        )));
    }
    if now.platform != store.platform {
        refusals.push(Refusal::Build(format!(
            "the ABI record is a {} build's, and this patch is for {}",
            store.platform, now.platform
        )));
    }
    if store.ir.0 != MAJOR {
        refusals.push(Refusal::Build(format!(
            "the store build's VM runs Bloom IR {}.{}, and this compiler writes {MAJOR}.x",
            store.ir.0, store.ir.1
        )));
    }
    if store.compiler != now.compiler {
        refusals.push(Refusal::Build(format!(
            "the store build was compiled by `{}`, and this is `{}`: a patch is compiled by its store build's compiler",
            store.compiler, now.compiler
        )));
    }
    // Capabilities: only what the store build was reviewed with.
    let caps = [
        ("permission", &store.capabilities.permissions, &now.capabilities.permissions),
        ("URL scheme", &store.capabilities.schemes, &now.capabilities.schemes),
        ("native module", &store.capabilities.native_modules, &now.capabilities.native_modules),
        ("linked package", &store.capabilities.linked, &now.capabilities.linked),
    ];
    for (what, old, new) in caps {
        for name in new.difference(old) {
            refusals.push(Refusal::Capability { what, name: name.clone() });
        }
    }
    // The app's own natives (`extern native`): exactly the store build's.
    for (name, n) in &now.natives {
        if n.kind != "native" {
            continue;
        }
        match store.natives.get(name) {
            None => refusals.push(Refusal::NewNative {
                native: name.clone(),
                by: "the package's `extern native` declarations".into(),
            }),
            Some(s) if s.sig != n.sig => refusals.push(Refusal::NativeSignature {
                native: name.clone(),
                store: s.sig.clone(),
                now: n.sig.clone(),
            }),
            _ => {}
        }
    }
    // Layouts.
    let mut changed_types: BTreeSet<String> = BTreeSet::new();
    for (name, t) in &now.types {
        if let Some(s) = store.types.get(name)
            && s.layout != t.layout
        {
            changed_types.insert(name.clone());
            if !options.cold_start {
                refusals.push(Refusal::Layout {
                    ty: name.clone(),
                    store: s.layout.clone(),
                    now: t.layout.clone(),
                });
            }
        }
    }
    for (name, v) in &now.views {
        if let Some(s) = store.views.get(name)
            && s.states != v.states
            && !options.cold_start
        {
            refusals.push(Refusal::ViewStates { view: name.clone() });
        }
    }
    for (name, g) in &now.globals {
        let init = format!("{name}$init");
        let value_changed = match (store.functions.get(&init), now.functions.get(&init)) {
            (Some(a), Some(b)) => a.body != b.body,
            _ => false,
        };
        if (store.globals.get(name).is_some_and(|s| s != g) || value_changed) && !options.cold_start {
            refusals.push(Refusal::Global { global: name.clone() });
        }
    }
    // What changed.
    let mut functions: BTreeMap<String, (Change, Heat)> = BTreeMap::new();
    let mut signature_changed = Vec::new();
    for (sym, f) in &now.functions {
        let change = match store.functions.get(sym) {
            None => Some(Change::New),
            Some(s) if s.sig != f.sig => {
                signature_changed.push(sym.clone());
                Some(Change::Signature)
            }
            Some(s) if s.body != f.body => Some(Change::Body),
            Some(_) => None,
        };
        // A constant's initializer runs at start: it is in the patch only for a cold start.
        if let Some(c) = change
            && (f.kind != UnitKind::Global || options.cold_start)
        {
            functions.insert(sym.clone(), (c, f.heat));
        }
    }
    // A view's props are its body's frame: a changed view signature is its body's.
    for (name, v) in &now.views {
        if store.views.get(name).is_some_and(|s| s.sig != v.sig) {
            let body = format!("{name}$body");
            functions.insert(
                body.clone(),
                (Change::Signature, now.functions.get(&body).map_or(Heat::Render, |f| f.heat)),
            );
            signature_changed.push(name.clone());
        }
    }
    // The callers of a changed signature call it the new way: they come along.
    for callee in &signature_changed {
        for (sym, f) in &now.functions {
            if (f.calls.contains(callee) || f.views.contains(callee)) && !functions.contains_key(sym) {
                functions.insert(sym.clone(), (Change::Caller, f.heat));
            }
        }
    }
    // At a cold start a view with new states is hosted by the VM: its body comes along.
    if options.cold_start {
        for (name, v) in &now.views {
            let body = format!("{name}$body");
            if store.views.get(name).is_some_and(|s| s.states != v.states) && !functions.contains_key(&body) {
                functions.insert(
                    body.clone(),
                    (Change::Layout, now.functions.get(&body).map_or(Heat::Render, |f| f.heat)),
                );
            }
        }
    }
    // At a cold start a new layout replaces the old everywhere: every function using it is IR.
    if options.cold_start {
        for (sym, f) in &now.functions {
            if f.types.iter().any(|t| changed_types.contains(t)) && !functions.contains_key(sym) {
                functions.insert(sym.clone(), (Change::Layout, f.heat));
            }
        }
    }
    // A startup loop stays AOT: interpreted, it would slow the cold start the gates measure.
    for (sym, (_, heat)) in &functions {
        if *heat == Heat::Startup {
            refusals.push(Refusal::StartupLoop { symbol: sym.clone() });
        }
    }
    // Every patched function must be covered by the IR.
    let mut units: Vec<&Unit> = Vec::new();
    for (sym, (change, _)) in &functions {
        match lowered.unit(sym) {
            Some(u) => match &u.ir {
                Ok(_) => units.push(u),
                Err(problems) => {
                    if *change == Change::Caller
                        && let Some(callee) = signature_changed.iter().find(|c| {
                            now.functions
                                .get(sym)
                                .is_some_and(|f| f.calls.contains(*c) || f.views.contains(*c))
                        })
                    {
                        refusals.push(Refusal::Caller { callee: callee.clone(), caller: sym.clone() });
                    }
                    refusals.push(Refusal::Uncovered {
                        symbol: sym.clone(),
                        problems: problems.iter().map(|p| p.to_string()).collect(),
                    })
                }
            },
            None => refusals.push(Refusal::Missing { symbol: sym.clone(), problem: "no code for it".into() }),
        }
    }
    // A body the store build's VM cannot draw would trap on the device.
    for u in &units {
        let Ok(m) = &u.ir else { continue };
        let what = crate::abi::vm_cannot_draw(&store.platform, m);
        if !what.is_empty() {
            refusals.push(Refusal::VmDraw { symbol: u.symbol.clone(), what });
        }
    }
    let patched: BTreeSet<String> = functions.keys().cloned().collect();
    // What the patched code calls must be on the device: the store build's natives (a BloomUI
    // node or modifier by its name; a standard library member exactly), its functions, views,
    // globals, or the patch's own.
    for sym in functions.keys() {
        let Some(f) = now.functions.get(sym) else { continue };
        for n in &f.natives {
            let ok = if n.starts_with("ui.") {
                crate::abi::has_ui(store, n)
            } else {
                store.natives.contains_key(n)
            };
            if !ok {
                refusals.push(Refusal::NewNative { native: n.clone(), by: sym.clone() });
            }
        }
        // A std native the store build's VM binds per signature, at a signature it lacks.
        if let Some(u) = lowered.unit(sym) {
            for (n, sigs) in &u.typed {
                let Some(entry) = store.natives.get(n) else { continue };
                if entry.typed.is_empty() || crate::abi::vm_any_signature(&store.platform, n) {
                    continue;
                }
                for sig in sigs.difference(&entry.typed) {
                    refusals.push(Refusal::NativeAt {
                        native: n.clone(),
                        by: sym.clone(),
                        sig: sig.clone(),
                        store: entry.typed.iter().cloned().collect(),
                    });
                }
            }
        }
        for callee in &f.calls {
            if !store.functions.contains_key(callee) && !patched.contains(callee) {
                refusals.push(Refusal::Missing {
                    symbol: sym.clone(),
                    problem: format!("calls `{callee}`, which neither the store build nor the patch has"),
                });
            }
        }
    }
    let mut modules = crate::lower::merge(&units);
    // Types the device does not have as the patch uses them: defined by the module.
    for m in modules.values_mut() {
        define_types(m, program, store, &changed_types, options.cold_start);
        for e in crate::verify::verify(m) {
            refusals.push(Refusal::Missing {
                symbol: e.function.clone(),
                problem: format!("the merged module does not verify: {e}"),
            });
        }
        for problem in store.check_module(m, &patched) {
            // A layout change is already its own refusal (P030), or defined by the module.
            if changed_types.iter().any(|t| problem.contains(&format!("`{t}`")))
                || problem.contains("(native)")
            {
                continue;
            }
            refusals.push(Refusal::Missing { symbol: m.name.clone(), problem });
        }
    }
    refusals.sort_by_key(|r| r.to_string());
    refusals.dedup();
    Patch {
        app: now.app.clone(),
        platform: now.platform.clone(),
        store_build: store.id.clone(),
        compiler: now.compiler.clone(),
        apply: if options.cold_start { Apply::ColdStart } else { Apply::SafePoint },
        functions,
        modules,
        refusals,
    }
}

/// Gives each type the device lacks (new, or a new layout at a cold start) its layout in `m`.
fn define_types(
    m: &mut Module,
    program: &Program,
    store: &Abi,
    changed: &BTreeSet<String>,
    cold_start: bool,
) {
    let mut strings = m.strings.clone();
    let intern = |s: &str, strings: &mut Vec<String>| -> u32 {
        match strings.iter().position(|x| x == s) {
            Some(i) => i as u32,
            None => {
                strings.push(s.to_string());
                (strings.len() - 1) as u32
            }
        }
    };
    let symbols: Vec<String> = m.types.iter().map(|t| m.strings[t.symbol as usize].clone()).collect();
    for (ti, sym) in symbols.iter().enumerate() {
        if sym.starts_with("std.") {
            continue;
        }
        let needs = !store.types.contains_key(sym) || (cold_start && changed.contains(sym));
        if !needs {
            continue;
        }
        let Some((def, checked)) = find_def(program, sym) else { continue };
        let Some(td) = type_def(def, &mut |s| intern(s, &mut strings)) else { continue };
        m.types[ti].layout = hash8(&layout_text(def, checked));
        m.types[ti].def = Some(td);
    }
    m.strings = strings;
}

/// `def`'s layout as a module declares it (its fields', or its cases' and their payloads'), its names
/// interned by `intern`; a protocol has none.
fn type_def(def: &Def, intern: &mut dyn FnMut(&str) -> u32) -> Option<TypeDef> {
    let kind_of = |t: &bloom_lang::backend::Ty| crate::lower::body_kind(t);
    Some(match &def.kind {
        DefKind::Struct(fields) => TypeDef {
            shape: if def.class.is_some() { TypeShape::Class } else { TypeShape::Struct },
            fields: fields.iter().map(|f| (intern(&f.name), kind_of(&f.ty))).collect(),
            cases: Vec::new(),
        },
        DefKind::Enum(vs) => TypeDef {
            shape: TypeShape::Enum,
            fields: Vec::new(),
            cases: vs
                .iter()
                .map(|v| {
                    let payload = v
                        .payload
                        .iter()
                        .enumerate()
                        .map(|(i, (n, t))| (intern(&n.clone().unwrap_or(format!("_{i}"))), kind_of(t)))
                        .collect();
                    (intern(&v.name), payload)
                })
                .collect(),
        },
        DefKind::Protocol(_) => return None,
    })
}

/// Adds to `modules` each Bloom module of `program` that nothing lowered into (a module of types only:
/// the generated `Routes`, whose `Route` enum every module that navigates names), as a module that
/// declares its types with their layouts. So `bloom ir --out` writes a `.blir` per Bloom module, and
/// `Routes.blir` holds the `Routes.Route` the app's modules name.
pub fn add_type_modules(program: &Program, modules: &mut BTreeMap<String, Module>) {
    for m in &program.modules {
        if m.native || modules.contains_key(&m.name) {
            continue;
        }
        let mut b = crate::builder::Builder::new(&m.name);
        let mut declared = 0;
        for f in &m.files {
            for def in f.checked.defs.iter().filter(|d| d.origin == bloom_lang::backend::Origin::Local) {
                let mut names = Vec::new();
                let Some(mut td) = type_def(def, &mut |s| {
                    names.push(s.to_string());
                    (names.len() - 1) as u32
                }) else {
                    continue;
                };
                // The names as the module's own strings.
                let ids: Vec<u32> = names.iter().map(|n| b.string(n)).collect();
                for field in td.fields.iter_mut() {
                    field.0 = ids[field.0 as usize];
                }
                for case in td.cases.iter_mut() {
                    case.0 = ids[case.0 as usize];
                    for field in case.1.iter_mut() {
                        field.0 = ids[field.0 as usize];
                    }
                }
                let symbol = crate::lower::symbol(&m.name, &def.name);
                b.type_ref(&symbol, hash8(&layout_text(def, &f.checked)), Some(td));
                declared += 1;
            }
        }
        if declared > 0 {
            modules.insert(m.name.clone(), b.finish());
        }
    }
}

fn find_def<'p>(program: &'p Program, sym: &str) -> Option<(&'p Def, &'p bloom_lang::backend::CheckResult)> {
    let (module, name) = sym.split_once('.')?;
    let m = program.modules.iter().find(|m| m.name == module)?;
    for f in &m.files {
        if let Some(d) =
            f.checked.defs.iter().find(|d| d.name == name && d.origin == bloom_lang::backend::Origin::Local)
        {
            return Some((d, &f.checked));
        }
    }
    None
}
