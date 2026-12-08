//! Typed TypeScript from a checked `.bloom` module (spec section 11).
//!
//! Zero-cost rules: structs and `with` are object literals, fieldless enums
//! are strings, `T?` is `undefined`, `?`/`??`/`?.` are inline. One fiber per
//! `view`; bloomc writes the view's memo cache itself (`c` from
//! `react/compiler-runtime`) from the checker's exact dependencies and marks
//! the body `"use no memo"`. A closure that reads nothing reactive is a module
//! constant. What would read a value twice is a small module-local helper.

use rustc_hash::{FxHashMap as HashMap, FxHashSet as HashSet};
use std::collections::{BTreeMap, BTreeSet};

use crate::Options;
use crate::ast::*;
use crate::check::{
    AssignRes, AwaitRes, Bound, CallRes, CheckResult, DictBridge, FieldRes, LocalId, LocalKind, NameRes,
    Ordering, Recv, TryRes, WitnessArg, Witnessed, plain_text,
};
use crate::diagnostic::Diagnostic;
use crate::sourcemap::Mappings;
use crate::types::*;

mod dom;

pub const LANGUAGE: &str = "@oxy.so/bloom-language";
pub const ROUTER: &str = "@oxy.so/bloom-language/router";
/// A React view's router (`useNavigator()`), which its `navigate(…)`s go through.
const ROUTER_VAR: &str = "bloom$router";
pub const DATA: &str = "@oxy.so/bloom-data";

/// `KeyPath<S, V>` in TS: the names of `S`'s fields whose type is `V`.
/// A nested key path (`\\.author.name`) is its fields' names, in order.
const KEY_PATH: &str =
    "type $KeyPath<S, V> = { [K in keyof S]-?: S[K] extends V ? K : never }[keyof S] | readonly string[];\n";

pub struct Emitted {
    pub code: String,
    pub dts: String,
    pub map: Mappings,
    pub diagnostics: Vec<Diagnostic>,
}

/// Emitted text with the `.bloom` offsets its pieces came from.
#[derive(Debug, Default, Clone)]
struct Frag {
    text: String,
    marks: Vec<(u32, u32)>,
}

impl Frag {
    fn of(text: impl Into<String>) -> Self {
        Frag { text: text.into(), marks: Vec::new() }
    }

    fn at(span: Span, text: impl Into<String>) -> Self {
        Frag { text: text.into(), marks: vec![(0, span.start)] }
    }

    fn s(&mut self, text: &str) -> &mut Self {
        self.text.push_str(text);
        self
    }

    fn f(&mut self, other: Frag) -> &mut Self {
        // Most fragments start empty: the first piece is moved in, not copied.
        if self.text.is_empty() && self.marks.is_empty() {
            *self = other;
            return self;
        }
        let base = self.text.len() as u32;
        self.marks.extend(other.marks.into_iter().map(|(g, s)| (g + base, s)));
        self.text.push_str(&other.text);
        self
    }

    /// Room for `lines`, one per line: a block is built with one allocation, not one per line.
    fn reserve_lines(&mut self, lines: &[Frag]) -> &mut Self {
        self.text.reserve(lines.iter().map(|l| l.text.len() + 1).sum::<usize>() + 2);
        self.marks.reserve(lines.iter().map(|l| l.marks.len()).sum());
        self
    }

    fn mark(&mut self, span: Span) -> &mut Self {
        self.marks.push((self.text.len() as u32, span.start));
        self
    }

    fn join(items: Vec<Frag>, sep: &str) -> Frag {
        let len = items.iter().map(|i| i.text.len()).sum::<usize>() + sep.len() * items.len();
        let marks = items.iter().map(|i| i.marks.len()).sum();
        let mut out = Frag { text: String::with_capacity(len), marks: Vec::with_capacity(marks) };
        for (i, item) in items.into_iter().enumerate() {
            if i > 0 {
                out.s(sep);
            }
            let base = out.text.len() as u32;
            out.marks.extend(item.marks.into_iter().map(|(g, s)| (g + base, s)));
            out.text.push_str(&item.text);
        }
        out
    }

    fn wrap(self, open: &str, close: &str) -> Frag {
        let mut text = String::with_capacity(open.len() + self.text.len() + close.len());
        text.push_str(open);
        text.push_str(&self.text);
        text.push_str(close);
        let base = open.len() as u32;
        let mut marks = self.marks;
        for mark in &mut marks {
            mark.0 += base;
        }
        Frag { text, marks }
    }
}

/// Where a block's value goes.
#[derive(Clone)]
enum Tail {
    Discard,
    Return,
    Bind(String),
}

/// A run of member `let`s (and `fn`s) cached on the same dependencies: one test, one
/// branch, each value in its own slot. `index`: its statement in the buffer at `depth`.
struct MemoGroup {
    deps: Vec<String>,
    base: usize,
    entries: Vec<MemoEntry>,
    depth: usize,
    index: usize,
}

struct MemoEntry {
    name: String,
    ty: Option<String>,
    prelude: Vec<Frag>,
    value: Frag,
    slot: usize,
}

/// A hook function being emitted (`func useX`): its top-level `let`s are memoised in one cache,
/// as a view's members are. `depth`: its body's statement buffer.
struct HookFn {
    depth: usize,
    /// Locals a top-level statement writes in place (`m.set(k, v)`, `o.x = 1`), by their
    /// declaration's span: never cached.
    mutated: HashSet<Span>,
}

struct ViewState {
    slots: usize,
    /// Members whose value can change between renders.
    reactive: HashSet<LocalId>,
    setters: HashMap<LocalId, String>,
    /// Each `@Observable` model the view holds → its subscription's version, which stands
    /// for the model where a cache depends on all of it (a member it calls).
    versions: HashMap<LocalId, String>,
    /// A menu's actions or content (`actions()`, `menu()`): a body the menu runs, as the TS
    /// wrote it, with no memo cache (the content's runs inside the component presenting it).
    menu: bool,
    /// The `@State`s an async function or a `Task` reads (`live_states`): held by
    /// `useLiveState`, and read live (`x$live.current`) in every function and closure.
    live: HashSet<LocalId>,
}

struct Emitter<'a> {
    ck: &'a CheckResult,
    /// The `var`s written in place, and the reads that copy them (`crate::cow`).
    cow: crate::cow::Cow,
    /// A mutating member's write-back (`CallRes::Mutating` on a place that is not an owned
    /// `var`): how the place is written, and its new value, for [`Self::assign`].
    assign_override: Option<(AssignRes, Frag)>,
    /// The expression a statement evaluates for its effect alone (its value is dropped).
    discarded: Option<ExprId>,
    /// Emitting a function with `inout` parameters: their names, and whether it gives `Unit`.
    /// Each `return` gives them back with its value (`[value, xs]`, or `xs` alone).
    inout_ret: Option<(Vec<String>, bool)>,
    /// The file is not a route (outside the app's router folder): a 2.0 `struct X: Screen`
    /// is its named export, not the default one Expo Router takes from a route.
    named_screens: bool,
    /// This file's `Screen`s and `Layout`s: React components (`screen()`/`layout()`), so one built
    /// as a value (`Suspense(fallback: Loading())`) is mounted as an element, never called.
    screens: HashSet<String>,
    /// Field defaults of the module's structs, emitted where a struct is built.
    defaults: HashMap<ExprId, &'a Expr>,
    options: &'a Options,
    /// Statement buffers: an expression that needs statements puts them in the top one.
    bufs: Vec<Vec<Frag>>,
    temps: usize,
    imports: BTreeMap<&'static str, BTreeSet<String>>,
    type_imports: BTreeMap<String, BTreeSet<String>>,
    /// Top-level `let`s under the name of a language value the module imports: each bound as
    /// `name$module` and exported under its name.
    own_bindings: HashSet<String>,
    /// The feature families the module's modifiers draw with (`.animation` → `motion`, `.alert` →
    /// `overlays`): each imported for its effect, `import "@oxy.so/bloom-language/motion";`, which
    /// registers the family's drawing. A view without it throws, naming the import.
    families: BTreeSet<&'static str>,
    helpers: BTreeSet<&'static str>,
    /// The actor read being emitted inside its queued read (`actor_reads`).
    actor_read: Option<ExprId>,
    /// The `Error` value being emitted inside its cast (`error_values`).
    error_cast: Option<ExprId>,
    /// Module constants hoisted out of the current item.
    hoisted: Vec<Frag>,
    /// A generic view's type parameters as TS writes them (`<T extends ProfileGridEntry>`):
    /// what a function or closure hoisted out of it and typed by them declares itself.
    view_generics: String,
    /// The type parameters the next arrow function [`Self::function`] writes declares.
    arrow_generics: Option<String>,
    hoisted_names: HashMap<Span, String>,
    /// A stateful `.modifier(X(…))` (its id) → the name its function's result was given at the
    /// top of the view (`const $mod0 = X({ … })`), called in place with the view it wraps.
    modifier_names: HashMap<ExprId, String>,
    /// The `$fn` numbers taken by closures hoisted to module scope.
    hoisted_fns: HashSet<usize>,
    /// Each narrowed local (`x` inside `if x != none`) → the one it narrows.
    narrowed_from: HashMap<LocalId, LocalId>,
    /// Static trees hoisted to module scope, by their text.
    hoisted_trees: HashMap<String, String>,
    /// The item's expressions that are the same value on every evaluation (`mark_static`).
    statics: HashSet<ExprId>,
    /// Emitting a hoisted tree: what is inside it is not hoisted again.
    in_static: bool,
    /// The static chain being hoisted: its `toElement` is written where it is used.
    hoisting: Option<ExprId>,
    diagnostics: Vec<Diagnostic>,
    view: Option<ViewState>,
    /// The `AbortSignal` of the task being emitted.
    signal: Option<String>,
    /// The label of each `switch` a `break` leaves, by its scrutinee's span.
    switch_labels: HashMap<Span, String>,
    /// Inside a conditional operand: `?` cannot return early from here.
    conditional: usize,
    /// The value of a record literal's field being emitted: a `T?` check there takes TS's `null`.
    field_value: Option<ExprId>,
    uses_result: bool,
    /// Writing an alias's own body: a `Foreign` alias's text, never its name.
    alias_body: bool,
    uses_key_path: bool,
    /// Writing a view's declared props (`.d.bloom.ts`): a view slot there also takes a React
    /// element, which the runtime draws as an `Embed` of it (`embedded` in render.tsx), so a TS
    /// importer may hand one (`renderRow={(i) => <Row />}`). Not in a callback's parameters.
    slot_inputs: bool,
    /// A declared alias's own function type (`dts`): its trailing optional parameters are TS's `?`.
    alias_decl: bool,
    /// Inside a React view that holds a `navigate(…)` (`bloom$router = useNavigator()`): each
    /// `navigate` there goes through the view's router (its panel's, on the web), as a TSX
    /// handler's `useRouter()` does.
    view_router: bool,
    /// Writing a declared view prop callback's parameters (`.d.bloom.ts`): a list there is
    /// `T[]`, a fresh array Bloom hands it, so a TS callback typed `(rows: T[]) => void` fits.
    fresh_lists: bool,
    /// The declaration file's own item names: a view's props interface never takes one
    /// (`struct ProfileMoreMenuProps` beside `view ProfileMoreMenu`, which TS would merge).
    dts_items: HashSet<String>,
    /// A pattern's bindings: each name is the path it binds (`post`, `$t0.value`), never a copy.
    aliases: HashMap<LocalId, String>,
    /// An awaited TS promise matched as a `Result`: its error temp → its value temp (none for `Unit`).
    splits: HashMap<String, Option<String>>,
    /// Comparison functions of recursive types (`$eq0`), by TS type: their name and type.
    eq_helpers: Vec<(String, String, Ty)>,
    /// Names for the element variables of list and map comparisons.
    eq_vars: usize,
    names: HashSet<String>,
    /// The next closure maps an `.enumerated()` list: its `(i, x)` is `(x, i)`.
    enumerated: bool,
    /// The next closure maps a range for `Array.from`: its `i` is `($_, i)`.
    range_index: bool,
    /// Emitting a `@jsOptions` function (`FnTy::options`): its parameters are one object's fields.
    options_fn: bool,
    /// Emitting an `init`'s own body (not a closure in it): `return` gives `self`.
    in_init: bool,
    /// Emitting the body of a closure given for a TS `=> T | null` (`ClosureInfo.null_ret`): a
    /// result of `none` crosses as `null`.
    null_ret: bool,
    /// Emitting a function's result (its expression body, a `return`, its last line), through
    /// parentheses and a ternary's branches: an absent view there crosses as `null`, which a TS
    /// render callback's `ReactElement | null` takes; anywhere else as `undefined`.
    result_position: bool,
    /// The `Int` arithmetic being emitted inside its dev-build check (`$int(…)`).
    int_checked: Option<ExprId>,
    /// Optional-chain links emitted as a guard (`(t == null ? undefined : …)`), not as JS's own
    /// `?.`: a member read on one has to carry on with `?.`, as JS's chain would have.
    guarded: HashSet<ExprId>,
    /// The last member cache pushed, which the next one on the same dependencies joins.
    memo_group: Option<MemoGroup>,
    hook_fn: Option<HookFn>,
    /// While the body's tree is emitted: what the enclosing cache scope depends on.
    scope: Option<Vec<String>>,
    body_span: Option<Span>,
    /// Where the item being emitted starts: a module constant before it is defined.
    item_start: u32,
    /// The `any P` an opened protocol extension call reads (`WitnessArg::Opened` is its `.w`).
    opened_receiver: Option<String>,
    /// The names of the file's own module-level views and constants: one of them is defined
    /// only below its declaration (an imported one is defined from the start).
    own_items: HashSet<String>,
    /// The names of the file's lowered functions (`Client$send$0$to`): a `@jsClass` member's
    /// is found among them (`Self::lowered_member`).
    own_fns: HashSet<String>,
    /// The standard library's views that only React draws (`dom::REACT_STD_VIEWS`), by the name
    /// this file imports them as: on the DOM renderer, a call of one is B0960.
    react_std_views: HashSet<String>,
    /// The file's own views with TS hooks (`let user = useAuth()`): on the DOM, a view calling one
    /// draws it through the React host that runs them (`$hooked`).
    hooked_views: HashSet<String>,
    /// Inside a function, closure or `Task` of a view: its live states read `x$live.current`.
    live_depth: usize,
    /// The live state whose updater is being emitted (`setX((x) => …)`): it reads its argument.
    live_off: Option<LocalId>,
    /// The names the module imports itself, by module (`useState` from `"react"`): the emitter's
    /// own import of one is that same binding, not a second declaration.
    user_imports: HashSet<(String, String)>,
    /// The view being emitted for the DOM renderer (`dom.rs`): its getters and props.
    dom: Option<dom::DomView>,
    /// What the file imports from the DOM runtime (`@oxy.so/bloom-language/dom`).
    dom_imports: BTreeSet<String>,
    /// `Options::devtools`: where this file's nodes and views are, for their origins (`dom.rs`).
    dev_site: Option<dom::DevSite>,
    /// The extern modules' namespaces (`crate::externs`), each to its specifier: a read of
    /// `__extern0.a` is the name `__extern0$a`, imported alone (`extern_imports`).
    extern_modules: HashMap<String, String>,
    /// Per specifier, the names the module reads from it (`a as __extern0$a`).
    extern_imports: BTreeMap<String, BTreeSet<String>>,
    /// Where the file imports each `.bloom` name from (`FeedPost`: `"../Feed/FeedData.bloom"`).
    bloom_sources: HashMap<String, String>,
    /// Another file's default functions a construction calls (`FeedPost$$default$warningLabels`),
    /// by the file its struct is imported from.
    default_imports: BTreeMap<String, BTreeSet<String>>,
}

pub fn emit(file: &File, ck: &CheckResult, source: &str, filename: &str, options: &Options) -> Emitted {
    let names: HashSet<String> = ck.locals.iter().map(|l| l.name.clone()).collect();
    let mut defaults = HashMap::default();
    for item in &file.items {
        if let ItemKind::Struct(s) = &item.kind {
            for field in &s.fields {
                if let Some(default) = &field.default {
                    defaults.insert(default.id, default);
                }
            }
        }
        if let ItemKind::Class(c) = &item.kind {
            for member in &c.body.members {
                if let TypeMemberKind::Stored { value: Some(value), .. } = &member.kind {
                    defaults.insert(value.id, value);
                }
            }
        }
    }
    let mut emitter = Emitter {
        ck,
        cow: crate::cow::analyze(file, ck),
        assign_override: None,
        discarded: None,
        inout_ret: None,
        named_screens: !crate::routes::is_route_file(filename, options),
        // Built as a value somewhere in the file (`Loading()`): bound to its name, so it can be
        // mounted (`$jsx(Loading, {})`).
        screens: file
            .items
            .iter()
            .filter_map(|item| match &item.kind {
                ItemKind::View(v)
                    if matches!(v.kind, ViewKind::Screen | ViewKind::Layout)
                        && ck.built_views.contains(&v.name.name) =>
                {
                    Some(v.name.name.clone())
                }
                _ => None,
            })
            // Another module's screen this file imports (`import { WelcomeScreen } from …`).
            .chain(ck.imported_screens.iter().cloned())
            .collect(),
        defaults,
        options,
        bufs: vec![Vec::new()],
        temps: 0,
        imports: BTreeMap::new(),
        type_imports: BTreeMap::new(),
        families: BTreeSet::new(),
        helpers: BTreeSet::new(),
        actor_read: None,
        error_cast: None,
        hoisted: Vec::new(),
        view_generics: String::new(),
        arrow_generics: None,
        hoisted_names: HashMap::default(),
        modifier_names: HashMap::default(),
        hoisted_fns: HashSet::default(),
        narrowed_from: ck.narrowed.values().map(|(narrowed, original)| (*narrowed, *original)).collect(),
        hoisted_trees: HashMap::default(),
        statics: HashSet::default(),
        in_static: false,
        hoisting: None,
        diagnostics: Vec::new(),
        view: None,
        signal: None,
        switch_labels: HashMap::default(),
        conditional: 0,
        field_value: None,
        uses_result: false,
        alias_body: false,
        uses_key_path: false,
        slot_inputs: false,
        alias_decl: false,
        view_router: false,
        fresh_lists: false,
        dts_items: HashSet::default(),
        aliases: HashMap::default(),
        splits: HashMap::default(),
        eq_helpers: Vec::new(),
        eq_vars: 0,
        names,
        enumerated: false,
        range_index: false,
        options_fn: false,
        in_init: false,
        null_ret: false,
        result_position: false,
        int_checked: None,
        guarded: HashSet::default(),
        memo_group: None,
        hook_fn: None,
        scope: None,
        body_span: None,
        item_start: 0,
        opened_receiver: None,
        own_items: file
            .items
            .iter()
            .filter(|i| matches!(i.kind, ItemKind::View(_) | ItemKind::Const(_)))
            .map(|i| i.kind.name().name.clone())
            .collect(),
        react_std_views: dom::react_std_views(file),
        own_fns: file
            .items
            .iter()
            .filter_map(|i| match &i.kind {
                ItemKind::Fn(f) => Some(f.name.name.clone()),
                _ => None,
            })
            .collect(),
        live_depth: 0,
        live_off: None,
        hooked_views: file
            .items
            .iter()
            .enumerate()
            .filter_map(|(index, item)| {
                let ItemKind::View(v) = &item.kind else { return None };
                let info = ck.views.get(&index)?;
                v.members
                    .iter()
                    .zip(&info.members)
                    .any(|(member, locals)| {
                        let Member::Let(l) = member else { return false };
                        if options.renderer == crate::Renderer::Dom
                            && let ExprKind::Call(call) = &l.value.kind
                            && let ExprKind::Name(name) = &call.callee.kind
                            && (crate::model::query_observer(name).is_some()
                                || (!options.react_exports
                                    && name == crate::i18n::LOCALE_HOOK
                                    && crate::codable::is_synthetic(l.value.span)))
                            && matches!(ck.calls.get(&l.value.id), Some(CallRes::Bloom { .. }))
                        {
                            return false;
                        }
                        locals.first().is_some_and(|l| ck.locals[*l].kind == LocalKind::Hook)
                            || ck.hook_lets.contains(&l.span)
                    })
                    .then(|| v.name.name.clone())
            })
            .collect(),
        user_imports: file
            .imports
            .iter()
            .filter_map(|import| match &import.kind {
                ImportKind::Named(specs) => Some(
                    specs
                        .iter()
                        .filter(|spec| spec.alias.is_none() && !spec.type_only)
                        .map(|spec| (import.source.clone(), spec.name.name.clone())),
                ),
                _ => None,
            })
            .flatten()
            .collect(),
        dom: None,
        dom_imports: BTreeSet::new(),
        dev_site: dom::DevSite::of(options, filename, source),
        extern_modules: HashMap::default(),
        extern_imports: BTreeMap::new(),
        own_bindings: HashSet::default(),
        bloom_sources: file
            .imports
            .iter()
            .flat_map(|import| match &import.kind {
                ImportKind::Named(specs) => {
                    specs.iter().map(|spec| (spec.name.name.clone(), import.source.clone())).collect()
                }
                _ => Vec::new(),
            })
            .collect(),
        default_imports: BTreeMap::new(),
    };
    let mut body = Frag::default();
    for import in &file.imports {
        body.f(emitter.import(import));
    }
    let mut pieces: Vec<(Vec<Frag>, Frag)> = Vec::with_capacity(file.items.len());
    for (index, item) in file.items.iter().enumerate() {
        emitter.item_start = item.span.start;
        emitter.statics = emitter.static_exprs(item);
        let emitted = emitter.item(index, item);
        pieces.push((std::mem::take(&mut emitter.hoisted), emitted));
    }
    // A top-level `let` under the name of a language value the module imports (`public let
    // EmptyState = EmptyStateView` beside `EmptyState(…)`, the node): emitted again under a name
    // of its own, as no two declarations of a name may meet in a module.
    let imported = |e: &Emitter, name: &str| {
        e.imports.iter().any(|(m, names)| m.starts_with(LANGUAGE) && names.contains(name))
            || e.dom_imports.contains(name)
    };
    let clashes: Vec<usize> = file
        .items
        .iter()
        .enumerate()
        .filter(|(_, i)| matches!(&i.kind, ItemKind::Const(c) if imported(&emitter, &c.name.name)))
        .map(|(index, _)| index)
        .collect();
    for index in clashes {
        let item = &file.items[index];
        emitter.own_bindings.insert(item.kind.name().name.clone());
        emitter.item_start = item.span.start;
        emitter.statics = emitter.static_exprs(item);
        let emitted = emitter.item(index, item);
        pieces[index] = (std::mem::take(&mut emitter.hoisted), emitted);
    }
    let mut items = Frag::default();
    for (hoisted, emitted) in pieces {
        for hoisted in hoisted {
            items.f(hoisted).s("\n");
        }
        if !emitted.text.is_empty() {
            items.f(emitted).s("\n");
        }
    }
    // Conformance witnesses ahead of the items, which may read them as the module loads (a
    // top-level `let p = item as? Post`); their members are hoisted functions.
    let witnesses = emitter.witnesses();
    let mut code = Frag::default();
    code.f(emitter.header());
    code.text.reserve(body.text.len() + items.text.len() + 512);
    code.marks.reserve(body.marks.len() + items.marks.len());
    code.f(body);
    if emitter.uses_key_path {
        code.s(KEY_PATH);
    }
    if emitter.uses_result {
        code.s("type $Result<T, E> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: E };\n");
    }
    for helper in std::mem::take(&mut emitter.helpers) {
        code.s(helper_text(helper)).s("\n");
    }
    code.f(emitter.eq_functions());
    code.s("\n").f(witnesses).f(items);
    let dts = emitter.dts(file);
    let map = Mappings { points: dedup(code.marks) };
    Emitted { code: code.text, dts, map, diagnostics: emitter.diagnostics }
}

fn dedup(mut marks: Vec<(u32, u32)>) -> Vec<(u32, u32)> {
    marks.sort_by_key(|(g, _)| *g);
    marks.dedup_by_key(|(g, _)| *g);
    marks
}

/// `outer: ` before a named loop's statement.
fn loop_label(label: Option<&Ident>) -> String {
    label.map_or_else(String::new, |l| format!("{}: ", js_name(&l.name)))
}

const RESERVED: &[&str] = &[
    "break",
    "case",
    "catch",
    "class",
    "const",
    "continue",
    "debugger",
    "default",
    "delete",
    "do",
    "else",
    "enum",
    "export",
    "extends",
    "false",
    "finally",
    "for",
    "function",
    "if",
    "import",
    "in",
    "instanceof",
    "new",
    "null",
    "return",
    "super",
    "switch",
    "this",
    "throw",
    "true",
    "try",
    "typeof",
    "var",
    "void",
    "while",
    "with",
    "yield",
    "let",
    "static",
    "implements",
    "interface",
    "package",
    "private",
    "protected",
    "public",
    "await",
    "arguments",
    "eval",
    "undefined",
    "NaN",
    "Infinity",
];

/// A key path's chain read from `base` (`base.author?.name`).
fn key_path_chain(base: &str, path: &[Ident], chained: &[bool]) -> String {
    let mut out = base.to_string();
    for (index, segment) in path.iter().enumerate() {
        out = if chained.get(index).copied().unwrap_or(false) {
            format!("{out}?.{}", segment.name)
        } else if base.is_empty() && index == 0 {
            format!(".{}", segment.name)
        } else {
            member_path(&out, &segment.name)
        };
    }
    out
}

/// A key path's value at run time: its field's name, or a nested key path's names.
fn key_path_names(path: &[Ident], chained: &[bool]) -> String {
    match path {
        [one] if !chained.first().copied().unwrap_or(false) => string_literal(&one.name),
        [] => "undefined".into(),
        _ => format!(
            "[{}] as const",
            path.iter().map(|p| string_literal(&p.name)).collect::<Vec<_>>().join(", ")
        ),
    }
}

pub(crate) fn js_name(name: &str) -> String {
    if RESERVED.contains(&name) { format!("{name}_") } else { crate::nested::js(name).into_owned() }
}

fn is_ident(name: &str) -> bool {
    name.chars().next().is_some_and(|c| c.is_ascii_alphabetic() || c == '_' || c == '$')
        && name.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '$')
}

pub(crate) fn prop_key(name: &str) -> String {
    if is_ident(name) { name.to_string() } else { format!("{name:?}") }
}

fn member(object: Frag, name: &str) -> Frag {
    let mut out = object;
    if is_ident(name) {
        out.s(".").s(name);
    } else {
        out.s(&format!("[{name:?}]"));
    }
    out
}

fn capitalised(name: &str) -> String {
    let mut chars = name.chars();
    chars.next().map_or_else(String::new, |c| c.to_ascii_uppercase().to_string() + chars.as_str())
}

pub(crate) fn string_literal(text: &str) -> String {
    let mut out = String::from("\"");
    for c in text.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if (c as u32) < 0x20 => out.push_str(&format!("\\u{:04x}", c as u32)),
            c => out.push(c),
        }
    }
    out.push('"');
    out
}

/// Whether an emitted expression can be an operand without parentheses.
fn is_atom(expr: &Expr) -> bool {
    matches!(
        expr.kind,
        ExprKind::Name(_)
            | ExprKind::Int(_)
            | ExprKind::Float(_)
            | ExprKind::Bool(_)
            | ExprKind::None
            | ExprKind::Str { .. }
            | ExprKind::Paren(_)
            | ExprKind::Call(_)
            | ExprKind::Field(..)
            | ExprKind::OptField(..)
            | ExprKind::Index(..)
            | ExprKind::OptIndex(..)
            | ExprKind::Force(_)
            | ExprKind::List(_)
            | ExprKind::Binding(_)
    )
}

/// Whether `expr` is an `Int` bit or overflow operation (through parentheses).
fn is_bit_tree(expr: &Expr) -> bool {
    match &expr.kind {
        ExprKind::Paren(inner) => is_bit_tree(inner),
        ExprKind::Binary(op, ..) => bit_helper(*op).is_some(),
        ExprKind::Unary(UnaryOp::BitNot, _) => true,
        _ => false,
    }
}

/// The 64-bit helper of an `Int` bit or overflow operator (`helper_text`).
fn bit_helper(op: BinaryOp) -> Option<&'static str> {
    Some(match op {
        BinaryOp::BitAnd => "band",
        BinaryOp::BitOr => "bor",
        BinaryOp::BitXor => "bxor",
        BinaryOp::Shl => "shl",
        BinaryOp::Shr => "shr",
        BinaryOp::WrapAdd => "wadd",
        BinaryOp::WrapSub => "wsub",
        BinaryOp::WrapMul => "wmul",
        _ => return None,
    })
}

fn helper_text(name: &str) -> &'static str {
    match name {
        // `@jsClass`: the marker its `init` makes the bare object with (the constructor runs
        // `init` otherwise), and a method's parameters after `self`.
        "jsRaw" => "const $jsRaw: unique symbol = Symbol(\"jsRaw\");",
        "jsTail" => "type $Tail<F> = F extends (self: never, ...rest: infer R) => unknown ? R : never;",
        // `Int`'s 64-bit two's complement bit and overflow operators. JS's `&`, `|`, `^` are
        // 32-bit: two 32-bit operands take them, any other through BigInt. A result is exact
        // within ±(2^53 − 1), where an `Int` is exact on JS.
        "band" => {
            "function $band(a: number, b: number): number {\n  return (a | 0) === a && (b | 0) === b ? a & b : Number(BigInt.asIntN(64, BigInt(a) & BigInt(b)));\n}"
        }
        "bor" => {
            "function $bor(a: number, b: number): number {\n  return (a | 0) === a && (b | 0) === b ? a | b : Number(BigInt.asIntN(64, BigInt(a) | BigInt(b)));\n}"
        }
        "bxor" => {
            "function $bxor(a: number, b: number): number {\n  return (a | 0) === a && (b | 0) === b ? a ^ b : Number(BigInt.asIntN(64, BigInt(a) ^ BigInt(b)));\n}"
        }
        // Swift's smart shifts: a negative count shifts the other way; 64 or more shifts every bit out.
        "shl" => {
            "function $shl(a: number, n: number): number {\n  if (n < 0) return n <= -64 ? (a < 0 ? -1 : 0) : Math.floor(a / 2 ** -n);\n  if (n >= 64) return 0;\n  return Number(BigInt.asIntN(64, BigInt(a) << BigInt(n)));\n}"
        }
        "shr" => {
            "function $shr(a: number, n: number): number {\n  if (n < 0) return n <= -64 ? 0 : Number(BigInt.asIntN(64, BigInt(a) << BigInt(-n)));\n  if (n >= 64) return a < 0 ? -1 : 0;\n  return Math.floor(a / 2 ** n);\n}"
        }
        // A BigInt tree's smart shifts (a count that is not a literal in 0..<64).
        "bshl" => {
            "function $bshl(a: bigint, n: number): bigint {\n  if (n < 0) return n <= -64 ? (a < 0n ? -1n : 0n) : a >> BigInt(-n);\n  return n >= 64 ? 0n : BigInt.asIntN(64, a << BigInt(n));\n}"
        }
        "bshr" => {
            "function $bshr(a: bigint, n: number): bigint {\n  if (n < 0) return n <= -64 ? 0n : BigInt.asIntN(64, a << BigInt(-n));\n  return n >= 64 ? (a < 0n ? -1n : 0n) : a >> BigInt(n);\n}"
        }
        "wadd" => {
            "function $wadd(a: number, b: number): number {\n  const sum = a + b;\n  return Number.isSafeInteger(sum) ? sum : Number(BigInt.asIntN(64, BigInt(a) + BigInt(b)));\n}"
        }
        "wsub" => {
            "function $wsub(a: number, b: number): number {\n  const difference = a - b;\n  return Number.isSafeInteger(difference) ? difference : Number(BigInt.asIntN(64, BigInt(a) - BigInt(b)));\n}"
        }
        "wmul" => {
            "function $wmul(a: number, b: number): number {\n  const product = a * b;\n  return Number.isSafeInteger(product) ? product : Number(BigInt.asIntN(64, BigInt(a) * BigInt(b)));\n}"
        }
        // Swift's mutating members, on an array or a record nothing else holds (`crate::cow`):
        // each changes it in place and gives the member's result; an index out of range traps.
        "mutated" => {
            "function $mutated<T>(value: T, change: (copy: { -readonly [K in keyof T]: T[K] }) => unknown): T {\n  const copy = (value instanceof Map || value instanceof Set ? new (value.constructor as new (v: T) => T)(value) : Array.isArray(value) ? [...value] : { ...value }) as { -readonly [K in keyof T]: T[K] };\n  change(copy);\n  return copy as T;\n}"
        }
        // A key path's value read through its names (one, or a nested key path's), `none` past a
        // `none` (`\\.author?.name`).
        "keyPath" => {
            "function $keyPath<V>(value: unknown, key: string | readonly string[]): V {\n  if (typeof key === \"string\") return (value as Record<string, V>)[key] as V;\n  let at: unknown = value;\n  for (const k of key) at = at == null ? undefined : (at as Record<string, unknown>)[k];\n  return at as V;\n}"
        }
        // A copy with the field a key path names set, each level it crosses rebuilt; a `none`
        // on the way is left as it is (Swift's write through `?.`).
        "keyPathSet" => {
            "function $keyPathSet<S>(value: S, key: string | readonly string[], next: unknown): S {\n  const path = typeof key === \"string\" ? [key] : key;\n  const set = (at: unknown, i: number): unknown => {\n    if (i === path.length) return next;\n    if (at == null) return at;\n    const k = path[i]!;\n    return { ...(at as object), [k]: set((at as Record<string, unknown>)[k], i + 1) };\n  };\n  return set(value, 0) as S;\n}"
        }
        // Swift's `Dictionary<K, V>` (`[K: V]`, a `Map` or a `KeyedMap`): a copy of the same class.
        "mapCopy" => {
            "function $mapCopy<K, V>(map: ReadonlyMap<K, V>): Map<K, V> {\n  return new (map.constructor as new (m: ReadonlyMap<K, V>) => Map<K, V>)(map);\n}"
        }
        "mapWith" => {
            "function $mapWith<K, V>(map: ReadonlyMap<K, V>, key: K, value: V): ReadonlyMap<K, V> {\n  const copy = new (map.constructor as new (m: ReadonlyMap<K, V>) => Map<K, V>)(map);\n  copy.set(key, value);\n  return copy;\n}"
        }
        "setCopy" => {
            "function $setCopy<T>(set: ReadonlySet<T>): Set<T> {\n  return new (set.constructor as new (s: ReadonlySet<T>) => Set<T>)(set);\n}"
        }
        "setRemove" => {
            "function $setRemove<T>(set: Set<T>, x: T): T | undefined {\n  return set.delete(x) ? x : undefined;\n}"
        }
        "setFormUnion" => {
            "function $setFormUnion<T>(set: Set<T>, other: ReadonlySet<T>): void {\n  for (const x of other) set.add(x);\n}"
        }
        "setFormIntersection" => {
            "function $setFormIntersection<T>(set: Set<T>, other: ReadonlySet<T>): void {\n  for (const x of [...set]) if (!other.has(x)) set.delete(x);\n}"
        }
        "setSubtract" => {
            "function $setSubtract<T>(set: Set<T>, other: ReadonlySet<T>): void {\n  for (const x of other) set.delete(x);\n}"
        }
        "mapRemove" => {
            "function $mapRemove<K, V>(map: Map<K, V>, key: K): V | undefined {\n  const value = map.get(key);\n  map.delete(key);\n  return value;\n}"
        }
        "mapUpdate" => {
            "function $mapUpdate<K, V>(map: Map<K, V>, value: V, key: K): V | undefined {\n  const old = map.get(key);\n  map.set(key, value);\n  return old;\n}"
        }
        "tupleLt" => {
            "function $tupleLt(a: readonly unknown[], b: readonly unknown[], lts: readonly ((x: any, y: any) => boolean)[]): boolean {\n  for (const [i, lt] of lts.entries()) {\n    if (lt(a[i], b[i])) return true;\n    if (lt(b[i], a[i])) return false;\n  }\n  return false;\n}"
        }
        "appendAll" => {
            "function $appendAll<T>(items: T[], more: readonly T[]): void {\n  for (const item of more) items.push(item);\n}"
        }
        "insertAt" => {
            "function $insertAt<T>(items: T[], item: T, at: number): void {\n  if (!(at >= 0 && at <= items.length)) throw new RangeError(`Index out of range: ${at} is not in 0...${items.length}`);\n  items.splice(at, 0, item);\n}"
        }
        "removeAt" => {
            "function $removeAt<T>(items: T[], at: number): T {\n  if (!(at >= 0 && at < items.length)) throw new RangeError(`Index out of range: ${at} is not in 0..<${items.length}`);\n  return items.splice(at, 1)[0] as T;\n}"
        }
        "removeFirst" => {
            "function $removeFirst<T>(items: T[]): T {\n  if (items.length === 0) throw new RangeError(\"Can't remove the first element of an empty array\");\n  return items.shift() as T;\n}"
        }
        "removeLast" => {
            "function $removeLast<T>(items: T[]): T {\n  if (items.length === 0) throw new RangeError(\"Can't remove the last element of an empty array\");\n  return items.pop() as T;\n}"
        }
        "removeFirstN" => {
            "function $removeFirstN<T>(items: T[], k: number): void {\n  if (!(k >= 0 && k <= items.length)) throw new RangeError(`Can't remove ${k} elements of ${items.length}`);\n  items.splice(0, k);\n}"
        }
        "removeLastN" => {
            "function $removeLastN<T>(items: T[], k: number): void {\n  if (!(k >= 0 && k <= items.length)) throw new RangeError(`Can't remove ${k} elements of ${items.length}`);\n  items.length -= k;\n}"
        }
        "removeAll" => {
            "function $removeAll(items: unknown[] | Record<string, unknown>): void {\n  if (Array.isArray(items)) items.length = 0;\n  else for (const key of Object.keys(items)) delete items[key];\n}"
        }
        "removeAllWhere" => {
            "function $removeAllWhere<T>(items: T[], remove: (item: T) => boolean): void {\n  let kept = 0;\n  for (let i = 0; i < items.length; i++) {\n    const item = items[i] as T;\n    if (!remove(item)) items[kept++] = item;\n  }\n  items.length = kept;\n}"
        }
        "swapAt" => {
            "function $swapAt<T>(items: T[], i: number, j: number): void {\n  if (!(i >= 0 && i < items.length && j >= 0 && j < items.length)) throw new RangeError(`Index out of range: ${i}, ${j} in 0..<${items.length}`);\n  const item = items[i] as T;\n  items[i] = items[j] as T;\n  items[j] = item;\n}"
        }
        "sortNatural" => {
            "function $sortNatural<T>(items: T[]): void {\n  items.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));\n}"
        }
        "sortBy" => {
            "function $sortBy<T>(items: T[], before: (a: T, b: T) => boolean): void {\n  items.sort((a, b) => (before(a, b) ? -1 : before(b, a) ? 1 : 0));\n}"
        }
        "removeValue" => {
            "function $removeValue<V>(map: Record<string, V>, key: string): V | undefined {\n  if (!Object.prototype.hasOwnProperty.call(map, key)) return undefined;\n  const value = map[key];\n  delete map[key];\n  return value;\n}"
        }
        "updateValue" => {
            "function $updateValue<V>(map: Record<string, V>, value: V, key: string): V | undefined {\n  const old = Object.prototype.hasOwnProperty.call(map, key) ? map[key] : undefined;\n  if (key === \"__proto__\") Object.defineProperty(map, key, { value, writable: true, enumerable: true, configurable: true });\n  else map[key] = value;\n  return old;\n}"
        }
        "at" => {
            "function $at<T>(items: readonly T[], at: number, item: T): readonly T[] {\n  const out = items.slice();\n  out[at] = item;\n  return out;\n}"
        }
        "int" => {
            "function $int(value: number): number {\n  if (Number.isSafeInteger(value)) return value;\n  throw new RangeError(`Int overflow: ${value} is outside ±(2^53 − 1), where an Int is exact on the JS backend`);\n}"
        }
        // A dictionary's key written in place: `"__proto__"` as an own key (`map[k] = v` would set
        // the object's prototype instead), any other by plain assignment.
        "put" => {
            "function $put<V>(map: Record<string, V>, key: string, value: V): void {\n  if (key === \"__proto__\") Object.defineProperty(map, key, { value, writable: true, enumerable: true, configurable: true });\n  else map[key] = value;\n}"
        }
        "own" => {
            "function $own<V>(map: Readonly<Record<string, V>> | null | undefined, key: string): V | undefined {\n  return map != null && Object.prototype.hasOwnProperty.call(map, key) ? map[key] : undefined;\n}"
        }
        "get" => {
            "function $get<T>(items: readonly T[], index: number): T {\n  if (index >= 0 && index < items.length) return items[index] as T;\n  throw new RangeError(`Index out of range: ${index} is not in 0..<${items.length}`);\n}"
        }
        "json" => {
            "function $json(value: unknown, key: string | number): unknown {\n  if (typeof key === \"number\") return Array.isArray(value) ? (value[key] ?? undefined) : undefined;\n  return value !== null && typeof value === \"object\" && !Array.isArray(value) && Object.prototype.hasOwnProperty.call(value, key)\n    ? ((value as Record<string, unknown>)[key] ?? undefined)\n    : undefined;\n}"
        }
        "unwrap" => {
            "function $unwrap<T>(value: T | null | undefined): T {\n  if (value == null) throw new TypeError(\"Unexpectedly found none while unwrapping an optional (`!`)\");\n  return value;\n}"
        }
        "cast" => {
            "function $cast<T extends string>(value: unknown, values: readonly T[]): T {\n  if ((values as readonly unknown[]).includes(value)) return value as T;\n  throw new TypeError(`${JSON.stringify(value)} is not one of ${values.map((v) => JSON.stringify(v)).join(\", \")} (\\`as!\\`)`);\n}"
        }
        "toInt" => {
            "function $toInt(text: string): number | undefined {\n  const value = Number(text.trim());\n  return text.trim() !== \"\" && Number.isSafeInteger(value) ? value : undefined;\n}"
        }
        "toFloat" => {
            "function $toFloat(text: string): number | undefined {\n  const value = Number(text.trim());\n  return text.trim() !== \"\" && !Number.isNaN(value) ? value : undefined;\n}"
        }
        "index" => {
            "function $index(index: number): number | undefined {\n  return index < 0 ? undefined : index;\n}"
        }
        // A `@rest` field's value: the struct's object less its named keys, each an own key (a wire
        // `"__proto__"` too: `fromEntries` defines it, where `out[key] =` would set the prototype).
        "rest" => {
            "function $rest(value: object, named: readonly string[]): Readonly<Record<string, unknown>> {\n  return Object.fromEntries(Object.entries(value).filter(([key]) => !named.includes(key)));\n}"
        }
        "errorField" => {
            "function $errorField(error: unknown, name: \"message\" | \"name\"): string {\n  if (typeof error !== \"object\" || error === null) return String(error);\n  const value = (error as Record<string, unknown>)[name];\n  if (typeof value === \"string\") return value;\n  const kind = (error as { kind?: unknown }).kind;\n  if (typeof kind === \"string\") return kind;\n  return name === \"name\" ? (error.constructor?.name ?? \"Error\") : String(error);\n}"
        }
        "errorFieldOpt" => {
            "function $errorFieldOpt(error: unknown, name: \"message\" | \"name\"): string | undefined {\n  return error == null ? undefined : $errorField(error, name);\n}"
        }
        "rawCase" => {
            "function $rawCase<T>(value: unknown, values: readonly T[]): T | undefined {\n  return (values as readonly unknown[]).includes(value) ? (value as T) : undefined;\n}"
        }
        "sorted" => {
            "function $sorted<T>(items: readonly T[], before: (a: T, b: T) => boolean): readonly T[] {\n  return [...items].sort((a, b) => (before(a, b) ? -1 : before(b, a) ? 1 : 0));\n}"
        }
        "inserting" => {
            "function $inserting<T>(items: readonly T[], item: T, at: number): readonly T[] {\n  return [...items.slice(0, at), item, ...items.slice(at)];\n}"
        }
        "removing" => {
            "function $removing<T>(items: readonly T[], at: number): readonly T[] {\n  return [...items.slice(0, at), ...items.slice(at + 1)];\n}"
        }
        "mapDeleting" => {
            "function $mapDeleting<K, V>(map: ReadonlyMap<K, V>, key: K): ReadonlyMap<K, V> {\n  const copy = new Map(map);\n  copy.delete(key);\n  return copy;\n}"
        }
        "setDeleting" => {
            "function $setDeleting<T>(set: ReadonlySet<T>, value: T): ReadonlySet<T> {\n  const copy = new (set.constructor as new (s: ReadonlySet<T>) => Set<T>)(set);\n  copy.delete(value);\n  return copy;\n}"
        }
        "setInserting" => {
            "function $setInserting<T>(set: ReadonlySet<T>, value: T): ReadonlySet<T> {\n  const copy = new (set.constructor as new (s: ReadonlySet<T>) => Set<T>)(set);\n  copy.add(value);\n  return copy;\n}"
        }
        "without" => {
            "function $without<V>(map: Readonly<Record<string, V>>, key: string): Readonly<Record<string, V>> {\n  const { [key]: _, ...rest } = map;\n  return rest;\n}"
        }
        "mapOption" => {
            "function $mapOption<T, U>(value: T | null | undefined, f: (value: T) => U): U | undefined {\n  return value == null ? undefined : f(value);\n}"
        }
        "mapResult" => {
            "function $mapResult<T, U, E>(result: $Result<T, E>, f: (value: T) => U): $Result<U, E> {\n  return result.ok ? { ok: true, value: f(result.value) } : result;\n}"
        }
        "mapErr" => {
            "function $mapErr<T, E, F>(result: $Result<T, E>, f: (error: E) => F): $Result<T, F> {\n  return result.ok ? result : { ok: false, error: f(result.error) };\n}"
        }
        "unwrapOr" => {
            "function $unwrapOr<T, E>(result: $Result<T, E>, fallback: T): T {\n  return result.ok ? result.value : fallback;\n}"
        }
        "okValue" => {
            "function $okValue<T, E>(result: $Result<T, E>): T | undefined {\n  return result.ok ? result.value : undefined;\n}"
        }
        "cancellation" => {
            "function $cancellation(signal: AbortSignal | undefined): Promise<void> {\n  return new Promise((resolve) => {\n    if (signal === undefined || signal.aborted) resolve();\n    else signal.addEventListener(\"abort\", () => resolve(), { once: true });\n  });\n}"
        }
        "sortedNatural" => {
            "function $sortedNatural<T>(items: readonly T[]): readonly T[] {\n  return [...items].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));\n}"
        }
        "minOf" => {
            "function $minOf<T extends {}>(items: readonly T[]): T | undefined {\n  let out: T | undefined;\n  for (const item of items) if (out === undefined || item < out) out = item;\n  return out;\n}"
        }
        "maxOf" => {
            "function $maxOf<T extends {}>(items: readonly T[]): T | undefined {\n  let out: T | undefined;\n  for (const item of items) if (out === undefined || item > out) out = item;\n  return out;\n}"
        }
        "dropLast" => {
            "function $dropLast<T>(items: readonly T[], n: number): readonly T[] {\n  return items.slice(0, Math.max(0, items.length - Math.max(0, n)));\n}"
        }
        "suffix" => {
            "function $suffix<T>(items: readonly T[], n: number): readonly T[] {\n  return n <= 0 ? [] : items.slice(Math.max(0, items.length - n));\n}"
        }
        "compact" => {
            "function $compact<T>(items: readonly (T | null | undefined)[]): readonly T[] {\n  return items.filter((item): item is T => item != null);\n}"
        }
        _ => "",
    }
}

/// The module of the icon set's glyph `name` (`@oxy.so/bloom/icons/RiTeamLine`), interned: the
/// set is finite, so each path is made once per process.
fn bottom_tab(expr: &Expr) -> Option<(&Expr, &Expr, String, Span)> {
    let ExprKind::Call(tab) = &expr.kind else { return None };
    if !matches!(&tab.callee.kind, ExprKind::Name(name) if name == "Tab") {
        return None;
    }
    let field = |key: &str| {
        tab.args.iter().find(|a| a.label.as_ref().is_some_and(|label| label.name == key)).map(|a| &a.value)
    };
    let icon = field("icon")?;
    let ExprKind::Str { parts, .. } = &icon.kind else { return None };
    let [StrPart::Text(name)] = parts.as_slice() else { return None };
    let glyph = crate::bloomui::icon_component(name);
    crate::bloomui::icon_exists(&glyph).then_some((field("title")?, field("route")?, glyph, icon.span))
}

fn icon_module(name: &str) -> &'static str {
    use std::sync::{Mutex, OnceLock};
    static MODULES: OnceLock<Mutex<HashSet<&'static str>>> = OnceLock::new();
    let path = format!("@oxy.so/bloom/icons/{name}");
    let mut set = MODULES.get_or_init(Default::default).lock().expect("the icon modules");
    if let Some(found) = set.get(path.as_str()) {
        return found;
    }
    let leaked: &'static str = Box::leak(path.into_boxed_str());
    set.insert(leaked);
    leaked
}

impl<'a> Emitter<'a> {
    /// `@Environment(\.openURL)`: the built-in action, not an app's key of that name.
    fn open_url(&self, state: &StateDecl) -> bool {
        state.attr == StateAttr::Env
            && self.ck.env_keys.get(&state.span) == Some(&None)
            && matches!(&state.value.kind, ExprKind::KeyPath { path, .. }
                if path.first().is_some_and(|p| p.name == "openURL"))
    }

    /// `@Environment(\.pathname)`, the built-in value (not an app's key of that name).
    fn pathname_key(&self, state: &StateDecl) -> bool {
        state.attr == StateAttr::Env
            && self.ck.env_keys.get(&state.span) == Some(&None)
            && matches!(&state.value.kind, ExprKind::KeyPath { path, .. }
                if matches!(path.as_slice(), [key] if key.name == "pathname"))
    }

    /// `@Environment(\.locale)`, the built-in value (not an app's key of that name).
    fn locale_key(&self, state: &StateDecl) -> bool {
        state.attr == StateAttr::Env
            && self.ck.env_keys.get(&state.span) == Some(&None)
            && matches!(&state.value.kind, ExprKind::KeyPath { path, .. }
                if matches!(path.as_slice(), [key] if key.name == "locale"))
    }

    /// `@Environment(\.safeAreaInsets)` or `\.contentInsets`, the built-in values (not an app's
    /// key of that name): the DOM runtime's getter that reads it, `safeAreaInsets` or
    /// `contentInsets`.
    fn insets_key(&self, state: &StateDecl) -> Option<&'static str> {
        if state.attr != StateAttr::Env || self.ck.env_keys.get(&state.span) != Some(&None) {
            return None;
        }
        let ExprKind::KeyPath { path, .. } = &state.value.kind else { return None };
        // Only the whole key (`\.safeAreaInsets`), never a longer path that starts with it.
        match path.as_slice() {
            [key] if key.name == "safeAreaInsets" => Some("safeAreaInsets"),
            [key] if key.name == "contentInsets" => Some("contentInsets"),
            _ => None,
        }
    }

    fn import_name(&mut self, module: &'static str, name: &str) {
        // A language value from the entry that exports it (`toElement` from `/core`, `Command`
        // from `/command`), never the root, which re-exports every one: a module carries the
        // families it draws, on native too, where nothing is tree-shaken.
        let module = if module == LANGUAGE {
            let base = name.split(" as ").next().unwrap_or(name).trim();
            bloom_language_compiler::entries::module_of(base)
        } else {
            module
        };
        self.imports.entry(module).or_default().insert(name.to_string());
    }

    /// A string helper (`characterCount`, `characterSlice`): from the language's `/text`, which
    /// loads nothing but the strings and their break table, in every file (one copy per app).
    fn import_text(&mut self, name: &str) {
        self.import_name(LANGUAGE, name);
    }

    fn header(&mut self) -> Frag {
        let mut out = Frag::default();
        let compiler = self.imports.remove("react/compiler-runtime");
        if compiler.is_some() {
            out.s("// @ts-expect-error: React's types hide the compiler runtime, which only compiled code calls.\n");
            out.s("import { c as $c } from \"react/compiler-runtime\";\n");
        }
        for (module, names) in &self.imports {
            // A name the module imports itself from there is that binding already (`import {
            // useState } from "react"` beside a hook-local `@State var`).
            let names: Vec<&str> = names
                .iter()
                .map(String::as_str)
                .filter(|name| !self.user_imports.contains(&(module.to_string(), name.to_string())))
                .collect();
            if names.is_empty() {
                continue;
            }
            out.s(&format!("import {{ {} }} from {};\n", names.join(", "), string_literal(module)));
        }
        for (module, names) in &self.default_imports {
            let names: Vec<&str> = names.iter().map(String::as_str).collect();
            out.s(&format!("import {{ {} }} from {};\n", names.join(", "), string_literal(module)));
        }
        if !self.dom_imports.is_empty() {
            let (types, values): (Vec<&String>, Vec<&String>) =
                self.dom_imports.iter().partition(|n| matches!(n.as_str(), "Node" | "Value"));
            // The React interop host's names (`$reactView`) are `/dom/react`'s.
            let (react, values): (Vec<&String>, Vec<&String>) =
                values.into_iter().partition(|n| crate::dom_runtime::REACT_NAMES.contains(&n.as_str()));
            // The development tools' (`$devAt`) are `/dom/dev`'s, which only `bloom dev web` serves.
            let (dev, values): (Vec<&String>, Vec<&String>) =
                values.into_iter().partition(|n| crate::dom_runtime::DEV_NAMES.contains(&n.as_str()));
            if !dev.is_empty() {
                let names: Vec<&str> = dev.iter().map(|n| n.as_str()).collect();
                out.s(&format!(
                    "import {{ {} }} from {};\n",
                    names.join(", "),
                    string_literal(crate::dom_runtime::DEV)
                ));
            }
            if !react.is_empty() {
                let names: Vec<&str> = react.iter().map(|n| n.as_str()).collect();
                out.s(&format!(
                    "import {{ {} }} from {};\n",
                    names.join(", "),
                    string_literal(crate::dom_runtime::REACT)
                ));
            }
            if !values.is_empty() {
                let names: Vec<&str> = values.iter().map(|n| n.as_str()).collect();
                out.s(&format!(
                    "import {{ {} }} from {};\n",
                    names.join(", "),
                    string_literal(crate::dom_runtime::MODULE)
                ));
            }
            if !types.is_empty() {
                out.s(&format!(
                    "import type {{ {} }} from {};\n",
                    types.iter().map(|n| n.as_str()).collect::<Vec<_>>().join(", "),
                    string_literal(crate::dom_runtime::MODULE)
                ));
            }
        }
        for (module, names) in &self.extern_imports {
            let (whole, names): (Vec<&String>, Vec<&String>) =
                names.iter().partition(|name| name.starts_with("* as "));
            for ns in whole {
                out.s(&format!("import {ns} from {};\n", string_literal(module)));
            }
            if !names.is_empty() {
                let names: Vec<&str> = names.iter().map(|n| n.as_str()).collect();
                out.s(&format!("import {{ {} }} from {};\n", names.join(", "), string_literal(module)));
            }
        }
        for (module, names) in &self.type_imports {
            let names: Vec<String> = names.iter().map(|n| crate::nested::js(n).into_owned()).collect();
            out.s(&format!("import type {{ {} }} from {};\n", names.join(", "), string_literal(module)));
        }
        for family in &self.families {
            out.s(&format!("import {};\n", string_literal(&format!("{LANGUAGE}/{family}"))));
        }
        out
    }

    /// `__extern0.a`, a read of an extern module's package (`crate::externs`): the name
    /// `__extern0$a`, imported alone from the package. A name that is no JS identifier is read
    /// from the namespace, imported whole.
    fn extern_member(&mut self, object: &Expr, name: &Ident) -> Option<Frag> {
        let ExprKind::Name(ns) = &object.kind else { return None };
        let specifier = self.extern_modules.get(ns)?.clone();
        let names = self.extern_imports.entry(specifier).or_default();
        if is_ident(&name.name) {
            let local = format!("{ns}${}", name.name);
            names.insert(format!("{} as {local}", name.name));
            Some(Frag::at(name.span, local))
        } else {
            names.insert(format!("* as {ns}"));
            None
        }
    }

    /// The family a language modifier draws with, imported for its effect (`families`).
    fn modifier_family(&mut self, name: &str) {
        let table = bloom_language_compiler::spec::MODIFIER_FAMILIES;
        if let Ok(at) = table.binary_search_by(|(kind, _)| (*kind).cmp(name)) {
            self.families.insert(table[at].1);
        }
    }

    /// Whether `callee` names a view of an `import lazy`.
    fn lazy_callee(&self, callee: &Expr) -> bool {
        matches!(self.ck.names.get(&callee.id), Some(NameRes::Local(l)) if self.ck.lazy_views.contains(l))
    }

    /// `import lazy { X } from "./X"`: one component per view, its module loaded by a plain
    /// `import()` when it is first drawn or preloaded (`lazyView`, memoised), so the module is
    /// a chunk of its own on the web and a static require on native (Metro inlines `import()`).
    fn lazy_import(&mut self, import: &Import) -> Frag {
        let ImportKind::Named(specs) = &import.kind else { return Frag::default() };
        let mut out = Frag::default();
        for spec in specs.iter().filter(|spec| !spec.type_only) {
            self.import_name(LANGUAGE, "lazyView");
            let (name, local) = (crate::nested::js(&spec.name.name), crate::nested::js(&spec.local().name));
            out.mark(import.span);
            out.s(&format!(
                "const {local} = lazyView(() => import({}).then(($module) => $module.{name}));\n",
                string_literal(&import.source)
            ));
        }
        out
    }

    fn import(&mut self, import: &Import) -> Frag {
        if matches!(import.kind, ImportKind::Module(_)) {
            return Frag::default();
        }
        if import.lazy {
            if self.options.renderer == crate::Renderer::Dom {
                self.diagnostics.push(
                    crate::diagnostic::Diagnostic::error("B0960", import.span, "the DOM renderer does not draw a lazy view (`import lazy`) yet")
                        .label("not drawn by the DOM renderer")
                        .help("build this module for React (`--renderer react`), or add it to the DOM runtime (ADR 0004)")
                        .toolchain("the-dom-renderer"),
                );
                return Frag::default();
            }
            return self.lazy_import(import);
        }
        // The DOM renderer draws Bloom's glyphs from its own table (`/dom/glyphs`), one
        // export each, never the React components `@oxy.so/bloom/icons/<Name>` are.
        let specifier = match import.source.as_str() {
            source
                if self.options.renderer == crate::Renderer::Dom
                    && source.starts_with("@oxy.so/bloom/icons/") =>
            {
                crate::dom_runtime::GLYPHS
            }
            "bloom/data" => DATA,
            "bloom/router" => ROUTER,
            "bloom/motion" => LANGUAGE,
            // JS's own globals: named in the file, imported from nowhere.
            "js" => return Frag::default(),
            other => other,
        };
        // A glyph the file imports itself (`import { RiLink } from "@oxy.so/bloom/icons/RiLink"`, which `Icon(.link)` writes) is one of the DOM's table (`/dom/glyphs`),
        // imported with the glyphs the file names by token (`let g: Glyph = .link`): by one route, so a module never declares a name twice.
        if specifier == crate::dom_runtime::GLYPHS
            && !import.public
            && let ImportKind::Named(specs) = &import.kind
            && specs.iter().all(|spec| spec.alias.is_none() && !spec.type_only)
        {
            for spec in specs {
                self.imports.entry(crate::dom_runtime::GLYPHS).or_default().insert(spec.name.name.clone());
            }
            return Frag::default();
        }
        // An extern module's package: only the names the module reads are imported, where
        // they are read (`extern_member`), so a bundler drops the package's other exports.
        if let ImportKind::Namespace(ns) = &import.kind
            && crate::externs::is_namespace(&ns.name)
            && !import.public
        {
            self.extern_modules.insert(ns.name.clone(), specifier.to_string());
            return Frag::default();
        }
        // `public import { X, Y as Z } from "./M"`: TS's `export { X, Y as Z } from "./M"` (a
        // type as `type X`), and the file's own import of the names besides (`default` is no
        // binding of the file's).
        if import.public
            && let ImportKind::Named(specs) = &import.kind
        {
            let parts: Vec<String> = specs
                .iter()
                .map(|spec| {
                    let kind = if spec.type_only || self.ck.type_only_imports.contains(&spec.span) {
                        "type "
                    } else {
                        ""
                    };
                    let (name, local) =
                        (crate::nested::js(&spec.name.name), crate::nested::js(&spec.local().name));
                    if local == name { format!("{kind}{name}") } else { format!("{kind}{name} as {local}") }
                })
                .collect();
            let mut out = Frag::at(
                import.span,
                format!("export {{ {} }} from {};\n", parts.join(", "), string_literal(specifier)),
            );
            let own: Vec<ImportSpec> = specs.iter().filter(|s| s.name.name != "default").cloned().collect();
            if !own.is_empty() {
                let plain = Import { kind: ImportKind::Named(own), public: false, ..import.clone() };
                out.f(self.import(&plain));
            }
            return out;
        }
        // The language's root, written (`import { opacity } from "@oxy.so/bloom-language"`): each
        // value from the entry that exports it, as the compiler's own imports are, so the file
        // never loads the root's every family (`import_name`). Its types are erased: the root's.
        if specifier == LANGUAGE
            && let ImportKind::Named(specs) = &import.kind
        {
            for spec in specs {
                let name = match &spec.alias {
                    Some(alias) => format!("{} as {}", spec.name.name, alias.name),
                    None => spec.name.name.clone(),
                };
                if spec.type_only {
                    self.type_imports.entry(LANGUAGE.into()).or_default().insert(name);
                } else {
                    self.import_name(LANGUAGE, &name);
                }
            }
            return Frag::default();
        }
        let mut out = Frag::at(import.span, "import ");
        match &import.kind {
            ImportKind::Module(_) => {}
            ImportKind::Namespace(name) => {
                out.s(&format!("* as {}", js_name(&name.name)));
            }
            ImportKind::Named(specs) => {
                // An extension member (`T$m`) is imported where `.m` is written; only the
                // ones the checker resolved are kept.
                let used: HashSet<&str> = self
                    .ck
                    .calls
                    .values()
                    .filter_map(|c| match c {
                        CallRes::Extension { func, .. } => Some(&**func),
                        _ => None,
                    })
                    .chain(self.ck.fields.values().filter_map(|f| match f {
                        FieldRes::Extension(func) | FieldRes::Static(func) | FieldRes::StaticGet(func) => {
                            Some(&**func)
                        }
                        _ => None,
                    }))
                    // `e as? T` and `catch let e as T`: `T$$cast`.
                    .chain(self.ck.casts.values().chain(self.ck.catch_casts.values()).map(|f| &**f))
                    // `Box(0)`: the class's `init` (`Box$$init`).
                    .chain(self.ck.names.values().filter_map(|n| match n {
                        NameRes::Local(l) if self.ck.locals[*l].name.contains("$$init") => {
                            Some(self.ck.locals[*l].name.as_str())
                        }
                        _ => None,
                    }))
                    .collect();
                // What the checker resolved a name to (`FeedModel$$init` for `FeedModel(…)`), and
                // the witnesses a generic call passes (`Page$$codec(Post$$self)`, `Post$$Titled`).
                let mut named: HashSet<String> = self
                    .ck
                    .names
                    .values()
                    .map(|NameRes::Local(l)| self.ck.locals[*l].name.clone())
                    .filter(|n| n.contains('$'))
                    .collect();
                for witnesses in self.ck.witness_args.values() {
                    for witness in witnesses.iter().flatten() {
                        match witness {
                            WitnessArg::Codec(text) => named.extend(
                                text.split(|c: char| !(c.is_alphanumeric() || c == '$' || c == '_'))
                                    .filter(|w| w.contains('$'))
                                    .map(str::to_string),
                            ),
                            WitnessArg::Conformance { ty, protocol } => {
                                named.insert(crate::extensions::mangle(ty, protocol, true));
                            }
                            _ => {}
                        }
                    }
                }
                for (def, protocol) in self.ck.packs.values().chain(self.ck.existential_casts.values()) {
                    named.insert(crate::extensions::mangle(
                        &self.ck.defs[*def].name,
                        &self.ck.defs[*protocol].name,
                        true,
                    ));
                }
                // A module name the compiler imported for a word the file writes (no import of
                // its own: `span` is the first use), where every use of that word is a local of
                // the same name (`let c = …` beside another file's `func c`): not imported.
                let synthesized = import.span == import.source_span;
                let mut frames: HashMap<&str, (bool, bool)> = HashMap::default();
                // `@Environment(\.session)`: the key is a module name the attribute reads.
                for key in self.ck.env_keys.values().flatten() {
                    frames.entry(self.ck.locals[*key].name.as_str()).or_default().0 = true;
                }
                for NameRes::Local(l) in self.ck.names.values() {
                    let local = &self.ck.locals[*l];
                    let entry = frames.entry(local.name.as_str()).or_default();
                    if local.frame == 0 && local.view.is_none() {
                        entry.0 = true;
                    } else {
                        entry.1 = true;
                    }
                }
                let shadowed =
                    |name: &str| frames.get(name).is_some_and(|(module, local)| *local && !*module);
                // `push(href:)`, `replace(href:)`: the router's, never the standard library's
                // `push(route)` the word was imported for, when no use of it is that one.
                let href_moves: HashSet<&str> = self
                    .ck
                    .calls
                    .values()
                    .filter_map(|c| match c {
                        CallRes::NavigateHref { replace } => Some(if *replace { "replace" } else { "push" }),
                        _ => None,
                    })
                    .collect();
                let specs: Vec<&ImportSpec> = specs
                    .iter()
                    .filter(|spec| {
                        let name = spec.name.name.as_str();
                        if synthesized && !spec.type_only && spec.alias.is_none() && shadowed(name) {
                            return false;
                        }
                        if synthesized
                            && !spec.type_only
                            && spec.alias.is_none()
                            && href_moves.contains(name)
                            && !frames.contains_key(name)
                        {
                            return false;
                        }
                        // Built for the DOM, a keyed query's hook is typed by the checker and
                        // never called: its reader with no renderer runs in its place
                        // (`dom_observe`), so the module does not import it.
                        if self.options.renderer == crate::Renderer::Dom
                            && crate::codable::is_synthetic(spec.span)
                            && crate::model::query_observer(name).is_some()
                        {
                            return false;
                        }
                        // A codec offered for a witness is kept only where one is passed.
                        let codec = match crate::extensions::demangle(name) {
                            Some((_, "self" | "codec" | "init", true)) => true,
                            // A conformance's witness (`Post$$Titled`): where a call passes it.
                            Some((_, member, true)) => member.starts_with(|c: char| c.is_ascii_uppercase()),
                            _ => false,
                        };
                        !name.contains('$')
                            || used.contains(name)
                            || named.contains(name)
                            || (crate::codable::is_synthetic(spec.span) && !codec)
                    })
                    .collect();
                if specs.is_empty() {
                    return Frag::default();
                }
                // A class this file constructs (`Dictation()` with no `init`: `new Dictation()`) is imported as a value, though a
                // type is all its name stands for in the declarations.
                let constructed: HashSet<String> = self
                    .ck
                    .calls
                    .values()
                    .filter_map(|call| match call {
                        CallRes::New(def) => Some(self.ck.defs[*def].name.clone()),
                        _ => None,
                    })
                    .collect();
                let parts: Vec<String> = specs
                    .iter()
                    .map(|spec| {
                        let local = spec.local();
                        let kind = if (spec.type_only || self.ck.type_only_imports.contains(&spec.span))
                            && !(spec.local().name == spec.name.name && constructed.contains(&spec.name.name))
                        {
                            "type "
                        } else {
                            ""
                        };
                        let (name, local) =
                            (crate::nested::js(&spec.name.name), crate::nested::js(&local.name));
                        if local == name {
                            format!("{kind}{name}")
                        } else {
                            format!("{kind}{name} as {local}")
                        }
                    })
                    .collect();
                out.s(&format!("{{ {} }}", parts.join(", ")));
            }
        }
        out.s(&format!(" from {};\n", string_literal(specifier)));
        out
    }

    // ---- types ------------------------------------------------------------

    /// An owned `var`'s type (`crate::cow`): its array or record is TS's mutable one.
    fn ts_mutable(&mut self, ty: &Ty) -> String {
        match ty {
            Ty::List(t) => format!("{}[]", self.ts_operand(t)),
            Ty::Map(v) => format!("Record<string, {}>", self.ts_type(v)),
            Ty::Dict(k, v) => format!("Map<{}, {}>", self.ts_type(k), self.ts_type(v)),
            Ty::Set(t) => format!("Set<{}>", self.ts_type(t)),
            other => self.ts_type(other),
        }
    }

    /// The owned `var` (`crate::cow`) a `var` statement declares, by its name's span.
    fn owned_local(&self, name: Span) -> Option<LocalId> {
        self.cow.owned.iter().copied().find(|l| self.ck.locals[*l].span == name)
    }

    fn ts_type(&mut self, ty: &Ty) -> String {
        match ty {
            Ty::Int | Ty::Float => "number".into(),
            Ty::Bool => "boolean".into(),
            Ty::Str => "string".into(),
            Ty::Unit => "undefined".into(),
            Ty::Never => "never".into(),
            Ty::JsError => "Error".into(),
            Ty::Date => "Date".into(),
            Ty::List(t) if self.fresh_lists => format!("{}[]", self.ts_operand(t)),
            Ty::List(t) => format!("readonly {}[]", self.ts_operand(t)),
            Ty::Map(v) => format!("Readonly<Record<string, {}>>", self.ts_type(v)),
            Ty::JsMap(k, v) | Ty::Dict(k, v) => {
                format!("ReadonlyMap<{}, {}>", self.ts_type(k), self.ts_type(v))
            }
            Ty::Set(t) => format!("ReadonlySet<{}>", self.ts_type(t)),
            // A range's bounds (its closedness is Bloom's to check).
            Ty::Range(t, _) => {
                let bound = self.ts_type(t);
                format!("{{ readonly lowerBound: {bound}; readonly upperBound: {bound} }}")
            }
            // `(key: K, value: V)`: TS's labelled tuple, `readonly [key: K, value: V]`.
            Ty::Tuple(items, crate::types::Labels(Some(labels))) => {
                let parts: Vec<String> = items
                    .iter()
                    .zip(labels.iter())
                    .map(|(t, label)| format!("{}: {}", js_name(label), self.ts_type(t)))
                    .collect();
                format!("readonly [{}]", parts.join(", "))
            }
            Ty::Tuple(items, _) => {
                format!("readonly [{}]", items.iter().map(|t| self.ts_type(t)).collect::<Vec<_>>().join(", "))
            }
            // TS's `void | Promise<void>`: a callback that may finish later.
            Ty::Option(t) if matches!(&**t, Ty::Promise(v) if **v == Ty::Unit) => {
                "Promise<void> | void".into()
            }
            Ty::Option(t) => format!("{} | undefined", self.ts_operand(t)),
            Ty::Any(def) => js_name(&self.ck.defs[*def].name),
            Ty::Result(a, b) => {
                self.uses_result = true;
                format!("$Result<{}, {}>", self.ts_type(a), self.ts_type(b))
            }
            Ty::Adt(def, args) => {
                let d = &self.ck.defs[*def];
                let base = match &d.origin {
                    Origin::Record => {
                        let fields: Vec<String> = d
                            .fields()
                            .iter()
                            .map(|f| {
                                let optional = if f.default == FieldDefault::Undefined { "?" } else { "" };
                                format!("{}{optional}: {}", prop_key(&f.name), self.ts_type(&f.ty))
                            })
                            .collect();
                        format!("{{ {} }}", fields.join("; "))
                    }
                    Origin::Local => js_name(&d.name),
                    Origin::Bloom { specifier } => {
                        if !self.ck.type_imports.contains(&d.name) {
                            self.type_imports.entry(specifier.clone()).or_default().insert(d.name.clone());
                        }
                        js_name(&d.name)
                    }
                    Origin::Ts { path } => {
                        if !self.alias_body
                            && let Some(alias) = self.ck.foreign_aliases.get(path)
                        {
                            alias.clone()
                        } else if self.ck.type_imports.contains(&d.name) {
                            d.name.clone()
                        } else {
                            path.clone()
                        }
                    }
                };
                if args.is_empty() || matches!(d.origin, Origin::Ts { .. }) {
                    base
                } else {
                    format!("{base}<{}>", args.iter().map(|t| self.ts_type(t)).collect::<Vec<_>>().join(", "))
                }
            }
            Ty::Partial(inner) => format!("Partial<{}>", self.ts_type(inner)),
            Ty::KeyPath(root, value, _) => {
                self.uses_key_path = true;
                format!("$KeyPath<{}, {}>", self.ts_type(root), self.ts_type(value))
            }
            Ty::Fn(f) => {
                // A callback's parameters are what Bloom hands it: nodes, never an element.
                let slots = std::mem::replace(&mut self.slot_inputs, false);
                // A declared prop's callback is handed fresh lists (its parameters only).
                let fresh = std::mem::replace(&mut self.fresh_lists, slots);
                // A declared alias TS calls too (a test's `renderPost(post, depth)`): its trailing
                // optional parameters are TS's optional ones, as TS wrote them. A callback TS only
                // writes keeps them required (its parameter is not `| undefined` for TS's body).
                let trailing = if std::mem::take(&mut self.alias_decl) {
                    f.params.iter().rev().take_while(|p| !p.rest && matches!(p.ty, Ty::Option(_))).count()
                } else {
                    0
                };
                let first_trailing = f.params.len() - trailing;
                let params: Vec<String> = f
                    .params
                    .iter()
                    .enumerate()
                    .map(|(i, p)| {
                        let name = p.name.clone().map_or(format!("p{i}"), |n| js_name(&n));
                        if p.rest {
                            return format!("...{name}: {}[]", self.ts_type(&p.ty));
                        }
                        let optional = if p.optional || i >= first_trailing { "?" } else { "" };
                        // `(@jsNull String?) -> Void`: TS's `string | null`.
                        if p.null
                            && let Ty::Option(inner) = &p.ty
                        {
                            return format!("{name}{optional}: {} | null", self.ts_type(inner));
                        }
                        format!("{name}{optional}: {}", self.ts_type(&p.ty))
                    })
                    .collect();
                self.slot_inputs = slots;
                self.fresh_lists = false;
                let ret = self.ts_return(&f.ret, f.is_async);
                self.fresh_lists = fresh;
                format!("({}) => {ret}", params.join(", "))
            }
            Ty::Async(t) | Ty::Promise(t) => format!("Promise<{}>", self.ts_return(t, false)),
            // The DOM renderer's nodes are its runtime's (`Node`), and a binding is a getter's.
            Ty::View(_) if self.options.renderer == crate::Renderer::Dom => {
                self.dom_imports.insert("Node".into());
                "Node".into()
            }
            Ty::Binding(t) if self.options.renderer == crate::Renderer::Dom => {
                let t = self.ts_type(t);
                self.dom_imports.insert("Value".into());
                format!("readonly [Value<{t}>, (value: {t}) => void]")
            }
            // A scroll view, as the language types it (`ScrollView(…)` is a `ScrollViewNode`), so
            // its own modifiers type-check on a prop of it.
            Ty::View(Some("scrollView")) => {
                if !self.ck.type_imports.iter().any(|name| name == "ScrollViewNode") {
                    self.type_imports.entry(LANGUAGE.into()).or_default().insert("ScrollViewNode".into());
                }
                "ScrollViewNode".into()
            }
            Ty::View(_) if self.slot_inputs => {
                self.type_imports.entry(LANGUAGE.into()).or_default().insert("Child".into());
                self.type_imports.entry("react".into()).or_default().insert("ReactElement".into());
                "Child | ReactElement".into()
            }
            Ty::View(_) => {
                self.type_imports.entry(LANGUAGE.into()).or_default().insert("Child".into());
                "Child".into()
            }
            Ty::Binding(t) => {
                self.type_imports.entry(LANGUAGE.into()).or_default().insert("Binding".into());
                format!("Binding<{}>", self.ts_type(t))
            }
            // A colour: a role, a role at an opacity, or an app colour (`Color(hex:)`), as the
            // runtime paints each (React's `InkToken`; a CSS string on the DOM renderer).
            Ty::Strings(set) if set.token && set.name == "color" => {
                if self.options.renderer == crate::Renderer::Dom {
                    return "string".into();
                }
                self.type_imports.entry(LANGUAGE.into()).or_default().insert("InkToken".into());
                "InkToken".into()
            }
            Ty::Strings(set) => set.values.iter().map(|v| string_literal(v)).collect::<Vec<_>>().join(" | "),
            // A `Foreign<"…">` alias the file declares or imports: its name (`foreign_aliases`).
            Ty::Foreign(path) if !self.alias_body && self.ck.foreign_aliases.contains_key(&**path) => {
                self.ck.foreign_aliases[&**path].clone()
            }
            Ty::Foreign(path) if !path.is_empty() && !path.contains("Navigation") => {
                for name in ["ComponentRef", "ComponentProps"] {
                    if path.contains(&format!("{name}<")) {
                        self.type_imports.entry("react".into()).or_default().insert(name.into());
                    }
                }
                path.to_string()
            }
            // `C.Item` (an associated type of `C`): TS's `C$Item`.
            Ty::Param(_, name) => name.replace('.', "$"),
            Ty::Foreign(_) | Ty::Var(_) | Ty::Unknown => "unknown".into(),
        }
    }

    fn ts_operand(&mut self, ty: &Ty) -> String {
        let text = self.ts_type(ty);
        if matches!(ty, Ty::Option(_) | Ty::Fn(_) | Ty::Strings(_)) || !ts_atomic(&text) {
            format!("({text})")
        } else {
            text
        }
    }

    /// A `@jsOptions` function's object type: a field per parameter, by its label, optional when
    /// it has a default. `input`: a declaration's parameter type (`ts_input`).
    fn options_type(&mut self, f: &FnDecl, types: &[Ty], input: bool) -> String {
        let fields: Vec<String> = f
            .params
            .iter()
            .zip(types)
            .map(|(param, ty)| {
                let label = param.label.as_ref().map_or(&param.name.name, |l| &l.name);
                let text = if input { self.ts_input(ty) } else { self.ts_type(ty) };
                format!(
                    "readonly {}{}: {text}",
                    prop_key(label),
                    if param.default.is_some() { "?" } else { "" }
                )
            })
            .collect();
        format!("{{ {} }}", fields.join("; "))
    }

    fn ts_return(&mut self, ty: &Ty, is_async: bool) -> String {
        let inner = if *ty == Ty::Unit { "void".to_string() } else { self.ts_type(ty) };
        if is_async { format!("Promise<{inner}>") } else { inner }
    }

    /// A `@jsNull` function's result: `T | null` for its `T?`.
    fn ts_null_return(&mut self, ty: &Ty, is_async: bool) -> String {
        let inner = match ty {
            Ty::Option(inner) => format!("{} | null", self.ts_type(inner)),
            other => self.ts_type(other),
        };
        if is_async { format!("Promise<{inner}>") } else { inner }
    }

    /// The emitted type of a field: optional fields are written `name?:`. A `let` is `readonly`; a
    /// `var` is a mutable property, its list or string-keyed dictionary a mutable one (`T[]`,
    /// `Record<string, V>`), as a TS reader that writes the struct (a backend's document) has it.
    /// `vars`: the struct is written Swift's way (`Checked::swift_structs`).
    fn ts_field(&mut self, field: &FieldDef, vars: bool) -> String {
        // A fixed `let` (`let paid = false`): its literal is its type.
        if let Some(text) = field.fixed() {
            return format!("readonly {}: {text};", prop_key(&field.name));
        }
        let mutable = vars && field.mutable;
        let readonly = if mutable { "" } else { "readonly " };
        // A field whose default is `none` may be left out (`readonly boosts?: number`), as a TS
        // caller that builds the record does; any other default is written by Bloom's own
        // construction, so it stays required.
        // `@jsNull`: `T | null`, written by Bloom's own construction (a `none` is `null`, never
        // left out). Defaulted to `none` (TS's `boosts?: number | null`), a TS caller may also
        // leave it out, which Bloom reads as `none` too.
        if field.null
            && let Ty::Option(inner) = &field.ty
        {
            let optional = if self.defaults_to_none(field) { "?" } else { "" };
            let ty = self.ts_field_type(inner, mutable);
            return format!("{readonly}{}{optional}: {ty} | null;", prop_key(&field.name));
        }
        let optional = if self.may_be_absent(field) { "?" } else { "" };
        // A declared record's optional view field also takes TS's `null` (`ReactElement | null`),
        // which Bloom draws as nothing, as a view's optional slot does (`ts_input`).
        if self.slot_inputs
            && let Ty::Option(inner) = &field.ty
            && matches!(**inner, Ty::View(_))
        {
            return format!(
                "{readonly}{}{optional}: {} | null;",
                prop_key(&field.name),
                self.ts_type(&field.ty)
            );
        }
        let ty = self.ts_field_type(&field.ty, mutable);
        format!("{readonly}{}{optional}: {ty};", prop_key(&field.name))
    }

    /// A field's type: a `var`'s list, `[String: V]` or tuple (through its optional) is TS's
    /// mutable one, and so is a tuple that is a `var` list's element (`[number, number][]`).
    fn ts_field_type(&mut self, ty: &Ty, mutable: bool) -> String {
        if !mutable {
            return self.ts_type(ty);
        }
        match ty {
            Ty::List(t) if matches!(**t, Ty::Tuple(..)) => format!("{}[]", self.ts_field_type(t, true)),
            Ty::List(t) => format!("{}[]", self.ts_operand(t)),
            Ty::Map(v) => format!("Record<string, {}>", self.ts_type(v)),
            // `var coordinates: (Double, Double)`: `[number, number]` (`[lng: number, lat: number]`).
            Ty::Tuple(items, labels) if !items.is_empty() => {
                let parts: Vec<String> = items
                    .iter()
                    .enumerate()
                    .map(|(i, t)| {
                        let item = self.ts_type(t);
                        match labels.0.as_ref().and_then(|l| l.get(i)) {
                            Some(label) => format!("{}: {item}", js_name(label)),
                            None => item,
                        }
                    })
                    .collect();
                format!("[{}]", parts.join(", "))
            }
            Ty::Option(inner) if matches!(**inner, Ty::List(_) | Ty::Map(_) | Ty::Tuple(..)) => {
                let text = self.ts_field_type(inner, true);
                let text = if ts_atomic(&text) { text } else { format!("({text})") };
                format!("{text} | undefined")
            }
            _ => self.ts_type(ty),
        }
    }

    /// The type a value written to the field `name` of an `owner` is cast to: a Bloom struct's
    /// `var` list (`ts_field_type`), which Bloom's own lists (`readonly T[]`) are not assignable
    /// to. A list Bloom hands over is never written in place by Bloom (a write copies it).
    fn mutable_cast(&mut self, owner: &Ty, name: &str) -> Option<String> {
        let Ty::Adt(def, args) = owner else { return None };
        let d = &self.ck.defs[*def];
        if !matches!(d.kind, DefKind::Struct(_))
            || d.class.is_some()
            || !matches!(d.origin, Origin::Local | Origin::Bloom { .. })
            || !self.ck.swift_structs.contains(def)
        {
            return None;
        }
        let field = d.fields().iter().find(|f| f.name == name)?;
        if !field.mutable {
            return None;
        }
        let null = field.null;
        let ty = substitute(&field.ty, args);
        // A tuple too: TS's `readonly [number, number]` is no `[number, number]`.
        let list = |t: &Ty| matches!(t, Ty::List(_)) || matches!(t, Ty::Tuple(items, _) if !items.is_empty());
        match &ty {
            // `@jsNull var tags: [String]?`: `string[] | null`.
            Ty::Option(inner) if null && list(inner) => {
                Some(format!("{} | null", self.ts_field_type(inner, true)))
            }
            Ty::Option(inner) if list(inner) => Some(self.ts_field_type(&ty, true)),
            _ if list(&ty) => Some(self.ts_field_type(&ty, true)),
            _ => None,
        }
    }

    /// [`Self::mutable_cast`] of each field of `fields`, a path from a `root`.
    fn mutable_casts(&mut self, root: &Ty, fields: &[String]) -> Vec<Option<String>> {
        let mut at = root.clone();
        let mut casts = Vec::new();
        for name in fields {
            casts.push(self.mutable_cast(&at, name));
            at = match &at {
                Ty::Adt(def, args) => self.ck.defs[*def]
                    .fields()
                    .iter()
                    .find(|f| &f.name == name)
                    .map_or(Ty::Unknown, |f| substitute(&f.ty, args)),
                _ => Ty::Unknown,
            };
        }
        casts
    }

    /// A declared input's TS type (a view's prop, a function's parameter): a `T?` also takes
    /// TS's `null`, which Bloom reads as `none` (`openPostEngagement: OpenPostPanel | null`).
    fn ts_input(&mut self, ty: &Ty) -> String {
        let text = self.ts_type(ty);
        if matches!(ty, Ty::Option(_)) { format!("{text} | null") } else { text }
    }

    /// A field whose default is `none` (or TS's absent): its interface key is optional, and a
    /// construction that leaves it out leaves it out of the object.
    fn may_be_absent(&self, field: &FieldDef) -> bool {
        // A `@jsNull` field is `null` when `none`, never left out.
        if field.null && field.ty != Ty::Unknown && matches!(field.ty, Ty::Option(_)) {
            return false;
        }
        self.defaults_to_none(field)
    }

    /// Whether a field's default is `none` (or TS's absent).
    fn defaults_to_none(&self, field: &FieldDef) -> bool {
        match &field.default {
            FieldDefault::Undefined => true,
            FieldDefault::Literal(text) => text == "undefined",
            FieldDefault::Expr(id) => self.defaults.get(id).is_some_and(|e| matches!(e.kind, ExprKind::None)),
            FieldDefault::None | FieldDefault::Foreign { .. } => false,
        }
    }

    // ---- names ------------------------------------------------------------

    /// The name of a view function's own props parameter: `props`, or `$props` in a module that
    /// names something `props` itself (`let props: String`), which `const { props } = props`
    /// would redeclare.
    fn props_param(&self) -> &'static str {
        if self.names.contains("props") { "$props" } else { "props" }
    }

    fn local_name(&self, local: LocalId) -> String {
        if let Some(alias) = self.aliases.get(&local) {
            return alias.clone();
        }
        if let Some(read) = self.dom_local(local) {
            return read;
        }
        if self.ck.whole_props.contains(&local) {
            return self.props_param().into();
        }
        let info = &self.ck.locals[local];
        if let Some(hoisted) = self.hoisted_names.get(&info.span) {
            return hoisted.clone();
        }
        // A forwarded ref is the caller's (an object or a function), read as itself.
        if info.kind == LocalKind::Ref && !self.ck.forwarded_refs.contains(&local) {
            return format!("{}.current", js_name(&info.name));
        }
        if let Some(renamed) = self.ck.renamed.get(&info.span) {
            return renamed.clone();
        }
        // An import is its module's name as it is: no keyword can be one, and a JS global from
        // "js" (`Infinity`, `NaN`, `undefined`) must not be renamed `Infinity_`.
        if matches!(info.kind, LocalKind::Import { .. }) {
            return info.name.clone();
        }
        js_name(&info.name)
    }

    /// The JS name a binding declares: its own, or the one it takes where it shadows (`x$1`).
    fn bound_name(&self, name: &Ident) -> String {
        self.ck.renamed.get(&name.span).cloned().unwrap_or_else(|| js_name(&name.name))
    }

    /// A `@ref` passed to `.ref(x)`: a host view fills it, so it holds `null` when empty.
    fn is_view_ref(&self, local: LocalId) -> bool {
        self.ck
            .ref_objects
            .iter()
            .any(|id| matches!(self.ck.names.get(id), Some(NameRes::Local(l)) if *l == local))
    }

    /// Whether a read of `local` here is of its live value: a live state, read in a function,
    /// closure or `Task` of its view (not in the render, and not in its own updater).
    fn reads_live(&self, local: LocalId) -> bool {
        self.live_depth > 0
            && self.live_off != Some(local)
            && self.view.as_ref().is_some_and(|v| v.live.contains(&local))
    }

    /// A read of `local`: its live value where [`Self::reads_live`], else its name.
    fn read_name(&self, local: LocalId) -> String {
        let name = self.local_name(local);
        if self.reads_live(local) { format!("{name}$live.current") } else { name }
    }

    /// Whether `value` reads a live state where it is read live (`user`, `user.account`): a
    /// condition's subject then takes a `const` of it, as Swift's `if let`/`guard let` binds the
    /// value it read, and not a live path read again after an `await`.
    fn reads_live_path(&self, value: &Expr) -> bool {
        let mut root = value;
        while let ExprKind::Field(inner, _) | ExprKind::OptField(inner, _) | ExprKind::Paren(inner) =
            &root.kind
        {
            root = inner;
        }
        matches!(self.ck.names.get(&root.id), Some(NameRes::Local(local)) if self.reads_live(*local))
    }

    /// A view's `@State`s that an async function or a `Task` reads, and the view's functions
    /// those call (transitively). A closure a render made outlives that render (an `await`, a
    /// task started by a press), so it reads these live, as SwiftUI and Kotlin read state: a
    /// read after a write (`user = found; await readPosts()`) sees the write.
    fn live_states(&self, v: &ViewDecl, members: &[Vec<LocalId>]) -> HashSet<LocalId> {
        let mut states: HashSet<LocalId> = HashSet::default();
        let mut fns: HashMap<LocalId, &FnDecl> = HashMap::default();
        for (member, locals) in v.members.iter().zip(members) {
            match member {
                Member::State(s)
                    if s.attr == StateAttr::State && !self.ck.unique_ids.contains(&s.value.id) =>
                {
                    states.extend(locals.first().copied());
                }
                Member::Fn(f) => {
                    if let Some(local) = locals.first() {
                        fns.insert(*local, f);
                    }
                }
                _ => {}
            }
        }
        if states.is_empty() {
            return HashSet::default();
        }
        // The bodies that run after the render: async functions, and every `Task { }` and
        // `.task { }` anywhere in the view.
        let mut bodies: Vec<&[Stmt]> =
            fns.values().filter(|f| f.is_async).map(|f| f.body.stmts.as_slice()).collect();
        let mut everything: Vec<&Stmt> = v.body.stmts.iter().collect();
        for member in &v.members {
            match member {
                Member::Fn(f) => everything.extend(f.body.stmts.iter()),
                Member::Effect(e) => everything.extend(e.body.stmts.iter()),
                _ => {}
            }
        }
        for stmt in everything {
            crate::analysis::walk_stmt(stmt, &mut |node| {
                let crate::analysis::Node::Expr(e) = node else { return };
                match &e.kind {
                    ExprKind::Task(block) => bodies.push(&block.stmts),
                    ExprKind::Closure(c) if self.ck.closures.get(&c.span).is_some_and(|i| i.is_async) => {
                        bodies.push(&c.body);
                    }
                    // `Task { }`, `.task { }`, an async `.onChange { }`.
                    ExprKind::Call(call) => {
                        let Some(closure) = call.trailing.as_deref() else { return };
                        let spawn = matches!(self.ck.calls.get(&e.id), Some(CallRes::Spawn));
                        let task =
                            matches!(&call.callee.kind, ExprKind::Field(_, name) if name.name == "task");
                        let is_async = self.ck.closures.get(&closure.span).is_some_and(|i| i.is_async);
                        if spawn || task || is_async {
                            bodies.push(&closure.body);
                        }
                    }
                    _ => {}
                }
            });
        }
        let mut live: HashSet<LocalId> = HashSet::default();
        let mut seen: HashSet<LocalId> = HashSet::default();
        while let Some(body) = bodies.pop() {
            let mut called = Vec::new();
            for stmt in body {
                crate::analysis::walk_stmt(stmt, &mut |node| {
                    let crate::analysis::Node::Expr(e) = node else { return };
                    if let ExprKind::Name(_) = e.kind
                        && let Some(NameRes::Local(local)) = self.ck.names.get(&e.id)
                    {
                        if states.contains(local) {
                            live.insert(*local);
                        } else if fns.contains_key(local) {
                            called.push(*local);
                        }
                    }
                });
            }
            for local in called {
                if seen.insert(local) {
                    bodies.push(&fns[&local].body.stmts);
                }
            }
        }
        live
    }

    fn setter(&self, local: LocalId) -> String {
        self.view
            .as_ref()
            .and_then(|v| v.setters.get(&local).cloned())
            .unwrap_or_else(|| format!("set{}", capitalised(&self.ck.locals[local].name)))
    }

    fn temp(&mut self) -> String {
        self.temps += 1;
        format!("$t{}", self.temps - 1)
    }

    fn push_stmt(&mut self, stmt: Frag) {
        self.bufs.last_mut().expect("a buffer").push(stmt);
    }

    // ---- items ------------------------------------------------------------

    fn item(&mut self, index: usize, item: &Item) -> Frag {
        // An extern module's binding is exported too (`crate::externs::is_binding`), so a
        // bundler drops it, and the package's names it reads, once nothing reads it.
        let export = if item.visibility.exported(self.options.modules) || crate::externs::is_binding(item) {
            "export "
        } else {
            ""
        };
        match &item.kind {
            ItemKind::Struct(s) => {
                let mut out = self.struct_decl(s, export);
                if !export.is_empty() {
                    out.s(&self.struct_defaults(s, export, false));
                }
                out
            }
            ItemKind::Enum(e) => {
                let mut out = self.enum_decl(e, export);
                if !export.is_empty() {
                    out.s(&self.enum_values(e, false));
                }
                out
            }
            ItemKind::Alias(a) => {
                let generics = self.generics(&a.generics);
                let ty = self.ck.type_exprs.get(&a.ty.span).cloned().unwrap_or(Ty::Unknown);
                // Its own text, never its name (`foreign_aliases`).
                self.alias_body = true;
                let text = self.ts_type(&ty);
                self.alias_body = false;
                Frag::at(item.span, format!("{export}type {}{generics} = {text};\n", js_name(&a.name.name)))
            }
            // Lowered before checking (`crate::extensions::lower`, `crate::externs::lower`).
            ItemKind::Extension(_) | ItemKind::Extern(_) | ItemKind::Test(_) => Frag::default(),
            ItemKind::Const(c) => {
                // `E.allCases` of a String-raw enum: its raw values, `as const`.
                if let Some(tuple) = self.all_cases_tuple(c) {
                    return Frag::at(
                        item.span,
                        format!(
                            "{export}const {} = [{}] as const;\n",
                            js_name(&c.name.name),
                            tuple.join(", ")
                        ),
                    );
                }
                let local = self.ck.items[&index];
                let ty = self.ck.locals[local].ty.clone();
                let annotation =
                    if c.ty.is_some() { format!(": {}", self.ts_type(&ty)) } else { String::new() };
                let literal = self.ck.literal_consts.contains(&c.value.id);
                let mut value = match &c.value.kind {
                    // `["videos", "following"] as const`, frozen inside in a dev build.
                    ExprKind::List(items) if literal => {
                        let items: Vec<Frag> = items.iter().map(|i| self.expr(i)).collect();
                        let list = Frag::join(items, ", ").wrap("[", "] as const");
                        if self.options.dev { list.wrap("Object.freeze(", ")") } else { list }
                    }
                    _ => self.value_expr(&c.value),
                };
                if literal && !matches!(c.value.kind, ExprKind::List(_)) {
                    value.s(" as const");
                }
                let keyword = if c.mutable { "let" } else { "const" };
                let name = js_name(&c.name.name);
                // `public let EmptyState = EmptyStateView` (a view under a language node's name,
                // which the module's own `EmptyState(…)` still draws, so the node is imported):
                // the binding is the module's own (`EmptyState$module`), exported under its name,
                // beside the node's import (`own_bindings`).
                if self.own_bindings.contains(&c.name.name) {
                    let own = format!("{name}$module");
                    let mut out = Frag::at(item.span, format!("{keyword} {own}{annotation} = "));
                    out.f(value).s(";\n");
                    if !export.is_empty() {
                        out.s(&format!("export {{ {own} as {name} }};\n"));
                    }
                    return out;
                }
                let mut out = Frag::at(item.span, format!("{export}{keyword} {name}{annotation} = "));
                out.f(value).s(";\n");
                out
            }
            ItemKind::Fn(f) => {
                let mut out = Frag::at(item.span, export);
                self.options_fn = self
                    .ck
                    .items
                    .get(&index)
                    .is_some_and(|local| matches!(&self.ck.locals[*local].ty, Ty::Fn(t) if t.options));
                let function = if crate::check::is_hook_name(&f.name.name) && !f.is_async {
                    self.hook_function(f)
                } else {
                    self.function(f, None)
                };
                self.options_fn = false;
                out.f(function);
                out.s("\n");
                out
            }
            ItemKind::View(v) if self.options.renderer == crate::Renderer::Dom => {
                self.dom_view_decl(index, item, v)
            }
            ItemKind::View(v) => self.view_decl(index, item, v),
            ItemKind::Class(c) => self.class_decl(c, export, false, &[]),
            ItemKind::Protocol(p) => self.protocol_decl(p, export),
        }
    }

    /// `useObserved(model, fields)` for the models among `locals` the view reads: it draws
    /// again when one of those fields changes.
    fn subscribe(&mut self, observed: &[(LocalId, Vec<String>)], locals: &[LocalId]) {
        for (local, fields) in observed {
            if !locals.contains(local) || fields.is_empty() {
                continue;
            }
            self.import_name(LANGUAGE, "useObserved");
            let list: Vec<String> = fields.iter().map(|f| string_literal(f)).collect();
            let key = format!("[{}] as const", list.join(", "));
            let fields_name = match self.hoisted_trees.get(&key) {
                Some(name) => name.clone(),
                None => {
                    let name = format!("$fields{}", self.hoisted_trees.len());
                    self.hoisted.push(Frag::of(format!("const {name} = {key};")));
                    self.hoisted_trees.insert(key, name.clone());
                    name
                }
            };
            let version = self.temp();
            let name = self.local_name(*local);
            self.push_stmt(Frag::of(format!("const {version} = useObserved({name}, {fields_name});")));
            if let Some(view) = self.view.as_mut() {
                view.versions.insert(*local, version);
                view.reactive.insert(*local);
            }
        }
    }

    /// A class: a TS class (over `Observable` when it is one) with its fields and their
    /// values; `init` and its members are the lowered functions.
    /// A class: its JS class, or (`declare`) its declaration, a `@jsClass`'s with `declared`, its
    /// members as TS reads them.
    fn class_decl(&mut self, c: &ClassDecl, export: &str, declare: bool, declared: &[String]) -> Frag {
        let Some(def) = self.def_of(&c.name.name) else { return Frag::default() };
        let d = self.ck.defs[def].clone();
        let observable = d.class.as_ref().is_some_and(|k| k.observable);
        let generics = self.generics(&c.generics);
        let mut out = Frag::at(c.name.span, "");
        if declare {
            if observable {
                let module = if self.options.library { crate::LIBRARY_OBSERVABLE } else { LANGUAGE };
                self.type_imports.entry(module.into()).or_default().insert("Observable".into());
            }
            let extends = if observable { " extends Observable" } else { "" };
            let name = js_name(&c.name.name);
            // `@jsClass`: the JS class TS constructs and calls (`new Gate().refresh(…)`), with its
            // public fields only; Bloom's own callers use the functions declared beside it.
            if d.class.as_ref().is_some_and(|k| k.js_class) {
                out.s(&format!("export declare class {name}{extends} {{\n"));
                for member in &c.body.members {
                    if let TypeMemberKind::Stored { name: field, .. } = &member.kind
                        && member.visibility == Visibility::Public
                        && let Some(f) = d.fields().iter().find(|f| f.name == field.name)
                    {
                        let readonly =
                            if matches!(&member.kind, TypeMemberKind::Stored { mutable: false, .. }) {
                                "readonly "
                            } else {
                                ""
                            };
                        out.s(&format!("  {readonly}{}: {};\n", prop_key(&f.name), self.ts_type(&f.ty)));
                    }
                }
                // Its members, spelled out (`js_class_dts_members`).
                for member in declared {
                    out.s(&format!("  {member};\n"));
                }
                out.s("}\n");
                return out;
            }
            out.s(&format!("export interface {name}{generics}{extends} {{\n"));
            for field in d.fields() {
                out.s(&format!("  {}: {};\n", prop_key(&field.name), self.ts_type(&field.ty)));
            }
            out.s(&format!("}}\nexport declare const {name}: new () => {name}{generics};\n"));
            return out;
        }
        let extends = if observable {
            // One class either way: the DOM runtime's, which the React path re-exports, imported
            // from `/dom` on the DOM, where a page without React resolves nothing else.
            if self.options.library {
                self.import_name(crate::LIBRARY_OBSERVABLE, "Observable");
            } else if self.options.renderer == crate::Renderer::Dom {
                self.dom_import("Observable");
            } else {
                self.import_name(LANGUAGE, "Observable");
            }
            " extends Observable"
        } else {
            ""
        };
        out.s(&format!("{export}class {}{generics}{extends} {{\n", js_name(&c.name.name)));
        for field in d.fields() {
            // An owned field (`crate::cow`) is written in place: TS's mutable array or record.
            let ty = if self.cow.fields.contains(&(def, field.name.clone())) {
                self.ts_mutable(&field.ty)
            } else {
                self.ts_type(&field.ty)
            };
            match &field.default {
                FieldDefault::Expr(id) => {
                    let value = self.default_expr(*id).unwrap_or_else(|| Frag::of("undefined"));
                    out.s(&format!("  {}: {ty} = ", prop_key(&field.name))).f(value).s(";\n");
                }
                FieldDefault::Undefined => {
                    out.s(&format!("  {}: {ty} = undefined;\n", prop_key(&field.name)));
                }
                _ => {
                    out.s(&format!("  {}!: {ty};\n", prop_key(&field.name)));
                }
            }
        }
        // `@jsClass`: a constructor that runs `init` on the object `new` made (`init` makes its
        // own, Bloom's call, with the module's `$jsRaw`), and the public members on the
        // prototype, each the function Bloom calls (`Gate$refresh(this, …)`). An `@Observable`
        // one is its base's first.
        if d.class.as_ref().is_some_and(|k| k.js_class) {
            self.helpers.insert("jsTail");
            if has_init(c) {
                self.helpers.insert("jsRaw");
                let init = crate::extensions::mangle(&c.name.name, "init", true);
                let base = if observable { "    super();\n" } else { "" };
                out.s(&format!(
                    "  constructor(...args: any[]) {{\n{base}    if (args[0] === $jsRaw) return;\n    return {init}.call(this, ...(args as Parameters<typeof {init}>));\n  }}\n"
                ));
            }
            for line in self.js_class_members(c) {
                out.s(&format!("  {line}\n"));
            }
        }
        out.s("}\n");
        out
    }

    /// A protocol: the TS type of its witness (`P$Witness<Self>`, a method per requirement
    /// taking `self` first) and of its existential (`P`, an `any P`).
    fn protocol_decl(&mut self, p: &ProtocolDecl, export: &str) -> Frag {
        let Some(def) = self.def_of(&p.name.name) else { return Frag::default() };
        // Its associated types are the witness's type parameters after `Self`.
        let assoc: Vec<String> =
            self.ck.defs[def].requirements().iter().filter(|r| r.assoc).map(|r| r.name.clone()).collect();
        let params: String = assoc.iter().map(|a| format!(", {a}")).collect();
        let unknowns: String = assoc.iter().map(|_| ", unknown").collect();
        let mut out = Frag::at(
            p.name.span,
            format!("{export}interface {}$Witness<Self{params}> {{\n", js_name(&p.name.name)),
        );
        for requirement in
            self.ck.defs[def].requirements().iter().filter(|r| !r.assoc).cloned().collect::<Vec<_>>()
        {
            let (params, ret) = match &requirement.ty {
                Ty::Fn(f) => {
                    let params: Vec<String> = f
                        .params
                        .iter()
                        .enumerate()
                        .map(|(i, p)| {
                            format!(
                                "{}: {}",
                                p.name.clone().unwrap_or_else(|| format!("_{i}")),
                                self.ts_type(&p.ty)
                            )
                        })
                        .collect();
                    (params, self.ts_return(&f.ret, f.is_async))
                }
                ty => (Vec::new(), self.ts_type(ty)),
            };
            let params =
                std::iter::once("self: Self".to_string()).chain(params).collect::<Vec<_>>().join(", ");
            out.s(&format!("  {}({params}): {ret};\n", requirement.name));
        }
        out.s(&format!(
            "}}\n{export}type {} = {{ readonly self: unknown; readonly w: {}$Witness<unknown{unknowns}> }};\n",
            js_name(&p.name.name),
            js_name(&p.name.name)
        ));
        out
    }

    /// A protocol's witness interface as this module names it: its own, or another module's by
    /// an import type (`import("./Titled.bloom").Titled$Witness`), which no import brings.
    fn witness_type(&self, protocol: DefId) -> String {
        let name = &self.ck.defs[protocol].name;
        match &self.ck.defs[protocol].origin {
            Origin::Bloom { specifier } => format!("import({}).{name}$Witness", string_literal(specifier)),
            _ => format!("{name}$Witness"),
        }
    }

    /// The witness objects of the module's conformances (`T$$P`), ahead of the items.
    fn witnesses(&mut self) -> Frag {
        let mut out = Frag::default();
        for c in self.ck.conformances.clone() {
            let (ty, protocol) = (self.ck.defs[c.def].name.clone(), self.ck.defs[c.protocol].name.clone());
            let witness_type = self.witness_type(c.protocol);
            let export = if c.exported { "export " } else { "" };
            let name = crate::extensions::mangle(&ty, &protocol, true);
            let members: Vec<String> = c
                .members
                .iter()
                .map(|(requirement, how)| match how {
                    Witnessed::Field(field) => {
                        format!("{requirement}: (self: {ty}) => {}", member_path("self", field))
                    }
                    Witnessed::Fn(func) => format!("{requirement}: {}", js_name(func)),
                    // The protocol extension's default, given this conformance's own witness.
                    Witnessed::Default(func) => {
                        let arity = self.ck.defs[c.protocol]
                            .requirements()
                            .iter()
                            .find(|r| &r.name == requirement)
                            .map_or(0, |r| match &r.ty {
                                Ty::Fn(f) if r.method => f.params.len(),
                                _ => 0,
                            });
                        let params: Vec<String> = (0..arity).map(|i| format!("p{i}")).collect();
                        let typed: String = params.iter().map(|p| format!(", {p}: never")).collect();
                        let passed: String = params.iter().map(|p| format!(", {p}")).collect();
                        format!(
                            "{requirement}: (self: {ty}{typed}) => {}(self{passed}, {name})",
                            js_name(func)
                        )
                    }
                })
                .collect();
            let given: String = c.assoc.iter().map(|t| format!(", {}", self.ts_type(t))).collect();
            out.s(&format!(
                "{export}const {name}: {witness_type}<{ty}{given}> = {{ {} }};\n",
                members.join(", ")
            ));
        }
        out
    }

    /// A generic call's witnesses, after every parameter (defaults written out).
    fn push_witnesses(
        &mut self,
        expr: &Expr,
        order: &[Option<usize>],
        rest: &[usize],
        values: &mut Vec<Frag>,
    ) {
        let Some(witnesses) = self.ck.witness_args.get(&expr.id).cloned() else { return };
        while rest.is_empty() && values.len() < order.len() {
            values.push(Frag::of("undefined"));
        }
        for witness in witnesses {
            let text = match witness {
                Some(w) => self.witness_value(&w),
                None => "undefined".into(),
            };
            values.push(Frag::of(text));
        }
    }

    /// A witness passed to a generic call.
    fn witness_value(&mut self, witness: &WitnessArg) -> String {
        match witness {
            WitnessArg::Conformance { ty, protocol } => crate::extensions::mangle(ty, protocol, true),
            WitnessArg::Codec(text) => text.clone(),
            WitnessArg::Param(name) => name.clone(),
            WitnessArg::Equal(ty) => self.eq_helper(ty),
            // `Comparable`'s `<`: the type's `T$$lt` itself, or a comparison in its order.
            WitnessArg::Lt(Ordering::Lt(func)) => js_name(func).to_string(),
            WitnessArg::Lt(order) => {
                if matches!(order, Ordering::Tuple(_)) {
                    self.helpers.insert("tupleLt");
                }
                format!("(a, b) => {}", self.ordered_lt(order, "a", "b"))
            }
            // The opened `any P`'s own witness (its receiver, read once, in `opened_receiver`).
            WitnessArg::Opened => format!("{}.w", self.opened_receiver.clone().unwrap_or_default()),
        }
    }

    /// A generic function's witness parameters, as TS parameters.
    fn witness_params(&mut self, span: Span, generics: &[Ident]) -> Vec<String> {
        let Some(params) = self.ck.witness_params.get(&span).cloned() else { return Vec::new() };
        params
            .iter()
            .map(|(name, index, bound)| {
                let t = generics.get(*index as usize).map_or("unknown".to_string(), |g| g.name.clone());
                match bound {
                    Bound::Equatable | Bound::Comparable => format!("{name}: (a: {t}, b: {t}) => boolean"),
                    Bound::Codable => format!("{name}: Codec<{t}>"),
                    // With its associated types, `C$Item` (`Container$Witness<C, C$Item>`).
                    Bound::Protocol(p) => {
                        let assoc: Vec<String> = self
                            .ck
                            .assoc_generics
                            .get(&span)
                            .into_iter()
                            .flatten()
                            .filter(|n| n.starts_with(&format!("{t}.")))
                            .map(|n| n.replace('.', "$"))
                            .collect();
                        let given =
                            if assoc.is_empty() { String::new() } else { format!(", {}", assoc.join(", ")) };
                        format!("{name}: {p}$Witness<{t}{given}>")
                    }
                }
            })
            .collect()
    }

    fn generics(&self, generics: &[Ident]) -> String {
        if generics.is_empty() {
            String::new()
        } else {
            format!("<{}>", generics.iter().map(|g| g.name.as_str()).collect::<Vec<_>>().join(", "))
        }
    }

    /// A generic function's or view's type parameters, a shape-bounded one as TS's
    /// `T extends ProfileGridEntry` (by the declaration's span).
    fn shaped_generics(&mut self, generics: &[Ident], span: Span) -> String {
        if generics.is_empty() {
            return String::new();
        }
        let shapes = self.ck.shapes.get(&span).cloned().unwrap_or_default();
        let params: Vec<String> = generics
            .iter()
            .enumerate()
            .map(|(index, g)| {
                let bounds: Vec<String> = shapes
                    .iter()
                    .filter(|(i, _)| *i as usize == index)
                    .map(|(_, s)| self.ts_type(s))
                    .collect();
                if bounds.is_empty() {
                    g.name.clone()
                } else {
                    format!("{} extends {}", g.name, bounds.join(" & "))
                }
            })
            .collect();
        // `C.Item` of a `C: Container`: TS's own type parameter, `C$Item`, which the witness gives.
        let mut params = params;
        params.extend(self.ck.assoc_generics.get(&span).into_iter().flatten().map(|n| n.replace('.', "$")));
        format!("<{}>", params.join(", "))
    }

    /// A generic view's props type outside its function (its `==` comparator): each type
    /// parameter as its shape, or `unknown` (`ProfileGridListProps<ProfileGridEntry>`), which
    /// is what `view()` erases the generic body to.
    fn erased_props(&mut self, props_name: &str, generics: &[Ident], span: Span) -> String {
        if generics.is_empty() {
            return props_name.to_string();
        }
        let shapes = self.ck.shapes.get(&span).cloned().unwrap_or_default();
        let args: Vec<String> = (0..generics.len())
            .map(|index| {
                let bounds: Vec<String> = shapes
                    .iter()
                    .filter(|(i, _)| *i as usize == index)
                    .map(|(_, s)| self.ts_type(s))
                    .collect();
                if bounds.is_empty() { "unknown".to_string() } else { bounds.join(" & ") }
            })
            .collect();
        format!("{props_name}<{}>", args.join(", "))
    }

    /// A struct's `@rest` field (by `ty`, optional or not): its name, and the named keys its
    /// value leaves out as a TS array (`["first", "last"]`).
    fn rest_of(&self, ty: &Ty) -> Option<(String, String)> {
        let ty = match ty {
            Ty::Option(inner) => &**inner,
            other => other,
        };
        let Ty::Adt(def, _) = ty else { return None };
        let fields = match &self.ck.defs.get(*def)?.kind {
            DefKind::Struct(fields) => fields,
            _ => return None,
        };
        let rest = fields.iter().find(|f| f.rest)?;
        let named: Vec<String> = fields.iter().filter(|f| !f.rest).map(|f| string_literal(&f.name)).collect();
        Some((rest.name.clone(), format!("[{}]", named.join(", "))))
    }

    /// `$rest(value, [named])`: a `@rest` field's value read from its struct's object.
    fn rest_read(&mut self, value: Frag, named: &str) -> Frag {
        self.helpers.insert("rest");
        let mut out = Frag::of("$rest(");
        out.f(value).s(&format!(", {named})"));
        out
    }

    fn def_of(&self, name: &str) -> Option<DefId> {
        self.ck.defs.iter().position(|d| d.name == name && d.origin == Origin::Local)
    }

    fn struct_decl(&mut self, s: &StructDecl, export: &str) -> Frag {
        let Some(def) = self.def_of(&s.name.name) else { return Frag::default() };
        // `@Transparent`: the struct is its one field (`type UniqueID = string`).
        if self.ck.transparent.contains(&def)
            && let Some(field) = self.ck.defs[def].fields().first().cloned()
        {
            let ty = self.ts_type(&field.ty);
            return Frag::at(
                s.name.span,
                format!("{export}type {}{} = {ty};\n", js_name(&s.name.name), self.generics(&s.generics)),
            );
        }
        let vars = self.ck.swift_structs.contains(&def);
        let mut fields: Vec<String> = self.ck.defs[def]
            .fields()
            .to_vec()
            .iter()
            .filter(|f| !f.rest)
            .map(|f| format!("  {}", self.ts_field(f, vars)))
            .collect();
        // `@rest`: the object's other keys are its own (`{ …named } & { readonly [key: string]:
        // unknown }`), as the wire's are.
        if self.ck.defs[def].fields().iter().any(|f| f.rest) {
            fields.push("  readonly [key: string]: unknown;".into());
        }
        Frag::at(
            s.name.span,
            format!(
                "{export}interface {}{} {{\n{}\n}}\n",
                js_name(&s.name.name),
                self.generics(&s.generics),
                fields.join("\n")
            ),
        )
    }

    fn enum_decl(&mut self, e: &EnumDecl, export: &str) -> Frag {
        let Some(def) = self.def_of(&e.name.name) else { return Frag::default() };
        let text = self.enum_type(def);
        Frag::at(
            e.name.span,
            format!("{export}type {}{} = {text};\n", js_name(&e.name.name), self.generics(&e.generics)),
        )
    }

    /// A String-raw enum's cases and their raw values (`case PUBLIC = "public"`), in order; `None`
    /// for any other enum (one with payloads, an `Int` one, a generic one).
    fn string_cases(&self, name: &str) -> Option<Vec<(String, String)>> {
        let def = self.def_of(name)?;
        let d = &self.ck.defs[def];
        if !matches!(d.kind, DefKind::Enum(_)) || !d.generics.is_empty() || d.variants().is_empty() {
            return None;
        }
        d.variants()
            .iter()
            .map(|v| match &v.raw {
                Some(RawValue::Str(raw)) if v.payload.is_empty() => Some((v.name.clone(), raw.clone())),
                _ => None,
            })
            .collect()
    }

    /// An exported String-raw enum's values, under its type's name (TS's type and value of one
    /// name): `export const PostVisibility = { PUBLIC: "public", … } as const;`, or its
    /// declaration (`declare`).
    fn enum_values(&self, e: &EnumDecl, declare: bool) -> String {
        let Some(cases) = self.string_cases(&e.name.name) else { return String::new() };
        let name = js_name(&e.name.name);
        if declare {
            let fields: Vec<String> = cases
                .iter()
                .map(|(case, raw)| format!("readonly {}: {}", prop_key(case), string_literal(raw)))
                .collect();
            return format!("export declare const {name}: {{ {} }};\n", fields.join("; "));
        }
        let fields: Vec<String> =
            cases.iter().map(|(case, raw)| format!("{}: {}", prop_key(case), string_literal(raw))).collect();
        format!("export const {name} = {{ {} }} as const;\n", fields.join(", "))
    }

    /// `E$$allCases` (`CaseIterable`'s, `crate::extensions`) of a String-raw enum: its raw values,
    /// TS's literal tuple (`readonly ["public", "followers"]`, still a `readonly E[]`).
    fn all_cases_tuple(&self, c: &ConstDecl) -> Option<Vec<String>> {
        let owner = c.name.name.strip_suffix("$$allCases")?;
        let cases = self.string_cases(owner)?;
        let ExprKind::List(items) = &c.value.kind else { return None };
        items
            .iter()
            .map(|item| match &item.kind {
                ExprKind::Field(base, case) if matches!(&base.kind, ExprKind::Name(n) if n == owner) => {
                    cases.iter().find(|(name, _)| *name == case.name).map(|(_, raw)| string_literal(raw))
                }
                _ => None,
            })
            .collect()
    }

    /// An enum's representation: an enum of plain cases is a union of their names (TS's string
    /// union); one with payloads is TS's discriminated union, `{ kind: "lane"; post: P } | { kind:
    /// "empty" }`, tagged by `kind` or its `@jsTag`.
    fn enum_type(&mut self, def: DefId) -> String {
        let variants = self.ck.defs[def].variants().to_vec();
        if variants.is_empty() {
            return "never".into();
        }
        let tag = prop_key(&self.enum_tag(def));
        let plain = self.ck.defs[def].is_fieldless();
        let flat = self.ck.flat_enums.contains(&def);
        variants
            .iter()
            // `@unknownCase(other)`: TS's union is the known values (a TS contract's), the unknown
            // case a value outside it.
            .filter(|v| !(plain && v.unknown))
            .map(|v| {
                if plain {
                    return case_literal(v);
                }
                // `@discriminator`: the case's struct, its tag beside its fields.
                if flat && let [(_, payload)] = v.payload.as_slice() {
                    return format!(
                        "({{ readonly {tag}: {} }} & {})",
                        string_literal(&v.name),
                        self.ts_operand(payload)
                    );
                }
                let mut fields = vec![format!("readonly {tag}: {}", string_literal(&v.name))];
                fields.extend(
                    (0..v.payload.len()).map(|i| {
                        format!("readonly {}: {}", prop_key(&v.key(i)), self.ts_type(&v.payload[i].1))
                    }),
                );
                format!("{{ {} }}", fields.join("; "))
            })
            .collect::<Vec<_>>()
            .join(" | ")
    }

    /// The field a Bloom enum with payloads is tagged by in TS: its `@jsTag`, else `kind`.
    fn enum_tag(&self, def: DefId) -> String {
        self.ck.defs[def].js_tag.as_deref().unwrap_or("kind").to_string()
    }

    /// A payload-less case as a value: its name in an enum of plain cases, `{ kind: "empty" }` in
    /// one with payloads.
    /// Whether `value` is one of the enum `def`'s values, by its cases (a thrown error caught as
    /// that enum): its literals for a fieldless enum, else an object with one of its tags.
    fn enum_shape_test(&self, def: DefId, value: &str) -> String {
        let variants = self.ck.defs[def].variants();
        if self.ck.defs[def].is_fieldless() {
            let cases: Vec<String> =
                variants.iter().map(|v| format!("{value} === {}", case_literal(v))).collect();
            return format!("({})", cases.join(" || "));
        }
        let tag = member_path(value, &self.enum_tag(def));
        let cases: Vec<String> =
            variants.iter().map(|v| format!("{tag} === {}", string_literal(&v.name))).collect();
        format!("(typeof {value} === \"object\" && {value} !== null && ({}))", cases.join(" || "))
    }

    fn plain_case(&mut self, def: DefId, name: &str) -> String {
        if self.ck.defs[def].is_fieldless() {
            match self.ck.defs[def].variants().iter().find(|v| v.name == name).cloned() {
                // `@unknownCase`'s case as a value of the enum, whose TS union lacks it.
                Some(v) if v.unknown => {
                    let ty = self.ts_type(&Ty::Adt(def, Vec::new()));
                    format!("({} as {ty})", case_literal(&v).trim_start_matches('(').trim_end_matches(')'))
                }
                Some(v) => case_literal(&v),
                None => string_literal(name),
            }
        } else {
            format!("{{ {}: {} as const }}", prop_key(&self.enum_tag(def)), string_literal(name))
        }
    }

    /// `function name(params): Ret { body }`; `name`: a closure's own name (a handler).
    fn function(&mut self, f: &FnDecl, as_arrow: Option<()>) -> Frag {
        // `@jsNull`: each `none` it returns is `null`.
        let outer = std::mem::replace(&mut self.null_ret, self.ck.js_null.contains(&f.span));
        self.live_depth += 1;
        // On the DOM, a function that returns a view outside any view (`func mark() -> View { Avatar(…) }`) draws its nodes the way a
        // view's body does: the runtime's own, never the React kit's names the page does not carry.
        let free_view = self.dom_free_view_function(f);
        if free_view {
            self.dom = Some(dom::DomView::named(&f.name.name));
        }
        let out = self.function_inner(f, as_arrow);
        if free_view {
            self.dom = None;
        }
        self.live_depth -= 1;
        self.null_ret = outer;
        out
    }

    fn function_inner(&mut self, f: &FnDecl, as_arrow: Option<()>) -> Frag {
        let params = self.ck.fn_params.get(&f.span).cloned().unwrap_or_default();
        let mut list = Vec::new();
        let mut inouts: Vec<(String, Ty)> = Vec::new();
        for (param, local) in f.params.iter().zip(&params) {
            let ty = self.ck.locals[*local].ty.clone();
            let dots = if param.rest { "..." } else { "" };
            // An `inout` array or dictionary is the caller's own storage, written in place.
            let text = if param.inout {
                inouts.push((self.local_name(*local), ty.clone()));
                self.ts_mutable(&ty)
            } else {
                self.ts_type(&ty)
            };
            let mut p = Frag::at(param.span, format!("{dots}{}: {text}", js_name(&param.name.name)));
            if let Some(default) = &param.default {
                p.s(" = ").f(self.value_expr(default));
            }
            list.push(p);
        }
        if std::mem::take(&mut self.options_fn) && !list.is_empty() {
            // `@jsOptions`: one object, destructured (`{ tab, isWeb = false }: { … }`).
            let mut targets = Vec::new();
            for (param, local) in f.params.iter().zip(&params) {
                let label = param.label.as_ref().map_or(&param.name.name, |l| &l.name);
                let name = js_name(&param.name.name);
                let mut target = Frag::at(
                    param.span,
                    if *label == param.name.name { name } else { format!("{}: {name}", prop_key(label)) },
                );
                if let Some(default) = &param.default {
                    target.s(" = ").f(self.value_expr(default));
                }
                let _ = local;
                targets.push(target);
            }
            let fields = self.options_type(
                f,
                &params.iter().map(|l| self.ck.locals[*l].ty.clone()).collect::<Vec<_>>(),
                false,
            );
            let every_optional = f.params.iter().all(|p| p.default.is_some());
            let mut object = Frag::join(targets, ", ").wrap("{ ", " }");
            object.s(&format!(": {fields}{}", if every_optional { " = {}" } else { "" }));
            list = vec![object];
        }
        for witness in self.witness_params(f.span, &f.generics) {
            list.push(Frag::of(witness));
        }
        let ret_ty = f
            .ret
            .as_ref()
            .and_then(|r| self.ck.type_exprs.get(&r.span).cloned())
            .or_else(|| self.ck.fn_rets.get(&f.span).cloned())
            .unwrap_or(Ty::Unit);
        let ret = if inouts.is_empty() && self.ck.js_null.contains(&f.span) {
            self.ts_null_return(&ret_ty, f.is_async)
        } else if inouts.is_empty() {
            self.ts_return(&ret_ty, f.is_async)
        } else {
            let types: Vec<Ty> = inouts.iter().map(|(_, t)| t.clone()).collect();
            self.inout_return_type(&ret_ty, &types)
        };
        let outer_inout = std::mem::replace(
            &mut self.inout_ret,
            (!inouts.is_empty())
                .then(|| (inouts.iter().map(|(n, _)| n.clone()).collect(), ret_ty == Ty::Unit)),
        );
        let generics = match self.arrow_generics.take() {
            Some(generics) if f.generics.is_empty() => generics,
            _ => self.shaped_generics(&f.generics, f.span),
        };
        // An `init`: makes `self`, runs, and returns it. A class's `self` is the new object; a
        // value type's starts as its fields' defaults (or unset, for an enum or a built-in type)
        // and is set field by field or whole.
        let mut js_receiver = false;
        let body = if crate::extensions::is_init(&f.name.name) {
            let made = match &ret_ty {
                Ty::Option(inner) => (**inner).clone(),
                other => other.clone(),
            };
            let text = self.ts_type(&made);
            let start = match &made {
                Ty::Adt(def, _)
                    if as_arrow.is_none()
                        && self.ck.defs[*def].class.as_ref().is_some_and(|k| k.js_class) =>
                {
                    // A `@jsClass`'s constructor runs `init` on the object `new` made (its `this`),
                    // its field defaults run once; Bloom's call makes the bare object.
                    self.helpers.insert("jsRaw");
                    js_receiver = true;
                    let name = &self.ck.defs[*def].name;
                    format!("const self: {text} = this instanceof {name} ? this : new {name}($jsRaw);")
                }
                Ty::Adt(def, _) if self.ck.defs[*def].class.is_some() => {
                    format!("const self: {text} = new {}();", self.ck.defs[*def].name)
                }
                Ty::Adt(def, _) if !self.ck.defs[*def].fields().is_empty() => {
                    let fields = self.ck.defs[*def].fields().to_vec();
                    let mut entries = Vec::new();
                    for field in &fields {
                        if self.may_be_absent(field) {
                            continue;
                        }
                        let value = self.field_default(field);
                        if let Some(value) = value {
                            entries.push(format!("{}: {}", prop_key(&field.name), value.text));
                        }
                    }
                    let object = if entries.is_empty() {
                        "{}".to_string()
                    } else {
                        format!("{{ {} }}", entries.join(", "))
                    };
                    format!("let self = {object} as {text};")
                }
                _ => format!("let self!: {text};"),
            };
            self.bufs.push(vec![Frag::of(start)]);
            let outer = std::mem::replace(&mut self.in_init, true);
            self.stmts(&f.body.stmts, Tail::Discard, None);
            self.in_init = outer;
            self.push_stmt(Frag::of("return self;"));
            let lines = self.bufs.pop().expect("the init's buffer");
            let mut out = Frag::of("{\n");
            for line in lines {
                out.f(line).s("\n");
            }
            out.s("}");
            out
        } else {
            let tail = if ret_ty == Ty::Unit { Tail::Discard } else { Tail::Return };
            match self.hook_fn.as_mut() {
                Some(hook) => {
                    hook.depth = self.bufs.len() + 1;
                    self.hook_body(&f.body.stmts, tail)
                }
                // A function with `inout` parameters that gives `Unit` gives them back at its end.
                None if self.inout_ret.as_ref().is_some_and(|(_, unit)| *unit) => {
                    self.bufs.push(Vec::new());
                    self.stmts(&f.body.stmts, tail, None);
                    let mut back = Frag::of("return ");
                    back.f(self.inout_result(None)).s(";");
                    self.push_stmt(back);
                    let lines = self.bufs.pop().expect("the function's buffer");
                    let mut out = Frag::of("{\n");
                    out.reserve_lines(&lines);
                    for line in lines {
                        out.f(line).s("\n");
                    }
                    out.s("}");
                    out
                }
                None => self.block_body(&f.body.stmts, tail, None),
            }
        };
        self.inout_ret = outer_inout;
        if js_receiver {
            list.insert(0, Frag::of("this: unknown"));
        }
        let mut out = Frag::at(f.span, "");
        match as_arrow {
            None => {
                out.s(if f.is_async { "async function " } else { "function " })
                    .s(&js_name(&f.name.name))
                    .s(&generics)
                    .s("(");
                out.f(Frag::join(list, ", ")).s(&format!("): {ret} "));
            }
            Some(()) => {
                out.s(if f.is_async { "async " } else { "" }).s(&generics).s("(");
                out.f(Frag::join(list, ", ")).s(&format!("): {ret} => "));
            }
        }
        out.f(body);
        out
    }

    // ---- blocks and statements --------------------------------------------

    /// `{ statements }`, the last line's value going to `tail`.
    fn block_body(&mut self, stmts: &[Stmt], tail: Tail, signal: Option<&str>) -> Frag {
        self.bufs.push(Vec::new());
        self.stmts(stmts, tail, signal);
        let lines = self.bufs.pop().expect("the block's buffer");
        let mut out = Frag::of("{\n");
        out.reserve_lines(&lines);
        for line in lines {
            out.f(line).s("\n");
        }
        out.s("}");
        out
    }

    fn stmts(&mut self, stmts: &[Stmt], tail: Tail, signal: Option<&str>) {
        for (index, stmt) in stmts.iter().enumerate() {
            let last = index + 1 == stmts.len();
            if let StmtKind::Defer(deferred) = &stmt.kind {
                // The rest of the block runs in `try`, the deferred block in `finally`.
                self.bufs.push(Vec::new());
                self.stmts(&stmts[index + 1..], tail, signal);
                let rest = self.bufs.pop().expect("the rest");
                let finally = self.block_body(&deferred.stmts, Tail::Discard, None);
                if let Some(signal) = signal {
                    // In a task, it also runs when the task is cancelled, then not again.
                    let name = self.temp();
                    let mut line = Frag::at(stmt.span, format!("const {name} = () => "));
                    line.f(finally).s(&format!(";\n{signal}.addEventListener(\"abort\", {name});\ntry {{\n"));
                    for l in rest {
                        line.f(l).s("\n");
                    }
                    line.s(&format!(
                        "}} finally {{\n{signal}.removeEventListener(\"abort\", {name});\nif (!{signal}.aborted) {name}();\n}}"
                    ));
                    self.push_stmt(line);
                    return;
                }
                let mut line = Frag::at(stmt.span, "try {\n");
                for l in rest {
                    line.f(l).s("\n");
                }
                line.s("} finally ").f(finally);
                self.push_stmt(line);
                return;
            }
            match (&stmt.kind, last) {
                (StmtKind::Expr(expr), true) => self.tail_expr(expr, &tail),
                (StmtKind::Let(l), _)
                    if !l.is_async && self.hook_fn.as_ref().is_some_and(|h| h.depth == self.bufs.len()) =>
                {
                    self.hook_let(stmt, l)
                }
                _ => self.stmt(stmt),
            }
            if let Some(signal) = signal
                && stmt_awaits(stmt)
                && !last
            {
                self.push_stmt(Frag::of(format!("if ({signal}.aborted) return;")));
            }
        }
    }

    /// An expression whose value goes to `tail`.
    fn tail_expr(&mut self, expr: &Expr, tail: &Tail) {
        // `fail(e)` as a statement, or a block's last line: `throw e;` (it gives no value).
        if let ExprKind::Call(call) = &expr.kind
            && self.ck.calls.get(&expr.id) == Some(&CallRes::Fail)
        {
            let mut line = Frag::at(expr.span, "throw ");
            line.f(self.fail_value(call)).s(";");
            self.push_stmt(line);
            return;
        }
        match (&expr.kind, tail) {
            (ExprKind::If(if_expr), _) if !self.simple_if(if_expr) || matches!(tail, Tail::Discard) => {
                self.if_stmt(if_expr, tail)
            }
            (ExprKind::Match(m), _) if !self.simple_match(m) || matches!(tail, Tail::Discard) => {
                self.match_stmt(m, tail)
            }
            (_, Tail::Discard) => {
                self.discarded = Some(expr.id);
                let value = self.expr(expr);
                self.discarded = None;
                // `await ping()?` as a statement: the work is in the statements it pushed.
                if value.text == "undefined" {
                    return;
                }
                let mut line = value;
                line.s(";");
                self.push_stmt(line);
            }
            (_, Tail::Return) => {
                let outer = std::mem::replace(&mut self.result_position, true);
                let mut value = if self.null_ret { self.null_for_none(expr) } else { self.expr(expr) };
                self.result_position = outer;
                if self.inout_ret.is_some() {
                    value = self.inout_result(Some(value));
                }
                let mut line = Frag::at(expr.span, "return ");
                line.f(value).s(";");
                self.push_stmt(line);
            }
            (_, Tail::Bind(name)) => {
                let value = self.expr(expr);
                let mut line = Frag::at(expr.span, format!("{name} = "));
                line.f(value).s(";");
                self.push_stmt(line);
            }
        }
    }

    fn stmt(&mut self, stmt: &Stmt) {
        match &stmt.kind {
            // `async let x = f()`: the promise, started now; marked handled, so an error it
            // ends in before `await x` (which throws it) is not reported as unhandled.
            StmtKind::Let(l) if l.is_async => {
                let value = self.expr(&l.value);
                let target = self.binding_target(&l.pattern);
                let mut line = Frag::at(stmt.span, format!("const {target} = "));
                line.f(value).s(&format!(";\n{target}.catch(() => {{}});"));
                self.push_stmt(line);
            }
            StmtKind::Let(l) => {
                let annotation = l.ty.as_ref().and_then(|t| self.ck.type_exprs.get(&t.span).cloned());
                let value = self.value_expr(&l.value);
                let target = self.binding_target(&l.pattern);
                let annotation = annotation.map(|ty| format!(": {}", self.ts_type(&ty))).unwrap_or_default();
                // `let _ = v`: the value, bound to nothing (two would redeclare `_`).
                let head = if l.pattern.kind == PatternKind::Wildcard {
                    String::new()
                } else {
                    format!("const {target}{annotation} = ")
                };
                let mut line = Frag::at(stmt.span, head);
                line.f(value).s(";");
                self.push_stmt(line);
            }
            // `@State var x = v` in a hook function: one `useState`, its setter what `x = …` calls.
            StmtKind::Var(v) if let Some(&local) = self.ck.hook_states.get(&v.span) => {
                let name = self.bound_name(&v.name);
                let plain = format!("set{}", capitalised(&self.ck.locals[local].name));
                let setter = if self.names.contains(&plain) { format!("${plain}") } else { plain };
                if let Some(view) = self.view.as_mut() {
                    view.setters.insert(local, setter.clone());
                }
                self.import_name("react", "useState");
                let ty = self.ck.locals[local].ty.clone();
                let ty = self.ts_type(&ty);
                let value = self.value_expr(&v.value);
                // The initial value is computed once, on the first call, as a view's `@State`'s
                // is (`useState(() => v)`); a literal is its own value.
                let constant = matches!(
                    v.value.kind,
                    ExprKind::Int(_)
                        | ExprKind::Float(_)
                        | ExprKind::Bool(_)
                        | ExprKind::None
                        | ExprKind::Str { .. }
                ) || is_ident(&value.text);
                let mut line = Frag::at(stmt.span, format!("const [{name}, {setter}] = useState<{ty}>("));
                if constant {
                    line.f(value);
                } else {
                    line.s("() => ").f(if value.text.starts_with('{') {
                        value.wrap("(", ")")
                    } else {
                        value
                    });
                }
                line.s(");");
                self.push_stmt(line);
                self.state_refresh(stmt.span, &name, &v.value);
            }
            // `@State var id = UniqueID()` in a hook function: `const id = useId()`.
            StmtKind::Var(v) if self.ck.unique_ids.contains(&v.value.id) => {
                let value = self.value_expr(&v.value);
                let mut line = Frag::at(stmt.span, format!("const {} = ", self.bound_name(&v.name)));
                line.f(value).s(";");
                self.push_stmt(line);
            }
            StmtKind::Var(v) => {
                let annotation = v.ty.as_ref().and_then(|t| self.ck.type_exprs.get(&t.span).cloned());
                let owned = self.owned_local(v.name.span);
                // An owned `var`'s own storage, written in place: TS's mutable array or record.
                let annotation = match (owned, annotation) {
                    (Some(local), _) => format!(": {}", self.ts_mutable(&self.ck.locals[local].ty.clone())),
                    (None, Some(ty)) => format!(": {}", self.ts_type(&ty)),
                    // A struct built here: its type, so a copy written back to the `var` later
                    // (a setter's, a subscript's) fits it, `readonly` fields and all.
                    (None, None) => match self.ck.types.get(&v.value.id).cloned() {
                        Some(ty @ Ty::Adt(def, _))
                            if matches!(self.ck.calls.get(&v.value.id), Some(CallRes::Struct(_)))
                                && self.ck.defs[def].class.is_none()
                                && matches!(
                                    self.ck.defs[def].origin,
                                    Origin::Local | Origin::Bloom { .. }
                                ) =>
                        {
                            format!(": {}", self.ts_type(&ty))
                        }
                        _ => String::new(),
                    },
                };
                let value = self.value_expr(&v.value);
                let mut line =
                    Frag::at(stmt.span, format!("let {}{annotation} = ", self.bound_name(&v.name)));
                line.f(value).s(";");
                self.push_stmt(line);
            }
            // `let label: String`: TS's `let label: string;`, whose definite assignment TS checks
            // as Bloom did.
            StmtKind::Deferred(d) => {
                let ty = self.ck.type_exprs.get(&d.ty.span).cloned().unwrap_or(Ty::Unknown);
                let ts = if d.mutable { self.ts_mutable(&ty) } else { self.ts_type(&ty) };
                self.push_stmt(Frag::at(stmt.span, format!("let {}: {ts};", self.bound_name(&d.name))));
            }
            StmtKind::Assign(a) if crate::check::is_discard(a) => self.tail_expr(&a.value, &Tail::Discard),
            StmtKind::Assign(a) => self.assign(a, stmt.span),
            // In an `init`: `return` gives `self`, an `init?`'s `return none` nothing.
            StmtKind::Return(value) if self.in_init => self.push_stmt(Frag::at(
                stmt.span,
                if value.is_some() { "return undefined;" } else { "return self;" },
            )),
            StmtKind::Return(value) => match value {
                Some(value) => self.tail_expr(value, &Tail::Return),
                None if self.inout_ret.is_some() => {
                    let mut line = Frag::at(stmt.span, "return ");
                    line.f(self.inout_result(None)).s(";");
                    self.push_stmt(line);
                }
                None => self.push_stmt(Frag::at(stmt.span, "return;")),
            },
            StmtKind::While(w) => {
                self.bufs.push(Vec::new());
                let cond = self.condition(&w.cond);
                let before = self.bufs.pop().expect("the condition");
                let body = self.block_body(&w.body.stmts, Tail::Discard, self.signal.clone().as_deref());
                let mut line = Frag::at(stmt.span, loop_label(w.label.as_ref()));
                // `repeat { … } while c`: JS's `do … while`, its condition (with what it computes
                // first, in a function of its own) after each turn, where `continue` goes.
                if w.repeat {
                    let cond = if before.is_empty() {
                        cond
                    } else {
                        let awaits = before.iter().any(|l| l.text.contains("await"));
                        let mut f = Frag::of(if awaits { "(await (async () => {\n" } else { "(() => {\n" });
                        for l in before {
                            f.f(l).s("\n");
                        }
                        f.s("return ").f(cond).s(if awaits { ";\n})())" } else { ";\n})()" });
                        f
                    };
                    line.s("do ").f(body).s(" while (").f(cond).s(");");
                    self.push_stmt(line);
                    return;
                }
                if before.is_empty() && matches!(w.cond, Cond::Expr(_)) {
                    line.s("while (").f(cond).s(") ").f(body);
                } else {
                    // `while let x = next()`: the condition, with what it computes first, at the
                    // top of each turn.
                    line.s("while (true) {\n");
                    for l in before {
                        line.f(l).s("\n");
                    }
                    line.s("if (!(").f(cond).s(")) break;\n").f(body).s("\n}");
                }
                self.push_stmt(line);
            }
            // `for i in a..<b`: a counting loop, no array.
            StmtKind::For(f)
                if !f.case
                    && f.filter.is_none()
                    && let Some((lo, hi, closed)) = range_of(&f.iter) =>
            {
                let target = match self.binding_target(&f.pattern) {
                    t if t == "_" => self.temp(),
                    t => t,
                };
                // A bound that reads the loop's own name (`for i in 0...i`) is the outer `i`: read
                // into a temp before the loop, which shadows it.
                let before = |this: &mut Self, bound: &Expr| {
                    let name = this.temp();
                    let mut decl = Frag::of(format!("const {name} = "));
                    decl.f(this.expr(bound)).s(";");
                    this.push_stmt(decl);
                    Frag::of(name)
                };
                let start =
                    if crate::check::reads_name(lo, &target) { before(self, lo) } else { self.expr(lo) };
                // The bound is read once, as Swift's range is built once: a literal or a `let`
                // inline, anything else into a temp.
                let (bound, end) = if crate::check::reads_name(hi, &target) {
                    (Frag::default(), before(self, hi))
                } else if self.fixed_bound(hi) {
                    (Frag::default(), self.operand(hi))
                } else {
                    let name = self.temp();
                    let mut decl = Frag::of(format!(", {name} = "));
                    decl.f(self.expr(hi));
                    (decl, Frag::of(name))
                };
                let body = self.block_body(&f.body.stmts, Tail::Discard, self.signal.clone().as_deref());
                let mut line = Frag::at(stmt.span, loop_label(f.label.as_ref()));
                line.s(&format!("for (let {target} = "));
                line.f(start)
                    .f(bound)
                    .s(&format!("; {target} {} ", if closed { "<=" } else { "<" }))
                    .f(end)
                    .s(&format!("; {target}++) "))
                    .f(body);
                self.push_stmt(line);
            }
            // `for i in r` of a range value (`xs.indices`): a counting loop over its bounds, read
            // once, as Swift's range is a value.
            StmtKind::For(f)
                if !f.case
                    && f.filter.is_none()
                    && matches!(self.ck.types.get(&f.iter.id), Some(Ty::Range(..))) =>
            {
                let closed = matches!(self.ck.types.get(&f.iter.id), Some(Ty::Range(_, true)));
                let value = self.range_value(&f.iter);
                let target = match self.binding_target(&f.pattern) {
                    t if t == "_" => self.temp(),
                    t => t,
                };
                let end = self.temp();
                let body = self.block_body(&f.body.stmts, Tail::Discard, self.signal.clone().as_deref());
                let mut line = Frag::at(stmt.span, loop_label(f.label.as_ref()));
                line.s(&format!(
                    "for (let {target} = {value}.lowerBound, {end} = {value}.upperBound; {target} {} {end}; {target}++) ",
                    if closed { "<=" } else { "<" }
                ))
                .f(body);
                self.push_stmt(line);
            }
            StmtKind::For(f) => {
                let iter_ty = self.ck.types.get(&f.iter.id).cloned().unwrap_or(Ty::Unknown);
                let mut iter = match self.enumerated_list(&f.iter) {
                    // `for (i, x) in xs.enumerated()`: the array's own `[i, x]` entries.
                    Some(list) => {
                        let mut out = self.operand(list);
                        out.s(".entries()");
                        out
                    }
                    // `for i in 0..<n where …`: its array.
                    None if matches!(iter_ty, Ty::Range(..)) => self.range_array(&f.iter),
                    None => self.expr(&f.iter),
                };
                if matches!(iter_ty, Ty::Map(_)) {
                    iter = iter.wrap("Object.entries(", ")");
                }
                // `for ch in s`: its characters (grapheme clusters, as `s.count` counts them).
                if matches!(iter_ty, Ty::Str | Ty::Strings(_)) {
                    self.import_text("characters as $characters");
                    iter = iter.wrap("$characters(", ")");
                }
                // `for case let .item(x) in items`: each element in a name, skipped unless it
                // matches (its tests set the names it binds first).
                let (target, mut skip) = if f.case {
                    let name = self.temp();
                    let tests = self.pattern_test(&f.pattern, &name);
                    (name, (!tests.is_empty()).then(|| tests.join(" && ")))
                } else {
                    (self.binding_target(&f.pattern), None)
                };
                // `where cond`: read with the element's names, at the top of each turn.
                if let Some(filter) = &f.filter {
                    let cond = self.lazy(|e| e.expr(filter)).text;
                    skip = Some(match skip {
                        Some(tests) => format!("{tests} && ({cond})"),
                        None => cond,
                    });
                }
                let body = self.block_body(&f.body.stmts, Tail::Discard, self.signal.clone().as_deref());
                let mut line = Frag::at(stmt.span, loop_label(f.label.as_ref()));
                line.s(&format!("for (const {target} of "));
                match skip {
                    Some(tests) => {
                        line.f(iter).s(&format!(") {{\nif (!({tests})) continue;\n")).f(body).s("\n}");
                    }
                    None => {
                        line.f(iter).s(") ").f(body);
                    }
                }
                self.push_stmt(line);
            }
            StmtKind::Expr(expr) => self.tail_expr(expr, &Tail::Discard),
            StmtKind::Defer(block) => {
                let body = self.block_body(&block.stmts, Tail::Discard, None);
                self.push_stmt(body);
            }
            // `guard c else { … }`: `if (!(c)) { … }`; what `c` binds reads its path after it.
            StmtKind::Guard(g) => {
                let cond = self.condition(&g.cond);
                let body = self.block_body(&g.otherwise.stmts, Tail::Discard, self.signal.clone().as_deref());
                let mut line = Frag::at(stmt.span, "if (!(");
                line.f(cond).s(")) ").f(body);
                self.push_stmt(line);
            }
            // `fallthrough`: its next case's body is written after it (`match_stmt`).
            StmtKind::Fallthrough => {}
            // `func inner(…) { … }`: a JS function where it is (it captures, and calls itself).
            StmtKind::Func(f) => {
                let function = self.function(f, None);
                self.push_stmt(function);
            }
            StmtKind::Throw(value) => {
                let value = self.expr(value);
                let mut line = Frag::at(stmt.span, "throw ");
                line.f(value).s(";");
                self.push_stmt(line);
            }
            StmtKind::Do(d) => self.do_stmt(d, stmt.span),
            StmtKind::Break(label) | StmtKind::Continue(label) => {
                let word = if matches!(stmt.kind, StmtKind::Break(_)) { "break" } else { "continue" };
                let target = match label {
                    Some(label) => Some(js_name(&label.name)),
                    None => {
                        self.ck.switch_breaks.get(&stmt.span).and_then(|s| self.switch_labels.get(s)).cloned()
                    }
                };
                let text = match target {
                    Some(target) => format!("{word} {target};"),
                    None => format!("{word};"),
                };
                self.push_stmt(Frag::at(stmt.span, text));
            }
        }
    }

    /// `do { … } catch … { … }`: one JS `try`; several catches test the error in order, and
    /// one that matches none rethrows it.
    fn do_stmt(&mut self, d: &DoStmt, span: Span) {
        let signal = self.signal.clone();
        let body = self.block_body(&d.body.stmts, Tail::Discard, signal.as_deref());
        let mut line = Frag::at(span, "try ");
        line.f(body);
        match d.catches.as_slice() {
            [] => {
                line.s(" finally {}");
            }
            [only]
                if only.pattern.is_none()
                    && !self.ck.catch_casts.contains_key(&only.span)
                    && !self.ck.catch_enums.contains_key(&only.span) =>
            {
                let name = only.name.as_ref().map_or("error".to_string(), |n| js_name(&n.name));
                let body = self.block_body(&only.body.stmts, Tail::Discard, signal.as_deref());
                // The caught value is Bloom's `Error`: TS's `Error` (a catch binding is TS's
                // `unknown`), as a function that takes one declares it.
                line.s(&format!(" catch ($error) {{\nconst {name} = $error as Error;\n"));
                // In a task, a throw once it is cancelled (an aborted request) is the
                // cancellation itself: the task stops, and no `catch` runs.
                if let Some(signal) = &signal {
                    line.s(&format!("if ({signal}.aborted) return;\n"));
                }
                line.f(body).s("\n}");
            }
            catches => {
                line.s(" catch ($error) {\n");
                if let Some(signal) = &signal {
                    line.s(&format!("if ({signal}.aborted) return;\n"));
                }
                // A catch of an untyped error as a Bloom enum reads it through a name of that
                // type (a TS cast; its cases are tested first).
                let mut typed: HashMap<Span, String> = HashMap::default();
                for catch in catches {
                    if let Some(def) = self.ck.catch_enums.get(&catch.span).copied() {
                        // One name per catch: TS narrows a name through the chain's tests.
                        let name = self.temp();
                        let ts = self.ts_type(&Ty::Adt(def, Vec::new()));
                        line.s(&format!("const {name} = $error as {ts};\n"));
                        typed.insert(catch.span, name);
                    }
                }
                let mut caught_all = false;
                for (index, catch) in catches.iter().enumerate() {
                    // `catch let e as HTTPError`: what `HTTPError$$cast` makes of the error, when
                    // it is one.
                    let cast = self.ck.catch_casts.get(&catch.span).cloned();
                    // `catch ParseError.empty`, `catch let e as ParseError`: one of the enum's
                    // cases first, then the pattern.
                    let value = typed.get(&catch.span).cloned().unwrap_or_else(|| "$error".to_string());
                    let shape =
                        self.ck.catch_enums.get(&catch.span).map(|def| self.enum_shape_test(*def, &value));
                    let test = match (&catch.pattern, &cast) {
                        (Some(pattern), _) => {
                            let mut tests = self.pattern_test(pattern, &value);
                            tests.splice(0..0, shape.clone());
                            if tests.is_empty() { None } else { Some(tests.join(" && ")) }
                        }
                        (None, Some(cast)) => Some(format!("{cast}($error) !== undefined")),
                        (None, None) => shape.clone(),
                    };
                    let mut lines = Vec::new();
                    if catch.pattern.is_none() {
                        let name = catch.name.as_ref().map_or("error".to_string(), |n| js_name(&n.name));
                        match (&cast, self.ck.catch_enums.get(&catch.span)) {
                            (Some(cast), _) => lines.push(format!("const {name} = {cast}($error)!;")),
                            (None, Some(_)) => lines.push(format!("const {name} = {value};")),
                            (None, None) => lines.push(format!("const {name} = $error as Error;")),
                        }
                    }
                    let body = self.block_body(&catch.body.stmts, Tail::Discard, signal.as_deref());
                    let head = match (&test, index) {
                        (Some(test), 0) => format!("if ({test}) "),
                        (Some(test), _) => format!(" else if ({test}) "),
                        (None, 0) => String::new(),
                        (None, _) => " else ".to_string(),
                    };
                    line.s(&head);
                    if lines.is_empty() {
                        line.f(body);
                    } else {
                        line.s("{\n").s(&lines.join("\n")).s("\n").f(body).s("\n}");
                    }
                    if test.is_none() {
                        caught_all = true;
                        break;
                    }
                }
                if !caught_all {
                    line.s(" else {\nthrow $error;\n}");
                }
                line.s("\n}");
            }
        }
        self.push_stmt(line);
    }

    /// The JS binding a `let` pattern writes (`x`, `{ a, b: c }`, `[a, b]`).
    fn binding_target(&self, pattern: &Pattern) -> String {
        match &pattern.kind {
            PatternKind::Bind(name) => self.bound_name(name),
            PatternKind::Wildcard => "_".into(),
            PatternKind::Tuple(items) => {
                // `(_, b)`: a hole, `[, b]`.
                let items: Vec<String> =
                    items
                        .iter()
                        .map(|p| {
                            if p.kind == PatternKind::Wildcard {
                                String::new()
                            } else {
                                self.binding_target(p)
                            }
                        })
                        .collect();
                format!("[{}]", items.join(", "))
            }
            PatternKind::Record(fields) => {
                let parts: Vec<String> = fields
                    .iter()
                    .map(|(name, sub)| match sub {
                        Some(sub) => format!("{}: {}", prop_key(&name.name), self.binding_target(sub)),
                        None if self.ck.renamed.contains_key(&name.span) => {
                            format!("{}: {}", prop_key(&name.name), self.bound_name(name))
                        }
                        None => js_name(&name.name),
                    })
                    .collect();
                format!("{{ {} }}", parts.join(", "))
            }
            _ => "_".into(),
        }
    }

    fn assign(&mut self, a: &AssignStmt, span: Span) {
        let (res, given) = match self.assign_override.take() {
            Some((res, value)) => (res, Some(value)),
            None => match self.ck.assigns.get(&a.span).cloned() {
                Some(res) => (res, None),
                None => return,
            },
        };
        let op = match a.op {
            AssignOp::Set => None,
            AssignOp::Add => Some("+"),
            AssignOp::Sub => Some("-"),
            AssignOp::Mul => Some("*"),
            AssignOp::Div => Some("/"),
            AssignOp::Rem => Some("%"),
            AssignOp::BitAnd => Some("&"),
            AssignOp::BitOr => Some("|"),
            AssignOp::BitXor => Some("^"),
            AssignOp::Shl => Some("<<"),
            AssignOp::Shr => Some(">>"),
        };
        // `h ^= x`: through the 64-bit helper its operator is (`$bxor(h, x)`).
        let bit_helper = a.op.binary().and_then(bit_helper);
        if let Some(helper) = bit_helper {
            self.helpers.insert(helper);
        }
        // `xs += ys` of an array: a new one, `[...xs, ...ys]` (a literal's items in place).
        let list = op.is_some() && matches!(self.ck.types.get(&a.value.id), Some(Ty::List(_)));
        let awaited = expr_awaits(&a.value) && matches!(res, AssignRes::State { functional: true, .. });
        // A live state's updater (`setX((x) => x + 1)`) reads its own argument, not the live value.
        let updater = match res {
            AssignRes::State { local, functional: true, .. } if !awaited => Some(local),
            AssignRes::KeyPath { local, state: true } => Some(local),
            _ => None,
        };
        let next_off = updater.or(self.live_off);
        let outer_off = std::mem::replace(&mut self.live_off, next_off);
        let mut value = match &a.value.kind {
            _ if given.is_some() => given.expect("the new value"),
            ExprKind::List(items) if list && !awaited => {
                let items: Vec<Frag> = items.iter().map(|item| self.expr(item)).collect();
                Frag::join(items, ", ")
            }
            _ => self.expr(&a.value),
        };
        self.live_off = outer_off;
        // `state = await f(state)`: awaited before the update, which is not async.
        if awaited {
            let temp = self.temp();
            let mut line = Frag::at(a.value.span, format!("const {temp} = "));
            line.f(value).s(";");
            self.push_stmt(line);
            value = Frag::of(temp);
        }
        // `xs += ys` on an owned `var` or class field (`crate::cow`): appended in place.
        let owned_field =
            list && matches!(res, AssignRes::Place { model: Some(false), .. }) && self.owned_field(&a.target);
        let appended = owned_field
            || list
                && matches!(&res, AssignRes::Var { local, fields } if fields.is_empty() && self.cow.owned.contains(local));
        let literal = !awaited && matches!(a.value.kind, ExprKind::List(_));
        if appended {
            let name = match &res {
                AssignRes::Var { local, .. } => self.local_name(*local),
                _ => self.expr(&a.target).text,
            };
            let line = if literal {
                let mut line = Frag::at(span, format!("{name}.push("));
                line.f(value).s(");");
                line
            } else {
                self.helpers.insert("appendAll");
                let mut line = Frag::at(span, format!("$appendAll({name}, "));
                line.f(value).s(");");
                line
            };
            self.push_stmt(line);
            return;
        }
        if list && (awaited || !matches!(a.value.kind, ExprKind::List(_))) {
            let mut out = Frag::of("...");
            out.f(value);
            value = out;
        }
        // Whether the place assigned is an `Int`.
        let int_target = match (&a.target.kind, &res) {
            (
                ExprKind::Name(_),
                AssignRes::Var { local, .. } | AssignRes::State { local, .. } | AssignRes::Bound { local },
            ) => matches!(self.ck.locals[*local].ty, Ty::Int),
            _ => matches!(self.ck.types.get(&a.target.id), Some(Ty::Int)),
        };
        // `n += k` on an `Int`: a dev build traps a result outside ±(2^53 − 1), as `n + k` does.
        let int_check = self.options.dev
            && op.is_some()
            && matches!(self.ck.types.get(&a.value.id), Some(Ty::Int))
            && int_target;
        if int_check {
            self.helpers.insert("int");
        }
        // `n /= k` of two `Int`s truncates; a `Double` divided by an `Int` does not.
        let int_division =
            a.op == AssignOp::Div && matches!(self.ck.types.get(&a.value.id), Some(Ty::Int)) && int_target;
        // `p += q` of a type with an operator's function: `p = T$$addAssign(p, q)` / `T$$add(p, q)`.
        let user_op = self.ck.assign_operators.get(&a.span).map(|f| js_name(f));
        let combine = |current: Frag, value: Frag| -> Frag {
            match op {
                Some(_) if let Some(func) = &user_op => {
                    let mut out = Frag::of(format!("{func}("));
                    out.f(current).s(", ").f(value).s(")");
                    out
                }
                Some(_) if list => {
                    let mut out = Frag::of("[...");
                    out.f(current).s(", ").f(value).s("]");
                    out
                }
                Some(_) if bit_helper.is_some() => {
                    let mut out = Frag::of(format!("${}(", bit_helper.unwrap_or_default()));
                    out.f(current).s(", ").f(value).s(")");
                    if int_check { out.wrap("$int(", ")") } else { out }
                }
                Some(op) => {
                    let mut out = current;
                    out.s(&format!(" {op} ")).f(value.wrap("(", ")"));
                    // `n /= k` of an `Int` truncates toward zero, as `n / k` does (spec 4.3).
                    if int_division {
                        out.wrap("Math.trunc(", ")")
                    } else if int_check {
                        out.wrap("$int(", ")")
                    } else {
                        out
                    }
                }
                None => value,
            }
        };
        match res {
            // `next[keyPath: key] = v`: a copy with that field (a value type's write), typed as
            // the value it replaces (TS widens a computed key).
            AssignRes::KeyPath { local, state } => {
                let ExprKind::KeyPathIndex(_, key) = &a.target.kind else { return };
                let name = self.local_name(local);
                let key_frag = self.expr(key);
                // One field written by its name (`\\.likes`); any other key path (nested, or a
                // value that may be one) through `$keyPathSet`, rebuilding each level it crosses.
                let single = matches!(&key.kind, ExprKind::KeyPath { path, chained, .. } if path.len() == 1 && !chained[0]);
                // `next[keyPath: key] += v`: the field it replaces, combined (a state's from its
                // updater's own argument, which has the state's name).
                let current = if single {
                    let mut current = Frag::of(name.clone());
                    current.s("[").f(self.expr(key)).s("]");
                    current
                } else {
                    self.helpers.insert("keyPath");
                    let ty = self.ck.types.get(&a.value.id).cloned().unwrap_or(Ty::Unknown);
                    let mut current = Frag::of(format!("$keyPath<{}>({name}, ", self.ts_type(&ty)));
                    current.f(self.expr(key)).s(")");
                    current
                };
                let value = combine(current, value);
                let copy = if single {
                    let mut copy = Frag::of(format!("({{ ...{name}, ["));
                    copy.f(key_frag).s("]: ").f(value).s(&format!(" }} as typeof {name})"));
                    copy
                } else {
                    self.helpers.insert("keyPathSet");
                    let mut copy = Frag::of(format!("$keyPathSet({name}, "));
                    copy.f(key_frag).s(", ").f(value).s(")");
                    copy
                };
                let line = if state {
                    let setter = self.setter(local);
                    let mut line = Frag::at(span, format!("{setter}(({name}) => "));
                    line.f(copy).s(");");
                    line
                } else {
                    let mut line = Frag::at(span, format!("{name} = "));
                    line.f(copy).s(";");
                    line
                };
                self.push_stmt(line);
            }
            // Through a computed property's `set`: a class's is the call; a value type's writes
            // its place back with the copy the setter gives (`x = T$set$name(x, v)`).
            AssignRes::Setter { func, getter, place } => {
                // `x.name = v` (a computed or observed property), or `x[i, j] = v` (a subscript,
                // its index the setter's and getter's arguments).
                let (object, field, indices): (&Expr, Option<&Ident>, Vec<Frag>) = match &a.target.kind {
                    ExprKind::Field(object, field) => (object, Some(field), Vec::new()),
                    ExprKind::Index(object, index) => {
                        let call = crate::check::subscript_call(object, index);
                        let indices = call.args.iter().map(|arg| self.expr(&arg.value)).collect();
                        (object, None, indices)
                    }
                    _ => return,
                };
                let receiver = self.expr(object);
                let mut args = receiver.clone();
                for index in &indices {
                    args.s(", ").f(index.clone());
                }
                // A stored property with observers is read as the field; a computed one by its getter.
                let stored = field.is_some_and(|field| {
                    matches!(self.expr_ty(object), Ty::Adt(def, _)
                        if self.ck.defs[def].fields().iter().any(|f| f.name == field.name))
                });
                let current = match field {
                    Some(field) if stored => Frag::of(member_path(&receiver.text, &field.name)),
                    _ => {
                        let mut current = Frag::of(format!("{}(", js_name(&getter)));
                        current.f(args.clone()).s(")");
                        current
                    }
                };
                let new = combine(current, value);
                let mut call = Frag::of(format!("{}(", js_name(&func)));
                call.f(args).s(", ").f(new).s(")");
                match place {
                    None => {
                        let mut line = Frag::at(span, "");
                        line.f(call).s(";");
                        self.push_stmt(line);
                    }
                    Some(place) => {
                        let target = AssignStmt {
                            target: object.clone(),
                            op: AssignOp::Set,
                            value: Expr { id: ExprId(u32::MAX), kind: ExprKind::Error, span: object.span },
                            span: a.span,
                        };
                        self.assign_override = Some((*place, call));
                        self.assign(&target, span);
                    }
                }
            }
            AssignRes::Bound { local } => {
                let name = self.local_name(local);
                let current = if self.in_dom_view() {
                    let v = self.dom_import("$v");
                    format!("{v}({name}[0])")
                } else {
                    format!("{name}[0]")
                };
                let new = combine(Frag::of(current), value);
                let mut line = Frag::at(span, format!("{name}[1]("));
                line.f(new).s(");");
                self.push_stmt(line);
            }
            AssignRes::Place { local, model, raw } => {
                // The place's segments from its root: fields, and elements (each index once).
                enum Seg {
                    /// A field, and the cast a value written to it takes (`mutable_cast`).
                    Field(String, Option<String>),
                    /// An element: its index (or key), and whether it is a dictionary's.
                    Index(String, bool),
                    /// A `[K: V]`'s value by its key: a `Map`'s `get`/`set`.
                    Key(String),
                }
                let mut parts = Vec::new();
                let mut target = &a.target;
                loop {
                    match &target.kind {
                        ExprKind::Field(inner, name) => {
                            parts.push((None, Some(name.name.clone())));
                            target = inner;
                        }
                        ExprKind::Index(inner, index) => {
                            parts.push((Some(&**index), None));
                            target = inner;
                        }
                        _ => break,
                    }
                }
                parts.reverse();
                // The type at each segment, from the root's: what tells a `[K: V]`'s key.
                let mut at_ty = self.ck.locals[local].ty.clone();
                let segs: Vec<Seg> = parts
                    .into_iter()
                    .map(|(index, field)| match (index, field) {
                        (Some(index), _) => {
                            let dict = matches!(at_ty, Ty::Dict(..));
                            at_ty = match std::mem::replace(&mut at_ty, Ty::Unknown) {
                                Ty::List(t) | Ty::Map(t) | Ty::Dict(_, t) => *t,
                                _ => Ty::Unknown,
                            };
                            let key = self.path_or_temp(index);
                            if dict {
                                Seg::Key(key)
                            } else {
                                Seg::Index(key, self.ck.map_writes.contains(&index.id))
                            }
                        }
                        (_, Some(field)) => {
                            let cast = self.mutable_cast(&at_ty, &field);
                            at_ty = match &at_ty {
                                Ty::Adt(def, args) => self.ck.defs[*def]
                                    .fields()
                                    .iter()
                                    .find(|f| f.name == field)
                                    .map_or(Ty::Unknown, |f| substitute(&f.ty, args)),
                                _ => Ty::Unknown,
                            };
                            Seg::Field(field, cast)
                        }
                        _ => unreachable!(),
                    })
                    .collect();
                let root = self.local_name(local);
                let path = |base: &str, seg: &Seg| match seg {
                    Seg::Field(f, _) => member_path(base, f),
                    // The element is there (Swift traps when it is not): TS reads it non-null.
                    Seg::Index(i, _) => format!("{base}[{i}]!"),
                    Seg::Key(k) => format!("{base}.get({k})!"),
                };
                let mut current = root.clone();
                for seg in &segs {
                    current = path(&current, seg);
                }
                let leaf = combine(Frag::of(current), value);
                // An owned `var`'s element (`crate::cow`): written in place, the levels below it
                // rebuilt.
                let in_place = model.is_none()
                    && self.cow.owned.contains(&local)
                    && matches!(segs.first(), Some(Seg::Index(..) | Seg::Key(_)));
                // An owned class field's element (`self.cache[k] = v`): written in place too.
                let field_in_place = model == Some(false)
                    && matches!(segs.get(1), Some(Seg::Index(..) | Seg::Key(_)))
                    && matches!(&segs[0], Seg::Field(f, _) if self.cow.owns_field(Some(&self.ck.locals[local].ty), f));
                // Rebuilt from the innermost segment out: a fresh object or list at each.
                let (base, rest) = match model {
                    Some(_) if field_in_place => (path(&path(&root, &segs[0]), &segs[1]), &segs[2..]),
                    Some(_) => (path(&root, &segs[0]), &segs[1..]),
                    None if in_place => (path(&root, &segs[0]), &segs[1..]),
                    None => (root.clone(), &segs[..]),
                };
                // Written in place: the element (`xs[i] = …`), or a dictionary's key through its
                // `set` (`table.set(k, …)`).
                let mut set_key: Option<String> = None;
                let written = match (&segs[0], segs.get(1)) {
                    // A `[String: V]`'s key (a JS object's): through `$put`, so `"__proto__"` is
                    // a key as any other (`table[k] = v` would set the prototype).
                    (Seg::Index(i, true), _) if in_place => {
                        self.helpers.insert("put");
                        set_key = Some(format!("$put({root}, {i}, "));
                        String::new()
                    }
                    (Seg::Index(i, _), _) if in_place => format!("{root}[{i}]"),
                    (Seg::Key(k), _) if in_place => {
                        set_key = Some(format!("{root}.set({k}, "));
                        String::new()
                    }
                    (Seg::Field(..), Some(Seg::Index(i, true))) if field_in_place => {
                        self.helpers.insert("put");
                        set_key = Some(format!("$put({}, {i}, ", path(&root, &segs[0])));
                        String::new()
                    }
                    (Seg::Field(..), Some(Seg::Index(i, _))) if field_in_place => {
                        format!("{}[{i}]", path(&root, &segs[0]))
                    }
                    (Seg::Field(..), Some(Seg::Key(k))) if field_in_place => {
                        set_key = Some(format!("{}.set({k}, ", path(&root, &segs[0])));
                        String::new()
                    }
                    _ => base.clone(),
                };
                let mut bases = vec![base.clone()];
                for seg in rest {
                    let next = path(bases.last().expect("a base"), seg);
                    bases.push(next);
                }
                let mut built = leaf;
                for (depth, seg) in rest.iter().enumerate().rev() {
                    let at = &bases[depth];
                    built = match seg {
                        Seg::Field(f, ty) => {
                            let mut out = Frag::of(format!("{{ ...{at}, {}: ", prop_key(f)));
                            out.f(cast(built, ty.as_deref())).s(" }");
                            out
                        }
                        Seg::Index(i, true) => {
                            let mut out = Frag::of(format!("{{ ...{at}, [{i}]: "));
                            out.f(built).s(" }");
                            out
                        }
                        Seg::Index(i, false) => {
                            self.helpers.insert("at");
                            let mut out = Frag::of(format!("$at({at}, {i}, "));
                            out.f(built).s(")");
                            out
                        }
                        Seg::Key(k) => {
                            self.helpers.insert("mapWith");
                            let mut out = Frag::of(format!("$mapWith({at}, {k}, "));
                            out.f(built).s(")");
                            out
                        }
                    };
                }
                let mut line = match (model, raw) {
                    (Some(_), false) => {
                        let Seg::Field(field, _) = &segs[0] else { unreachable!("a model's field") };
                        let mut line = Frag::at(span, format!("{root}.$set({}, ", string_literal(field)));
                        line.f(built).s(")");
                        line
                    }
                    _ if set_key.is_some() => {
                        let mut line = Frag::at(span, set_key.clone().unwrap_or_default());
                        line.f(built).s(")");
                        line
                    }
                    _ => {
                        let mut line = Frag::at(span, format!("{written} = "));
                        line.f(built);
                        line
                    }
                };
                line.s(";");
                self.push_stmt(line);
            }

            AssignRes::State { local, fields, functional } => {
                let name = self.local_name(local);
                let setter = self.setter(local);
                let new = if fields.is_empty() {
                    combine(Frag::of(name.clone()), value)
                } else {
                    let root = self.ck.locals[local].ty.clone();
                    let casts = self.mutable_casts(&root, &fields);
                    updated(&name, &fields, &casts, combine(Frag::of(field_path(&name, &fields)), value))
                };
                let mut line = Frag::at(span, format!("{setter}("));
                // A signal's read is its value now: no updater needed for the DOM renderer.
                if functional && !self.in_dom_view() {
                    // An object literal as the arrow's body is parenthesised (`{` would open a block).
                    let object = new.text.trim_start().starts_with('{');
                    line.s(&format!("({name}) => ")).f(if fields.is_empty() && !object {
                        new
                    } else {
                        new.wrap("(", ")")
                    });
                } else {
                    line.f(new);
                }
                line.s(");");
                self.push_stmt(line);
            }
            AssignRes::Foreign => {
                let mut line = Frag::at(span, "");
                line.f(self.expr(&a.target)).s(&format!(" {} ", a.op.text())).f(value).s(";");
                self.push_stmt(line);
            }
            AssignRes::Var { local, fields } => {
                let name = self.local_name(local);
                let new = if fields.is_empty() {
                    combine(Frag::of(name.clone()), value)
                } else {
                    let root = self.ck.locals[local].ty.clone();
                    let casts = self.mutable_casts(&root, &fields);
                    updated(&name, &fields, &casts, combine(Frag::of(field_path(&name, &fields)), value))
                };
                let mut line = Frag::at(span, format!("{name} = "));
                line.f(new).s(";");
                self.push_stmt(line);
            }
        }
    }

    // ---- control flow -----------------------------------------------------

    /// An `if` whose branches are each one expression, with no `let` to bind: a ternary.
    fn simple_if(&self, if_expr: &IfExpr) -> bool {
        let one = |b: &Block| matches!(b.stmts.as_slice(), [Stmt { kind: StmtKind::Expr(e), .. }] if !matches!(e.kind, ExprKind::If(_) | ExprKind::Match(_)) || matches!(&e.kind, ExprKind::If(i) if self.simple_if(i)));
        matches!(if_expr.cond, Cond::Expr(_))
            && one(&if_expr.then)
            && match if_expr.otherwise.as_deref() {
                Some(Else::Block(b)) => one(b),
                Some(Else::If(e)) => matches!(&e.kind, ExprKind::If(i) if self.simple_if(i)),
                None => false,
            }
    }

    fn simple_match(&self, m: &MatchExpr) -> bool {
        m.arms.iter().all(|arm| matches!(arm.body, ArmBody::Expr(_)) && !binds(&arm.pattern))
            && is_path(&m.scrutinee)
    }

    fn if_stmt(&mut self, if_expr: &IfExpr, tail: &Tail) {
        let cond = self.condition(&if_expr.cond);
        let signal = self.signal.clone();
        self.bufs.push(Vec::new());
        self.stmts(&if_expr.then.stmts, tail.clone(), signal.as_deref());
        if if_expr.then.stmts.is_empty() {
            self.bind_unit(tail);
        }
        let then = self.bufs.pop().expect("then");
        let mut line = Frag::of("if (");
        line.f(cond).s(") {\n");
        for l in then {
            line.f(l).s("\n");
        }
        line.s("}");
        match if_expr.otherwise.as_deref() {
            Some(Else::If(next)) => {
                let ExprKind::If(next_if) = &next.kind else { unreachable!() };
                self.bufs.push(Vec::new());
                self.if_stmt(next_if, tail);
                let rest = self.bufs.pop().expect("else");
                line.s(" else {\n");
                for l in rest {
                    line.f(l).s("\n");
                }
                line.s("}");
            }
            Some(Else::Block(block)) => {
                self.bufs.push(Vec::new());
                self.stmts(&block.stmts, tail.clone(), signal.as_deref());
                let rest = self.bufs.pop().expect("else");
                line.s(" else {\n");
                for l in rest {
                    line.f(l).s("\n");
                }
                line.s("}");
            }
            None => {
                if let Tail::Bind(name) = tail {
                    line.s(&format!(" else {{\n{name} = undefined;\n}}"));
                }
            }
        }
        self.push_stmt(line);
    }

    fn bind_unit(&mut self, tail: &Tail) {
        if let Tail::Bind(name) = tail {
            self.push_stmt(Frag::of(format!("{name} = undefined;")));
        }
    }

    /// A condition's test; the names an `if let` binds become aliases of their paths.
    fn condition(&mut self, cond: &Cond) -> Frag {
        match cond {
            // Swift's condition list: one `&&` chain. A clause after the first is evaluated only
            // when the ones before it hold: its subject is a path read in place, or a temp set in
            // the chain (`($t1 = f(a)) != null`), and anything it would compute beforehand is
            // computed in the chain too (`lazy_clause`).
            Cond::List(clauses) => {
                let mut parts = Vec::new();
                for (index, clause) in clauses.iter().enumerate() {
                    let part = if index == 0 { self.condition(clause) } else { self.lazy_clause(clause) };
                    parts.push(part.wrap("(", ")"));
                }
                Frag::join(parts, " && ")
            }
            Cond::Expr(expr) => self.expr(expr),
            Cond::Let(pattern, value) => {
                let value_ty = self.ck.pattern_tys.get(&value.span).cloned().unwrap_or(Ty::Unknown);
                // `if let deck = deck` of a `View?`: a view is made each time it is read (a prop of a view is a getter that builds it), so it is read once, into a
                // temp, and the arm's name is that temp: a path read in place would build it again for the test and for each use, and the ones that were never
                // drawn would stay alive (their navigators, their effects).
                if let PatternKind::Bind(bound) = &pattern.kind
                    && self.options.renderer == crate::Renderer::Dom
                    && matches!(&value_ty, Ty::Option(inner) if matches!(**inner, Ty::View(_)))
                {
                    let name = self.temp();
                    let ts = self.ts_type(&value_ty);
                    self.push_stmt(Frag::of(format!("let {name}: {ts};")));
                    let assigned = self.in_place(value);
                    let mut set = Frag::of(format!("({name} = "));
                    set.f(assigned).s(")");
                    self.alias(bound, &name);
                    set.s(" != null");
                    return set;
                }
                let subject = self.subject(value, &[pattern]);
                // `if let v = optional` unwraps (so does a TS value Bloom does not map, which may be
                // `undefined`: `if let p = state.panels[host]` of a `Readonly<Record<…>>`); any
                // other pattern matches.
                if let PatternKind::Bind(name) = &pattern.kind
                    && unwrapped(&value_ty)
                {
                    self.alias(name, &subject);
                    return Frag::of(format!("{subject} != null"));
                }
                // `if let _ = optional`: whether it holds a value (it was always true).
                if pattern.kind == PatternKind::Wildcard && unwrapped(&value_ty) {
                    return Frag::of(format!("{subject} != null"));
                }
                let tests = self.pattern_test(pattern, &subject);
                Frag::of(if tests.is_empty() { "true".to_string() } else { tests.join(" && ") })
            }
            // `case .ready(let x) = load`: its pattern's tests (a bare name matches anything).
            Cond::Case(pattern, value) => {
                let subject = self.subject(value, &[pattern]);
                if let PatternKind::Bind(name) = &pattern.kind {
                    self.alias(name, &subject);
                    return Frag::of("true");
                }
                let tests = self.pattern_test(pattern, &subject);
                Frag::of(if tests.is_empty() { "true".to_string() } else { tests.join(" && ") })
            }
        }
    }

    /// A condition list's later clause, evaluated in its place in the `&&` chain, never before
    /// the clauses ahead of it hold.
    fn lazy_clause(&mut self, clause: &Cond) -> Frag {
        match clause {
            Cond::Let(pattern, value) | Cond::Case(pattern, value)
                if !(self.stable_path(value)
                    && !matches!(value.kind, ExprKind::Call(_))
                    && !self.var_rooted(value)
                    && !self.through_class(value)
                    && !self.reads_live_path(value)) =>
            {
                // `let x = v` unwraps; `case x = v` binds it whole.
                let unwraps = matches!(clause, Cond::Let(..));
                let value_ty = self.ck.pattern_tys.get(&value.span).cloned().unwrap_or(Ty::Unknown);
                let name = self.temp();
                let ts = self.ts_type(&value_ty);
                self.push_stmt(Frag::of(format!("let {name}: {ts};")));
                let assigned = self.in_place(value);
                let mut set = Frag::of(format!("({name} = "));
                set.f(assigned).s(")");
                if let (true, PatternKind::Bind(bound)) = (unwraps, &pattern.kind)
                    && unwrapped(&value_ty)
                {
                    self.alias(bound, &name);
                    set.s(" != null");
                    return set;
                }
                if unwraps && pattern.kind == PatternKind::Wildcard && unwrapped(&value_ty) {
                    set.s(" != null");
                    return set;
                }
                let tests = self.pattern_test(pattern, &name);
                let tests = if tests.is_empty() { "true".to_string() } else { tests.join(" && ") };
                set.wrap("(", &format!(", {tests})"))
            }
            Cond::Let(..) | Cond::Case(..) => self.lazy(|e| e.condition(clause)),
            Cond::Expr(expr) => self.lazy(|e| e.expr(expr)),
            Cond::List(_) => self.condition(clause),
        }
    }

    /// `value` computed where it is read: what it would compute first (statements it pushes)
    /// is computed with it, in a function called there.
    fn in_place(&mut self, value: &Expr) -> Frag {
        self.lazy(|e| e.expr(value))
    }

    fn lazy(&mut self, emit: impl FnOnce(&mut Self) -> Frag) -> Frag {
        self.bufs.push(Vec::new());
        let value = emit(self);
        let before = self.bufs.pop().expect("the clause");
        if before.is_empty() {
            return value;
        }
        // `(() => { … })()`, or `(await (async () => { … })())` when it awaits: each parenthesis
        // closed once, so the result sits in a condition as any other operand does.
        let awaits = before.iter().any(|f| f.text.contains("await ")) || value.text.contains("await ");
        let mut out = Frag::of(if awaits { "(await (async () => {\n" } else { "(() => {\n" });
        for line in before {
            out.f(line).s("\n");
        }
        out.s("return ").f(value).s(if awaits { ";\n})())" } else { ";\n})()" });
        out
    }

    /// The type of what `expr` evaluates to.
    fn expr_ty(&self, expr: &Expr) -> Ty {
        self.ck.types.get(&expr.id).cloned().unwrap_or(Ty::Unknown)
    }

    /// Whether `object.name` reads a `@Transparent` struct's field (the object itself).
    fn transparent_read(&self, object: &Expr, name: &str) -> bool {
        let ty = match self.expr_ty(object) {
            Ty::Option(inner) => *inner,
            other => other,
        };
        self.ck.transparent_field(&ty).is_some_and(|(field, _)| field == name)
    }

    /// Whether `path` starts at a `var` (a value that can change while its bindings are read).
    fn var_rooted(&self, path: &Expr) -> bool {
        let mut root = path;
        while let ExprKind::Field(inner, _) | ExprKind::Paren(inner) = &root.kind {
            root = inner;
        }
        matches!(self.ck.names.get(&root.id), Some(NameRes::Local(l)) if matches!(self.ck.locals[*l].kind, LocalKind::Var | LocalKind::Ref))
    }

    /// Whether `path` reads a field of a class instance (`self.handler`): a reference another
    /// task (or the binding's own closure, later) may change, so a binding of it is a copy, as
    /// Swift's `if let` is, and TS narrows the copy inside a closure.
    fn through_class(&self, path: &Expr) -> bool {
        let mut at = path;
        while let ExprKind::Field(inner, _) | ExprKind::Paren(inner) = &at.kind {
            if matches!(at.kind, ExprKind::Field(..))
                && let Ty::Adt(def, _) = self.expr_ty(inner)
                && self.ck.defs.get(def).is_some_and(|d| d.class.is_some())
            {
                return true;
            }
            at = inner;
        }
        false
    }

    /// `name` (a pattern's binding) reads `path`.
    fn alias(&mut self, name: &Ident, path: &str) {
        if let Some(local) = self.ck.pattern_locals.get(&name.span) {
            self.aliases.insert(*local, path.to_string());
        }
    }

    /// A value matched more than once: a path as is (one no `var` roots, so it
    /// cannot change under its bindings), anything else in a temp; an awaited
    /// TS promise is settled in place (`await_settled`), its value kept when
    /// one of `patterns` binds it.
    fn subject(&mut self, value: &Expr, patterns: &[&Pattern]) -> String {
        // Settled in place when every pattern is `.ok(…)`, `.err(…)` or `_`; a
        // pattern that binds the `Result` itself reads it whole.
        if let ExprKind::Await(inner) = &value.kind
            && self.ck.awaits.get(&value.id) == Some(&AwaitRes::Ts)
            && patterns.iter().all(|p| matches!(p.kind, PatternKind::Case { .. } | PatternKind::Wildcard))
        {
            let keep = patterns.iter().any(|p| {
                matches!(&p.kind, PatternKind::Case { name, args: Some(args), .. } if crate::check::result_case(&name.name) == Some("ok") && args.iter().any(binds))
            });
            let (ok, error) = self.await_settled(value, inner, keep);
            self.splits.insert(error.clone(), ok);
            return error;
        }
        if self.stable_path(value)
            && !matches!(value.kind, ExprKind::Call(_))
            && !self.var_rooted(value)
            && !self.through_class(value)
            && !self.reads_live_path(value)
        {
            return self.expr(value).text;
        }
        let name = self.temp();
        let emitted = self.expr(value);
        let mut line = Frag::at(value.span, format!("const {name} = "));
        line.f(emitted).s(";");
        self.push_stmt(line);
        name
    }

    fn match_stmt(&mut self, m: &MatchExpr, tail: &Tail) {
        let patterns: Vec<&Pattern> = m.arms.iter().map(|a| &a.pattern).collect();
        let subject = self.subject(&m.scrutinee, &patterns);
        let signal = self.signal.clone();
        let mut line = Frag::default();
        // Swift's `break` in a case leaves the `switch`: its `if` chain takes a label.
        if self.ck.switch_breaks.values().any(|s| *s == m.scrutinee.span) {
            let label = format!("$switch{}", self.switch_labels.len());
            line.s(&format!("{label}: "));
            self.switch_labels.insert(m.scrutinee.span, label);
        }
        let count = m.arms.len();
        for (index, arm) in m.arms.iter().enumerate() {
            let mut tests = self.pattern_test(&arm.pattern, &subject);
            let last = index + 1 == count && arm.guard.is_none();
            self.bufs.push(Vec::new());
            let guard = arm.guard.as_ref().map(|g| self.expr(g));
            match &arm.body {
                ArmBody::Expr(e) => self.tail_expr(e, tail),
                ArmBody::Block(b) => {
                    // `fallthrough`: each next case's body after this one's, as Swift runs them.
                    let mut stmts: Vec<Stmt> = Vec::new();
                    let mut at = index;
                    while let ArmBody::Block(body) = &m.arms[at].body {
                        let falls =
                            body.stmts.last().is_some_and(|s| matches!(s.kind, StmtKind::Fallthrough));
                        let own = if falls { &body.stmts[..body.stmts.len() - 1] } else { &body.stmts[..] };
                        stmts.extend(own.iter().cloned());
                        if !falls || at + 1 >= m.arms.len() {
                            break;
                        }
                        at += 1;
                        if let ArmBody::Expr(e) = &m.arms[at].body {
                            stmts.push(Stmt { kind: StmtKind::Expr(e.clone()), span: e.span });
                            break;
                        }
                    }
                    self.stmts(&stmts, tail.clone(), signal.as_deref());
                    if b.stmts.is_empty() {
                        self.bind_unit(tail);
                    }
                }
            }
            let body = self.bufs.pop().expect("arm");
            if index > 0 {
                line.s(" else ");
            }
            if last && index > 0 {
                line.s("{\n");
            } else {
                if tests.is_empty() {
                    tests.push("true".into());
                }
                line.s("if (").s(&tests.join(" && "));
                if let Some(guard) = guard {
                    line.s(" && (").f(guard).s(")");
                }
                line.s(") {\n");
            }
            for l in body {
                line.f(l).s("\n");
            }
            line.s("}");
        }
        self.push_stmt(line);
    }

    /// A pattern's tests on `subject`; the names it binds become aliases of their paths.
    fn pattern_test(&mut self, pattern: &Pattern, subject: &str) -> Vec<String> {
        let ty = self.ck.pattern_tys.get(&pattern.span).cloned().unwrap_or(Ty::Unknown);
        let mut tests = Vec::new();
        match &pattern.kind {
            PatternKind::Wildcard => {}
            PatternKind::Bind(name) => self.alias(name, subject),
            PatternKind::Literal(expr) => {
                let value = self.expr(expr).text;
                tests.push(format!("{subject} === {value}"));
            }
            // `2..<5`: within the bounds (`>= lo`, `< hi` or `<= hi`).
            PatternKind::Range { lo, hi, closed } => {
                if let Some(lo) = lo {
                    let lo = self.operand(lo).text;
                    tests.push(format!("{subject} >= {lo}"));
                }
                if let Some(hi) = hi {
                    let hi = self.operand(hi).text;
                    tests.push(format!("{subject} {} {hi}", if *closed { "<=" } else { "<" }));
                }
            }
            PatternKind::None => tests.push(format!("{subject} == null")),
            PatternKind::Tuple(items) => {
                for (i, item) in items.iter().enumerate() {
                    tests.extend(self.pattern_test(item, &format!("{subject}[{i}]")));
                }
            }
            PatternKind::Record(fields) => {
                for (name, sub) in fields {
                    let path = format!("{subject}.{}", name.name);
                    match sub {
                        Some(sub) => tests.extend(self.pattern_test(sub, &path)),
                        None => self.alias(name, &path),
                    }
                }
            }
            PatternKind::Or(alternatives) => {
                let alts: Vec<String> = alternatives
                    .iter()
                    .map(|a| {
                        let t = self.pattern_test(a, subject);
                        if t.is_empty() { "true".into() } else { format!("({})", t.join(" && ")) }
                    })
                    .collect();
                tests.push(format!("({})", alts.join(" || ")));
            }
            PatternKind::Case { name, args, .. } => {
                let args = args.clone().unwrap_or_default();
                let sub = |this: &mut Self, index: usize, path: String, tests: &mut Vec<String>| {
                    if let Some(p) = args.get(index) {
                        tests.extend(this.pattern_test(p, &path));
                    }
                };
                // An awaited promise settled in place: no error is `ok`, its value the value temp.
                let split = self.splits.get(subject).cloned();
                match (&ty, name.name.as_str()) {
                    (Ty::Option(_), "none") => tests.push(format!("{subject} == null")),
                    (Ty::Option(_), _) => {
                        tests.push(format!("{subject} != null"));
                        sub(self, 0, subject.to_string(), &mut tests);
                    }
                    (Ty::Result(..), case) if crate::check::result_case(case) == Some("ok") => match split {
                        Some(value) => {
                            tests.push(format!("{subject} === undefined"));
                            sub(self, 0, value.unwrap_or_else(|| "undefined".into()), &mut tests);
                        }
                        None => {
                            tests.push(format!("{subject}.ok"));
                            sub(self, 0, format!("{subject}.value"), &mut tests);
                        }
                    },
                    (Ty::Result(..), _) => match split {
                        Some(_) => {
                            tests.push(format!("{subject} !== undefined"));
                            sub(self, 0, subject.to_string(), &mut tests);
                        }
                        None => {
                            tests.push(format!("!{subject}.ok"));
                            sub(self, 0, format!("{subject}.error"), &mut tests);
                        }
                    },
                    (Ty::Adt(def, _), case) => {
                        let d = &self.ck.defs[*def];
                        let Some(variant) = d.variants().iter().find(|v| v.name == case).cloned() else {
                            return tests;
                        };
                        if d.is_fieldless() {
                            tests.push(format!("{subject} === {}", case_literal(&variant)));
                        } else {
                            let tag = self.enum_tag(*def);
                            tests.push(format!(
                                "{} === {}",
                                member_path(subject, &tag),
                                string_literal(case)
                            ));
                            // `@discriminator`: the case's struct is the value itself.
                            if self.ck.flat_enums.contains(def) && variant.payload.len() == 1 {
                                sub(self, 0, subject.to_string(), &mut tests);
                            } else {
                                for index in 0..variant.payload.len() {
                                    sub(self, index, format!("{subject}.{}", variant.key(index)), &mut tests);
                                }
                            }
                        }
                    }
                    _ => {}
                }
            }
        }
        tests
    }

    // ---- expressions --------------------------------------------------------

    /// An expression in a value position (a `let`, an argument): an `if` or
    /// `match` that needs statements is lowered into a temp.
    fn value_expr(&mut self, expr: &Expr) -> Frag {
        self.expr(expr)
    }

    /// An operand: parenthesised unless it is an atom.
    fn operand(&mut self, expr: &Expr) -> Frag {
        let out = self.expr(expr);
        if is_atom(expr) { out } else { out.wrap("(", ")") }
    }

    /// An expression evaluated only sometimes (a branch, the right of `&&`):
    /// its value, and the statements it needs (they stay inside its branch).
    fn conditional(&mut self, f: impl FnOnce(&mut Self) -> Frag) -> (Vec<Frag>, Frag) {
        self.conditional += 1;
        self.bufs.push(Vec::new());
        let value = f(self);
        let stmts = self.bufs.pop().expect("the branch");
        self.conditional -= 1;
        (stmts, value)
    }

    /// Choices tried in order, the first whose test holds giving the value (the
    /// last has no test): a conditional expression when no choice needs
    /// statements, else an `if` chain into a temp of type `ty`.
    fn select(&mut self, choices: Vec<Choice>, ty: &Ty, paren: bool) -> Frag {
        let needs_statements = choices.iter().enumerate().any(|(i, c)| {
            !c.value.0.is_empty() || i > 0 && c.test.as_ref().is_some_and(|(stmts, _)| !stmts.is_empty())
        });
        if !needs_statements {
            let mut out = Frag::default();
            for choice in choices {
                if let Some((_, test)) = choice.test {
                    out.f(if paren { test.wrap("(", ")") } else { test }).s(" ? ").f(choice.value.1).s(" : ");
                } else {
                    out.f(choice.value.1);
                }
            }
            return out;
        }
        let name = self.temp();
        let ty = self.ts_type(ty);
        self.push_stmt(Frag::of(format!("let {name}: {ty};")));
        let mut chain = Frag::default();
        for (index, choice) in choices.into_iter().rev().enumerate() {
            let mut body = Frag::default();
            for line in choice.value.0 {
                body.f(line).s("\n");
            }
            body.s(&format!("{name} = ")).f(choice.value.1).s(";\n");
            chain = match choice.test {
                None => body,
                Some((stmts, test)) => {
                    let mut out = Frag::default();
                    for line in stmts {
                        out.f(line).s("\n");
                    }
                    out.s("if (").f(test).s(") {\n").f(body).s("}");
                    if index > 0 {
                        out.s(" else {\n").f(chain).s("}");
                    }
                    out.s("\n");
                    out
                }
            };
        }
        let text = chain.text.trim_end().to_string();
        chain.text = text;
        self.push_stmt(chain);
        Frag::of(name)
    }

    /// `await promise` of a TS promise, settled in place with a `try` around
    /// only the await: the value in one temp (none for `Unit`), the error (a
    /// JS `Error`) in another, `undefined` when the promise resolved.
    fn await_settled(&mut self, expr: &Expr, inner: &Expr, keep: bool) -> (Option<String>, String) {
        let value_ty = match self.ck.types.get(&expr.id) {
            Some(Ty::Result(ok, _)) => (**ok).clone(),
            _ => Ty::Unknown,
        };
        let promise = self.expr(inner);
        let value = (keep && value_ty != Ty::Unit).then(|| self.temp());
        let error = self.temp();
        if let Some(value) = &value {
            let ts = self.ts_type(&value_ty);
            self.push_stmt(Frag::of(format!("let {value}!: {ts};")));
        }
        self.push_stmt(Frag::of(format!("let {error}: Error | undefined;")));
        let assign = value.as_ref().map_or_else(String::new, |v| format!("{v} = "));
        self.try_await(expr.span, promise, &assign, ";", &format!("{error} = {TO_ERROR};"));
        (value, error)
    }

    /// `try { <before>await promise<after> } catch ($error) { <caught> }`.
    fn try_await(&mut self, span: Span, promise: Frag, before: &str, after: &str, caught: &str) {
        let mut line = Frag::at(span, "try {\n");
        line.s(before).s("await ").f(promise).s(after).s(&format!("\n}} catch ($error) {{\n{caught}\n}}"));
        self.push_stmt(line);
    }

    /// A TS component call's props: its labelled arguments and spreads, then its text children
    /// (`TextFieldLabel { label }`), passed as they are.
    fn component_props(&mut self, call: &Call) -> Vec<Frag> {
        let mut props: Vec<Frag> = call
            .args
            .iter()
            .filter(|a| a.label.is_some() || a.spread)
            .map(|a| {
                let mut entry = match &a.label {
                    Some(label) => Frag::of(format!("{}: ", prop_key(&label.name))),
                    None => Frag::of("..."),
                };
                entry.f(self.expr(&a.value));
                entry
            })
            .collect();
        if let Some(trailing) = call.trailing.as_ref().filter(|t| self.ck.text_children.contains(&t.span))
            && let [Stmt { kind: StmtKind::Expr(line), .. }] = trailing.body.as_slice()
        {
            let slot = self.ck.component_slots.get(&trailing.span).map_or("children", String::as_str);
            let mut entry = Frag::of(format!("{}: ", prop_key(slot)));
            entry.f(self.expr(line));
            props.push(entry);
        }
        props
    }

    /// `Embed(x)` with nothing else (no label, spread, builder or modifier): `x`.
    fn bare_embed<'e>(&self, expr: &'e Expr) -> Option<&'e Expr> {
        let ExprKind::Call(call) = &expr.kind else { return None };
        if self.ck.calls.get(&expr.id) != Some(&CallRes::Node("Embed")) || call.trailing.is_some() {
            return None;
        }
        match call.args.as_slice() {
            [arg] if arg.label.is_none() && !arg.spread => Some(&arg.value),
            _ => None,
        }
    }

    /// Whether `expr` is a tree of TS components alone (`Suspense(fallback: none) { Panel(…) }`):
    /// no modifier, no Bloom node and no branch in it, so it is a React element as TS writes it.
    fn ts_tree(&self, expr: &Expr) -> bool {
        match &expr.kind {
            ExprKind::Paren(inner) => self.ts_tree(inner),
            ExprKind::Call(call) if self.ck.calls.get(&expr.id) == Some(&CallRes::Component) => {
                call.args.iter().all(|a| a.label.is_some() || a.spread)
                    && match &call.trailing {
                        None => true,
                        Some(t) if self.ck.text_children.contains(&t.span) => true,
                        Some(t) => {
                            // Several lines are an array only as `children` (`jsxs`).
                            let slot = self.ck.component_slots.contains_key(&t.span);
                            !t.body.is_empty()
                                && (t.body.len() == 1 || !slot)
                                && t.body
                                    .iter()
                                    .all(|line| matches!(&line.kind, StmtKind::Expr(e) if self.ts_tree(e)))
                        }
                    }
            }
            _ => false,
        }
    }

    /// A [`Self::ts_tree`] as the TS element it is: `$jsx(Suspense, { fallback: …, children:
    /// $jsx(Panel, { … }) })`.
    fn ts_element(&mut self, expr: &Expr) -> Frag {
        let call = match &expr.kind {
            ExprKind::Paren(inner) => return self.ts_element(inner),
            ExprKind::Call(call) => call,
            _ => unreachable!("a TS tree is a component call"),
        };
        self.type_imports.entry("react".into()).or_default().insert("ComponentProps".into());
        let component = self.expr(&call.callee);
        let mut props = self.component_props(call);
        let mut many = false;
        if let Some(trailing) = call.trailing.as_ref().filter(|t| !self.ck.text_children.contains(&t.span)) {
            let children: Vec<Frag> = trailing
                .body
                .iter()
                .filter_map(
                    |line| if let StmtKind::Expr(e) = &line.kind { Some(self.ts_element(e)) } else { None },
                )
                .collect();
            let slot = self.ck.component_slots.get(&trailing.span).map_or("children", String::as_str);
            many = children.len() > 1;
            let rendered =
                if many { Frag::join(children, ", ").wrap("[", "]") } else { Frag::join(children, "") };
            props.push(rendered.wrap(&format!("{}: ", prop_key(slot)), ""));
        }
        let jsx = if many {
            self.import_name("react/jsx-runtime", "jsxs as $jsxs");
            "$jsxs("
        } else {
            self.import_name("react/jsx-runtime", "jsx as $jsx");
            "$jsx("
        };
        let object = if props.is_empty() { Frag::of("{}") } else { Frag::join(props, ", ").wrap("{ ", " }") };
        let mut element = Frag::of(jsx);
        element
            .f(component.clone())
            .s(", ")
            .f(object)
            .s(" satisfies ComponentProps<typeof ")
            .f(component)
            .s(">)");
        element
    }

    fn expr(&mut self, expr: &Expr) -> Frag {
        // `await counter.count` from outside the actor: the read queued after the actor's calls
        // made before it, as one of its own calls is (`actorQueue`'s order).
        if self.ck.actor_reads.contains(&expr.id) && self.actor_read != Some(expr.id) {
            let outer = self.actor_read.replace(expr.id);
            let value = self.expr(expr);
            self.actor_read = outer;
            return value.wrap("Promise.resolve().then(() => ", ")");
        }
        // A value of a type declared `Error` where an `Error` is taken: TS's `Error` there.
        if self.ck.error_values.contains(&expr.id) && self.error_cast != Some(expr.id) {
            let outer = self.error_cast.replace(expr.id);
            let value = self.expr(expr);
            self.error_cast = outer;
            return value.wrap("(", " as unknown as Error)");
        }
        let mut out = Frag::default();
        out.mark(expr.span);
        // `.xxl` where a token goes: the token string.
        if let Some(token) = self.ck.swift_tokens.get(&expr.id) {
            out.s(&string_literal(token));
            return out;
        }
        // `.teamLine` where a `Glyph` goes: the icon set's glyph component, imported one per file;
        // on the DOM, its path from the DOM's own table (`/dom/glyphs`), as a written icon import is.
        if let Some(glyph) = self.ck.glyphs.get(&expr.id).cloned() {
            let module = if self.options.renderer == crate::Renderer::Dom {
                crate::dom_runtime::GLYPHS
            } else {
                icon_module(&glyph)
            };
            self.imports.entry(module).or_default().insert(glyph.clone());
            out.s(&glyph);
            return out;
        }
        // `Gradient.Stop(color: .clear, location: 0)`: the runtime's stop, `{ color, location }`.
        if self.ck.gradient_stops.contains(&expr.id)
            && let ExprKind::Call(stop) = &expr.kind
            && let [color, location] = stop.args.as_slice()
        {
            let color = self.expr(&color.value);
            let location = self.expr(&location.value);
            out.s("{ color: ").f(color).s(", location: ").f(location).s(" }");
            return out;
        }
        // `Embed(x)` where TS takes a React element: `x`'s element alone (the TS element, or
        // `toElement(x)`), never `toElement(Embed(…))` around it.
        if self.ck.elements.contains(&expr.id)
            && self.hoisting != Some(expr.id)
            && let Some(inner) = self.bare_embed(expr)
            && self.ck.elements.contains(&inner.id)
        {
            return self.expr(inner);
        }
        // A tree of TS components alone where TS takes a React element: the TS element itself,
        // as the TS wrote it (no `LanguageRoot`, no `Embed` layers).
        if self.ck.elements.contains(&expr.id) && self.hoisting != Some(expr.id) && self.ts_tree(expr) {
            out.f(self.ts_element(expr));
            return out;
        }
        // A function that does not await, given where an `async` one is expected: an `async`
        // function of its arguments, so the caller gets a promise.
        if self.ck.async_wraps.contains(&expr.id) {
            let inner = self.expr_inner(expr);
            out.s("(async (...$args) => (").f(inner).s(")(...$args))");
            return out;
        }
        let result = self.result_position;
        self.result_position = result && matches!(expr.kind, ExprKind::Paren(_) | ExprKind::Ternary(..));
        // `await a() + b()`: each async call the `await` covers is awaited where it is.
        if self.ck.implicit_awaits.contains(&expr.id) {
            out.f(self.expr_inner(expr).wrap("(await ", ")"));
        } else {
            out.f(self.expr_inner(expr));
        }
        self.result_position = result;
        // An owned `var`'s read that escapes, or the shared value one is set from: a copy, so a
        // write in place is never seen through another name (`crate::cow`).
        if self.cow.copies.contains(&expr.id) {
            out = match self.ck.types.get(&expr.id) {
                Some(Ty::Map(_)) => out.wrap("({ ...", " })"),
                Some(Ty::Dict(..)) => {
                    self.helpers.insert("mapCopy");
                    out.wrap("$mapCopy(", ")")
                }
                Some(Ty::Set(_)) => {
                    self.helpers.insert("setCopy");
                    out.wrap("$setCopy(", ")")
                }
                _ => out.wrap("[...", "]"),
            };
        }
        // A TS value where a Bloom struct is expected (`ts_structs`): the value itself where it
        // already is the struct at runtime, a plain object (`ts_passes`): no copy, so a field the
        // TS object omits is never read, and the object keeps its identity (a memo's input, a
        // cache key). Else the struct of its declared fields alone, a copy.
        if let Some((src, dst)) = self.ck.ts_structs.get(&expr.id).cloned() {
            if !self.ts_passes(&src, &dst, &mut Vec::new()) {
                let value = if is_path_text(&out.text) {
                    out.text.clone()
                } else {
                    let name = self.temp();
                    let mut stmt = Frag::of(format!("const {name} = "));
                    stmt.f(out).s(";");
                    self.push_stmt(stmt);
                    name
                };
                out = Frag::of(self.ts_projection(&value, &src, &dst, 0));
            }
            // A field Bloom reads as of another type: TypeScript checks the value, passed or copied.
            if self.ck.ts_unchecked.contains(&expr.id) {
                let ty = self.ts_type(&dst);
                out = out.wrap("(", &format!(" satisfies {ty})"));
            }
        }
        // `d.map { … }`: a dictionary's or a set's elements, an array (`elements_of`).
        if let Some(own) = self.ck.elements_of.get(&expr.id) {
            out = match own {
                // `(0..<n).filter { … }`: a literal is its array already; a range value's array
                // is made from its bounds.
                Ty::Range(..) if range_of(expr).is_some() => out,
                Ty::Range(_, closed) => {
                    let closed = *closed;
                    let value = if is_path_text(&out.text) {
                        out.text.clone()
                    } else {
                        let name = self.temp();
                        let mut stmt = Frag::of(format!("const {name} = "));
                        stmt.f(out).s(";");
                        self.push_stmt(stmt);
                        name
                    };
                    // `box?.range.map { … }`: `none` with the chain, which the member after it
                    // continues (`?.map`).
                    if self.ck.chain_links.contains(&expr.id) {
                        self.guarded.insert(expr.id);
                        Frag::of(format!(
                            "({value} == null ? undefined : {})",
                            range_array_text(&value, closed)
                        ))
                    } else {
                        Frag::of(range_array_text(&value, closed))
                    }
                }
                Ty::Map(_) => out.wrap("Object.entries(", ")"),
                Ty::Dict(..) | Ty::JsMap(..) => out.wrap("[...", ".entries()]"),
                _ => out.wrap("[...", "]"),
            };
        }
        // `d.filter { … }`: the elements' array made back into the receiver's kind.
        if let Some(own) = self.ck.collected.get(&expr.id).cloned() {
            out = match &own {
                Ty::Map(_) => out.wrap("Object.fromEntries(", ")"),
                Ty::Dict(key, _) => {
                    let class = self.map_class(key);
                    out.wrap(&format!("new {class}("), ")")
                }
                Ty::JsMap(..) => out.wrap("new Map(", ")"),
                Ty::Set(elem) => {
                    let class = self.set_class(elem);
                    out.wrap(&format!("new {class}("), ")")
                }
                _ => out,
            };
        }
        // A `[String: V]` crossing between a JS object and a generic `[K: V]`'s `Map`: a copy in
        // the other representation (it is a value).
        if let Some(bridge) = self.ck.dict_bridges.get(&expr.id).copied() {
            let (convert, optional) = match bridge {
                DictBridge::ToDict { optional } => ("new Map(Object.entries(", optional),
                DictBridge::ToRecord { optional } => ("Object.fromEntries((", optional),
            };
            out = if !optional {
                out.wrap(convert, "))")
            } else if is_path_text(&out.text) {
                let text = out.text.clone();
                Frag::of(format!("({text} == null ? undefined : {convert}{text})))"))
            } else {
                let name = self.temp();
                let mut stmt = Frag::of(format!("const {name} = "));
                stmt.f(out).s(";");
                self.push_stmt(stmt);
                Frag::of(format!("({name} == null ? undefined : {convert}{name})))"))
            };
        }
        // A Bloom view where TS takes a React element.
        if self.ck.elements.contains(&expr.id) && self.hoisting != Some(expr.id) {
            self.import_name(LANGUAGE, "toElement");
            let nothing = if result { "null" } else { "undefined" };
            return match self.expr_ty(expr) {
                // A function giving views where TS takes one giving elements (`renderCell`): each
                // view it gives crosses (`none` stays `undefined`).
                Ty::Fn(f) => {
                    if matches!(f.ret, Ty::Option(_)) {
                        Frag::of(format!(
                            "((...$a: Parameters<typeof {0}>) => {{ const $v = {0}(...$a); return $v == null ? null : toElement($v); }})",
                            out.text
                        ))
                    } else {
                        Frag::of(format!(
                            "((...$a: Parameters<typeof {0}>) => toElement({0}(...$a)))",
                            out.text
                        ))
                    }
                }
                // `meta: View?`: `none` is `undefined`, as every optional crosses, never
                // `toElement(undefined)` (an element drawing nothing, which TS reads as present): a
                // prop left unset stays unset (`'k' in props`, a default prop). A function's result
                // is `null`, which a render callback's `ReactElement | null` takes.
                Ty::Option(_) if is_path_text(&out.text) => {
                    Frag::of(format!("({0} == null ? {nothing} : toElement({0}))", out.text))
                }
                Ty::Option(_) => {
                    let name = self.temp();
                    let mut stmt = Frag::of(format!("const {name} = "));
                    stmt.f(out).s(";");
                    self.push_stmt(stmt);
                    Frag::of(format!("({name} == null ? {nothing} : toElement({name}))"))
                }
                _ => out.wrap("toElement(", ")"),
            };
        }
        // A value passed as `any P`: with its conformance's witness.
        if let Some((def, protocol)) = self.ck.packs.get(&expr.id).copied() {
            let witness =
                crate::extensions::mangle(&self.ck.defs[def].name, &self.ck.defs[protocol].name, true);
            return out.wrap("{ self: ", &format!(", w: {witness} }}"));
        }
        // A struct passed as a record type with fewer fields: named, so TS does not refuse
        // its other fields as excess properties of a fresh literal (the checker proved it fits).
        if self.ck.widened.contains(&expr.id) && !self.bufs.is_empty() {
            let name = self.temp();
            let mut stmt = Frag::of(format!("const {name} = "));
            stmt.f(out).s(";");
            self.push_stmt(stmt);
            return Frag::of(name);
        }
        // A `Foreign` value where Bloom expects a type: TypeScript checks it is one.
        if let Some(ty) = self.ck.foreign_checks.get(&expr.id).cloned() {
            // A `T?` takes a TS `null` too (`T | null` reads as `T?`), and it reads as `none`:
            // `(x ?? undefined)` is the `T | undefined` Bloom's own optional is.
            // A record literal's field keeps the `null` (`satisfies T | undefined | null`): TS
            // checks the record where it lands (a TS type's `T | null` field).
            let optional = matches!(ty, Ty::Option(_));
            let field = optional && self.field_value == Some(expr.id);
            let function = matches!(ty, Ty::Fn(_));
            let ty = self.ts_type(&ty);
            // A function is checked only when its TS type is written out: an `unknown`
            // parameter would refuse the typed one it is given (TS checks where it lands).
            if ty != "unknown" && !(function && ty.contains("unknown")) {
                // An operand already `T | undefined` (a checked optional, or a `??` chain ending
                // in one) is not `?? undefined` again: TS calls that always nullish (TS2871).
                if optional && !field && !self.ends_undefined(expr) {
                    return out.wrap("(((", &format!(") ?? undefined) satisfies {ty})"));
                }
                let ty = if field { format!("{ty} | null") } else { ty };
                // `satisfies` binds tighter than an operator: `((a || b) satisfies T)`.
                if matches!(expr.kind, ExprKind::Binary(..) | ExprKind::Ternary(..)) {
                    return out.wrap("((", &format!(") satisfies {ty})"));
                }
                return out.wrap("(", &format!(" satisfies {ty})"));
            }
        }
        out
    }

    /// `expr`'s value is never TS's `null`: a `??` chain whose last operand is a checked
    /// optional (`(x ?? undefined) satisfies T | undefined`), as it is emitted.
    fn ends_undefined(&self, expr: &Expr) -> bool {
        match &expr.kind {
            ExprKind::Paren(inner) => self.ends_undefined(inner),
            ExprKind::Binary(BinaryOp::Default, _, right) => {
                let right = match &right.kind {
                    ExprKind::Paren(inner) => inner,
                    _ => right,
                };
                let checked = matches!(self.ck.foreign_checks.get(&right.id), Some(Ty::Option(_)))
                    && self.field_value != Some(right.id);
                checked || self.ends_undefined(right)
            }
            _ => false,
        }
    }

    fn expr_inner(&mut self, expr: &Expr) -> Frag {
        match &expr.kind {
            // `lazy { … }` of React's: `lazy(lazyLoader(() => …))`.
            ExprKind::Call(call) if self.ck.lazy_calls.contains(&expr.id) => {
                self.import_name(LANGUAGE, "lazyLoader");
                let callee = self.expr(&call.callee);
                let loader = match (&call.trailing, call.args.first()) {
                    (Some(closure), _) => self.closure(closure),
                    (None, Some(arg)) => self.expr(&arg.value),
                    _ => Frag::of("undefined"),
                };
                let mut out = callee;
                out.s("(lazyLoader(").f(loader).s("))");
                out
            }
            // Only a subscript's index (`slice`), which the checker holds it to.
            ExprKind::PartialRange { .. } => Frag::of("undefined"),
            // `&xs`: an owned `var`'s own storage, which the function writes in place; any other
            // place's array or dictionary as a copy, written back when the call returns.
            ExprKind::InOut(place) => {
                let value = self.expr(place);
                let owned = matches!(
                    (&place.kind, self.ck.names.get(&place.id)),
                    (ExprKind::Name(_), Some(NameRes::Local(local))) if self.cow.owned.contains(local)
                );
                match self.ck.types.get(&place.id) {
                    Some(Ty::List(_)) if !owned => value.wrap("[...", "]"),
                    Some(Ty::Map(_)) if !owned => value.wrap("({ ...", " })"),
                    _ => value,
                }
            }
            ExprKind::Error => Frag::of("undefined"),
            ExprKind::Int(v) => Frag::of(v.to_string()),
            ExprKind::Float(v) => {
                Frag::of(if v.fract() == 0.0 && v.is_finite() { format!("{v:.1}") } else { v.to_string() })
            }
            ExprKind::Bool(v) => Frag::of(v.to_string()),
            ExprKind::None | ExprKind::Unit => Frag::of("undefined"),
            ExprKind::Task(block) => {
                let saved = std::mem::replace(&mut self.conditional, 0);
                self.live_depth += 1;
                let body = self.block_body(&block.stmts, Tail::Discard, None);
                self.live_depth -= 1;
                self.conditional = saved;
                body.wrap("void (async () => ", ")()")
            }
            ExprKind::Str { parts, .. } => self.string(parts),
            // `x != none` narrowed `x` in its block: the narrowed name reads as this one does.
            ExprKind::Name(_) if self.ck.narrowed.contains_key(&expr.id) => {
                let (narrowed, original) = self.ck.narrowed[&expr.id];
                let text = self.read_name(original);
                self.aliases.insert(narrowed, text.clone());
                Frag::of(text)
            }
            // `import("./X")`, a dynamic import.
            ExprKind::Name(name) if name == "import" && !self.ck.names.contains_key(&expr.id) => {
                Frag::of("import")
            }
            ExprKind::Name(_) => match self.ck.names.get(&expr.id) {
                Some(NameRes::Local(local)) if self.ck.ref_objects.contains(&expr.id) => {
                    Frag::of(js_name(&self.ck.locals[*local].name))
                }
                Some(NameRes::Local(local))
                    if self.ck.locals[*local].kind == LocalKind::Ref && self.is_view_ref(*local) =>
                {
                    Frag::of(format!("({} ?? undefined)", self.local_name(*local)))
                }
                // `@Binding var isOn`: its value.
                Some(NameRes::Local(local)) if self.ck.locals[*local].kind == LocalKind::Bound => {
                    if self.in_dom_view() {
                        let v = self.dom_import("$v");
                        Frag::of(format!("{v}({}[0])", self.local_name(*local)))
                    } else {
                        Frag::of(format!("{}[0]", self.local_name(*local)))
                    }
                }
                Some(NameRes::Local(local)) => Frag::of(self.read_name(*local)),
                _ => Frag::of("undefined"),
            },
            // `.relative` where a `DateFormat` is expected: the struct's static member.
            ExprKind::ImplicitMember(name) => match self.ck.fields.get(&expr.id) {
                Some(FieldRes::StaticGet(func)) => Frag::at(expr.span, format!("{}()", js_name(func))),
                Some(FieldRes::Static(func)) => Frag::at(expr.span, js_name(func)),
                // `.empty` of an enum with payloads: `{ kind: "empty" }`; else its name.
                _ => match self.ck.types.get(&expr.id) {
                    Some(Ty::Adt(def, _)) if matches!(self.ck.defs[*def].kind, DefKind::Enum(_)) => {
                        Frag::of(self.plain_case(*def, &name.name))
                    }
                    _ => Frag::of(string_literal(&name.name)),
                },
            },
            ExprKind::Binding(path) => {
                let Some((local, fields)) = self.ck.bindings.get(&expr.id).cloned() else {
                    return Frag::of("undefined");
                };
                let name = self.local_name(local);
                // `$isOn` of a `@Binding`: the binding it holds.
                if self.ck.locals[local].kind == LocalKind::Bound {
                    return Frag::of(name);
                }
                let setter = self.setter(local);
                // The DOM renderer's binding reads through the signal itself (`[x, setX]`).
                if self.in_dom_view() && self.ck.locals[local].kind == LocalKind::State {
                    let getter = name.strip_suffix("()").unwrap_or(&name).to_string();
                    if fields.is_empty() {
                        return Frag::of(format!("[{getter}, {setter}] as const"));
                    }
                    let r = self.dom_import("$r");
                    let new = {
                        let root = self.ck.locals[local].ty.clone();
                        let casts = self.mutable_casts(&root, &fields);
                        updated(&name, &fields, &casts, Frag::of("value"))
                    };
                    let mut out = Frag::of(format!(
                        "[{r}(() => {}), (value: any) => {setter}(",
                        field_path(&name, &fields)
                    ));
                    out.f(new).s(")] as const");
                    return out;
                }
                if fields.is_empty() {
                    return Frag::of(format!("[{name}, {setter}] as const"));
                }
                let ty = match self.ck.types.get(&expr.id) {
                    Some(Ty::Binding(t)) => self.ts_type(t),
                    _ => "unknown".into(),
                };
                let _ = path;
                let new = {
                    let root = self.ck.locals[local].ty.clone();
                    let casts = self.mutable_casts(&root, &fields);
                    updated(&name, &fields, &casts, Frag::of("value"))
                };
                let mut out = Frag::of(format!(
                    "[{}, (value: {ty}) => {setter}(({name}) => (",
                    field_path(&name, &fields)
                ));
                out.f(new).s("))] as const");
                out
            }
            ExprKind::TypeApply { .. } => Frag::of("undefined"),
            // `.environment(\\.k, v)`: the key itself.
            ExprKind::KeyPath { .. } if self.ck.env_key_paths.contains_key(&expr.id) => {
                Frag::of(self.local_name(self.ck.env_key_paths[&expr.id]))
            }
            // `posts.map(\\.title)`: the key path as a function, `($r) => $r.title`.
            ExprKind::KeyPath { path, chained, .. } if self.ck.key_path_fns.contains(&expr.id) => {
                Frag::of(format!("($r) => {}", key_path_chain("$r", path, chained)))
            }
            // A field's name; a nested key path its fields' names (`["author", "name"] as const`).
            ExprKind::KeyPath { path, chained, .. } => Frag::of(key_path_names(path, chained)),
            ExprKind::Paren(inner) => self.expr(inner).wrap("(", ")"),
            ExprKind::Tuple(items, _) if items.is_empty() => Frag::of("undefined"),
            ExprKind::Tuple(items, _) => {
                let items: Vec<Frag> = items.iter().map(|i| self.expr(i)).collect();
                Frag::join(items, ", ").wrap("[", "] as const")
            }
            ExprKind::Spread(inner) => self.operand(inner).wrap("...", ""),
            // `x as? T`: `T`'s cast of it (`HTTPError$$cast(x)`), `undefined` when it is not one.
            // `item as? Post` of an `any Titled`: its value when its witness is `Post`'s.
            ExprKind::CastAs(subject, ..) if self.ck.existential_casts.contains_key(&expr.id) => {
                let (def, protocol) = self.ck.existential_casts[&expr.id];
                let witness =
                    crate::extensions::mangle(&self.ck.defs[def].name, &self.ck.defs[protocol].name, true);
                let ts = self.ts_type(&Ty::Adt(def, Vec::new()));
                // A path read twice as it is; any other value once, through a parameter (a
                // module-level cast has no statements before it to hold a temp).
                if self.stable_path(subject) && !matches!(subject.kind, ExprKind::Call(_)) {
                    let value = self.operand(subject).text;
                    return Frag::of(format!(
                        "({value}?.w === {witness} ? {value}.self as {ts} : undefined)"
                    ));
                }
                let value = self.expr(subject);
                let existential = self.ts_type(&Ty::Any(protocol));
                let mut out = Frag::of(format!(
                    "((x: {existential} | undefined) => (x?.w === {witness} ? x.self as {ts} : undefined))("
                ));
                out.f(value).s(")");
                out
            }
            ExprKind::CastAs(subject, _, forced) if self.ck.union_casts.contains_key(&expr.id) => {
                let set = self.ck.union_casts[&expr.id].clone();
                let ts = set.values.iter().map(|v| string_literal(v)).collect::<Vec<_>>();
                let union = ts.join(" | ");
                if *forced {
                    if self.options.dev {
                        self.helpers.insert("cast");
                        let mut out = Frag::of("$cast(");
                        out.f(self.expr(subject)).s(&format!(", [{}])", ts.join(", ")));
                        return out;
                    }
                    let mut out = self.operand(subject);
                    out.s(&format!(" as {union}"));
                    return out.wrap("(", ")");
                }
                // `x as? Tab`: read once, compared with each value (TS narrows it by them).
                let value = self.path_or_temp(subject);
                let test: Vec<String> = ts.iter().map(|v| format!("{value} === {v}")).collect();
                Frag::of(format!("({} ? {value} as {union} : undefined)", test.join(" || ")))
            }
            // `err as? PollContractError` of a TS error class: the value when it is an instance.
            ExprKind::CastAs(subject, ..)
                if let Some(Ty::Foreign(class)) = self.ck.is_tests.get(&expr.id) =>
            {
                let class = class.to_string();
                let value = self.path_or_temp(subject);
                Frag::of(format!("({value} instanceof {class} ? {value} : undefined)"))
            }
            ExprKind::CastAs(subject, ..) => {
                let func = self.ck.casts.get(&expr.id).map_or("(() => undefined)".into(), |f| f.to_string());
                let mut value = self.expr(subject);
                if self.ck.foreign_casts.contains(&expr.id) {
                    value = value.wrap("", " as unknown as Error");
                }
                let mut out = Frag::of(func);
                out.f(value.wrap("(", ")"));
                out
            }
            ExprKind::Is(subject, _) => {
                let value = self.operand(subject);
                if let Some((narrowed, _)) = self.ck.narrowed.get(&expr.id) {
                    self.aliases.insert(*narrowed, value.text.clone());
                }
                if let Some(Ty::Foreign(class)) = self.ck.is_tests.get(&expr.id) {
                    return Frag::of(format!("({} instanceof {class})", value.text));
                }
                let test = match self.ck.is_tests.get(&expr.id) {
                    Some(Ty::Str) => "typeof {} === \"string\"",
                    Some(Ty::Bool) => "typeof {} === \"boolean\"",
                    Some(Ty::Int) => "typeof {} === \"number\" && Number.isInteger({})",
                    Some(Ty::List(_)) => "Array.isArray({})",
                    _ => "typeof {} === \"number\"",
                };
                Frag::of(format!("({})", test.replace("{}", &value.text)))
            }
            // `[Int]()`, `[String: Int]()`: an empty one, typed (TS infers nothing from it).
            ExprKind::Call(_) if self.ck.empty_inits.contains_key(&expr.id) => {
                let ty = self.ck.empty_inits[&expr.id].clone();
                match &ty {
                    Ty::List(_) | Ty::Map(_) => {
                        let ts = self.ts_mutable(&ty);
                        let empty = if matches!(ty, Ty::Map(_)) { "{}" } else { "[]" };
                        Frag::of(format!("({empty} as {ts})"))
                    }
                    Ty::Dict(key, value) | Ty::JsMap(key, value) => {
                        let class = if matches!(ty, Ty::Dict(..)) { self.map_class(key) } else { "Map" };
                        Frag::of(format!("new {class}<{}, {}>()", self.ts_type(key), self.ts_type(value)))
                    }
                    Ty::Set(elem) => {
                        let class = self.set_class(elem);
                        Frag::of(format!("new {class}<{}>()", self.ts_type(elem)))
                    }
                    _ => Frag::of("undefined"),
                }
            }
            // `[1, 2]` where a `Set<T>` is expected: `new Set([1, 2])` (a `KeyedSet` for a key hashed
            // by value).
            ExprKind::List(items) if self.ck.set_literals.contains(&expr.id) => {
                let elem = match self.ck.types.get(&expr.id) {
                    Some(Ty::Set(elem)) => (**elem).clone(),
                    _ => Ty::Unknown,
                };
                let class = self.set_class(&elem);
                let ty = self.ts_type(&elem);
                let values: Vec<Frag> = items.iter().map(|item| self.expr(item)).collect();
                Frag::join(values, ", ").wrap(&format!("new {class}<{ty}>(["), "])")
            }
            ExprKind::List(items) => {
                let items: Vec<Frag> = items.iter().map(|i| self.expr(i)).collect();
                let list = Frag::join(items, ", ").wrap("[", "]");
                self.array_literal(expr.id, list)
            }
            ExprKind::Record(entries) => match self.ck.calls.get(&expr.id) {
                Some(CallRes::Struct(def)) => {
                    self.construct(&record_call(expr.span, entries), *def, false, true)
                }
                Some(CallRes::Partial(def)) => {
                    self.construct(&record_call(expr.span, entries), *def, true, true)
                }
                _ => {
                    let entries: Vec<Frag> = entries
                        .iter()
                        .map(|entry| match entry {
                            RecordEntry::Field { key, value } => {
                                let mut out = Frag::at(key.span, prop_key(&key.name));
                                let saved = self.field_value.replace(value.id);
                                let value = self.expr(value);
                                self.field_value = saved;
                                out.s(": ").f(value);
                                out
                            }
                            RecordEntry::Spread(value) => {
                                let mut out = Frag::of("...");
                                out.f(self.operand(value));
                                out
                            }
                        })
                        .collect();
                    if entries.is_empty() {
                        Frag::of("{}")
                    } else {
                        Frag::join(entries, ", ").wrap("{ ", " }")
                    }
                }
            },
            // `[1: "a"]`, `[p: 2]`: a `Map` (a `KeyedMap` for a key hashed by value).
            ExprKind::Map(entries) if matches!(self.ck.types.get(&expr.id), Some(Ty::Dict(..))) => {
                let Some(Ty::Dict(key, value)) = self.ck.types.get(&expr.id).cloned() else { unreachable!() };
                let class = self.map_class(&key);
                let mut out =
                    Frag::of(format!("new {class}<{}, {}>(", self.ts_type(&key), self.ts_type(&value)));
                if !entries.is_empty() {
                    let entries: Vec<Frag> = entries
                        .iter()
                        .map(|(k, v)| {
                            let mut entry = Frag::of("[");
                            entry.f(self.expr(k)).s(", ").f(self.expr(v)).s("]");
                            entry
                        })
                        .collect();
                    out.f(Frag::join(entries, ", ").wrap("[", "]"));
                }
                out.s(")");
                out
            }
            ExprKind::Map(entries) => {
                let entries: Vec<Frag> = entries
                    .iter()
                    .map(|(k, v)| {
                        let key = match &k.kind {
                            ExprKind::Str { parts, .. }
                                if parts.iter().all(|p| matches!(p, StrPart::Text(_))) =>
                            {
                                Frag::of(string_literal(&plain_text(parts)))
                            }
                            _ => self.expr(k).wrap("[", "]"),
                        };
                        let mut entry = key;
                        entry.s(": ").f(self.expr(v));
                        entry
                    })
                    .collect();
                if entries.is_empty() { Frag::of("{}") } else { Frag::join(entries, ", ").wrap("{ ", " }") }
            }
            // `~x`: `-x - 1`, the 64-bit inversion, exact for every `Int` JS holds.
            // `-v` of a type with `static prefix func -`: `T$$neg(v)`.
            ExprKind::Unary(_, operand) if self.ck.operator_calls.contains_key(&expr.id) => {
                let func = js_name(&self.ck.operator_calls[&expr.id]);
                self.expr(operand).wrap(&format!("{func}("), ")")
            }
            ExprKind::Unary(UnaryOp::BitNot, operand) => {
                let mut out = Frag::of("(-");
                out.f(self.operand(operand)).s(" - 1)");
                out
            }
            ExprKind::Unary(op, operand) => {
                let mut out = Frag::of(if *op == UnaryOp::Not { "!" } else { "-" });
                out.f(self.operand(operand));
                out
            }
            ExprKind::Binary(op, lhs, rhs) => self.binary(*op, lhs, rhs, expr),
            ExprKind::Ternary(cond, then, otherwise) => {
                let test = self.operand(cond);
                let then = self.conditional(|this| this.operand(then));
                let otherwise = self.conditional(|this| this.operand(otherwise));
                let ty = self.expr_ty(expr);
                self.select(
                    vec![
                        Choice { test: Some((Vec::new(), test)), value: then },
                        Choice { test: None, value: otherwise },
                    ],
                    &ty,
                    false,
                )
            }
            // `await (a, b)` of `async let`s: together.
            ExprKind::Await(inner) if self.ck.await_all.contains(&expr.id) => {
                let mut inner = inner.as_ref();
                while let ExprKind::Paren(inside) = &inner.kind {
                    inner = inside;
                }
                let items: Vec<Frag> = match &inner.kind {
                    ExprKind::Tuple(items, _) => items.iter().map(|i| self.expr(i)).collect(),
                    _ => vec![self.expr(inner)],
                };
                Frag::join(items, ", ").wrap("(await Promise.all([", "]))")
            }
            // `await a() + b()`: the operand, its calls awaited each (`implicit_awaits`).
            ExprKind::Await(inner) if self.ck.covering_awaits.contains(&expr.id) => self.expr(inner),
            ExprKind::Await(inner) => match self.ck.awaits.get(&expr.id) {
                // A `Result` that escapes (bound, passed, returned): built in place.
                Some(AwaitRes::Ts) => {
                    let ty = self.ck.types.get(&expr.id).cloned().unwrap_or(Ty::Unknown);
                    let ts = self.ts_type(&ty);
                    let promise = self.expr(inner);
                    let name = self.temp();
                    self.push_stmt(Frag::of(format!("let {name}: {ts};")));
                    self.try_await(
                        expr.span,
                        promise,
                        &format!("{name} = {{ ok: true, value: "),
                        " };",
                        &format!("{name} = {{ ok: false, error: {TO_ERROR} }};"),
                    );
                    Frag::of(name)
                }
                _ => self.expr(inner).wrap("await (", ")"),
            },
            ExprKind::Try(inner) => self.try_expr(expr, inner),
            // `x!`: a dev build traps on `none` (Swift's check); a release build is TS's `x!`.
            ExprKind::Force(inner) => {
                if self.options.dev {
                    self.helpers.insert("unwrap");
                    let mut out = Frag::of("$unwrap(");
                    out.f(self.expr(inner)).s(")");
                    out
                } else {
                    let mut out = self.operand(inner);
                    out.s("!");
                    out
                }
            }
            ExprKind::Throwing(TryKind::Plain | TryKind::Force, inner) => self.expr(inner),
            // `try? f()`: its value, or `undefined` when it throws.
            ExprKind::Throwing(TryKind::Optional, inner) => {
                let value = self.expr(inner);
                let (open, close) =
                    if expr_awaits(inner) { ("(await (async () => ", ")())") } else { ("(() => ", ")()") };
                let mut out = Frag::of(open);
                out.s("{\ntry {\nreturn ").f(value).s(";\n} catch {\nreturn undefined;\n}\n}").s(close);
                out
            }
            // A chain narrowed present: TS does not keep a property's narrowing in a closure.
            ExprKind::Field(object, name) if self.ck.narrowed_paths.contains(&expr.id) => {
                let mut out = self.field(expr, object, name);
                out.s("!");
                out
            }
            ExprKind::Field(object, name) => self.field(expr, object, name),
            ExprKind::OptField(object, name) => {
                let mut out = self.field(expr, object, name);
                if self.ck.narrowed_paths.contains(&expr.id) {
                    out.s("!");
                }
                out
            }
            // `xs[i]`: the element. A dev build traps out of range (Swift's check); a
            // release build reads it as is, and TS reads it present.
            // `q?.xs[0]`, a link of an optional chain: `none` when the chain was.
            // `value["key"]` of a `JSONValue`: its member, `undefined` when it has none there.
            ExprKind::Index(object, index) | ExprKind::OptIndex(object, index)
                if self.ck.json_reads.contains(&expr.id) =>
            {
                self.helpers.insert("json");
                let mut out = Frag::of("$json(");
                out.f(self.expr(object)).s(", ").f(self.expr(index)).s(")");
                out
            }
            // `xs[1..<3]`, `xs[2...]`, `xs[..<n]`, `xs[r]`: JS's `slice` of the indices it covers.
            ExprKind::Index(object, index) | ExprKind::OptIndex(object, index)
                if self.ck.slices.contains(&expr.id) =>
            {
                let chained =
                    matches!(expr.kind, ExprKind::OptIndex(..)) || self.ck.chain_links.contains(&object.id);
                let list = self.operand(object);
                let mut inner = &**index;
                while let ExprKind::Paren(e) = &inner.kind {
                    inner = e;
                }
                let past = |this: &mut Self, hi: &Expr, closed: bool| -> Frag {
                    if closed && let ExprKind::Int(last) = hi.kind {
                        return Frag::of((last + 1).to_string());
                    }
                    let mut end = this.operand(hi);
                    if closed {
                        end.s(" + 1");
                    }
                    end
                };
                let args = match &inner.kind {
                    ExprKind::PartialRange { lo: Some(lo), .. } => self.expr(lo),
                    ExprKind::PartialRange { hi: Some(hi), closed, .. } => {
                        let mut out = Frag::of("0, ");
                        out.f(past(self, hi, *closed));
                        out
                    }
                    ExprKind::Binary(op, lo, hi) if op.is_range() => {
                        let mut out = self.expr(lo);
                        out.s(", ").f(past(self, hi, *op == BinaryOp::Closed));
                        out
                    }
                    _ => {
                        let closed = matches!(self.ck.types.get(&index.id), Some(Ty::Range(_, true)));
                        let range = self.range_value(index);
                        let plus = if closed { " + 1" } else { "" };
                        Frag::of(format!("{range}.lowerBound, {range}.upperBound{plus}"))
                    }
                };
                // A string's characters (`$characterSlice`, as `s.count` counts them).
                if matches!(self.ck.types.get(&object.id), Some(Ty::Str | Ty::Strings(_))) {
                    self.import_text("characterSlice as $characterSlice");
                    let mut out = Frag::of("$characterSlice(");
                    out.f(list).s(", ").f(args).s(")");
                    return out;
                }
                let mut out = list;
                out.s(if chained { "?.slice(" } else { ".slice(" }).f(args).s(")");
                out
            }
            ExprKind::Index(object, index) if self.ck.list_reads.contains_key(&expr.id) => {
                let chained = self.ck.chain_links.contains(&object.id);
                let optional = self.ck.list_reads[&expr.id] || chained;
                if self.options.dev {
                    self.helpers.insert("get");
                    // `$get` is a function of the list: run only when the chain has one.
                    let guard = chained.then(|| self.path_or_temp(object));
                    let list = match &guard {
                        Some(name) => Frag::of(name.clone()),
                        None => self.expr(object),
                    };
                    let mut out = Frag::of("$get(");
                    out.f(list).s(", ").f(self.expr(index)).s(")");
                    self.guarded_call(expr, guard, out)
                } else {
                    // The object first: emitting it is what marks it guarded.
                    let mut out = self.operand(object);
                    let open = if self.guarded.contains(&object.id) { "?.[" } else { "[" };
                    out.s(open).f(self.expr(index)).s(if optional { "]" } else { "]!" });
                    out
                }
            }
            // `x[keyPath: \\.a?.b]`: the chain itself; `x[keyPath: key]` through the names `key`
            // holds (one, or a nested key path's).
            ExprKind::KeyPathIndex(object, key) => match &key.kind {
                ExprKind::KeyPath { path, chained, .. } if !self.ck.key_path_fns.contains(&key.id) => {
                    let base = self.operand(object);
                    let mut out = Frag::default();
                    out.f(base);
                    let chain = key_path_chain("", path, chained);
                    out.s(&chain);
                    out
                }
                _ => {
                    self.helpers.insert("keyPath");
                    let ty = self.expr_ty(expr);
                    let mut out = Frag::of(format!("$keyPath<{}>(", self.ts_type(&ty)));
                    out.f(self.expr(object)).s(", ").f(self.expr(key)).s(")");
                    out
                }
            },
            // `grid[r, c]` of a type with a `subscript`: `T$subscript(grid, r, c)`.
            ExprKind::Index(object, index)
                if matches!(self.ck.calls.get(&expr.id), Some(CallRes::Extension { .. })) =>
            {
                let call = crate::check::subscript_call(object, index);
                self.call(expr, &call)
            }
            // `table[k]` of a `[K: V]`: the `Map`'s value, or `undefined`.
            ExprKind::Index(object, index) if matches!(self.ck.types.get(&object.id), Some(Ty::Dict(..))) => {
                let mut out = self.operand(object);
                out.s(if self.guarded.contains(&object.id) { "?.get(" } else { ".get(" });
                out.f(self.expr(index)).s(")");
                out
            }
            // `prefs[key]` with `key` a key path of the struct: read through its names.
            ExprKind::Index(object, index)
                if matches!(self.ck.types.get(&index.id), Some(Ty::KeyPath(..)))
                    && !matches!(index.kind, ExprKind::KeyPath { .. }) =>
            {
                self.helpers.insert("keyPath");
                let ty = self.expr_ty(expr);
                let mut out = Frag::of(format!("$keyPath<{}>(", self.ts_type(&ty)));
                out.f(self.expr(object)).s(", ").f(self.expr(index)).s(")");
                out
            }
            // `table[k]` of a `[String: V]` (a JS object): its own key's value, never one its
            // prototype has (`table["constructor"]` is `none`, as Swift's and a `Map`'s).
            ExprKind::Index(object, index) | ExprKind::OptIndex(object, index)
                if match self.ck.types.get(&object.id) {
                    Some(Ty::Map(_)) => true,
                    Some(Ty::Option(inner)) => matches!(**inner, Ty::Map(_)),
                    _ => false,
                } =>
            {
                self.helpers.insert("own");
                let mut out = Frag::of("$own(");
                out.f(self.expr(object)).s(", ").f(self.expr(index)).s(")");
                out
            }
            ExprKind::Index(object, index) => {
                let mut out = self.operand(object);
                let open = if self.guarded.contains(&object.id) { "?.[" } else { "[" };
                out.s(open).f(self.expr(index)).s("]");
                out
            }
            ExprKind::OptIndex(object, index) => {
                let mut out = self.operand(object);
                out.s("?.[").f(self.expr(index)).s("]");
                out
            }
            ExprKind::Call(call) => self.call(expr, call),
            ExprKind::Closure(_)
                if matches!(self.ck.calls.get(&expr.id), Some(CallRes::Struct(_) | CallRes::Partial(_))) =>
            {
                match self.ck.calls.get(&expr.id) {
                    Some(CallRes::Struct(def)) => {
                        self.construct(&record_call(expr.span, &[]), *def, false, false)
                    }
                    // `post.state ?? {}`: typed as the patch, so TS reads its fields beside the
                    // struct's (`State | {}` alone has no `spoiler`).
                    Some(CallRes::Partial(_)) if self.ck.partial_fallbacks.contains(&expr.id) => {
                        let ty = self.expr_ty(expr);
                        Frag::of(format!("({{}} as {})", self.ts_type(&ty)))
                    }
                    Some(CallRes::Partial(def)) => {
                        self.construct(&record_call(expr.span, &[]), *def, true, false)
                    }
                    _ => unreachable!("matched above"),
                }
            }
            ExprKind::Closure(_) if self.ck.empty_objects.contains(&expr.id) => Frag::of("{}"),
            ExprKind::Closure(c) => self.closure(c),
            ExprKind::If(if_expr) => self.if_value(expr, if_expr),
            ExprKind::Match(m) => self.match_value(expr, m),
        }
    }

    fn string(&mut self, parts: &[StrPart]) -> Frag {
        if parts.iter().all(|p| matches!(p, StrPart::Text(_))) {
            return Frag::of(string_literal(&plain_text(parts)));
        }
        let mut out = Frag::of("`");
        for part in parts {
            match part {
                StrPart::Text(text) => {
                    out.s(&text.replace('\\', "\\\\").replace('`', "\\`").replace("${", "\\${"));
                }
                StrPart::Interp(inner) => {
                    out.s("${").f(self.expr(inner)).s("}");
                }
            }
        }
        out.s("`");
        out
    }

    /// Preserve dev freezes for value arrays, except fresh storage that is written in place.
    fn array_literal(&self, id: ExprId, list: Frag) -> Frag {
        if self.options.dev && !self.cow.writable_arrays.contains(&id) {
            list.wrap("Object.freeze(", ")")
        } else {
            list
        }
    }

    /// The items of one operand of an array `+`, in place.
    fn concat_parts(&mut self, operand: &Expr, parts: &mut Vec<Frag>) {
        match &operand.kind {
            ExprKind::Paren(inner) => self.concat_parts(inner, parts),
            ExprKind::List(items) => parts.extend(items.iter().map(|item| self.expr(item))),
            ExprKind::Binary(BinaryOp::Add, lhs, rhs)
                if matches!(self.ck.types.get(&operand.id), Some(Ty::List(_))) =>
            {
                self.concat_parts(lhs, parts);
                self.concat_parts(rhs, parts);
            }
            _ => {
                let mut out = Frag::of("...");
                out.f(self.expr(operand));
                parts.push(out);
            }
        }
    }

    /// `a < b` in `order` (a `Comparable` type's): its `T$$lt(a, b)`, or its cases' order.
    fn ordered_lt(&self, order: &Ordering, a: &str, b: &str) -> String {
        match order {
            Ordering::Lt(func) => format!("{}({a}, {b})", js_name(func)),
            Ordering::Witness(name) => format!("{name}({a}, {b})"),
            Ordering::Native => format!("({a} < {b})"),
            Ordering::Tuple(items) => {
                let lts: Vec<String> = items
                    .iter()
                    .map(|item| format!("(a, b) => {}", self.ordered_lt(item, "a", "b")))
                    .collect();
                format!("$tupleLt({a}, {b}, [{}])", lts.join(", "))
            }
            Ordering::Cases(def) => {
                let names: Vec<String> = self.ck.defs[*def].variants().iter().map(case_literal).collect();
                let order = format!("[{}]", names.join(", "));
                format!("({order}.indexOf({a}) < {order}.indexOf({b}))")
            }
        }
    }

    fn binary(&mut self, op: BinaryOp, lhs: &Expr, rhs: &Expr, expr: &Expr) -> Frag {
        // `a + b` of a type with `static func +`: `T$$add(a, b)`.
        if let Some(func) = self.ck.operator_calls.get(&expr.id).cloned() {
            let a = self.expr(lhs);
            let b = self.expr(rhs);
            let mut out = Frag::of(format!("{}(", js_name(&func)));
            out.f(a).s(", ").f(b).s(")");
            return out;
        }
        // `a < b` of a `Comparable` type: `>`, `<=` and `>=` through its `<`, as Swift derives them.
        if let Some(order) = self.ck.orderings.get(&expr.id).cloned() {
            if matches!(order, Ordering::Tuple(_)) {
                self.helpers.insert("tupleLt");
            }
            // `a > b` is `lt(b, a)`: `a` is read first, as written, into a temp unless a path.
            let a = if matches!(op, BinaryOp::Gt | BinaryOp::Le) {
                self.read_once(lhs)
            } else {
                self.operand(lhs).text
            };
            let b = self.operand(rhs).text;
            return Frag::of(match op {
                BinaryOp::Lt => self.ordered_lt(&order, &a, &b),
                BinaryOp::Gt => self.ordered_lt(&order, &b, &a),
                BinaryOp::Le => format!("!{}", self.ordered_lt(&order, &b, &a)),
                _ => format!("!{}", self.ordered_lt(&order, &a, &b)),
            })
            .wrap("(", ")");
        }
        // A tree of them (`(h &* p) & mask`, `a << 24 | b`): one BigInt expression, 64-bit
        // throughout, so only the result has to be within ±(2^53 − 1).
        if bit_helper(op).is_some() && [lhs, rhs].iter().any(|side| is_bit_tree(side)) {
            let tree = self.bit_tree(expr);
            let mut out = Frag::of("Number(BigInt.asIntN(64, ");
            out.f(tree).s("))");
            if self.options.dev {
                self.helpers.insert("int");
                return out.wrap("$int(", ")");
            }
            return out;
        }
        // `a & b`, `a << n`, `a &+ b`: 64-bit, through a helper (JS's own operators are 32-bit).
        if let Some(helper) = bit_helper(op) {
            self.helpers.insert(helper);
            let (left, right) = (self.expr(lhs), self.expr(rhs));
            let mut out = Frag::of(format!("${helper}("));
            out.f(left).s(", ").f(right).s(")");
            // A shift or a wrapping result may leave ±(2^53 − 1), where an `Int` is exact on JS:
            // a dev build traps it, as `+` does.
            if self.options.dev
                && matches!(op, BinaryOp::Shl | BinaryOp::WrapAdd | BinaryOp::WrapSub | BinaryOp::WrapMul)
            {
                self.helpers.insert("int");
                return out.wrap("$int(", ")");
            }
            return out;
        }
        // An `Int` is 64-bit, exact on the JS backend within ±(2^53 − 1): a dev build traps a
        // `+`, `-` or `*` whose result leaves that range, as Swift traps an overflow.
        if self.options.dev
            && matches!(op, BinaryOp::Add | BinaryOp::Sub | BinaryOp::Mul)
            && self.int_checked != Some(expr.id)
            && matches!(self.ck.types.get(&expr.id), Some(Ty::Int))
            && !self.ck.date_arithmetic.contains(&expr.id)
        {
            let outer = self.int_checked.replace(expr.id);
            let inner = self.binary(op, lhs, rhs, expr);
            self.int_checked = outer;
            self.helpers.insert("int");
            return inner.wrap("$int(", ")");
        }
        // `a + b` of two arrays (Swift's): a new one, `a`'s elements then `b`'s.
        // A literal's items and a nested `+`'s operands go in place: `a + [x] + b` is
        // `[...a, x, ...b]`.
        if op == BinaryOp::Add && matches!(self.ck.types.get(&expr.id), Some(Ty::List(_))) {
            let mut parts = Vec::new();
            self.concat_parts(lhs, &mut parts);
            self.concat_parts(rhs, &mut parts);
            let list = Frag::join(parts, ", ").wrap("[", "]");
            return self.array_literal(expr.id, list);
        }
        // A range read as a value: its bounds (`for` and `.map` build none, and its sequence
        // members read its array, built once).
        if op.is_range() {
            let closed = op == BinaryOp::Closed;
            if !self.ck.elements_of.contains_key(&expr.id) {
                let mut out = Frag::at(expr.span, "{ lowerBound: ");
                out.f(self.expr(lhs)).s(", upperBound: ").f(self.expr(rhs)).s(" }");
                return out;
            }
            return self.range_literal_array(expr.span, lhs, rhs, closed);
        }
        // `date + seconds`: a new `Date`, `seconds` later (earlier for `-`).
        if self.ck.date_arithmetic.contains(&expr.id) {
            let (a, b) = (self.operand(lhs), self.operand(rhs));
            let mut out = Frag::at(expr.span, "new Date(");
            out.f(a)
                .s(&format!(".getTime() {} ", if op == BinaryOp::Sub { "-" } else { "+" }))
                .f(b)
                .s(" * 1000)");
            return out;
        }
        // `a == b` on a `T: Equatable`: its witness.
        if let Some(witness) = self.ck.witness_eq.get(&expr.id).cloned() {
            let (a, b) = (self.expr(lhs), self.expr(rhs));
            let mut out = Frag::of(format!("{}{witness}(", if op == BinaryOp::Ne { "!" } else { "" }));
            out.f(a).s(", ").f(b).s(")");
            return out;
        }
        // A value against `none` is tested loosely: a TS value's absence may be `null` too
        // (`text.match(re) != none`, an API's `number | null`), and Bloom's own is `undefined`.
        if matches!(op, BinaryOp::Eq | BinaryOp::Ne) {
            let value = match (&lhs.kind, &rhs.kind) {
                (_, ExprKind::None) => Some(lhs),
                (ExprKind::None, _) => Some(rhs),
                _ => None,
            };
            if let Some(value) = value {
                let mut out = self.operand(value);
                out.s(if op == BinaryOp::Eq { " == null" } else { " != null" });
                return out;
            }
        }
        if let Some(ty) = self.ck.structural.get(&expr.id).cloned() {
            // Field by field, on paths: an operand that is not one is read once, into a temp.
            let a = self.path_or_temp(lhs);
            let b = self.path_or_temp(rhs);
            let same = self.equal(&a, &b, &ty, &mut Vec::new());
            return if op == BinaryOp::Ne { Frag::of(format!("!({same})")) } else { Frag::of(same) };
        }
        let left = self.operand(lhs);
        let right = if matches!(op, BinaryOp::And | BinaryOp::Or | BinaryOp::Default) {
            let (stmts, right) = self.conditional(|this| this.operand(rhs));
            if !stmts.is_empty() {
                // `a && b` where `b` needs statements: `a`, then `b` only when it is needed.
                let name = self.temp();
                let ty = match op {
                    BinaryOp::Default => {
                        let ty = self.expr_ty(lhs);
                        self.ts_type(&ty)
                    }
                    _ => "boolean".into(),
                };
                let mut line = Frag::of(format!("let {name}: {ty} = "));
                line.f(left).s(";");
                self.push_stmt(line);
                let test = match op {
                    BinaryOp::And => name.clone(),
                    BinaryOp::Or => format!("!{name}"),
                    _ => format!("{name} == null"),
                };
                let mut line = Frag::of(format!("if ({test}) {{\n"));
                for s in stmts {
                    line.f(s).s("\n");
                }
                line.s(&format!("{name} = ")).f(right).s(";\n}");
                self.push_stmt(line);
                return Frag::of(name);
            }
            right
        } else {
            self.operand(rhs)
        };
        // Two optional primitives: TS's `null` (a JS value) and Bloom's `undefined` are both
        // `none`, so `==`, which is `===` between two numbers, strings or booleans.
        let loose = matches!(op, BinaryOp::Eq | BinaryOp::Ne)
            && [lhs, rhs].iter().all(|side| {
                matches!(self.expr_ty(side), Ty::Option(inner)
                if matches!(*inner, Ty::Int | Ty::Float | Ty::Bool | Ty::Str | Ty::Strings(_)))
            });
        let text = match op {
            BinaryOp::Eq if loose => "==",
            BinaryOp::Ne if loose => "!=",
            BinaryOp::Eq => "===",
            BinaryOp::Ne => "!==",
            other => other.text(),
        };
        let mut out = left;
        out.s(&format!(" {text} ")).f(right);
        // Integer division truncates toward zero (spec 4.3).
        if op == BinaryOp::Div && matches!(self.ck.types.get(&expr.id), Some(Ty::Int)) {
            return out.wrap("Math.trunc(", ")");
        }
        out
    }

    fn try_expr(&mut self, expr: &Expr, inner: &Expr) -> Frag {
        if self.ck.tries.get(&expr.id) == Some(&TryRes::Throw) {
            // A rejected TS promise rejects (or is caught) as it is.
            let mut awaited_expr = inner;
            while let ExprKind::Paren(e) = &awaited_expr.kind {
                awaited_expr = e;
            }
            if let ExprKind::Await(awaited) = &awaited_expr.kind
                && self.ck.awaits.get(&awaited_expr.id) == Some(&AwaitRes::Ts)
            {
                let mut out = Frag::at(expr.span, "(await ");
                out.f(self.operand(awaited)).s(")");
                return out;
            }
            let name = self.temp();
            let value = self.expr(inner);
            let mut line = Frag::at(expr.span, format!("const {name} = "));
            line.f(value).s(";");
            self.push_stmt(line);
            self.push_stmt(Frag::of(format!("if (!{name}.ok) throw {name}.error;")));
            return Frag::of(format!("{name}.value"));
        }
        if self.conditional > 0 {
            self.diagnostics.push(
                Diagnostic::error("B0220", expr.span, "`?` here would return early from inside a condition")
                    .label("evaluated only sometimes")
                    .help("bind it first: `let value = f()?`, then use `value`")
                    .spec("45-enums-option-and-result"),
            );
            return Frag::of("undefined");
        }
        // `await promise?`: the error returns from inside the `catch`.
        if let ExprKind::Await(awaited) = &inner.kind
            && self.ck.awaits.get(&inner.id) == Some(&AwaitRes::Ts)
        {
            let value_ty = self.ck.types.get(&expr.id).cloned().unwrap_or(Ty::Unknown);
            let promise = self.expr(awaited);
            let caught = format!("return {{ ok: false, error: {TO_ERROR} }};");
            if value_ty == Ty::Unit {
                self.try_await(expr.span, promise, "", ";", &caught);
                return Frag::of("undefined");
            }
            let name = self.temp();
            let ts = self.ts_type(&value_ty);
            self.push_stmt(Frag::of(format!("let {name}: {ts};")));
            self.try_await(expr.span, promise, &format!("{name} = "), ";", &caught);
            return Frag::of(name);
        }
        let name = self.temp();
        let value = self.expr(inner);
        let mut line = Frag::at(expr.span, format!("const {name} = "));
        line.f(value).s(";");
        self.push_stmt(line);
        match self.ck.tries.get(&expr.id) {
            Some(TryRes::Option) => {
                self.push_stmt(Frag::of(format!("if ({name} == null) return undefined;")));
                Frag::of(name)
            }
            _ => {
                self.push_stmt(Frag::of(format!("if (!{name}.ok) return {name};")));
                Frag::of(format!("{name}.value"))
            }
        }
    }

    /// `object.name` and `object?.name`. A member Bloom respells (`count` is `length`, an
    /// extension's property is a call) keeps the chain: a suffix takes `?.` where the read
    /// does, and a lowering that wraps the object reads it once and is `undefined` when it is
    /// `none` (`xs?.isEmpty`, `a?.m.keys`), as Swift's chain is.
    fn field(&mut self, expr: &Expr, object: &Expr, name: &Ident) -> Frag {
        if let Some(read) = self.extern_member(object, name) {
            return read;
        }
        let opt = matches!(expr.kind, ExprKind::OptField(..));
        let res = self.ck.fields.get(&expr.id).cloned();
        // `id.string` of a `@Transparent` struct: the value is its field (`id?.string`: `id`).
        if res == Some(FieldRes::Field) && self.transparent_read(object, &name.name) {
            let out = self.expr(object);
            if self.guarded.contains(&object.id) {
                self.guarded.insert(expr.id);
            }
            return out;
        }
        // `name.extra` of a `@rest` field: the object less its named keys.
        if res == Some(FieldRes::Field)
            && let Some((rest, named)) = self.rest_of(&self.expr_ty(object))
            && rest == name.name
        {
            if opt || self.ck.chain_links.contains(&object.id) {
                let value = self.path_or_temp(object);
                let read = self.rest_read(Frag::of(value.clone()), &named);
                let mut out = Frag::of(format!("({value} == null ? undefined : "));
                out.f(read).s(")");
                self.guarded.insert(expr.id);
                return out;
            }
            let value = self.expr(object);
            return self.rest_read(value, &named);
        }
        let wraps = match &res {
            Some(FieldRes::Extension(_) | FieldRes::Witness { .. }) => true,
            Some(FieldRes::Prop { recv, name: prop }) => !matches!(
                (recv, *prop),
                (Recv::List, "count")
                    | (Recv::List, "first" | "last")
                    | (Recv::JsMap | Recv::Set, "count")
                    | (Recv::Result, _)
            ),
            _ => false,
        };
        // Whether the object may be `none` here: by this `?.`, or by the chain before it.
        let maybe_none = opt || self.ck.chain_links.contains(&object.id);
        // `r.count`, `r?.count`, `box?.range.count`: from the range's bounds, `none` with it.
        if let Some(FieldRes::Prop { recv: Recv::Range, name: prop }) = res {
            return self.range_prop(expr, object, prop, maybe_none);
        }
        if maybe_none && wraps {
            let value = self.path_or_temp(object);
            let lowered = self.field_lowered(res, Frag::of(value.clone()), name, ".");
            let mut out = Frag::of(format!("({value} == null ? undefined : "));
            out.f(lowered).s(")");
            self.guarded.insert(expr.id);
            return out;
        }
        let read = match &res {
            Some(
                FieldRes::EnumCase(..)
                | FieldRes::TaskSignal
                | FieldRes::Static(_)
                | FieldRes::StaticGet(_)
                | FieldRes::TaskCancelled
                | FieldRes::TaskCancellation,
            ) => Frag::default(),
            Some(FieldRes::Witness { witness: None, .. }) => Frag::of(self.path_or_temp(object)),
            // A protocol extension's property: `Titled$shout(x, Post$$Titled)`, an `any P` opened.
            Some(FieldRes::Extension(func)) if self.ck.witness_args.contains_key(&expr.id) => {
                let func = func.clone();
                let receiver = if self.ck.opened.contains(&object.id) {
                    let r = self.path_or_temp(object);
                    self.opened_receiver = Some(r.clone());
                    Frag::of(format!("{r}.self"))
                } else {
                    self.expr(object)
                };
                let mut values = vec![receiver];
                self.push_witnesses(expr, &[], &[], &mut values);
                self.opened_receiver = None;
                let mut out = Frag::of(js_name(&func));
                out.f(Frag::join(values, ", ").wrap("(", ")"));
                return out;
            }
            Some(FieldRes::Extension(_) | FieldRes::Witness { .. }) => self.expr(object),
            _ => self.operand(object),
        };
        // `a?.b.c`: `b` is optional only by the chain, and JS's `?.` already stops at `a`; a
        // guarded link does not, so the next one carries the `?.`.
        let dot = if opt || self.guarded.contains(&object.id) { "?." } else { "." };
        self.field_lowered(res, read, name, dot)
    }

    /// A member read on an object already emitted as `object`, joined with `dot`.
    fn field_lowered(&mut self, res: Option<FieldRes>, object: Frag, name: &Ident, dot: &str) -> Frag {
        let suffix = |object: Frag, text: &str| -> Frag {
            if dot == "." {
                return member(object, text);
            }
            let mut out = object;
            if is_ident(text) {
                out.s("?.").s(text);
            } else {
                out.s(&format!("?.[{text:?}]"));
            }
            out
        };
        let index = |object: Frag, index: &str| -> Frag {
            let mut out = object;
            out.s(if dot == "." { "" } else { "?." }).s(&format!("[{index}]"));
            out
        };
        match res {
            Some(FieldRes::EnumCase(def, index)) => {
                let name = self.ck.defs[def].variants()[index].name.clone();
                Frag::of(self.plain_case(def, &name))
            }
            // `error.message`, `error.name` of an `Error`: total, as Bloom types them. A value of a
            // type declared `Error` passed as one is itself (a typed `catch` still matches it), and
            // one with no such field (a fieldless enum's case) reads its case.
            Some(FieldRes::ErrorField) => {
                let helper = if dot == "." { "errorField" } else { "errorFieldOpt" };
                self.helpers.insert("errorField");
                self.helpers.insert(helper);
                let mut out = Frag::of(format!("${helper}("));
                out.f(object).s(&format!(", {:?})", name.name));
                out
            }
            // `tab.rawValue`: a raw-value enum's case is its raw value.
            Some(FieldRes::RawValue) => object,
            Some(FieldRes::JsConstant(js)) => Frag::of(js.to_string()),
            Some(FieldRes::TaskSignal) => Frag::of(self.signal.clone().unwrap_or_else(|| "undefined".into())),
            Some(FieldRes::Extension(func)) => {
                let mut out = Frag::of(js_name(&func));
                out.f(object.wrap("(", ")"));
                out
            }
            Some(FieldRes::Static(func)) => Frag::of(js_name(&func)),
            Some(FieldRes::Witness { witness, member: name }) => match witness {
                Some(w) => {
                    let mut out = Frag::of(member_path(&w, &name));
                    out.f(object.wrap("(", ")"));
                    out
                }
                None => {
                    let value = object.text;
                    Frag::of(format!("{value}.w.{name}({value}.self)"))
                }
            },
            Some(FieldRes::StaticGet(func)) => Frag::of(format!("{}()", js_name(&func))),
            Some(FieldRes::TaskCancelled) => {
                Frag::of(self.signal.as_ref().map_or_else(|| "false".into(), |s| format!("{s}.aborted")))
            }
            Some(FieldRes::TaskCancellation) => {
                self.helpers.insert("cancellation");
                Frag::of(format!(
                    "$cancellation({})",
                    self.signal.clone().unwrap_or_else(|| "undefined".into())
                ))
            }
            Some(FieldRes::Index(i)) => index(object, &i.to_string()),
            Some(FieldRes::Prop { recv, name: prop }) => match (recv, prop) {
                // A string counts its characters (Swift's): `s.utf16.count` is JS's `length`.
                (Recv::Str, "count") => {
                    self.import_text("characterCount as $characterCount");
                    object.wrap("$characterCount(", ")")
                }
                (Recv::List, "count") => suffix(object, "length"),
                (Recv::Float, "isNaN") => object.wrap("Number.isNaN(", ")"),
                (Recv::Float, "isFinite") => object.wrap("Number.isFinite(", ")"),
                // Neither finite nor NaN: `±Infinity`.
                (Recv::Float, "isInfinite") => object.wrap("(Math.abs(", ") === Infinity)"),
                (Recv::Str | Recv::List, "isEmpty") => suffix(object, "length").wrap("(", " === 0)"),
                (Recv::List, "first") => index(object, "0"),
                (Recv::List, "last") => {
                    let mut out = object;
                    out.s(&format!("{dot}at(-1)"));
                    out
                }
                (Recv::Map, "count") => object.wrap("Object.keys(", ").length"),
                (Recv::Map, "isEmpty") => object.wrap("(Object.keys(", ").length === 0)"),
                (Recv::Map, "keys") => object.wrap("Object.keys(", ")"),
                (Recv::Map, "values") => object.wrap("Object.values(", ")"),
                (Recv::Map, "entries") => object.wrap("Object.entries(", ")"),
                (Recv::JsMap | Recv::Set | Recv::Dict, "count") => suffix(object, "size"),
                (Recv::JsMap | Recv::Set | Recv::Dict, "isEmpty") => {
                    suffix(object, "size").wrap("(", " === 0)")
                }
                (Recv::JsMap | Recv::Set | Recv::Dict, "keys" | "values" | "entries") => {
                    object.wrap("[...", &format!(".{prop}()]"))
                }
                (Recv::Result, _) => suffix(object, "ok"),
                _ => suffix(object, prop),
            },
            _ => suffix(object, &name.name),
        }
    }

    fn if_value(&mut self, expr: &Expr, if_expr: &IfExpr) -> Frag {
        if self.simple_if(if_expr) {
            let Cond::Expr(cond) = &if_expr.cond else { unreachable!() };
            let [Stmt { kind: StmtKind::Expr(then), .. }] = if_expr.then.stmts.as_slice() else {
                unreachable!()
            };
            let test = self.operand(cond);
            let then = self.conditional(|this| this.operand(then));
            let otherwise = match if_expr.otherwise.as_deref() {
                Some(Else::Block(b)) => {
                    let [Stmt { kind: StmtKind::Expr(e), .. }] = b.stmts.as_slice() else { unreachable!() };
                    self.conditional(|this| this.operand(e))
                }
                Some(Else::If(e)) => self.conditional(|this| this.expr(e)),
                None => (Vec::new(), Frag::of("undefined")),
            };
            let ty = self.expr_ty(expr);
            return self.select(
                vec![
                    Choice { test: Some((Vec::new(), test)), value: then },
                    Choice { test: None, value: otherwise },
                ],
                &ty,
                false,
            );
        }
        let name = self.temp();
        let ty = self.ck.types.get(&expr.id).cloned().unwrap_or(Ty::Unknown);
        let ts = self.ts_type(&ty);
        self.push_stmt(Frag::of(format!("let {name}: {ts};")));
        self.if_stmt(if_expr, &Tail::Bind(name.clone()));
        Frag::of(name)
    }

    fn match_value(&mut self, expr: &Expr, m: &MatchExpr) -> Frag {
        if let Some(keyed) = self.keyed_match(expr, m) {
            return keyed;
        }
        if self.simple_match(m) {
            let subject = self.expr(&m.scrutinee).text;
            let mut choices = Vec::new();
            let count = m.arms.len();
            for (index, arm) in m.arms.iter().enumerate() {
                let ArmBody::Expr(body) = &arm.body else { unreachable!() };
                let mut tests = self.pattern_test(&arm.pattern, &subject);
                if let Some(guard) = &arm.guard {
                    tests.push(self.operand(guard).text);
                }
                let value = self.conditional(|this| this.operand(body));
                let test = (index + 1 < count || arm.guard.is_some()).then(|| {
                    (
                        Vec::new(),
                        Frag::of(if tests.is_empty() { "true".to_string() } else { tests.join(" && ") }),
                    )
                });
                choices.push(Choice { test, value });
            }
            if m.arms.last().is_some_and(|a| a.guard.is_some()) {
                choices.push(Choice { test: None, value: (Vec::new(), Frag::of("undefined")) });
            }
            let ty = self.expr_ty(expr);
            let out = self.select(choices, &ty, true);
            return if out.text.starts_with('$') { out } else { out.wrap("(", ")") };
        }
        let name = self.temp();
        let ty = self.ck.types.get(&expr.id).cloned().unwrap_or(Ty::Unknown);
        let ts = self.ts_type(&ty);
        self.push_stmt(Frag::of(format!("let {name}: {ts};")));
        self.match_stmt(m, &Tail::Bind(name.clone()));
        Frag::of(name)
    }

    /// A `match` over a fieldless Bloom enum whose every arm reads, or patches, the field named
    /// like its case: `case .likes => prefs.likes` for each case is `prefs[key]`, and
    /// `case .likes => Prefs.patch(likes: v)` is `{ [key]: v }`. A Bloom enum's runtime value is
    /// its case's name, so the key is the field: one lookup instead of a test per case.
    fn keyed_match(&mut self, expr: &Expr, m: &MatchExpr) -> Option<Frag> {
        if !is_path(&m.scrutinee) || !self.plain_path(&m.scrutinee) {
            return None;
        }
        // An arm whose value is packed into an existential (`featured: post` for an `any
        // Titled` field) needs its own lowering: one keyed value cannot carry each arm's witness.
        let packed = |e: &Expr| {
            let mut found = self.ck.packs.contains_key(&e.id);
            if let ExprKind::Call(call) = &e.kind {
                for arg in &call.args {
                    found |= self.ck.packs.contains_key(&arg.value.id);
                    crate::check::walk_names(&arg.value, &mut |_, id| {
                        found |= self.ck.packs.contains_key(&id)
                    });
                }
            }
            found
        };
        if m.arms.iter().any(|arm| matches!(&arm.body, ArmBody::Expr(body) if packed(body))) {
            return None;
        }
        let Some(Ty::Adt(def, _)) = self.ck.types.get(&m.scrutinee.id) else { return None };
        let d = &self.ck.defs[*def];
        let cases = d.variants().len();
        // A raw-value enum's case is its raw value, not its name: no object keyed by names.
        if !d.is_fieldless()
            || d.variants().iter().any(|v| v.raw.is_some())
            || matches!(d.origin, Origin::Ts { .. } | Origin::Record)
            || m.arms.len() != cases
        {
            return None;
        }
        // Per arm, the case and what it reads the field of (`Read`) or patches it with (`Patch`).
        let mut read: Option<&Expr> = None;
        let mut patch: Option<(DefId, &Expr)> = None;
        let mut seen = HashSet::default();
        for arm in &m.arms {
            let (PatternKind::Case { name, args: None, .. }, None, ArmBody::Expr(body)) =
                (&arm.pattern.kind, &arm.guard, &arm.body)
            else {
                return None;
            };
            let case = name.name.as_str();
            if js_name(case) != case || !seen.insert(case) {
                return None;
            }
            match &body.kind {
                ExprKind::Field(object, field)
                    if field.name == case
                        && is_path(object)
                        && matches!(self.ck.fields.get(&body.id), Some(FieldRes::Field))
                        && patch.is_none() =>
                {
                    match read {
                        Some(first) if !same_path(first, object) => return None,
                        _ => read = Some(object),
                    }
                }
                ExprKind::Call(call) if read.is_none() => {
                    let Some(CallRes::Partial(target)) = self.ck.calls.get(&body.id) else { return None };
                    let ([arg], None) = (call.args.as_slice(), &call.trailing) else { return None };
                    if arg.spread || arg.label.as_ref().is_none_or(|l| l.name != case) || !is_path(&arg.value)
                    {
                        return None;
                    }
                    match patch {
                        Some((first_def, first)) if first_def != *target || !same_path(first, &arg.value) => {
                            return None;
                        }
                        _ => patch = Some((*target, &arg.value)),
                    }
                }
                _ => return None,
            }
        }
        let key = self.expr(&m.scrutinee);
        if let Some(object) = read {
            let mut out = self.expr(object);
            out.s("[").f(key).s("]");
            return Some(out);
        }
        let (_, value) = patch?;
        let ts = self.ts_type(&self.expr_ty(expr));
        let mut out = Frag::of("({ [");
        out.f(key).s("]: ").f(self.expr(value)).s(&format!(" }} as {ts})"));
        Some(out)
    }

    /// Whether `expr` is a path read twice as written (`post.author.name`): one with a computed
    /// property among its links (`b.known`, an extension's getter, `Box$known(b)`) runs it on
    /// each read, and TS narrows no call's result, so its value is bound once instead (G5).
    fn stable_path(&self, expr: &Expr) -> bool {
        is_path(expr) && !self.reads_getter(expr)
    }

    /// Whether a path's links read a computed property: an extension's, a static one, or a
    /// protocol requirement's through its witness.
    fn reads_getter(&self, expr: &Expr) -> bool {
        match &expr.kind {
            ExprKind::Field(inner, _) => {
                matches!(
                    self.ck.fields.get(&expr.id),
                    Some(FieldRes::Extension(_) | FieldRes::StaticGet(_) | FieldRes::Witness { .. })
                ) || self.reads_getter(inner)
            }
            ExprKind::Paren(inner) => self.reads_getter(inner),
            _ => false,
        }
    }

    /// Whether a path reads stored fields only (`model.prefs.key`), never a computed property
    /// whose read could run code (`model.key` replacing `model.prefs`): safe to read out of order.
    fn plain_path(&self, path: &Expr) -> bool {
        match &path.kind {
            ExprKind::Name(_) => true,
            ExprKind::Field(object, _) => {
                matches!(self.ck.fields.get(&path.id), Some(FieldRes::Field)) && self.plain_path(object)
            }
            ExprKind::Paren(inner) => self.plain_path(inner),
            _ => false,
        }
    }

    /// A closure; one that reads nothing of its view or function is a module constant.
    fn closure(&mut self, c: &Closure) -> Frag {
        let outer_init = std::mem::replace(&mut self.in_init, false);
        let outer_inout = self.inout_ret.take();
        let null_ret = self.ck.closures.get(&c.span).is_some_and(|i| i.null_ret);
        let outer_null = std::mem::replace(&mut self.null_ret, null_ret);
        // A closure inside a function or a `Task` runs after the render too; one the render
        // calls (`items.map { … }`, a slot) reads the render's values.
        let live = self.live_depth > 0;
        self.live_depth += usize::from(live);
        let out = self.closure_inner(c);
        self.live_depth -= usize::from(live);
        self.null_ret = outer_null;
        self.in_init = outer_init;
        self.inout_ret = outer_inout;
        out
    }

    /// What a function with `inout` parameters returns: `value` and the parameters' values.
    fn inout_result(&self, value: Option<Frag>) -> Frag {
        let Some((names, unit)) = &self.inout_ret else { return value.unwrap_or_default() };
        if *unit && names.len() == 1 {
            return Frag::of(names[0].clone());
        }
        let mut out = Frag::of("[");
        if !*unit {
            out.f(value.unwrap_or_else(|| Frag::of("undefined"))).s(", ");
        }
        out.s(&names.join(", ")).s("]");
        out
    }

    /// The type a function with `inout` parameters returns (`inout_result`'s).
    fn inout_return_type(&mut self, ret: &Ty, inouts: &[Ty]) -> String {
        let types: Vec<String> = inouts.iter().map(|t| self.ts_mutable(t)).collect();
        if *ret == Ty::Unit && types.len() == 1 {
            return types[0].clone();
        }
        let mut all = Vec::new();
        if *ret != Ty::Unit {
            all.push(self.ts_type(ret));
        }
        all.extend(types);
        format!("[{}]", all.join(", "))
    }

    fn closure_inner(&mut self, c: &Closure) -> Frag {
        let Some(info) = self.ck.closures.get(&c.span).cloned() else { return Frag::of("undefined") };
        if let Some(name) = self.hoisted_names.get(&c.span).cloned() {
            return Frag::of(name);
        }
        // A builder passed as a value (`() -> View`): its children, which a stack flattens.
        if info.builder {
            let child = self.ts_type(&Ty::View(None));
            let params: Vec<String> = c
                .params
                .iter()
                .zip(&info.params)
                .map(|(p, local)| {
                    let ty = self.ck.locals[*local].ty.clone();
                    format!("{}: {}", js_name(&p.name.name), self.ts_type(&ty))
                })
                .collect();
            let children = self.children(&c.body);
            return Frag::join(children, ", ").wrap(&format!("({}): {child} => [", params.join(", ")), "]");
        }
        // `{ _, _ in … }`: each wildcard a parameter of its own (TS refuses a name twice).
        let param_name = |i: usize, name: &str| {
            if name == "_" && i > 0 { format!("_{i}") } else { js_name(name) }
        };
        let params: Vec<String> = c
            .params
            .iter()
            .zip(&info.params)
            .enumerate()
            .map(|(i, (p, local))| {
                let ty = self.ck.locals[*local].ty.clone();
                let name = param_name(i, &p.name.name);
                match ty {
                    Ty::Foreign(ref path) if path.is_empty() => name,
                    // A view: where it is passed says which (TS's `V extends ViewModifiers<V>`); a
                    // `.when(c) { v in … }` variant's is the node it is on (`(variant: Self) => Self`),
                    // which `Child` would widen.
                    Ty::Var(_) | Ty::Unknown | Ty::View(_) => name,
                    // `reduce(into:)`'s result, written in place (`crate::cow`): TS's mutable type.
                    _ if self.owned_local(p.name.span).is_some() => {
                        format!("{name}: {}", self.ts_mutable(&ty))
                    }
                    _ => format!("{name}: {}", self.ts_type(&ty)),
                }
            })
            .collect();
        // A parameter without a TS type takes its type from where the closure is passed.
        let contextual = c
            .params
            .iter()
            .zip(&params)
            .enumerate()
            .any(|(i, (p, text))| *text == param_name(i, &p.name.name));
        let row = self.ck.row_closures.get(&c.span).copied();
        let params: Vec<String> = if let Some(enumerated) = row {
            // A `VirtualList`'s trailing row: FlashList hands it `{ item, index }`.
            let indexed = self.ck.indexed_rows.contains(&c.span);
            let item = if indexed { info.params.first() } else { info.params.last() }
                .map(|l| self.ck.locals[*l].ty.clone())
                .unwrap_or(Ty::Unknown);
            let item_ty =
                if matches!(item, Ty::Var(_) | Ty::Unknown) { "unknown".into() } else { self.ts_type(&item) };
            let names: Vec<String> = c.params.iter().map(|p| js_name(&p.name.name)).collect();
            let fields = if enumerated {
                format!("{{ item: {}, index: {} }}", names[1], names[0])
            } else if indexed {
                format!("{{ item: {}, index: {} }}", names[0], names[1])
            } else {
                format!("{{ item: {} }}", names[0])
            };
            vec![format!("{fields}: {{ item: {item_ty}; index: number }}")]
        } else if std::mem::take(&mut self.range_index) && !c.tuple && params.len() == 1 {
            // `(0..<n).map { i in … }` is `Array.from({ length: n }, ($_, i) => …)`.
            vec!["$_".into(), params[0].clone()]
        } else if c.tuple && std::mem::take(&mut self.enumerated) && c.params.len() == 2 {
            // `xs.enumerated().map { (i, x) in … }` is `xs.map((x, i) => …)`.
            vec![params[1].clone(), params[0].clone()]
        } else if c.tuple || self.ck.splat_closures.contains(&c.span) {
            let names: Vec<String> = c.params.iter().map(|p| js_name(&p.name.name)).collect();
            let types: Vec<String> =
                info.params
                    .iter()
                    .map(|l| self.ck.locals[*l].ty.clone())
                    .map(|t| {
                        if matches!(t, Ty::Var(_) | Ty::Unknown) {
                            "unknown".into()
                        } else {
                            self.ts_type(&t)
                        }
                    })
                    .collect();
            vec![format!("[{}]: readonly [{}]", names.join(", "), types.join(", "))]
        } else {
            params
        };
        let tail = if info.ret == Ty::Unit || matches!(info.ret, Ty::Var(_) | Ty::Unknown) {
            Tail::Discard
        } else {
            Tail::Return
        };
        let saved_conditional = std::mem::replace(&mut self.conditional, 0);
        let body = match (c.body.as_slice(), &tail) {
            // `{ x in x + 1 }`: an expression body.
            ([Stmt { kind: StmtKind::Expr(e), .. }], _)
                if !matches!(e.kind, ExprKind::If(_) | ExprKind::Match(_)) =>
            {
                self.bufs.push(Vec::new());
                let outer = std::mem::replace(&mut self.result_position, true);
                let value = if self.null_ret && matches!(tail, Tail::Return) {
                    self.null_for_none(e)
                } else {
                    self.expr(e)
                };
                self.result_position = outer;
                let stmts = self.bufs.pop().expect("the closure");
                if stmts.is_empty() {
                    // An object literal (also a `.setting(…)` spread) is not a block.
                    if matches!(e.kind, ExprKind::Map(_) | ExprKind::Record(_)) || value.text.starts_with('{')
                    {
                        value.wrap("(", ")")
                    } else {
                        value
                    }
                } else {
                    let mut out = Frag::of("{\n");
                    for s in stmts {
                        out.f(s).s("\n");
                    }
                    if matches!(tail, Tail::Return) {
                        out.s("return ").f(value).s(";\n}");
                    } else {
                        out.f(value).s(";\n}");
                    }
                    out
                }
            }
            // `reduce(into:)`'s closure: its statements, then its first parameter given back.
            _ if info.returns_first => {
                self.bufs.push(Vec::new());
                self.stmts(&c.body, Tail::Discard, None);
                let lines = self.bufs.pop().expect("the closure");
                let first = c.params.first().map_or("undefined".to_string(), |p| js_name(&p.name.name));
                let mut out = Frag::of("{\n");
                for line in lines {
                    out.f(line).s("\n");
                }
                out.s(&format!("return {first};\n}}"));
                out
            }
            _ => self.block_body(&c.body, tail, None),
        };
        self.conditional = saved_conditional;
        // A closure that reads no local of its surroundings is built once, at module scope;
        // one typed by a generic view's parameters declares them there. Not in a hook function:
        // what it builds is each caller's own (`useState({ ({}) })`, an owner token per row), and
        // its cache keeps it per caller.
        let hoist = self.view.is_some() && self.hook_fn.is_none() && !contextual && self.reads_only_module(c);
        let generics = if hoist && info.params.iter().any(|l| mentions_param(&self.ck.locals[*l].ty)) {
            self.view_generics.clone()
        } else {
            String::new()
        };
        let mut out = Frag::at(c.span, if info.is_async { "async " } else { "" });
        out.s(&format!("{generics}({}) => ", params.join(", "))).f(body);
        if hoist {
            // Unique in the module: `hoisted` is emitted (and emptied) after each item.
            let mut index = self.hoisted.len() + self.hoisted_names.len();
            while self.hoisted_fns.contains(&index) {
                index += 1;
            }
            self.hoisted_fns.insert(index);
            let name = format!("$fn{index}");
            let mut decl = Frag::of(format!("const {name} = "));
            decl.f(out).s(";");
            self.hoisted.push(decl);
            self.hoisted_names.insert(c.span, name.clone());
            return Frag::of(name);
        }
        out
    }

    /// Whether every name `c` reads is its own or the module's.
    fn reads_only_module(&self, c: &Closure) -> bool {
        let mut only = true;
        let inner: HashSet<LocalId> =
            self.ck.closures.get(&c.span).map(|i| i.params.iter().copied().collect()).unwrap_or_default();
        crate::check::walk_stmts(&c.body, &mut |_, id| {
            if let Some(NameRes::Local(local)) = self.ck.names.get(&id) {
                let info = &self.ck.locals[*local];
                let module = matches!(
                    info.kind,
                    LocalKind::ModuleFn
                        | LocalKind::ModuleConst
                        | LocalKind::View
                        | LocalKind::Import { .. }
                        | LocalKind::Component { .. }
                ) && info.frame == 0;
                let own =
                    inner.contains(local) || info.span.start >= c.span.start && info.span.end <= c.span.end;
                if !module && !own {
                    only = false;
                }
            } else if self.ck.bindings.contains_key(&id) {
                only = false;
            }
        });
        // Assignments write states: their setters are the view's. Any assignment anywhere in
        // it (a `do`'s body, a `guard`'s, a nested closure's), as the checker resolved them.
        // A `navigate(…)` in a view reads the view's router (`bloom$router`).
        if only && self.view_router {
            for stmt in &c.body {
                crate::analysis::walk_stmt(stmt, &mut |node| {
                    if let crate::analysis::Node::Expr(e) = node
                        && self.is_navigate(e, false)
                    {
                        only = false;
                    }
                });
            }
        }
        only && !stmts_assign(&c.body)
            && !self.ck.assigns.keys().any(|span| span.start >= c.span.start && span.end <= c.span.end)
    }

    // ---- calls --------------------------------------------------------------

    /// Swift's mutating members (`CallRes::Mutating`). An owned `var` (`crate::cow`) is
    /// changed in place; any other place (a `@State`, a struct's field, an element) gets a
    /// changed copy, written back as an assignment to it is, and the member's result is taken
    /// from a copy of its value before.
    fn mutating(&mut self, expr: &Expr, call: &Call, recv: Recv, name: &'static str) -> Frag {
        let ExprKind::Field(object, _) = &call.callee.kind else { return Frag::of("undefined") };
        let Some(res) = self.ck.mutations.get(&expr.id).cloned() else { return Frag::of("undefined") };
        let mut args: Vec<Frag> = self.args(call);
        if let Some(trailing) = &call.trailing {
            args.push(self.closure(trailing));
        }
        let unit = matches!(
            name,
            "append"
                | "appendContentsOf"
                | "insert"
                | "removeFirstN"
                | "removeLastN"
                | "removeAll"
                | "removeAllWhere"
                | "swapAt"
                | "sort"
                | "sortBy"
                | "reverse"
        );
        let owned = match &res {
            AssignRes::Var { local, fields } if fields.is_empty() && self.cow.owned.contains(local) => {
                Some(*local)
            }
            _ => None,
        };
        let field = matches!(res, AssignRes::Place { model: Some(false), .. })
            && matches!(&object.kind, ExprKind::Field(root, _) if matches!(root.kind, ExprKind::Name(_)))
            && self.owned_field(object);
        if owned.is_some() || field {
            let place = match owned {
                Some(local) => Frag::of(self.local_name(local)),
                None => self.expr(object),
            };
            let out = self.mutate_in_place(recv, name, place, args);
            // A member that gives nothing is `undefined` where its value is read (JS's `push`
            // gives the length).
            return if unit && self.discarded != Some(expr.id) && matches!(name, "append" | "reverse") {
                out.wrap("void ", "")
            } else {
                out
            };
        }
        // The arguments once, before the place is read (a literal, a name or a closure as is).
        let simple: Vec<bool> = call
            .args
            .iter()
            .map(|a| {
                matches!(
                    a.value.kind,
                    ExprKind::Int(_)
                        | ExprKind::Float(_)
                        | ExprKind::Bool(_)
                        | ExprKind::None
                        | ExprKind::Name(_)
                        | ExprKind::Closure(_)
                )
            })
            .chain(call.trailing.iter().map(|_| true))
            .collect();
        let args: Vec<Frag> = args
            .into_iter()
            .zip(simple)
            .map(|(arg, simple)| {
                if simple || is_ident(&arg.text) {
                    return arg;
                }
                let temp = self.temp();
                let mut stmt = Frag::of(format!("const {temp} = "));
                stmt.f(arg).s(";");
                self.push_stmt(stmt);
                Frag::of(temp)
            })
            .collect();
        if recv == Recv::Dict {
            self.helpers.insert("mapCopy");
        }
        if recv == Recv::Set {
            self.helpers.insert("setCopy");
        }
        let copy = |place: Frag| -> Frag {
            match recv {
                Recv::Map => place.wrap("{ ...", " }"),
                Recv::Dict => place.wrap("$mapCopy(", ")"),
                Recv::Set => place.wrap("$setCopy(", ")"),
                _ => place.wrap("[...", "]"),
            }
        };
        // A `var` list of tuples is TS's mutable `[number, number][]` (`ts_field_type`), which
        // Bloom's own tuples (`readonly [number, number]`) are not pushed into: changed as Bloom's
        // list type, and cast back where it is written (`mutable_cast`).
        let object_ty = self.expr_ty(object);
        let as_bloom = match &object_ty {
            Ty::List(t) if matches!(**t, Ty::Tuple(..)) => Some(self.ts_type(&object_ty)),
            _ => None,
        };
        let as_bloom = |place: Frag| -> Frag {
            match &as_bloom {
                Some(ty) => place.wrap("(", &format!(" as {ty})")),
                None => place,
            }
        };
        let result = if unit {
            None
        } else {
            let before = as_bloom(self.expr(object));
            let value = self.mutate_in_place(recv, name, copy(before), args.clone());
            let temp = self.temp();
            let mut stmt = Frag::of(format!("const {temp} = "));
            stmt.f(value).s(";");
            self.push_stmt(stmt);
            Some(temp)
        };
        // The place's new value: a copy of it, changed.
        self.helpers.insert("mutated");
        let current = as_bloom(self.expr(object));
        let changed = self.mutate_in_place(recv, name, Frag::of("$copy"), args);
        let mut value = Frag::of("$mutated(");
        value.f(current).s(", ($copy) => ").f(changed).s(")");
        let target = AssignStmt {
            target: (**object).clone(),
            op: AssignOp::Set,
            value: Expr { id: ExprId(u32::MAX), kind: ExprKind::Error, span: object.span },
            span: expr.span,
        };
        self.assign_override = Some((res, value));
        self.assign(&target, expr.span);
        Frag::of(result.unwrap_or_else(|| "undefined".to_string()))
    }

    /// Whether a TS value of `src` already is the Bloom struct `dst` at runtime (`ts_structs`,
    /// core31's ruling): `dst` and each struct it holds, through optionals and lists, is a plain
    /// object (not a class, not `@Transparent`, whose value is its field's; not `Hashable`), and
    /// each field that may hold TS's `null` is `@jsNull`. A TS field `dst` does not declare stays on
    /// the object, unread: `==` and Codable read the declared fields by name, and a write to a
    /// struct is a new object (`{ ...y, name }`), never the TS object's. `seen`: the pairs being
    /// checked, so a recursive struct ends.
    fn ts_passes(&self, src: &Ty, dst: &Ty, seen: &mut Vec<(Option<DefId>, DefId)>) -> bool {
        match (src, dst) {
            (Ty::Adt(s, _), Ty::Adt(d, _)) if s == d => true,
            (Ty::Adt(s, _), Ty::Adt(d, _))
                if matches!(self.ck.defs[*s].origin, Origin::Ts { .. })
                    && matches!(self.ck.defs[*d].kind, DefKind::Struct(_)) =>
            {
                if seen.contains(&(Some(*s), *d)) {
                    return true;
                }
                if !self.plain_struct(*d) {
                    return false;
                }
                let (have, want) = (self.ck.defs[*s].fields(), self.ck.defs[*d].fields());
                // TS's weak type (each field optional) takes no object without one of its fields.
                if !want.is_empty() && !want.iter().any(|f| have.iter().any(|h| h.name == f.name)) {
                    return false;
                }
                seen.push((Some(*s), *d));
                let passes = want.iter().all(|f| match have.iter().find(|h| h.name == f.name) {
                    // A TS `null` where the struct's `none` is `undefined`: the copy reads it as
                    // `none`.
                    Some(h) if h.nullable && !f.null => false,
                    Some(h) => self.ts_passes(&h.ty, &f.ty, seen),
                    // An optional field the TS type does not have: absent, `none`.
                    None => true,
                });
                seen.pop();
                passes
            }
            (Ty::Foreign(_) | Ty::Unknown, Ty::Adt(d, _))
                if matches!(self.ck.defs[*d].kind, DefKind::Struct(_)) =>
            {
                if seen.contains(&(None, *d)) {
                    return true;
                }
                if !self.plain_struct(*d) {
                    return false;
                }
                seen.push((None, *d));
                let passes = self.ck.defs[*d].fields().iter().all(|f| self.ts_passes(src, &f.ty, seen));
                seen.pop();
                passes
            }
            (Ty::Option(a), Ty::Option(b)) | (Ty::List(a), Ty::List(b)) => self.ts_passes(a, b, seen),
            (Ty::Foreign(_) | Ty::Unknown, Ty::Option(b) | Ty::List(b)) => self.ts_passes(src, b, seen),
            (a, Ty::Option(b)) => self.ts_passes(a, b, seen),
            _ => true,
        }
    }

    /// A TS-declared type's TS text, as `ts_type` writes it (`ts_copy`'s recursive function).
    fn ts_origin_type(&self, def: DefId) -> String {
        let d = &self.ck.defs[def];
        match &d.origin {
            Origin::Ts { path } => match self.ck.foreign_aliases.get(path) {
                Some(alias) if !self.alias_body => alias.clone(),
                _ if self.ck.type_imports.contains(&d.name) => d.name.clone(),
                _ => path.clone(),
            },
            _ => "any".to_string(),
        }
    }

    /// A struct of this file's TS text (`ts_copy`'s recursive function); else `any`.
    fn local_struct_type(&self, def: DefId) -> String {
        let d = &self.ck.defs[def];
        if d.origin == Origin::Local && d.generics.is_empty() { js_name(&d.name) } else { "any".to_string() }
    }

    /// Whether the struct `def` may be the TS value itself (`ts_passes`): a plain object at
    /// runtime, and not `Hashable`, whose key (`hashKey`) reads every field the object has; nor
    /// with a fixed `let`, which the TS value may lack or hold otherwise (the copy writes its
    /// literal); nor with a `@rest` field, whose copy spreads the TS object's other keys under its
    /// named fields.
    fn plain_struct(&self, def: DefId) -> bool {
        let d = &self.ck.defs[def];
        d.class.is_none()
            && !d.hashable
            && !self.ck.transparent.contains(&def)
            && d.fields().iter().all(|f| f.fixed().is_none() && !f.rest)
    }

    /// A TS value `value` (of `src`) as the Bloom struct `dst` of its declared fields alone, a copy;
    /// through optionals and lists (`ts_structs`). Each part that already is its struct
    /// (`ts_passes`) is the TS value's own, except within a `Hashable` struct, whose key reads
    /// every level; a recursive pair is copied by a named function (`$copy0`) that calls itself.
    fn ts_projection(&self, value: &str, src: &Ty, dst: &Ty, depth: usize) -> String {
        self.ts_copy(value, src, dst, depth, &mut Vec::new(), false)
    }

    /// `ts_projection`, with the struct pairs being copied (`open`) and whether each recurred;
    /// `deep`: within a `Hashable` struct, each level a copy.
    fn ts_copy(
        &self,
        value: &str,
        src: &Ty,
        dst: &Ty,
        depth: usize,
        open: &mut Vec<(DefId, DefId, bool)>,
        deep: bool,
    ) -> String {
        match (src, dst) {
            (Ty::Adt(s, _), Ty::Adt(d, _))
                if s != d
                    && matches!(self.ck.defs[*s].origin, Origin::Ts { .. })
                    && matches!(self.ck.defs[*d].kind, DefKind::Struct(_)) =>
            {
                if let Some(at) = open.iter().position(|(a, b, _)| a == s && b == d) {
                    open[at].2 = true;
                    return format!("$copy{at}({value})");
                }
                if !deep && self.ts_passes(src, dst, &mut Vec::new()) {
                    return value.to_string();
                }
                let deep = deep || self.ck.defs[*d].hashable;
                let fields = |this: &Self, value: &str, open: &mut Vec<(DefId, DefId, bool)>| {
                    let have = this.ck.defs[*s].fields();
                    let mut fields: Vec<String> = this.ck.defs[*d]
                        .fields()
                        .iter()
                        .filter(|f| !f.rest)
                        .map(|f| {
                            let read = member_path(value, &f.name);
                            let inner = match (f.fixed(), have.iter().find(|h| h.name == f.name)) {
                                // A fixed `let`: its literal, whatever the TS value holds.
                                (Some(text), _) => text.to_string(),
                                (None, Some(h)) => {
                                    let inner = this.ts_copy(&read, &h.ty, &f.ty, depth + 1, open, deep);
                                    // A TS `null` in an optional field is Bloom's `none`
                                    // (`undefined`), unless the field keeps it (`@jsNull`).
                                    if inner == read && h.nullable && !f.null && matches!(f.ty, Ty::Option(_))
                                    {
                                        format!("({read} ?? undefined)")
                                    } else {
                                        inner
                                    }
                                }
                                (None, None) => "undefined".to_string(),
                            };
                            format!("{}: {inner}", prop_key(&f.name))
                        })
                        .collect();
                    // A `@rest` struct keeps the TS object's other keys: they are its own.
                    if this.ck.defs[*d].fields().iter().any(|f| f.rest) {
                        fields.insert(0, format!("...{value}"));
                    }
                    format!("({{ {} }})", fields.join(", "))
                };
                open.push((*s, *d, false));
                let copy = fields(self, value, open);
                let recurred = open.last().is_some_and(|o| o.2);
                if !recurred {
                    open.pop();
                    return copy;
                }
                // Recursive: a named function of the value, made once and called on it.
                let at = open.len() - 1;
                let param = format!("$v{at}");
                open.last_mut().expect("pushed above").2 = false;
                let body = fields(self, &param, open);
                open.pop();
                let (from, to) = (self.ts_origin_type(*s), self.local_struct_type(*d));
                format!("(function $copy{at}({param}: {from}): {to} {{ return {body}; }})({value})")
            }
            // A TS value Bloom could not type, where a struct is expected: its declared fields by name
            // (TS checks each read).
            (Ty::Foreign(_) | Ty::Unknown, Ty::Adt(d, _))
                if matches!(self.ck.defs[*d].kind, DefKind::Struct(_)) =>
            {
                if !deep && self.ts_passes(src, dst, &mut Vec::new()) {
                    return value.to_string();
                }
                let deep = deep || self.ck.defs[*d].hashable;
                let mut fields: Vec<String> = self.ck.defs[*d]
                    .fields()
                    .iter()
                    .filter(|f| !f.rest)
                    .map(|f| {
                        let read = member_path(value, &f.name);
                        let inner = match f.fixed() {
                            // A fixed `let`: its literal, whatever the TS value holds.
                            Some(text) => text.to_string(),
                            None => {
                                self.ts_copy(&read, &Ty::Foreign("".into()), &f.ty, depth + 1, open, deep)
                            }
                        };
                        format!("{}: {inner}", prop_key(&f.name))
                    })
                    .collect();
                if self.ck.defs[*d].fields().iter().any(|f| f.rest) {
                    fields.insert(0, format!("...({value} as object)"));
                }
                format!("({{ {} }})", fields.join(", "))
            }
            (Ty::Option(a), Ty::Option(b)) => {
                let inner = self.ts_copy(value, a, b, depth, open, deep);
                if inner == value { inner } else { format!("({value} == null ? undefined : {inner})") }
            }
            // A TS value Bloom could not type may be absent: kept absent.
            (Ty::Foreign(_) | Ty::Unknown, Ty::Option(b)) => {
                let inner = self.ts_copy(value, src, b, depth, open, deep);
                if inner == value { inner } else { format!("({value} == null ? undefined : {inner})") }
            }
            (a, Ty::Option(b)) => self.ts_copy(value, a, b, depth, open, deep),
            (Ty::List(a), Ty::List(b)) => {
                let item = format!("$e{depth}");
                let inner = self.ts_copy(&item, a, b, depth + 1, open, deep);
                if inner == item { value.to_string() } else { format!("{value}.map(({item}) => {inner})") }
            }
            _ => value.to_string(),
        }
    }

    /// The class of a `[K: V]` (and of a `Set<K>`): a JS `Map`/`Set` for a key JS compares as
    /// Bloom does (an `Int`, a `Bool`, a fieldless enum's string, a TS value), else the runtime's
    /// `KeyedMap`/`KeyedSet`, which hashes the key by value (`hashKey`).
    fn keyed(&self, key: &Ty) -> bool {
        match key {
            Ty::Int | Ty::Bool | Ty::Str | Ty::Strings(_) | Ty::Foreign(_) => false,
            Ty::Adt(def, _) => !(self.ck.defs[*def].is_fieldless() || self.ck.defs[*def].class.is_some()),
            _ => true,
        }
    }

    fn map_class(&mut self, key: &Ty) -> &'static str {
        if self.keyed(key) {
            self.import_text("KeyedMap as $KeyedMap");
            "$KeyedMap"
        } else {
            "Map"
        }
    }

    fn set_class(&mut self, element: &Ty) -> &'static str {
        if self.keyed(element) {
            self.import_text("KeyedSet as $KeyedSet");
            "$KeyedSet"
        } else {
            "Set"
        }
    }

    /// Whether `place` is an owned class field (`crate::cow`): `self.cache`.
    fn owned_field(&self, place: &Expr) -> bool {
        let ExprKind::Field(object, name) = &place.kind else { return false };
        let ty = match (self.ck.types.get(&object.id), self.ck.names.get(&object.id)) {
            (Some(ty), _) => Some(ty),
            (None, Some(NameRes::Local(local))) => Some(&self.ck.locals[*local].ty),
            _ => None,
        };
        self.cow.owns_field(ty, &name.name)
    }

    /// A mutating member on `place`, an array or a record nothing else holds: changed in place,
    /// the member's result the expression's value.
    fn mutate_in_place(&mut self, recv: Recv, name: &'static str, place: Frag, args: Vec<Frag>) -> Frag {
        let method = |method: &str, place: Frag, args: Vec<Frag>| -> Frag {
            let mut out = place;
            out.s(&format!(".{method}")).f(Frag::join(args, ", ").wrap("(", ")"));
            out
        };
        match (recv, name) {
            (Recv::List, "append") => method("push", place, args),
            (Recv::List, "popLast") => method("pop", place, args),
            (Recv::List, "reverse") => method("reverse", place, args),
            (Recv::Dict | Recv::Set, "removeAll") => method("clear", place, args),
            (Recv::Set, "insert") => method("add", place, args).wrap("void ", ""),
            (Recv::Set, "remove" | "formUnion" | "formIntersection" | "subtract") => {
                let helper = match name {
                    "remove" => "setRemove",
                    "formUnion" => "setFormUnion",
                    "formIntersection" => "setFormIntersection",
                    _ => "setSubtract",
                };
                self.helpers.insert(helper);
                let mut values = vec![place];
                values.extend(args);
                let mut out = Frag::of(format!("${helper}("));
                out.f(Frag::join(values, ", ")).s(")");
                out
            }
            (Recv::Dict, "removeValue" | "updateValue") => {
                let helper = if name == "removeValue" { "mapRemove" } else { "mapUpdate" };
                self.helpers.insert(helper);
                let mut values = vec![place];
                values.extend(args);
                let mut out = Frag::of(format!("${helper}("));
                out.f(Frag::join(values, ", ")).s(")");
                out
            }
            (_, name) => {
                let helper = match (recv, name) {
                    (Recv::List, "appendContentsOf") => "appendAll",
                    (Recv::List, "insert") => "insertAt",
                    (_, "removeAll") => "removeAll",
                    (Recv::List, "removeAt") => "removeAt",
                    (Recv::List, "removeFirst") => "removeFirst",
                    (Recv::List, "removeLast") => "removeLast",
                    (Recv::List, "removeFirstN") => "removeFirstN",
                    (Recv::List, "removeLastN") => "removeLastN",
                    (Recv::List, "removeAllWhere") => "removeAllWhere",
                    (Recv::List, "swapAt") => "swapAt",
                    (Recv::List, "sort") => "sortNatural",
                    (Recv::List, "sortBy") => "sortBy",
                    (Recv::Map, "removeValue") => "removeValue",
                    _ => "updateValue",
                };
                self.helpers.insert(helper);
                let mut values = vec![place];
                values.extend(args);
                let mut out = Frag::of(format!("${helper}("));
                out.f(Frag::join(values, ", ")).s(")");
                out
            }
        }
    }

    /// An `Int` bit-operation tree as one BigInt expression: its operators BigInt's, each
    /// overflow operator wrapped to 64 bits, each other operand `BigInt(x)` (a literal `5n`).
    fn bit_tree(&mut self, expr: &Expr) -> Frag {
        let wrap = |inner: Frag| inner.wrap("BigInt.asIntN(64, ", ")");
        match &expr.kind {
            ExprKind::Paren(inner) => self.bit_tree(inner),
            ExprKind::Unary(UnaryOp::BitNot, inner) => {
                let mut out = Frag::of("(~");
                out.f(self.bit_tree(inner)).s(")");
                out
            }
            ExprKind::Binary(op, lhs, rhs) if bit_helper(*op).is_some() => {
                let left = self.bit_tree(lhs);
                // A shift's count: Swift's smart shift, through `$bshl`/`$bshr` unless it is a
                // literal in 0..<64.
                if matches!(op, BinaryOp::Shl | BinaryOp::Shr) {
                    if let ExprKind::Int(n) = rhs.kind
                        && (0..64).contains(&n)
                    {
                        let mut out = Frag::of("(");
                        out.f(left).s(&format!(" {} {n}n)", op.text()));
                        return if *op == BinaryOp::Shl { wrap(out) } else { out };
                    }
                    let helper = if *op == BinaryOp::Shl { "bshl" } else { "bshr" };
                    self.helpers.insert(helper);
                    let mut out = Frag::of(format!("${helper}("));
                    out.f(left).s(", ").f(self.expr(rhs)).s(")");
                    return out;
                }
                let right = self.bit_tree(rhs);
                let symbol = match op {
                    BinaryOp::WrapAdd => "+",
                    BinaryOp::WrapSub => "-",
                    BinaryOp::WrapMul => "*",
                    other => other.text(),
                };
                let mut out = Frag::of("(");
                out.f(left).s(&format!(" {symbol} ")).f(right).s(")");
                if matches!(op, BinaryOp::WrapAdd | BinaryOp::WrapSub | BinaryOp::WrapMul) {
                    wrap(out)
                } else {
                    out
                }
            }
            ExprKind::Int(n) => Frag::of(format!("{n}n")),
            _ => self.expr(expr).wrap("BigInt(", ")"),
        }
    }

    fn args(&mut self, call: &Call) -> Vec<Frag> {
        call.args.iter().map(|a| self.expr(&a.value)).collect()
    }

    /// `xs` when `expr` is `xs.enumerated()`.
    fn enumerated_list<'e>(&self, expr: &'e Expr) -> Option<&'e Expr> {
        let ExprKind::Call(call) = &expr.kind else { return None };
        if !matches!(
            self.ck.calls.get(&expr.id),
            Some(CallRes::Method { recv: Recv::List, name: "enumerated" })
        ) {
            return None;
        }
        match &call.callee.kind {
            ExprKind::Field(list, _) => Some(list),
            _ => None,
        }
    }

    /// A positional argument; `..xs` into a rest parameter is `...xs`.
    fn spread_arg(&mut self, arg: &Arg) -> Frag {
        let value = self.expr(&arg.value);
        if arg.spread { value.wrap("...", "") } else { value }
    }

    /// A Bloom call's argument values, in its parameters' order (`CallRes::Bloom`).
    /// A `.task`'s work given no cancellation takes the task's (`sleep(for:)`, `HTTPClient`'s
    /// calls): `Task.signal` in the slot of its `cancellation:` parameter.
    fn task_signal_arg(&mut self, expr: &Expr, rest: &[usize], values: &mut Vec<Frag>) {
        if let Some(&slot) = self.ck.implicit_signals.get(&expr.id)
            && let Some(signal) = self.signal.clone()
            && rest.is_empty()
        {
            while values.len() <= slot {
                values.push(Frag::of("undefined"));
            }
            values[slot] = Frag::of(signal);
        }
    }

    fn ordered_args(&mut self, call: &Call, order: &[Option<usize>], rest: &[usize]) -> Vec<Frag> {
        // A TS parameter typed `T | null` (no `undefined`), or a callback giving one: `none`
        // crosses as `null`.
        // A Bloom function type's `@jsNull` parameter (a TS callback handed in) takes `null` too.
        let slots: Vec<ParamTy> = match self.expr_ty(&call.callee) {
            Ty::Fn(f) if f.ts || f.params.iter().any(|p| p.null) => f.params.clone(),
            _ => Vec::new(),
        };
        let mut values: Vec<Frag> = order
            .iter()
            .enumerate()
            .map(|(slot_index, slot)| match slot {
                Some(i) if *i == call.args.len() => {
                    self.closure(call.trailing.as_ref().expect("a trailing closure"))
                }
                Some(i) => match slots.get(slot_index) {
                    Some(p) => self.ts_slot(&call.args[*i].value, p.null, &p.ty),
                    None => self.expr(&call.args[*i].value),
                },
                None => Frag::of("undefined"),
            })
            .collect();
        while rest.is_empty()
            && values.last().is_some_and(|v| v.text == "undefined")
            && order.last().is_some_and(Option::is_none)
        {
            values.pop();
            if values.len() < order.len() && order[values.len()].is_some() {
                break;
            }
        }
        if !rest.is_empty() {
            // The rest parameter's slot is the last; its arguments follow the others.
            values.truncate(order.len().saturating_sub(1));
            for &index in rest {
                values.push(self.spread_arg(&call.args[index]));
            }
        }
        values
    }

    /// `value` given for a TS slot: `null` where it is typed `T | null` (no `undefined`). A Bloom
    /// function given for a callback typed `=> T | null` (`FnTy.ret_null`) is wrapped so that
    /// its `none` crosses as `null`; a closure does that itself (`ClosureInfo.null_ret`).
    fn ts_slot(&mut self, value: &Expr, null: bool, slot: &Ty) -> Frag {
        if null {
            return self.null_for_none(value);
        }
        let callback_null = match slot {
            Ty::Fn(f) => f.ret_null,
            Ty::Option(inner) => matches!(&**inner, Ty::Fn(f) if f.ret_null),
            _ => false,
        };
        if callback_null
            && !matches!(value.kind, ExprKind::Closure(_))
            && let Some(Ty::Fn(given)) = self.ck.types.get(&value.id)
            && !given.ts
            && !given.is_async
            && matches!(given.ret, Ty::Option(_))
        {
            let f = self.expr(value);
            return f.wrap("((...$a) => (", ")(...$a) ?? null)");
        }
        self.expr(value)
    }

    /// `value` where TS takes `T | null` and no `undefined`: `none` is `null`, an optional
    /// `x ?? null`.
    fn null_for_none(&mut self, value: &Expr) -> Frag {
        if matches!(value.kind, ExprKind::None) {
            return Frag::at(value.span, "null");
        }
        let out = self.expr(value);
        match self.ck.types.get(&value.id) {
            // An absent view or element already crosses as `null` where a result is
            // (`result_position`).
            Some(Ty::Option(inner))
                if (matches!(**inner, Ty::View(_)) || crate::check::is_element(inner))
                    && self.result_position =>
            {
                out
            }
            Some(Ty::Option(_)) if is_simple_operand(&out.text) => out.wrap("(", " ?? null)"),
            Some(Ty::Option(_)) => out.wrap("((", ") ?? null)"),
            _ => out,
        }
    }

    fn call(&mut self, expr: &Expr, call: &Call) -> Frag {
        // `add(2)`, `outer.inner(2)`: a value called through its type's `callAsFunction` is the
        // call of that member, its receiver the value (`outer.inner`, not `outer`), written so
        // before its places are collected, so each is written back once.
        if self.ck.callable_calls.contains(&expr.id) && call.callee.id != crate::check::CALLABLE_CALLEE {
            let call = crate::check::callable_call(call);
            return self.call(expr, &call);
        }
        let inout_args: Vec<&Expr> = match self.ck.calls.get(&expr.id) {
            // In the parameters' order, which `inout_result` gives them back in.
            Some(CallRes::Bloom { order, .. } | CallRes::Extension { order, .. }) => order
                .iter()
                .filter_map(|slot| slot.and_then(|i| call.args.get(i)))
                .map(|a| &a.value)
                .filter(|v| self.ck.inouts.contains_key(&v.id))
                .collect(),
            _ => call.args.iter().map(|a| &a.value).filter(|v| self.ck.inouts.contains_key(&v.id)).collect(),
        };
        // Each place written back, in the parameters' order: a `mutating func`'s receiver (its
        // `inout self`) first, then each `&arg`; whether a `[String: V]` comes back as a `Map`.
        let mut places: Vec<(Expr, AssignRes, bool)> = Vec::new();
        if let Some(res) = self.ck.mutating_receivers.get(&expr.id).cloned()
            && let ExprKind::Field(object, _) | ExprKind::OptField(object, _) = &call.callee.kind
        {
            places.push(((**object).clone(), res, false));
        }
        for arg in &inout_args {
            let ExprKind::InOut(place) = &arg.kind else { continue };
            let bridged = self.ck.dict_bridges.contains_key(&arg.id);
            places.push(((**place).clone(), self.ck.inouts[&arg.id].clone(), bridged));
        }
        if places.is_empty() {
            return self.call_inner(expr, call);
        }
        // `f(&xs)`: the call, then each place written back from what it gives.
        let value = self.call_inner(expr, call);
        let temp = self.temp();
        let mut line = Frag::at(expr.span, format!("const {temp} = "));
        line.f(value).s(";");
        self.push_stmt(line);
        let unit = matches!(self.ck.types.get(&expr.id), Some(Ty::Unit) | None);
        let single = unit && places.len() == 1;
        for (k, (place, res, bridged)) in places.into_iter().enumerate() {
            let mut back =
                if single { temp.clone() } else { format!("{temp}[{}]", if unit { k } else { k + 1 }) };
            // A `[String: V]` passed to a generic `[K: V]` as a `Map` comes back as one.
            if bridged {
                back = format!("Object.fromEntries({back})");
            }
            let target = AssignStmt {
                target: place.clone(),
                op: AssignOp::Set,
                value: Expr { id: ExprId(u32::MAX), kind: ExprKind::Error, span: place.span },
                span: place.span,
            };
            self.assign_override = Some((res, Frag::of(back)));
            self.assign(&target, expr.span);
        }
        Frag::of(if unit { "undefined".to_string() } else { format!("{temp}[0]") })
    }

    fn call_inner(&mut self, expr: &Expr, call: &Call) -> Frag {
        if self.in_dom_view()
            && let Some(out) = self.dom_call(expr, call)
        {
            return out;
        }
        if self.ck.unique_ids.contains(&expr.id) {
            self.import_name("react", "useId");
            return Frag::at(expr.span, "useId()");
        }
        if self.hoistable(expr) {
            return self.hoist(expr);
        }
        let open = if call.optional { "?.(" } else { "(" };
        let Some(res) = self.ck.calls.get(&expr.id).cloned() else {
            let callee = self.operand(&call.callee);
            let mut out = callee;
            out.f(Frag::join(self.args(call), ", ").wrap(open, ")"));
            return out;
        };
        match res {
            CallRes::Mutating { recv, name } => self.mutating(expr, call, recv, name),
            // `Array(repeating: v, count: n)`: `v` once, in each of `n` slots.
            CallRes::ArrayRepeating => {
                let element = match self.ck.types.get(&expr.id).cloned() {
                    Some(Ty::List(item)) => self.ts_type(&item),
                    _ => "unknown".to_string(),
                };
                let value = self.expr(&call.args[0].value);
                let count = self.expr(&call.args[1].value);
                let mut out = Frag::of(format!("new Array<{element}>("));
                out.f(count).s(").fill(").f(value).s(")");
                out
            }
            CallRes::New(def) => Frag::of(format!("new {}()", self.ck.defs[def].name)),
            // `Deferred { X(…) } placeholder: { … }`: React's `Suspense`, its fallback the
            // placeholder (`null` without one), its children the content.
            // `Deferred(after: p)`: the runtime's `DeferredAfter`, a `Suspense` that also waits for
            // `p`, started once per mount (`after` is called in a state initialiser).
            CallRes::Deferred => {
                self.import_name(LANGUAGE, "Embed");
                let after = call.args.iter().find(|a| a.label.as_ref().is_some_and(|l| l.name == "after"));
                if after.is_some() {
                    self.import_name(LANGUAGE, "DeferredAfter");
                } else {
                    self.import_name("react", "Suspense");
                }
                self.import_name("react/jsx-runtime", "jsx as $jsx");
                let was_static = std::mem::replace(&mut self.in_static, false);
                let after = after.map(|a| self.expr(&a.value));
                let rendered = |this: &mut Self, closure: &Closure| {
                    let children = this.children(&closure.body);
                    let one = if children.len() == 1 {
                        children[0].clone()
                    } else {
                        Frag::join(children, ", ").wrap("[", "]")
                    };
                    one.wrap("$render(", ")")
                };
                let placeholder = call.args.iter().find_map(|a| match &a.value.kind {
                    ExprKind::Closure(c) if a.label.as_ref().is_some_and(|l| l.name == "placeholder") => {
                        Some(c)
                    }
                    _ => None,
                });
                let fallback = match placeholder {
                    Some(c) => rendered(self, c),
                    None => Frag::of("null"),
                };
                let content = match &call.trailing {
                    Some(c) => rendered(self, c),
                    None => Frag::of("null"),
                };
                self.in_static = was_static;
                let mut out = Frag::at(call.callee.span, "Embed(($render) => $jsx(");
                match after {
                    Some(after) => {
                        out.s("DeferredAfter, { after: () => ").f(after).s(", fallback: ");
                    }
                    None => {
                        out.s("Suspense, { fallback: ");
                    }
                }
                out.f(fallback).s(", children: ").f(content).s(" }))");
                out
            }
            // `preload(X)`: the lazy view's loader, started (`lazyView`'s, memoised).
            CallRes::Preload => {
                self.import_name(LANGUAGE, "preload");
                let mut out = Frag::at(call.callee.span, "preload(");
                if let Some(arg) = call.args.first() {
                    out.f(self.expr(&arg.value));
                }
                out.s(")");
                out
            }
            CallRes::Spawn => {
                let closure = call.trailing.as_deref().expect("`Task { … }`'s closure");
                let saved = std::mem::replace(&mut self.conditional, 0);
                self.live_depth += 1;
                let body = self.block_body(&closure.body, Tail::Discard, None);
                self.live_depth -= 1;
                self.conditional = saved;
                body.wrap("void (async () => ", ")()")
            }
            CallRes::Witness { witness, member: name, order, rest } => {
                let (ExprKind::Field(object, _) | ExprKind::OptField(object, _)) = &call.callee.kind else {
                    unreachable!("a witness call is a member call")
                };
                // `x?.m(…)`: `x` is read once, and the call runs only when it is not `none`.
                let guard = self.receiver_guard(call);
                let (receiver, witness) = match witness {
                    Some(w) => (guard.clone().map_or_else(|| self.expr(object), Frag::of), w),
                    None => {
                        let value = guard.clone().unwrap_or_else(|| self.path_or_temp(object));
                        (Frag::of(format!("{value}.self")), format!("{value}.w"))
                    }
                };
                let mut values = vec![receiver];
                values.extend(self.ordered_args(call, &order, &rest));
                let mut out = Frag::of(member_path(&witness, &name));
                out.f(Frag::join(values, ", ").wrap("(", ")"));
                self.guarded_call(expr, guard, out)
            }
            // A value called through its `callAsFunction` the checker did not mark (`call`
            // normalizes the ones it did): the call of that member.
            CallRes::Extension { .. }
                if !matches!(call.callee.kind, ExprKind::Field(..) | ExprKind::OptField(..)) =>
            {
                let call = crate::check::callable_call(call);
                self.call_inner(expr, &call)
            }
            CallRes::Extension { func, order, rest } => {
                let (ExprKind::Field(object, _) | ExprKind::OptField(object, _)) = &call.callee.kind else {
                    unreachable!("an extension call is a member call")
                };
                // `x?.m(…)`: an extension is a function of `x`, so `x` is read once, and the
                // call (its arguments too, as `?.` would) runs only when it is not `none`.
                let guard = self.receiver_guard(call);
                // An `any P` given to a protocol extension's member: its value and its witness.
                let opened = self.ck.opened.contains(&object.id);
                let receiver = match &guard {
                    Some(name) if opened => {
                        self.opened_receiver = Some(name.clone());
                        Frag::of(format!("{name}.self"))
                    }
                    Some(name) => Frag::of(name.clone()),
                    None if opened => {
                        let r = self.path_or_temp(object);
                        self.opened_receiver = Some(r.clone());
                        Frag::of(format!("{r}.self"))
                    }
                    None => self.expr(object),
                };
                let mut values = self.ordered_args(call, &order, &rest);
                self.task_signal_arg(expr, &rest, &mut values);
                self.push_witnesses(expr, &order, &rest, &mut values);
                self.opened_receiver = None;
                values.insert(0, receiver);
                let mut out = Frag::of(js_name(&func));
                out.f(Frag::join(values, ", ").wrap("(", ")"));
                self.guarded_call(expr, guard, out)
            }
            CallRes::Bloom { order, rest } if matches!(self.expr_ty(&call.callee), Ty::Fn(ref f) if f.options) =>
            {
                // `@jsOptions`: the given arguments as one object, by their labels.
                let Ty::Fn(fn_ty) = self.expr_ty(&call.callee) else { unreachable!("checked") };
                let mut entries = Vec::new();
                for (slot, param) in order.iter().zip(&fn_ty.params) {
                    let Some(i) = slot else { continue };
                    let value = if *i == call.args.len() {
                        self.closure(call.trailing.as_ref().expect("a trailing closure"))
                    } else {
                        self.expr(&call.args[*i].value)
                    };
                    let mut entry = Frag::of(format!("{}: ", prop_key(param.name.as_deref().unwrap_or("_"))));
                    entry.f(value);
                    entries.push(entry);
                }
                let mut values = vec![Frag::join(entries, ", ").wrap("{ ", " }")];
                if values[0].text == "{  }" {
                    values[0] = Frag::of("{}");
                }
                self.push_witnesses(expr, &order, &rest, &mut values);
                let mut out = self.operand(&call.callee);
                out.f(Frag::join(values, ", ").wrap(open, ")"));
                out
            }
            CallRes::Bloom { order, rest } => {
                let mut values = self.ordered_args(call, &order, &rest);
                self.task_signal_arg(expr, &rest, &mut values);
                self.push_witnesses(expr, &order, &rest, &mut values);
                let mut out = self.operand(&call.callee);
                out.f(Frag::join(values, ", ").wrap(open, ")"));
                out
            }
            CallRes::Ts => {
                // A TS parameter typed `T | null` (no `undefined`), or a callback giving one:
                // `none` crosses as `null`.
                let slots: Vec<ParamTy> = match self.expr_ty(&call.callee) {
                    Ty::Fn(f) => f.params.clone(),
                    _ => Vec::new(),
                };
                let mut values: Vec<Frag> = call
                    .args
                    .iter()
                    .filter(|a| a.label.is_none())
                    .enumerate()
                    .map(|(i, a)| match slots.get(i) {
                        Some(p) if !a.spread && !p.rest => self.ts_slot(&a.value, p.null, &p.ty),
                        _ => self.spread_arg(a),
                    })
                    .collect();
                let named: Vec<Frag> = call
                    .args
                    .iter()
                    .filter_map(|a| a.label.as_ref().map(|l| (l, a)))
                    .map(|(label, a)| {
                        let mut entry = Frag::of(format!("{}: ", prop_key(&label.name)));
                        entry.f(self.expr(&a.value));
                        entry
                    })
                    .collect();
                if !named.is_empty() {
                    values.push(Frag::join(named, ", ").wrap("{ ", " }"));
                }
                if let Some(trailing) = &call.trailing {
                    values.push(self.closure(trailing));
                }
                let mut out = self.operand(&call.callee);
                if matches!(self.ck.names.get(&call.callee.id), Some(NameRes::Local(l)) if self.ck.constructors.contains(l))
                {
                    out = out.wrap("new ", "");
                }
                out.f(Frag::join(values, ", ").wrap(open, ")"));
                out
            }
            CallRes::Collection(ty) => {
                let types = match &ty {
                    Ty::JsMap(k, v) => format!("Map<{}, {}>", self.ts_type(k), self.ts_type(v)),
                    Ty::Set(t) => {
                        let class = self.set_class(t);
                        format!("{class}<{}>", self.ts_type(t))
                    }
                    _ => "Map".into(),
                };
                let mut out = Frag::at(call.callee.span, format!("new {types}("));
                if let Some(arg) = call.args.first() {
                    out.f(self.expr(&arg.value));
                }
                out.s(")");
                out
            }
            CallRes::Struct(def) => self.construct(call, def, false, false),
            CallRes::Partial(def) => self.construct(call, def, true, false),
            CallRes::Keyed { partial } => {
                let mut out = Frag::of("{ ");
                if !partial {
                    let ExprKind::Field(object, _) = &call.callee.kind else { unreachable!() };
                    out.s("...").f(self.operand(object)).s(", ");
                }
                // A one-field key path's name (`Extract`: TS's `$KeyPath` admits a nested one's
                // names too).
                let key = self.expr(&call.args[0].value);
                let cast = format!(" as Extract<typeof {}, string>", key.text);
                out.s("[");
                if is_ident(&key.text) {
                    out.f(key).s(&cast);
                } else {
                    out.f(key);
                }
                out.s("]: ").f(self.expr(&call.args[1].value)).s(" }");
                out
            }
            CallRes::With(def) => {
                let ExprKind::Field(object, _) = &call.callee.kind else { unreachable!() };
                // A `@Transparent` struct's `with(raw: v)`: `v` (it is its one field).
                if self.ck.transparent.contains(&def) {
                    return match call.args.iter().rev().find(|a| a.label.is_some()) {
                        Some(arg) => self.expr(&arg.value),
                        None => self.expr(object),
                    };
                }
                let mut out = Frag::of("{ ...");
                out.f(self.operand(object));
                let owner = self.ck.types.get(&object.id).cloned().unwrap_or(Ty::Unknown);
                for arg in &call.args {
                    if let Some(label) = &arg.label {
                        let value = self.expr(&arg.value);
                        let fresh = matches!(arg.value.kind, ExprKind::List(_) | ExprKind::None);
                        let to = if fresh { None } else { self.mutable_cast(&owner, &label.name) };
                        out.s(&format!(", {}: ", prop_key(&label.name))).f(cast(value, to.as_deref()));
                    }
                }
                out.s(" }");
                out
            }
            CallRes::EnumCase(def, index) => {
                let variant = self.ck.defs[def].variants()[index].clone();
                let tag = prop_key(&self.enum_tag(def));
                // `@discriminator`: the struct's fields, then the tag (`{ ...media, type: "image" }`).
                if self.ck.flat_enums.contains(&def)
                    && let [arg] = call.args.as_slice()
                    && call.trailing.is_none()
                {
                    let mut out = Frag::of("{ ...");
                    out.f(self.operand(&arg.value));
                    out.s(&format!(", {tag}: {} as const }}", string_literal(&variant.name)));
                    return out;
                }
                let mut out = Frag::of(format!("{{ {tag}: {} as const", string_literal(&variant.name)));
                for (position, arg) in call.args.iter().enumerate() {
                    let slot = match &arg.label {
                        Some(label) => variant
                            .payload
                            .iter()
                            .position(|(n, _)| n.as_deref() == Some(label.name.as_str()))
                            .unwrap_or(position),
                        None => position,
                    };
                    out.s(&format!(", {}: ", prop_key(&variant.key(slot)))).f(self.expr(&arg.value));
                }
                if let Some(trailing) = &call.trailing {
                    out.s(&format!(", {}: ", prop_key(&variant.key(call.args.len()))))
                        .f(self.closure(trailing));
                }
                out.s(" }");
                out
            }
            CallRes::Node(ctor) => {
                self.import_name(bloom_language_compiler::entries::module_of(ctor), ctor);
                // A list given where the node takes its rest (`Text(runs)`, `RawText(parts)`):
                // its items are the children, spread as TS's `Text(...runs)` was. A list as one
                // child draws nothing.
                let signature = crate::ui::signature(ctor);
                let rest_at = signature.iter().position(|p| p.starts_with("..."));
                let mut values: Vec<Frag> = Vec::new();
                // `VirtualList(posts.enumerated()) { i, post in … }`: the list itself; the row
                // reads the index from FlashList's `{ item, index }`.
                let row = call.trailing.as_ref().and_then(|t| self.ck.row_closures.get(&t.span).copied());
                for (index, arg) in call.args.iter().enumerate() {
                    // Navigation's named Tab describes its destination. Compile its glyph to a
                    // direct import and reuse the standard BottomBar's Tab node on adopted hosts.
                    if ctor == "BottomBar"
                        && let Some((title, route, glyph, span)) = bottom_tab(&arg.value)
                    {
                        self.import_name(icon_module(&glyph), &glyph);
                        self.import_name(LANGUAGE, "Tab as $barTab");
                        let mut tab = Frag::at(span, "$barTab(");
                        tab.f(self.expr(title)).s(", ").s(&glyph).s(").id(").f(self.expr(route)).s(")");
                        if let Some(filled) = crate::bloomui::selected_tab_glyph(&glyph) {
                            self.import_name(icon_module(&filled), &filled);
                            tab.s(".activeIcon(").s(&filled).s(")");
                        }
                        values.push(tab);
                        continue;
                    }
                    if row == Some(true)
                        && let ExprKind::Call(inner) = &arg.value.kind
                        && let ExprKind::Field(list, _) = &inner.callee.kind
                    {
                        values.push(self.node_arg(list));
                        continue;
                    }
                    // `VirtualList(people, renderRow)`: called with the row's item.
                    if self.ck.row_values.contains(&arg.value.id) {
                        let mut value = Frag::of("({ item }) => (");
                        value.f(self.expr(&arg.value)).s(")(item)");
                        values.push(value.wrap("(", ")"));
                        continue;
                    }
                    let value = self.node_arg(&arg.value);
                    let spread = arg.label.is_none()
                        && rest_at.is_some_and(|at| index >= at)
                        && matches!(self.expr_ty(&arg.value), Ty::List(_));
                    values.push(if spread { value.wrap("...", "") } else { value });
                }
                if let Some(trailing) = &call.trailing
                    && row.is_some()
                {
                    values.push(self.closure(trailing));
                } else if let Some(trailing) = &call.trailing {
                    // A trailing `for` fills a rest parameter as its parent's own children.
                    let rest = crate::ui::signature(ctor).last().is_some_and(|p| p.starts_with("..."));
                    let runs = matches!(ctor, "Text" | "RawText");
                    values.extend(self.children_spreading(&trailing.body, rest, runs));
                }
                let mut out = Frag::at(call.callee.span, ctor);
                out.f(Frag::join(values, ", ").wrap("(", ")"));
                out
            }
            // `view.modifier(Gate(…))`, a `struct Gate: ViewModifier`: `Gate({ … })(view)`, or the
            // result a stateful one was given at the top of the view, `$mod0(view)`.
            CallRes::Modifier { .. } if self.ck.view_modifiers.contains_key(&expr.id) => {
                let ExprKind::Field(receiver, _) = &call.callee.kind else { unreachable!() };
                let receiver = self.expr(receiver);
                let mut out = match self.modifier_names.get(&expr.id) {
                    Some(name) => Frag::of(name.clone()),
                    None => self.expr(&call.args[0].value),
                };
                out.f(receiver.wrap("(", ")"));
                out
            }
            CallRes::Modifier { object } => {
                let ExprKind::Field(receiver, name) = &call.callee.kind else { unreachable!() };
                self.modifier_family(&name.name);
                let receiver = self.operand(receiver);
                let mut values: Vec<Frag> =
                    call.args.iter().filter(|a| a.label.is_none()).map(|a| self.node_arg(&a.value)).collect();
                if object {
                    let entries: Vec<Frag> = call
                        .args
                        .iter()
                        .filter_map(|a| a.label.as_ref().map(|l| (l, a)))
                        .map(|(label, a)| {
                            let mut entry = Frag::of(format!("{}: ", prop_key(&label.name)));
                            entry.f(self.expr(&a.value));
                            entry
                        })
                        .collect();
                    values.push(Frag::join(entries, ", ").wrap("{ ", " }"));
                }
                if let Some(trailing) = &call.trailing {
                    // A builder of a parameter (`.bottomToolbar { collapsed in … }`) is a function of it.
                    if self.ck.closures.get(&trailing.span).is_some_and(|c| c.builder && c.params.is_empty())
                    {
                        values.extend(self.children(&trailing.body));
                    } else {
                        values.push(self.closure(trailing));
                    }
                }
                let mut out = receiver;
                out.s(".").mark(name.span).s(&name.name).f(Frag::join(values, ", ").wrap("(", ")"));
                out
            }
            // A task or an `.onChange` runs in an effect of its view: the chain is its receiver.
            CallRes::Task | CallRes::OnChange(_) => {
                let ExprKind::Field(receiver, _) = &call.callee.kind else { unreachable!() };
                self.expr(receiver)
            }
            CallRes::View { params, trailing, witnesses } => {
                let mut order = self.view_order(call, &params, trailing.as_deref());
                // A generic view's protocol bounds: their witnesses, as props.
                let values = self.ck.witness_args.get(&expr.id).cloned().unwrap_or_default();
                for (name, value) in witnesses.iter().zip(values) {
                    let text = match value {
                        Some(w) => self.witness_value(&w),
                        None => "undefined".into(),
                    };
                    order.push((name.clone(), Frag::of(text)));
                }
                let entries: Vec<Frag> = order
                    .into_iter()
                    .map(|(name, arg)| {
                        let mut entry = Frag::of(if name.is_empty() {
                            "...".to_string()
                        } else {
                            format!("{}: ", prop_key(&name))
                        });
                        entry.f(arg);
                        entry
                    })
                    .collect();
                // A `Screen` (a React component, its hooks the router's): `Embed($jsx(Loading, {}))`,
                // an element mounted where it is drawn, never a call run where it is built (at
                // module load, when a static node is hoisted).
                // A lazy view (`import lazy`): its component (`lazyView`), mounted as an element.
                if let ExprKind::Name(name) = &call.callee.kind
                    && self.lazy_callee(&call.callee)
                {
                    self.import_name(LANGUAGE, "Embed");
                    self.import_name("react/jsx-runtime", "jsx as $jsx");
                    self.type_imports.entry("react".into()).or_default().insert("ComponentProps".into());
                    let props = if entries.is_empty() {
                        Frag::of("{}")
                    } else {
                        Frag::join(entries, ", ").wrap("{ ", " }")
                    };
                    let component = js_name(name);
                    let mut out = Frag::of(format!("Embed($jsx({component}, "));
                    out.f(props).s(&format!(" satisfies ComponentProps<typeof {component}>))"));
                    return out;
                }
                if let ExprKind::Name(name) = &call.callee.kind
                    && self.screens.contains(name.as_str())
                {
                    self.import_name(LANGUAGE, "Embed");
                    self.import_name("react/jsx-runtime", "jsx as $jsx");
                    let props = if entries.is_empty() {
                        Frag::of("{}")
                    } else {
                        Frag::join(entries, ", ").wrap("{ ", " }")
                    };
                    let mut out = Frag::of(format!("Embed($jsx({}, ", js_name(name)));
                    out.f(props).s("))");
                    return out;
                }
                let mut out = self.operand(&call.callee);
                if entries.is_empty() {
                    out.s("()");
                } else {
                    out.f(Frag::join(entries, ", ").wrap("({ ", " })"));
                }
                out
            }
            CallRes::Component => {
                self.import_name(LANGUAGE, "Embed");
                // TS components all the way down: one `Embed` of the TS element, with no render
                // function and no `Embed` per child.
                if call.trailing.as_ref().is_some_and(|t| !self.ck.text_children.contains(&t.span))
                    && self.ts_tree(expr)
                {
                    return self.ts_element(expr).wrap("Embed(", ")");
                }
                self.import_name("react/jsx-runtime", "jsx as $jsx");
                self.type_imports.entry("react".into()).or_default().insert("ComponentProps".into());
                let component = self.expr(&call.callee);
                // The children are built inside the render function, so a static one is hoisted on
                // its own even when the whole component is (the embedded pass would hoist it out).
                let mut props = self.component_props(call);
                let was_static = std::mem::replace(&mut self.in_static, false);
                let children = call
                    .trailing
                    .as_ref()
                    .filter(|t| !self.ck.text_children.contains(&t.span))
                    .map(|t| self.children(&t.body));
                self.in_static = was_static;
                if let Some(children) = &children {
                    let rendered = if children.len() == 1 {
                        children[0].clone()
                    } else {
                        Frag::join(children.clone(), ", ").wrap("[", "]")
                    };
                    // `children`, or the one node prop the component declares in their place.
                    let slot = call
                        .trailing
                        .as_ref()
                        .and_then(|t| self.ck.component_slots.get(&t.span))
                        .map_or("children", String::as_str);
                    props.push(rendered.wrap(&format!("{}: $render(", prop_key(slot)), ")"));
                }
                let object =
                    if props.is_empty() { Frag::of("{}") } else { Frag::join(props, ", ").wrap("{ ", " }") };
                let mut element = Frag::of("$jsx(");
                element
                    .f(component.clone())
                    .s(", ")
                    .f(object)
                    .s(" satisfies ComponentProps<typeof ")
                    .f(component)
                    .s(">)");
                if children.is_some() {
                    element.wrap("Embed(($render) => ", ")")
                } else {
                    element.wrap("Embed(", ")")
                }
            }
            CallRes::Method { recv, name } => self.method(expr, call, recv, name),
            // `Redirect(to: href)`: the language router's `<Redirect href>` (expo-router's, a deck
            // panel's own on the web), under a name no import of the file's takes.
            CallRes::Redirect => {
                self.import_name(LANGUAGE, "Embed");
                self.import_name("react/jsx-runtime", "jsx as $jsx");
                self.import_name(ROUTER, "Redirect as $Redirect");
                let href = call.args.first().map_or(Frag::of("\"/\""), |a| self.expr(&a.value));
                let mut out = Frag::at(call.callee.span, "Embed($jsx($Redirect, { href: ");
                out.f(href).s(" }))");
                out
            }
            // `push(href: "/post/42")`, `replace(href:)`: the language router's moves, under names
            // no import of the file's takes.
            CallRes::NavigateHref { replace } => {
                let move_name = if replace { "replace" } else { "push" };
                if self.options.renderer == crate::Renderer::Dom {
                    return self.dom_unsupported(
                        call.callee.span,
                        format!("`{move_name}(href:)` (the router's move)"),
                    );
                }
                self.import_name(ROUTER, &format!("{move_name} as ${move_name}"));
                let href = call.args.first().map_or(Frag::of("\"/\""), |a| self.expr(&a.value));
                let mut out = Frag::at(call.callee.span, format!("${move_name}("));
                out.f(href).s(")");
                out
            }
            CallRes::Ok | CallRes::Err => {
                self.uses_result = true;
                let value = call.args.first().map_or(Frag::of("undefined"), |a| self.expr(&a.value));
                let mut out = Frag::of(if res == CallRes::Ok {
                    "{ ok: true as const, value: "
                } else {
                    "{ ok: false as const, error: "
                });
                out.f(value).s(" }");
                out
            }
            CallRes::ToastKind(kind) => {
                // As written: Bloom's member (`toast.error(m)`), its options an object only when
                // some are named (an app's mocks of each spelling see the call they expect).
                // On the DOM it is the runtime's own (`toast.ts`): a region of the page's, never React's toaster.
                let toast = if self.options.renderer == crate::Renderer::Dom {
                    self.dom_import("$toast");
                    "$toast"
                } else {
                    self.import_name(LANGUAGE, "toast");
                    "toast"
                };
                let mut values: Vec<Frag> =
                    call.args.iter().filter(|a| a.label.is_none()).map(|a| self.expr(&a.value)).collect();
                let named: Vec<Frag> = call
                    .args
                    .iter()
                    .filter_map(|a| a.label.as_ref().map(|l| (l, a)))
                    .map(|(label, a)| {
                        let mut entry = Frag::of(format!("{}: ", prop_key(&label.name)));
                        entry.f(self.expr(&a.value));
                        entry
                    })
                    .collect();
                if !named.is_empty() {
                    values.push(Frag::join(named, ", ").wrap("{ ", " }"));
                }
                let mut out = Frag::at(call.callee.span, format!("{toast}.{kind}"));
                out.f(Frag::join(values, ", ").wrap("(", ")"));
                out
            }
            // `Slot()`: the language router's `<Slot />` (expo-router's, a deck panel's own on the
            // web), under a name no import of the file's takes.
            CallRes::Slot => {
                self.import_name(LANGUAGE, "Embed");
                self.import_name("react/jsx-runtime", "jsx as $jsx");
                self.import_name(ROUTER, "Slot as $Slot");
                Frag::at(call.callee.span, "Embed($jsx($Slot, {}))")
            }
            CallRes::Toast | CallRes::Navigate => {
                // On the DOM, a place to go is a document's: the runtime's `$navigate`, never the
                // React router (the page is the only one the DOM draws).
                let name = if res == CallRes::Navigate && self.options.renderer == crate::Renderer::Dom {
                    self.dom_import("$navigate");
                    "$navigate"
                } else if res == CallRes::Toast && self.options.renderer == crate::Renderer::Dom {
                    // A toast is the runtime's own on the DOM (`toast.ts`).
                    self.dom_import("$toast");
                    "$toast"
                } else {
                    let (module, name) =
                        if res == CallRes::Toast { (LANGUAGE, "toast") } else { (ROUTER, "navigate") };
                    self.import_name(module, name);
                    name
                };
                let mut values: Vec<Frag> =
                    call.args.iter().filter(|a| a.label.is_none()).map(|a| self.expr(&a.value)).collect();
                // `navigate(…, replace: true)`: an option, not a route parameter.
                let is_replace = |a: &&crate::ast::Arg| {
                    res == CallRes::Navigate && a.label.as_ref().is_some_and(|l| l.name == "replace")
                };
                let named: Vec<Frag> = call
                    .args
                    .iter()
                    .filter(|a| !is_replace(a))
                    .filter_map(|a| a.label.as_ref().map(|l| (l, a)))
                    .map(|(label, a)| {
                        let mut entry = Frag::of(format!("{}: ", prop_key(&label.name)));
                        entry.f(self.expr(&a.value));
                        entry
                    })
                    .collect();
                let replace = call.args.iter().find(is_replace);
                if !named.is_empty() {
                    values.push(Frag::join(named, ", ").wrap("{ ", " }"));
                } else if replace.is_some() {
                    values.push(Frag::of("undefined"));
                }
                if let Some(replace) = replace {
                    let mut option = Frag::of("{ replace: ");
                    option.f(self.expr(&replace.value)).s(" }");
                    values.push(option);
                }
                // In a view: through the view's router (`useNavigator()`), its 4th argument.
                if res == CallRes::Navigate && self.view_router {
                    while values.len() < 3 {
                        values.push(Frag::of("undefined"));
                    }
                    values.push(Frag::of(ROUTER_VAR));
                }
                let mut out = Frag::at(call.callee.span, name);
                if name == "$navigate" {
                    // Read when it is pressed: a place built from state goes where the state is then.
                    out.f(Frag::join(values, ", ").wrap("(() => [", "] as const)"));
                } else {
                    out.f(Frag::join(values, ", ").wrap("(", ")"));
                }
                out
            }
            CallRes::Binding if self.in_dom_view() => {
                let values: Vec<Frag> = call.args.iter().map(|a| self.dom_placed(&a.value)).collect();
                Frag::join(values, ", ").wrap("[", "] as const")
            }
            CallRes::Binding => {
                let values = self.args(call);
                Frag::join(values, ", ").wrap("[", "] as const")
            }
            CallRes::Math(name) => {
                let values: Vec<Frag> = call.args.iter().map(|a| self.spread_arg(a)).collect();
                let mut out = Frag::at(call.callee.span, format!("Math.{name}"));
                out.f(Frag::join(values, ", ").wrap("(", ")"));
                out
            }
            CallRes::EnvironmentKey => {
                // A DOM build has no React: its keys are the DOM runtime's (read by name, so a
                // key either runtime made is the same key).
                if self.options.renderer == crate::Renderer::Dom {
                    self.dom_import("defineEnvironment");
                } else {
                    self.import_name(LANGUAGE, "defineEnvironment");
                }
                let name = call.args.iter().find(|a| a.label.is_none()).map(|a| self.expr(&a.value));
                let value = call
                    .args
                    .iter()
                    .find(|a| a.label.as_ref().is_some_and(|l| l.name == "default"))
                    .map(|a| self.expr(&a.value));
                let mut out = Frag::of("defineEnvironment(");
                out.f(name.unwrap_or_default()).s(", ").f(value.unwrap_or_default()).s(")");
                // Typed by its default as Bloom typed it (`defineEnvironment` widens a literal union).
                let ty = match self.ck.types.get(&expr.id) {
                    Some(Ty::Foreign(text)) => text.to_string(),
                    _ => String::new(),
                };
                if !ty.is_empty() && !ty.ends_with("<unknown>") {
                    out = out.wrap("(", &format!(" as {ty})"));
                }
                out
            }
            // `Array(0..<n)` is the range's array (`elements_of`); a list or a set is copied.
            CallRes::ArrayOf => {
                let arg = &call.args[0].value;
                if self.ck.elements_of.contains_key(&arg.id) {
                    self.expr(arg)
                } else {
                    self.expr(arg).wrap("[...", "]")
                }
            }
            CallRes::Regex => {
                let args: Vec<Frag> = call.args.iter().map(|a| self.expr(&a.value)).collect();
                Frag::join(args, ", ").wrap("new RegExp(", ")")
            }
            CallRes::Catching => {
                self.uses_result = true;
                let ty = self.ck.types.get(&expr.id).cloned().unwrap_or(Ty::Unknown);
                let Ty::Result(value_ty, _) = &ty else { return Frag::of("undefined") };
                let ts = self.ts_type(&ty);
                let value_ts = self.ts_type(value_ty);
                let (result, value) = (self.temp(), self.temp());
                let body = call.trailing.as_deref().map_or(&[][..], |c| &c.body[..]);
                self.conditional += 1;
                let block = self.block_body(body, Tail::Bind(value.clone()), None);
                self.conditional -= 1;
                let mut line =
                    Frag::at(expr.span, format!("let {result}: {ts};\ntry {{\nlet {value}: {value_ts};\n"));
                line.f(block).s(&format!(
                    "\n{result} = {{ ok: true, value: {value} }};\n}} catch ($error) {{\n{result} = {{ ok: false, error: {TO_ERROR} }};\n}}"
                ));
                self.push_stmt(line);
                Frag::of(result)
            }
            CallRes::Parse { int } => {
                let helper = if int { "toInt" } else { "toFloat" };
                self.helpers.insert(helper);
                let value = call.args.first().map_or(Frag::of("\"\""), |a| self.expr(&a.value));
                value.wrap(&format!("${helper}("), ")")
            }
            // `Tab(rawValue: s)`: the case whose raw value it is (the value itself), or `undefined`.
            CallRes::RawInit(def) => {
                self.helpers.insert("rawCase");
                let values: Vec<String> = self.ck.defs[def].variants().iter().map(case_literal).collect();
                let mut out = Frag::of("$rawCase(");
                out.f(self.expr(&call.args[0].value)).s(&format!(", [{}] as const)", values.join(", ")));
                out
            }
            // `String(x)`: the value as text, as its interpolation `"\(x)"` writes it.
            CallRes::Describe => {
                let value = call.args[0].value.clone();
                self.string(&[StrPart::Interp(value)])
            }
            CallRes::Convert { int } => {
                let Some(arg) = call.args.first() else { return Frag::of("0") };
                if int {
                    self.expr(&arg.value).wrap("Math.trunc(", ")")
                } else {
                    // A widening conversion vanishes in JS. Keep the operand's grouping
                    // when its enclosing operator binds more tightly than the argument.
                    self.operand(&arg.value)
                }
            }
            // `Task.yield()`: a promise that settles on the next microtask.
            CallRes::TaskYield => Frag::of("Promise.resolve()"),
            // `Color(hex:)` / `Color(red:green:blue:opacity:)`: the runtime's app colour (React's
            // `AppColorToken`, the DOM renderer's CSS string), a known value as its hex.
            CallRes::Color { hex, argb } => {
                let dom = self.options.renderer == crate::Renderer::Dom;
                if let Some(argb) = argb {
                    let text = argb_hex(argb);
                    if dom {
                        return Frag::of(string_literal(&text));
                    }
                    self.import_name(LANGUAGE, "colorHex");
                    return Frag::of(format!("colorHex({})", string_literal(&text)));
                }
                let name = if hex { "colorHex" } else { "colorRGB" };
                if dom {
                    self.dom_import(name);
                } else {
                    self.import_name(LANGUAGE, name);
                }
                let values: Vec<Frag> = call.args.iter().map(|a| self.expr(&a.value)).collect();
                let mut out = Frag::at(call.callee.span, name);
                out.f(Frag::join(values, ", ").wrap("(", ")"));
                out
            }
            // `Color(mix: a, with: b, by: t)`: the DOM runtime's `colorMix`, a CSS `color-mix()`
            // of both colours, so a role stays its theme variable and follows the scheme. A React
            // token is one fixed value in both schemes, with no theme to resolve a role in.
            CallRes::ColorMix => {
                if self.options.renderer != crate::Renderer::Dom {
                    self.diagnostics.push(
                        Diagnostic::error(
                            "B0960",
                            call.callee.span,
                            "the React renderer does not draw `Color(mix:with:by:)`",
                        )
                        .label("not drawn by the React renderer")
                        .help("build this module for the DOM (`--renderer dom`) or native; React's colour tokens are fixed values with no theme to mix a role in")
                        .toolchain("the-dom-renderer"),
                    );
                    return Frag::of("undefined");
                }
                self.dom_import("colorMix");
                let values: Vec<Frag> = call.args.iter().map(|a| self.expr(&a.value)).collect();
                let mut out = Frag::at(call.callee.span, "colorMix");
                out.f(Frag::join(values, ", ").wrap("(", ")"));
                out
            }
            // `Color(light: a, dark: b)`: the DOM runtime's `colorPair`, a CSS `light-dark()`, which
            // the page's `color-scheme` (set by the theme in scope) answers; a role stays its theme
            // variable. A React token is one fixed value in both schemes.
            CallRes::ColorPair => {
                if self.options.renderer != crate::Renderer::Dom {
                    self.diagnostics.push(
                        Diagnostic::error(
                            "B0960",
                            call.callee.span,
                            "the React renderer does not draw `Color(light:dark:)`",
                        )
                        .label("not drawn by the React renderer")
                        .help("build this module for the DOM (`--renderer dom`) or native; React's colour tokens are fixed values with no scheme to choose by")
                        .toolchain("the-dom-renderer"),
                    );
                    return Frag::of("undefined");
                }
                self.dom_import("colorPair");
                let values: Vec<Frag> = call.args.iter().map(|a| self.expr(&a.value)).collect();
                let mut out = Frag::at(call.callee.span, "colorPair");
                out.f(Frag::join(values, ", ").wrap("(", ")"));
                out
            }
            // `Int(exactly: x)`: `(Number.isInteger(x) ? x : undefined)`, `x` read once.
            CallRes::Exactly => {
                let Some(arg) = call.args.first() else { return Frag::of("undefined") };
                let value = self.path_or_temp(&arg.value);
                Frag::of(format!("(Number.isInteger({value}) ? {value} : undefined)"))
            }
            CallRes::Fail => {
                // Where a value is needed (`c ? x : fail(e)`): a throw as an expression.
                let mut out = Frag::of("(() => { throw ");
                out.f(self.fail_value(call)).s("; })()");
                out
            }
            CallRes::Sleep => {
                let ms = call.args.first().map_or(Frag::of("0"), |a| self.expr(&a.value));
                ms.wrap("new Promise<void>((resolve) => setTimeout(resolve, ", "))")
            }
            CallRes::All | CallRes::Race => {
                let method = if res == CallRes::All { "Promise.all([" } else { "Promise.race([" };
                Frag::join(self.args(call), ", ").wrap(method, "])")
            }
        }
    }

    /// `fail(e)`'s error.
    /// A member call lowered to a function of its receiver (`P$twice(x, …)`), on a receiver
    /// that may be `none` here (`x?.m(…)`, or by the chain before it: `a?.b.m(…)`): the name
    /// it is read into once, for [`Self::guarded_call`]. JS's `?.` cannot guard a function of
    /// the receiver, so the emitter does.
    fn receiver_guard(&mut self, call: &Call) -> Option<String> {
        let (object, optional) = match &call.callee.kind {
            ExprKind::Field(object, _) => (object, false),
            ExprKind::OptField(object, _) => (object, true),
            _ => return None,
        };
        (optional || self.ck.chain_links.contains(&object.id)).then(|| self.path_or_temp(object))
    }

    /// `lowered`, run only when the receiver `guard` names is not `none`; `none` otherwise.
    fn guarded_call(&mut self, expr: &Expr, guard: Option<String>, lowered: Frag) -> Frag {
        let Some(name) = guard else { return lowered };
        let mut out = Frag::of(format!("({name} == null ? undefined : "));
        out.f(lowered).s(")");
        self.guarded.insert(expr.id);
        out
    }

    fn fail_value(&mut self, call: &Call) -> Frag {
        call.args.first().map_or(Frag::of("new Error()"), |a| self.expr(&a.value))
    }

    /// A view call's props in parameter order.
    /// A view call's props as `(name, value)`, in the view's order; with a `..r` among
    /// them, in the order written (a spread's name is empty: `...r`), so later ones win.
    fn view_order(&mut self, call: &Call, params: &[String], trailing: Option<&str>) -> Vec<(String, Frag)> {
        let mut out = Vec::new();
        let mut next = 0;
        let mut given: HashMap<String, Frag> = HashMap::default();
        let written = call.args.iter().any(|a| a.spread);
        for arg in &call.args {
            if arg.spread && arg.label.is_none() {
                out.push((String::new(), self.operand(&arg.value)));
                continue;
            }
            let name = match &arg.label {
                Some(label) => label.name.clone(),
                None => {
                    while next < params.len() && given.contains_key(&params[next]) {
                        next += 1;
                    }
                    params.get(next).cloned().unwrap_or_default()
                }
            };
            let value = self.expr(&arg.value);
            if written {
                given.insert(name.clone(), Frag::of(""));
                out.push((name, value));
            } else {
                given.insert(name, value);
            }
        }
        if let Some(closure) = &call.trailing
            && let Some(name) =
                trailing.or_else(|| params.iter().rev().find(|p| !given.contains_key(*p)).map(|p| p.as_str()))
        {
            let value = if self.ck.builder_props.contains(&closure.span) {
                let children = self.children(&closure.body);
                match children.len() {
                    0 => Frag::of("null"),
                    1 => children.into_iter().next().expect("one child"),
                    _ => Frag::join(children, ", ").wrap("[", "]"),
                }
            } else {
                self.closure(closure)
            };
            if written {
                out.push((name.to_string(), value));
                return out;
            }
            given.insert(name.to_string(), value);
        }
        if written {
            return out;
        }
        for param in params {
            if let Some(value) = given.remove(param) {
                out.push((param.clone(), value));
            }
        }
        out
    }

    /// `literal`: written as a record literal (`{ avatar: user.avatar }`), whose fields' `T?`
    /// checks take TS's `null`.
    fn construct(&mut self, call: &Call, def: DefId, partial: bool, literal: bool) -> Frag {
        let fields = self.ck.defs[def].fields().to_vec();
        // The struct, for its `var` lists' casts (`mutable_cast`; a generic one's are its own).
        let owner = Ty::Adt(def, Vec::new());
        // `UserID(raw: s)` of a `@Transparent` struct: `s` itself (`UserID(..other)`: `other`).
        if self.ck.transparent.contains(&def) && !partial {
            if let Some(arg) = call.args.iter().rev().find(|a| a.label.is_some()) {
                return self.expr(&arg.value);
            }
            if let Some(arg) = call.args.iter().find(|a| a.spread) {
                return self.expr(&arg.value);
            }
            if let Some(value) = fields.first().and_then(|f| self.field_default(f)) {
                return value;
            }
        }
        let given: HashMap<&str, &Expr> =
            call.args.iter().filter_map(|a| a.label.as_ref().map(|l| (l.name.as_str(), &a.value))).collect();
        let mut entries: Vec<Frag> = Vec::new();
        // A `@rest` field's value: spread first (`{ ...$rest(extra, [named]), first: … }`), so the
        // named fields are the object's own and the others its keys.
        let rest_named = self.rest_of(&Ty::Adt(def, Vec::new())).map(|(_, named)| named);
        let mut rest_value: Option<Frag> = None;
        if partial {
            for arg in call.args.iter().filter(|a| a.spread) {
                let mut entry = Frag::of("...");
                entry.f(self.operand(&arg.value));
                entries.push(entry);
            }
        } else {
            // Each spread, in order: a struct gives every field, a patch only the
            // fields it has (`p?.likes ?? <default>`), so a field is never `undefined`.
            let mut spreads: Vec<(String, bool, bool)> = Vec::new();
            for arg in call.args.iter().filter(|a| a.spread) {
                let ty = self.ck.types.get(&arg.value.id).cloned().unwrap_or(Ty::Unknown);
                let (patch, optional) = match &ty {
                    Ty::Partial(_) => (true, false),
                    Ty::Option(inner) if matches!(**inner, Ty::Partial(_)) => (true, true),
                    _ => (false, false),
                };
                let subject = self.subject(&arg.value, &[]);
                spreads.push((subject, patch, optional));
            }
            for field in &fields {
                if given.contains_key(field.name.as_str()) {
                    continue;
                }
                if field.rest {
                    // A spread struct's other keys (the last spread's), or the default.
                    rest_value = match spreads.last() {
                        Some((subject, _, true)) => Some(Frag::of(format!("({subject} ?? {{}})"))),
                        Some((subject, _, false)) => Some(Frag::of(subject.clone())),
                        None => self.field_default(field),
                    };
                    continue;
                }
                // `QueryOptions(queryKey:, queryFn:)`: an option left out is not in the object,
                // as TS's `x?: T` is not. `{ staleTime: undefined }` would override a library's
                // own default where it merges `{ ...defaults, ...options }` (TanStack's
                // QueryClient), which a missing key does not.
                if spreads.is_empty() && self.may_be_absent(field) {
                    continue;
                }
                // A `@jsNull` field defaulted to `none` is written `null`.
                let mut value = if field.null && self.defaults_to_none(field) {
                    Some(Frag::of("null"))
                } else {
                    self.field_default(field)
                };
                for (subject, patch, optional) in &spreads {
                    let read = format!("{subject}{}{}", if *optional { "?." } else { "." }, field.name);
                    value = Some(match (patch, value) {
                        (true, Some(fallback)) => {
                            let mut out = Frag::of(format!("{read} ?? "));
                            out.f(fallback.wrap("(", ")"));
                            out
                        }
                        _ => Frag::of(read),
                    });
                }
                if let Some(value) = value {
                    // A default that is not a literal (a constant's list) is cast as a given list
                    // is; a spread's field is the same struct's, mutable already.
                    let made = matches!(&field.default, FieldDefault::Expr(id)
                        if self.defaults.get(id).is_some_and(|e| !matches!(e.kind, ExprKind::List(_) | ExprKind::None)));
                    let to = if made { self.mutable_cast(&owner, &field.name) } else { None };
                    let mut entry = Frag::of(format!("{}: ", prop_key(&field.name)));
                    entry.f(cast(value, to.as_deref()));
                    entries.push(entry);
                }
            }
        }
        for arg in &call.args {
            if let Some(label) = &arg.label {
                if rest_named.is_some() && fields.iter().any(|f| f.rest && f.name == label.name) {
                    rest_value = Some(self.expr(&arg.value));
                    continue;
                }
                // `enabled: none` given for a field that may be absent is left out, as a field
                // not given is.
                if matches!(arg.value.kind, ExprKind::None)
                    && fields.iter().any(|f| f.name == label.name && self.may_be_absent(f))
                {
                    continue;
                }
                let mut entry = Frag::of(format!("{}: ", prop_key(&label.name)));
                let saved = if literal { self.field_value.replace(arg.value.id) } else { self.field_value };
                // A TS field typed `T | null` (no `undefined`), or a callback giving one: `none`
                // crosses as `null`.
                let value = match fields.iter().find(|f| f.name == label.name) {
                    Some(f) => {
                        let (null, ty) = (f.null, f.ty.clone());
                        let value = self.ts_slot(&arg.value, null, &ty);
                        // A `var` list given a list Bloom made elsewhere (`readonly T[]`); a
                        // literal is a fresh one already.
                        let fresh = matches!(arg.value.kind, ExprKind::List(_) | ExprKind::None);
                        let to = if fresh { None } else { self.mutable_cast(&owner, &label.name) };
                        cast(value, to.as_deref())
                    }
                    None => self.expr(&arg.value),
                };
                self.field_value = saved;
                entry.f(value);
                entries.push(entry);
            }
        }
        if let (Some(named), Some(value)) = (&rest_named, rest_value) {
            let mut entry = Frag::of("...");
            entry.f(self.rest_read(value, named));
            entries.insert(0, entry);
        }
        if entries.is_empty() { Frag::of("{}") } else { Frag::join(entries, ", ").wrap("{ ", " }") }
    }

    /// A field default of a local struct, emitted where the struct is built.
    fn default_expr(&mut self, id: ExprId) -> Option<Frag> {
        let expr = self.defaults.get(&id).copied()?;
        Some(self.expr(expr))
    }

    /// A field's default where its struct is built: this file's own expression, another file's
    /// literal, or the function another file exports for its default (`struct_defaults`), called
    /// and imported from the file the struct is.
    fn field_default(&mut self, field: &FieldDef) -> Option<Frag> {
        match &field.default {
            FieldDefault::Expr(id) => self.default_expr(*id),
            FieldDefault::Literal(text) => Some(Frag::of(text.clone())),
            FieldDefault::Foreign { owner, field } => {
                let name = crate::types::default_fn(owner, field);
                if let Some(source) = self.bloom_sources.get(owner) {
                    self.default_imports.entry(source.clone()).or_default().insert(name.clone());
                }
                Some(Frag::of(format!("{name}()")))
            }
            FieldDefault::Undefined | FieldDefault::None => None,
        }
    }

    /// The functions another file's construction calls for this struct's defaults that are no
    /// literal (`export function FeedPost$$default$warningLabels(): WarningLabels`): only this
    /// file can evaluate them (its private names, its imports). A literal is written where the
    /// struct is built (`FieldDefault::Literal`), as Swift's memberwise init evaluates a default
    /// at each call.
    fn struct_defaults(&mut self, s: &StructDecl, export: &str, declare: bool) -> String {
        let Some(def) = self.def_of(&s.name.name) else { return String::new() };
        if self.ck.transparent.contains(&def) {
            return String::new();
        }
        let generics = self.generics(&s.generics);
        let fields = self.ck.defs[def].fields().to_vec();
        let mut out = String::new();
        for decl in &s.fields {
            let Some(expr) = &decl.default else { continue };
            if crate::check::literal_text(expr).is_some() {
                continue;
            }
            let Some(field) = fields.iter().find(|f| f.name == decl.name.name) else { continue };
            let ty = self.ts_type(&field.ty);
            let name = crate::types::default_fn(&s.name.name, &decl.name.name);
            if declare {
                out.push_str(&format!("{export}declare function {name}{generics}(): {ty};\n"));
            } else {
                let value = self.value_expr(expr);
                out.push_str(&format!(
                    "{export}function {name}{generics}(): {ty} {{\n  return {};\n}}\n",
                    value.text
                ));
            }
        }
        out
    }

    fn method(&mut self, expr: &Expr, call: &Call, recv: Recv, name: &str) -> Frag {
        let (receiver, optional) = match &call.callee.kind {
            ExprKind::Field(receiver, _) => (receiver, false),
            ExprKind::OptField(receiver, _) => (receiver, true),
            _ => unreachable!("a method's callee is a member"),
        };
        // `xs.sorted()`, `min()`, `max()` of a `Comparable` type's values: in its order.
        if let Some(order) = self.ck.orderings.get(&expr.id).cloned()
            && recv == Recv::List
            && matches!(name, "sorted" | "min" | "max")
        {
            self.helpers.insert("sorted");
            if matches!(order, Ordering::Tuple(_)) {
                self.helpers.insert("tupleLt");
            }
            // `p?.sorted()`: `none` with `p`, the list read once.
            let maybe_none = optional || self.ck.chain_links.contains(&receiver.id);
            let guard = maybe_none.then(|| self.path_or_temp(receiver));
            let object = match &guard {
                Some(name) => Frag::of(name.clone()),
                None => self.operand(receiver),
            };
            let before = if name == "max" {
                self.ordered_lt(&order, "$b", "$a")
            } else {
                self.ordered_lt(&order, "$a", "$b")
            };
            let mut out = Frag::of("$sorted(");
            out.f(object).s(&format!(", ($a, $b) => {before})"));
            if name != "sorted" {
                out.s("[0]");
            }
            if let Some(name) = guard {
                self.guarded.insert(expr.id);
                return out.wrap(&format!("({name} == null ? undefined : "), ")");
            }
            return out;
        }
        // `(0..<n).contains(i)`: between its bounds, each read once.
        // `r?.contains(i)`, `box?.range.contains(i)`: `none` with the range.
        if recv == Recv::Range
            && name == "contains"
            && (optional || self.ck.chain_links.contains(&receiver.id))
        {
            let range = self.range_value(receiver);
            let closed = self.range_closed(receiver);
            let value = self.read_once(&call.args[0].value);
            let below = if closed { "<=" } else { "<" };
            return Frag::at(
                expr.span,
                format!(
                    "({range} == null ? undefined : ({range}.lowerBound <= {value} && {value} {below} {range}.upperBound))"
                ),
            );
        }
        if recv == Recv::Range && name == "contains" && !optional {
            let (lo, hi, closed) = self.range_bounds(receiver);
            let value = self.read_once(&call.args[0].value);
            // `(a...b).contains(x)` of a `Comparable` struct: through its `<`.
            if let Some(order) = self.ck.orderings.get(&expr.id).cloned() {
                let above = format!("!{}", self.ordered_lt(&order, &value, &lo));
                let below = if closed {
                    format!("!{}", self.ordered_lt(&order, &hi, &value))
                } else {
                    self.ordered_lt(&order, &value, &hi)
                };
                return Frag::at(expr.span, format!("({above} && {below})"));
            }
            let below = if closed { "<=" } else { "<" };
            return Frag::at(expr.span, format!("({lo} <= {value} && {value} {below} {hi})"));
        }
        // `a?.s.toInt()`: `s` is `none` when `a` is, by the chain, so it is guarded as `?.` is.
        let chained = !optional && self.ck.chain_links.contains(&receiver.id);
        // `x?.m(…)`: a JS method is `x?.m(…)`; any other lowering reads `x` once, then
        // runs only when it is not `none`.
        let direct = match recv {
            Recv::Str => !matches!(name, "toInt" | "toFloat" | "slice"),
            Recv::List => {
                matches!(
                    name,
                    "map"
                        | "filter"
                        | "find"
                        | "reduce"
                        | "contains"
                        | "prefix"
                        | "dropFirst"
                        | "joined"
                        | "flatMap"
                        | "any"
                        | "all"
                        | "slice"
                        | "enumerated"
                )
            }
            _ => false,
        };
        // `(0..<n).map { i in … }`: `Array.from({ length: n }, ($_, i) => …)`, one array.
        if recv == Recv::List
            && name == "map"
            && !optional
            && call.args.is_empty()
            && let Some(closure) = call.trailing.as_deref()
            && !closure.tuple
            && closure.params.len() == 1
            && let Some((lo, hi, closed)) = range_of(receiver)
            && is_zero(lo)
        {
            let length = self.range_length(lo, hi, closed);
            let f = match self.hoisted_names.get(&closure.span).cloned() {
                Some(hoisted) => Frag::of(format!("($_, i) => {hoisted}(i)")),
                None => {
                    self.range_index = true;
                    self.closure(closure)
                }
            };
            let mut out = Frag::of("Array.from({ length: ");
            out.f(length).s(" }, ").f(f).s(")");
            return out;
        }
        // `xs.enumerated().map { (i, x) in … }`: `xs.map((x, i) => …)`, no pairs built.
        let mut receiver = receiver;
        if recv == Recv::List
            && name == "map"
            && !optional
            && call.trailing.as_ref().is_some_and(|c| c.tuple && c.params.len() == 2)
            && let ExprKind::Call(inner) = &receiver.kind
            && matches!(
                self.ck.calls.get(&receiver.id),
                Some(CallRes::Method { recv: Recv::List, name: "enumerated" })
            )
            && let ExprKind::Field(list, _) = &inner.callee.kind
        {
            receiver = list;
            self.enumerated = true;
        }
        let guard = ((optional || chained) && !direct).then(|| self.path_or_temp(receiver));
        let object = match &guard {
            Some(name) => Frag::of(name.clone()),
            None => self.operand(receiver),
        };
        let dot = (optional || self.guarded.contains(&receiver.id)) && direct;
        let lowered = self.method_lowered(call, recv, name, object, dot);
        match guard {
            Some(name) => {
                let mut out = Frag::of(format!("({name} == null ? undefined : "));
                out.f(lowered).s(")");
                self.guarded.insert(expr.id);
                out
            }
            None => lowered,
        }
    }

    fn method_lowered(&mut self, call: &Call, recv: Recv, name: &str, object: Frag, optional: bool) -> Frag {
        let dot = if optional { "?." } else { "." };
        // `xs.enumerated().map { (i, x) in … }` fused into `xs.map((x, i) => …)`: the closure
        // takes the index too, hoisted or not.
        let fused = self.enumerated && recv == Recv::List && name == "map";
        let mut args: Vec<Frag> = self.args(call);
        if let Some(trailing) = &call.trailing {
            args.push(self.closure(trailing));
        }
        // A function value passed to a JS array method would also receive the index.
        let lambda = |arg: &Frag, arity: usize| -> Frag {
            let is_closure = arg.text.contains("=>");
            if is_closure {
                return arg.clone();
            }
            let params: Vec<String> = (0..arity).map(|i| format!("v{i}")).collect();
            let params = params.join(", ");
            // A path is read per element as it is; anything else (`xs.filter(useFilter())`, a
            // call) is evaluated once, where it is written, never once per element.
            let path = arg.text.chars().all(|c| c.is_alphanumeric() || matches!(c, '_' | '$' | '.'));
            if !path {
                let mut out = Frag::of("(($f) => (");
                out.s(&params).s(&format!(") => $f({params}))(")).f(arg.clone()).s(")");
                return out;
            }
            let mut out = Frag::of(format!("({params}) => "));
            out.f(arg.clone().wrap("(", ")")).s(&format!("({params})"));
            out
        };
        let call_on = |object: Frag, method: &str, args: Vec<Frag>| -> Frag {
            let mut out = object;
            out.s(&format!("{dot}{method}")).f(Frag::join(args, ", ").wrap("(", ")"));
            out
        };
        let helper = |this: &mut Self, helper: &'static str, mut values: Vec<Frag>| -> Frag {
            this.helpers.insert(helper);
            if matches!(helper, "mapResult" | "mapErr" | "unwrapOr" | "okValue") {
                this.uses_result = true;
            }
            values.insert(0, Frag::default());
            let mut out = Frag::of(format!("${helper}("));
            let values: Vec<Frag> = values.into_iter().skip(1).collect();
            out.f(Frag::join(values, ", ")).s(")");
            out
        };
        match (recv, name) {
            (Recv::Str, "contains") => call_on(object, "includes", args),
            // In characters, as `count` is (JS's `slice` on the `utf16` view).
            (Recv::Str, "slice") => {
                self.import_text("characterSlice as $characterSlice");
                let mut values = vec![object];
                values.extend(args);
                let mut out = Frag::of("$characterSlice(");
                out.f(Frag::join(values, ", ")).s(")");
                out
            }
            (Recv::Str, "lowercased") => call_on(object, "toLowerCase", args),
            (Recv::Str, "uppercased") => call_on(object, "toUpperCase", args),
            (Recv::Str, "trimmed") => call_on(object, "trim", args),
            // A `RegExp` pattern replaces as JS's `replace` does (its flags say how often).
            (Recv::Str, "replace")
                if call
                    .args
                    .first()
                    .is_some_and(|a| matches!(self.ck.types.get(&a.value.id), Some(Ty::Foreign(_)))) =>
            {
                call_on(object, "replace", args)
            }
            (Recv::Str, "replace") => call_on(object, "replaceAll", args),
            (Recv::Str, "toInt") => helper(self, "toInt", vec![object]),
            (Recv::Str, "toFloat") => helper(self, "toFloat", vec![object]),
            (Recv::Int | Recv::Float, "toFloat") => object,
            (Recv::Int | Recv::Float, "toFixed") => call_on(object, "toFixed", args),
            (Recv::Int | Recv::Float, "rounded") => object.wrap("Math.round(", ")"),
            (Recv::Int | Recv::Float, "floor") => object.wrap("Math.floor(", ")"),
            (Recv::Int | Recv::Float, "ceil") => object.wrap("Math.ceil(", ")"),
            (Recv::Int | Recv::Float, "truncated") => object.wrap("Math.trunc(", ")"),
            (Recv::Int | Recv::Float, "abs") => object.wrap("Math.abs(", ")"),
            (Recv::Int | Recv::Float, "min" | "max") => {
                let mut values = vec![object];
                values.extend(args);
                Frag::join(values, ", ").wrap(&format!("Math.{name}("), ")")
            }
            (Recv::Int | Recv::Float, _) => {
                let mut out = Frag::of("Math.min(Math.max(");
                let mut args = args.into_iter();
                out.f(object)
                    .s(", ")
                    .f(args.next().unwrap_or_default())
                    .s("), ")
                    .f(args.next().unwrap_or_default())
                    .s(")");
                out
            }
            (Recv::List, "map" | "filter" | "find" | "flatMap") => {
                let f = args.first().map(|a| lambda(a, if fused { 2 } else { 1 })).unwrap_or_default();
                call_on(object, name, vec![f])
            }
            (Recv::List, "any" | "all") => {
                let f = args.first().map(|a| lambda(a, 1)).unwrap_or_default();
                call_on(object, if name == "any" { "some" } else { "every" }, vec![f])
            }
            (Recv::List, "slice") => call_on(object, "slice", args),
            // `xs.at(i)`: the element or `none` (a negative index is `none`, unlike JS's `at`).
            (Recv::List, "at") => {
                let mut out = object;
                out.s("[").f(args.into_iter().next().unwrap_or_default()).s("]");
                out
            }
            (Recv::List, "indexOf") => helper(self, "index", vec![call_on(object, "indexOf", args)]),
            (Recv::List, "enumerated") => call_on(object, "map", vec![Frag::of("(x, i) => [i, x] as const")]),
            (Recv::List, "compactMap") => {
                let f = args.first().map(|a| lambda(a, 1)).unwrap_or_default();
                helper(self, "compact", vec![call_on(object, "map", vec![f])])
            }
            (Recv::List, "findIndex") => {
                let f = args.first().map(|a| lambda(a, 1)).unwrap_or_default();
                helper(self, "index", vec![call_on(object, "findIndex", vec![f])])
            }
            (Recv::List, "reduce") => {
                let mut args = args.into_iter();
                let initial = args.next().unwrap_or_default();
                let f = args.next().map(|a| lambda(&a, 2)).unwrap_or_default();
                call_on(object, "reduce", vec![f, initial])
            }
            // `reduce(into:)`: JS's `reduce`, the closure giving back the result it changes.
            (Recv::List, "reduceInto") => {
                let initial_ty = call.args.first().map(|a| self.expr_ty(&a.value)).unwrap_or(Ty::Unknown);
                let mut args = args.into_iter();
                let mut initial = args.next().unwrap_or_default();
                // A copy of a collection, as Swift's value is: the closure writes it in place.
                initial = match initial_ty {
                    Ty::List(_) => initial.wrap("[...", "]"),
                    Ty::Map(_) => initial.wrap("{ ...", " }"),
                    Ty::Dict(..) => {
                        self.helpers.insert("mapCopy");
                        initial.wrap("$mapCopy(", ")")
                    }
                    Ty::Set(elem) => {
                        let class = self.set_class(&elem);
                        initial.wrap(&format!("new {class}("), ")")
                    }
                    _ => initial,
                };
                let f = args.next().unwrap_or_default();
                call_on(object, "reduce", vec![f, initial])
            }
            (Recv::List, "contains") => call_on(object, "includes", args),
            (Recv::List, "sorted") if args.is_empty() => helper(self, "sortedNatural", vec![object]),
            (Recv::List, "sorted") => {
                let mut values = vec![object];
                values.extend(args);
                helper(self, "sorted", values)
            }
            (Recv::List, "min") => helper(self, "minOf", vec![object]),
            (Recv::List, "max") => helper(self, "maxOf", vec![object]),
            (Recv::List, "reversed") => object.wrap("[...", "].reverse()"),
            (Recv::List, "prefix") => {
                let mut values = vec![Frag::of("0")];
                values.extend(args);
                call_on(object, "slice", values)
            }
            // Swift's: past the end gives `[]`, a count below zero is none dropped or taken.
            (Recv::List, "dropFirst") if args.is_empty() => call_on(object, "slice", vec![Frag::of("1")]),
            (Recv::List, "dropFirst") => {
                let n = args.into_iter().next().unwrap_or_default();
                call_on(object, "slice", vec![n.wrap("Math.max(0, ", ")")])
            }
            (Recv::List, "dropLast") => {
                let mut values = vec![object];
                values.push(args.into_iter().next().unwrap_or_else(|| Frag::of("1")));
                helper(self, "dropLast", values)
            }
            (Recv::List, "suffix") => {
                let mut values = vec![object];
                values.extend(args);
                helper(self, "suffix", values)
            }
            (Recv::List, "appending") => {
                let mut out = Frag::of("[...");
                out.f(object).s(", ").f(args.into_iter().next().unwrap_or_default()).s("]");
                out
            }
            (Recv::List, "inserting") | (Recv::List, "removing") => {
                let mut values = vec![object];
                values.extend(args);
                helper(self, if name == "inserting" { "inserting" } else { "removing" }, values)
            }
            (Recv::List, "joined") => call_on(object, "join", args),
            (Recv::JsMap, "get") => call_on(object, "get", args),
            (Recv::JsMap | Recv::Set, "contains") => call_on(object, "has", args),
            (Recv::JsMap, "setting") => {
                let mut out = object.wrap("new Map(", ")");
                out.s(".set").f(Frag::join(args, ", ").wrap("(", ")"));
                out
            }
            // A copy of the same class (a `KeyedSet` stays one).
            (Recv::Set, "inserting") => {
                let mut values = vec![object];
                values.extend(args);
                helper(self, "setInserting", values)
            }
            (Recv::JsMap | Recv::Set, _) => {
                let mut values = vec![object];
                values.extend(args);
                helper(self, if recv == Recv::JsMap { "mapDeleting" } else { "setDeleting" }, values)
            }
            (Recv::Map, "setting") => {
                let mut args = args.into_iter();
                let mut out = Frag::of("{ ...");
                out.f(object)
                    .s(", [")
                    .f(args.next().unwrap_or_default())
                    .s("]: ")
                    .f(args.next().unwrap_or_default())
                    .s(" }");
                out
            }
            (Recv::Map, _) => {
                let mut values = vec![object];
                values.extend(args);
                helper(self, "without", values)
            }
            (Recv::Option, "map") => {
                let mut values = vec![object];
                values.extend(args);
                helper(self, "mapOption", values)
            }
            (Recv::Option, _) => {
                let mut out = object;
                out.s(" ?? ").f(args.into_iter().next().unwrap_or_default().wrap("(", ")"));
                out.wrap("(", ")")
            }
            (Recv::Result, method) => {
                let helper_name = match method {
                    "map" => "mapResult",
                    "mapErr" => "mapErr",
                    "unwrapOr" => "unwrapOr",
                    _ => "okValue",
                };
                let mut values = vec![object];
                values.extend(args);
                helper(self, helper_name, values)
            }
            _ => call_on(object, name, args),
        }
    }

    // ---- builders -----------------------------------------------------------

    /// A builder's lines as children: views, `if`/`match` (one slot each), `for` (a list).
    fn children(&mut self, stmts: &[Stmt]) -> Vec<Frag> {
        self.children_spreading(stmts, false, false)
    }

    /// [`Self::children`]; `rest`: they fill a rest parameter, so a last `for` whose
    /// items are one plain view each, none able to leave (`.transition`), is spread
    /// (`...xs.map(…)`): its items are the parent's children, keyed by their `.id()`
    /// as in a list, with no list slot (`Presence`, one fiber) around them. Nothing
    /// follows them, so no sibling shifts when the list's length changes.
    /// `runs`: they are a `Text`'s runs (`Text { for p in parts { … } }`), which are
    /// never a list: every `for` is spread, each iteration's runs flattened in order
    /// (`...xs.flatMap(…)` when it draws more than one), wherever it stands.
    fn children_spreading(&mut self, stmts: &[Stmt], rest: bool, runs: bool) -> Vec<Frag> {
        let last = stmts.iter().rposition(|s| matches!(s.kind, StmtKind::Expr(_) | StmtKind::For(_)));
        let mut out = Vec::new();
        for (index, stmt) in stmts.iter().enumerate() {
            match &stmt.kind {
                StmtKind::Let(_) => self.stmt(stmt),
                // A last line that is a list of views (`Menu { glyph; rows }`) fills the rest
                // parameter as its items, `...rows`, as a last `for` does: siblings, no slot.
                StmtKind::Expr(expr)
                    if rest && last == Some(index) && self.ck.view_lists.contains(&expr.id) =>
                {
                    let mut line = Frag::of("...");
                    line.f(self.scoped_child(expr));
                    out.push(line);
                }
                StmtKind::Expr(expr) => out.push(self.scoped_child(expr)),
                StmtKind::For(f) => {
                    let iter_ty = self.ck.types.get(&f.iter.id).cloned().unwrap_or(Ty::Unknown);
                    // `for i in 0..<n`: `Array.from({ length: n }, ($_, i) => …)`, one array.
                    // `for _ in 1...n` counts only: its lower bound is read for the length alone.
                    let counted = range_of(&f.iter)
                        .filter(|(lo, _, _)| is_zero(lo) || f.pattern.kind == PatternKind::Wildcard);
                    let swapped = match (self.enumerated_list(&f.iter), &f.pattern.kind) {
                        (Some(list), PatternKind::Tuple(items)) if items.len() == 2 => {
                            Some((list, [self.binding_target(&items[1]), self.binding_target(&items[0])]))
                        }
                        _ => None,
                    };
                    let mut iter = match (&swapped, counted) {
                        (Some((list, _)), _) => self.operand(list),
                        (None, Some((lo, hi, closed))) => {
                            let length = self.range_length(lo, hi, closed);
                            let mut out = Frag::of("Array.from({ length: ");
                            out.f(length).s(" }");
                            out
                        }
                        // `for i in 1...n`, `for i in r`: the range's array.
                        (None, None) if matches!(iter_ty, Ty::Range(..)) => self.range_array(&f.iter),
                        (None, None) => self.operand(&f.iter),
                    };
                    if matches!(iter_ty, Ty::Map(_)) {
                        iter = iter.wrap("Object.entries(", ")");
                    } else if matches!(iter_ty, Ty::JsMap(..) | Ty::Set(_) | Ty::Dict(..)) {
                        // A builder `for` maps over an array.
                        iter = iter.wrap("[...", "]");
                    }
                    let target = match swapped {
                        Some((_, [x, i])) => format!("{x}, {i}"),
                        None if counted.is_some() => match self.binding_target(&f.pattern) {
                            t if t == "_" => "$_".into(),
                            t => format!("$_, {t}"),
                        },
                        None => self.binding_target(&f.pattern),
                    };
                    self.bufs.push(Vec::new());
                    let children = self.children(&f.body.stmts);
                    let stmts = self.bufs.pop().expect("the loop");
                    let many = children.len() != 1;
                    let value = if children.len() == 1 {
                        children.into_iter().next().expect("one")
                    } else {
                        Frag::join(children, ", ").wrap("[", "]")
                    };
                    let body = if stmts.is_empty() {
                        value
                    } else {
                        let mut b = Frag::of("{\n");
                        for s in stmts {
                            b.f(s).s("\n");
                        }
                        b.s("return ").f(value).s(";\n}");
                        b
                    };
                    let spread = runs
                        || rest
                            && last == Some(index)
                            && matches!(f.body.stmts.as_slice(), [.., Stmt { kind: StmtKind::Expr(e), .. }] if plain_item(e))
                            && f.body.stmts.iter().filter(|s| !matches!(s.kind, StmtKind::Let(_))).count()
                                == 1;
                    let mut line = if spread { Frag::of("...") } else { Frag::default() };
                    let map = if counted.is_some() {
                        ", "
                    } else if runs && many {
                        ".flatMap("
                    } else {
                        ".map("
                    };
                    line.f(iter).mark(stmt.span).s(&format!("{map}({target}) => ")).f(body).s(")");
                    if runs && many && counted.is_some() {
                        line.s(".flat()");
                    }
                    out.push(line);
                }
                _ => {}
            }
        }
        out
    }

    /// One child: `if` and `match` keep their slot (`null` when they draw nothing).
    fn child(&mut self, expr: &Expr) -> Frag {
        let child = Ty::View(None);
        match &expr.kind {
            ExprKind::If(if_expr) => {
                let test = self.condition(&if_expr.cond);
                let then = self.branch(&if_expr.then.stmts);
                let otherwise = match if_expr.otherwise.as_deref() {
                    Some(Else::If(next)) => self.conditional(|this| this.child(next)),
                    Some(Else::Block(block)) => self.branch(&block.stmts),
                    None => (Vec::new(), Frag::of("null")),
                };
                let choices = vec![
                    Choice { test: Some((Vec::new(), test)), value: then },
                    Choice { test: None, value: otherwise },
                ];
                let mut out = Frag::at(expr.span, "");
                out.f(self.select(choices, &child, true));
                out
            }
            ExprKind::Match(m) => {
                let patterns: Vec<&Pattern> = m.arms.iter().map(|a| &a.pattern).collect();
                let subject = self.subject(&m.scrutinee, &patterns);
                let mut choices = Vec::new();
                let count = m.arms.len();
                for (index, arm) in m.arms.iter().enumerate() {
                    let mut tests = self.pattern_test(&arm.pattern, &subject);
                    if let Some(guard) = &arm.guard {
                        tests.push(self.operand(guard).text);
                    }
                    let value = match &arm.body {
                        ArmBody::Expr(e) => self.branch(std::slice::from_ref(&Stmt {
                            kind: StmtKind::Expr(e.clone()),
                            span: e.span,
                        })),
                        ArmBody::Block(b) => self.branch(&b.stmts),
                    };
                    let test = (index + 1 < count || arm.guard.is_some()).then(|| {
                        (
                            Vec::new(),
                            Frag::of(if tests.is_empty() { "true".to_string() } else { tests.join(" && ") }),
                        )
                    });
                    choices.push(Choice { test, value });
                }
                if m.arms.last().is_some_and(|a| a.guard.is_some()) {
                    choices.push(Choice { test: None, value: (Vec::new(), Frag::of("null")) });
                }
                let out = self.select(choices, &child, true);
                let mut marked = Frag::at(expr.span, "");
                marked.f(if out.text.starts_with('$') { out } else { out.wrap("(", ")") });
                marked
            }
            _ => self.expr(expr),
        }
    }

    /// A conditional builder branch: its children (one, or a list), and the statements they need.
    fn branch(&mut self, stmts: &[Stmt]) -> (Vec<Frag>, Frag) {
        self.conditional(|this| {
            let children = this.children(stmts);
            match children.len() {
                0 => Frag::of("null"),
                1 => children.into_iter().next().expect("one"),
                _ => Frag::join(children, ", ").wrap("[", "]"),
            }
        })
    }
}

impl Emitter<'_> {
    // ---- ranges (spec 6.3) ----------------------------------------------------

    /// How many `Int`s `lo..<hi` (`lo...hi` when `closed`) holds: `hi - lo`, `hi` from 0.
    /// A literal lower bound folds in: `1...n` holds `n`, `2..<n` holds `n - 2`.
    /// A range's property, from its bounds: `lowerBound`, `upperBound`, `count`, `isEmpty`,
    /// `first`, `last`. `r?.count` is `undefined` when `r` is `none`.
    fn range_prop(&mut self, expr: &Expr, object: &Expr, prop: &str, optional: bool) -> Frag {
        // `(1...n).count`: its length, as a counting loop reads it.
        if prop == "count"
            && !optional
            && let Some((lo, hi, closed)) = range_of(object)
            && matches!(lo.kind, ExprKind::Int(_))
        {
            return self.range_length(lo, hi, closed).wrap("(", ")");
        }
        let (lo, hi, closed, guard) = if optional {
            let value = self.range_value(object);
            let closed = self.range_closed(object);
            (format!("{value}.lowerBound"), format!("{value}.upperBound"), closed, Some(value))
        } else {
            let (lo, hi, closed) = self.range_bounds(object);
            (lo, hi, closed, None)
        };
        let text = match (prop, closed) {
            ("lowerBound", _) => lo,
            ("upperBound", _) => hi,
            ("count", true) => format!("({hi} - {lo} + 1)"),
            ("count", false) => format!("({hi} - {lo})"),
            // A closed range always holds its bounds (Swift's).
            ("isEmpty", true) => "false".into(),
            // A `Comparable` type's bounds: not `lo < hi` by its order (an enum's case order is
            // not its values' JS order).
            ("isEmpty", false) => match self.ck.orderings.get(&expr.id).cloned() {
                Some(order) => format!("(!{})", self.ordered_lt(&order, &lo, &hi)),
                None => format!("({hi} <= {lo})"),
            },
            ("first", true) => lo,
            ("first", false) => format!("({lo} < {hi} ? {lo} : undefined)"),
            ("last", true) => hi,
            _ => format!("({lo} < {hi} ? {hi} - 1 : undefined)"),
        };
        match guard {
            Some(value) => {
                self.guarded.insert(expr.id);
                Frag::at(expr.span, format!("({value} == null ? undefined : {text})"))
            }
            None => Frag::at(expr.span, text),
        }
    }

    /// `a..<b` as its array of `Int`s, built once: `Array.from({ length }, ($_, i) => a + i)`.
    fn range_literal_array(&mut self, span: Span, lhs: &Expr, rhs: &Expr, closed: bool) -> Frag {
        let mut out = Frag::at(span, "Array.from({ length: ");
        if is_zero(lhs) {
            out.f(self.range_length(lhs, rhs, closed)).s(" }, ($_, i) => i)");
        } else if let ExprKind::Int(low) = lhs.kind {
            out.f(self.range_length(lhs, rhs, closed)).s(&format!(" }}, ($_, i) => {low} + i)"));
        } else {
            // The lower bound is read once per element: a path as is, anything else once.
            let lo = self.path_or_temp(lhs);
            out.f(self.operand(rhs)).s(&format!(" - {lo}"));
            if closed {
                out.s(" + 1");
            }
            // The index is `$i` when the bound reads an `i` (`Array(i..<5)`).
            let index = if mentions(&lo, "i") { "$i" } else { "i" };
            out.s(&format!(" }}, ($_, {index}) => {lo} + {index})"));
        }
        out
    }

    /// A range-typed `expr`'s value as a path to read more than once: what it emits, when that is a
    /// path (`r`, `self.span`), else a temp (`xs.indices` is a call).
    fn range_value(&mut self, expr: &Expr) -> String {
        let value = self.expr(expr);
        if is_path_text(&value.text) {
            return value.text;
        }
        let name = self.temp();
        let mut stmt = Frag::at(expr.span, format!("const {name} = "));
        stmt.f(value).s(";");
        self.push_stmt(stmt);
        name
    }

    /// A range-typed value as its array of `Int`s (`for … where`, a builder's `for`): a literal's
    /// directly, any other's from its bounds, read once.
    fn range_array(&mut self, expr: &Expr) -> Frag {
        if let Some((lo, hi, closed)) = range_of(expr) {
            return self.range_literal_array(expr.span, lo, hi, closed);
        }
        let closed = matches!(self.ck.types.get(&expr.id), Some(Ty::Range(_, true)));
        let value = self.range_value(expr);
        Frag::of(range_array_text(&value, closed))
    }

    /// Whether a range-typed (or optional range) `expr` is a `ClosedRange`.
    fn range_closed(&self, expr: &Expr) -> bool {
        match self.ck.types.get(&expr.id) {
            Some(Ty::Range(_, closed)) => *closed,
            Some(Ty::Option(inner)) => matches!(&**inner, Ty::Range(_, true)),
            _ => false,
        }
    }

    /// A range's bounds as operands each read once (a literal's sides, or a value's fields), and
    /// whether it is closed.
    fn range_bounds(&mut self, range: &Expr) -> (String, String, bool) {
        if let Some((lo, hi, closed)) = range_of(range) {
            let lo = self.read_once(lo);
            let hi = self.read_once(hi);
            return (lo, hi, closed);
        }
        let closed = matches!(self.ck.types.get(&range.id), Some(Ty::Range(_, true)));
        let value = self.range_value(range);
        (format!("{value}.lowerBound"), format!("{value}.upperBound"), closed)
    }

    /// `expr` as an operand that may be read more than once: a literal or a path as it is,
    /// anything else in a temp.
    fn read_once(&mut self, expr: &Expr) -> String {
        let literal = match &expr.kind {
            ExprKind::Int(_) | ExprKind::Float(_) | ExprKind::Bool(_) => true,
            ExprKind::Str { parts, .. } => parts.iter().all(|p| matches!(p, StrPart::Text(_))),
            _ => false,
        };
        if literal {
            return self.operand(expr).text;
        }
        self.path_or_temp(expr)
    }

    fn range_length(&mut self, lo: &Expr, hi: &Expr, closed: bool) -> Frag {
        if let ExprKind::Int(low) = lo.kind {
            let less = low - i64::from(closed);
            return match less {
                0 => self.expr(hi),
                k if k > 0 => {
                    let mut out = self.operand(hi);
                    out.s(&format!(" - {k}"));
                    out
                }
                k => {
                    let mut out = self.operand(hi);
                    out.s(&format!(" + {}", -k));
                    out
                }
            };
        }
        let mut out = self.operand(hi);
        out.s(" - ").f(self.operand(lo));
        if closed {
            out.s(" + 1");
        }
        out
    }

    /// A loop bound that reads the same on every turn: a literal, or a name no one assigns.
    fn fixed_bound(&self, expr: &Expr) -> bool {
        match &expr.kind {
            ExprKind::Int(_) => true,
            ExprKind::Paren(e) => self.fixed_bound(e),
            ExprKind::Name(_) => match self.ck.names.get(&expr.id) {
                Some(NameRes::Local(local)) => !matches!(self.ck.locals[*local].kind, LocalKind::Var),
                _ => false,
            },
            _ => false,
        }
    }

    // ---- structural equality (spec 4.3) ----------------------------------------

    /// `expr` as a path to read more than once: itself when it is one, else a temp.
    fn path_or_temp(&mut self, expr: &Expr) -> String {
        if self.stable_path(expr) && !matches!(expr.kind, ExprKind::Call(_)) {
            return self.operand(expr).text;
        }
        let name = self.temp();
        let value = self.expr(expr);
        // `[:]`, `[]`: typed as what it is compared with, not TS's `{}` (which nothing indexes).
        let empty = matches!(&expr.kind, ExprKind::Map(e) if e.is_empty())
            || matches!(&expr.kind, ExprKind::List(e) if e.is_empty());
        // A payload enum's case (`.dot`): typed as the enum, not its literal (which TS narrows
        // to `never` where the comparison tests `.tag`).
        let case = matches!(
            self.ck.types.get(&expr.id),
            Some(Ty::Adt(def, _)) if matches!(self.ck.defs[*def].kind, DefKind::Enum(_)) && !self.ck.defs[*def].is_fieldless()
        );
        let ty = self.expr_ty(expr);
        let annotation = if empty { format!(": {}", self.ts_type(&ty)) } else { String::new() };
        let mut line = Frag::at(expr.span, format!("const {name}{annotation} = "));
        line.f(value);
        if case {
            line.s(&format!(" as {}", self.ts_type(&ty)));
        }
        line.s(";");
        self.push_stmt(line);
        name
    }

    /// Whether `a` and `b` (paths) are equal as values of `ty`, inline; a
    /// recursive type compares through a module function. `seen`: the types
    /// being expanded.
    fn equal(&mut self, a: &str, b: &str, ty: &Ty, seen: &mut Vec<DefId>) -> String {
        if crate::check::equality(&self.ck.defs, ty) == crate::check::Equality::Identity {
            return format!("{a} === {b}");
        }
        let and = |parts: Vec<String>| -> String {
            if parts.is_empty() {
                "true".into()
            } else {
                parts
                    .iter()
                    .map(|p| if p.contains(" ? ") { format!("({p})") } else { p.clone() })
                    .collect::<Vec<_>>()
                    .join(" && ")
            }
        };
        match ty {
            Ty::Date => format!("{a}.getTime() === {b}.getTime()"),
            // Two ranges are equal with equal bounds (Swift's).
            Ty::Range(bound, _) => {
                let lower = self.equal(&format!("{a}.lowerBound"), &format!("{b}.lowerBound"), bound, seen);
                let upper = self.equal(&format!("{a}.upperBound"), &format!("{b}.upperBound"), bound, seen);
                and(vec![lower, upper])
            }
            Ty::Option(inner) => {
                let inner = self.equal(a, b, inner, seen);
                format!("{a} == null || {b} == null ? ({a} == null) === ({b} == null) : {inner}")
            }
            Ty::Tuple(items, _) => {
                let parts = items
                    .iter()
                    .enumerate()
                    .map(|(i, t)| self.equal(&format!("{a}[{i}]"), &format!("{b}[{i}]"), t, seen))
                    .collect();
                and(parts)
            }
            Ty::Partial(inner) => {
                let Ty::Adt(def, args) = &**inner else { return format!("{a} === {b}") };
                let fields = self.ck.defs[*def].fields().to_vec();
                let parts = fields
                    .iter()
                    .map(|f| {
                        let ty = Ty::Option(Box::new(substitute(&f.ty, args)));
                        self.equal(&member_path(a, &f.name), &member_path(b, &f.name), &ty, seen)
                    })
                    .collect();
                and(parts)
            }
            // A `@Transparent` struct is its field: compared as the field is.
            Ty::Adt(..) if let Some((_, field)) = self.ck.transparent_field(ty) => {
                self.equal(a, b, &field, seen)
            }
            Ty::Adt(def, args) => {
                if seen.contains(def) {
                    let name = self.eq_helper(ty);
                    return format!("{name}({a}, {b})");
                }
                seen.push(*def);
                let d = self.ck.defs[*def].clone();
                let out = match &d.kind {
                    DefKind::Struct(fields) => {
                        let parts = fields
                            .iter()
                            .map(|f| {
                                // A `@rest` field: the objects' other keys.
                                if f.rest
                                    && let Some((_, named)) = self.rest_of(ty)
                                {
                                    let (ra, rb) = (
                                        self.rest_read(Frag::of(a), &named).text,
                                        self.rest_read(Frag::of(b), &named).text,
                                    );
                                    return self.equal(&ra, &rb, &substitute(&f.ty, args), seen);
                                }
                                self.equal(
                                    &member_path(a, &f.name),
                                    &member_path(b, &f.name),
                                    &substitute(&f.ty, args),
                                    seen,
                                )
                            })
                            .collect();
                        and(parts)
                    }
                    DefKind::Protocol(_) => "false".into(),
                    // An enum of plain cases: their names.
                    DefKind::Enum(_) if d.is_fieldless() => format!("{a} === {b}"),
                    DefKind::Enum(variants) => {
                        // The same case (its tag), then its payload.
                        let field = self.enum_tag(*def);
                        let (ta, tb) = (member_path(a, &field), member_path(b, &field));
                        let mut out = format!("{a} === {b} || ");
                        let mut arms = String::new();
                        for variant in variants.iter() {
                            let tag = string_literal(&variant.name);
                            // `@discriminator`: the values are the case's structs themselves.
                            if self.ck.flat_enums.contains(def) && variant.payload.len() == 1 {
                                let same = self.equal(a, b, &substitute(&variant.payload[0].1, args), seen);
                                arms.push_str(&format!("{ta} === {tag} && {tb} === {tag} ? {same} : "));
                                continue;
                            }
                            let parts = (0..variant.payload.len())
                                .map(|i| {
                                    let key = variant.key(i);
                                    self.equal(
                                        &member_path(a, &key),
                                        &member_path(b, &key),
                                        &substitute(&variant.payload[i].1, args),
                                        seen,
                                    )
                                })
                                .collect();
                            arms.push_str(&format!("{ta} === {tag} && {tb} === {tag} ? {} : ", and(parts)));
                        }
                        out.push_str(&format!("({arms}false)"));
                        out
                    }
                };
                seen.pop();
                out
            }
            Ty::List(elem) => {
                let (x, i) = (format!("$x{}", self.eq_vars), format!("$i{}", self.eq_vars));
                self.eq_vars += 1;
                let inner = self.equal(&x, &format!("{b}[{i}]!"), elem, seen);
                format!("{a}.length === {b}.length && {a}.every(({x}, {i}) => {inner})")
            }
            Ty::Map(value) => {
                let (x, k) = (format!("$x{}", self.eq_vars), format!("$k{}", self.eq_vars));
                self.eq_vars += 1;
                let inner = self.equal(&x, &format!("{b}[{k}]!"), value, seen);
                format!(
                    "Object.keys({a}).length === Object.keys({b}).length && Object.entries({a}).every(([{k}, {x}]) => {k} in {b} && {inner})"
                )
            }
            // Swift's `Dictionary ==`: the same keys (as each map finds them), each with an equal value.
            Ty::Dict(_, value) => {
                let (x, k) = (format!("$x{}", self.eq_vars), format!("$k{}", self.eq_vars));
                self.eq_vars += 1;
                let inner = self.equal(&x, &format!("{b}.get({k})!"), value, seen);
                format!("{a}.size === {b}.size && [...{a}].every(([{k}, {x}]) => {b}.has({k}) && {inner})")
            }
            Ty::Result(ok, err) => {
                let ok = self.equal(&format!("{a}.value"), &format!("{b}.value"), ok, seen);
                let err = self.equal(&format!("{a}.error"), &format!("{b}.error"), err, seen);
                format!("{a}.ok && {b}.ok ? {ok} : !{a}.ok && !{b}.ok ? {err} : false")
            }
            _ => format!("{a} === {b}"),
        }
    }

    /// The module function comparing values of the recursive type `ty`.
    fn eq_helper(&mut self, ty: &Ty) -> String {
        let ts = self.ts_type(ty);
        if let Some((name, _, _)) = self.eq_helpers.iter().find(|(_, t, _)| *t == ts) {
            return name.clone();
        }
        let name = format!("$eq{}", self.eq_helpers.len());
        self.eq_helpers.push((name.clone(), ts, ty.clone()));
        name
    }

    /// The comparison functions the module's recursive types need: each expands
    /// its type once, and its own recursion calls it (or another one) again.
    fn eq_functions(&mut self) -> Frag {
        let mut out = Frag::default();
        let mut index = 0;
        while index < self.eq_helpers.len() {
            let (name, ts, ty) = self.eq_helpers[index].clone();
            let body = self.equal("a", "b", &ty, &mut Vec::new());
            out.s(&format!("function {name}(a: {ts}, b: {ts}): boolean {{\n  return {body};\n}}\n"));
            index += 1;
        }
        out
    }
}

/// Whether emitted text is a plain path (`meta`, `props.meta`, `$view0`), safe to read twice.
fn is_path_text(text: &str) -> bool {
    !text.is_empty() && text.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '$' | '.'))
}

/// `object.name` as a path (`object["a-b"]` when the name is not an identifier).
fn member_path(object: &str, name: &str) -> String {
    if is_ident(name) { format!("{object}.{name}") } else { format!("{object}[{name:?}]") }
}

/// One choice of [`Emitter::select`]: its test (with the statements it needs) and its value.
struct Choice {
    test: Option<(Vec<Frag>, Frag)>,
    value: (Vec<Frag>, Frag),
}

/// A caught value as a JS `Error` (a TS promise may reject with anything).
const TO_ERROR: &str = "$error instanceof Error ? $error : new Error(String($error))";

/// `{ ...x, a: { ...x.a, b: value } }` for `x.a.b = value`; each field's value cast as `casts`
/// gives (`Emitter::mutable_casts`).
fn updated(name: &str, fields: &[String], casts: &[Option<String>], value: Frag) -> Frag {
    let mut out = value;
    for depth in (0..fields.len()).rev() {
        let base = field_path(name, &fields[..depth]);
        let mut wrapped = Frag::of(format!("{{ ...{base}, {}: ", prop_key(&fields[depth])));
        wrapped.f(cast(out, casts.get(depth).and_then(|c| c.as_deref()))).s(" }");
        out = wrapped;
    }
    out
}

/// `value` as a `ty` (`(tags as string[])`, `((a ? b : c) as string[])`), or as it is.
fn cast(value: Frag, ty: Option<&str>) -> Frag {
    let Some(ty) = ty else { return value };
    let value = if cast_operand(&value.text) { value } else { value.wrap("(", ")") };
    value.wrap("(", &format!(" as {ty})"))
}

/// Whether emitted text binds tighter than `as`: a path, a call or an index of one, a literal,
/// a parenthesised expression (nothing at its top level but those).
fn cast_operand(text: &str) -> bool {
    let mut depth = 0i32;
    let mut quote: Option<char> = None;
    let mut escaped = false;
    for c in text.chars() {
        if let Some(q) = quote {
            if escaped {
                escaped = false;
            } else if c == '\\' {
                escaped = true;
            } else if c == q {
                quote = None;
            }
            continue;
        }
        match c {
            '"' | '\'' | '`' => quote = Some(c),
            '(' | '[' | '{' => depth += 1,
            ')' | ']' | '}' => depth -= 1,
            _ if depth == 0 && !(c.is_alphanumeric() || matches!(c, '_' | '$' | '.' | '!')) => return false,
            _ => {}
        }
    }
    !text.is_empty()
}

fn field_path(name: &str, fields: &[String]) -> String {
    let mut out = name.to_string();
    for field in fields {
        out.push('.');
        out.push_str(field);
    }
    out
}

/// Whether `text` names `name` as a whole word.
fn mentions(text: &str, name: &str) -> bool {
    let word = |c: char| c.is_alphanumeric() || c == '_' || c == '$';
    text.match_indices(name).any(|(at, _)| {
        !text[..at].chars().next_back().is_some_and(word)
            && !text[at + name.len()..].chars().next().is_some_and(word)
    })
}

/// Whether the dependency `outer` changes whenever `inner` does (`auth` covers `auth.x`).
fn covers(outer: &str, inner: &str) -> bool {
    outer == inner
        || inner.strip_prefix(outer).is_some_and(|rest| rest.starts_with('.') || rest.starts_with("?."))
}

/// A member cache group: its declarations, then one test of its dependencies.
fn render_memo(group: &MemoGroup) -> Frag {
    let first = group.entries[0].slot;
    let cond = if group.deps.is_empty() {
        format!("$[{first}] === Symbol.for(\"react.memo_cache_sentinel\")")
    } else {
        group
            .deps
            .iter()
            .enumerate()
            .map(|(i, d)| format!("$[{}] !== {d}", group.base + i))
            .collect::<Vec<_>>()
            .join(" || ")
    };
    let mut out = Frag::default();
    for entry in &group.entries {
        out.s(&match &entry.ty {
            Some(ty) => format!("let {}: {ty};\n", entry.name),
            None => format!("let {};\n", entry.name),
        });
    }
    out.s(&format!("if ({cond}) {{\n"));
    for entry in &group.entries {
        for line in &entry.prelude {
            out.f(line.clone()).s("\n");
        }
        out.s(&format!("{} = ", entry.name)).f(entry.value.clone()).s(";\n");
    }
    for (i, d) in group.deps.iter().enumerate() {
        out.s(&format!("$[{}] = {d};\n", group.base + i));
    }
    for entry in &group.entries {
        out.s(&format!("$[{}] = {};\n", entry.slot, entry.name));
    }
    out.s("} else {\n");
    for entry in &group.entries {
        out.s(&format!("{} = $[{}];\n", entry.name, entry.slot));
    }
    out.s("}");
    out
}

/// The array of a range value's `Int`s, `value` a path to it.
fn range_array_text(value: &str, closed: bool) -> String {
    let plus = if closed { " + 1" } else { "" };
    format!(
        "Array.from({{ length: {value}.upperBound - {value}.lowerBound{plus} }}, ($_, i) => {value}.lowerBound + i)"
    )
}

/// `a..<b` or `a...b` (in parentheses or not): its bounds, and whether it is closed.
fn range_of(expr: &Expr) -> Option<(&Expr, &Expr, bool)> {
    match &expr.kind {
        ExprKind::Paren(inner) => range_of(inner),
        ExprKind::Binary(op, lo, hi) if op.is_range() => Some((lo, hi, *op == BinaryOp::Closed)),
        _ => None,
    }
}

/// The literal `0`.
fn is_zero(expr: &Expr) -> bool {
    matches!(expr.kind, ExprKind::Int(0))
}

fn is_path(expr: &Expr) -> bool {
    match &expr.kind {
        ExprKind::Name(_) => true,
        ExprKind::Field(inner, _) => is_path(inner),
        ExprKind::Paren(inner) => is_path(inner),
        _ => false,
    }
}

/// Whether two paths (`a`, `a.b`) name the same value: the same names, field by field.
fn same_path(a: &Expr, b: &Expr) -> bool {
    match (&a.kind, &b.kind) {
        (ExprKind::Paren(a), _) => same_path(a, b),
        (_, ExprKind::Paren(b)) => same_path(a, b),
        (ExprKind::Name(x), ExprKind::Name(y)) => x == y,
        (ExprKind::Field(a, x), ExprKind::Field(b, y)) => x.name == y.name && same_path(a, b),
        _ => false,
    }
}

pub(crate) fn binds(pattern: &Pattern) -> bool {
    match &pattern.kind {
        PatternKind::Bind(_) => true,
        PatternKind::Case { args: Some(args), .. } | PatternKind::Tuple(args) | PatternKind::Or(args) => {
            args.iter().any(binds)
        }
        PatternKind::Record(_) => true,
        _ => false,
    }
}

pub(crate) fn stmt_awaits(stmt: &Stmt) -> bool {
    let mut found = false;
    let mut visit = |e: &Expr| {
        if expr_awaits(e) {
            found = true;
        }
    };
    match &stmt.kind {
        StmtKind::Let(l) => visit(&l.value),
        StmtKind::Deferred(_) => {}
        StmtKind::Var(v) => visit(&v.value),
        StmtKind::Assign(a) => visit(&a.value),
        StmtKind::Return(Some(e)) | StmtKind::Expr(e) => visit(e),
        StmtKind::While(w) => w.cond.exprs().for_each(&mut visit),
        StmtKind::For(f) => visit(&f.iter),
        StmtKind::Guard(g) => {
            for clause in g.cond.clauses() {
                match clause {
                    Cond::Expr(e) | Cond::Let(_, e) | Cond::Case(_, e) => visit(e),
                    Cond::List(_) => {}
                }
            }
        }
        StmtKind::Break(_) | StmtKind::Continue(_) | StmtKind::Fallthrough => {}
        StmtKind::Throw(e) => visit(e),
        StmtKind::Return(None) | StmtKind::Defer(_) | StmtKind::Do(_) | StmtKind::Func(_) => {}
    }
    found
}

/// Whether `expr` awaits (closures are their own).
fn expr_awaits(expr: &Expr) -> bool {
    match &expr.kind {
        ExprKind::Await(_) => true,
        ExprKind::Closure(_) => false,
        ExprKind::Paren(e)
        | ExprKind::Spread(e)
        | ExprKind::Is(e, _)
        | ExprKind::CastAs(e, ..)
        | ExprKind::Unary(_, e)
        | ExprKind::Try(e)
        | ExprKind::Force(e)
        | ExprKind::Throwing(_, e)
        | ExprKind::Field(e, _)
        | ExprKind::OptField(e, _) => expr_awaits(e),
        ExprKind::PartialRange { lo, hi, .. } => [lo, hi].into_iter().flatten().any(|e| expr_awaits(e)),
        ExprKind::Binary(_, a, b)
        | ExprKind::Index(a, b)
        | ExprKind::OptIndex(a, b)
        | ExprKind::KeyPathIndex(a, b) => expr_awaits(a) || expr_awaits(b),
        ExprKind::Ternary(a, b, c) => expr_awaits(a) || expr_awaits(b) || expr_awaits(c),
        ExprKind::Call(call) => expr_awaits(&call.callee) || call.args.iter().any(|a| expr_awaits(&a.value)),
        ExprKind::If(i) => {
            i.cond
                .clauses()
                .iter()
                .any(|c| matches!(c, Cond::Expr(e) | Cond::Let(_, e) | Cond::Case(_, e) if expr_awaits(e)))
                || i.then.stmts.iter().any(stmt_awaits)
        }
        ExprKind::Match(m) => expr_awaits(&m.scrutinee),
        ExprKind::Tuple(items, _) | ExprKind::List(items) => items.iter().any(expr_awaits),
        ExprKind::Record(entries) => entries.iter().any(|e| expr_awaits(e.value())),
        _ => false,
    }
}

fn stmts_assign(stmts: &[Stmt]) -> bool {
    stmts.iter().any(|s| match &s.kind {
        StmtKind::Assign(_) => true,
        StmtKind::Expr(e) | StmtKind::Return(Some(e)) => expr_assigns(e),
        StmtKind::While(w) => stmts_assign(&w.body.stmts),
        StmtKind::For(f) => stmts_assign(&f.body.stmts),
        _ => false,
    })
}

fn expr_assigns(expr: &Expr) -> bool {
    match &expr.kind {
        ExprKind::If(i) => {
            stmts_assign(&i.then.stmts)
                || matches!(i.otherwise.as_deref(), Some(Else::Block(b)) if stmts_assign(&b.stmts))
                || matches!(i.otherwise.as_deref(), Some(Else::If(e)) if expr_assigns(e))
        }
        ExprKind::Match(m) => {
            m.arms.iter().any(|a| matches!(&a.body, ArmBody::Block(b) if stmts_assign(&b.stmts)))
        }
        _ => false,
    }
}

impl<'a> Emitter<'a> {
    // ---- views ----------------------------------------------------------------

    /// What `stmts` read that can change between renders, as the longest member
    /// paths (`auth.isPending`, `prefs.likes`): values are immutable, so a path's
    /// value is the dependency. A method keeps its receiver (`router.push(…)`
    /// depends on `router`); an assigned state is written, not read.
    fn deps(&self, stmts: &[Stmt]) -> Vec<String> {
        let mut out = Vec::new();
        for stmt in stmts {
            self.stmt_deps(stmt, &mut out);
        }
        // `auth` covers `auth.isPending`.
        let all = out.clone();
        out.retain(|d| !all.iter().any(|p| p != d && covers(p, d)));
        out
    }

    fn expr_deps(&self, expr: &Expr) -> Vec<String> {
        let mut out = Vec::new();
        self.collect(expr, &mut out);
        let all = out.clone();
        out.retain(|d| !all.iter().any(|p| p != d && covers(p, d)));
        out
    }

    fn stmt_deps(&self, stmt: &Stmt, out: &mut Vec<String>) {
        match &stmt.kind {
            StmtKind::Let(l) => self.collect(&l.value, out),
            StmtKind::Deferred(_) => {}
            StmtKind::Var(v) => self.collect(&v.value, out),
            StmtKind::Assign(a) => {
                let mut target = &a.target;
                while let ExprKind::Field(inner, _) = &target.kind {
                    target = inner;
                }
                if !matches!(target.kind, ExprKind::Name(_)) {
                    self.collect(&a.target, out);
                }
                // `isOn = v` on a `@Binding`: through the binding the parent passed.
                if let Some(NameRes::Local(local)) = self.ck.names.get(&target.id)
                    && self.ck.locals[*local].kind == LocalKind::Bound
                {
                    Self::push_dep(out, self.local_name(*local));
                }
                self.collect(&a.value, out);
            }
            StmtKind::Return(Some(e)) | StmtKind::Expr(e) => self.collect(e, out),
            StmtKind::Return(None) => {}
            StmtKind::Break(_) | StmtKind::Continue(_) | StmtKind::Fallthrough => {}
            StmtKind::Func(func) => func.body.stmts.iter().for_each(|s| self.stmt_deps(s, out)),
            StmtKind::Defer(b) => b.stmts.iter().for_each(|s| self.stmt_deps(s, out)),
            StmtKind::While(w) => {
                w.cond.exprs().for_each(|e| self.collect(e, out));
                w.body.stmts.iter().for_each(|s| self.stmt_deps(s, out));
            }
            StmtKind::For(f) => {
                self.collect(&f.iter, out);
                f.body.stmts.iter().for_each(|s| self.stmt_deps(s, out));
            }
            StmtKind::Guard(g) => {
                for clause in g.cond.clauses() {
                    match clause {
                        Cond::Expr(e) | Cond::Let(_, e) | Cond::Case(_, e) => self.collect(e, out),
                        Cond::List(_) => {}
                    }
                }
                g.otherwise.stmts.iter().for_each(|s| self.stmt_deps(s, out));
            }
            StmtKind::Throw(e) => self.collect(e, out),
            StmtKind::Do(d) => {
                d.body.stmts.iter().for_each(|s| self.stmt_deps(s, out));
                d.catches.iter().flat_map(|c| &c.body.stmts).for_each(|s| self.stmt_deps(s, out));
            }
        }
    }

    /// The emitted path of a reactive read (`auth`, `auth.isPending`, `post?.title`).
    fn dep_path(&self, expr: &Expr) -> Option<String> {
        let view = self.view.as_ref()?;
        match &expr.kind {
            // A `@Transparent` struct's field is the struct's value: its path is the object's.
            ExprKind::Field(object, name) | ExprKind::OptField(object, name)
                if self.ck.fields.get(&expr.id) == Some(&FieldRes::Field)
                    && self.transparent_read(object, &name.name) =>
            {
                self.dep_path(object)
            }
            ExprKind::Name(_) => match self.source_local(expr.id) {
                Some(local) if view.versions.contains_key(&local) => Some(view.versions[&local].clone()),
                Some(local) if view.reactive.contains(&local) => Some(self.local_name(local)),
                _ => None,
            },
            // A model's field: the field itself, which its store replaces when it changes.
            ExprKind::Field(object, name)
                if self.ck.fields.get(&expr.id) == Some(&FieldRes::Field)
                    && is_ident(&name.name)
                    && self.source_local(object.id).is_some_and(|l| view.versions.contains_key(&l)) =>
            {
                let local = self.source_local(object.id)?;
                Some(format!("{}.{}", self.local_name(local), name.name))
            }
            // A TS value's field read as a dependency with `?.`: the cache's test runs at every
            // render, before any guard the read sits behind (`if !(job?.url) { return }` then
            // `job.id`), and Bloom does not know when TS's value is there.
            ExprKind::Field(object, name)
                if self.ck.fields.get(&expr.id) == Some(&FieldRes::Field) && is_ident(&name.name) =>
            {
                // Under a narrowed name (`item.draft.id` in the `else` of `if item.origin ==
                // "server"`), the read is there only where the narrowing holds, and the cache's
                // test runs before it: the name itself is the dependency.
                if let Some(root) = self.narrowed_root(object) {
                    return self.dep_path(root);
                }
                let dot =
                    if matches!(self.expr_ty(object), Ty::Foreign(_) | Ty::Option(_)) { "?." } else { "." };
                self.dep_path(object).map(|p| format!("{p}{dot}{}", name.name))
            }
            // `query.data?.count` is `length` in JS: a respelled member is no path, and its
            // object is the dependency (the raw `?.count` would never change).
            ExprKind::OptField(object, name)
                if is_ident(&name.name)
                    && matches!(self.ck.fields.get(&expr.id), None | Some(FieldRes::Field)) =>
            {
                self.dep_path(object).map(|p| format!("{p}?.{}", name.name))
            }
            ExprKind::Paren(inner) => self.dep_path(inner),
            _ => None,
        }
    }

    /// The narrowed name a member chain starts from (`item` in `item.draft`, narrowed by a tag
    /// test): its reads are valid only where the narrowing holds. An optional's `!= none`
    /// narrowing is left out (its reads are `?.` already).
    fn narrowed_root<'e>(&self, expr: &'e Expr) -> Option<&'e Expr> {
        match &expr.kind {
            ExprKind::Field(object, _) | ExprKind::OptField(object, _) | ExprKind::Paren(object) => {
                self.narrowed_root(object)
            }
            ExprKind::Name(_) => matches!(
                self.ck.names.get(&expr.id),
                Some(NameRes::Local(local)) if self.narrowed_from.contains_key(local)
                    && !matches!(self.ck.locals[*self.narrowed_from.get(local).expect("checked")].ty, Ty::Option(_))
            )
            .then_some(expr),
            _ => None,
        }
    }

    /// The local a name reads, through its narrowings: `sliceKey` inside `if sliceKey != none`
    /// (or `if x is T`) is a local of its own, which changes exactly when the one it narrows
    /// does. A dependency is the narrowed one, which the cache's test can read.
    fn source_local(&self, id: ExprId) -> Option<LocalId> {
        let Some(NameRes::Local(mut local)) = self.ck.names.get(&id).cloned() else { return None };
        while let Some(original) = self.narrowed_from.get(&local) {
            local = *original;
        }
        Some(local)
    }

    fn push_dep(out: &mut Vec<String>, dep: String) {
        if !out.contains(&dep) {
            out.push(dep);
        }
    }

    fn collect(&self, expr: &Expr, out: &mut Vec<String>) {
        if let Some(path) = self.dep_path(expr) {
            Self::push_dep(out, path);
            return;
        }
        let mut go = |e: &Expr| self.collect(e, out);
        match &expr.kind {
            ExprKind::Binding(_) => {
                if let Some((local, fields)) = self.ck.bindings.get(&expr.id)
                    && self.view.as_ref().is_some_and(|v| v.reactive.contains(local))
                {
                    Self::push_dep(out, field_path(&self.local_name(*local), fields));
                }
            }
            ExprKind::Str { parts, .. } => parts.iter().for_each(|p| {
                if let StrPart::Interp(e) = p {
                    go(e);
                }
            }),
            ExprKind::Paren(e)
            | ExprKind::Spread(e)
            | ExprKind::Is(e, _)
            | ExprKind::CastAs(e, ..)
            | ExprKind::Unary(_, e)
            | ExprKind::Await(e)
            | ExprKind::Try(e)
            | ExprKind::Force(e)
            | ExprKind::Throwing(_, e)
            | ExprKind::Field(e, _)
            | ExprKind::OptField(e, _) => go(e),
            ExprKind::Tuple(items, _) | ExprKind::List(items) => items.iter().for_each(go),
            ExprKind::Record(entries) => entries.iter().for_each(|e| go(e.value())),
            ExprKind::Map(entries) => entries.iter().for_each(|(k, v)| {
                go(k);
                go(v);
            }),
            ExprKind::PartialRange { lo, hi, .. } => [lo, hi].into_iter().flatten().for_each(|e| go(e)),
            ExprKind::Binary(_, a, b)
            | ExprKind::Index(a, b)
            | ExprKind::OptIndex(a, b)
            | ExprKind::KeyPathIndex(a, b) => {
                go(a);
                go(b);
            }
            ExprKind::Ternary(a, b, c) => {
                go(a);
                go(b);
                go(c);
            }
            ExprKind::Call(call) => {
                // `.task` and `.onChange` run in effects: the render reads only their receiver.
                if let (Some(CallRes::Task | CallRes::OnChange(_)), ExprKind::Field(receiver, _)) =
                    (self.ck.calls.get(&expr.id), &call.callee.kind)
                {
                    go(receiver);
                    return;
                }
                // A method reads its receiver whole.
                match &call.callee.kind {
                    ExprKind::Field(receiver, _) | ExprKind::OptField(receiver, _) => go(receiver),
                    _ => go(&call.callee),
                }
                call.args.iter().for_each(|a| go(&a.value));
                if let Some(trailing) = &call.trailing {
                    trailing.body.iter().for_each(|s| self.stmt_deps(s, out));
                }
            }
            ExprKind::Closure(c) => c.body.iter().for_each(|s| self.stmt_deps(s, out)),
            ExprKind::Task(b) => b.stmts.iter().for_each(|s| self.stmt_deps(s, out)),
            ExprKind::If(i) => {
                for clause in i.cond.clauses() {
                    match clause {
                        Cond::Expr(e) | Cond::Let(_, e) | Cond::Case(_, e) => self.collect(e, out),
                        Cond::List(_) => {}
                    }
                }
                i.then.stmts.iter().for_each(|s| self.stmt_deps(s, out));
                match i.otherwise.as_deref() {
                    Some(Else::If(e)) => self.collect(e, out),
                    Some(Else::Block(b)) => b.stmts.iter().for_each(|s| self.stmt_deps(s, out)),
                    None => {}
                }
            }
            ExprKind::Match(m) => {
                self.collect(&m.scrutinee, out);
                for arm in &m.arms {
                    if let Some(g) = &arm.guard {
                        self.collect(g, out);
                    }
                    match &arm.body {
                        ArmBody::Expr(e) => self.collect(e, out),
                        ArmBody::Block(b) => b.stmts.iter().for_each(|s| self.stmt_deps(s, out)),
                    }
                }
            }
            _ => {}
        }
    }

    /// Whether `expr` reads a name the body itself binds (a `for` item, an `if let`,
    /// a closure parameter): such a subtree is cached with its parent, never alone.
    fn reads_body_local(&self, expr: &Expr) -> bool {
        let Some(body) = self.body_span else { return false };
        let mut found = false;
        crate::check::walk_names(expr, &mut |_, id| {
            if let Some(NameRes::Local(local)) = self.ck.names.get(&id) {
                let span = self.ck.locals[*local].span;
                if span.start >= body.start && span.end <= body.end {
                    found = true;
                }
            }
        });
        found
    }

    /// A child cached on its own when it reads less than its parent (React
    /// Compiler style): `(changed ? (… , $[n] = child) : $[n])`, lazy, so it
    /// keeps its identity (and the runtime skips it) when only the parent's
    /// other dependencies change.
    fn scoped_child(&mut self, expr: &Expr) -> Frag {
        let Some(parent) = self.scope.clone() else { return self.child(expr) };
        // A conditional keeps its slot; its branches are cached on their own. A name is
        // already one value (a member `let` is cached where it is defined): no slot of its own,
        // nor for a view that calls nothing (`liked ? RiHeartFill : RiHeartLine`, references to
        // components), whether or not the components' declarations resolve.
        if matches!(expr.kind, ExprKind::If(_) | ExprKind::Match(_) | ExprKind::Name(_))
            || !contains_call(expr)
            || self.reads_body_local(expr)
        {
            return self.child(expr);
        }
        if self.hoistable(expr) {
            return self.expr(expr);
        }
        let deps = self.expr_deps(expr);
        let narrower = !deps.is_empty()
            && deps.iter().all(|d| parent.iter().any(|p| covers(p, d)))
            && !(deps.len() == parent.len() && deps.iter().all(|d| parent.contains(d)));
        // A leaf (a node and its modifiers, no child view) that reads its one dependency once
        // costs about what its test does: built with its parent, it takes no slots.
        if !narrower || (deps.len() == 1 && self.leaf_node(expr) && self.reactive_reads(expr) == 1) {
            return self.child(expr);
        }
        self.scope = Some(deps.clone());
        let value = self.child(expr);
        self.scope = Some(parent);
        let view = self.view.as_mut().expect("a view");
        let base = view.slots;
        view.slots += deps.len() + 1;
        let slot = base + deps.len();
        let cond = deps
            .iter()
            .enumerate()
            .map(|(i, d)| format!("$[{}] !== {d}", base + i))
            .collect::<Vec<_>>()
            .join(" || ");
        let stores: String =
            deps.iter().enumerate().map(|(i, d)| format!("$[{}] = {d}, ", base + i)).collect();
        let mut out = Frag::of(format!("({cond} ? ({stores}$[{slot}] = "));
        out.f(value).s(&format!(") : $[{slot}])"));
        out
    }

    /// A node and its modifiers with no view among their arguments, no builder and no closure.
    fn leaf_node(&self, expr: &Expr) -> bool {
        let ExprKind::Call(call) = &expr.kind else { return false };
        // Its arguments are cheap to compute again: reads, literals and operators, no call. A view
        // read by name (a component, `RiHeartFill`; a prop holding one) is a reference, cheap as
        // any read: whether a TS component's declaration resolves (Bloom's built `lib`) must not
        // change the memo the view compiles to.
        let plain = call.trailing.is_none()
            && call.args.iter().all(|a| {
                let mut cheap =
                    !matches!(self.ck.types.get(&a.value.id), Some(Ty::View(_))) || !contains_call(&a.value);
                crate::analysis::walk_expr(&a.value, &mut |node| {
                    let crate::analysis::Node::Expr(e) = node else { return };
                    // A computed property (an extension's, a witness's) is a call too.
                    let computed = matches!(e.kind, ExprKind::Field(..) | ExprKind::OptField(..))
                        && !matches!(
                            self.ck.fields.get(&e.id),
                            None | Some(
                                FieldRes::Field
                                    | FieldRes::Index(_)
                                    | FieldRes::EnumCase(..)
                                    | FieldRes::Prop { .. }
                            )
                        );
                    if computed
                        || matches!(e.kind, ExprKind::Call(_) | ExprKind::Closure(_) | ExprKind::Await(_))
                    {
                        cheap = false;
                    }
                });
                cheap
            });
        match self.ck.calls.get(&expr.id) {
            Some(CallRes::Node(_)) => plain,
            Some(CallRes::Modifier { .. }) => match &call.callee.kind {
                ExprKind::Field(receiver, _) => plain && self.leaf_node(receiver),
                _ => false,
            },
            _ => false,
        }
    }

    /// How many times `expr` reads a value that can change between renders.
    fn reactive_reads(&self, expr: &Expr) -> usize {
        let Some(view) = self.view.as_ref() else { return 0 };
        let mut count = 0;
        crate::check::walk_names(expr, &mut |_, id| {
            if self.source_local(id).is_some_and(|local| view.reactive.contains(&local)) {
                count += 1;
            }
        });
        count
    }

    /// The expressions of `item` that are the same value on every evaluation:
    /// literals, names defined at module scope (before the item), closures that
    /// read only those, and node, modifier, component, struct and enum-case
    /// calls of static parts. One walk, bottom-up.
    fn static_exprs(&self, item: &Item) -> HashSet<ExprId> {
        let mut statics = HashSet::default();
        let mut decided = HashSet::default();
        crate::analysis::walk_item(item, &mut |node| {
            if let crate::analysis::Node::Expr(expr) = node
                && !decided.contains(&expr.id)
            {
                self.mark_static(expr, &mut statics, &mut decided);
            }
        });
        statics
    }

    fn mark_static(&self, expr: &Expr, statics: &mut HashSet<ExprId>, decided: &mut HashSet<ExprId>) -> bool {
        let mut go = |e: &Expr| self.mark_static(e, statics, decided);
        let is_static = match &expr.kind {
            // A token written by its Swift name (`.black.opacity(0.6)`) is its string.
            _ if self.ck.swift_tokens.contains_key(&expr.id) => true,
            // A gradient's stop is `{ color, location }` of its arguments.
            ExprKind::Call(stop) if self.ck.gradient_stops.contains(&expr.id) => {
                stop.args.iter().fold(true, |all, a| go(&a.value) & all)
            }
            ExprKind::Int(_)
            | ExprKind::Float(_)
            | ExprKind::Bool(_)
            | ExprKind::None
            | ExprKind::Unit
            | ExprKind::ImplicitMember(_)
            | ExprKind::KeyPath { .. } => true,
            ExprKind::Str { parts, .. } => parts.iter().all(|p| match p {
                StrPart::Text(_) => true,
                StrPart::Interp(e) => go(e),
            }),
            ExprKind::Name(_) => self.module_name(expr.id),
            ExprKind::Paren(e) | ExprKind::Spread(e) | ExprKind::Unary(_, e) => go(e),
            ExprKind::Field(object, _) => {
                matches!(self.ck.fields.get(&expr.id), Some(FieldRes::EnumCase(..))) || go(object)
            }
            ExprKind::Binary(_, a, b) => go(a) & go(b),
            ExprKind::Tuple(items, _) | ExprKind::List(items) => {
                items.iter().fold(true, |all, e| go(e) & all)
            }
            ExprKind::Record(entries) => entries.iter().fold(true, |all, e| go(e.value()) & all),
            ExprKind::Closure(c) => {
                let mut only = !stmts_assign(&c.body);
                crate::check::walk_stmts(&c.body, &mut |_, id| {
                    if !self.module_name(id) {
                        only = false;
                    }
                });
                only
            }
            ExprKind::Call(call) => {
                let node = matches!(
                    self.ck.calls.get(&expr.id),
                    Some(
                        CallRes::Node(_)
                            | CallRes::Modifier { .. }
                            | CallRes::Component
                            | CallRes::View { .. }
                            | CallRes::EnumCase(..)
                            | CallRes::Struct(_)
                    )
                );
                // A view or function called by name is defined before the item (a view declared
                // below it is not there yet when the module constant is built).
                let callee = match &call.callee.kind {
                    ExprKind::Field(receiver, _) => go(receiver),
                    ExprKind::Name(_) => self.module_name(call.callee.id),
                    _ => true,
                };
                let args = call.args.iter().fold(true, |all, a| go(&a.value) & all);
                let trailing = call.trailing.as_ref().is_none_or(|c| {
                    let mut all = true;
                    for stmt in &c.body {
                        match &stmt.kind {
                            StmtKind::Expr(e) => all &= go(e),
                            _ => all = false,
                        }
                    }
                    all && (self.ck.closures.get(&c.span).is_some_and(|i| i.builder) || {
                        let mut only = !stmts_assign(&c.body);
                        crate::check::walk_stmts(&c.body, &mut |_, id| only &= self.module_name(id));
                        only
                    })
                });
                // A stateful `.modifier(Gate())` (and the `Gate()` it is given) runs once per
                // render, at the top of the view applying it: never a module constant.
                let stateful = self.ck.view_modifiers.get(&expr.id) == Some(&true)
                    || matches!(self.ck.types.get(&expr.id), Some(Ty::View(Some("viewModifier"))));
                node && callee && args && trailing && !stateful
            }
            _ => false,
        };
        decided.insert(expr.id);
        if is_static {
            statics.insert(expr.id);
        }
        is_static
    }

    /// Whether the name read at `id` is defined at module scope before the item being emitted.
    fn module_name(&self, id: ExprId) -> bool {
        match self.ck.names.get(&id) {
            Some(NameRes::Local(local)) => {
                let info = &self.ck.locals[*local];
                let defined = match info.kind {
                    LocalKind::Import { .. } | LocalKind::Component { .. } | LocalKind::ModuleFn => true,
                    // The file's own, declared above: an imported view or constant may not be
                    // there yet when the module loads (an import cycle, a `jest.mock` without it),
                    // so a tree calling it is built where it is drawn.
                    LocalKind::ModuleConst | LocalKind::View => {
                        self.own_items.contains(&info.name) && info.span.start < self.item_start
                    }
                    _ => false,
                };
                defined && info.frame == 0
            }
            None => !self.ck.bindings.contains_key(&id),
        }
    }

    /// A static node chain: built once, at module scope.
    fn hoistable(&self, expr: &Expr) -> bool {
        // A DOM node is one element, in one place: built where it is drawn, never shared, in a
        // view's body or in a function that returns one (`func caption() -> some View`).
        !self.in_dom_view()
            && self.options.renderer != crate::Renderer::Dom
            && !self.in_static
            && self.statics.contains(&expr.id)
            && matches!(
                self.ck.calls.get(&expr.id),
                Some(CallRes::Node(_) | CallRes::Modifier { .. } | CallRes::Component | CallRes::View { .. })
            )
    }

    /// `expr` (a static chain) as a module constant; the same tree twice is one constant.
    fn hoist(&mut self, expr: &Expr) -> Frag {
        self.in_static = true;
        let outer = self.hoisting.replace(expr.id);
        let value = self.child(expr);
        self.hoisting = outer;
        self.in_static = false;
        if let Some(name) = self.hoisted_trees.get(&value.text) {
            return Frag::of(name.clone());
        }
        let name = format!("$view{}", self.hoisted_trees.len());
        self.hoisted_trees.insert(value.text.clone(), name.clone());
        let mut decl = Frag::of(format!("const {name} = "));
        decl.f(value).s(";");
        self.hoisted.push(decl);
        Frag::of(name)
    }

    /// A node's argument: a view is a child that may be cached on its own.
    fn node_arg(&mut self, value: &Expr) -> Frag {
        if matches!(self.ck.types.get(&value.id), Some(Ty::View(_)))
            && !matches!(value.kind, ExprKind::If(_) | ExprKind::Match(_))
        {
            self.scoped_child(value)
        } else {
            self.expr(value)
        }
    }

    /// A member's cache: `name` computed by `prelude; value`, again only when a dependency
    /// changed. Right after another on the same dependencies, it joins that one's test (three
    /// `t(…)` strings keyed on `t` are one `if`, not three).
    fn push_memo(
        &mut self,
        name: String,
        ty: Option<String>,
        deps: &[String],
        prelude: Vec<Frag>,
        value: Frag,
    ) {
        let depth = self.bufs.len();
        let len = self.bufs.last().map_or(0, Vec::len);
        let joins = self.memo_group.as_ref().is_some_and(|g| {
            g.deps == deps
                && g.depth == depth
                && g.index + 1 == len
                && self.bufs.last().and_then(|b| b.last()).map(|f| &f.text) == Some(&render_memo(g).text)
        });
        let view = self.view.as_mut().expect("a view");
        if joins {
            let slot = view.slots;
            view.slots += 1;
            let group = self.memo_group.as_mut().expect("joins");
            group.entries.push(MemoEntry { name, ty, prelude, value, slot });
            let rendered = render_memo(group);
            let index = group.index;
            self.bufs.last_mut().expect("a buffer")[index] = rendered;
            return;
        }
        let base = view.slots;
        view.slots += deps.len() + 1;
        let group = MemoGroup {
            deps: deps.to_vec(),
            base,
            entries: vec![MemoEntry { name, ty, prelude, value, slot: base + deps.len() }],
            depth,
            index: len,
        };
        self.push_stmt(render_memo(&group));
        self.memo_group = Some(group);
    }

    /// `name` computed by `prelude; value`, again only when a dependency changed.
    fn memo(
        &mut self,
        name: &str,
        ty: Option<String>,
        deps: &[String],
        prelude: Vec<Frag>,
        value: Frag,
    ) -> Frag {
        let dep_names: Vec<String> = deps.to_vec();
        let view = self.view.as_mut().expect("a view");
        let base = view.slots;
        view.slots += dep_names.len() + 1;
        let slot = base + dep_names.len();
        let cond = if dep_names.is_empty() {
            format!("$[{slot}] === Symbol.for(\"react.memo_cache_sentinel\")")
        } else {
            dep_names
                .iter()
                .enumerate()
                .map(|(i, d)| format!("$[{}] !== {d}", base + i))
                .collect::<Vec<_>>()
                .join(" || ")
        };
        let mut out = Frag::of(match ty {
            Some(ty) => format!("let {name}: {ty};\n"),
            None => format!("let {name};\n"),
        });
        out.s(&format!("if ({cond}) {{\n"));
        for line in prelude {
            out.f(line).s("\n");
        }
        out.s(&format!("{name} = ")).f(value).s(";\n");
        for (i, d) in dep_names.iter().enumerate() {
            out.s(&format!("$[{}] = {d};\n", base + i));
        }
        out.s(&format!("$[{slot}] = {name};\n}} else {{\n{name} = $[{slot}];\n}}"));
        out
    }

    /// A hook function (`func useX`): its top-level `let`s are memoised in one `$c` cache on
    /// their exact dependencies, as a view's members are, so the `useMemo`s and `useCallback`s
    /// the codemod kept (plain `let`s after `crate::memo`) cost no hook slot each, as the React
    /// Compiler's own cache for a custom hook did. A `let` that calls a hook, and one cheap
    /// enough to compute again, stay plain; a function with nothing to cache has no cache.
    fn hook_function(&mut self, f: &FnDecl) -> Frag {
        let within = |outer: Span, inner: Span| outer.start <= inner.start && inner.end <= outer.end;
        let values: Vec<Span> = f
            .body
            .stmts
            .iter()
            .filter_map(|s| if let StmtKind::Let(l) = &s.kind { Some(l.value.span) } else { None })
            .collect();
        // A module function's own frame is the one inside the module's (0): its closures' are deeper.
        let own: Vec<LocalId> = (0..self.ck.locals.len())
            .filter(|l| self.ck.locals[*l].frame == 1 && within(f.span, self.ck.locals[*l].span))
            .collect();
        // What can change between calls: the parameters and what the body binds. Not a value's
        // own locals (a branch's `let`, a match arm's binding), out of scope at the cache's test,
        // and not a closure's.
        let reactive = own
            .into_iter()
            .filter(|l| {
                let local = &self.ck.locals[*l];
                !values.iter().any(|v| within(*v, local.span))
            })
            .collect();
        // A value a statement then writes in place (`m.set(k, v)`, `o.x = 1`) is a new one on
        // every call, as written: never cached.
        let mut mutated = HashSet::default();
        for stmt in &f.body.stmts {
            let target = match &stmt.kind {
                StmtKind::Assign(a) => &a.target,
                StmtKind::Expr(Expr { kind: ExprKind::Call(call), .. }) => match &call.callee.kind {
                    ExprKind::Field(receiver, _) | ExprKind::OptField(receiver, _) => &**receiver,
                    _ => continue,
                },
                _ => continue,
            };
            let mut root = target;
            while let ExprKind::Field(inner, _)
            | ExprKind::OptField(inner, _)
            | ExprKind::Index(inner, _)
            | ExprKind::OptIndex(inner, _)
            | ExprKind::Paren(inner)
            | ExprKind::Force(inner) = &root.kind
            {
                root = inner;
            }
            if let Some(NameRes::Local(local)) = self.ck.names.get(&root.id) {
                mutated.insert(self.ck.locals[*local].span);
            }
        }
        self.view = Some(ViewState {
            slots: 0,
            reactive,
            setters: HashMap::default(),
            versions: HashMap::default(),
            menu: false,
            live: HashSet::default(),
        });
        self.memo_group = None;
        self.hook_fn = Some(HookFn { depth: 0, mutated });
        let out = self.function(f, None);
        self.hook_fn = None;
        self.view = None;
        self.memo_group = None;
        out
    }

    /// A hook function's body: its cache, when a `let` took a slot, then its statements.
    fn hook_body(&mut self, stmts: &[Stmt], tail: Tail) -> Frag {
        self.bufs.push(Vec::new());
        self.stmts(stmts, tail, None);
        let lines = self.bufs.pop().expect("the hook function's body");
        let slots = self.view.as_ref().map_or(0, |v| v.slots);
        let mut out = Frag::of("{\n");
        if slots > 0 {
            self.import_name("react/compiler-runtime", "c");
            out.s(&format!("\"use no memo\";\nconst $ = $c({slots});\n"));
        }
        out.reserve_lines(&lines);
        for line in lines {
            out.f(line).s("\n");
        }
        out.s("}");
        out
    }

    /// A hook function's top-level `let`: cached on its dependencies, as a view's `let` member.
    fn hook_let(&mut self, stmt: &Stmt, l: &LetStmt) {
        let mut spans = Vec::new();
        bound_spans(&l.pattern, &mut spans);
        let locals: Vec<LocalId> =
            spans.iter().filter_map(|span| self.ck.locals.iter().position(|x| x.span == *span)).collect();
        let hook = self.ck.hook_lets.contains(&l.span);
        let deps = self.expr_deps(&l.value);
        let mutated = self.hook_fn.as_ref().is_some_and(|h| spans.iter().any(|s| h.mutated.contains(s)));
        // A model (a class) is written in place: one is never cached, and a value that reads a
        // whole one (`model.total()`) is computed again on every call. A closure reads it when called.
        let class = locals.iter().any(|x| self.is_class(&self.ck.locals[*x].ty));
        let view = self.view.as_ref().expect("a hook function");
        let reads_model = !matches!(l.value.kind, ExprKind::Closure(_))
            && view
                .reactive
                .iter()
                .any(|x| self.is_class(&self.ck.locals[*x].ty) && deps.contains(&self.local_name(*x)));
        let constant = !hook && deps.is_empty() && !mutated && !class;
        if hook
            || trivial(&l.value)
            || mutated
            || class
            || reads_model
            || locals.is_empty()
            || l.pattern.kind == PatternKind::Wildcard
        {
            self.stmt(stmt);
        } else {
            self.bufs.push(Vec::new());
            let value = self.value_expr(&l.value);
            let prelude = self.bufs.pop().expect("the value");
            let (name, destructure) = match &l.pattern.kind {
                PatternKind::Bind(name) => (self.bound_name(name), false),
                _ => (self.temp(), true),
            };
            let annotation = l.ty.as_ref().and_then(|t| self.ck.type_exprs.get(&t.span).cloned());
            // Typed as declared, else as the checker typed it. Not an untyped TS value (`unknown`
            // in TS) nor a closure, whose Bloom type TS's can be narrower than (`() => void` for
            // `() -> Unit?`): the assignments type those.
            let closure = matches!(l.value.kind, ExprKind::Closure(_));
            let ty = match annotation {
                Some(ty) => Some(ty),
                None if destructure || closure || self.ck.claim_only.contains(&locals[0]) => None,
                None => Some(self.ck.locals[locals[0]].ty.clone()),
            };
            let ty = ty.map(|t| self.ts_type(&t)).filter(|t| t != "unknown");
            self.push_memo(name.clone(), ty, &deps, prelude, value);
            if destructure {
                let target = self.binding_target(&l.pattern);
                self.push_stmt(Frag::at(stmt.span, format!("const {target} = {name};")));
            }
        }
        // The same value on every call: what reads it does not depend on it.
        if constant {
            let view = self.view.as_mut().expect("a hook function");
            let all = &self.ck.locals;
            view.reactive.retain(|x| !spans.contains(&all[*x].span));
        }
    }

    /// Whether `ty` is a class's instance (a reference, written in place), or an optional one.
    fn is_class(&self, ty: &Ty) -> bool {
        match ty {
            Ty::Adt(def, _) => self.ck.defs[*def].class.is_some(),
            Ty::Option(inner) => self.is_class(inner),
            _ => false,
        }
    }

    /// `struct X: MenuActions` / `struct X: MenuContent` (2.0), once its props and members are
    /// in the buffer: `actions(function X(props) { …; return { tag: action } })` or
    /// `menu(function X(props) { …; return rows })`, as the TS wrote them. The stored `let`s
    /// are the props, a member may call a hook, and `body` is the result.
    fn menu_decl(
        &mut self,
        item: &Item,
        v: &ViewDecl,
        props_decl: Frag,
        props_name: &str,
        no_props: bool,
    ) -> Frag {
        match v.kind {
            ViewKind::MenuActions => self.stmts(&v.body.stmts, Tail::Return, None),
            _ => {
                let mut rows = Vec::new();
                for stmt in &v.body.stmts {
                    match &stmt.kind {
                        StmtKind::Let(_) | StmtKind::Var(_) => self.stmt(stmt),
                        _ => rows.extend(self.children(std::slice::from_ref(stmt))),
                    }
                }
                let value = match rows.len() {
                    1 if !rows[0].text.starts_with("...") => rows.pop().expect("one row"),
                    _ => Frag::join(rows, ", ").wrap("[", "]"),
                };
                let mut line = Frag::of("return ");
                line.f(value).s(";");
                self.push_stmt(line);
            }
        }
        let lines = self.bufs.pop().expect("the menu's body");
        self.view = None;
        let plain = if v.kind == ViewKind::MenuActions { "actions" } else { "menu" };
        // `let actions = usePostActions(post)` beside it is the module's name too: renamed.
        let wrapper = if self.names.contains(plain) { format!("${plain}") } else { plain.to_string() };
        if wrapper == plain {
            self.import_name(LANGUAGE, plain);
        } else {
            self.import_name(LANGUAGE, &format!("{plain} as {wrapper}"));
        }
        let mut body = Frag::default();
        body.reserve_lines(&lines);
        for line in lines {
            body.f(line).s("\n");
        }
        let param = if no_props {
            String::new()
        } else {
            format!("{}: {props_name}{}", self.props_param(), self.generics(&v.generics))
        };
        let generics = self.shaped_generics(&v.generics, v.span);
        let export = if item.visibility.exported(self.options.modules) { "export " } else { "" };
        let name = &v.name.name;
        let mut out = props_decl;
        out.mark(item.span)
            .s(&format!("{export}const {name} = {wrapper}(function {name}{generics}({param}) {{\n"))
            .f(body)
            .s("});\n");
        self.view_generics.clear();
        out
    }

    fn view_decl(&mut self, index: usize, item: &Item, v: &ViewDecl) -> Frag {
        let info = self.ck.views.get(&index).cloned().unwrap_or_default();
        let mut setters = HashMap::default();
        for locals in &info.members {
            for local in locals {
                if self.ck.locals[*local].kind == LocalKind::State {
                    let plain = format!("set{}", capitalised(&self.ck.locals[*local].name));
                    let name = if self.names.contains(&plain) { format!("${plain}") } else { plain };
                    setters.insert(*local, name);
                }
            }
        }
        // The props, and a name for their whole value (`..props: P`), are what a render reads.
        let reactive = info.props.iter().chain(self.ck.whole_props.iter()).copied().collect();
        // A modifier's body is built per call, with no memo cache of its own, as a menu's is.
        let menu = v.kind.is_menu() || v.kind == ViewKind::Modifier;
        let live = if self.options.renderer == crate::Renderer::Dom {
            HashSet::default()
        } else {
            self.live_states(v, &info.members)
        };
        self.view = Some(ViewState { slots: 0, reactive, setters, versions: HashMap::default(), menu, live });
        self.memo_group = None;
        self.bufs.push(Vec::new());
        // Props.
        let export = if !item.visibility.exported(self.options.modules)
            || matches!(v.kind, ViewKind::Screen | ViewKind::Layout)
        {
            ""
        } else {
            "export "
        };
        let mut props_name = format!("{}Props", v.name.name);
        let mut props_decl = Frag::default();
        // A generic view (`struct ProfileGridList<T: ProfileGridEntry>: View`): a generic body
        // and props type, and a witness prop for each protocol bound.
        let generic = !v.generics.is_empty();
        let witness_props = self.witness_params(v.span, &v.generics);
        self.view_generics = self.shaped_generics(&v.generics, v.span);
        // A route's props read from its URL (`routeParams`): each one's name and kind.
        let mut route_params: Vec<(String, &'static str)> = Vec::new();
        if !info.props.is_empty() || !witness_props.is_empty() {
            let params = v.params.as_deref().unwrap_or_default();
            let mut fields = Vec::new();
            let mut targets = Vec::new();
            let mut extends = Vec::new();
            let mut spreads = info.spreads.iter();
            let mut props = info.props.iter();
            for param in params {
                if param.spread {
                    // `..Props`: the interface extends it; its fields are destructured.
                    let Some((ty, range)) = spreads.next() else { continue };
                    let defaults: Vec<FieldDefault> = match ty {
                        Ty::Adt(def, _) => {
                            self.ck.defs[*def].fields().iter().map(|f| f.default.clone()).collect()
                        }
                        _ => Vec::new(),
                    };
                    // A TS interface is extended; a Bloom struct's fields are written out,
                    // those with a default optional.
                    let ts = matches!(ty, Ty::Adt(def, _) if matches!(self.ck.defs[*def].origin, Origin::Ts { .. }));
                    if ts {
                        extends.push(self.ts_type(ty));
                    }
                    for (index, local) in info.props[range.clone()].iter().enumerate() {
                        props.next();
                        if !ts {
                            let optional = if defaults.get(index).is_some_and(|d| *d != FieldDefault::None) {
                                "?"
                            } else {
                                ""
                            };
                            let prop_ty = self.ck.locals[*local].ty.clone();
                            fields.push(format!(
                                "  readonly {}{optional}: {};",
                                prop_key(&self.ck.locals[*local].name),
                                self.ts_type(&prop_ty)
                            ));
                        }
                        let mut target = Frag::of(self.local_name(*local));
                        match defaults.get(index) {
                            Some(FieldDefault::Expr(id)) => {
                                if let Some(value) = self.default_expr(*id) {
                                    target.s(" = ").f(value);
                                }
                            }
                            Some(FieldDefault::Literal(text)) => {
                                target.s(&format!(" = {text}"));
                            }
                            _ => {}
                        }
                        targets.push(target);
                    }
                    continue;
                }
                let Some(local) = props.next() else { break };
                let mut ty = self.ck.locals[*local].ty.clone();
                if self.ck.locals[*local].kind == LocalKind::Bound {
                    ty = Ty::Binding(Box::new(ty));
                }
                if let Some(kind) = route_param_kind(&ty, param.default.is_some()) {
                    route_params.push((param.name.name.clone(), kind));
                }
                let optional = if param.default.is_some() { "?" } else { "" };
                fields.push(format!(
                    "  readonly {}{optional}: {};",
                    prop_key(&param.name.name),
                    self.ts_type(&ty)
                ));
                let mut target = Frag::of(js_name(&param.name.name));
                if let Some(default) = &param.default {
                    target.s(" = ").f(self.expr(default));
                }
                targets.push(target);
            }
            for witness in &witness_props {
                fields.push(format!("  readonly {witness};"));
                let name = witness.split(':').next().unwrap_or_default();
                targets.push(Frag::of(name));
            }
            if fields.is_empty() && !extends.is_empty() {
                // Only spreads: the props are their type, under the name it has.
                props_name = extends.join(" & ");
            } else {
                if extends.contains(&props_name) {
                    // `view PostCard(..PostCardProps, …)`: its own name is taken.
                    props_name = format!("{}ViewProps", v.name.name);
                }
                let extends = if extends.is_empty() {
                    String::new()
                } else {
                    format!(" extends {}", extends.join(", "))
                };
                let generics = self.shaped_generics(&v.generics, v.span);
                props_decl = Frag::of(format!(
                    "{export}interface {props_name}{generics}{extends} {{\n{}\n}}\n",
                    fields.join("\n")
                ));
            }
            let mut line = Frag::of("const ");
            line.f(Frag::join(targets, ", ").wrap("{ ", " }")).s(&format!(" = {};", self.props_param()));
            self.push_stmt(line);
        }
        // A component that goes somewhere (`navigate(…)`) reads its router once, as a TSX
        // component's `useRouter()`: a view drawn inline (no hook) keeps its presses' navigator.
        self.view_router = !v.kind.is_menu()
            && v.kind != ViewKind::Modifier
            && self.navigates(item, false)
            && !self.inlinable(index, v);
        if self.view_router {
            self.import_name(ROUTER, "useNavigator");
            self.push_stmt(Frag::of(format!("const {ROUTER_VAR} = useNavigator();")));
        }
        let observed = self.ck.observed.get(&index).cloned().unwrap_or_default();
        self.subscribe(&observed, &info.props);
        for (member, locals) in v.members.iter().zip(&info.members) {
            self.member(member, locals);
            self.subscribe(&observed, locals);
        }
        // A view with a handle (`public func focus()`): the ref a caller's `.ref(r)` passes holds
        // those functions, the current ones of each render.
        let handle =
            (v.kind == ViewKind::View).then(|| self.ck.view_handles.get(&v.name.name).cloned()).flatten();
        let forwards =
            v.members.iter().any(|m| matches!(m, Member::State(s) if s.attr == StateAttr::Forwarded));
        if let Some(Ty::Adt(def, _)) = &handle
            && !forwards
        {
            let wanted: Vec<String> = self.ck.defs[*def].fields().iter().map(|f| f.name.clone()).collect();
            let mut entries = Vec::new();
            let mut deps = Vec::new();
            for (member, locals) in v.members.iter().zip(&info.members) {
                if let Member::Fn(f) = member
                    && wanted.contains(&f.name.name)
                    && let Some(local) = locals.first()
                {
                    let read = self.local_name(*local);
                    let key = js_name(&f.name.name);
                    entries.push(if read == key { key } else { format!("{key}: {read}") });
                    if !read.starts_with('$') {
                        deps.push(read);
                    }
                }
            }
            self.import_name("react", "useImperativeHandle");
            self.push_stmt(Frag::of(format!(
                "useImperativeHandle($ref, () => ({{ {} }}), [{}]);",
                entries.join(", "),
                deps.join(", ")
            )));
        }
        if v.kind.is_menu() {
            return self.menu_decl(
                item,
                v,
                props_decl,
                &props_name,
                info.props.is_empty() && witness_props.is_empty(),
            );
        }
        // Tasks: one effect each, with an `AbortController`.
        let root = v
            .body
            .stmts
            .iter()
            .rev()
            .find_map(|s| if let StmtKind::Expr(e) = &s.kind { Some(e) } else { None });
        if let Some(root) = root {
            for (call, watched) in self.effects(root) {
                match watched {
                    Some(ty) => self.change_effect(call, &ty),
                    None => self.task_effect(call),
                }
            }
        }
        if v.kind == ViewKind::Modifier {
            let has_props = !info.props.is_empty() || !witness_props.is_empty();
            return self.modifier_decl(item, v, props_decl, &props_name, has_props);
        }
        // A stateless view whose body is one node: no component of its own (`inlineView`).
        if self.inlinable(index, v) {
            return self.inline_view(item, v, props_decl, &props_name, !info.props.is_empty());
        }
        // The stateful modifiers its body applies, called here, and what the body then reads.
        let applied = self.hoist_modifiers(&v.body);
        // The body, cached on what it reads.
        let mut deps = self.deps(&v.body.stmts);
        deps.extend(applied);
        // The view's router: a press built with it is built again when it changes.
        if self.view_router {
            deps.push(ROUTER_VAR.to_string());
        }
        self.bufs.push(Vec::new());
        self.scope = Some(deps.clone());
        self.body_span = Some(v.body.span);
        let mut value = Frag::default();
        for stmt in &v.body.stmts {
            match &stmt.kind {
                StmtKind::Expr(expr) => value = self.child(expr),
                _ => self.stmt(stmt),
            }
        }
        self.scope = None;
        self.body_span = None;
        let prelude = self.bufs.pop().expect("the body");
        if deps.is_empty() && prelude.is_empty() && is_ident(&value.text) {
            // A body that is a hoisted tree (or a module constant) is already one value: no cache.
            let mut line = Frag::of("return ");
            line.f(value).s(";");
            self.push_stmt(line);
        } else {
            let tree = self.temp();
            let memo = self.memo(&tree, None, &deps, prelude, value);
            self.push_stmt(memo);
            self.push_stmt(Frag::of(format!("return {tree};")));
        }
        let lines = self.bufs.pop().expect("the view");
        let slots = self.view.take().expect("the view").slots;
        self.view_router = false;
        let mut body = Frag::of("\"use no memo\";\n");
        if slots > 0 {
            self.import_name("react/compiler-runtime", "c");
            body.s(&format!("const $ = $c({slots});\n"));
        }
        body.reserve_lines(&lines);
        for line in lines {
            body.f(line).s("\n");
        }
        let has_props = !info.props.is_empty() || !witness_props.is_empty();
        let own_props = format!("{props_name}{}", self.generics(&v.generics));
        let param = if has_props { format!("{}: {own_props}", self.props_param()) } else { String::new() };
        let generics = self.shaped_generics(&v.generics, v.span);
        let name = &v.name.name;
        let (wrapper, module, prefix) = match v.kind {
            ViewKind::View => (
                if handle.is_some() { "handleView" } else { "view" },
                LANGUAGE,
                format!(
                    "{}const {name} = ",
                    if !item.visibility.exported(self.options.modules) { "" } else { "export " }
                ),
            ),
            ViewKind::Screen | ViewKind::Layout if v.surface.is_some() && self.named_screens => (
                if v.kind == ViewKind::Screen { "screen" } else { "layout" },
                ROUTER,
                format!(
                    "{}const {name} = ",
                    if !item.visibility.exported(self.options.modules) { "" } else { "export " }
                ),
            ),
            // One built as a value in the file is bound to its name too (`const Loading = …;
            // export default Loading;`), where it is mounted.
            ViewKind::Screen | ViewKind::Layout if self.screens.contains(name.as_str()) => (
                if v.kind == ViewKind::Screen { "screen" } else { "layout" },
                ROUTER,
                format!("const {name} = "),
            ),
            // A route whose props are its URL's params: bound to its name, the default export
            // is it reading them (`routeParams`).
            ViewKind::Screen | ViewKind::Layout if !route_params.is_empty() && !self.named_screens => (
                if v.kind == ViewKind::Screen { "screen" } else { "layout" },
                ROUTER,
                format!("const {name} = "),
            ),
            ViewKind::Screen => ("screen", ROUTER, "export default ".to_string()),
            ViewKind::Layout => ("layout", ROUTER, "export default ".to_string()),
            ViewKind::MenuActions | ViewKind::MenuContent => unreachable!("emitted by `menu_decl`"),
            ViewKind::Modifier => unreachable!("emitted by `modifier_decl`"),
        };
        self.import_name(module, wrapper);
        let mut out = props_decl;
        let param = match &handle {
            Some(ty) => {
                let ts = self.ts_type(ty);
                // `export type FieldHandle = { … }`, for a TS caller's `useRef<FieldHandle>`.
                if !prefix.is_empty() && prefix.starts_with("export ") {
                    out.s(&format!("export type {name}Handle = {ts};\n"));
                }
                let props =
                    if param.is_empty() { "_props: Record<string, never>".to_string() } else { param };
                format!("{props}, $ref: import(\"react\").Ref<{ts}>")
            }
            None => param,
        };
        out.mark(item.span)
            .s(&format!("{prefix}{wrapper}(function {name}{generics}({param}) {{\n"))
            .f(body)
            .s("}");
        let props_name = self.erased_props(&props_name, &v.generics, v.span);
        if let Some(equal) =
            v.members.iter().find_map(|m| if let Member::Equal(e) = m { Some(e) } else { None })
            && v.kind == ViewKind::View
        {
            let body = self.block_body(&equal.body.stmts, Tail::Return, None);
            out.mark(equal.span).s(&format!(
                ", ({}: {props_name}, {}: {props_name}): boolean => ",
                js_name(&equal.old.name),
                js_name(&equal.new.name)
            ));
            out.f(body);
        }
        out.s(")");
        // `view()` erases a generic body to its bounds: the factory is cast back to generic
        // (a type only; one component, as for any view).
        if generic && v.kind == ViewKind::View {
            self.type_imports.entry(LANGUAGE.into()).or_default().insert("ComposedView".into());
            out.s(&format!(" as {generics}({param}) => ComposedView"));
        }
        out.s(";\n");
        self.view_generics.clear();
        // `pub default view`: the module's default export too.
        if v.kind == ViewKind::View && item.visibility == Visibility::PubDefault {
            out.s(&format!("export default {name};\n"));
        }
        // A route bound to its name (built as a value here): still the module's default export,
        // reading its props from its URL when it has some.
        if matches!(v.kind, ViewKind::Screen | ViewKind::Layout)
            && !(v.surface.is_some() && self.named_screens)
            && (!route_params.is_empty() && !self.named_screens || self.screens.contains(name.as_str()))
        {
            if route_params.is_empty() || self.named_screens {
                out.s(&format!("export default {name};\n"));
            } else {
                self.import_name(ROUTER, "routeParams");
                let kinds: Vec<String> = route_params
                    .iter()
                    .map(|(param, kind)| format!("{}: {}", prop_key(param), string_literal(kind)))
                    .collect();
                out.s(&format!("export default routeParams({name}, {{ {} }});\n", kinds.join(", ")));
            }
        }
        out
    }

    /// Whether a view is drawn in its caller's tree, with no component (fiber) of its own: a
    /// `struct X: View` that holds nothing (no `@State`, environment, `let` member, method,
    /// effect, comparator or observed model, so its body calls no hook) and whose body is one
    /// node: a chain with no `.task`/`.onChange` and no `.id()` of its own (its key is its
    /// caller's). Its semantics are a view's: the body is built from the props it is called
    /// with, and the modifiers chained on it apply around its body (`inlineView`). A generic
    /// view keeps its component (its witnesses are props).
    /// The stateful `.modifier(X(…))` calls of a body (outside closures and rows, B0422), in order.
    fn stateful_modifiers<'b>(&self, body: &'b Block) -> Vec<&'b Expr> {
        let mut out = Vec::new();
        for stmt in &body.stmts {
            crate::analysis::walk_stmt(stmt, &mut |node| {
                if let crate::analysis::Node::Expr(e) = node
                    && self.ck.view_modifiers.get(&e.id) == Some(&true)
                {
                    out.push(e);
                }
            });
        }
        out
    }

    /// Calls each stateful modifier a body applies, once per render, before the body:
    /// `const $mod0 = Gate({ … });` (its state is the view's, as a hook's is). The names, which
    /// the body reads.
    fn hoist_modifiers(&mut self, body: &Block) -> Vec<String> {
        let mut names = Vec::new();
        for use_site in self.stateful_modifiers(body) {
            let ExprKind::Call(call) = &use_site.kind else { continue };
            let Some(arg) = call.args.first() else { continue };
            let name = format!("$mod{}", self.modifier_names.len());
            let mut line = Frag::at(arg.value.span, format!("const {name} = "));
            line.f(self.expr(&arg.value)).s(";");
            self.push_stmt(line);
            self.modifier_names.insert(use_site.id, name.clone());
            names.push(name);
        }
        names
    }

    /// `struct Gate: ViewModifier` (2.0), once its props and members are in the buffer:
    /// `function Gate(props) { …members; return (content) => body; }`. A stateless one is called
    /// where it is applied (`Gate({ … })(view)`); a stateful one once per render at the top of the
    /// view applying it, so its members' hooks are that view's. Either way its result is the
    /// view's place in the tree: a screen's root keeps the chrome `content` declares, or the one
    /// the body's other view declares (`.topToolbar(false)` hides the top toolbar and its toolbar).
    fn modifier_decl(
        &mut self,
        item: &Item,
        v: &ViewDecl,
        props_decl: Frag,
        props_name: &str,
        has_props: bool,
    ) -> Frag {
        self.hoist_modifiers(&v.body);
        self.bufs.push(Vec::new());
        let mut value = Frag::default();
        for stmt in &v.body.stmts {
            match &stmt.kind {
                StmtKind::Expr(expr) => value = self.child(expr),
                _ => self.stmt(stmt),
            }
        }
        let prelude = self.bufs.pop().expect("the modifier's body");
        let child = self.ts_type(&Ty::View(None));
        // What `.modifier(…)` is applied to: a view node, which takes modifiers.
        self.type_imports.entry(LANGUAGE.into()).or_default().insert("ComposedView".into());
        let content = v.content.as_ref().map_or_else(|| "content".to_string(), |c| js_name(&c.name));
        let mut closure = Frag::of(format!("return ({content}: ComposedView): {child} => "));
        if prelude.is_empty() {
            closure.f(value.wrap("(", ")")).s(";");
        } else {
            closure.s("{\n");
            for line in prelude {
                closure.f(line).s("\n");
            }
            closure.s("return ").f(value).s(";\n};");
        }
        self.push_stmt(closure);
        let lines = self.bufs.pop().expect("the modifier");
        let slots = self.view.take().expect("the modifier").slots;
        let mut body = Frag::of("\"use no memo\";\n");
        if slots > 0 {
            self.import_name("react/compiler-runtime", "c");
            body.s(&format!("const $ = $c({slots});\n"));
        }
        body.reserve_lines(&lines);
        for line in lines {
            body.f(line).s("\n");
        }
        // Every prop with a default: `Card()` passes none.
        let defaulted = v.params.iter().flatten().all(|p| p.default.is_some());
        let param = if has_props {
            format!(
                "{}: {props_name}{}{}",
                self.props_param(),
                self.generics(&v.generics),
                if defaulted { " = {}" } else { "" }
            )
        } else {
            String::new()
        };
        let generics = self.shaped_generics(&v.generics, v.span);
        let export = if item.visibility.exported(self.options.modules) { "export " } else { "" };
        let name = &v.name.name;
        let mut out = props_decl;
        out.mark(item.span)
            .s(&format!(
                "{export}function {name}{generics}({param}): ({content}: ComposedView) => {child} {{\n"
            ))
            .f(body)
            .s("}\n");
        self.view_generics.clear();
        out
    }

    /// Whether `item` holds a `navigate(…)` (`called`: one called, `navigate(…)()`).
    fn navigates(&self, item: &Item, called: bool) -> bool {
        let mut found = false;
        crate::analysis::walk_item(item, &mut |node| {
            if let crate::analysis::Node::Expr(e) = node
                && self.is_navigate(e, called)
            {
                found = true;
            }
        });
        found
    }

    /// Whether `body` calls a `navigate(…)` (`navigate(…)()`).
    fn navigates_called(&self, body: &Block) -> bool {
        let mut found = false;
        for stmt in &body.stmts {
            crate::analysis::walk_stmt(stmt, &mut |node| {
                if let crate::analysis::Node::Expr(e) = node
                    && self.is_navigate(e, true)
                {
                    found = true;
                }
            });
        }
        found
    }

    fn is_navigate(&self, e: &Expr, called: bool) -> bool {
        let navigate = |x: &Expr| matches!(self.ck.calls.get(&x.id), Some(CallRes::Navigate));
        match &e.kind {
            ExprKind::Call(call) if called => navigate(&call.callee),
            _ if !called => navigate(e),
            _ => false,
        }
    }

    fn inlinable(&self, index: usize, v: &ViewDecl) -> bool {
        if v.kind != ViewKind::View || !v.generics.is_empty() || !v.members.is_empty() {
            return false;
        }
        // `navigate(…)()` in a handler goes through the view's router, a hook: a component.
        if self.navigates_called(&v.body) {
            return false;
        }
        if !self.stateful_modifiers(&v.body).is_empty() {
            return false;
        }
        if self.ck.observed.get(&index).is_some_and(|o| !o.is_empty()) {
            return false;
        }
        let [stmt] = v.body.stmts.as_slice() else { return false };
        let StmtKind::Expr(root) = &stmt.kind else { return false };
        if !matches!(root.kind, ExprKind::Call(_))
            || !matches!(self.ck.types.get(&root.id), Some(Ty::View(_)))
        {
            return false;
        }
        if !self.effects(root).is_empty() {
            return false;
        }
        // The root's own `.id()` would be its key in the caller's list.
        let mut current = root;
        while let ExprKind::Call(call) = &current.kind {
            match &call.callee.kind {
                ExprKind::Field(receiver, name) => {
                    if name.name == "id"
                        && matches!(self.ck.calls.get(&current.id), Some(CallRes::Modifier { .. }))
                    {
                        return false;
                    }
                    current = receiver;
                }
                _ => break,
            }
        }
        true
    }

    /// `inlineView(function X(props) { return <body>; })`: the body built where the view is
    /// called, with no memo cache (the caller's caches the call) and no hook.
    fn inline_view(
        &mut self,
        item: &Item,
        v: &ViewDecl,
        props_decl: Frag,
        props_name: &str,
        has_props: bool,
    ) -> Frag {
        let StmtKind::Expr(root) = &v.body.stmts[0].kind else {
            unreachable!("an inlinable body is one node")
        };
        self.body_span = Some(v.body.span);
        let value = self.child(root);
        self.body_span = None;
        let mut line = Frag::of("return ");
        line.f(value).s(";");
        self.push_stmt(line);
        let lines = self.bufs.pop().expect("the view");
        let slots = self.view.take().expect("the view").slots;
        debug_assert_eq!(slots, 0, "an inlined view has no memo cache");
        let mut body = Frag::of("\"use no memo\";\n");
        body.reserve_lines(&lines);
        for line in lines {
            body.f(line).s("\n");
        }
        self.import_name(LANGUAGE, "inlineView");
        let name = &v.name.name;
        let export = if item.visibility.exported(self.options.modules) { "export " } else { "" };
        let param = if has_props { format!("{}: {props_name}", self.props_param()) } else { String::new() };
        let mut out = props_decl;
        out.mark(item.span)
            .s(&format!("{export}const {name} = inlineView(function {name}({param}) {{\n"))
            .f(body)
            .s("});\n");
        self.view_generics.clear();
        if item.visibility == Visibility::PubDefault {
            out.s(&format!("export default {name};\n"));
        }
        out
    }

    /// What an `id:` re-runs for, as effect dependencies: a tuple's values each, so
    /// `id: (a, b)` is `[a, b]` and not a fresh array every render.
    fn dep_values(&mut self, id: &Expr) -> Vec<Frag> {
        match &id.kind {
            ExprKind::Tuple(values, _) => values.iter().map(|v| self.expr(v)).collect(),
            ExprKind::Paren(inner) => self.dep_values(inner),
            _ => vec![self.expr(id)],
        }
    }

    /// `effect { … }`: one `useEffect` on its reads (or `id:`); the `defer`s at its
    /// top are the cleanup it returns, last first.
    fn effect(&mut self, e: &EffectDecl) {
        // `.onScreenFocus`/`.onScreenBlur`: the router's `useScreenFocus` (expo-router's
        // `useFocusEffect`, a deck panel's own on the web), which runs the latest body each time
        // the screen comes into focus and its cleanup each time it loses it.
        let hook = if e.focus {
            self.import_name(ROUTER, "useScreenFocus");
            "useScreenFocus"
        } else {
            self.import_name("react", "useEffect");
            "useEffect"
        };
        let deps = match &e.id {
            // `id: ()` (`.onAppear`): once, after the first render.
            Some(Expr { kind: ExprKind::Unit, .. }) => Vec::new(),
            Some(id) => self.dep_values(id),
            None => self.deps(&e.body.stmts).into_iter().map(Frag::of).collect(),
        };
        enum Cleanup {
            Named(String),
            Inline(Frag),
        }
        let mut cleanups = Vec::new();
        self.bufs.push(Vec::new());
        let stmts = &e.body.stmts;
        for (index, stmt) in stmts.iter().enumerate() {
            let StmtKind::Defer(block) = &stmt.kind else {
                self.stmt(stmt);
                continue;
            };
            let body = self.block_body(&block.stmts, Tail::Discard, None);
            if stmts[index..].iter().all(|s| matches!(s.kind, StmtKind::Defer(_))) {
                cleanups.push(Cleanup::Inline(body));
            } else {
                // A cleanup set before more work: named where it is, returned at the end.
                let name = self.temp();
                let mut line = Frag::at(stmt.span, format!("const {name} = () => "));
                line.f(body).s(";");
                self.push_stmt(line);
                cleanups.push(Cleanup::Named(name));
            }
        }
        let lines = self.bufs.pop().expect("the effect");
        let mut out = Frag::at(e.keyword, format!("{hook}(() => {{\n"));
        out.reserve_lines(&lines);
        for line in lines {
            out.f(line).s("\n");
        }
        match cleanups.len() {
            0 => {}
            1 => match cleanups.pop().expect("one") {
                Cleanup::Named(name) => {
                    out.s(&format!("return {name};\n"));
                }
                Cleanup::Inline(body) => {
                    out.s("return () => ").f(body).s(";\n");
                }
            },
            _ => {
                out.s("return () => {\n");
                for cleanup in cleanups.into_iter().rev() {
                    match cleanup {
                        Cleanup::Named(name) => out.s(&format!("{name}();\n")),
                        Cleanup::Inline(body) => out.f(body).s("\n"),
                    };
                }
                out.s("};\n");
            }
        }
        if e.focus {
            out.s("});");
        } else {
            out.s("}, ").f(Frag::join(deps, ", ").wrap("[", "]")).s(");");
        }
        self.push_stmt(out);
    }

    /// A `@State` instance's callbacks given again on each render (`crate::refresh`): the
    /// runtime's `useLatest(state, { field: value })`, a plain write of fields that never notify.
    fn state_refresh(&mut self, span: Span, name: &str, value: &Expr) {
        let refreshes = crate::refresh::state_refreshes(self.ck, value);
        if refreshes.is_empty() {
            return;
        }
        self.import_name(LANGUAGE, "useLatest");
        let mut fields = Vec::new();
        for (field, value) in refreshes {
            let value = match value {
                crate::refresh::RefreshValue::Arg(e) => self.expr(e),
                crate::refresh::RefreshValue::Trailing(c) => self.closure(c),
            };
            let mut entry = Frag::of(format!("{}: ", prop_key(&field)));
            entry.f(value);
            fields.push(entry);
        }
        let mut line = Frag::at(span, format!("useLatest({name}, {{ "));
        line.f(Frag::join(fields, ", ")).s(" });");
        self.push_stmt(line);
    }

    fn member(&mut self, member: &Member, locals: &[LocalId]) {
        match member {
            Member::Effect(e) => self.effect(e),
            // `memo`'s comparator: the second argument of `view()`.
            Member::Equal(_) => {}
            Member::State(state) => {
                let local = locals[0];
                let ty = self.ck.locals[local].ty.clone();
                let ts = self.ts_type(&ty);
                let name = self.local_name(local);
                let line = match state.attr {
                    StateAttr::Namespace => {
                        self.import_name(
                            bloom_language_compiler::entries::module_of("useNamespace"),
                            "useNamespace",
                        );
                        Frag::at(state.span, format!("const {name} = useNamespace();"))
                    }
                    // `@Forwarded let ref`: the caller's ref, `forwardRef`'s second argument.
                    StateAttr::Forwarded => Frag::at(
                        state.span,
                        format!("const {} = $ref;", js_name(&self.ck.locals[local].name)),
                    ),
                    StateAttr::Ref => {
                        self.import_name("react", "useRef");
                        let raw = js_name(&self.ck.locals[local].name);
                        if self.is_view_ref(local) {
                            let inner = match &ty {
                                Ty::Option(inner) => self.ts_type(inner),
                                other => self.ts_type(other),
                            };
                            Frag::at(state.span, format!("const {raw} = useRef<{inner} | null>(null);"))
                        } else {
                            let mut line = Frag::at(state.span, format!("const {raw} = useRef<{ts}>("));
                            line.f(self.expr(&state.value)).s(");");
                            line
                        }
                    }
                    // `@State private var id = UniqueID()`: React's `useId()`, never set.
                    StateAttr::State if self.ck.unique_ids.contains(&state.value.id) => {
                        let mut line = Frag::at(state.span, format!("const {name} = "));
                        line.f(self.expr(&state.value)).s(";");
                        line
                    }
                    StateAttr::State => {
                        let live = self.view.as_ref().is_some_and(|v| v.live.contains(&local));
                        let setter = self.setter(local);
                        let value = self.expr(&state.value);
                        let constant = matches!(
                            state.value.kind,
                            ExprKind::Int(_)
                                | ExprKind::Float(_)
                                | ExprKind::Bool(_)
                                | ExprKind::None
                                | ExprKind::Str { .. }
                        );
                        // A state an async function or a `Task` reads: its live value beside it.
                        let mut line = if live {
                            self.import_name(LANGUAGE, "useLiveState");
                            Frag::at(
                                state.span,
                                format!("const [{name}, {setter}, {name}$live] = useLiveState<{ts}>("),
                            )
                        } else {
                            self.import_name("react", "useState");
                            Frag::at(state.span, format!("const [{name}, {setter}] = useState<{ts}>("))
                        };
                        if constant {
                            line.f(value);
                        } else {
                            line.s("() => ").f(
                                // An object literal as the arrow's body is parenthesised (`{`
                                // would open a block): a record's (`{ title: "" }`), a call's, a
                                // dictionary's (`[:]`), any value written as one.
                                if value.text.starts_with('{') { value.wrap("(", ")") } else { value },
                            );
                        }
                        line.s(");");
                        line
                    }
                    StateAttr::List => {
                        self.import_name(DATA, "useList");
                        let mut line = Frag::at(state.span, format!("const {name} = useList("));
                        line.f(self.expr(&state.value)).s(");");
                        line
                    }
                    StateAttr::Record => {
                        self.import_name(DATA, "useRecord");
                        let mut line = Frag::at(state.span, format!("const {name} = useRecord("));
                        // `Post.record(id)` reads the entity `Post` at `id`.
                        match &state.value.kind {
                            ExprKind::Call(call) if matches!(&call.callee.kind, ExprKind::Field(_, m) if m.name == "record") =>
                            {
                                let ExprKind::Field(entity, _) = &call.callee.kind else { unreachable!() };
                                let mut values = vec![self.expr(entity)];
                                values.extend(self.args(call));
                                line.f(Frag::join(values, ", "));
                            }
                            _ => {
                                line.f(self.expr(&state.value));
                            }
                        }
                        line.s(");");
                        line
                    }
                    // `@Environment(\.openURL)`: the system's action (SwiftUI's `OpenURLAction`), a
                    // function, the same in every render: no hook, no dependency.
                    StateAttr::Env if self.open_url(state) => {
                        self.import_name(LANGUAGE, "openURLAction");
                        Frag::at(state.span, format!("const {name} = openURLAction;"))
                    }
                    StateAttr::Env => {
                        let own_hook = self.ck.env_keys.get(&state.span) == Some(&None)
                            && matches!(&state.value.kind, ExprKind::KeyPath { path, .. }
                                if path.first().is_some_and(|p| matches!(p.name.as_str(), "locale" | "pathname" | "safeAreaInsets" | "contentInsets")));
                        if !own_hook {
                            self.import_name(LANGUAGE, "useEnvironment");
                        }
                        let mut line = Frag::at(state.span, format!("const {name} = useEnvironment("));
                        // `@Environment(\.k)`: the key in scope, or a built-in value's.
                        match (self.ck.env_keys.get(&state.span).copied(), &state.value.kind) {
                            (Some(Some(key)), _) => {
                                let mut key = self.local_name(key);
                                // `@Environment(\.session) var session`: the key under another name.
                                if key == name {
                                    let alias = format!("$env_{key}");
                                    self.hoisted.push(Frag::of(format!("const {alias} = {key};")));
                                    key = alias;
                                }
                                line.s(&key);
                            }
                            // `@Environment(\.locale)`: the provider's locale, `useLocale()`.
                            (Some(None), ExprKind::KeyPath { path, .. })
                                if path.first().is_some_and(|p| p.name == "locale") =>
                            {
                                self.import_name(LANGUAGE, "useLocale");
                                line = Frag::at(state.span, format!("const {name} = useLocale("));
                            }
                            // `@Environment(\.pathname)`: the route's path, the router's `usePathname()`
                            // (expo-router's, a deck panel's own on the web), under a name no import of
                            // the file's takes.
                            (Some(None), ExprKind::KeyPath { path, .. })
                                if path.first().is_some_and(|p| p.name == "pathname") =>
                            {
                                self.import_name(ROUTER, "usePathname as $usePathname");
                                line = Frag::at(state.span, format!("const {name} = $usePathname("));
                            }
                            // `@Environment(\.safeAreaInsets)`: the device's insets as `EdgeInsets`.
                            (Some(None), ExprKind::KeyPath { path, .. })
                                if path.first().is_some_and(|p| p.name == "safeAreaInsets") =>
                            {
                                self.import_name(LANGUAGE, "useSafeAreaEdgeInsets");
                                line = Frag::at(state.span, format!("const {name} = useSafeAreaEdgeInsets("));
                            }
                            // `@Environment(\.contentInsets)`: the safe area plus the screen's chrome.
                            (Some(None), ExprKind::KeyPath { path, .. })
                                if path.first().is_some_and(|p| p.name == "contentInsets") =>
                            {
                                self.import_name(LANGUAGE, "useContentEdgeInsets");
                                line = Frag::at(state.span, format!("const {name} = useContentEdgeInsets("));
                            }
                            (Some(None), ExprKind::KeyPath { path, .. }) => {
                                self.import_name(LANGUAGE, "environmentValues");
                                let key = path.first().map_or("", |p| p.name.as_str()).to_string();
                                line.s(&member_path("environmentValues", &key));
                            }
                            _ => {
                                line.f(self.expr(&state.value));
                            }
                        }
                        line.s(");");
                        line
                    }
                };
                self.push_stmt(line);
                if state.attr == StateAttr::State && !self.ck.unique_ids.contains(&state.value.id) {
                    self.state_refresh(state.span, &name, &state.value);
                }
                // A forwarded ref is the caller's, which may change (a callback ref): reactive.
                if !matches!(state.attr, StateAttr::Ref | StateAttr::Namespace) && !self.open_url(state) {
                    self.view.as_mut().expect("a view").reactive.insert(local);
                }
            }
            Member::Let(l) => {
                let kind = locals.first().map(|l| self.ck.locals[*l].kind.clone());
                let annotation = l.ty.as_ref().and_then(|t| self.ck.type_exprs.get(&t.span).cloned());
                let deps = self.expr_deps(&l.value);
                let hook = kind == Some(LocalKind::Hook) || self.ck.hook_lets.contains(&l.span);
                let target = self.binding_target(&l.pattern);
                let menu = self.view.as_ref().is_some_and(|v| v.menu);
                if hook || menu || trivial(&l.value) {
                    let value = self.expr(&l.value);
                    let annotation =
                        annotation.map(|ty| format!(": {}", self.ts_type(&ty))).unwrap_or_default();
                    let head = if l.pattern.kind == PatternKind::Wildcard {
                        String::new()
                    } else {
                        format!("const {target}{annotation} = ")
                    };
                    let mut line = Frag::at(l.span, head);
                    line.f(value).s(";");
                    self.push_stmt(line);
                    if hook || !deps.is_empty() {
                        self.view.as_mut().expect("a view").reactive.extend(locals.iter().copied());
                    }
                    return;
                }
                self.bufs.push(Vec::new());
                let value = self.expr(&l.value);
                let prelude = self.bufs.pop().expect("the value");
                let (name, destructure) = match &l.pattern.kind {
                    PatternKind::Bind(name) => (js_name(&name.name), false),
                    _ => (self.temp(), true),
                };
                // One optional only by a guard TS says never fires (`viewPost?.id`) declares no
                // type: TS's own (`string`) is what the assignment gives it.
                let ty = locals
                    .first()
                    .filter(|l| !destructure && !self.ck.claim_only.contains(l))
                    .map(|l| self.ck.locals[*l].ty.clone())
                    .or(annotation);
                let ty = ty.map(|t| self.ts_type(&t));
                self.push_memo(name.clone(), ty, &deps, prelude, value);
                if destructure && l.pattern.kind != PatternKind::Wildcard {
                    self.push_stmt(Frag::of(format!("const {target} = {name};")));
                }
                if !deps.is_empty() {
                    self.view.as_mut().expect("a view").reactive.extend(locals.iter().copied());
                }
            }
            Member::Fn(f) => {
                let local = locals[0];
                let deps = self.deps(&f.body.stmts);
                let mut reads_view = self.fn_reads_view(f);
                if !reads_view && mentions_param(&self.ck.locals[local].ty) {
                    // Hoisted out of a generic view: it declares the view's type parameters.
                    self.arrow_generics = Some(self.view_generics.clone());
                }
                let mut function = self.function(f, Some(()));
                self.arrow_generics = None;
                // One that reads a witness of the view's (`$w_T_Titled`, `item.title` of a
                // `T: Titled`) reads the view: it stays in it, where the witness is.
                if !reads_view && reads_outer_witness(&function.text, &f.generics) {
                    reads_view = true;
                    function = self.function(f, Some(()));
                }
                let name = js_name(&f.name.name);
                if !reads_view {
                    // A handler that reads nothing of its view is a module function.
                    let hoisted = format!("${}", f.name.name);
                    let mut decl = Frag::of(format!("const {hoisted} = "));
                    decl.f(function).s(";");
                    self.hoisted.push(decl);
                    self.hoisted_names.insert(self.ck.locals[local].span, hoisted);
                    return;
                }
                let ty = self.ck.locals[local].ty.clone();
                let ts = self.ts_type(&ty);
                if self.view.as_ref().is_some_and(|v| v.menu) {
                    let mut line = Frag::of(format!("const {name}: {ts} = "));
                    line.f(function).s(";");
                    self.push_stmt(line);
                    self.view.as_mut().expect("a view").reactive.insert(local);
                    return;
                }
                self.push_memo(name, Some(ts), &deps, Vec::new(), function);
                if !deps.is_empty() {
                    self.view.as_mut().expect("a view").reactive.insert(local);
                }
            }
        }
    }

    /// Whether a member `fn` reads a member, a prop or a state of its view.
    fn fn_reads_view(&self, f: &FnDecl) -> bool {
        let mut reads = false;
        crate::check::walk_stmts(&f.body.stmts, &mut |_, id| {
            let local = match self.ck.names.get(&id) {
                Some(NameRes::Local(local)) => Some(*local),
                _ => self.ck.bindings.get(&id).map(|(l, _)| *l),
            };
            if let Some(local) = local {
                let info = &self.ck.locals[local];
                if info.view.is_some() && !(info.span.start >= f.span.start && info.span.end <= f.span.end) {
                    reads = true;
                }
            }
        });
        reads || stmts_assign(&f.body.stmts) || self.writes_view(f)
    }

    /// Whether `f` writes a state, binding or other local of its view anywhere in its body,
    /// a closure's included (`Task { status = "done" }`): its setter is the view's, so `f`
    /// stays in the view.
    fn writes_view(&self, f: &FnDecl) -> bool {
        self.ck.assigns.iter().any(|(span, res)| {
            let local = match res {
                AssignRes::State { local, .. }
                | AssignRes::Var { local, .. }
                | AssignRes::Place { local, .. }
                | AssignRes::Bound { local } => *local,
                _ => return false,
            };
            let info = &self.ck.locals[local];
            span.start >= f.span.start
                && span.end <= f.span.end
                && info.view.is_some()
                && !(info.span.start >= f.span.start && info.span.end <= f.span.end)
        })
    }

    /// The `.task` and `.onChange` calls of the body's root chain, in the order
    /// they are written; an `.onChange` with the type it watches.
    fn effects<'e>(&self, root: &'e Expr) -> Vec<(&'e Call, Option<Ty>)> {
        let mut out = Vec::new();
        let mut current = root;
        while let ExprKind::Call(call) = &current.kind {
            match self.ck.calls.get(&current.id) {
                Some(CallRes::Task) => out.push((call, None)),
                Some(CallRes::OnChange(ty)) => out.push((call, Some(ty.clone()))),
                _ => {}
            }
            match &call.callee.kind {
                ExprKind::Field(receiver, _) => current = receiver,
                _ => break,
            }
        }
        out.reverse();
        out
    }

    fn task_effect(&mut self, call: &Call) {
        let Some(trailing) = &call.trailing else { return };
        self.import_name("react", "useEffect");
        let signal = "$signal".to_string();
        let saved = self.signal.replace(signal.clone());
        self.live_depth += 1;
        let body = self.block_body(&trailing.body, Tail::Discard, Some(&signal));
        self.live_depth -= 1;
        self.signal = saved;
        let deps: Vec<Frag> = call.args.iter().flat_map(|a| self.dep_values(&a.value)).collect();
        let mut line = Frag::at(
            call.callee.span,
            "useEffect(() => {\nconst $controller = new AbortController();\nconst $signal = $controller.signal;\nvoid (async () => ",
        );
        line.f(body)
            .s(")();\nreturn () => $controller.abort();\n}, ")
            .f(Frag::join(deps, ", ").wrap("[", "]"))
            .s(");");
        self.push_stmt(line);
    }

    /// `.onChange(of: value) { old, new in … }`: one effect on `value`, with the
    /// value it last ran for in a ref, so the first render and an equal value
    /// (`==`, structural) do not run it.
    fn change_effect(&mut self, call: &Call, ty: &Ty) {
        let (Some(trailing), Some(arg)) = (&call.trailing, call.args.first()) else { return };
        self.import_name("react", "useEffect");
        self.import_name("react", "useRef");
        let value = self.path_or_temp(&arg.value);
        let previous = self.temp();
        let ts = self.ts_type(ty);
        self.push_stmt(Frag::of(format!("const {previous} = useRef<{ts}>({value});")));
        let info = self.ck.closures.get(&trailing.span).cloned();
        let params = info.as_ref().map(|i| i.params.clone()).unwrap_or_default();
        let old = match params.first() {
            Some(local) => self.local_name(*local),
            None => self.temp(),
        };
        if let Some(new) = params.get(1) {
            self.aliases.insert(*new, value.clone());
        }
        let same = self.equal(&old, &value, ty, &mut Vec::new());
        // An async one runs past the render that ran it: it reads the view's state live.
        let live = info.as_ref().is_some_and(|i| i.is_async);
        self.live_depth += usize::from(live);
        let body = self.block_body(&trailing.body, Tail::Discard, None);
        self.live_depth -= usize::from(live);
        let mut line = Frag::at(
            call.callee.span,
            format!(
                "useEffect(() => {{\nconst {old} = {previous}.current;\nif ({same}) return;\n{previous}.current = {value};\n"
            ),
        );
        if info.is_some_and(|i| i.is_async) {
            line.s("void (async () => ").f(body).s(")();\n");
        } else {
            line.f(body).s("\n");
        }
        line.s(&format!("}}, [{value}]);"));
        self.push_stmt(line);
    }

    // ---- declarations -----------------------------------------------------------

    /// `Name.d.bloom.ts`: what TypeScript importers of the module see.
    /// A view's declarations: its props interface (`export` or not) and its factory.
    fn view_dts(
        &mut self,
        index: usize,
        v: &ViewDecl,
        visibility: Visibility,
        export: &str,
        out: &mut String,
        uses_composed: &mut bool,
    ) {
        let local = self.ck.items[&index];
        let Ty::Fn(fn_ty) = self.ck.locals[local].ty.clone() else { return };
        let mut props_name = format!("{}Props", v.name.name);
        let spreads = self.ck.views.get(&index).map(|i| i.spreads.clone()).unwrap_or_default();
        if spreads.iter().any(|(ty, _)| self.ts_type(ty) == props_name)
            || self.dts_items.contains(&props_name)
        {
            // `view PostCard(..PostCardProps)`, or a `PostCardProps` the module declares: its own
            // name is taken.
            props_name = format!("{}ViewProps", v.name.name);
        }
        let witness_props = self.witness_params(v.span, &v.generics);
        let generics = self.shaped_generics(&v.generics, v.span);
        let has_props = !fn_ty.params.is_empty() || !witness_props.is_empty();
        if has_props {
            self.slot_inputs = true;
            let mut fields: Vec<String> = fn_ty
                .params
                .iter()
                .map(|p| {
                    format!(
                        "  readonly {}{}: {};",
                        prop_key(p.name.as_deref().unwrap_or_default()),
                        if p.optional { "?" } else { "" },
                        self.ts_input(&p.ty)
                    )
                })
                .collect();
            self.slot_inputs = false;
            fields.extend(witness_props.iter().map(|w| format!("  readonly {w};")));
            out.push_str(&format!(
                "{export}interface {props_name}{generics} {{\n{}\n}}\n",
                fields.join("\n")
            ));
        }
        let own_props = format!("{props_name}{}", self.generics(&v.generics));
        // Every prop optional (`let divider: Bool?`): the props may be left out, `X()`, as the
        // factory reads them (`args[0] ?? {}`) and the doc comment's `toElement(X())` writes.
        let optional = witness_props.is_empty() && fn_ty.params.iter().all(|p| p.optional);
        let props = match (has_props, optional) {
            (false, _) => String::new(),
            (true, true) => format!("props?: {own_props}"),
            (true, false) => format!("props: {own_props}"),
        };
        match v.kind {
            ViewKind::View => {
                *uses_composed = true;
                out.push_str(&format!(
                        "/** A Bloom view: a node factory, not a JSX component. Use it in a chain (`VStack({}())`), or from TSX as `toElement({}())`. */\n",
                        v.name.name, v.name.name
                    ));
                out.push_str(&format!(
                    "export declare const {}: {generics}({props}) => ComposedView;\n",
                    v.name.name
                ));
                // A view with a handle: its type, for a TSX caller's `useRef<FieldHandle>(null)`
                // passed with `toElement(Field(props).ref(ref))`.
                if let Some(handle) = self.ck.view_handles.get(&v.name.name).cloned() {
                    let ts = self.ts_type(&handle);
                    out.push_str(&format!(
                        "/** What a `.ref(r)` on `{name}` holds: its `public func`s, or the view it forwards the ref to. */\nexport type {name}Handle = {ts};\n",
                        name = v.name.name
                    ));
                }
                if visibility == Visibility::PubDefault {
                    out.push_str(&format!("export default {};\n", v.name.name));
                }
            }
            ViewKind::Modifier => {
                self.type_imports.entry(LANGUAGE.into()).or_default().insert("Child".into());
                self.type_imports.entry(LANGUAGE.into()).or_default().insert("ComposedView".into());
                let props = if v.params.iter().flatten().all(|p| p.default.is_some()) {
                    props.replacen("props:", "props?:", 1)
                } else {
                    props
                };
                out.push_str(&format!(
                    "/** A Bloom `ViewModifier`: `Gate(props)(view)` wraps a view; one that keeps state is called once per render, as a hook. */\nexport declare function {}{generics}({props}): (content: ComposedView) => Child;\n",
                    v.name.name
                ));
            }
            ViewKind::MenuActions | ViewKind::MenuContent => {
                let node =
                    if v.kind == ViewKind::MenuActions { "MenuActionsView" } else { "MenuContentView" };
                self.type_imports.entry(LANGUAGE.into()).or_default().insert(node.into());
                out.push_str(&format!(
                    "export declare const {}: {generics}({props}) => {node};\n",
                    v.name.name
                ));
            }
            _ => {
                let props_ty = if fn_ty.params.is_empty() { "{}".to_string() } else { props_name };
                if v.surface.is_some() && self.named_screens {
                    out.push_str(&format!(
                        "export declare const {}: import(\"react\").ComponentType<{props_ty}>;\n",
                        v.name.name
                    ));
                } else {
                    out.push_str(&format!("declare const _default: import(\"react\").ComponentType<{props_ty}>;\nexport default _default;\n"));
                }
            }
        }
    }

    /// A function's declaration: its type parameters, parameters and result, as TS reads them.
    fn fn_dts_signature(&mut self, index: usize, f: &FnDecl) -> Option<(String, Vec<String>, String)> {
        let local = *self.ck.items.get(&index)?;
        let Ty::Fn(fn_ty) = self.ck.locals[local].ty.clone() else { return None };
        // A parameter with a default before one without (`init(apiURL: String = URL, clock: …)`) is
        // not optional in a declaration, where a required parameter cannot follow an optional one:
        // it takes `undefined` for its default, as tsc declares `(a = x, b)`.
        let last_required =
            f.params.iter().zip(&fn_ty.params).rposition(|(p, t)| p.default.is_none() && !t.rest);
        let mut params: Vec<String> = f
            .params
            .iter()
            .zip(&fn_ty.params)
            .enumerate()
            .map(|(i, (p, t))| {
                if t.rest {
                    return format!("...{}: {}[]", js_name(&p.name.name), self.ts_type(&t.ty));
                }
                let input = self.ts_input(&t.ty);
                match p.default {
                    Some(_) if last_required.is_some_and(|last| i < last) => {
                        format!("{}: {input} | undefined", js_name(&p.name.name))
                    }
                    Some(_) => format!("{}?: {input}", js_name(&p.name.name)),
                    None => format!("{}: {input}", js_name(&p.name.name)),
                }
            })
            .collect();
        if fn_ty.options && !params.is_empty() {
            let types: Vec<Ty> = fn_ty.params.iter().map(|t| t.ty.clone()).collect();
            let every_optional = f.params.iter().all(|p| p.default.is_some());
            params = vec![format!(
                "options{}: {}",
                if every_optional { "?" } else { "" },
                self.options_type(f, &types, true)
            )];
        }
        params.extend(self.witness_params(f.span, &f.generics));
        let ret = if self.ck.js_null.contains(&f.span) {
            self.ts_null_return(&fn_ty.ret, fn_ty.is_async)
        } else {
            self.ts_return(&fn_ty.ret, fn_ty.is_async)
        };
        let generics = self.shaped_generics(&f.generics, f.span);
        Some((generics, params, ret))
    }

    /// The function a `@jsClass`'s member `f` was lowered to: `Client$send`, or, with another
    /// form of its name (a private one), its overload's (`Client$send$0$to`).
    fn lowered_member(&self, owner: &str, f: &FnDecl, is_static: bool) -> Option<String> {
        let plain = crate::extensions::mangle(owner, &f.name.name, is_static);
        if self.own_fns.contains(&plain) {
            return Some(plain);
        }
        let labels = crate::extensions::overload_labels(f);
        let overload = crate::extensions::overload_name(&plain, labels.iter().map(String::as_str));
        self.own_fns.contains(&overload).then_some(overload)
    }

    /// A `@jsClass`'s public members as its JS class has them: each method calls the function
    /// Bloom lowers it to (`refresh(...args) { return Gate$refresh(this, ...args); }`), a computed
    /// property is a getter (and setter), a static member a static method. Their types are the
    /// functions' (`$Tail`, `ReturnType`); the `.d.ts` spells them out (`js_class_dts_members`).
    fn js_class_members(&self, c: &ClassDecl) -> Vec<String> {
        let owner = &c.name.name;
        let mut out = Vec::new();
        for member in &c.body.members {
            if member.visibility != Visibility::Public {
                continue;
            }
            let is_static = member.modifiers.is_static;
            match &member.kind {
                TypeMemberKind::Func(f) if f.name.name != "init" && f.name.name != "==" => {
                    let Some(func) = self.lowered_member(owner, f, is_static) else { continue };
                    let name = prop_key(&f.name.name);
                    let (args, call, prefix) = if is_static {
                        (format!("Parameters<typeof {func}>"), format!("{func}(...args)"), "static ")
                    } else {
                        (format!("$Tail<typeof {func}>"), format!("{func}(this, ...args)"), "")
                    };
                    out.push(format!(
                        "{prefix}{name}(...args: {args}): ReturnType<typeof {func}> {{ return {call}; }}"
                    ));
                }
                TypeMemberKind::Computed { name, setter, .. } if !is_static => {
                    let get = crate::extensions::mangle(owner, &name.name, false);
                    let key = prop_key(&name.name);
                    out.push(format!("get {key}(): ReturnType<typeof {get}> {{ return {get}(this); }}"));
                    if setter.is_some() {
                        let set = crate::extensions::mangle(owner, &format!("set${}", name.name), false);
                        out.push(format!(
                            "set {key}(value: ReturnType<typeof {get}>) {{ {set}(this, value); }}"
                        ));
                    }
                }
                _ => {}
            }
        }
        out
    }

    /// A `@jsClass`'s members as its `.d.ts` declares them, each type spelled out (the public
    /// API an editor shows and a review diffs): the constructor, the methods, the statics and
    /// the computed properties, read from the functions Bloom lowers them to.
    fn js_class_dts_members(&mut self, file: &File, c: &ClassDecl) -> Vec<String> {
        let owner = c.name.name.clone();
        let lowered = |name: &str| {
            file.items.iter().enumerate().find_map(|(i, item)| match &item.kind {
                ItemKind::Fn(f) if f.name.name == name => Some((i, f.clone())),
                _ => None,
            })
        };
        let mut out = Vec::new();
        if has_init(c)
            && let Some((i, f)) = lowered(&crate::extensions::mangle(&owner, "init", true))
            && let Some((_, params, _)) = self.fn_dts_signature(i, &f)
        {
            out.push(format!("constructor({})", params.join(", ")));
        }
        for member in &c.body.members {
            if member.visibility != Visibility::Public {
                continue;
            }
            let is_static = member.modifiers.is_static;
            match &member.kind {
                TypeMemberKind::Func(m) if m.name.name != "init" && m.name.name != "==" => {
                    let Some(func) = self.lowered_member(&owner, m, is_static) else { continue };
                    let Some((i, f)) = lowered(&func) else { continue };
                    let Some((generics, mut params, ret)) = self.fn_dts_signature(i, &f) else { continue };
                    if !is_static && !params.is_empty() {
                        params.remove(0);
                    }
                    let prefix = if is_static { "static " } else { "" };
                    out.push(format!(
                        "{prefix}{}{generics}({}): {ret}",
                        prop_key(&m.name.name),
                        params.join(", ")
                    ));
                }
                TypeMemberKind::Computed { name, setter, .. } if !is_static => {
                    let Some((i, f)) = lowered(&crate::extensions::mangle(&owner, &name.name, false)) else {
                        continue;
                    };
                    let Some((_, _, ret)) = self.fn_dts_signature(i, &f) else { continue };
                    let key = prop_key(&name.name);
                    out.push(format!("get {key}(): {ret}"));
                    if setter.is_some() {
                        out.push(format!("set {key}(value: {ret})"));
                    }
                }
                _ => {}
            }
        }
        out
    }

    fn dts(&mut self, file: &File) -> String {
        self.dts_items = file.items.iter().map(|item| item.kind.name().name.clone()).collect();
        let mut out = String::new();
        let mut uses_composed = false;
        for (index, item) in file.items.iter().enumerate() {
            if !item.visibility.exported(self.options.modules)
                && !matches!(&item.kind, ItemKind::View(v) if matches!(v.kind, ViewKind::Screen | ViewKind::Layout))
            {
                continue;
            }
            match &item.kind {
                // A record TS builds: a view field takes a React element too (`toolbarActions:
                // <Button />`), as a view's slot does; the runtime draws either.
                ItemKind::Struct(s) => {
                    let slots = std::mem::replace(&mut self.slot_inputs, true);
                    out.push_str(&self.struct_decl(s, "export ").text);
                    self.slot_inputs = slots;
                    out.push_str(&self.struct_defaults(s, "export ", true));
                }
                ItemKind::Enum(e) => {
                    out.push_str(&self.enum_decl(e, "export ").text);
                    out.push_str(&self.enum_values(e, true));
                }
                // An alias TS builds or calls (`NestedPostRenderer`, a function whose result is a
                // view): its view result takes a React element too, as a record's view field does.
                ItemKind::Alias(_) => {
                    let slots = std::mem::replace(&mut self.slot_inputs, true);
                    self.alias_decl = true;
                    out.push_str(&self.item(index, item).text);
                    self.alias_decl = false;
                    self.slot_inputs = slots;
                }
                ItemKind::Class(c) => {
                    let members = self.js_class_dts_members(file, c);
                    out.push_str(&self.class_decl(c, "export ", true, &members).text);
                }
                ItemKind::Protocol(p) => out.push_str(&self.protocol_decl(p, "export ").text),
                ItemKind::Extension(_) | ItemKind::Extern(_) | ItemKind::Test(_) => {}
                ItemKind::Const(c) => {
                    // `public let PostItem = PostItemContent` (TS's `memo(PostItemContent, eq)`):
                    // the view itself, not a function of its fields. A private view's props
                    // are declared beside it, unexported.
                    if let ExprKind::Name(target) = &c.value.kind
                        && let Some((view_index, ItemKind::View(v))) = file
                            .items
                            .iter()
                            .enumerate()
                            .find(|(_, i)| i.kind.name().name == *target)
                            .map(|(i, item)| (i, &item.kind))
                        && v.kind == ViewKind::View
                    {
                        // A private view is declared here, unexported: `typeof` names it.
                        if !file.items[view_index].visibility.exported(self.options.modules) {
                            let mut private = String::new();
                            self.view_dts(
                                view_index,
                                v,
                                Visibility::Private,
                                "",
                                &mut private,
                                &mut uses_composed,
                            );
                            out.push_str(&private.replace("export declare const ", "declare const "));
                        }
                        out.push_str(&format!(
                            "export declare const {}: typeof {target};\n",
                            js_name(&c.name.name)
                        ));
                        continue;
                    }
                    if let Some(tuple) = self.all_cases_tuple(c) {
                        out.push_str(&format!(
                            "export declare const {}: readonly [{}];\n",
                            js_name(&c.name.name),
                            tuple.join(", ")
                        ));
                        continue;
                    }
                    let local = self.ck.items[&index];
                    let ty = self.ck.locals[local].ty.clone();
                    out.push_str(&format!(
                        "export declare const {}: {};\n",
                        js_name(&c.name.name),
                        self.ts_type(&ty)
                    ));
                }
                ItemKind::Fn(f) => {
                    let Some((generics, params, ret)) = self.fn_dts_signature(index, f) else { continue };
                    out.push_str(&format!(
                        "export declare function {}{generics}({}): {ret};\n",
                        js_name(&f.name.name),
                        params.join(", ")
                    ));
                }
                ItemKind::View(v) => {
                    self.view_dts(index, v, item.visibility, "export ", &mut out, &mut uses_composed);
                }
            }
        }
        // The private types an exported declaration names are declared (not exported).
        let mut private = String::new();
        loop {
            let mut added = false;
            for item in &file.items {
                if item.visibility.exported(self.options.modules) {
                    continue;
                }
                let name = js_name(&item.kind.name().name);
                let declared = mentions(&private, &format!("interface {name}"))
                    || mentions(&private, &format!("type {name}"));
                if declared || !(mentions(&out, &name) || mentions(&private, &name)) {
                    continue;
                }
                let text = match &item.kind {
                    ItemKind::Struct(s) => self.struct_decl(s, "").text,
                    ItemKind::Enum(e) => self.enum_decl(e, "").text,
                    ItemKind::Alias(_) => self.item(0, item).text,
                    _ => continue,
                };
                private.push_str(&text);
                added = true;
            }
            if !added {
                break;
            }
        }
        let mut out = private + &out;
        for c in self.ck.conformances.clone().iter().filter(|c| c.exported) {
            let (ty, protocol) = (self.ck.defs[c.def].name.clone(), self.ck.defs[c.protocol].name.clone());
            let name = crate::extensions::mangle(&ty, &protocol, true);
            let given: String = c.assoc.iter().map(|t| format!(", {}", self.ts_type(t))).collect();
            let witness_type = self.witness_type(c.protocol);
            out.push_str(&format!("export declare const {name}: {witness_type}<{ty}{given}>;\n"));
        }
        // Only what the declarations name, imported as types.
        let mut header = String::new();
        for import in &file.imports {
            let ImportKind::Named(specs) = &import.kind else { continue };
            // `public import { X } from "./M"`: re-exported as the module re-exports it.
            if import.public {
                let parts: Vec<String> = specs
                    .iter()
                    .map(|spec| {
                        let kind = if spec.type_only || self.ck.type_only_imports.contains(&spec.span) {
                            "type "
                        } else {
                            ""
                        };
                        if spec.local().name == spec.name.name {
                            format!("{kind}{}", spec.name.name)
                        } else {
                            format!("{kind}{} as {}", spec.name.name, spec.local().name)
                        }
                    })
                    .collect();
                header.push_str(&format!(
                    "export {{ {} }} from {};\n",
                    parts.join(", "),
                    string_literal(&import.source)
                ));
            }
            let used: Vec<String> = specs
                .iter()
                .filter(|spec| mentions(&out, &spec.local().name))
                .map(|spec| {
                    if spec.local().name == spec.name.name {
                        spec.name.name.clone()
                    } else {
                        format!("{} as {}", spec.name.name, spec.local().name)
                    }
                })
                .collect();
            if !used.is_empty() {
                header.push_str(&format!(
                    "import type {{ {} }} from {};\n",
                    used.join(", "),
                    string_literal(&import.source)
                ));
            }
        }
        if uses_composed {
            self.type_imports.entry(LANGUAGE.into()).or_default().insert("ComposedView".into());
        }
        for (module, names) in &self.type_imports {
            let names: Vec<&str> = names.iter().map(String::as_str).filter(|n| mentions(&out, n)).collect();
            if !names.is_empty() {
                header.push_str(&format!(
                    "import type {{ {} }} from {};\n",
                    names.join(", "),
                    string_literal(module)
                ));
            }
        }
        if mentions(&out, "$Result") {
            header.push_str("type $Result<T, E> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: E };\n");
        }
        if mentions(&out, "$KeyPath") {
            header.push_str(KEY_PATH);
        }
        header + &out
    }
}

/// The spans of the names `pattern` binds.
fn bound_spans(pattern: &Pattern, out: &mut Vec<Span>) {
    match &pattern.kind {
        PatternKind::Bind(name) => out.push(name.span),
        PatternKind::Tuple(items) | PatternKind::Or(items) => items.iter().for_each(|p| bound_spans(p, out)),
        PatternKind::Record(fields) => fields.iter().for_each(|(name, sub)| match sub {
            Some(sub) => bound_spans(sub, out),
            None => out.push(name.span),
        }),
        PatternKind::Case { args: Some(args), .. } => args.iter().for_each(|p| bound_spans(p, out)),
        _ => {}
    }
}

/// A value cheap enough to recompute on every render: a name, a field, a literal, `!x`, and
/// a string of those (`"Count ${count}"`): a short concatenation costs less than the cache's
/// test and stores, and a string is compared by value, so caching it keeps no identity.
fn trivial(expr: &Expr) -> bool {
    match &expr.kind {
        ExprKind::Name(_) | ExprKind::Int(_) | ExprKind::Float(_) | ExprKind::Bool(_) | ExprKind::None => {
            true
        }
        ExprKind::Str { parts, .. } => {
            parts.iter().filter(|p| matches!(p, StrPart::Interp(_))).count() <= 2
                && parts.iter().all(|p| match p {
                    StrPart::Text(_) => true,
                    StrPart::Interp(e) => trivial(e),
                })
        }
        ExprKind::Field(inner, _)
        | ExprKind::OptField(inner, _)
        | ExprKind::Paren(inner)
        | ExprKind::Unary(_, inner) => trivial(inner),
        ExprKind::Binary(_, a, b) => trivial(a) && trivial(b),
        _ => false,
    }
}

/// A `for` item spread among its parent's children: one view, not a branch,
/// whose own chain cannot leave (`.transition`; `Presence` keeps those).
fn plain_item(expr: &Expr) -> bool {
    match &expr.kind {
        ExprKind::If(_) | ExprKind::Match(_) => false,
        ExprKind::Paren(inner) => plain_item(inner),
        ExprKind::Call(call) => match &call.callee.kind {
            ExprKind::Field(receiver, name) => name.name != "transition" && plain_item(receiver),
            _ => true,
        },
        ExprKind::Field(receiver, _) => plain_item(receiver),
        _ => true,
    }
}

/// Whether `ty` names a type parameter (`T`).
fn mentions_param(ty: &Ty) -> bool {
    let mut found = false;
    map_ty(ty, &mut |t| {
        if matches!(t, Ty::Param(..)) {
            found = true;
        }
        None
    });
    found
}

/// Whether TS type text binds tighter than a postfix `[]` or `[K]`: no union, intersection,
/// function or conditional type at its top level, and no prefix operator (`readonly`, `keyof`,
/// `typeof`). `(typeof NAMES)[number] | 'shop'` starts with a parenthesis and is still a union.
fn ts_atomic(text: &str) -> bool {
    let text = text.trim();
    if ["readonly ", "keyof ", "typeof ", "unique ", "infer ", "new ", "asserts "]
        .iter()
        .any(|prefix| text.starts_with(prefix))
    {
        return false;
    }
    let bytes = text.as_bytes();
    let mut depth = 0i32;
    let mut quote: Option<u8> = None;
    let mut i = 0;
    while i < bytes.len() {
        let c = bytes[i];
        if let Some(q) = quote {
            if c == b'\\' {
                i += 1;
            } else if c == q {
                quote = None;
            }
        } else {
            match c {
                b'\'' | b'"' | b'`' => quote = Some(c),
                b'(' | b'[' | b'{' | b'<' => depth += 1,
                b')' | b']' | b'}' => depth -= 1,
                // `=>` is not a closing angle bracket.
                b'>' if i > 0 && bytes[i - 1] == b'=' => {
                    if depth == 0 {
                        return false;
                    }
                }
                b'>' => depth -= 1,
                b'|' | b'&' | b'?' if depth == 0 => return false,
                _ => {}
            }
        }
        i += 1;
    }
    true
}

/// Whether emitted TS `text` is one operand that `?? null` can follow without parentheses: a
/// name, a member chain or a call, with no operator outside brackets or strings.
fn is_simple_operand(text: &str) -> bool {
    let bytes = text.as_bytes();
    let mut depth = 0usize;
    let mut quote: Option<u8> = None;
    let mut i = 0;
    while i < bytes.len() {
        let c = bytes[i];
        if let Some(q) = quote {
            if c == b'\\' {
                i += 1;
            } else if c == q {
                quote = None;
            }
        } else {
            match c {
                b'"' | b'\'' | b'`' => quote = Some(c),
                b'(' | b'[' | b'{' => depth += 1,
                b')' | b']' | b'}' => depth = depth.saturating_sub(1),
                _ if depth > 0 => {}
                b'?' if bytes.get(i + 1) == Some(&b'.') => {}
                c if c.is_ascii_alphanumeric() || c == b'_' || c == b'$' || c == b'.' => {}
                _ => return false,
            }
        }
        i += 1;
    }
    !text.is_empty() && quote.is_none()
}

/// A plain case's TS value: its raw value (a raw-value enum's, `"srch"`, `2`), else its name.
fn case_literal(v: &VariantDef) -> String {
    let literal = match &v.raw {
        Some(RawValue::Str(s)) => string_literal(s),
        Some(RawValue::Int(n)) => n.to_string(),
        None => string_literal(&v.name),
    };
    // `@unknownCase`'s case is not in the TS union (`enum_type`): compared as a string, which
    // TS would otherwise report as no overlap (TS2367).
    if v.unknown { format!("({literal} as string)") } else { literal }
}

/// Whether `text` (a function's) names a witness parameter (`$w_T_P`) of a type parameter that
/// is not the function's own: its enclosing view's.
fn reads_outer_witness(text: &str, own: &[Ident]) -> bool {
    text.match_indices("$w_").any(|(at, _)| {
        let param: String =
            text[at + 3..].chars().take_while(|c| *c != '_' && (c.is_alphanumeric())).collect();
        !param.is_empty() && !own.iter().any(|g| g.name == param)
    })
}

/// Whether a class declares an `init` (its `T$$init`).
fn has_init(c: &ClassDecl) -> bool {
    c.body.members.iter().any(|m| matches!(&m.kind, TypeMemberKind::Func(f) if f.name.name == "init"))
}

/// Whether `expr` calls anything (outside nothing: a closure's body counts, as building it does).
fn contains_call(expr: &Expr) -> bool {
    let mut found = false;
    crate::analysis::walk_expr(expr, &mut |node| {
        if let crate::analysis::Node::Expr(e) = node
            && matches!(e.kind, ExprKind::Call(_) | ExprKind::Closure(_) | ExprKind::Await(_))
        {
            found = true;
        }
    });
    found
}

/// How a route reads a prop from its URL (`routeParams`'s kinds): a `String` as written (`""`
/// when absent); an optional or defaulted `String`, `Int`, `Double` or `Bool` only when the URL
/// holds one. `None`: a prop the URL cannot give (a closure, a struct), left to a caller.
fn route_param_kind(ty: &Ty, defaulted: bool) -> Option<&'static str> {
    let (inner, optional) = match ty {
        Ty::Option(inner) => (&**inner, true),
        other => (other, defaulted),
    };
    match (inner, optional) {
        (Ty::Str, false) => Some("string"),
        (Ty::Str, true) => Some("string?"),
        (Ty::Int, true) => Some("int?"),
        (Ty::Float, true) => Some("number?"),
        (Ty::Bool, true) => Some("bool?"),
        _ => None,
    }
}

/// `0xAARRGGBB` as CSS's hex: `#rrggbb`, or `#rrggbbaa` when it is not opaque.
fn argb_hex(argb: u32) -> String {
    let alpha = argb >> 24;
    if alpha == 0xff {
        format!("#{:06x}", argb & 0xff_ffff)
    } else {
        format!("#{:06x}{alpha:02x}", argb & 0xff_ffff)
    }
}

/// What `if let v = value` tests for `null`: an optional, and a value of a TS type Bloom does not
/// map (`Foreign`, or unknown), which TS may give as `undefined` though Bloom cannot see it.
fn unwrapped(ty: &Ty) -> bool {
    matches!(ty, Ty::Option(_) | Ty::Foreign(_) | Ty::Unknown)
}
