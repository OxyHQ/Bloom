//! Name resolution and type checking (spec sections 4 to 8): local
//! bidirectional inference with unification, signatures required at module
//! level. The checker leaves side tables the emitter reads: what each name,
//! call, member, assignment, await and pattern resolved to, and every type.

pub(crate) mod call;
mod deferred;
mod exhaust;
mod init;
mod members;

use rustc_hash::{FxHashMap as HashMap, FxHashSet as HashSet};
use std::path::{Path, PathBuf};
use std::rc::Rc;

use crate::Options;
use crate::ast::*;
use crate::diagnostic::{Diagnostic, closest};
use crate::ts;
use crate::types::*;
use crate::ui;

pub(crate) use call::method_names;
pub use exhaust::Pat;
pub use members::{Bound, Conformance, Read, WitnessArg, Witnessed, witness_param};

/// A set of files read, hashed: each import adds every file its module read (hundreds in an app), and a `BTreeSet` compared paths
/// component by component on each insert (a seventh of Mention's cold check). [`sorted_files`] gives them in path order.
pub type FileSet = HashSet<PathBuf>;

/// `files` in path order (what a `BTreeSet` of them iterated in).
pub fn sorted_files(files: FileSet) -> Vec<PathBuf> {
    let mut files: Vec<PathBuf> = files.into_iter().collect();
    files.sort_unstable();
    files
}

pub type LocalId = usize;

#[derive(Debug, Clone, PartialEq)]
pub enum LocalKind {
    Let,
    Var,
    Param,
    /// A view's parameter: one of its props.
    Prop,
    /// `@Binding var x: T` (2.0): a prop holding a `Binding<T>`, read and written as a `T`
    /// (`x[0]`, `x[1](v)`); `$x` is the binding itself.
    Bound,
    /// `@state`; written through its setter.
    State,
    /// `@ref`: read and written as `x.current`, outside the render.
    Ref,
    /// A view member whose value is a hook (`let x = useX()`, `@list`, `@record`, `@env`).
    Hook,
    /// A view's `let` member.
    Derived,
    /// A view's `fn` member.
    Handler,
    ModuleFn,
    ModuleConst,
    /// A Bloom view: called with its props as named arguments.
    View,
    /// A TS value.
    Import {
        hook: bool,
    },
    /// A TS React component: a node, its props as named arguments.
    Component {
        props: Ty,
    },
}

#[derive(Debug, Clone)]
pub struct Local {
    pub name: String,
    pub ty: Ty,
    pub kind: LocalKind,
    pub span: Span,
    /// The function frame that declared it (a `var` is not capturable).
    pub frame: usize,
    /// For a view member, the view's index in `CheckResult::views`.
    pub view: Option<usize>,
}

/// The members `toast` has (Bloom's `toast.success(…)`…), each written and emitted as itself:
/// `toast(m, type: "error")` stays the callable with its options; `toast.dismiss(id)` takes the
/// toast `id` off the screen (every toast, with no `id`).
pub const TOAST_KINDS: &[&str] = &["success", "error", "warning", "info", "loading", "dismiss"];

/// How a call is emitted.
#[derive(Debug, Clone, PartialEq)]
pub enum CallRes {
    /// `x.m(…)` with `m` an extension method (`crate::extensions`): the lowered function
    /// `func`, called with `x` first, then the arguments as [`CallRes::Bloom`] orders them.
    Extension {
        func: Rc<str>,
        order: Vec<Option<usize>>,
        rest: Vec<usize>,
    },
    /// A Bloom function: argument index for each parameter, in order (`None`: its default).
    Bloom {
        order: Vec<Option<usize>>,
        /// The arguments a rest parameter takes, in order (a spread `..xs` among them).
        rest: Vec<usize>,
    },
    /// A TS function: positional arguments, then the named ones as one object.
    Ts,
    /// `Map(entries)` / `Set(values)`: `new Map<K, V>(…)`, `new Set<T>(…)`.
    Collection(Ty),
    /// `min`, `max`, `abs`, `round`, `floor`, `ceil`: `Math.…`.
    Math(&'static str),
    /// `Regex(pattern, flags)`: a JS `RegExp`.
    Regex,
    /// `Array(xs)`: a new array of a range's, a list's or a set's elements.
    ArrayOf,
    /// `Array(repeating: v, count: n)` (Swift's): `n` copies of `v`, which is evaluated once.
    ArrayRepeating,
    /// Swift's mutating members of an array or a dictionary on a `var` place (`xs.append(v)`,
    /// `xs.remove(at: i)`, `table.removeValue(forKey: k)`): `name` is the member's canonical
    /// name (`append`, `appendContentsOf`, `insert`, `removeAt`, `removeFirst`, `removeLast`,
    /// `removeFirstN`, `removeLastN`, `popLast`, `removeAll`, `removeAllWhere`, `swapAt`,
    /// `sort`, `sortBy`, `reverse`, `removeValue`, `updateValue`). How the place is written is
    /// [`CheckResult::mutations`]'s, as an assignment's is `assigns`'.
    Mutating {
        recv: Recv,
        name: &'static str,
    },
    /// `catching { … }`: the block's value, or what it threw, as a `Result`.
    Catching,
    /// `Int(s)` / `Float(s)`.
    Parse {
        int: bool,
    },
    /// `Int(x)` / `Double(n)` of a number (Swift's): `Int` truncates toward zero, `Double` is the
    /// number itself.
    /// `String(x)` (Swift's `String(describing:)` of a value): as `"\(x)"` writes it.
    Describe,
    /// `Tab(rawValue: s)` of a raw-value enum: the case of that raw value, or `none`.
    RawInit(DefId),
    Convert {
        int: bool,
    },
    /// `Int(exactly: x)`: `x` when it is a whole number (not NaN, not infinite), else `none`.
    Exactly,
    /// `await Task.yield()`: one microtask's deferral (`Promise.resolve()`).
    TaskYield,
    /// `Color(red:green:blue:opacity:)` (SwiftUI's sRGB initializer, each channel 0 to 1) or
    /// `Color(hex: "#8b5cf6")` (Bloom's): an app colour, the same in both schemes, wherever a
    /// colour goes. `argb`: its value when every argument is written out (`0xAARRGGBB`), so a
    /// backend writes it as a constant.
    Color {
        hex: bool,
        argb: Option<u32>,
    },
    /// `Color(mix: a, with: b, by: t)`: `a` mixed toward `b` by the fraction `t` (0 is `a`), in
    /// sRGB, resolved where the view runs (a role colour follows the theme and the scheme).
    ColorMix,
    /// `Color(light: a, dark: b)`: `a` in the light scheme, `b` in the dark one, chosen where the
    /// view runs.
    ColorPair,
    Struct(DefId),
    Partial(DefId),
    /// `s.with(field: v)`.
    With(DefId),
    /// `S.patch(key, v)` (`partial`) or `s.with(key, v)`: the field a key path names.
    Keyed {
        partial: bool,
    },
    EnumCase(DefId, usize),
    Node(&'static str),
    /// `.name(…)` on a view; `object`: the named arguments form one object (`.frame(width: …)`).
    Modifier {
        object: bool,
    },
    /// `.task { … }` / `.task(id: v) { … }` on the body's root.
    Task,
    /// A Bloom view: its props as one object.
    View {
        params: Vec<String>,
        /// The prop the trailing closure fills.
        trailing: Option<String>,
        /// A generic view's witness props (`$w_T_Titled`), for its protocol bounds in order:
        /// their values are the call's [`CheckResult::witness_args`].
        witnesses: Vec<String>,
    },
    /// A TS component: `Embed(jsx(C, props))`.
    Component,
    /// `Deferred { X(…) } placeholder: { … }`: its content drawn once each lazy view in it has
    /// loaded (`import lazy`), the placeholder until then (React's `Suspense`).
    Deferred,
    /// `preload(X)` of a lazy view: starts loading its module.
    Preload,
    /// A standard library member (spec 12).
    Method {
        recv: Recv,
        name: &'static str,
    },
    Ok,
    Err,
    Toast,
    /// `toast.error(m)`: Bloom's typed toast, emitted as written (`toast.error(m)`), one of
    /// [`TOAST_KINDS`].
    ToastKind(&'static str),
    Navigate,
    /// `Redirect(to: href)`: a view that draws nothing and, when it appears, replaces the route
    /// on screen with `href` (expo-router's `<Redirect href>`).
    Redirect,
    /// `Slot()`: where a layout draws the route below it, with no navigator of its own
    /// (expo-router's `<Slot />`).
    Slot,
    /// `push(href: "/post/42")`, `replace(href:)`: the language router's move to a path (a web
    /// URL opened outside the app), beside the standard library's `push(route)` of a `Routable`.
    NavigateHref {
        replace: bool,
    },
    /// `Binding(get: v, set: f)`. `optional_get`: its getter may be `none` (a `String?`) while its value, what the setter takes, is
    /// never (`String`): SwiftUI's optional selection, a native backend's binding of the optional value whose setter gets only values.
    Binding {
        optional_get: bool,
    },
    Sleep,
    /// `fail(e)`: `throw e`, an expression (`(() => { throw e; })()` where a value is needed).
    Fail,
    /// `all(a, b)`: `Promise.all`.
    All,
    /// `race(a, b)`: `Promise.race`.
    Race,
    /// `.onChange(of: v) { old, new in … }` on the body's root: the watched value's type.
    OnChange(Ty),
    /// `Task { … }`: the closure's work, started and not awaited.
    Spawn,
    /// `EnvironmentKey(name, default: v)`: `defineEnvironment(name, v)`.
    EnvironmentKey,
    /// `T()` for a class without an `init`: `new T()`.
    New(DefId),
    /// `x.m(…)` with `x` a constrained type parameter's value (`witness` its parameter) or
    /// an `any P` (`None`: the existential's own witness), and `m` a requirement.
    Witness {
        witness: Option<String>,
        member: String,
        order: Vec<Option<usize>>,
        rest: Vec<usize>,
    },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Recv {
    Str,
    Int,
    Float,
    List,
    Map,
    JsMap,
    /// `[K: V]` with a non-`String` key: a JS `Map` (or the runtime's `KeyedMap`).
    Dict,
    Set,
    /// `Range<Bound>` and `ClosedRange<Bound>` (which one, the receiver's type says).
    Range,
    Option,
    Result,
}

/// How `a.b` is emitted.
#[derive(Debug, Clone, PartialEq)]
pub enum FieldRes {
    /// A field of a struct, a TS object or a foreign value.
    Field,
    /// `tab.rawValue` of a raw-value enum: the value itself (a case is its raw value in TS).
    RawValue,
    /// `t.0`
    Index(usize),
    EnumCase(DefId, usize),
    /// A standard library property (`count`, `isEmpty`, `first`, `last`, `keys`, …).
    Prop {
        recv: Recv,
        name: &'static str,
    },
    /// `error.message`.
    ErrorField,
    /// `Task.signal`.
    TaskSignal,
    /// `Double.nan`, `Double.infinity` where the standard library is not in scope (a file of no
    /// package): JS's `NaN`, `Infinity`.
    JsConstant(&'static str),
    /// `Task.isCancelled`.
    TaskCancelled,
    /// `Task.cancellation`: awaited, it returns once the task is cancelled (the view leaves or
    /// the id changes), so a `defer` before it runs exactly then (React's effect cleanup).
    TaskCancellation,
    /// `x.p`, an extension's computed property: `func(x)`.
    Extension(Rc<str>),
    /// `T.m`, an extension's static member: the lowered name.
    Static(Rc<str>),
    /// `x.p` with `x` a constrained type parameter's value or an `any P`, and `p` a
    /// requirement: read through the witness (see [`CallRes::Witness`]).
    Witness {
        witness: Option<String>,
        member: String,
    },
    /// `T.p`, an extension's static computed property: `func()`.
    StaticGet(Rc<str>),
}

#[derive(Debug, Clone, PartialEq)]
pub enum AssignRes {
    /// A state's setter; `functional` when the value reads the state.
    State {
        local: LocalId,
        fields: Vec<String>,
        functional: bool,
    },
    Var {
        local: LocalId,
        fields: Vec<String>,
    },
    /// A field of a TS value (`player.loop = true`): TS's own write, which tsc checks.
    Foreign,
    /// A field of a class's object reached through an expression that is no place the checker holds (`Sheet.shared.open = true`,
    /// `shared` a static computed property): written in that object, through its store when the class is `@Observable`.
    Member {
        observable: bool,
    },
    /// A place the emitter rebuilds from the target (2.0): a field of a class (`model`
    /// `Some(observable)`: written in place, through its store when observable, `raw` in
    /// its `init`), or an element of a `var`'s list (`xs[i].done = true`).
    Place {
        local: LocalId,
        model: Option<bool>,
        raw: bool,
    },
    /// `isOn = v` with `isOn` a `@Binding`: `isOn[1](v)`.
    Bound {
        local: LocalId,
    },
    /// `next[keyPath: key] = v` of a `var` or a `@State` (`state`): a copy with that field.
    KeyPath {
        local: LocalId,
        state: bool,
    },
    /// `x.name = v` through a computed property's `set` (`func`, `T$set$name`); `x.name += v`
    /// reads its `get` (`getter`). A class's is a call; a value type's (`place`, how `x` itself
    /// is written) writes back `x = T$set$name(x, v)`, as a mutating member does.
    Setter {
        func: Rc<str>,
        getter: Rc<str>,
        place: Option<Box<AssignRes>>,
    },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AwaitRes {
    Bloom,
    /// A TS promise, settled into a `Result`.
    Ts,
    /// A hop to the main actor (`main_awaits`) around work that is not async itself. It is a
    /// suspension point, as Swift's hop is: TS awaits the value, Kotlin runs it on the main
    /// dispatcher.
    Main,
}

/// How a `Comparable` type's values are ordered (`CheckResult::orderings`).
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Ordering {
    /// Its `static func <`, `T$$lt(a, b)`: `>`, `<=` and `>=` are read through it, as Swift's are.
    Lt(Rc<str>),
    /// An enum of plain cases declared `Comparable`: the order its cases are declared in.
    Cases(DefId),
    /// A number's, a string's or a date's: JS's `<`.
    Native,
    /// A generic's `T: Comparable`: its witness parameter, `$w_T_Comparable(a, b)`.
    Witness(Rc<str>),
    /// A tuple of comparable elements (Swift's, up to six): lexicographic, each element in its
    /// own order (`$tupleLt(a, b, [lt0, lt1])`).
    Tuple(Vec<Ordering>),
}

/// A `[String: V]` crossing between its two representations (`CheckResult::dict_bridges`): a JS
/// object (`Ty::Map`), and the `Map` a generic `[K: V]` holds (`Ty::Dict` with `K` a `String`).
/// Both are Swift's one `Dictionary<String, V>`, a value, so the crossing copies. Natively there
/// is one representation and nothing to do.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DictBridge {
    /// An object given for a generic `[K: V]`: `new Map(Object.entries(x))`.
    ToDict { optional: bool },
    /// A generic `[K: V]` with `K` a `String` given for a `[String: V]`: `Object.fromEntries(x)`.
    ToRecord { optional: bool },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TryRes {
    Result,
    Option,
    /// In a frame that throws: the error is thrown.
    Throw,
}

#[derive(Debug, Clone)]
pub struct ClosureInfo {
    pub params: Vec<LocalId>,
    pub is_async: bool,
    pub ret: Ty,
    /// A builder: each line is a child.
    pub builder: bool,
    /// Given for a TS callback typed `=> T | null` (`FnTy.ret_null`): it returns `none` as `null`.
    pub null_ret: bool,
    /// `reduce(into:)`'s closure: it gives back its first parameter, the result it changes.
    pub returns_first: bool,
    /// It awaits where a function that is not `async` is expected (`.onPress { await load() }`): a backend starts it as a task of
    /// its own when it is called, as the web's promise starts by itself.
    pub fires: bool,
}

#[derive(Debug, Clone, Default)]
pub struct ViewInfo {
    pub props: Vec<LocalId>,
    /// `..Props`: the type spread, and the props it gave (a range of `props`).
    pub spreads: Vec<(Ty, std::ops::Range<usize>)>,
    /// Each member's locals, in order (a destructuring `let` has several).
    pub members: Vec<Vec<LocalId>>,
}

#[derive(Debug, Clone)]
pub enum NameRes {
    Local(LocalId),
}

#[derive(Default)]
pub struct CheckResult {
    pub diagnostics: Vec<Diagnostic>,
    pub defs: Vec<Def>,
    pub locals: Vec<Local>,
    pub types: HashMap<ExprId, Ty>,
    pub spans: Vec<(Span, Ty)>,
    pub names: HashMap<ExprId, NameRes>,
    /// `.xxl`, `.caption1`, `.primary.opacity(0.1)` where a token goes (2.0): the token string
    /// each compiles to (`"2xl"`, `"caption-1"`, `"primary/10"`).
    pub swift_tokens: HashMap<ExprId, String>,
    /// `.teamLine` where a `Glyph` (an icon component) is expected (`NoteTip(icon: .teamLine)`):
    /// the glyph component of Bloom's icon set it names (`GlyphMetaUserspano`), imported from
    /// `@oxy.so/bloom/icons/<it>`, as `Icon(.teamLine)` names one.
    pub glyphs: HashMap<ExprId, String>,
    /// `Gradient.Stop(color: .clear, location: 0)` (or `.init(color:location:)`) in a
    /// `LinearGradient(stops:…)`: each written as the TS runtime's stop, `{ color, location }`.
    pub gradient_stops: HashSet<ExprId>,
    /// `UnitPoint(x: 0.37, y: 0.32)` as a `RadialGradient`'s `center:` (SwiftUI's): a point of its box by its fractions, written
    /// as the TS runtime's `[x, y]`.
    pub unit_points: HashSet<ExprId>,
    /// `.bottomToolbar(mode)`'s argument when it is the standard library's `BottomToolbarMode` (`.reply(…)`, `.tabs`), not the
    /// view of a screen's own bar: a backend hands it to the app's one toolbar (`docs/toolbar-contract.md` §10).
    pub toolbar_modes: HashSet<ExprId>,
    /// `add(2)`, `outer.inner(2)`: a value called through its type's `callAsFunction` (its
    /// `CallRes::Extension` is that member's), which the emitter writes as the member's call
    /// (`callable_call`) before anything reads its receiver or its places.
    pub callable_calls: HashSet<ExprId>,
    pub calls: HashMap<ExprId, CallRes>,
    pub fields: HashMap<ExprId, FieldRes>,
    pub bindings: HashMap<ExprId, (LocalId, Vec<String>)>,
    pub assigns: HashMap<Span, AssignRes>,
    /// A mutating member's call ([`CallRes::Mutating`]), by the call's id: how its receiver, a
    /// place, is written back, as `assigns` says for an assignment to it.
    pub mutations: HashMap<ExprId, AssignRes>,
    /// Key path literals used as functions (`posts.map(\.title)`): each one is `(S) -> V`.
    pub key_path_fns: HashSet<ExprId>,
    /// `.environment(\.k, v)`'s key path (by its expression): the environment key `k` in scope it
    /// names, read as the key itself, never as a field of a struct.
    pub env_key_paths: HashMap<ExprId, LocalId>,
    /// An `any P` receiver of a protocol extension's member, opened: the call passes its value
    /// (`item.self`) and its witness (`item.w`, [`WitnessArg::Opened`]).
    pub opened: HashSet<ExprId>,
    /// `&x` passed to an `inout` parameter, by the `&x`'s id: how the place `x` is written back
    /// when the call returns, as `assigns` says for an assignment to it.
    pub inouts: HashMap<ExprId, AssignRes>,
    /// JS classes imported from "js": a call of one is `new`.
    pub constructors: HashSet<LocalId>,
    /// `x is T`: the type tested.
    pub is_tests: HashMap<ExprId, Ty>,
    /// A function value that does not await where a Bloom `async` function is expected
    /// (`let load: () async -> Int = count`): a backend gives it as an `async` function.
    pub async_wraps: HashSet<ExprId>,
    /// `x as? T`: `T`'s lowered `cast` (`HTTPError$$cast`).
    pub casts: HashMap<ExprId, Rc<str>>,
    /// `x as? Tab` / `x as! Tab` with `Tab` a string literal union: its values, tested at run
    /// time (`as!` only in a dev build).
    pub union_casts: HashMap<ExprId, Rc<StrSet>>,
    /// `catch let e as T` with a `T` that casts (keyed by the catch's span): its `cast`, which
    /// tests the error (a catch of any other `T` types it, as a typed `throws(T)` does).
    pub catch_casts: HashMap<Span, Rc<str>>,
    /// `catch ParseError.notANumber(let s)`, `catch let e as ParseError` of an untyped `throws`
    /// (keyed by the catch's span): the Bloom enum the error is tested to be one of, by its cases.
    pub catch_enums: HashMap<Span, DefId>,
    /// `catch let e as Missing` of a Bloom struct or class, or a TS class, that neither casts nor is an enum (keyed by the
    /// catch's span): the type the error is tested to be (a struct by its fields, a class by `instanceof`), so any other error
    /// goes on to the next catch, as Swift's does.
    pub catch_types: HashMap<Span, Ty>,
    /// A `break` (by its span) that leaves a `switch` (by its scrutinee's span), Swift's
    /// `break` in a case: the `switch`'s statement takes a label and the `break` names it.
    pub switch_breaks: HashMap<Span, Span>,
    /// `date + seconds` / `date - seconds`: a `Date` that much later or earlier.
    pub date_arithmetic: HashSet<ExprId>,
    /// `.frame(height: .window(0.75))` (and `minHeight:`, `maxHeight:`): a height that is that share of the window's, the call's
    /// id; its argument is the share (a `Double` from 0 to 1).
    pub window_lengths: HashSet<ExprId>,
    /// `if x is T`: the narrowed local and the one it narrows.
    pub narrowed: HashMap<ExprId, (LocalId, LocalId)>,
    /// Every narrowed local and the one it narrows, wherever the narrowing was read.
    pub narrowings: HashMap<LocalId, LocalId>,
    /// `@ref` names passed as the ref itself (`.ref(x)`), not its value.
    pub ref_objects: HashSet<ExprId>,
    /// `..props: Props`: the locals naming a view's whole props (emitted `props`).
    pub whole_props: HashSet<LocalId>,
    /// A hook function written without `->`: its result, inferred from its body (by the
    /// fn's span).
    pub fn_rets: HashMap<Span, Ty>,
    pub awaits: HashMap<ExprId, AwaitRes>,
    /// A Bloom async call under an `await` that covers more than it (Swift's `await a() + b()`):
    /// awaited where it is.
    pub implicit_awaits: HashSet<ExprId>,
    /// An `await` that covers such calls (its own operand is no promise): its operand as it is.
    pub covering_awaits: HashSet<ExprId>,
    /// `await (a, b)` of `async let`s: every one awaited together (`Promise.all`).
    pub await_all: HashSet<ExprId>,
    /// The `async let` locals (each holds its call's promise).
    pub async_lets: HashSet<LocalId>,
    pub tries: HashMap<ExprId, TryRes>,
    pub closures: HashMap<Span, ClosureInfo>,
    /// A `[String: V]` crossing between a JS object and a generic `[K: V]`'s `Map` (`DictBridge`).
    pub dict_bridges: HashMap<ExprId, DictBridge>,
    /// `a < b` (`<=`, `>`, `>=`) of a `Comparable` type, and `xs.sorted()`/`min()`/`max()` of
    /// its values: how they are ordered.
    pub orderings: HashMap<ExprId, Ordering>,
    /// `c.bump(by: 2)` of a `mutating func`: the receiver's place, written back with the copy the
    /// member gives (its `inout self`), as an `&arg`'s is.
    pub mutating_receivers: HashMap<ExprId, AssignRes>,
    /// `[1, 2]` where a `Set<T>` is expected: a set of the items.
    pub set_literals: HashSet<ExprId>,
    /// A dictionary, a set or a range whose sequence method is called (`d.map { $0.key }`), and
    /// the range of `Array(0..<n)`: read as its elements' array (`(key: K, value: V)` pairs, a
    /// range's `Int`s), with its own type.
    pub elements_of: HashMap<ExprId, Ty>,
    /// `{ k, v in … }` where a function of one tuple is expected: its parameters take the tuple
    /// apart, as `{ (k, v) in … }`'s do.
    pub splat_closures: HashSet<Span>,
    /// `[Int]()`, `[String: Int]()`: an empty collection of this type.
    pub empty_inits: HashMap<ExprId, Ty>,
    /// `a + b`, `-a` of a type with an operator's `static func` (`T$$add`, `T$$neg`): it, called.
    pub operator_calls: HashMap<ExprId, Rc<str>>,
    /// A generic function's implicit type parameters, by its span: each `C.Item` of a `C:
    /// Container` (an associated type), after its declared ones.
    pub assoc_generics: HashMap<Span, Vec<String>>,
    /// A TS value where a Bloom struct is expected (the interop rule): its type and the
    /// struct's; the emitted value is the TS value itself where the struct is a plain object
    /// (`emit::ts_passes`), else the struct of its declared fields alone, a copy.
    pub ts_structs: HashMap<ExprId, (Ty, Ty)>,
    /// Of `ts_structs`, the copies whose TS type Bloom reads as another than a field's (a TS enum
    /// where a string is declared, a tuple where a list): TypeScript decides, the copy emitted
    /// `satisfies` the struct (rulings file #14).
    pub ts_unchecked: HashSet<ExprId>,
    /// A `Foreign<"…">` alias the file declares or imports (`typealias Rows = Foreign<"{ … } |
    /// { … }">`): its text (or its mapped union's TS path) → the alias's name, which the emitted
    /// TS writes in its place (the text may name what only the declaring file imports).
    pub foreign_aliases: HashMap<String, String>,
    /// `p += q` (by the statement's span) of such a type: `p = func(p, q)`, its `+=` (an `inout`
    /// function gives `p` back) or its `+`.
    pub assign_operators: HashMap<Span, Rc<str>>,
    /// `d.filter { … }` / `s.filter { … }`: the elements' array made back into a value of this
    /// type (the receiver's).
    pub collected: HashMap<ExprId, Ty>,
    /// `VirtualList(posts) { post in … }`: the trailing row closures, handed FlashList's
    /// `{ item }` (`{ item, index }` when `true`: `VirtualList(posts.enumerated()) { i, post in … }`).
    pub row_closures: HashMap<Span, bool>,
    /// `VirtualList(posts) { post, index in … }`: a trailing row of the item, then its index.
    pub indexed_rows: HashSet<Span>,
    /// `Pager($page, count) { index in … }`: the trailing closure that draws the page at each index (`ui/social`'s stories, a person a page),
    /// called by the pager only for the page in front and the one on each side of it.
    pub pager_pages: HashSet<Span>,
    /// `VirtualList(people, renderRow)`: a Bloom function of the item, called with FlashList's
    /// `{ item }`'s item (`({ item }) => renderRow(item)`).
    pub row_values: HashSet<ExprId>,
    /// `RawText(c ? Text("v") : s)`: a text run that is a view in one branch and a string in
    /// the other, emitted as is (one Text host whose child is either).
    pub mixed_runs: HashSet<ExprId>,
    /// `@State var x = v` in a hook function's body, by the statement's span: its local (one
    /// `useState`; `x = …` is `AssignRes::State`, `$x` its binding).
    pub hook_states: HashMap<Span, LocalId>,
    /// Pattern span → the type it matches; binding span → its local.
    pub pattern_tys: HashMap<Span, Ty>,
    pub pattern_locals: HashMap<Span, LocalId>,
    /// A `let`/`var` that shadows a parameter, a prop or an outer local (`let x = x ?? 0`), by
    /// its name's span: its JS name (`x$1`). JS has one scope for a function's parameters and
    /// body, and `const x = x` reads the new `x` before it is set.
    pub renamed: HashMap<Span, String>,
    /// `ts.state ?? {}` with a TS type of required fields: the `{}`, a patch typed as one in TS.
    pub partial_fallbacks: HashSet<ExprId>,
    /// Item index → its locals: a fn's parameters, a view's info.
    pub fn_params: HashMap<Span, Vec<LocalId>>,
    pub views: HashMap<usize, ViewInfo>,
    /// Item index → the local it declares.
    pub items: HashMap<usize, LocalId>,
    /// The module functions (local and imported) and view members that take live parameters on the DOM
    /// ([`live_view_fn`]): a view calls one with each reactive argument as a getter (`$r(() => …)`), which its body
    /// reads where it uses it (`$v(tabs)`), as a struct view reads its props. Only eager reads invalidate the call.
    pub live_view_fns: HashSet<LocalId>,
    /// The module functions (by their lowered names: `unreadLabel`, `Badge$text`, this module's and imported) whose bodies read an
    /// `@Observable` model's state through its type (`Store.shared.unread`), or call one that does: a view reads a call of one in a
    /// reactive region (`$r`), so what it reads subscribes it, as an inline `Store.shared.unread` does.
    pub model_fns: HashSet<String>,
    /// Type names the module declares or imports: what the emitter names them.
    pub type_imports: Vec<String>,
    /// Imported names that are types only (a struct or enum of another `.bloom` module,
    /// a TS interface): emitted as `import type`.
    pub type_only_imports: HashSet<Span>,
    /// The names an assignment writes (`count` in `count += 1`): written, not read.
    pub assign_targets: HashSet<ExprId>,
    /// The root of a place written through a type's static member (`Session.shared` in `Session.shared.beforeSignOut = …`): the
    /// static's own name, where a backend stops walking the place.
    pub static_place_roots: HashSet<ExprId>,
    /// Each written type's span → the type it names.
    pub type_exprs: HashMap<Span, Ty>,
    /// `Foreign` values accepted as a Bloom type: emitted `(value satisfies T)`.
    pub foreign_checks: HashMap<ExprId, Ty>,
    /// Every file the check read: imported `.bloom` modules, TS declarations
    /// (through re-exports), the `tsconfig.json` whose `paths` resolved them.
    pub dependencies: FileSet,
    /// Struct constructions passed as a record type with fewer fields (emitted through a temp).
    pub widened: HashSet<ExprId>,
    /// Builder lines that are a list of views (`Menu { glyph; rows }`): their items are the
    /// parent's children, spread as the embedded language's `...rows` where a `for` would be.
    pub view_lists: HashSet<ExprId>,
    /// Bloom views where TS takes a React element (a prop, an argument, what a TS callback
    /// returns): emitted as `toElement(view)`.
    pub elements: HashSet<ExprId>,
    /// Member chains read where they were narrowed present (emitted `u.name!`).
    pub narrowed_paths: HashSet<ExprId>,
    /// Objects a member or method reads through an optional chain (`a?.b` in `a?.b.c`): `none`
    /// at run time when an earlier `?.` was.
    pub chain_links: HashSet<ExprId>,
    /// Trailing builders that fill a view's `View`/`View?` property (emitted as its children).
    pub builder_props: HashSet<Span>,
    /// Trailing builders of a TS component that fill a node prop other than `children`
    /// (`content: ReactNode`), by the builder's span: the prop's name.
    pub component_slots: HashMap<Span, String>,
    /// A TS component's one-line builder that is text (`TextFieldLabel { label }`): JSX text
    /// children, passed as they are.
    pub text_children: HashSet<Span>,
    /// `xs[i]` on an array: an element, bounds-checked in dev (`$get`), read as is in
    /// release. The value says whether the element type is itself optional.
    pub list_reads: HashMap<ExprId, bool>,
    /// `xs[1..<3]`, `xs[2...]`, `xs[..<n]`, `xs[r]` on an array: the elements the range covers,
    /// a new array (Swift's `ArraySlice`, as an `Array`).
    pub slices: HashSet<ExprId>,
    /// `@jsNull func f() -> T?`: a function whose `none` is TS's `null` (`T | null`), by span.
    pub js_null: HashSet<Span>,
    /// The views a call builds by name (`Loading()`): a `Screen` among them is mounted as an
    /// element (the emitter binds it to its name).
    pub built_views: HashSet<String>,
    /// The names in scope that are another module's `struct X: Screen` (or `Layout`): React
    /// components the router draws, mounted as elements where they are drawn (`built_views`'
    /// screens are this file's own).
    pub imported_screens: HashSet<String>,
    /// Each view with a handle (`public func`s), its own or imported, by its name: the handle's
    /// type, what a `ViewRef<Field>` holds (`field?.focus()`).
    pub view_handles: HashMap<String, Ty>,
    /// `@Forwarded let ref: ViewRef<T>?`: each view's forwarded ref, a `LocalKind::Ref` that is
    /// the caller's ref (`$ref` on TS), only passed on with `.ref(ref)`.
    pub forwarded_refs: HashSet<LocalId>,
    /// `lazy { import("./Panel").then { m in ({ default: m.Panel }) } }` (React's): the call
    /// whose loader the emitter wraps in the runtime's `lazyLoader`, so a module's `default` that
    /// is a Bloom view is drawn as a component, not called as one.
    pub lazy_calls: HashSet<ExprId>,
    /// The views `import lazy { X } from "./X"` names: loaded when a `Deferred` first draws one,
    /// or `preload(X)`, never with this module.
    pub lazy_views: HashSet<LocalId>,
    /// A view's `let`s, and a hook function's top-level ones, whose value calls a hook (drawn
    /// every render, never in a memo scope).
    pub hook_lets: HashSet<Span>,
    /// A Bloom call in a `.task` that leaves out its `cancellation: TaskSignal?` (`sleep(for:)`,
    /// `HTTPClient`'s): the call's id and that parameter's slot, which takes `Task.signal`, so the
    /// work is cancelled with the task, as Swift's child work is.
    pub implicit_signals: HashMap<ExprId, usize>,
    /// `x as? JSError` (or `HTTPError`) on a TS value: the cast's argument is that value, which
    /// TS takes as an `Error` there (`x as unknown as Error`).
    pub foreign_casts: HashSet<ExprId>,
    /// The BloomUI forms the lowering rewrote before checking (`List`, `ForEach`, `Label`, an
    /// icon member), by their ids in the parser's tree: what a native backend draws as written
    /// (`backend::native_tree`'s `file`). Their arguments and closures are typed in this result.
    pub ui_forms: HashMap<ExprId, crate::bloomui::UiForm>,

    /// `await counter.count` (Swift's): an actor's stored `var` read from outside it, after the
    /// actor's calls queued before it (`Promise.resolve().then(() => counter.count)`).
    pub actor_reads: HashSet<ExprId>,
    /// `await x.m()` from outside the main actor, where `x` is a `@MainActor` class's (or `m` a
    /// `@MainActor` function): the `await`s whose operand runs on the main actor, and the values
    /// of `async let`s that do (`async let t = x.m()`, awaited by its child task). Kotlin runs
    /// them there (`withContext(BloomMain.dispatcher)`); TS, on its one thread, awaits them.
    pub main_awaits: HashSet<ExprId>,
    /// `Task.run { … }` started on the main actor (the `Task.run` member's id): its work runs
    /// there too, as Swift's `Task { }` inherits its actor.
    pub main_tasks: HashSet<ExprId>,
    /// A value of a type declared `Error` passed where an `Error` is taken: TS's `Error` there
    /// (`x as unknown as Error`), as Bloom reads it one.
    pub error_values: HashSet<ExprId>,
    /// `xs.sorted()`, `xs.min()`, `xs.max()` with no order given: the elements' natural order.
    pub natural_orders: HashSet<ExprId>,
    /// `.modifier(X(…))` with `X` a `struct X: ViewModifier` (2.0): the `.modifier` call's id,
    /// and whether `X` keeps state (hooks, `@State`, effects), so its function is called once
    /// per render at the top of the view applying it, where a stateless one is called in place.
    pub view_modifiers: HashMap<ExprId, bool>,
    /// The keys of dictionary elements assigned in place (`table[k] = v`), by the key's id: the
    /// dictionary rebuilt with the key (`{ ...table, [k]: v }`), not a list's `$at`.
    pub map_writes: HashSet<ExprId>,
    /// Locals bound to a value optional only through a guard kept on a TS value TS says is
    /// present (`let postId = viewPost?.id`): a cache of one declares no type, so TS's (`string`)
    /// is the one it reads.
    pub claim_only: HashSet<LocalId>,
    /// `{}` where a TS object type Bloom does not map is expected: the empty object, not a closure.
    pub empty_objects: HashSet<ExprId>,
    /// Equality or list search on a type compared field by field: the type.
    pub structural: HashMap<ExprId, Ty>,
    /// Module constants whose record literal keeps its string literals' types (`let SIZES =
    /// { small: "8" }` is `{ small: "8" }`), by the value's id: TS's `as const`.
    pub literal_consts: HashSet<ExprId>,
    /// Equality or list search on a type parameter constrained `Equatable`: its witness parameter.
    pub witness_eq: HashMap<ExprId, String>,
    /// The module's declared conformances to protocols, with how each requirement is met.
    pub conformances: Vec<Conformance>,
    /// A view's index → each `@Observable` model it holds and the fields it reads of it.
    pub observed: HashMap<usize, Vec<(LocalId, Vec<String>)>>,
    /// The `(view, model)` pairs of [`Checked::observed`] read while the view draws (its members, its body, a
    /// function that returns a view), not only in a handler: the DOM subscribes those where the model is bound.
    pub observed_drawn: HashSet<(usize, LocalId)>,
    /// A value passed as `any P`: its type and the protocol (`{ self, w: T$$P }`).
    pub packs: HashMap<ExprId, (DefId, DefId)>,
    /// `item as? Post` of an `any Titled` (or `any Titled?`): the type and the protocol whose
    /// witness (`Post$$Titled`) the value carries when it is a `Post`.
    pub existential_casts: HashMap<ExprId, (DefId, DefId)>,
    /// A generic call's witnesses, after its arguments, for its constraints in order.
    pub witness_args: HashMap<ExprId, Vec<Option<WitnessArg>>>,
    /// `@Environment(\.k)` (by the state's span): the environment key `k` in scope, or
    /// `None` for a built-in one (`environmentValues.k`).
    pub env_keys: HashMap<Span, Option<LocalId>>,
    /// A generic function's witness parameters (by the function's span): each one's name
    /// and what it witnesses.
    pub witness_params: HashMap<Span, Vec<(String, u32, Bound)>>,
    /// A generic function's or view's shape-bounded type parameters (by its span): each
    /// one's index and shape, which TS writes `T extends Shape`.
    pub shapes: HashMap<Span, Vec<(u32, Ty)>>,
    /// `@Transparent` structs (Rust's `#[repr(transparent)]`): exactly one stored field, and a
    /// value of the struct is that field's value (TS: `type UniqueID = string`; Kotlin: a
    /// `@JvmInline value class`; Swift: a struct). Construction is the field's value, a read of
    /// the field is the value itself, and `==` compares the field.
    pub transparent: HashSet<DefId>,
    /// The structs written Swift's way (2.0: `let` and `var` stored properties), whose `var`s the
    /// emitted TS has as mutable properties; a 0.x struct's fields, `var`s too, stay `readonly`.
    pub swift_structs: HashSet<DefId>,
    /// `@discriminator("type")` enums: each case one unlabelled struct, flat on the wire and in TS
    /// (`{ type: "image" } & ImageMedia`), the case's tag beside the struct's own fields.
    pub flat_enums: HashSet<DefId>,
    /// `UniqueID()` as a `@State`'s initial value (a view's, or a hook function's): the call's
    /// id. A stable identity for the view's life, React's `useId()` on the TS backend; the
    /// state has no setter.
    pub unique_ids: HashSet<ExprId>,
    /// `value["key"]` / `value[i]` / `value?["key"]` of a `JSONValue`: a lenient read, `none`
    /// when the value is not an object (an array) or has nothing there (`Index`/`OptIndex`).
    pub json_reads: HashSet<ExprId>,
}

impl CheckResult {
    /// Whether `ty` is a `@Transparent` struct: its stored field and that field's type.
    pub fn transparent_field(&self, ty: &Ty) -> Option<(String, Ty)> {
        let Ty::Adt(def, args) = ty else { return None };
        if !self.transparent.contains(def) {
            return None;
        }
        let field = self.defs[*def].fields().first()?;
        Some((field.name.clone(), substitute(&field.ty, args)))
    }

    pub fn types(&self, _source: &str) -> Vec<(Span, String)> {
        let mut out: Vec<(Span, String)> = self
            .spans
            .iter()
            .map(|(span, ty)| (*span, Display { ty, defs: &self.defs }.to_string()))
            .collect();
        out.sort_by_key(|(span, _)| (span.start, std::cmp::Reverse(span.end)));
        out
    }
}

/// A function frame: what `return` and `?` refer to, and whether `await` may appear.
struct Frame {
    ret: Ty,
    is_async: bool,
    /// A closure: `await` makes it async.
    closure: bool,
    /// The states written so far in this frame (B0410).
    written: HashSet<LocalId>,
    /// Inside `.task { }`: `Task.signal` is in scope.
    task: bool,
    /// A render frame (a view's members and body): states are not written here.
    render: bool,
    /// A `task { … }`: an async call here starts without being awaited.
    spawn: bool,
    /// An `effect` past a `defer` at its top: its cleanup is set, so it does not `return`.
    cleanup: bool,
    /// A closure TS calls, or `catching { … }`'s block: `?` on a `Result` throws its
    /// error (rejecting the promise, or caught), and does not change the result.
    throws: bool,
    /// A `func … throws(E)`: what a `throw` here throws (`Unknown` for an untyped `throws`).
    raises: Option<Ty>,
    /// The `do { … } catch` blocks around this point of the frame: a `try` here is caught.
    handled: u32,
    /// Isolated to the main actor (Swift's `@MainActor`): a `@MainActor` class's member or
    /// function, a view's body, members and handlers, and any closure or task started in one.
    /// A `@MainActor` class's members are read and called here as they are, and need `await`
    /// from anywhere else.
    main: bool,
}

/// What a `break` or `continue` leaves.
#[derive(Debug, Clone)]
enum Breakable {
    /// A `for` or `while`, and its name (`outer: for …`).
    Loop(Option<String>),
    /// A `switch` statement, by its scrutinee's span.
    Switch(Span),
}

/// A generic call waiting for its witnesses: the call, its type arguments, its constraints,
/// where it is, and the constrained type parameters in scope there.
type PendingWitnesses = (ExprId, Vec<(Ty, Rc<str>)>, Span, Vec<(String, Bound)>);

/// A constrained type's argument waiting for its check (`Checker::type_bound`): it, the
/// protocol, where, and the bounds in scope there.
type PendingTypeBound = (Ty, String, Span, Vec<(String, Bound)>);

/// A shape-bounded type argument waiting for its check: it, its shape, where, and the shapes
/// in scope there.
type PendingShape = (Ty, Ty, Span, Vec<(String, Ty)>);

/// A TS type that is a React ref: a `@ref` passed there is the ref, not its value.
fn is_ref_type(text: &str) -> bool {
    // `RefObject<T>`, `React.Ref<T>`, `import("react").MutableRefObject<T>`, a union with one.
    text.split(|c: char| !(c.is_alphanumeric() || c == '_' || c == '<')).any(|word| {
        matches!(
            word.split('<').next(),
            Some("RefObject" | "MutableRefObject" | "Ref" | "LegacyRef" | "ForwardedRef" | "RefCallback")
        ) && word.contains('<')
    })
}

/// A member chain's fields from its root, each marked when read through `?.`.
type FieldPath = Vec<(String, bool)>;

/// A type name in scope.
#[derive(Debug, Clone)]
enum TypeName {
    Def(DefId),
    Alias(Ty, usize),
    Ty(Ty),
}

pub struct Checker<'o> {
    source: &'o str,
    path: PathBuf,
    options: &'o Options,
    pub out: CheckResult,
    vars: Vec<Option<Ty>>,
    /// Record types by shape (`record_type`).
    records: HashMap<String, DefId>,
    scopes: Vec<HashMap<String, LocalId>>,
    type_names: HashMap<String, TypeName>,
    /// Type parameters in scope (innermost last).
    generics: Vec<String>,
    frames: Vec<Frame>,
    ts_named: HashMap<(PathBuf, String), Ty>,
    /// The file's named imports as TS's (`import type { Post } from "./types";`, a `.bloom`
    /// module's by its `.bloom` path), and the names they bring: a `Foreign<"…">` union naming
    /// them is read with them (`ts::foreign_literal`).
    foreign_imports: Vec<String>,
    foreign_names: HashSet<String>,
    /// `associatedtype Item: Hashable`: each protocol's associated types' bounds, by protocol.
    assoc_bounds: HashMap<DefId, Vec<(String, String)>>,
    /// `import * as ns from "…"`: the TS file each namespace names, for its members.
    ts_namespaces: HashMap<String, Rc<ts::TsFile>>,
    /// The view being checked.
    view: Option<usize>,
    /// The names of the view's `public func`s, its handle: a parent calls them from a handler, so they are no render functions.
    handle_fns: HashSet<String>,
    /// The `async let`s not yet awaited: whether the call throws, and the scope depth.
    pending: HashMap<LocalId, (bool, usize)>,
    /// The outermost call of a view member's value may be a hook.
    hook_allowed: bool,
    /// The `struct X: ViewModifier`s in scope, by name: whether each keeps state.
    modifier_decls: HashMap<String, bool>,
    /// The `@available(*, deprecated|unavailable)` declarations in scope, by the name they are
    /// declared or imported as (a type's, a module value's, a member's lowered function's).
    available: HashMap<String, Rc<crate::available::Availability>>,
    /// The file's own declarations that are deprecated or unavailable: a use inside one is not
    /// reported (Swift's rule).
    available_spans: Vec<Span>,
    /// Checking a view's `body` directly (not a member, a closure or a `for` row): the first
    /// local the body declares. A stateful modifier is applied only here, reading what is
    /// declared before it.
    modifier_site: Option<usize>,
    /// TS error classes imported by name (`class PollContractError extends Error`): each one's
    /// TS type text, and the name its class is read by (`err is PollContractError`).
    error_classes: HashMap<String, String>,
    /// `try? a ?? b`: the `??`'s id and where the `try?` starts, while its operand is checked.
    try_default: Option<(ExprId, u32)>,
    /// The type variables of TS generics' instantiations (`instantiate`), TS's to infer.
    ts_vars: HashSet<u32>,
    /// The derived `Codable` codecs (`T.self`) declared ahead of their place, by name span.
    codecs_ahead: HashMap<Span, LocalId>,
    /// The `.modifier(X(…))` argument being checked: the one place `X(…)` is not B0421.
    modifier_arg: Option<ExprId>,
    /// Calls that may be hooks as that call's arguments (`useAccount(useRoutedName())`): they
    /// run on every render, in the same order, as the call does.
    hook_args: HashSet<ExprId>,
    /// `f({ clearCachedData })`: a parenthesised argument that is a closure of one bare name,
    /// which reads as JS's object shorthand; an error where TS takes it unchecked.
    shorthand_args: HashSet<ExprId>,
    /// In a hook function (`fn useX`): the scope depth of its body, whose `let`s and result
    /// may call hooks.
    hook_body: Option<usize>,
    /// The `@State`'s initial value being checked: `UniqueID()` may be it (B0420 elsewhere).
    unique_id_state: Option<ExprId>,
    /// The frame of the hook function being checked: its closures are cached across calls, so
    /// a `var` of its own is not one they may capture.
    hook_frame: Option<usize>,
    /// `var`s a closure may capture, read and write (Swift's): one declared in a function, a
    /// closure or a handler, by its name's span. Not one of a view's render or of a hook
    /// function, whose closures are cached across renders and would keep a stale binding.
    capturable: HashSet<Span>,
    /// Whether the call just checked was a hook.
    was_hook: bool,
    /// Inside a `Deferred`'s content: a lazy view may be drawn there.
    deferred_depth: usize,
    /// The body's root chain may carry `.task`.
    task_allowed: bool,
    /// The next `builder` is a branch of a root view (`child`'s `if`/`switch`): its view takes a `.task` as the root's does.
    branch_root: bool,
    /// Spans already reported: one error per place.
    reported: HashSet<Span>,
    /// Expressions optional only because a `?.` before them in their chain was `none`:
    /// the rest of the chain reads their value (`b?.label.count`), as JS short-circuits.
    chained: HashSet<ExprId>,
    /// Checking `.ref(x)`'s argument: a `@ref` there is the ref itself.
    ref_object: bool,
    /// Expressions in a child's place (a builder line, a node's children, `Embed`'s value, and
    /// the branches of a conditional there): a list of views is a child (TS's `Child` is).
    child_slots: HashSet<ExprId>,
    /// A text run's place (`Text(…)`, `RawText(…)`): a conditional there may be a view in one
    /// branch and a string in the other (TS's `<Text>{c ? <Link/> : s}</Text>`).
    pub(super) run_slots: HashSet<ExprId>,
    /// JS's globals imported from "js" (`Number`, `Math`): functions and namespaces, never a
    /// TS component, whatever their case.
    pub(super) js_globals: HashSet<LocalId>,
    /// The names declared overloaded by their labels (`describe` of `describe$0$count`,
    /// `Double$formatted` of `Double$formatted$0$digits`): a call picks one by its labels.
    pub(super) overloaded: HashSet<String>,
    /// The closure being checked has a `try` or a `throw` nothing in it catches: its function
    /// type throws.
    escaped_throw: bool,
    /// The closures (by span) whose function type throws.
    pub(super) throwing_closures: HashSet<Span>,
    /// The pairs of TS object types being compared field by field (a recursive interface
    /// fits itself while it is compared).
    structural: Vec<(DefId, DefId)>,
    /// The next closure checked is `catching { … }`'s block (its frame throws).
    pub(super) closure_throws: bool,
    /// Member chains of immutable values narrowed present (`u.name != none`): the
    /// scope depth, the root local, the path (`?.` marked) and the present type.
    paths: Vec<(usize, LocalId, FieldPath, Ty)>,
    /// Inside `try …`: a call of a throwing function here is marked.
    trying: bool,
    /// TS type aliases of a component type (`type NameComponent = React.ComponentType<P>`), by
    /// their `Foreign` text: a value of one is drawn where it is called.
    component_aliases: HashSet<String>,
    /// Checking `e?`'s `e`: an awaited TS promise's `Result` is handled there.
    questioned: bool,
    /// The `await` whose value is dropped (a line of its own, `await save()`): a TS promise's
    /// `Result` there would drop its rejection.
    discarded_await: Option<ExprId>,
    /// Reads of `@Observable` models by views: the view, the local holding the model, the read.
    view_reads: Vec<(usize, LocalId, Read)>,
    /// The member function of a type being checked (`FeedModel$like`), and what each
    /// member of an `@Observable` class reads of its `self`.
    member_fn: Option<String>,
    member_reads: HashMap<String, HashSet<Read>>,
    /// The functions this file declares (its classes' lowered members among them): a member
    /// with no entry in `member_reads` reads nothing of its `self` only when it is one of these.
    /// One read from another file (its module's or an imported one's) was never checked here.
    own_fns: HashSet<String>,
    /// The constrained type parameters in scope: each one's name and bound.
    bounds_in_scope: Vec<(String, Bound)>,
    /// The type parameters in scope bounded by a shape (`<T: ProfileGridEntry>`): each one's
    /// name and shape, whose fields a value of it has.
    shapes_in_scope: Vec<(String, Ty)>,
    /// Checking a module constant's record literal: its string literal fields keep their types.
    literal_record: bool,
    /// Declaring a `let`/`var` statement's names: one that shadows is renamed (`renamed`).
    binding_stmt: bool,
    /// `let label: String` with no value: a `let` its deferred initialization assigns (once, on
    /// each path: `deferred_flow`).
    deferred_lets: HashSet<LocalId>,
    /// The defaults `infer_field_types` checked already (the field's type is theirs).
    inferred_defaults: HashSet<ExprId>,
    /// `let path = pathOf()` with a TS value: the local holds TS's claim (`ts_claimed`).
    ts_claimed_locals: HashSet<LocalId>,
    /// What each call is expected to give (by its id), for a generic method's result.
    call_expected: HashMap<ExprId, Ty>,
    /// Calls whose expected type is only inferred, from a sibling (a list literal's earlier item,
    /// a ternary's first branch): it is not met with a generic method's result, which only a
    /// declared type (an annotation, a parameter's) is.
    inferred_expected: HashSet<ExprId>,
    /// The loops and `switch`es around this point, innermost last, each with the frame it is
    /// in: what `break` and `continue` leave.
    breakables: Vec<(usize, Breakable)>,
    /// The base of an implicit member chain (`.dateTime` of `.dateTime.month()`), by its id: the
    /// type the whole chain is expected to be.
    implicit_chains: HashMap<ExprId, Ty>,
    /// Record literals a closure gives (its tail, its `return`s) when its result type is not
    /// written: an expected struct types them but takes their extra fields, as TS checks no
    /// excess property on a callback's result.
    callback_results: HashSet<ExprId>,
    /// Values optional only through a guard kept on a TS value TS says is present
    /// (`viewPost?.id`, `viewPost` a TS `HydratedPost`): TS's own type is the present one.
    claim_only: HashSet<ExprId>,
    /// Calls of a shape-bounded generic, checked once their type arguments are known: each
    /// type argument, its shape, where, and the shapes in scope there.
    pending_shapes: Vec<PendingShape>,
    /// Inside a class's `init`: its fields are set directly, its `let`s too.
    in_init: bool,
    /// Checking a mutating member's receiver (`xs.append(v)`, `Some(true)`) or an `inout`
    /// argument (`&xs`, `Some(false)`) as the place it writes.
    mutating_receiver: Option<bool>,
    /// `&x` arguments an `inout` parameter takes (by id); `&` anywhere else is B0406.
    inout_allowed: HashSet<ExprId>,
    /// The frame of the `init` being checked, and whether it is failable (`init?`): its `return`
    /// gives no value (`return none` fails an `init?`).
    init_frame: Option<(usize, bool)>,
    /// `EnvironmentKey(…, default: v)` calls → `v`'s type, and the module constants that
    /// hold one → that type: what a key of this file holds.
    env_values: HashMap<ExprId, Ty>,
    key_values: HashMap<LocalId, Ty>,
    /// Generic calls whose witnesses are found once their type arguments are known: the
    /// call, its type arguments, its constraints, where, and the bounds in scope there.
    pending_witnesses: Vec<PendingWitnesses>,
    /// The enums declared `Comparable` (`enum Size: Comparable`).
    comparable: HashSet<DefId>,
    /// Checking a `switch` case that ends in `fallthrough`: there it is allowed.
    fallthrough_ok: u32,
    /// The closure about to be checked is `reduce(into:)`'s: its first parameter is a `var`.
    mutable_first_param: bool,
    /// Inside an `await` covering an expression (`await a() + b()`): its async calls are awaited.
    covering: u32,
    /// The `await` whose operand is being checked, outside any closure in it: a `@MainActor`
    /// member read or called there hops to the main actor (`main_awaits`).
    hop_await: Option<ExprId>,
    /// The functions declared `@MainActor`, by name.
    main_fns: HashSet<String>,
    /// `Task.run`'s work, by its span: it runs where it is started, so it keeps the main actor
    /// even though it is async (it may be checked more than once, for inference).
    task_work: Option<Span>,
    /// A constrained struct's type parameters (`struct Cache<K: Hashable, V>`): each one's
    /// index and protocol, by its def. A type naming it with arguments is checked against them.
    type_bounds: HashMap<DefId, Vec<(usize, String)>>,
    /// Each type argument waiting for that check (when every conformance is known): it, the
    /// protocol, where, and the bounds in scope there.
    pending_type_bounds: Vec<PendingTypeBound>,
    /// When analysing for an editor: each checked expression's expected type.
    pub expected: Option<Vec<(Span, Ty)>>,
    /// Whether every typed span is kept (for hover and analysis; a compile does not read them).
    spans: bool,
}

/// Whether the module function `item` (of type `ty`) takes live parameters on the DOM ([`CheckResult::live_view_fns`]): a
/// function that draws a view (`-> View`, `-> View?`), not `@jsOptions` (one object of them), not an extern module's binding
/// (its body hands each parameter to the package, which takes plain values), with a parameter [`live_param_ty`] takes.
pub fn live_view_fn(item: &Item, ty: &Ty) -> bool {
    !crate::externs::is_binding(item) && live_view_signature(ty)
}

/// A helper declared inside a view follows the same calling convention as a module's view function.
fn live_view_signature(ty: &Ty) -> bool {
    let Ty::Fn(f) = ty else { return false };
    let draws = match &f.ret {
        Ty::View(_) => true,
        Ty::Option(inner) => matches!(**inner, Ty::View(_)),
        _ => false,
    };
    draws
        && !f.options
        && !f.ts
        && !f.is_async
        && f.params.iter().any(|p| !p.rest && !p.inout && live_param_ty(&p.ty))
}

/// Whether a live view function's parameter of type `ty` is live (a getter its body reads where it uses it): data. A function
/// (a closure it calls, `destination: (R) -> View`) is the value itself, read when it is called; a view (or a list of them) is
/// built by the caller where it is placed; a binding is its own getter and setter; a namespace is an identity.
pub fn live_param_ty(ty: &Ty) -> bool {
    match ty {
        Ty::Fn(_) | Ty::View(_) | Ty::Binding(_) => false,
        // A `@Namespace`'s scope: an identity the function hands on as it is.
        Ty::Foreign(path) if &**path == NAMESPACE_TY => false,
        Ty::Option(inner) | Ty::List(inner) => live_param_ty(inner),
        _ => true,
    }
}

pub fn check(file: &File, source: &str, filename: &str, options: &Options) -> CheckResult {
    let mut checker = Checker::new(source, filename, options);
    checker.module(file);
    checker.finish()
}

/// Checks `file` for the emitter, without the typed spans hover reads.
pub fn check_for_emit(file: &File, source: &str, filename: &str, options: &Options) -> CheckResult {
    let mut checker = Checker::new(source, filename, options);
    checker.spans = false;
    checker.module(file);
    checker.finish()
}

/// Checks `file` and records each expression's expected type (for an editor).
pub fn check_recording(
    file: &File,
    source: &str,
    filename: &str,
    options: &Options,
) -> (CheckResult, Vec<(Span, Ty)>, PathBuf) {
    let mut checker = Checker::new(source, filename, options);
    checker.expected = Some(Vec::new());
    checker.module(file);
    let path = checker.path.clone();
    let expected = checker.expected.take().unwrap_or_default();
    let expected = expected.into_iter().map(|(span, ty)| (span, checker.zonk(&ty))).collect();
    (checker.finish(), expected, path)
}

impl<'o> Checker<'o> {
    fn new(source: &'o str, filename: &str, options: &'o Options) -> Self {
        let path = match &options.root {
            Some(root) if Path::new(filename).is_relative() => root.join(filename),
            _ => PathBuf::from(filename),
        };
        Self {
            source,
            path,
            options,
            out: CheckResult::default(),
            vars: Vec::new(),
            records: HashMap::default(),
            scopes: vec![HashMap::default()],
            type_names: HashMap::default(),
            generics: Vec::new(),
            frames: vec![Frame {
                ret: Ty::Unit,
                is_async: false,
                closure: false,
                written: HashSet::default(),
                task: false,
                render: false,
                spawn: false,
                cleanup: false,
                throws: false,
                raises: None,
                handled: 0,
                // A module's constants are read from any thread (Swift's globals are nonisolated).
                main: false,
            }],
            ts_named: HashMap::default(),
            foreign_imports: Vec::new(),
            foreign_names: HashSet::default(),
            assoc_bounds: HashMap::default(),
            ts_namespaces: HashMap::default(),
            view: None,
            handle_fns: HashSet::default(),
            pending: HashMap::default(),
            hook_allowed: false,
            modifier_decls: HashMap::default(),
            available: HashMap::default(),
            available_spans: Vec::new(),
            modifier_site: None,
            modifier_arg: None,
            error_classes: HashMap::default(),
            try_default: None,
            ts_vars: HashSet::default(),
            codecs_ahead: HashMap::default(),
            hook_args: HashSet::default(),
            shorthand_args: HashSet::default(),
            hook_body: None,
            unique_id_state: None,
            hook_frame: None,
            capturable: HashSet::default(),
            was_hook: false,
            deferred_depth: 0,
            task_allowed: false,
            branch_root: false,
            reported: HashSet::default(),
            chained: HashSet::default(),
            ref_object: false,
            child_slots: HashSet::default(),
            run_slots: HashSet::default(),
            js_globals: HashSet::default(),
            overloaded: HashSet::default(),
            escaped_throw: false,
            throwing_closures: HashSet::default(),
            structural: Vec::new(),
            closure_throws: false,
            paths: Vec::new(),
            trying: false,
            questioned: false,
            component_aliases: HashSet::default(),
            discarded_await: None,
            view_reads: Vec::new(),
            member_fn: None,
            member_reads: HashMap::default(),
            own_fns: HashSet::default(),
            bounds_in_scope: Vec::new(),
            shapes_in_scope: Vec::new(),
            literal_record: false,
            binding_stmt: false,
            deferred_lets: HashSet::default(),
            inferred_defaults: HashSet::default(),
            ts_claimed_locals: HashSet::default(),
            call_expected: HashMap::default(),
            inferred_expected: HashSet::default(),
            implicit_chains: HashMap::default(),
            breakables: Vec::new(),
            callback_results: HashSet::default(),
            claim_only: HashSet::default(),
            pending_shapes: Vec::new(),
            in_init: false,
            mutating_receiver: None,
            inout_allowed: HashSet::default(),
            init_frame: None,
            env_values: HashMap::default(),
            key_values: HashMap::default(),
            pending_witnesses: Vec::new(),
            comparable: HashSet::default(),
            fallthrough_ok: 0,
            mutable_first_param: false,
            covering: 0,
            hop_await: None,
            main_fns: HashSet::default(),
            task_work: None,
            type_bounds: HashMap::default(),
            pending_type_bounds: Vec::new(),
            expected: None,
            spans: true,
        }
    }

    fn finish(mut self) -> CheckResult {
        let rets = std::mem::take(&mut self.out.fn_rets);
        self.out.fn_rets = rets
            .into_iter()
            .map(|(span, ty)| {
                // Nothing at the end of the body: it gives nothing.
                let ty = self.zonk(&ty);
                (span, if matches!(ty, Ty::Var(_)) { Ty::Unit } else { ty })
            })
            .collect();
        let types = std::mem::take(&mut self.out.types);
        self.out.types = types.into_iter().map(|(id, ty)| (id, self.zonk(&ty))).collect();
        let spans = std::mem::take(&mut self.out.spans);
        self.out.spans = spans.into_iter().map(|(span, ty)| (span, self.zonk(&ty))).collect();
        let locals = std::mem::take(&mut self.out.locals);
        self.out.locals = locals.into_iter().map(|l| Local { ty: self.zonk(&l.ty), ..l }).collect();
        let calls = std::mem::take(&mut self.out.calls);
        self.out.calls = calls
            .into_iter()
            .map(|(id, call)| match call {
                CallRes::OnChange(ty) => (id, CallRes::OnChange(self.zonk(&ty))),
                CallRes::Collection(ty) => (id, CallRes::Collection(self.zonk(&ty))),
                other => (id, other),
            })
            .collect();
        let structural = std::mem::take(&mut self.out.structural);
        self.out.structural = structural.into_iter().map(|(id, ty)| (id, self.zonk(&ty))).collect();
        let pattern_tys = std::mem::take(&mut self.out.pattern_tys);
        self.out.pattern_tys = pattern_tys.into_iter().map(|(s, ty)| (s, self.zonk(&ty))).collect();
        let closures = std::mem::take(&mut self.out.closures);
        self.out.closures =
            closures.into_iter().map(|(s, c)| (s, ClosureInfo { ret: self.zonk(&c.ret), ..c })).collect();
        for def in 0..self.out.defs.len() {
            let mut d = self.out.defs[def].clone();
            match &mut d.kind {
                DefKind::Struct(fields) => fields.iter_mut().for_each(|f| f.ty = self.zonk(&f.ty)),
                DefKind::Enum(variants) => {
                    variants.iter_mut().for_each(|v| v.payload.iter_mut().for_each(|p| p.1 = self.zonk(&p.1)))
                }
                DefKind::Protocol(requirements) => {
                    requirements.iter_mut().for_each(|r| r.ty = self.zonk(&r.ty))
                }
            }
            self.out.defs[def] = d;
        }
        self.out
    }

    // ---- diagnostics ----------------------------------------------------

    /// Records `span`'s type for hover and analysis.
    fn span_type(&mut self, (span, ty): (Span, Ty)) {
        if self.spans {
            self.out.spans.push((span, ty));
        }
    }

    fn report(&mut self, diagnostic: Diagnostic) {
        if self.reported.insert(diagnostic.span) {
            self.out.diagnostics.push(diagnostic);
        }
    }

    fn show(&self, ty: &Ty) -> String {
        let ty = self.zonk(ty);
        format!("`{}`", Display { ty: &ty, defs: &self.out.defs })
    }

    pub(super) fn mismatch(&mut self, span: Span, actual: &Ty, expected: &Ty) {
        let actual = self.zonk(actual);
        let expected = self.zonk(expected);
        if matches!(actual, Ty::Unknown) || matches!(expected, Ty::Unknown) {
            return;
        }
        if let Ty::Foreign(text) = &actual {
            let help = format!(
                "annotate it where Bloom first uses it: `let value: {} = …`; TypeScript then checks the boundary",
                Display { ty: &expected, defs: &self.out.defs }
            );
            let label = if text.is_empty() {
                "a TS value Bloom could not type".to_string()
            } else {
                format!("a TS value Bloom could not type (`{text}`)")
            };
            self.report(
                Diagnostic::error(
                    "B0601",
                    span,
                    format!("a `Foreign` value flows into {}", self.show(&expected)),
                )
                .label(label)
                .help(help)
                .spec("47-the-foreign-boundary"),
            );
            return;
        }
        let mut diagnostic = Diagnostic::error(
            "B0201",
            span,
            format!("expected {}, found {}", self.show(&expected), self.show(&actual)),
        )
        .label(format!("this is {}", self.show(&actual)))
        .spec("43-soundness-rules");
        let help = match (&actual, &expected) {
            (Ty::Float, Ty::Int) => {
                // `Int(x.rounded())`: rounded, then the `Int` (`Int(x)` alone truncates).
                let written = &self.source[span.start as usize..span.end as usize];
                let rounded = ["rounded()", "floor()", "ceil()", "truncated()"]
                    .iter()
                    .any(|m| written.ends_with(&format!(".{m}")));
                let simple = written.chars().all(|c| c.is_alphanumeric() || matches!(c, '_' | '.' | '$'));
                let fixed = match (rounded, simple) {
                    (true, _) => format!("Int({written})"),
                    (false, true) => format!("Int({written}.rounded())"),
                    (false, false) => format!("Int(({written}).rounded())"),
                };
                diagnostic = diagnostic.fix(span, fixed.clone());
                Some(format!(
                    "convert it: `{fixed}` (or `.floor()`, `.ceil()`, `.truncated()`; `Int(x)` alone truncates; a `Double` never narrows implicitly)"
                ))
            }
            (Ty::Option(inner), other) if self.compatible(inner, other) => Some(
                "it may be `none`: unwrap it with `?? fallback`, `if let value = …`, `?.` or `match`"
                    .to_string(),
            ),
            (Ty::Async(_), _) => Some("this is a pending async call: write `await` before it".to_string()),
            (Ty::Range(..), Ty::List(_)) => {
                let written = &self.source[span.start as usize..span.end as usize];
                diagnostic = diagnostic.fix(span, format!("Array({written})"));
                Some(format!("a range is not an array: make one, `Array({written})`"))
            }
            (Ty::Range(_, false), Ty::Range(_, true)) => {
                Some("`a..<b` stops before `b` (a `Range`); a `ClosedRange` is `a...b`".to_string())
            }
            (Ty::Range(_, true), Ty::Range(_, false)) => {
                Some("`a...b` holds `b` (a `ClosedRange`); a `Range` is `a..<b`".to_string())
            }
            (Ty::Promise(_), _) => {
                Some("this is a promise: write `await` before it, and handle its `Result`".to_string())
            }
            (Ty::Result(ok, _), other) if self.compatible(ok, other) => {
                Some("this is a `Result`: `match` it, or write `?` to return the error early".to_string())
            }
            (Ty::Str, Ty::Strings(set)) if set.token => Some(format!(
                "a `String` is not a token: write a literal (`\"{}\"`), or give the value the token type (`let x: {} = …`)",
                set.values.iter().find(|v| v.chars().any(|c| c.is_alphabetic())).cloned().unwrap_or_default(),
                token_type_name(&set.name)
            )),
            _ => None,
        };
        diagnostic = diagnostic.maybe_help(help);
        self.report(diagnostic);
    }

    // ---- types ----------------------------------------------------------

    fn fresh(&mut self) -> Ty {
        self.vars.push(None);
        Ty::Var(self.vars.len() as u32 - 1)
    }

    fn resolve(&self, ty: &Ty) -> Ty {
        let mut ty = ty.clone();
        while let Ty::Var(v) = ty {
            match &self.vars[v as usize] {
                Some(bound) => ty = bound.clone(),
                None => break,
            }
        }
        ty
    }

    pub fn zonk(&self, ty: &Ty) -> Ty {
        map_ty(ty, &mut |t| match t {
            Ty::Var(v) => self.vars[*v as usize].as_ref().map(|bound| self.zonk(bound)),
            _ => None,
        })
    }

    fn occurs(&self, var: u32, ty: &Ty) -> bool {
        let mut found = false;
        map_ty(&self.zonk(ty), &mut |t| {
            if *t == Ty::Var(var) {
                found = true;
            }
            None
        });
        found
    }

    /// One `.bloom` declaration reached through two imports (a module's own and another
    /// module's signature that names it): each import numbers its types anew.
    /// Where each of an imported module's `defs` is here: the def already here that is the same
    /// declaration ([`Self::same_declaration`]'s rule, a TS or record type by its name and
    /// origin), else a new one. A def read whole fills in one here that was read by its name
    /// only (an import cycle's [`shell_signatures`]).
    fn import_defs(&mut self, defs: &[Def]) -> Vec<DefId> {
        import_defs_into(&mut self.out.defs, defs)
    }

    fn same_declaration(&self, a: DefId, b: DefId) -> bool {
        let (x, y) = (&self.out.defs[a], &self.out.defs[b]);
        let bloom = |o: &Origin| matches!(o, Origin::Bloom { .. } | Origin::Local);
        x.name == y.name
            && x.generics.len() == y.generics.len()
            && bloom(&x.origin)
            && bloom(&y.origin)
            && matches!(x.origin, Origin::Bloom { .. }) | matches!(y.origin, Origin::Bloom { .. })
            && std::mem::discriminant(&x.kind) == std::mem::discriminant(&y.kind)
    }

    fn unify(&mut self, a: &Ty, b: &Ty) -> bool {
        let a = self.resolve(a);
        let b = self.resolve(b);
        match (&a, &b) {
            (Ty::Var(x), Ty::Var(y)) if x == y => true,
            (Ty::Var(x), other) | (other, Ty::Var(x)) => {
                if self.occurs(*x, other) {
                    return false;
                }
                self.vars[*x as usize] = Some(other.clone());
                true
            }
            (Ty::Unknown, _) | (_, Ty::Unknown) | (Ty::Never, _) | (_, Ty::Never) => true,
            (Ty::Foreign(_), Ty::Foreign(_)) | (Ty::View(_), Ty::View(_)) => true,
            (Ty::List(x), Ty::List(y))
            | (Ty::Map(x), Ty::Map(y))
            | (Ty::Set(x), Ty::Set(y))
            | (Ty::Option(x), Ty::Option(y))
            | (Ty::Partial(x), Ty::Partial(y))
            | (Ty::Async(x), Ty::Async(y))
            | (Ty::Promise(x), Ty::Promise(y))
            | (Ty::Binding(x), Ty::Binding(y)) => self.unify(x, y),
            (Ty::Range(x, c1), Ty::Range(y, c2)) => c1 == c2 && self.unify(x, y),
            (Ty::Result(a1, b1), Ty::Result(a2, b2))
            | (Ty::JsMap(a1, b1), Ty::JsMap(a2, b2))
            | (Ty::Dict(a1, b1), Ty::Dict(a2, b2)) => self.unify(a1, a2) && self.unify(b1, b2),
            (Ty::KeyPath(a1, b1, w1), Ty::KeyPath(a2, b2, w2)) => {
                w1 == w2 && self.unify(a1, a2) && self.unify(b1, b2)
            }
            (Ty::Tuple(x, _), Ty::Tuple(y, _)) => {
                x.len() == y.len() && x.iter().zip(y).all(|(x, y)| self.unify(x, y))
            }
            (Ty::Adt(d1, x), Ty::Adt(d2, y)) => {
                (d1 == d2 || self.same_declaration(*d1, *d2))
                    && x.len() == y.len()
                    && x.iter().zip(y).all(|(x, y)| self.unify(x, y))
            }
            (Ty::Strings(x), Ty::Strings(y)) => x.name == y.name || x.values == y.values,
            (Ty::Fn(f), Ty::Fn(g)) => {
                f.params.len() == g.params.len()
                    && f.is_async == g.is_async
                    // `throws` is part of the type (`[() throws -> Int]` is not `[() -> Int]`); a
                    // TS function type has no checked errors.
                    && (f.throws == g.throws || f.ts || g.ts)
                    && f.params.iter().zip(&g.params).all(|(p, q)| self.unify(&p.ty, &q.ty))
                    && self.unify(&f.ret, &g.ret)
            }
            (Ty::Param(x, _), Ty::Param(y, _)) => x == y,
            _ => a == b,
        }
    }

    /// Whether two types could be the same, without binding anything.
    fn compatible(&self, a: &Ty, b: &Ty) -> bool {
        let a = self.zonk(a);
        let b = self.zonk(b);
        a == b || matches!(a, Ty::Var(_)) || matches!(b, Ty::Var(_))
    }

    /// Whether a value of `actual` fits where `expected` is wanted (spec 4.2):
    /// `T` promotes to `T?`, a token is a `String`, a struct is its own patch,
    /// anything flows into TS, and a function returning anything fits one
    /// returning `Unit`.
    /// The structural record type of `fields`: one definition per shape, so two records
    /// of the same fields are the same type.
    pub(crate) fn record_type(&mut self, fields: Vec<FieldDef>) -> Ty {
        let name = format!(
            "{{ {} }}",
            fields
                .iter()
                .map(|f| {
                    let optional = if f.default == FieldDefault::Undefined { "?" } else { "" };
                    format!("{}{optional}: {}", f.name, Display { ty: &f.ty, defs: &self.out.defs })
                })
                .collect::<Vec<_>>()
                .join(", ")
        );
        if let Some(&def) = self.records.get(&name) {
            return Ty::Adt(def, Vec::new());
        }
        self.out.defs.push(Def {
            name: name.clone(),
            generics: Vec::new(),
            kind: DefKind::Struct(fields),
            origin: Origin::Record,
            class: None,
            tagged: None,
            own_init: false,
            hashable: false,
            error: false,
            js_tag: None,
        });
        let def = self.out.defs.len() - 1;
        self.records.insert(name, def);
        Ty::Adt(def, Vec::new())
    }

    /// A spec object parameter's type (`dialogButton`), by its name: a record of `fields`.
    pub(crate) fn object_type(&mut self, name: &str, fields: Vec<FieldDef>) -> Ty {
        if let Some(&def) = self.records.get(name) {
            return Ty::Adt(def, Vec::new());
        }
        self.out.defs.push(Def {
            name: name.to_string(),
            generics: Vec::new(),
            kind: DefKind::Struct(fields),
            origin: Origin::Record,
            class: None,
            tagged: None,
            own_init: false,
            hashable: false,
            error: false,
            js_tag: None,
        });
        let def = self.out.defs.len() - 1;
        self.records.insert(name.to_string(), def);
        Ty::Adt(def, Vec::new())
    }

    /// A record (or struct) fits a record type when it has each of its fields (an optional one
    /// may be absent), each fitting.
    fn fits_record(
        &mut self,
        actual: DefId,
        actual_args: &[Ty],
        expected: DefId,
        expected_args: &[Ty],
    ) -> bool {
        let have = self.out.defs[actual].fields().to_vec();
        let want = self.out.defs[expected].fields().to_vec();
        want.iter().all(|w| match have.iter().find(|h| h.name == w.name) {
            Some(h) => {
                let (a, e) = (substitute(&h.ty, actual_args), substitute(&w.ty, expected_args));
                // A TS value in a field (`avatar: user.avatar`) fits any field type: TS checks
                // the record where it lands, as it checks a TS value passed as an argument.
                matches!(self.resolve(&a), Ty::Foreign(_))
                    || self.fits_through_ts(&a, &e)
                    || self.coerce(&a, &e)
            }
            None => w.default == FieldDefault::Undefined,
        })
    }

    /// `actual` fits `expected` only through TS values: a list (or dictionary, or optional)
    /// whose items are `Foreign` where Bloom's items are typed, or a function whose parameter is
    /// typed where the expected one is `Foreign` (TS passes it that value). `coerce` refuses
    /// both; the caller writes a `satisfies` so TypeScript checks them.
    /// Whether `ty` still has an unsolved type variable (a generic's `T` at a call).
    fn has_var(&self, ty: &Ty) -> bool {
        let mut found = false;
        map_ty(&self.zonk(ty), &mut |t| {
            found |= matches!(t, Ty::Var(_));
            None
        });
        found
    }

    /// A view, or an optional one.
    fn is_view(&self, ty: &Ty) -> bool {
        match self.resolve(ty) {
            Ty::View(_) => true,
            Ty::Option(inner) => matches!(self.resolve(&inner), Ty::View(_)),
            _ => false,
        }
    }

    /// A list that is a child (`xs.map { x in Row(x) }`): of views, optional or not, or of TS
    /// values (TS checks them where they land, `Menu(glyph, ...rows)`). `Some(true)` when its
    /// items may be spread as siblings; an optional list (`c ? rows : none`) is one child.
    fn child_list(&self, ty: &Ty) -> Option<bool> {
        let items = |ty: &Ty| match self.resolve(ty) {
            Ty::List(item) => {
                let item = match self.resolve(&item) {
                    Ty::Option(inner) => self.resolve(&inner),
                    other => other,
                };
                matches!(item, Ty::View(_) | Ty::Foreign(_))
            }
            _ => false,
        };
        match self.resolve(ty) {
            Ty::Option(inner) if items(&inner) => Some(false),
            list if items(&list) => Some(true),
            _ => None,
        }
    }

    fn fits_through_ts(&mut self, actual: &Ty, expected: &Ty) -> bool {
        let (a, e) = (self.resolve(actual), self.resolve(expected));
        match (&a, &e) {
            (Ty::Foreign(_), Ty::Unknown | Ty::Foreign(_) | Ty::Var(_)) => false,
            (Ty::Foreign(_), _) => true,
            (Ty::List(x), Ty::List(y)) | (Ty::Option(x), Ty::Option(y)) | (Ty::Map(x), Ty::Map(y)) => {
                self.fits_through_ts(x, y)
            }
            (Ty::List(_), Ty::Option(inner)) => self.fits_through_ts(&a, inner),
            (Ty::Fn(f), Ty::Fn(g)) if f.params.len() <= g.params.len() => {
                let mut through = false;
                let mut params = f.params.clone();
                for (p, q) in params.iter_mut().zip(&g.params) {
                    let (pt, qt) = (self.resolve(&p.ty), self.resolve(&q.ty));
                    if matches!(qt, Ty::Foreign(_))
                        && !matches!(pt, Ty::Foreign(_) | Ty::Unknown | Ty::Var(_))
                    {
                        p.ty = q.ty.clone();
                        through = true;
                    }
                }
                through && self.coerce(&Ty::Fn(Rc::new(FnTy { params, ..(**f).clone() })), &e)
            }
            _ => false,
        }
    }

    /// Whether `expr` is a name whose type nothing has fixed yet (an inference variable).
    fn untyped_name(&self, expr: &Expr) -> bool {
        let ExprKind::Name(name) = &expr.kind else { return false };
        self.lookup(name).is_some_and(|local| matches!(self.resolve(&self.out.locals[local].ty), Ty::Var(_)))
    }

    fn coerce(&mut self, actual: &Ty, expected: &Ty) -> bool {
        let a = self.resolve(actual);
        let e = self.resolve(expected);
        match (&a, &e) {
            (Ty::Never | Ty::Unknown, _) | (_, Ty::Unknown) => true,
            // A value not yet typed (a closure's parameter) passed where TS takes anything
            // (`unknown`, a `[JSONValue]` key's element): it fits, and the place does not fix its
            // type, which what else reads it does (`{ cache, id in cache.update(["post", id]) … }`
            // beside `{ (id: String) in … }`).
            (Ty::Var(_), Ty::Foreign(text)) if matches!(&**text, "unknown" | "any") => true,
            (Ty::Var(_), _) | (_, Ty::Var(_)) => self.unify(&a, &e),
            (_, Ty::Foreign(_)) => true,
            // A value of `T: ProfileGridEntry` is a `ProfileGridEntry` (and fits what one fits).
            (Ty::Param(..), _) if !matches!(e, Ty::Param(..)) && self.shape_of(&a).is_some() => {
                let shape = self.shape_of(&a).expect("checked");
                self.coerce(&shape, &e)
            }
            (Ty::Foreign(_), _) => false,
            // A value of a type declared `Error` (`struct AppError: Error`) is an `Error`.
            (Ty::Adt(def, _), Ty::JsError) if self.out.defs[*def].error => true,
            // A function where a callable TS object type is wanted (`{ (): S; getState(): S }`):
            // TS checks it has the members, as it checks any value passed to TS.
            (Ty::Fn(_), Ty::Adt(def, _))
                if self.out.defs[*def].fields().iter().any(|f| f.name == crate::ts::CALL) =>
            {
                true
            }
            (Ty::Option(x), Ty::Option(y)) => self.coerce(x, y),
            (_, Ty::Option(inner)) => self.coerce(&a, inner),
            (Ty::Strings(_), Ty::Str) => true,
            // An `Int` widens to `Float` (both are JS numbers; spec 4.2). Never the other way.
            (Ty::Int, Ty::Float) => true,
            (Ty::Map(x), Ty::Map(y)) => self.coerce(x, y),
            (Ty::Dict(k1, x), Ty::Dict(k2, y)) => {
                let (k1, k2, x, y) = ((**k1).clone(), (**k2).clone(), (**x).clone(), (**y).clone());
                self.unify(&k1, &k2) && self.coerce(&x, &y)
            }
            // A record, or a TS object type, is a dictionary of its fields when each fits.
            (Ty::Adt(def, args), Ty::Map(value))
                if matches!(self.out.defs[*def].origin, Origin::Record | Origin::Ts { .. })
                    && matches!(self.out.defs[*def].kind, DefKind::Struct(_)) =>
            {
                let (args, value) = (args.clone(), (**value).clone());
                let fields = self.out.defs[*def].fields().to_vec();
                fields.iter().all(|f| self.coerce(&substitute(&f.ty, &args), &value))
            }
            (Ty::Adt(d1, x), Ty::Adt(d2, y))
                if d1 != d2
                    && (self.out.defs[*d1].origin == Origin::Record
                        || self.out.defs[*d2].origin == Origin::Record)
                    && matches!(self.out.defs[*d2].kind, DefKind::Struct(_)) =>
            {
                let (d1, d2, x, y) = (*d1, *d2, x.clone(), y.clone());
                self.fits_record(d1, &x, d2, &y)
            }
            // Two TS object types (`PostUser` where `ProfileCardData` is expected): TS's types
            // are structural, so one fits the other when its fields do.
            (Ty::Adt(d1, x), Ty::Adt(d2, y))
                if d1 != d2
                    && matches!(self.out.defs[*d1].origin, Origin::Ts { .. })
                    && matches!(self.out.defs[*d2].origin, Origin::Ts { .. })
                    && matches!(self.out.defs[*d1].kind, DefKind::Struct(_))
                    && matches!(self.out.defs[*d2].kind, DefKind::Struct(_)) =>
            {
                let (d1, d2, x, y) = (*d1, *d2, x.clone(), y.clone());
                if self.structural.contains(&(d1, d2)) {
                    return true;
                }
                self.structural.push((d1, d2));
                let fits = self.fits_record(d1, &x, d2, &y);
                self.structural.pop();
                fits
            }
            // A Bloom struct where a TS object type is expected (`normalizedHandle(card)` with
            // `user: UserHandleInput`): a struct is a plain object of its stored fields at run
            // time, so it fits as TS checks it, when each of the TS type's required fields is
            // one of them, of a fitting type. An all-optional TS type (TS's "weak type") needs
            // one field in common. Bloom to Bloom stays nominal; a `@Transparent` struct is
            // its one field and a class an instance, so neither fits this way.
            (Ty::Adt(d1, x), Ty::Adt(d2, y))
                if matches!(self.out.defs[*d1].origin, Origin::Local | Origin::Bloom { .. })
                    && matches!(self.out.defs[*d2].origin, Origin::Ts { .. })
                    && matches!(self.out.defs[*d1].kind, DefKind::Struct(_))
                    && matches!(self.out.defs[*d2].kind, DefKind::Struct(_))
                    && self.out.defs[*d1].class.is_none()
                    && !self.out.transparent.contains(d1) =>
            {
                let (d1, d2, x, y) = (*d1, *d2, x.clone(), y.clone());
                let have = self.out.defs[d1].fields();
                let want = self.out.defs[d2].fields();
                let weak = want.iter().all(|w| w.default == FieldDefault::Undefined);
                if weak && !want.iter().any(|w| have.iter().any(|h| h.name == w.name)) {
                    return false;
                }
                if self.structural.contains(&(d1, d2)) {
                    return true;
                }
                self.structural.push((d1, d2));
                let fits = self.fits_record(d1, &x, d2, &y);
                self.structural.pop();
                fits
            }
            (Ty::Strings(x), Ty::Strings(y)) => {
                Rc::ptr_eq(x, y) || x.values.iter().all(|v| ui::token_ok(y, v))
            }
            (Ty::Adt(d1, x), Ty::Partial(inner)) => match self.resolve(inner) {
                Ty::Adt(d2, y) => *d1 == d2 && x.iter().zip(&y).all(|(x, y)| self.unify(x, y)),
                _ => false,
            },
            (Ty::List(x), Ty::List(y)) => self.coerce(x, y),
            // A TS promise is covariant (`Promise<Unit>` where TS takes `Promise<unknown>`).
            (Ty::Promise(x), Ty::Promise(y)) => self.coerce(x, y),
            // Swift's `WritableKeyPath<S, V>` is a `KeyPath<S, V>`; never the other way.
            (Ty::KeyPath(a1, b1, w1), Ty::KeyPath(a2, b2, w2)) if *w1 || !*w2 => {
                let (a1, b1, a2, b2) = (a1.clone(), b1.clone(), a2.clone(), b2.clone());
                self.unify(&a1, &a2) && self.unify(&b1, &b2)
            }
            (Ty::Fn(f), Ty::Fn(g)) => {
                // A Bloom view given where TS takes a function of one props object (`(props:
                // NameProps) => ComposedView`): its factory takes its props as that one object
                // (`Name({ name })`), which TS checks against the slot's type.
                if g.ts
                    && g.params.len() == 1
                    && !f.params.is_empty()
                    // A view's props (named, neither labelled nor positional), not a function's
                    // labelled parameters (which it takes in order).
                    && f.params.iter().all(|p| p.name.is_some() && !p.positional && !p.labelled)
                    && matches!(self.resolve(&f.ret), Ty::View(_))
                    && matches!(self.resolve(&g.ret), Ty::View(_))
                    && !matches!(self.resolve(&g.params[0].ty), Ty::Fn(_))
                {
                    return true;
                }
                if f.params.len() > g.params.len() && f.params[g.params.len()..].iter().any(|p| !p.optional) {
                    return false;
                }
                let params_ok = f.params.iter().zip(&g.params).all(|(p, q)| self.coerce(&q.ty, &p.ty));
                let mut ret = self.resolve(&g.ret);
                // TS's `() => Promise<void> | void` (read as `Promise<Unit>?`): its result may be
                // discarded, so a function returning nothing fits it, and an async one its promise (R1).
                if let Ty::Option(inner) = &ret {
                    let inner = self.resolve(inner);
                    let void_promise =
                        matches!(&inner, Ty::Promise(value) if self.resolve(value) == Ty::Unit);
                    if inner == Ty::Unit || (void_promise && !f.is_async) {
                        ret = Ty::Unit;
                    } else if void_promise {
                        ret = inner;
                    }
                }
                let ret_ok = if ret == Ty::Unit {
                    // The result is discarded; an async function's promise too.
                    let _ = self.unify(&f.ret, &Ty::Unit) || true;
                    true
                } else if f.is_async
                    && !g.is_async
                    && let Ty::Promise(inner) = &ret
                {
                    // A Bloom `async` function is a JS function returning a promise that
                    // never rejects (its failures are values), so it is TS's `() => Promise<T>`.
                    // One whose result is itself a TS promise resolves to that promise's value.
                    match self.resolve(&f.ret) {
                        Ty::Promise(value) => self.coerce(&value, inner),
                        _ => self.coerce(&f.ret, inner),
                    }
                } else {
                    // A function that does not await fits an `async` type (Swift's); the emitter
                    // wraps it where it is given (`async_wraps`).
                    (f.is_async == g.is_async || (!f.is_async && g.is_async && !g.ts))
                        && self.coerce(&f.ret, &g.ret)
                };
                // `() throws -> T` is a type of its own (Swift's): a function that throws never fits
                // where one that does not is expected (its caller writes no `try`); one that does not
                // throw fits either. A TS callback may throw (JS has no checked errors).
                // An `async throws` function where a plain `() -> Unit` callback is expected fits as
                // its closure does (`onPress: remove`, as `onPress: { try await remove() }`): the
                // call starts it, nothing awaits it, and its error is its promise's rejection.
                let started = f.is_async && !g.is_async && self.resolve(&g.ret) == Ty::Unit;
                let throws_ok = !f.throws || g.throws || g.ts || started;
                params_ok && ret_ok && throws_ok
            }
            _ => self.unify(&a, &e),
        }
    }

    // ---- scopes ---------------------------------------------------------

    fn push(&mut self) {
        self.scopes.push(HashMap::default());
    }

    fn pop(&mut self) {
        // An `async let` is awaited in its scope: its result (or its error) is read.
        let depth = self.scopes.len();
        let mut left: Vec<LocalId> =
            self.pending.iter().filter(|(_, (_, d))| *d == depth).map(|(l, _)| *l).collect();
        left.sort_unstable();
        for local in left {
            self.pending.remove(&local);
            let info = self.out.locals[local].clone();
            self.report(
                Diagnostic::error("B0227", info.span, format!("`async let {}` is never awaited", info.name))
                    .label("its call runs, and nothing reads its result or its error")
                    .help(format!(
                        "read it with `await {}` before the block ends, or call it without `async let`",
                        info.name
                    ))
                    .spec("8-effects-tasks-and-concurrency"),
            );
        }
        self.scopes.pop();
        let depth = self.scopes.len();
        self.paths.retain(|p| p.0 <= depth);
    }

    fn declare(&mut self, name: &Ident, ty: Ty, kind: LocalKind) -> LocalId {
        // `let { data: xs } = load()` then `let xs = xs ?? []` in one scope: Swift's invalid
        // redeclaration (JS would declare `xs` twice in one function). A shadow of a parameter,
        // a prop or an outer scope's local stays one (`let x = x ?? 0`, renamed in JS).
        if matches!(kind, LocalKind::Let | LocalKind::Var | LocalKind::Derived | LocalKind::Hook)
            && name.name != "_"
            && let Some(&earlier) = self.scopes.last().and_then(|scope| scope.get(&name.name))
            && matches!(
                self.out.locals[earlier].kind,
                LocalKind::Let
                    | LocalKind::Var
                    | LocalKind::Derived
                    | LocalKind::Hook
                    | LocalKind::State
                    | LocalKind::Ref
                    | LocalKind::Handler
            )
            && !crate::codable::is_synthetic(name.span)
            // A narrowing (`if x == none { return }`, then `x` is `T`) declares the narrowed
            // local at the original's own span: the same declaration, never a second one.
            && self.out.locals[earlier].span != name.span
        {
            let first = self.out.locals[earlier].span;
            self.report(
                Diagnostic::error("B0217", name.span, format!("`{}` is declared twice in one scope", name.name))
                    .label("a second declaration")
                    .with_label(first, "first declared here")
                    .help(format!(
                        "give the first another name and read it here: `let {{ data: {0}Value }} = …` then `let {0} = {0}Value ?? …`",
                        name.name
                    ))
                    .fix(first, format!("{}Value", name.name))
                    .spec("43-soundness-rules"),
            );
        }
        if self.binding_stmt
            && matches!(kind, LocalKind::Let | LocalKind::Var)
            && name.name != "_"
            && let Some(outer) = self.lookup(&name.name)
            && !matches!(
                self.out.locals[outer].kind,
                LocalKind::ModuleFn
                    | LocalKind::ModuleConst
                    | LocalKind::View
                    | LocalKind::Import { .. }
                    | LocalKind::Component { .. }
            )
        {
            let taken =
                self.out.renamed.values().filter(|n| n.starts_with(&format!("{}$", name.name))).count();
            self.out.renamed.insert(name.span, format!("{}${}", name.name, taken + 1));
        }
        let id = self.out.locals.len();
        self.out.locals.push(Local {
            name: name.name.clone(),
            ty: ty.clone(),
            kind,
            span: name.span,
            frame: self.frames.len() - 1,
            view: self.view,
        });
        self.span_type((name.span, ty));
        if name.name != "_" {
            if let Some(base) = crate::extensions::overload_base(&name.name).filter(|b| !b.is_empty()) {
                self.overloaded.insert(base.to_string());
            }
            self.scopes.last_mut().expect("a scope").insert(name.name.clone(), id);
        }
        id
    }

    fn lookup(&self, name: &str) -> Option<LocalId> {
        self.scopes.iter().rev().find_map(|scope| scope.get(name).copied())
    }

    fn names_in_scope(&self) -> Vec<String> {
        let mut names: Vec<String> = self.scopes.iter().flat_map(|s| s.keys().cloned()).collect();
        names.extend(
            ["ok", "err", "fail", "toast", "navigate", "Binding", "sleep", "all", "race"].map(String::from),
        );
        names.extend(ui::constructors().map(String::from));
        names
    }

    // ---- type expressions -----------------------------------------------

    fn resolve_type(&mut self, te: &TypeExpr) -> Ty {
        let ty = self.resolve_type_inner(te);
        self.span_type((te.span, ty.clone()));
        self.out.type_exprs.insert(te.span, ty.clone());
        ty
    }

    fn resolve_type_inner(&mut self, te: &TypeExpr) -> Ty {
        match &te.kind {
            TypeKind::Error => Ty::Unknown,
            TypeKind::Composition(_) => {
                self.report(
                    Diagnostic::error("B0232", te.span, "a protocol composition is a constraint, not a type")
                        .label("`P & Q` constrains a type parameter")
                        .help("write `func f<T: P & Q>(_ x: T)`, or `where T: P & Q`")
                        .spec("46-generics"),
                );
                Ty::Unknown
            }
            TypeKind::List(t) => Ty::List(Box::new(self.resolve_type(t))),
            TypeKind::Map(k, v) => {
                let key = self.resolve_type(k);
                let value = self.resolve_type(v);
                // `[String: V]` (and a literal union's) is a JS object; any other `Hashable` key
                // is Swift's `Dictionary<K, V>`, a JS `Map`.
                if matches!(key, Ty::Str | Ty::Strings(_) | Ty::Unknown) {
                    return Ty::Map(Box::new(value));
                }
                self.require_hashable(&key, k.span, "a dictionary's key");
                Ty::Dict(Box::new(key), Box::new(value))
            }
            TypeKind::Strings(values) => {
                let name = values.iter().map(|v| format!("{v:?}")).collect::<Vec<_>>().join(" | ");
                let mut unique: Vec<String> = Vec::new();
                for value in values {
                    if !unique.contains(value) {
                        unique.push(value.clone());
                    }
                }
                Ty::Strings(Rc::new(StrSet { name, values: unique, token: false }))
            }
            TypeKind::Record(fields) => {
                let fields = fields
                    .iter()
                    .map(|(name, t)| {
                        let ty = self.resolve_type(t);
                        let default = if matches!(ty, Ty::Option(_)) {
                            FieldDefault::Undefined
                        } else {
                            FieldDefault::None
                        };
                        FieldDef {
                            name: name.name.clone(),
                            ty,
                            default,
                            mutable: true,
                            null: false,
                            nullable: false,
                            rest: false,
                        }
                    })
                    .collect();
                self.record_type(fields)
            }
            TypeKind::Tuple(items, _) if items.is_empty() => Ty::Unit,
            TypeKind::Tuple(items, labels) => {
                Ty::Tuple(items.iter().map(|t| self.resolve_type(t)).collect(), written_labels(labels))
            }
            TypeKind::Fn { is_async, throws, params, ret, nulls } => {
                let params = params
                    .iter()
                    .enumerate()
                    .map(|(i, p)| {
                        let ty = self.resolve_type(p);
                        let null = nulls.contains(&i);
                        if null && !matches!(ty, Ty::Option(_) | Ty::Unknown) {
                            self.report(
                                Diagnostic::error("B0106", p.span, "`@jsNull` is for an optional parameter")
                                    .label("not `T?`")
                                    .help("declare it `T?`, or remove `@jsNull`")
                                    .spec("47-the-foreign-boundary"),
                            );
                        }
                        ParamTy {
                            labelled: false,
                            positional: false,
                            name: None,
                            ty,
                            optional: false,
                            rest: false,
                            inout: false,
                            null,
                        }
                    })
                    .collect();
                let ret = self.resolve_type(ret);
                Ty::Fn(Rc::new(FnTy {
                    params,
                    ret,
                    is_async: *is_async,
                    generics: 0,
                    ts: false,
                    options: false,
                    throws: *throws,
                    bounds: Vec::new(),
                    shapes: Vec::new(),
                    ret_null: false,
                }))
            }
            TypeKind::Optional(inner) => {
                let inner_ty = self.resolve_type(inner);
                if matches!(inner.kind, TypeKind::Optional(_)) || matches!(inner_ty, Ty::Option(_)) {
                    self.report(
                        Diagnostic::error("B0203", te.span, "an optional is never optional again")
                            .label("`T??` has no meaning `T?` lacks")
                            .help("write one `?`: an optional's absence is `none` alone")
                            .spec("41-the-types"),
                    );
                    return inner_ty;
                }
                Ty::Option(Box::new(inner_ty))
            }
            TypeKind::Named { name, args, .. } => self.named_type(name, args, te.span),
        }
    }

    fn named_type(&mut self, name: &Ident, args: &[TypeExpr], span: Span) -> Ty {
        let arity = |checker: &mut Self, want: usize| -> bool {
            if args.len() != want {
                checker.report(
                    Diagnostic::error(
                        "B0218",
                        span,
                        format!("`{}` takes {want} type argument(s), not {}", name.name, args.len()),
                    )
                    .label("wrong number of type arguments")
                    .help("give it as many type arguments as it declares: `Box<Int>`")
                    .spec("46-generics"),
                );
                return false;
            }
            true
        };
        if let Some(index) = self.generics.iter().rposition(|g| *g == name.name) {
            return Ty::Param(index as u32, name.name.as_str().into());
        }
        // A property wrapper's storage (`extensions::wrapped_members`): the wrapper, of the wrapped
        // value's type when it is generic (`Clamped` or `Box<Int>`, as Swift infers it).
        if let Some(wrapper) = name.name.strip_prefix("$wrapper$")
            && let [inner] = args
        {
            return match self.type_names.get(wrapper).cloned() {
                Some(TypeName::Def(def)) if self.out.defs[def].generics.is_empty() => {
                    Ty::Adt(def, Vec::new())
                }
                Some(TypeName::Def(def)) if self.out.defs[def].generics.len() == 1 => {
                    let inner = self.resolve_type(inner);
                    Ty::Adt(def, vec![inner])
                }
                _ => {
                    self.report(
                        Diagnostic::error("B0204", name.span, format!("`@{wrapper}` is no property wrapper here"))
                            .label("not a `@propertyWrapper` struct or class in scope")
                            .help(format!("declare `@propertyWrapper struct {wrapper}<T> {{ var wrappedValue: T }}`, or import it"))
                            .spec("44-structs"),
                    );
                    Ty::Unknown
                }
            };
        }
        // `Foreign<"ReturnType<typeof setTimeout>">`: a TS type written out, which TS checks.
        if name.name == "Foreign"
            && let [TypeExpr { kind: TypeKind::Strings(texts), .. }] = args
            && let [text] = texts.as_slice()
        {
            // A discriminated union written out (`{ kind: 'a'; … } | { kind: 'b'; … }`): the TS
            // type it is, as a `.ts` file's would be (its fields typed, a `switch` on its tag).
            let dir = self.path.parent().unwrap_or(Path::new(".")).to_path_buf();
            if let Some(file) = ts::foreign_literal(text, &self.foreign_imports, &self.foreign_names, &dir) {
                let mut mapper = ts::Mapper {
                    defs: &mut self.out.defs,
                    options: self.options,
                    named: &mut self.ts_named,
                    reads: &mut self.out.dependencies,
                    module: None,
                    from: Some(&self.path),
                };
                let path = format!("({text})");
                if let Some(ty) = mapper.export(&file, ts::FOREIGN_LITERAL, &path, 0).and_then(|m| m.ty) {
                    return ty;
                }
            }
            return Ty::Foreign(text.as_str().into());
        }
        // `any P`: a value of some type conforming to `P`, with its witness.
        if name.name == "any"
            && let [inner] = args
        {
            return match self.resolve_type(inner) {
                // A protocol with an associated type has no one type for it to hold (Swift's
                // before 5.7): a generic constraint, `<C: Container>`.
                Ty::Any(def) if self.out.defs[def].requirements().iter().any(|r| r.assoc) => {
                    let protocol = self.out.defs[def].name.clone();
                    self.report(
                        Diagnostic::error(
                            "B0204",
                            inner.span,
                            format!("`{protocol}` has an associated type: it is a constraint, not a type of its own"),
                        )
                        .label("each conformer's associated type differs")
                        .help(format!("make the function generic: `func f<C: {protocol}>(_ x: C)`"))
                        .spec("48-protocols"),
                    );
                    Ty::Unknown
                }
                any @ Ty::Any(_) => any,
                Ty::Unknown => Ty::Unknown,
                other => {
                    let shown = self.show(&other);
                    self.report(
                        Diagnostic::error(
                            "B0204",
                            inner.span,
                            format!("`any` takes a protocol, and {shown} is not one"),
                        )
                        .label("not a protocol")
                        .help("name a protocol: `any Titled`")
                        .spec("48-protocols"),
                    );
                    Ty::Unknown
                }
            };
        }
        let simple = match name.name.as_str() {
            "Int" => Some(Ty::Int),
            "Float" => Some(Ty::Float),
            "Bool" => Some(Ty::Bool),
            "String" => Some(Ty::Str),
            "Unit" | "Void" => Some(Ty::Unit),
            // What does not return (`fatal()`, a function that always throws): fits anywhere.
            "Never" => Some(Ty::Never),
            // A stored property's type written as its default's: inferred (`infer_field_types`).
            INFERRED_TYPE => Some(self.fresh()),
            "Double" => Some(Ty::Float),
            "View" => Some(Ty::View(None)),
            "Error" => Some(Ty::JsError),
            // The standard library's `Date`, unless the package declares its own.
            "Date" if !self.type_names.contains_key("Date") => Some(Ty::Date),
            "Foreign" => Some(Ty::Foreign("".into())),
            // A `@Namespace`'s value, handed to another view or function (`scope: Namespace`), unless the package declares its own.
            "Namespace" if !self.type_names.contains_key("Namespace") => {
                Some(Ty::Foreign(NAMESPACE_TY.into()))
            }
            _ => None,
        };
        if let Some(ty) = simple {
            arity(self, 0);
            return ty;
        }
        match name.name.as_str() {
            "Map" => {
                return if arity(self, 2) {
                    let key = self.resolve_type(&args[0]);
                    Ty::JsMap(Box::new(key), Box::new(self.resolve_type(&args[1])))
                } else {
                    Ty::Unknown
                };
            }
            "Set" => {
                return if arity(self, 1) {
                    let element = self.resolve_type(&args[0]);
                    self.require_hashable(&element, args[0].span, "a set's element");
                    Ty::Set(Box::new(element))
                } else {
                    Ty::Unknown
                };
            }
            // Swift's `Range<Bound>` and `ClosedRange<Bound>`, unless the package declares its own.
            "Range" | "ClosedRange" if !self.type_names.contains_key(name.name.as_str()) => {
                return if arity(self, 1) {
                    let bound = self.resolve_type(&args[0]);
                    Ty::Range(Box::new(bound), name.name == "ClosedRange")
                } else {
                    Ty::Unknown
                };
            }
            "Result" => {
                return if arity(self, 2) {
                    let ok = self.resolve_type(&args[0]);
                    Ty::Result(Box::new(ok), Box::new(self.resolve_type(&args[1])))
                } else {
                    Ty::Unknown
                };
            }
            "Promise" => {
                return if arity(self, 1) {
                    Ty::Promise(Box::new(self.resolve_type(&args[0])))
                } else {
                    Ty::Unknown
                };
            }
            "Binding" => {
                return if arity(self, 1) {
                    Ty::Binding(Box::new(self.resolve_type(&args[0])))
                } else {
                    Ty::Unknown
                };
            }
            // Swift's `WritableKeyPath<T, V>`: a `KeyPath<T, V>` that writes too, of a stored `var`.
            "KeyPath" | "WritableKeyPath" => {
                let writable = name.name == "WritableKeyPath";
                if !arity(self, 2) {
                    return Ty::Unknown;
                }
                let root = self.resolve_type(&args[0]);
                let value = self.resolve_type(&args[1]);
                return match &root {
                    Ty::Adt(def, _) if matches!(self.out.defs[*def].kind, DefKind::Struct(_)) => {
                        Ty::KeyPath(Box::new(root), Box::new(value), writable)
                    }
                    // A generic function's `KeyPath<T, V>`: each call's `T` is a struct, which
                    // the key path written at the call is checked against.
                    Ty::Param(..) => Ty::KeyPath(Box::new(root), Box::new(value), writable),
                    Ty::Unknown => Ty::Unknown,
                    _ => {
                        self.report(
                            Diagnostic::error(
                                "B0204",
                                args[0].span,
                                format!("a key path is into a struct, not {}", self.show(&root)),
                            )
                            .label("not a struct")
                            .help("start the key path at a struct: `\\Post.title`")
                            .spec("44-structs"),
                        );
                        Ty::Unknown
                    }
                };
            }
            "Partial" => {
                if !arity(self, 1) {
                    return Ty::Unknown;
                }
                let inner = self.resolve_type(&args[0]);
                return match &inner {
                    Ty::Adt(def, _) if matches!(self.out.defs[*def].kind, DefKind::Struct(_)) => {
                        Ty::Partial(Box::new(inner))
                    }
                    Ty::Unknown => Ty::Unknown,
                    _ => {
                        self.report(
                            Diagnostic::error(
                                "B0204",
                                args[0].span,
                                format!("`Partial` takes a struct, not {}", self.show(&inner)),
                            )
                            .label("not a struct")
                            .help("write `Partial<S>` of a struct `S`")
                            .spec("44-structs"),
                        );
                        Ty::Unknown
                    }
                };
            }
            _ => {}
        }
        if let Some(found) = self.type_names.get(&name.name).cloned() {
            self.used(&name.name, name.span);
            return match found {
                // A protocol written as a type is its existential (`any P`).
                TypeName::Def(def) if matches!(self.out.defs[def].kind, DefKind::Protocol(_)) => Ty::Any(def),
                TypeName::Def(def) => {
                    let want = self.out.defs[def].generics.len();
                    if !arity(self, want) {
                        return Ty::Unknown;
                    }
                    let args: Vec<Ty> = args.iter().map(|a| self.resolve_type(a)).collect();
                    // `Cache<Key, Int>`: each argument meets its parameter's constraint, checked
                    // once every conformance is known.
                    if let Some(bounds) = self.type_bounds.get(&def).cloned() {
                        for (index, protocol) in bounds {
                            if let Some(arg) = args.get(index) {
                                let scope = self.bounds_in_scope.clone();
                                self.pending_type_bounds.push((arg.clone(), protocol, span, scope));
                            }
                        }
                    }
                    Ty::Adt(def, args)
                }
                TypeName::Alias(ty, want) => {
                    if !arity(self, want) {
                        return Ty::Unknown;
                    }
                    let args: Vec<Ty> = args.iter().map(|a| self.resolve_type(a)).collect();
                    substitute(&ty, &args)
                }
                // A generic TS type given its arguments (`Ref<MentionTextInputHandle>`, React's
                // `Ref<T>`): TS's type with them, where it was the bare name (`Ref`), which a
                // view's declarations then gave its callers (lang-mention-31).
                TypeName::Ty(Ty::Foreign(text)) if !args.is_empty() && !text.is_empty() => {
                    let args: Vec<Ty> = args.iter().map(|a| self.resolve_type(a)).collect();
                    let args: Vec<String> = args.iter().map(|a| self.foreign_argument(a)).collect();
                    Ty::Foreign(format!("{text}<{}>", args.join(", ")).into())
                }
                TypeName::Ty(ty) => ty,
            };
        }
        if let Some(set) = ui::token_set_by_type(&name.name) {
            arity(self, 0);
            return Ty::Strings(set);
        }
        // A view with a handle, as `ViewRef<Field>` names it: its handle.
        if let Some(handle) = self.out.view_handles.get(&name.name).cloned() {
            arity(self, 0);
            return handle;
        }
        let mut candidates: Vec<String> = self.type_names.keys().cloned().collect();
        candidates.extend(
            [
                "Int",
                "Double",
                "Bool",
                "String",
                "Unit",
                "View",
                "Result",
                "Binding",
                "Partial",
                "KeyPath",
                "WritableKeyPath",
                "Error",
            ]
            .map(String::from),
        );
        let help = closest(&name.name, candidates.iter().map(String::as_str))
            .map(|near| format!("did you mean `{near}`?"));
        let mut diagnostic =
            Diagnostic::error("B0204", name.span, format!("cannot find type `{}`", name.name))
                .label("not a type in scope")
                .maybe_help(help.clone())
                .spec("41-the-types");
        if help.is_none() {
            diagnostic =
                diagnostic.help("declare it (`struct`, `enum`, `type`), or import it from its module");
        }
        self.report(diagnostic);
        Ty::Unknown
    }

    /// A type argument of a TS type (`Ref<T>`'s `T`), as TS writes it: the declarations import
    /// what it names (a TS or Bloom type imported by name). A type TS has no name for here is
    /// `unknown`.
    fn foreign_argument(&self, ty: &Ty) -> String {
        match self.resolve(ty) {
            Ty::Int | Ty::Float => "number".into(),
            Ty::Bool => "boolean".into(),
            Ty::Str => "string".into(),
            Ty::Unit => "undefined".into(),
            Ty::Never => "never".into(),
            Ty::Date => "Date".into(),
            Ty::JsError => "Error".into(),
            Ty::Foreign(text) if !text.is_empty() => text.to_string(),
            Ty::Strings(set) => {
                set.values.iter().map(|v| crate::emit::string_literal(v)).collect::<Vec<_>>().join(" | ")
            }
            Ty::Option(inner) => format!("{} | undefined", self.foreign_argument(&inner)),
            Ty::List(inner) => {
                let item = self.foreign_argument(&inner);
                if item.contains(' ') { format!("readonly ({item})[]") } else { format!("readonly {item}[]") }
            }
            Ty::Any(def) => crate::emit::js_name(&self.out.defs[def].name),
            Ty::Adt(def, args) => {
                let d = &self.out.defs[def];
                let name = match &d.origin {
                    Origin::Record => return "unknown".into(),
                    Origin::Ts { path } if !self.out.type_imports.contains(&d.name) => return path.clone(),
                    Origin::Ts { .. } => return d.name.clone(),
                    Origin::Local | Origin::Bloom { .. } => crate::emit::js_name(&d.name),
                };
                if args.is_empty() {
                    name
                } else {
                    let args: Vec<String> = args.iter().map(|a| self.foreign_argument(a)).collect();
                    format!("{name}<{}>", args.join(", "))
                }
            }
            _ => "unknown".into(),
        }
    }

    /// Whether a value of `ty` is a dictionary's key or a set's element (Swift's `Hashable`):
    /// the built-in values, a fieldless enum, a type declared `Hashable`, and an optional, an
    /// array, a set or a dictionary of them. The part that is not, when one is not.
    pub(super) fn hashable(&self, ty: &Ty) -> Result<(), Ty> {
        match self.resolve(ty) {
            Ty::Int | Ty::Float | Ty::Bool | Ty::Str | Ty::Strings(_) | Ty::Date => Ok(()),
            Ty::Foreign(_) | Ty::Unknown | Ty::Var(_) | Ty::Never => Ok(()),
            // A type parameter: its constraint says (`<K: Hashable>`), checked where it is bound.
            Ty::Param(..) => Ok(()),
            Ty::Option(t) | Ty::List(t) | Ty::Set(t) | Ty::Map(t) => self.hashable(&t),
            Ty::Dict(k, v) => self.hashable(&k).and_then(|()| self.hashable(&v)),
            Ty::Adt(def, args) => {
                let d = &self.out.defs[def];
                if d.is_fieldless() || d.hashable && d.class.is_none() {
                    return args.iter().try_for_each(|a| self.hashable(a));
                }
                Err(Ty::Adt(def, args))
            }
            other => Err(other),
        }
    }

    /// `ty` is `Hashable` where `what` needs it (B0232).
    pub(super) fn require_hashable(&mut self, ty: &Ty, span: Span, what: &str) {
        if let Err(part) = self.hashable(ty) {
            let shown = self.show(&part);
            let help = match &part {
                Ty::Adt(def, _) if self.out.defs[*def].class.is_none() => {
                    format!("declare it `Hashable`: `struct {}: Hashable`", self.out.defs[*def].name)
                }
                _ => "a key or an element is a value that hashes: a number, a string, a `Hashable` struct or enum".to_string(),
            };
            self.report(
                Diagnostic::error("B0232", span, format!("{what} is `Hashable`, and {shown} is not"))
                    .label("not `Hashable`")
                    .help(help)
                    .spec("48-protocols"),
            );
        }
    }

    /// Marks the `Hashable` types of `file` (its own declarations and their extensions').
    fn mark_hashable(&mut self, file: &File) {
        let hashable = |conformances: &[TypeExpr]| {
            conformances
                .iter()
                .any(|c| matches!(&c.kind, TypeKind::Named { name, .. } if name.name == "Hashable"))
        };
        for item in &file.items {
            let (name, yes) = match &item.kind {
                ItemKind::Struct(s) => {
                    (&s.name, s.surface.as_ref().is_some_and(|b| hashable(&b.conformances)))
                }
                ItemKind::Enum(e) => (&e.name, hashable(&e.conformances)),
                ItemKind::Extension(x) => (&x.name, hashable(&x.body.conformances)),
                _ => continue,
            };
            if yes && let Some(TypeName::Def(def)) = self.type_names.get(&name.name).cloned() {
                self.out.defs[def].hashable = true;
            }
        }
        // `struct AppError: Error` (Swift's): a value of it is an `Error`.
        for item in &file.items {
            let conformances = match &item.kind {
                ItemKind::Struct(s) => s.surface.as_ref().map(|b| &b.conformances),
                ItemKind::Enum(e) => Some(&e.conformances),
                ItemKind::Class(c) => Some(&c.body.conformances),
                ItemKind::Extension(x) => Some(&x.body.conformances),
                _ => None,
            };
            let name = match &item.kind {
                ItemKind::Struct(s) => &s.name,
                ItemKind::Enum(e) => &e.name,
                ItemKind::Class(c) => &c.name,
                ItemKind::Extension(x) => &x.name,
                _ => continue,
            };
            let error = conformances.is_some_and(|cs| {
                cs.iter().any(|c| matches!(&c.kind, TypeKind::Named { name, .. } if name.name == "Error"))
            });
            if error && let Some(TypeName::Def(def)) = self.type_names.get(&name.name).cloned() {
                self.out.defs[def].error = true;
            }
        }
        // `enum Size: Comparable` (Swift's synthesis for an enum of plain cases: case order).
        for item in &file.items {
            let (name, conformances) = match &item.kind {
                ItemKind::Enum(e) => (&e.name, &e.conformances),
                ItemKind::Extension(x) => (&x.name, &x.body.conformances),
                _ => continue,
            };
            let comparable = conformances
                .iter()
                .any(|c| matches!(&c.kind, TypeKind::Named { name, .. } if name.name == "Comparable"));
            if comparable && let Some(TypeName::Def(def)) = self.type_names.get(&name.name).cloned() {
                self.comparable.insert(def);
            }
        }
    }

    /// A raw-value enum's raw type (`enum Tab: String`): `String` or `Int`.
    pub(super) fn raw_type(&self, def: DefId) -> Option<Ty> {
        match self.out.defs[def].variants().first()?.raw.as_ref()? {
            RawValue::Str(_) => Some(Ty::Str),
            RawValue::Int(_) => Some(Ty::Int),
        }
    }

    /// How values of `ty` are ordered, Swift's `Comparable`: its `static func <` (`T$$lt`), or an
    /// enum of plain cases declared `Comparable`, by case order.
    pub(super) fn ordering(&self, ty: &Ty) -> Option<Ordering> {
        // `a < b` of a `T: Comparable`: the witness it is given.
        if let Ty::Param(_, name) = self.resolve(ty) {
            let bound = self.bounds_in_scope.iter().any(|(n, b)| n == &*name && *b == Bound::Comparable);
            return bound.then(|| Ordering::Witness(witness_param(&name, "Comparable").into()));
        }
        // `(a.major, a.minor) < (b.major, b.minor)`: each element comparable, as Swift's tuple `<`.
        if let Ty::Tuple(items, _) = self.resolve(ty) {
            if items.len() > 6 {
                return None;
            }
            return items
                .iter()
                .map(|item| match self.resolve(item) {
                    Ty::Int | Ty::Float | Ty::Str | Ty::Strings(_) | Ty::Date => Some(Ordering::Native),
                    other => self.ordering(&other),
                })
                .collect::<Option<Vec<_>>>()
                .map(Ordering::Tuple);
        }
        let Ty::Adt(def, _) = self.resolve(ty) else { return None };
        if let Some((func, _)) = self.extension_fn(ty, "lt", true) {
            return Some(Ordering::Lt(func));
        }
        (self.comparable.contains(&def) && self.out.defs[def].is_fieldless()).then_some(Ordering::Cases(def))
    }

    // ---- the module -----------------------------------------------------

    fn module(&mut self, file: &File) {
        for import in &file.imports {
            self.import(import);
            if import.lazy {
                self.lazy_import(import);
            }
        }
        self.availabilities(file, true);
        // Types first (so fields can name any of them), then their bodies.
        let mut pending = Vec::new();
        let no_generics: Vec<Ident> = Vec::new();
        for (index, item) in file.items.iter().enumerate() {
            let (name, generics) = match &item.kind {
                ItemKind::Struct(s) => (&s.name, &s.generics),
                ItemKind::Enum(e) => (&e.name, &e.generics),
                ItemKind::Class(c) => (&c.name, &c.generics),
                ItemKind::Protocol(p) => (&p.name, &no_generics),
                ItemKind::Alias(_) => {
                    pending.push(index);
                    continue;
                }
                _ => continue,
            };
            if self.type_names.contains_key(&name.name) {
                self.duplicate(name);
                continue;
            }
            let def = self.out.defs.len();
            let kind = match &item.kind {
                ItemKind::Struct(_) | ItemKind::Class(_) => DefKind::Struct(Vec::new()),
                ItemKind::Protocol(_) => DefKind::Protocol(Vec::new()),
                _ => DefKind::Enum(Vec::new()),
            };
            let class = match &item.kind {
                ItemKind::Class(c) => Some(ClassDef {
                    observable: c.observable,
                    actor: c.actor,
                    js_class: item.modifiers.attrs.iter().any(|a| a.name.name == "jsClass"),
                    main_actor: item.modifiers.attrs.iter().any(|a| a.name.name == "MainActor"),
                    ..ClassDef::default()
                }),
                _ => None,
            };
            self.out.defs.push(Def {
                name: name.name.clone(),
                generics: generics.iter().map(|g| g.name.clone()).collect(),
                kind,
                origin: Origin::Local,
                class,
                tagged: None,
                own_init: own_init(item),
                hashable: false,
                error: false,
                js_tag: js_tag_of(item),
            });
            if is_transparent(item) {
                self.out.transparent.insert(def);
            }
            if is_discriminated(item) {
                self.out.flat_enums.insert(def);
            }
            self.type_names.insert(name.name.clone(), TypeName::Def(def));
            self.span_type((name.span, Ty::Adt(def, Vec::new())));
        }
        for index in pending {
            if let ItemKind::Alias(alias) = &file.items[index].kind {
                self.generics = alias.generics.iter().map(|g| g.name.clone()).collect();
                let ty = self.resolve_type(&alias.ty);
                self.generics.clear();
                self.note_foreign_alias(&alias.name.name, &ty, alias.generics.len(), false);
                self.type_names.insert(alias.name.name.clone(), TypeName::Alias(ty, alias.generics.len()));
            }
        }
        self.mark_hashable(file);
        for item in &file.items {
            match &item.kind {
                ItemKind::Struct(s) => self.struct_fields(s),
                ItemKind::Enum(e) => {
                    self.enum_variants(e, crate::codable::unknown_case(&item.modifiers.attrs))
                }
                ItemKind::Class(c) => self.class_fields(c),
                _ => {}
            }
            self.js_class_rules(item);
            self.main_actor_rules(item);
            self.transparent_rules(item);
            self.unknown_case_rules(item);
        }
        // Once every struct's fields are known (a case's struct may be declared below the enum).
        for item in &file.items {
            self.discriminator_rules(item);
        }
        for item in &file.items {
            if let ItemKind::Protocol(p) = &item.kind {
                self.protocol_requirements(p);
            }
        }
        // Values: functions and views are visible everywhere; constants in order.
        for (index, item) in file.items.iter().enumerate() {
            let local = match &item.kind {
                ItemKind::Fn(f) => {
                    let ty = self.fn_signature(f);
                    let ty = self.js_options(item, ty, true);
                    self.js_null(item, &ty);
                    self.record_witness_params(f, &ty);
                    self.own_fns.insert(f.name.name.clone());
                    let live = live_view_fn(item, &ty);
                    let local = self.declare_unique(&f.name, ty, LocalKind::ModuleFn);
                    if live {
                        self.out.live_view_fns.insert(local);
                    }
                    Some(local)
                }
                ItemKind::View(v) => {
                    if v.kind == ViewKind::Modifier {
                        self.modifier_decls.insert(v.name.name.clone(), modifier_keeps_state(v));
                    }
                    let ty = self.view_type(v);
                    self.declare_handle(v);
                    Some(self.declare_unique(&v.name, ty, LocalKind::View))
                }
                // `T.self` of a `Codable` struct declared below its use (Swift reads a file's
                // declarations in any order): the derived codec's type is written, so it is
                // declared with the functions; its value is checked in order below.
                ItemKind::Const(c) if crate::codable::is_synthetic(c.name.span) && c.ty.is_some() => {
                    let ty = self.resolve_type(c.ty.as_ref().expect("checked"));
                    let local = self.declare_unique(&c.name, ty, LocalKind::ModuleConst);
                    self.codecs_ahead.insert(c.name.span, local);
                    Some(local)
                }
                _ => None,
            };
            if let Some(local) = local {
                self.out.items.insert(index, local);
            }
        }
        let model_fns = self.model_reading_fns(file);
        self.out.model_fns.extend(model_fns);
        self.forwarded_handles(file);
        self.conformances(file);
        for item in &file.items {
            self.validatable_rules(item);
        }
        // `var title = "a".uppercased()`: each such field's type, before anything reads it.
        self.infer_field_types(file, true);
        let mut screens = 0;
        // The file's `let`s first, each after the ones it reads (Swift reads a file's globals in any order), then the rest in the file's
        // order: a function's body may read a `let` declared below it. A view exported under another name (`public let EmptyState =
        // EmptyStateView`) stays where it is: above it, a node of that name is still the language's.
        let order = crate::analysis::item_order(file);
        let (consts, rest): (Vec<usize>, Vec<usize>) = order.into_iter().partition(
            |&i| matches!(&file.items[i].kind, ItemKind::Const(c) if view_alias(file, &c.value).is_none()),
        );
        for index in consts.into_iter().chain(rest) {
            let item = &file.items[index];
            match &item.kind {
                ItemKind::Const(c) if self.codecs_ahead.contains_key(&c.name.span) => {
                    let declared = c.ty.as_ref().map(|t| self.resolve_type(t));
                    self.const_value(&c.value, declared.as_ref());
                }
                ItemKind::Const(c) => {
                    let declared = c.ty.as_ref().map(|t| self.resolve_type(t));
                    let ty = self.const_value(&c.value, declared.as_ref());
                    // `public let PostItem = PostItemContent`: the view itself, called as it is
                    // (its props as named arguments).
                    let alias = view_alias(file, &c.value).is_some()
                        && matches!(self.out.types.get(&c.value.id), Some(t) if !matches!(t, Ty::Unknown));
                    let local = match self.lazy_props(&c.value) {
                        _ if alias => self.declare_unique(&c.name, ty, LocalKind::View),
                        // `let X = lazy(() => import("./X"))`: a component, with the module's props.
                        Some(props) => self.declare_unique(
                            &c.name,
                            Ty::View(Some("embed")),
                            LocalKind::Component { props },
                        ),
                        // `private var`: the file's own, which any function or closure may write.
                        None if c.mutable => {
                            self.capturable.insert(c.name.span);
                            self.declare_unique(&c.name, ty, LocalKind::Var)
                        }
                        None => self.declare_unique(&c.name, ty, LocalKind::ModuleConst),
                    };
                    if let Some(value) = self.env_values.get(&c.value.id).cloned() {
                        self.key_values.insert(local, value);
                    }
                    self.out.items.insert(index, local);
                }
                ItemKind::Struct(s) => self.struct_defaults(s),
                ItemKind::Class(c) => self.class_defaults(c),
                ItemKind::Fn(f) => {
                    let main = self.main_isolated(item, f);
                    self.fn_body(f, false, main);
                }
                ItemKind::View(v) => {
                    if matches!(v.kind, ViewKind::Screen | ViewKind::Layout) {
                        screens += 1;
                        if screens > 1 {
                            self.report(
                                Diagnostic::error(
                                    "B0106",
                                    v.name.span,
                                    "a file has one `screen` or `layout`",
                                )
                                .label("a second route in this file")
                                .help("a route is the file's default export: move this one to its own file")
                                .spec("71-a-view"),
                            );
                        }
                    }
                    self.view_decl(index, v);
                    if matches!(v.kind, ViewKind::Screen | ViewKind::Layout) {
                        self.route_params(index, v);
                    }
                }
                _ => {}
            }
        }
        self.observed();
        for (ty, protocol, span, scope) in std::mem::take(&mut self.pending_type_bounds) {
            let outer = std::mem::replace(&mut self.bounds_in_scope, scope);
            self.type_bound(&ty, &protocol, span);
            self.bounds_in_scope = outer;
        }
        for (id, bounds, span, scope) in std::mem::take(&mut self.pending_witnesses) {
            let outer = std::mem::replace(&mut self.bounds_in_scope, scope);
            let witnesses = bounds
                .iter()
                .map(|(ty, protocol)| self.witness_for(ty, &Bound::of(protocol), span))
                .collect();
            self.bounds_in_scope = outer;
            self.out.witness_args.insert(id, witnesses);
        }
        for (ty, shape, span, scope) in std::mem::take(&mut self.pending_shapes) {
            let outer = std::mem::replace(&mut self.shapes_in_scope, scope);
            self.has_shape(&ty, &shape, span);
            self.shapes_in_scope = outer;
        }
    }

    /// A module constant's value. A record literal written without a type keeps its string
    /// literals' types (`let SIZES = { small: "8", large: "12" }` is `{ small: "8", large:
    /// "12" }`), as TS's `as const` does, so a field read is a token where one is taken (R6).
    fn const_value(&mut self, value: &Expr, declared: Option<&Ty>) -> Ty {
        // `let TABS = ["videos", "following"]`: a list of string literals is a list of their
        // union (`["videos", "following"] as const`), so `TABS[i]` and `for tab in TABS` are
        // a `"videos" | "following"`, as TS's `as const` tab lists are.
        if declared.is_none()
            && let ExprKind::List(items) = &value.kind
            && !items.is_empty()
            && let Some(literals) = items.iter().map(string_literal).collect::<Option<Vec<_>>>()
        {
            let mut values: Vec<String> = Vec::new();
            for ty in literals {
                if let Ty::Strings(set) = ty
                    && !values.contains(&set.values[0])
                {
                    values.push(set.values[0].clone());
                }
            }
            let name = values.iter().map(|v| format!("{v:?}")).collect::<Vec<_>>().join(" | ");
            let elem = Ty::Strings(Rc::new(StrSet { name, values, token: false }));
            let list = Ty::List(Box::new(elem));
            let ty = self.expr(value, Some(&list));
            self.out.literal_consts.insert(value.id);
            return ty;
        }
        let literal = declared.is_none() && matches!(value.kind, ExprKind::Record(_));
        let outer = std::mem::replace(&mut self.literal_record, literal);
        let ty = self.expr(value, declared);
        self.literal_record = outer;
        if literal {
            self.out.literal_consts.insert(value.id);
        }
        ty
    }

    /// `let isNested = isNested ?? false` beside a stored `var isNested: Bool? = none`: one name
    /// declared twice in the struct (Swift's invalid redeclaration), not a shadow.
    fn member_beside_prop(&mut self, name: &Ident) {
        let Some(prop) = self.scopes.last().and_then(|s| s.get(&name.name)).copied() else { return };
        if !matches!(self.out.locals[prop].kind, LocalKind::Prop | LocalKind::Bound) {
            return;
        }
        self.report(
            Diagnostic::error("B0217", name.span, format!("`{}` is a stored property already", name.name))
                .label("a second declaration in the struct")
                .help(format!(
                    "give the stored property its default (`var {}: T = …`): a prop left out takes it, as TS's `{{ {} = … }} = props` does",
                    name.name, name.name
                ))
                .spec("71a-a-view-the-20-way"),
        );
    }

    fn duplicate(&mut self, name: &Ident) {
        self.duplicate_of(name, false);
    }

    /// `?.` on a value that is never `none` (`post?.title` of a `Post`): read as `.`, a warning
    /// whose fix (`at`, the `?.`, to `.`) `fmt --fix` and `migrate` write (B0951's, as a
    /// deprecated spelling's).
    pub(crate) fn warn_optional_chain(&mut self, span: Span, shown: &str, at: Span) {
        self.report(
            Diagnostic::warning(
                "B0951",
                span,
                format!("`?.` reads an optional, and this is {shown}: it is read as `.`"),
            )
            .label("never `none`")
            .help("write `.`: the value is always there")
            .fix(at, ".")
            .spec("45-enums-option-and-result"),
        );
    }

    /// `fns`: two functions (overloads with the same labels, Swift's invalid redeclaration).
    fn duplicate_of(&mut self, name: &Ident, fns: bool) {
        let overload = fns || crate::extensions::overload_base(&name.name).is_some();
        self.report(
            Diagnostic::error(
                "B0217",
                name.span,
                format!("`{}` is declared twice", crate::extensions::overload_display(&name.name)),
            )
            .label("a second declaration")
            .help(if overload {
                "overloads are told apart by their argument labels, not their types: give one other labels, or rename it"
            } else {
                "rename one of them"
            })
                .spec("10-modules-and-interop"),
        );
    }

    fn declare_unique(&mut self, name: &Ident, ty: Ty, kind: LocalKind) -> LocalId {
        if let Some(&earlier) = self.scopes.last().and_then(|s| s.get(&name.name)) {
            let fns = matches!(kind, LocalKind::ModuleFn)
                && matches!(self.out.locals[earlier].kind, LocalKind::ModuleFn);
            self.duplicate_of(name, fns);
        }
        self.declare(name, ty, kind)
    }

    fn struct_fields(&mut self, s: &StructDecl) {
        let Some(TypeName::Def(def)) = self.type_names.get(&s.name.name).cloned() else { return };
        if s.surface.is_some() {
            self.out.swift_structs.insert(def);
        }
        self.record_type_bounds(def, &s.generics, &s.constraints);
        self.generics = s.generics.iter().map(|g| g.name.clone()).collect();
        let mut fields: Vec<FieldDef> = Vec::new();
        // Its `let`s, as written Swift's way (2.0); a 0.x struct's fields are `var`s.
        let lets: Vec<&str> = s.surface.as_ref().map_or_else(Vec::new, |body| {
            body.members
                .iter()
                .filter_map(|m| match &m.kind {
                    TypeMemberKind::Stored { mutable: false, name, .. } if !m.modifiers.is_static => {
                        Some(name.name.as_str())
                    }
                    _ => None,
                })
                .collect()
        });
        // `@jsNull let date: Date?`: the field's `none` is TS's `null` (`Date | null`).
        let nulls: Vec<(&str, Span)> = s.surface.as_ref().map_or_else(Vec::new, |body| {
            body.members
                .iter()
                .filter_map(|m| match &m.kind {
                    TypeMemberKind::Stored { name, .. } => m
                        .modifiers
                        .attrs
                        .iter()
                        .find(|a| a.name.name == "jsNull")
                        .map(|a| (name.name.as_str(), a.span)),
                    _ => None,
                })
                .collect()
        });
        // `@rest let extra: [String: JSONValue]`: the object's other keys (one per struct).
        let rests: Vec<(&str, Span)> = s.surface.as_ref().map_or_else(Vec::new, |body| {
            body.members
                .iter()
                .filter_map(|m| match &m.kind {
                    TypeMemberKind::Stored { name, .. } => m
                        .modifiers
                        .attrs
                        .iter()
                        .find(|a| a.name.name == "rest")
                        .map(|a| (name.name.as_str(), a.span)),
                    _ => None,
                })
                .collect()
        });
        for field in &s.fields {
            if fields.iter().any(|f| f.name == field.name.name) {
                self.duplicate(&field.name);
            }
            let ty = self.resolve_type(&field.ty);
            let mutable = !lets.contains(&field.name.name.as_str());
            let default = match &field.default {
                // A `let` of a `Bool`, `String` or number literal is fixed (`FieldDef::fixed`),
                // its value written as another module's literal default is.
                Some(expr) if !mutable && is_fixed_literal(expr) => {
                    literal_text(expr).map_or(FieldDefault::Expr(expr.id), FieldDefault::Literal)
                }
                Some(expr) => FieldDefault::Expr(expr.id),
                None => FieldDefault::None,
            };
            let null = match nulls.iter().find(|(n, _)| *n == field.name.name) {
                Some((_, at)) if !matches!(ty, Ty::Option(_)) => {
                    self.report(
                        Diagnostic::error("B0106", *at, "`@jsNull` is for an optional field")
                            .label(format!("`{}` is never `none`", field.name.name))
                            .help("declare it `T?`, or remove `@jsNull`")
                            .spec("10-modules-and-interop"),
                    );
                    false
                }
                Some(_) => true,
                None => false,
            };
            let rest = match rests.iter().find(|(n, _)| *n == field.name.name) {
                Some((_, at)) => self.rest_rules(field, &ty, mutable, *at, fields.iter().any(|f| f.rest)),
                None => false,
            };
            fields.push(FieldDef {
                name: field.name.name.clone(),
                ty,
                default,
                mutable,
                null,
                nullable: null,
                rest,
            });
        }
        self.generics.clear();
        self.out.defs[def].kind = DefKind::Struct(fields);
    }

    /// Whether a `@rest` field is one (B0832 when it is not): a `let` of `[String: JSONValue]`,
    /// the struct's only one (`earlier`: one came before it).
    fn rest_rules(&mut self, field: &Field, ty: &Ty, mutable: bool, at: Span, earlier: bool) -> bool {
        let wrong = if earlier {
            Some(("a struct has one `@rest` field", "another `@rest` field holds the other keys"))
        } else if !match ty {
            // A type not found is reported where it is written.
            Ty::Unknown => true,
            Ty::Map(v) => {
                matches!(&**v, Ty::Unknown) || matches!(&**v, Ty::Foreign(text) if &**text == "unknown")
            }
            _ => false,
        } {
            Some(("`@rest` is for a `[String: JSONValue]` field", "the object's other keys are JSON values"))
        } else if mutable {
            Some(("a `@rest` field is a `let`", "the other keys are set when the struct is made"))
        } else {
            None
        };
        let Some((message, label)) = wrong else { return true };
        self.report(
            Diagnostic::error("B0832", at, message)
                .label(label)
                .help(format!(
                    "declare it `@rest public let {}: [String: JSONValue]`, or remove `@rest`",
                    field.name.name
                ))
                .spec("44-structs"),
        );
        false
    }

    /// Each stored property of `file`'s structs whose type is its default's (`var title =
    /// "a".uppercased()`, `INFERRED_TYPE`): its default checked now, ahead of the bodies that read
    /// the field, and the type it has written into the field. `report`: B0101 when none is found
    /// (an importer's reading takes what it finds).
    fn infer_field_types(&mut self, file: &File, report: bool) {
        for item in &file.items {
            // A class's stored property with no type and a default no literal names (its `Unknown`
            // field from `class_fields`).
            if let ItemKind::Class(c) = &item.kind {
                let Some(TypeName::Def(def)) = self.type_names.get(&c.name.name).cloned() else { continue };
                self.generics = c.generics.iter().map(|g| g.name.clone()).collect();
                for member in &c.body.members {
                    let TypeMemberKind::Stored { name, ty: None, value: Some(value), .. } = &member.kind
                    else {
                        continue;
                    };
                    if member.modifiers.is_static
                        || crate::check::members::literal_type_of(value).is_some()
                        || crate::extensions::literal_type(value).is_some()
                    {
                        continue;
                    }
                    let found = self.expr(value, None);
                    let actual = self.actual(value, &found);
                    let ty = self.zonk(&actual);
                    let unknown = matches!(ty, Ty::Unknown | Ty::Var(_)) || call::contains_var(&ty);
                    // `Unknown` is an error the default already reported.
                    if unknown && report && !matches!(ty, Ty::Unknown) {
                        self.report(
                            Diagnostic::error(
                                "B0101",
                                name.span,
                                format!("stored property `{}` needs a type", name.name),
                            )
                            .help(format!("write `var {}: T = …`", name.name))
                            .label("its default's type is not known here")
                            .spec("49-classes-and-observable-models"),
                        );
                    }
                    self.inferred_defaults.insert(value.id);
                    if let DefKind::Struct(fields) = &mut self.out.defs[def].kind
                        && let Some(field) = fields.iter_mut().find(|f| f.name == name.name)
                    {
                        field.ty = if unknown { Ty::Unknown } else { ty };
                    }
                }
                self.generics.clear();
                continue;
            }
            let ItemKind::Struct(s) = &item.kind else { continue };
            let Some(TypeName::Def(def)) = self.type_names.get(&s.name.name).cloned() else { continue };
            self.generics = s.generics.iter().map(|g| g.name.clone()).collect();
            for (index, field) in s.fields.iter().enumerate() {
                let (TypeKind::Named { name, .. }, Some(expr)) = (&field.ty.kind, &field.default) else {
                    continue;
                };
                if name.name != INFERRED_TYPE {
                    continue;
                }
                let found = self.expr(expr, None);
                let actual = self.actual(expr, &found);
                let ty = self.zonk(&actual);
                let unknown = matches!(ty, Ty::Unknown | Ty::Var(_)) || call::contains_var(&ty);
                if unknown && report {
                    self.report(
                        Diagnostic::error(
                            "B0101",
                            field.name.span,
                            format!("stored property `{}` needs a type", field.name.name),
                        )
                        .help(format!("write `var {}: T = …`", field.name.name))
                        .label("its default's type is not known here")
                        .spec("44-structs"),
                    );
                }
                self.inferred_defaults.insert(expr.id);
                if let DefKind::Struct(fields) = &mut self.out.defs[def].kind {
                    fields[index].ty = if unknown { Ty::Unknown } else { ty };
                }
            }
            self.generics.clear();
        }
    }

    fn struct_defaults(&mut self, s: &StructDecl) {
        let Some(TypeName::Def(def)) = self.type_names.get(&s.name.name).cloned() else { return };
        self.generics = s.generics.iter().map(|g| g.name.clone()).collect();
        for (index, field) in s.fields.iter().enumerate() {
            if let Some(expr) = &field.default
                && !self.inferred_defaults.contains(&expr.id)
            {
                let ty = self.out.defs[def].fields()[index].ty.clone();
                self.expr(expr, Some(&ty));
            }
        }
        self.generics.clear();
    }

    /// A constrained type's parameters (`struct Cache<K: Hashable, V>`), for `type_bound`.
    pub(super) fn record_type_bounds(
        &mut self,
        def: DefId,
        generics: &[Ident],
        constraints: &[(Ident, TypeExpr)],
    ) {
        // A constraint names one of the type's own parameters (B0202), as a function's does.
        self.bounds(generics, constraints);
        let bounds: Vec<(usize, String)> = constraints
            .iter()
            .filter_map(|(param, protocol)| {
                let index = generics.iter().position(|g| g.name == param.name)?;
                let TypeKind::Named { name, .. } = &protocol.kind else { return None };
                Some((index, name.name.clone()))
            })
            .collect();
        if !bounds.is_empty() {
            self.type_bounds.insert(def, bounds);
        }
    }

    /// `@route("/@:handle")` on the cases of a `Routable` enum (`route.rs`): a string literal path whose parameters are the case's labels, of
    /// types a path segment holds (text, numbers, `Bool`, an enum with raw values, an Optional last one).
    fn check_routes(&mut self, e: &EnumDecl, variants: &[VariantDef]) {
        let routable = e
            .conformances
            .iter()
            .any(|c| matches!(&c.kind, TypeKind::Named { name, .. } if name.name == "Routable"));
        for (variant, def) in e.variants.iter().zip(variants) {
            if let Some(written) = &variant.redirect {
                self.check_redirect(e, routable, variant, written);
            }
            if let Some(written) = &variant.tab {
                self.check_tab(e, routable, variant, written);
            }
            if let Some(span) = variant.reuse
                && !routable
            {
                self.report(
                    Diagnostic::error(
                        "B0106",
                        span,
                        format!("`@reuse` is for a case of a `Routable` enum, and `{}` is not", e.name.name),
                    )
                    .label("this enum is not `Routable`")
                    .help("write `@reuse` above a case of the app's routes: its screen stays for every address of the case")
                    .spec("45-enums-option-and-result"),
                );
            }
            let Some(written) = &variant.route else { continue };
            let report = |me: &mut Self, message: String, label: &str| {
                me.report(
                    Diagnostic::error("B0106", written.span, message)
                        .label(label.to_string())
                        .help("write it as `@route(\"/@:handle\")`: a path of literal, `:label` and a last `*label` segments, over a `Routable` enum's case")
                        .spec("45-enums-option-and-result"),
                );
            };
            if !routable {
                report(
                    self,
                    format!("`@route` is for a case of a `Routable` enum, and `{}` is not", e.name.name),
                    "this enum is not `Routable`",
                );
                continue;
            }
            let text = match &written.kind {
                ExprKind::Str { parts, .. } if parts.iter().all(|p| matches!(p, StrPart::Text(_))) => {
                    plain_text(parts)
                }
                _ => {
                    report(self, "a route is a string literal".to_string(), "not a plain string");
                    continue;
                }
            };
            let pattern = match crate::route::parse(&text) {
                Ok(pattern) => pattern,
                Err(why) => {
                    report(
                        self,
                        format!("the route `{text}` of `{}`: {why}", variant.name.name),
                        "not a route",
                    );
                    continue;
                }
            };
            let mut labels = Vec::new();
            let mut named = true;
            for (p, (_, ty)) in variant.payload.iter().zip(&def.payload) {
                let Some(label) = &p.name else {
                    named = false;
                    continue;
                };
                labels.push((label.name.clone(), matches!(ty, Ty::Option(_))));
                let base = match ty {
                    Ty::Option(inner) => inner.as_ref(),
                    other => other,
                };
                // A catch-all (`*rest`) holds the rest of the path: `[String]`.
                if pattern.rest() == Some(label.name.as_str()) {
                    if !matches!(ty, Ty::List(inner) if matches!(inner.as_ref(), Ty::Str)) {
                        report(
                            self,
                            format!(
                                "`{}` of `{}` is a catch-all, so it is `[String]`",
                                label.name, variant.name.name
                            ),
                            "the rest of the path is its segments",
                        );
                    }
                    continue;
                }
                let holds = match base {
                    Ty::Int | Ty::Float | Ty::Bool | Ty::Str => true,
                    Ty::Adt(id, _) => self.out.defs[*id].variants().first().is_some_and(|v| v.raw.is_some()),
                    _ => false,
                };
                if !holds {
                    report(
                        self,
                        format!(
                            "`{}` of `{}` is no value a path segment holds",
                            label.name, variant.name.name
                        ),
                        "a route's values are text, numbers, `Bool` or an enum with raw values",
                    );
                }
            }
            if !named {
                report(
                    self,
                    format!(
                        "the values of `{}` need labels: they are its route's parameters",
                        variant.name.name
                    ),
                    "an unlabelled value",
                );
                continue;
            }
            if let Err(why) = pattern.check(&labels) {
                report(
                    self,
                    format!("the route `{text}` of `{}`: {why}", variant.name.name),
                    "the path and the case's values differ",
                );
            }
        }
    }

    /// `@tab("/@:handle")` on a case of a `Routable` enum: the address of the screen whose tab the case is, a path of literal and `:label`
    /// segments whose values are the case's own (no catch-all: a screen has one address once its values are filled in).
    fn check_tab(&mut self, e: &EnumDecl, routable: bool, variant: &Variant, written: &Expr) {
        let report = |me: &mut Self, message: String, label: &str| {
            me.report(
                Diagnostic::error("B0106", written.span, message)
                    .label(label.to_string())
                    .help("write it as `@tab(\"/@:handle\")`: the address of the screen whose tab the case is, its values the case's")
                    .spec("45-enums-option-and-result"),
            );
        };
        if !routable {
            report(
                self,
                format!("`@tab` is for a case of a `Routable` enum, and `{}` is not", e.name.name),
                "this enum is not `Routable`",
            );
            return;
        }
        let text = match &written.kind {
            ExprKind::Str { parts, .. } if parts.iter().all(|p| matches!(p, StrPart::Text(_))) => {
                plain_text(parts)
            }
            _ => {
                report(self, "a tab's screen is a string literal".to_string(), "not a plain string");
                return;
            }
        };
        if text == "/" {
            return;
        }
        let pattern = match crate::route::parse(&text) {
            Ok(pattern) => pattern,
            Err(why) => {
                report(
                    self,
                    format!("the tab address `{text}` of `{}`: {why}", variant.name.name),
                    "not a path",
                );
                return;
            }
        };
        if pattern.rest().is_some() {
            report(
                self,
                format!("the tab address `{text}` of `{}` ends in a catch-all", variant.name.name),
                "a screen's address is literal segments and values",
            );
        }
        if !pattern.query.is_empty() {
            report(
                self,
                format!("the tab address `{text}` of `{}` has a query", variant.name.name),
                "a screen's address is literal segments and values",
            );
        }
        let labels: Vec<&str> =
            variant.payload.iter().filter_map(|p| p.name.as_ref().map(|n| n.name.as_str())).collect();
        for param in pattern.params() {
            if !labels.contains(&param) {
                report(
                    self,
                    format!(
                        "the tab address `{text}` names `{param}`, which `{}` does not hold",
                        variant.name.name
                    ),
                    "a value the case does not have",
                );
            }
        }
    }

    /// `@redirect("/")` on a case of a `Routable` enum (`route.rs`): a string literal path (a route's, `/` the root, with an optional query) over a case that has
    /// no values, since the address it stands for holds nothing the target could use.
    fn check_redirect(&mut self, e: &EnumDecl, routable: bool, variant: &Variant, written: &Expr) {
        let report = |me: &mut Self, message: String, label: &str| {
            me.report(
                Diagnostic::error("B0106", written.span, message)
                    .label(label.to_string())
                    .help(
                        "write it as `@redirect(\"/\")` above a case of a `Routable` enum that has no values",
                    )
                    .spec("45-enums-option-and-result"),
            );
        };
        if !routable {
            report(
                self,
                format!("`@redirect` is for a case of a `Routable` enum, and `{}` is not", e.name.name),
                "this enum is not `Routable`",
            );
            return;
        }
        let text = match &written.kind {
            ExprKind::Str { parts, .. } if parts.iter().all(|p| matches!(p, StrPart::Text(_))) => {
                plain_text(parts)
            }
            _ => {
                report(self, "a redirect is a string literal".to_string(), "not a plain string");
                return;
            }
        };
        let path = text.split_once('?').map_or(text.as_str(), |(path, _)| path);
        if path != "/"
            && let Err(why) = crate::route::parse(path)
        {
            report(self, format!("the redirect `{text}` of `{}`: {why}", variant.name.name), "not a path");
        }
        if !variant.payload.is_empty() {
            report(
                self,
                format!(
                    "`{}` redirects, so it has no values: its address holds nothing the target could use",
                    variant.name.name
                ),
                "a redirect has no values",
            );
        }
    }

    fn enum_variants(&mut self, e: &EnumDecl, unknown: Option<String>) {
        let Some(TypeName::Def(def)) = self.type_names.get(&e.name.name).cloned() else { return };
        self.record_type_bounds(def, &e.generics, &e.constraints);
        self.generics = e.generics.iter().map(|g| g.name.clone()).collect();
        let mut variants: Vec<VariantDef> = Vec::new();
        // `enum Tab: String` / `enum Level: Int` (Swift's raw-value enums): the raw type.
        let raw_type = e.conformances.iter().find_map(|c| match &c.kind {
            TypeKind::Named { name, args, .. }
                if args.is_empty() && matches!(name.name.as_str(), "String" | "Int") =>
            {
                Some(name.name.clone())
            }
            _ => None,
        });
        let mut next_int: i64 = 0;
        for variant in &e.variants {
            if variants.iter().any(|v| v.name == variant.name.name) {
                self.duplicate(&variant.name);
            }
            let payload: Vec<(Option<String>, Ty)> = variant
                .payload
                .iter()
                .map(|p| (p.name.as_ref().map(|n| n.name.clone()), self.resolve_type(&p.ty)))
                .collect();
            let raw = match (&raw_type, &variant.raw) {
                (None, None) => None,
                (None, Some(value)) => {
                    self.report(
                        Diagnostic::error("B0106", value.span, "a raw value needs the enum's raw type")
                            .label("this enum has none")
                            .help(format!("write it: `enum {}: String {{ … }}` (or `: Int`)", e.name.name))
                            .spec("45-enums-option-and-result"),
                    );
                    None
                }
                (Some(_), _) if !payload.is_empty() => {
                    self.report(
                        Diagnostic::error(
                            "B0106",
                            variant.name.span,
                            "a raw-value enum's case has no payload",
                        )
                        .label("a case is its raw value")
                        .help("drop the payload, or the enum's raw type")
                        .spec("45-enums-option-and-result"),
                    );
                    None
                }
                (Some(kind), written) => {
                    let value = match (kind.as_str(), written.as_ref().map(|w| &w.kind)) {
                        ("String", None) => Some(RawValue::Str(variant.name.name.clone())),
                        ("String", Some(ExprKind::Str { parts, .. }))
                            if parts.iter().all(|p| matches!(p, StrPart::Text(_))) =>
                        {
                            Some(RawValue::Str(plain_text(parts)))
                        }
                        ("Int", None) => Some(RawValue::Int(next_int)),
                        ("Int", Some(ExprKind::Int(n))) => Some(RawValue::Int(*n)),
                        ("Int", Some(ExprKind::Unary(UnaryOp::Neg, inner))) => match &inner.kind {
                            ExprKind::Int(n) => Some(RawValue::Int(-n)),
                            _ => None,
                        },
                        _ => None,
                    };
                    if value.is_none() {
                        let at = written.as_ref().map_or(variant.name.span, |w| w.span);
                        self.report(
                            Diagnostic::error(
                                "B0201",
                                at,
                                format!("a raw value of `{}` is a {kind} literal", e.name.name),
                            )
                            .label("not a literal of the raw type")
                            .help("write the case's raw value as the enum's raw type: `case home = \"home\"` for a `String` enum")
                            .spec("45-enums-option-and-result"),
                        );
                    }
                    if let Some(RawValue::Int(n)) = value {
                        next_int = n + 1;
                    }
                    if let Some(clash) =
                        value.as_ref().and_then(|v| variants.iter().find(|o| o.raw.as_ref() == Some(v)))
                    {
                        self.report(
                            Diagnostic::error(
                                "B0217",
                                variant.name.span,
                                format!("`{}` has the raw value of `{}`", variant.name.name, clash.name),
                            )
                            .label("raw values are unique")
                            .help("give each case its own raw value")
                            .spec("45-enums-option-and-result"),
                        );
                    }
                    value
                }
            };
            let unknown = unknown.as_deref() == Some(variant.name.name.as_str());
            variants.push(VariantDef { name: variant.name.name.clone(), payload, raw, unknown });
        }
        self.check_routes(e, &variants);
        // An enum with payloads is a TS union tagged by `kind` (or its `@jsTag`): no payload
        // label may be the tag's field.
        if e.variants.iter().any(|v| !v.payload.is_empty()) {
            let tag = self.out.defs[def].js_tag.clone().unwrap_or_else(|| "kind".into());
            for payload in e.variants.iter().flat_map(|v| &v.payload) {
                if let Some(name) = payload.name.as_ref().filter(|n| *n.name == *tag) {
                    self.report(
                        Diagnostic::error(
                            "B0217",
                            name.span,
                            format!("`{tag}` is this enum's tag in TS, and a payload's label here"),
                        )
                        .label("the TS union's tag field")
                        .help(format!("rename the label, or tag the enum by another field: `@jsTag(\"type\") enum {} {{ … }}`", e.name.name))
                        .spec("45-enums-option-and-result"),
                    );
                }
            }
        }
        self.generics.clear();
        self.out.defs[def].kind = DefKind::Enum(variants);
    }

    /// Whether a value of the TS-declared `source` meets the Bloom struct `target` by its fields
    /// (the interop rule): a TS type's object, where a struct of this program's is expected.
    fn ts_struct(&self, source: DefId, target: DefId) -> bool {
        let (s, t) = (&self.out.defs[source], &self.out.defs[target]);
        matches!(s.origin, Origin::Ts { .. })
            && matches!(t.origin, Origin::Local | Origin::Bloom { .. })
            && matches!(t.kind, DefKind::Struct(_))
            && t.class.is_none()
    }

    /// A Bloom struct where a TS-declared struct is taken (`scheduledDate(post)` with TS's own
    /// `Post`), through lists and optionals, that `coerce`'s structural rule refused: `None` when
    /// it is no such pair; `Some(None)` when each of the TS type's required fields is one of the
    /// struct's (one Bloom reads as of another type: TypeScript decides, `satisfies`); else
    /// `Some(Some(field))`, the first required field the struct lacks (B0201 names it).
    fn bloom_to_ts_struct(&self, given: &Ty, want: &Ty) -> Option<Option<String>> {
        match (self.resolve(given), self.resolve(want)) {
            (Ty::Adt(s, _), Ty::Adt(t, _)) if s != t => {
                let (sd, td) = (&self.out.defs[s], &self.out.defs[t]);
                let pair = matches!(sd.origin, Origin::Local | Origin::Bloom { .. })
                    && matches!(sd.kind, DefKind::Struct(_))
                    && sd.class.is_none()
                    && !self.out.transparent.contains(&s)
                    && matches!(td.origin, Origin::Ts { .. })
                    && matches!(td.kind, DefKind::Struct(_));
                if !pair {
                    return None;
                }
                let (have, want) = (sd.fields(), td.fields());
                let missing = want
                    .iter()
                    .filter(|w| w.default != FieldDefault::Undefined && !matches!(w.ty, Ty::Option(_)))
                    .find(|w| !have.iter().any(|h| h.name == w.name))
                    .map(|w| w.name.clone());
                // TS's weak type (every field optional) needs one in common.
                let weak = !want.is_empty()
                    && want
                        .iter()
                        .all(|w| w.default == FieldDefault::Undefined || matches!(w.ty, Ty::Option(_)));
                if weak && !want.iter().any(|w| have.iter().any(|h| h.name == w.name)) {
                    return Some(Some(want[0].name.clone()));
                }
                Some(missing)
            }
            (Ty::List(a), Ty::List(b)) | (Ty::Option(a), Ty::Option(b)) => self.bloom_to_ts_struct(&a, &b),
            (a, Ty::Option(b)) if !matches!(a, Ty::Option(_)) => self.bloom_to_ts_struct(&a, &b),
            _ => None,
        }
    }

    /// Whether the TS-typed `src` fits `dst` field by field (`ts_struct`), through optionals and
    /// lists; else the first field of `dst` that does not, and whether TS has no such field at all
    /// (`true`, a required one) or one Bloom reads as of another type (`false`).
    fn ts_fits(&mut self, src: &Ty, dst: &Ty) -> Result<(), (String, bool)> {
        self.ts_fits_in(src, dst, &mut Vec::new())
    }

    /// `ts_fits`, with the struct pairs being checked (`seen`): a recursive struct (a reply's
    /// `replies: [Reply]`) fits where its pair is being checked already.
    fn ts_fits_in(
        &mut self,
        src: &Ty,
        dst: &Ty,
        seen: &mut Vec<(DefId, DefId)>,
    ) -> Result<(), (String, bool)> {
        match (self.resolve(src), self.resolve(dst)) {
            (Ty::Adt(s, _), Ty::Adt(d, _)) if seen.contains(&(s, d)) => Ok(()),
            (Ty::Adt(s, _), Ty::Adt(d, args)) if s != d && self.ts_struct(s, d) => {
                let have = self.out.defs[s].fields().to_vec();
                seen.push((s, d));
                // A `@rest` field is the TS object's other keys, whatever they are.
                for field in self.out.defs[d].fields().to_vec().into_iter().filter(|f| !f.rest) {
                    // A fixed `let` is never read from the TS value (as a decoder does not read
                    // it): the struct is a copy that writes its literal (`plain_struct`).
                    if field.fixed().is_some() {
                        continue;
                    }
                    let want = substitute(&field.ty, &args);
                    match have.iter().find(|f| f.name == field.name) {
                        Some(given) => {
                            let given = given.ty.clone();
                            if let Err((inner, missing)) = self.ts_fits_in(&given, &want, seen) {
                                let path = if inner.is_empty() {
                                    field.name.clone()
                                } else {
                                    format!("{}.{inner}", field.name)
                                };
                                return Err((path, missing));
                            }
                        }
                        None if matches!(self.resolve(&want), Ty::Option(_)) => {}
                        None => return Err((field.name.clone(), true)),
                    }
                }
                seen.pop();
                Ok(())
            }
            // A TS type Bloom could not read (an index signature's `[key: string]: unknown`):
            // TS's to check, the struct read from it by its fields' names.
            (Ty::Foreign(_) | Ty::Unknown, Ty::Adt(d, _))
                if matches!(self.out.defs[d].kind, DefKind::Struct(_)) =>
            {
                Ok(())
            }
            (Ty::Option(a), Ty::Option(b)) | (Ty::List(a), Ty::List(b)) => self.ts_fits_in(&a, &b, seen),
            (a, Ty::Option(b)) if !matches!(a, Ty::Option(_)) => self.ts_fits_in(&a, &b, seen),
            (a, b) => {
                if self.coerce(&a, &b) {
                    Ok(())
                } else {
                    Err((String::new(), false))
                }
            }
        }
    }

    /// A `Foreign<"…">` alias named `name` whose text names what its file imports
    /// (`foreign_aliases`); `imported`: another file's, which says so (`named_aliases`).
    fn note_foreign_alias(&mut self, name: &str, ty: &Ty, generics: usize, imported: bool) {
        if generics != 0 {
            return;
        }
        let key = match ty {
            Ty::Foreign(text) if !text.is_empty() => text.to_string(),
            Ty::Adt(def, _) => match &self.out.defs[*def].origin {
                Origin::Ts { path } if path.starts_with('(') => path.clone(),
                _ => return,
            },
            _ => return,
        };
        // Its own: when the text names one of its imports (`HydratedPost`), whole words.
        let names_import = imported
            || key
                .split(|c: char| !(c.is_alphanumeric() || c == '_' || c == '$'))
                .any(|word| self.foreign_names.contains(word));
        if names_import {
            self.out.foreign_aliases.entry(key).or_insert_with(|| name.to_string());
        }
    }

    /// `where Element == String` (Swift's same-type requirement): in the function, each name is
    /// that type. What the names stood for before, for `unfix`.
    fn same_types(&mut self, f: &FnDecl) -> Vec<(String, Option<TypeName>)> {
        let mut saved = Vec::new();
        for (name, ty) in &f.same_types {
            let ty = self.resolve_type(ty);
            let before = self.type_names.insert(name.name.clone(), TypeName::Ty(ty));
            saved.push((name.name.clone(), before));
        }
        saved
    }

    fn unfix(&mut self, saved: Vec<(String, Option<TypeName>)>) {
        for (name, before) in saved.into_iter().rev() {
            match before {
                Some(before) => self.type_names.insert(name, before),
                None => self.type_names.remove(&name),
            };
        }
    }

    fn fn_signature(&mut self, f: &FnDecl) -> Ty {
        // A function of its own type parameters; a member of a generic view's sees the view's.
        let outer_generics = self.generics.clone();
        if !f.generics.is_empty() {
            self.generics = f.generics.iter().map(|g| g.name.clone()).collect();
            // `C.Item` of a `C: Container` (an associated type): a type parameter of its own.
            let implicit = self.assoc_generics(&f.generics, &f.constraints);
            self.generics.extend(implicit.iter().map(|(param, _, assoc)| format!("{param}.{assoc}")));
        }
        let fixed = self.same_types(f);
        let params = f
            .params
            .iter()
            .map(|p| {
                let ty = self.resolve_type(&p.ty);
                // A rest parameter takes any number of its list's elements.
                let (ty, rest) = match (p.rest, self.resolve(&ty)) {
                    (true, Ty::List(element)) => (*element, true),
                    _ => (ty, false),
                };
                // A `func`'s parameter is called by its label (its name unless written), `_` by position.
                let (labelled, positional, name) = match (&p.label, f.func) {
                    (Some(label), _) if label.name == "_" => (false, true, Some(p.name.name.clone())),
                    (Some(label), _) => (true, false, Some(label.name.clone())),
                    (None, func) => (func && !rest, false, Some(p.name.name.clone())),
                };
                // A default other than `none` on an optional parameter: an explicit `none` crosses as `null`, which the function
                // reads as `none` (the default is for the argument left out, which is `undefined`; `function_inner`).
                let null = !rest
                    && !p.inout
                    && p.default.as_ref().is_some_and(|d| !matches!(d.kind, ExprKind::None))
                    && matches!(self.resolve(&ty), Ty::Option(_));
                ParamTy {
                    labelled,
                    positional,
                    name,
                    ty,
                    optional: p.default.is_some(),
                    rest,
                    inout: p.inout,
                    null,
                }
            })
            .collect();
        let ret = match &f.ret {
            Some(r) => self.resolve_type(r),
            // A hook function's result is inferred (a TS hook rarely writes its type).
            None if is_hook_name(&f.name.name) => match self.out.fn_rets.get(&f.span) {
                Some(ret) => ret.clone(),
                None => {
                    let ret = self.fresh();
                    self.out.fn_rets.insert(f.span, ret.clone());
                    ret
                }
            },
            None => Ty::Unit,
        };
        let mut bounds: Vec<(Ty, Rc<str>)> = self
            .bounds(&f.generics, &f.constraints)
            .into_iter()
            .map(|(index, name, bound)| (Ty::Param(index, name.as_str().into()), bound.name()))
            .collect();
        // Each `C.Item`, beside its `C`: a call gives it as its `C`'s conformance does
        // (`bind_assoc`), the pair `(C, C.Item)` named `Container.Item`.
        let implicit = self.assoc_generics(&f.generics, &f.constraints);
        for (param, protocol, assoc) in &implicit {
            let owner = f.generics.iter().position(|g| g.name == *param).unwrap_or(0);
            let projected = format!("{param}.{assoc}");
            let index = self.generics.iter().rposition(|g| *g == projected).unwrap_or(0);
            bounds.push((
                Ty::tuple(vec![
                    Ty::Param(owner as u32, param.as_str().into()),
                    Ty::Param(index as u32, projected.as_str().into()),
                ]),
                format!("{protocol}.{assoc}").into(),
            ));
        }
        if !implicit.is_empty() {
            self.out
                .assoc_generics
                .insert(f.span, implicit.iter().map(|(p, _, a)| format!("{p}.{a}")).collect());
        }
        let shaped = self.shapes(&f.generics, &f.constraints);
        let shapes = shaped
            .iter()
            .map(|(index, shape)| {
                (Ty::Param(*index, f.generics[*index as usize].name.as_str().into()), shape.clone())
            })
            .collect();
        if !shaped.is_empty() {
            self.out.shapes.insert(f.span, shaped);
        }
        self.unfix(fixed);
        self.generics = outer_generics;
        Ty::Fn(Rc::new(FnTy {
            params,
            ret,
            is_async: f.is_async,
            generics: (f.generics.len() + implicit.len()) as u32,
            ts: false,
            options: false,
            throws: f.throws.is_some(),
            bounds,
            shapes,
            ret_null: false,
        }))
    }

    /// `@MainActor` (Swift's global actor): on a `class`, whose members then run on the main
    /// thread, or on a function. An `actor` is isolated to itself, and a struct or an enum is a
    /// value, copied where it goes.
    fn main_actor_rules(&mut self, item: &Item) {
        let Some(attr) = item.modifiers.attrs.iter().find(|a| a.name.name == "MainActor") else { return };
        match &item.kind {
            ItemKind::Class(c) if c.actor => self.report(
                Diagnostic::error("B0106", attr.name.span, "an `actor` is isolated to itself")
                    .label("`@MainActor` on an actor")
                    .help("make it `@MainActor final class` to run its members on the main thread, or keep the `actor`")
                    .spec("8-effects-tasks-and-concurrency"),
            ),
            ItemKind::Class(_) => {}
            ItemKind::Fn(f) => {
                self.main_fns.insert(f.name.name.clone());
            }
            _ => self.report(
                Diagnostic::error("B0106", attr.name.span, "`@MainActor` isolates a class or a function")
                    .label("not a class or a function")
                    .help("put it on the `final class` whose state this is, or on the function")
                    .spec("8-effects-tasks-and-concurrency"),
            ),
        }
    }

    /// Whether a module function's body runs on the main actor: it is declared `@MainActor`, or
    /// it is a member of a `@MainActor` class (`T$m`, `T$$m`).
    fn main_isolated(&self, item: &Item, f: &FnDecl) -> bool {
        if item.modifiers.attrs.iter().any(|a| a.name.name == "MainActor") {
            return true;
        }
        let Some((owner, _, _)) = crate::extensions::demangle(&f.name.name) else { return false };
        self.main_class(owner)
    }

    /// `x.m` of a `@MainActor` class's `x` (a `var`, a method): on the main actor, or awaited.
    /// A `let` never changes, so it is read anywhere.
    pub(super) fn main_member(&mut self, recv: &Ty, member: &Ident) {
        if let Ty::Adt(def, _) = recv
            && let Some(class) = &self.out.defs[*def].class
            && class.main_actor
            && !class.constants.contains(&member.name)
        {
            let what = format!("`{}.{}`", self.out.defs[*def].name, member.name);
            self.main_hop(member.span, &what);
        }
    }

    /// Whether awaiting a value of `ty` waits for TS work: a promise, an optional one, a TS value.
    fn promised(&self, ty: &Ty) -> bool {
        match self.resolve(ty) {
            Ty::Promise(_) | Ty::Foreign(_) | Ty::Unknown => true,
            Ty::Option(inner) => matches!(self.resolve(&inner), Ty::Promise(_)),
            _ => false,
        }
    }

    /// Whether `name` is a `@MainActor` class.
    fn main_class(&self, name: &str) -> bool {
        matches!(self.type_names.get(name), Some(TypeName::Def(def))
            if self.out.defs[*def].class.as_ref().is_some_and(|c| c.main_actor))
    }

    /// A `@MainActor` member (`what`) read or called from `span`, in the current frame. On the
    /// main actor it is read as it is; elsewhere it takes `await`, which hops there.
    pub(super) fn main_hop(&mut self, span: Span, what: &str) {
        let Some(frame) = self.frames.last() else { return };
        if frame.main {
            return;
        }
        if let Some(waiting) = self.hop_await {
            self.out.main_awaits.insert(waiting);
            return;
        }
        let diagnostic = if frame.is_async || frame.closure {
            Diagnostic::error("B0404", span, format!("{what} is isolated to the main actor"))
                .label("used here, off the main actor")
                .help("`await` it (it runs on the main actor), or mark this function `@MainActor`")
        } else {
            Diagnostic::error("B0404", span, format!("{what} is isolated to the main actor"))
                .label("called from a synchronous function off the main actor")
                .help("mark this function `@MainActor`, or make it `async` and `await` it")
        };
        self.report(diagnostic.spec("8-effects-tasks-and-concurrency"));
    }

    /// `@jsClass` (a JS interop attribute): a `class` or `actor` of no type parameters, whose
    /// public methods have one form each, and whose `init` does not fail: its JS class has one
    /// constructor, giving the object, and one method per name.
    fn js_class_rules(&mut self, item: &Item) {
        let Some(attr) = item.modifiers.attrs.iter().find(|a| a.name.name == "jsClass") else { return };
        let ItemKind::Class(c) = &item.kind else {
            self.report(
                Diagnostic::error("B0106", attr.name.span, "`@jsClass` makes a class's JS class")
                    .label("not a class")
                    .help("declare it `final class` (or `actor`); a struct crosses to TS as a plain object, copied as a value")
                    .spec("47-the-foreign-boundary"),
            );
            return;
        };
        if !c.generics.is_empty() {
            self.report(
                Diagnostic::error("B0106", c.name.span, "a `@jsClass` class takes no type parameters")
                    .label("generic")
                    .help("make the class concrete, or keep it without `@jsClass` (TS then calls its functions)")
                    .spec("47-the-foreign-boundary"),
            );
        }
        let mut seen: std::collections::HashMap<(&str, bool), Span> = Default::default();
        for member in &c.body.members {
            let TypeMemberKind::Func(f) = &member.kind else { continue };
            // `new` gives an object: an `init?`'s `none` would be the half-made one.
            if f.name.name == "init" && f.ret.is_some() {
                self.report(
                    Diagnostic::error("B0106", f.name.span, "a `@jsClass` class's `init` cannot fail")
                        .label("an `init?`")
                        .help("make it `init`, and give the failing form as a `static func` that returns an optional")
                        .spec("47-the-foreign-boundary"),
                );
            }
            if member.visibility != Visibility::Public {
                continue;
            }
            if let Some(first) = seen.insert((f.name.name.as_str(), member.modifiers.is_static), f.name.span)
            {
                self.report(
                    Diagnostic::error(
                        "B0106",
                        f.name.span,
                        format!("a `@jsClass` class's `{}` has one form", f.name.name),
                    )
                    .label("a second form")
                    .with_label(first, "the first")
                    .help("a JS class has one method per name: give this one a name of its own")
                    .spec("47-the-foreign-boundary"),
                );
            }
        }
    }

    /// `@jsNull public func f() -> Date?`: its `none` is TS's `null` (a TS contract of `Date |
    /// null`, a test's `toBeNull()`); in Bloom it stays `T?`. Web only: native backends ignore it.
    fn js_null(&mut self, item: &Item, ty: &Ty) {
        let Some(attr) = item.modifiers.attrs.iter().find(|a| a.name.name == "jsNull") else { return };
        let (ItemKind::Fn(f), Ty::Fn(fn_ty)) = (&item.kind, ty) else { return };
        if !matches!(self.resolve(&fn_ty.ret), Ty::Option(_)) {
            self.report(
                Diagnostic::error("B0106", attr.span, "`@jsNull` is for a function that returns an optional")
                    .label(format!("`{}` never returns `none`", f.name.name))
                    .help("return `T?`, or remove `@jsNull`")
                    .spec("10-modules-and-interop"),
            );
            return;
        }
        if !item.visibility.exported(self.options.modules) {
            self.report(
                Diagnostic::warning("B0106", attr.span, "`@jsNull` has no TS caller here")
                    .label("not exported: only Bloom calls it, where `none` is `none`")
                    .help("make the function `public`, or remove `@jsNull`")
                    .spec("10-modules-and-interop"),
            );
        }
        self.out.js_null.insert(f.span);
    }

    /// `@jsOptions func f(tab: Tab, isWeb: Bool = false)`: called with labels in Bloom and with
    /// one object of them in TS (`f({ tab, isWeb })`), so TS callers of a function migrated from
    /// an options-object signature keep their calls. Every parameter is labelled (its label is
    /// the field) and none is a rest; a type's member keeps the positional ABI. `report`: this
    /// file's own declaration (another file's is reported there).
    fn js_options(&mut self, item: &Item, ty: Ty, report: bool) -> Ty {
        let Some(attr) = item.modifiers.attrs.iter().find(|a| a.name.name == "jsOptions") else { return ty };
        let (ItemKind::Fn(f), Ty::Fn(fn_ty)) = (&item.kind, &ty) else { return ty };
        let mut fits = true;
        if crate::extensions::demangle(&f.name.name).is_some() {
            fits = false;
            if report {
                self.report(
                    Diagnostic::error("B0106", attr.span, "`@jsOptions` is for a free function")
                        .label("a type's member")
                        .help("move it out of the type, or remove `@jsOptions`")
                        .spec("10-modules-and-interop"),
                );
            }
        } else {
            for (param, param_ty) in f.params.iter().zip(&fn_ty.params) {
                let why = if param_ty.positional {
                    "`_` has no field name"
                } else if param.rest || param_ty.rest {
                    "a rest parameter has no field"
                } else {
                    continue;
                };
                fits = false;
                if report {
                    self.report(
                        Diagnostic::error(
                            "B0106",
                            param.span,
                            format!("a `@jsOptions` function's parameters are its object's fields: {why}"),
                        )
                        .label("not a field")
                        .help(format!("label it: `{}: …`", param.name.name))
                        .spec("10-modules-and-interop"),
                    );
                }
            }
        }
        if !fits {
            return ty;
        }
        // Its arguments are one object's fields, where a field left out takes its default: no `null` for an explicit `none`.
        let params = fn_ty.params.iter().map(|p| ParamTy { null: false, ..p.clone() }).collect();
        Ty::Fn(Rc::new(FnTy { options: true, params, ..(**fn_ty).clone() }))
    }

    /// The witness parameters a generic function's constraints take (`$w_T_Equatable` of a
    /// `<T: Equatable>`): declared by its emitted signature, passed by each call.
    fn record_witness_params(&mut self, f: &FnDecl, ty: &Ty) {
        if let Ty::Fn(fn_ty) = ty
            && !fn_ty.bounds.is_empty()
        {
            let params = fn_ty
                .bounds
                .iter()
                .filter_map(|(param, protocol)| match param {
                    Ty::Param(index, name) => {
                        Some((witness_param(name, protocol), *index, Bound::of(protocol)))
                    }
                    _ => None,
                })
                .collect();
            self.out.witness_params.insert(f.span, params);
        }
    }

    /// `@Environment(\.k)`: the built-in value `k` (`disabled`, `controlSize`,
    /// `buttonStyle`, `isInButtonGroup`, `locale`, `pathname`, `scrollToTop`, `scrollTo`, `safeAreaInsets`, `contentInsets`, `screensaver`, `accessibilityReduceMotion`, `colorScheme`), or the environment key named `k` in scope (an
    /// app's own value).
    /// The type of the value an environment key in scope holds: a key of this file, the type of its
    /// default; another module's, its TS type's.
    pub(crate) fn environment_value_ty(&mut self, local: LocalId) -> Option<Ty> {
        self.key_values.get(&local).cloned().or_else(|| {
            match self.resolve(&self.out.locals[local].ty.clone()) {
                Ty::Foreign(text) => text
                    .strip_prefix("import(\"@oxy.so/bloom-language\").EnvironmentKey<")
                    .and_then(|t| t.strip_suffix('>'))
                    .map(|t| self.named_ts(t)),
                _ => None,
            }
        })
    }

    fn environment_key(&mut self, state: &StateDecl, key: &Ident, declared: Option<Ty>) -> Ty {
        let builtin = match key.name.as_str() {
            "disabled" => Some(Ty::Bool),
            // Whether the view is drawn inside a `ButtonGroup` (one capsule, each button a segment of it): set by the group on
            // every target, read by a button of the app's own to drop the fill or glass the group already paints.
            "isInButtonGroup" => Some(Ty::Bool),
            // Whether the person asked the system for less motion (SwiftUI's `\.accessibilityReduceMotion`: iOS's Reduce Motion,
            // Android's animations off, the web's `prefers-reduced-motion: reduce`): what a view that moves on its own (a carousel's
            // autoplay) holds still for. Drawn again when it changes.
            "accessibilityReduceMotion" => Some(Ty::Bool),
            // The scheme the view is drawn in (SwiftUI's `\.colorScheme`), a `ColorScopeMode`: the nearest `.colorScope(…)` that names
            // one (the app's root takes `Appearance`'s choice there), else the system's. What a view that draws its own colours
            // (a map's light or dark style) picks them by. Drawn again when it changes.
            "colorScheme" => ui::token_set_by_type("ColorScopeMode").map(Ty::Strings),
            // The locale the view is drawn in (SwiftUI's `\.locale`): the standard library's
            // `Locale`, its `identifier` the BCP 47 tag (`es-ES`).
            "locale" => Some(match self.type_names.get("Locale").cloned() {
                Some(TypeName::Def(def)) => Ty::Adt(def, Vec::new()),
                _ => Ty::Foreign(BLOOM_LOCALE_TS.into()),
            }),
            // The path of the route on screen (`/post/42`, expo-router's `usePathname()`): drawn
            // again when the route changes.
            "pathname" => Some(Ty::Str),
            // The action that takes the screen the view is in back to its very top, its header and tabs above the first row
            // included, animated: the one request the tab pressed again makes before its reselect (iOS's status-bar tap goes to
            // the same top). `scrollToTop()` says whether the screen was away from its top (`false`: it was there, nothing moved),
            // so a control does one thing away from the top and another at it, as the tab does.
            "scrollToTop" => Some(Ty::Fn(Rc::new(FnTy {
                params: Vec::new(),
                ret: Ty::Bool,
                is_async: false,
                generics: 0,
                ts: false,
                options: false,
                throws: false,
                bounds: Vec::new(),
                shapes: Vec::new(),
                ret_null: false,
            }))),
            // The same request's sibling: `scrollTo(id)` takes the list of the screen the view is in that holds the row `id` (its
            // `.itemKey`, else its `Identifiable` item's `id`) to that row, animated, whether the row is drawn yet or not (a long
            // list's, a conversation's that starts from its end). It says whether a list holds that row now (`false`: none does,
            // nothing moved, and nothing is kept for later: a view asks again once its rows arrive).
            "scrollTo" => Some(Ty::Fn(Rc::new(FnTy {
                params: vec![ParamTy {
                    labelled: false,
                    positional: true,
                    name: Some("id".into()),
                    ty: Ty::Str,
                    optional: false,
                    rest: false,
                    inout: false,
                    null: false,
                }],
                ret: Ty::Bool,
                is_async: false,
                generics: 0,
                ts: false,
                options: false,
                throws: false,
                bounds: Vec::new(),
                shapes: Vec::new(),
                ret_null: false,
            }))),
            // The action a view opens a link with (SwiftUI's `OpenURLAction`): `openURL(url)`, and
            // `openURL(url) { accepted in … }` (`callAsFunction(_:completion:)`), told whether the
            // system opened it.
            "openURL" => {
                let url = match self.type_names.get("URL").cloned() {
                    Some(TypeName::Def(def)) => Ty::Adt(def, Vec::new()),
                    _ => Ty::Foreign("{ readonly absoluteString: string }".into()),
                };
                let completion = Ty::Fn(Rc::new(FnTy {
                    params: vec![ParamTy {
                        labelled: false,
                        positional: true,
                        name: None,
                        ty: Ty::Bool,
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
                Some(Ty::Fn(Rc::new(FnTy {
                    params: vec![
                        ParamTy {
                            labelled: false,
                            positional: true,
                            name: None,
                            ty: url,
                            optional: false,
                            rest: false,
                            inout: false,
                            null: false,
                        },
                        ParamTy {
                            labelled: true,
                            positional: false,
                            name: Some("completion".into()),
                            ty: completion,
                            optional: true,
                            rest: false,
                            inout: false,
                            null: false,
                        },
                    ],
                    ret: Ty::Unit,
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
            // The device's safe-area insets as the view is drawn (`top`, `leading`, `bottom`,
            // `trailing`), the standard library's `EdgeInsets`: drawn again when they change.
            // `\.contentInsets`: the room a full-bleed view keeps clear, the safe area plus the
            // chrome the screen draws over its content (its top toolbar, the bottom bar): the same type.
            "safeAreaInsets" | "contentInsets" => Some(match self.type_names.get("EdgeInsets").cloned() {
                Some(TypeName::Def(def)) => Ty::Adt(def, Vec::new()),
                _ => Ty::Foreign(
                    "{ readonly top: number; readonly leading: number; readonly bottom: number; readonly trailing: number }"
                        .into(),
                ),
            }),
            // Inside the app's screensaver (`app.screensaver`, docs/screensaver.mdx): the standard library's `ScreensaverContext`,
            // which host draws it (`.app`, `.system`); `none` anywhere else.
            "screensaver" => Some(Ty::Option(Box::new(match self.type_names.get("ScreensaverContext").cloned() {
                Some(TypeName::Def(def)) => Ty::Adt(def, Vec::new()),
                _ => Ty::Foreign("{ readonly host: \"app\" | \"system\" }".into()),
            }))),
            "controlSize" | "buttonStyle" => Some(Ty::Foreign(
                format!(
                    "(typeof import(\"@oxy.so/bloom-language\").environmentValues)[\"{}\"][\"defaultValue\"]",
                    key.name
                )
                .into(),
            )),
            _ => None,
        };
        if let Some(ty) = builtin {
            self.out.env_keys.insert(state.span, None);
            return declared.unwrap_or(ty);
        }
        match self.lookup(&key.name) {
            Some(local) => {
                self.out.env_keys.insert(state.span, Some(local));
                declared.or(self.environment_value_ty(local)).unwrap_or_else(|| Ty::Foreign("".into()))
            }
            None => {
                self.report(
                    Diagnostic::error("B0202", key.span, format!("no environment value `\\.{}` in scope", key.name))
                        .label("not a built-in value, nor a key declared or imported here")
                        .help("import the module that declares it, or use `disabled`, `controlSize` or `buttonStyle`")
                        .spec("74-environment"),
                );
                self.out.env_keys.insert(state.span, None);
                Ty::Unknown
            }
        }
    }

    /// A TS type's text that names a Bloom type in scope (`Session`, `string`), as the
    /// type; else the TS type itself.
    /// A TS indexed access of a type in scope, `T['k']` (also `T["k"]`, and either inside
    /// `NonNullable<…>`): the field's type, present under `NonNullable`. `None` for any other text.
    fn indexed_ts(&self, text: &str) -> Option<Ty> {
        let text = text.trim();
        let (inner, present) = match text.strip_prefix("NonNullable<").and_then(|t| t.strip_suffix('>')) {
            Some(inner) => (inner.trim(), true),
            None => (text, false),
        };
        let (name, rest) = inner.split_once('[')?;
        let key = rest.strip_suffix(']')?.trim().trim_matches(|c| c == '\'' || c == '"');
        let def = match self.type_names.get(name.trim()) {
            Some(TypeName::Def(def)) => *def,
            // A TS interface imported as a type: its Bloom reading, a struct of its fields.
            Some(TypeName::Ty(ty)) => match self.resolve(ty) {
                Ty::Adt(def, _) => def,
                _ => return None,
            },
            _ => return None,
        };
        let field = self.out.defs[def].fields().iter().find(|f| f.name == key)?.ty.clone();
        Some(match (present, self.resolve(&field)) {
            (true, Ty::Option(inner)) => *inner,
            (_, ty) => ty,
        })
    }

    fn named_ts(&self, text: &str) -> Ty {
        match text {
            "number" => Ty::Float,
            "string" => Ty::Str,
            "boolean" => Ty::Bool,
            name => match self.type_names.get(name) {
                Some(TypeName::Def(def)) => Ty::Adt(*def, Vec::new()),
                _ => Ty::Foreign(name.into()),
            },
        }
    }

    /// `task { … }` / `Task { … }`: work started without being awaited (its own async frame).
    pub(super) fn spawn(&mut self, stmts: &[Stmt], span: Span) {
        let outer_hop = self.hop_await.take();
        self.spawn_body(stmts, span);
        self.hop_await = outer_hop;
    }

    /// `spawn`'s work.
    fn spawn_body(&mut self, stmts: &[Stmt], span: Span) {
        let task = self.frames.last().is_some_and(|f| f.task);
        // A task started on the main actor runs there (Swift's `Task { }` inherits it).
        let main = self.frames.last().is_some_and(|f| f.main);
        self.frames.push(Frame {
            ret: Ty::Unit,
            is_async: true,
            closure: true,
            written: HashSet::default(),
            task,
            render: false,
            spawn: true,
            cleanup: false,
            throws: false,
            raises: None,
            handled: 0,
            main,
        });
        self.push();
        let trying = std::mem::take(&mut self.trying);
        // A task's error is the task's (Swift's `Task { try await … }`): it never makes the
        // closure the task is started in throw.
        let escaped = std::mem::take(&mut self.escaped_throw);
        self.stmts(stmts, Some(&Ty::Unit), span);
        self.escaped_throw = escaped;
        self.trying = trying;
        self.pop();
        self.frames.pop();
    }

    /// A call of a generic function whose constraints take witnesses: found once its
    /// type arguments are known (at the module's end).
    pub(super) fn witnesses_of(&mut self, expr: &Expr, span: Span, f: &FnTy) {
        for (ty, shape) in &f.shapes {
            self.pending_shapes.push((ty.clone(), shape.clone(), span, self.shapes_in_scope.clone()));
        }
        if f.bounds.is_empty() {
            return;
        }
        // `C.Item` of the call's `C`, given by its conformance; the rest are witnesses.
        let (assoc, witnesses): (Vec<_>, Vec<_>) =
            f.bounds.iter().cloned().partition(|(_, p)| p.contains('.'));
        for (pair, bound) in &assoc {
            self.bind_assoc(pair, bound);
        }
        if witnesses.is_empty() {
            return;
        }
        let scope = self.bounds_in_scope.clone();
        self.pending_witnesses.push((expr.id, witnesses, span, scope));
    }

    /// A call of a function that throws: written in a `try`.
    pub(super) fn throwing_call(&mut self, span: Span, f: &FnTy) {
        if f.throws {
            self.throwing_span(span);
        }
    }

    /// A call at `span` that throws: written in a `try`.
    pub(super) fn throwing_span(&mut self, span: Span) {
        if !self.trying {
            self.report(
                Diagnostic::error("B0223", span, "this call can throw, and it is not marked with `try`")
                    .label("a throwing call")
                    .help("write `try` before it (`try?` for `none` on an error, `do { try … } catch { … }` to handle it)")
                    .fix(Span::new(span.start, span.start), "try ")
                    .spec("6-expressions-and-control-flow"),
            );
        }
    }

    /// `try f()` where nothing catches what it throws: a function that does not throw,
    /// outside a `do { … } catch`.
    fn unhandled_try(&mut self, span: Span) {
        let Some(frame) = self.frames.last() else { return };
        if frame.closure && frame.handled == 0 {
            self.escaped_throw = true;
        }
        if frame.closure || frame.raises.is_some() || frame.handled > 0 || frame.throws {
            return;
        }
        self.report(
            Diagnostic::error("B0224", span, "errors thrown from here are not handled")
                .label("this function does not throw")
                .help("mark the function `throws`, catch it in `do { … } catch { … }`, or write `try?`")
                .spec("6-expressions-and-control-flow"),
        );
    }

    /// A function's body; `member`: a view's `fn` (it reads the view's members); `main`: it is
    /// isolated to the main actor (`Frame::main`).
    fn fn_body(&mut self, f: &FnDecl, member: bool, main: bool) -> Ty {
        let signature = self.fn_signature(f);
        let Ty::Fn(fn_ty) = &signature else { unreachable!("a signature is a function") };
        let outer_generics = self.generics.clone();
        if !f.generics.is_empty() {
            self.generics = f.generics.iter().map(|g| g.name.clone()).collect();
            // `C.Item` of a `C: Container` (an associated type): a type parameter of its own.
            let implicit = self.assoc_generics(&f.generics, &f.constraints);
            self.generics.extend(implicit.iter().map(|(param, _, assoc)| format!("{param}.{assoc}")));
        }
        let fixed = self.same_types(f);
        let raises = match f.throws.as_ref().map(|t| t.ty.as_ref()) {
            Some(Some(ty)) => Some(self.resolve_type(ty)),
            Some(None) => Some(Ty::Unknown),
            None => None,
        };
        self.push();
        self.frames.push(Frame {
            ret: fn_ty.ret.clone(),
            is_async: f.is_async,
            closure: false,
            written: HashSet::default(),
            task: false,
            // A view's own function that returns something (`func panelContent() -> some View`, `func lookup() -> ApiAgent?`) is read where the body
            // calls it: what it reads of an `@Observable` model subscribes the view, as its body's reads do. One that returns nothing is a handler.
            render: self.view.is_some()
                && !f.is_async
                && !self.handle_fns.contains(&f.name.name)
                && !matches!(self.resolve(&fn_ty.ret), Ty::Unit),
            spawn: false,
            cleanup: false,
            throws: false,
            raises,
            handled: 0,
            main,
        });
        // A type's member (`T$m`): what an observable `self` it reads; an `init` makes `self`.
        let outer_member = std::mem::replace(
            &mut self.member_fn,
            crate::extensions::demangle(&f.name.name).map(|_| f.name.name.clone()),
        );
        // An `init` makes `self` (Swift's): a class's is the new object, whose fields it sets; a
        // value type's (a struct, an enum, a built-in type) is a `var` it sets field by field or
        // whole (`self = …`). It returns nothing: `self` is what the call gives (`none` from a
        // failable `init?` that `return none`s).
        let init = crate::extensions::is_init(&f.name.name);
        let outer_init = std::mem::replace(&mut self.in_init, init);
        let failable = init && matches!(fn_ty.ret, Ty::Option(_));
        let outer_init_frame =
            std::mem::replace(&mut self.init_frame, init.then(|| (self.frames.len() - 1, failable)));
        if init {
            let self_ty = match &fn_ty.ret {
                Ty::Option(inner) => (**inner).clone(),
                other => other.clone(),
            };
            let class = matches!(&self_ty, Ty::Adt(def, _) if self.out.defs[*def].class.is_some());
            let kind = if class { LocalKind::Let } else { LocalKind::Var };
            self.declare(&Ident { name: "self".into(), span: f.name.span }, self_ty, kind);
            self.frames.last_mut().expect("a frame").ret = Ty::Unit;
        }
        // A generic view's member also sees the view's own bounds (its witnesses are props).
        let mut bounds: Vec<(String, Bound)> =
            if f.generics.is_empty() { self.bounds_in_scope.clone() } else { Vec::new() };
        bounds.extend(fn_ty.bounds.iter().filter_map(|(param, protocol)| match param {
            Ty::Param(_, name) => Some((name.to_string(), Bound::of(protocol))),
            _ => None,
        }));
        let outer_bounds = std::mem::replace(&mut self.bounds_in_scope, bounds);
        let mut shapes: Vec<(String, Ty)> =
            if f.generics.is_empty() { self.shapes_in_scope.clone() } else { Vec::new() };
        shapes.extend(fn_ty.shapes.iter().filter_map(|(param, shape)| match param {
            Ty::Param(_, name) => Some((name.to_string(), shape.clone())),
            _ => None,
        }));
        let outer_shapes = std::mem::replace(&mut self.shapes_in_scope, shapes);
        let mut params = Vec::new();
        for (index, (param, ty)) in f.params.iter().zip(&fn_ty.params).enumerate() {
            if let Some(default) = &param.default {
                self.expr(default, Some(&ty.ty));
            }
            if param.rest {
                self.rest_param(param, ty, index + 1 == f.params.len());
            }
            let local_ty = if ty.rest { Ty::List(Box::new(ty.ty.clone())) } else { ty.ty.clone() };
            // An `inout` parameter is the function's `var`, written back when it returns.
            if param.inout {
                params.push(self.declare(&param.name, local_ty, LocalKind::Var));
                self.capturable.insert(param.name.span);
                if f.is_async {
                    self.report(
                        Diagnostic::error(
                            "B0406",
                            param.name.span,
                            format!("`{}` is `inout`, and an `async` function takes none", param.name.name),
                        )
                        .label("`inout` in an `async` function")
                        .help("return the new value instead, and assign it where it is called")
                        .spec("5-values-functions-and-closures"),
                    );
                }
            } else {
                params.push(self.declare(&param.name, local_ty, LocalKind::Param));
            }
        }
        self.out.fn_params.insert(f.span, params);
        let ret = if init { Ty::Unit } else { fn_ty.ret.clone() };
        let hook = is_hook_name(&f.name.name).then_some(self.scopes.len() + 1);
        let outer_hook = std::mem::replace(&mut self.hook_body, hook);
        let frame = is_hook_name(&f.name.name).then_some(self.frames.len() - 1);
        let outer_frame = std::mem::replace(&mut self.hook_frame, frame);
        self.block(&f.body, Some(&ret));
        // `func badge() -> ReactElement { Text("x") }`: the view it returns is that element.
        if is_element(&self.resolve(&ret)) {
            self.element_body(&f.body.stmts);
        }
        if init {
            self.init_flow(f, &fn_ty.ret, failable);
        }
        self.init_frame = outer_init_frame;
        self.hook_body = outer_hook;
        self.hook_frame = outer_frame;
        self.frames.pop();
        self.pop();
        self.bounds_in_scope = outer_bounds;
        self.shapes_in_scope = outer_shapes;
        self.in_init = outer_init;
        self.member_fn = outer_member;
        self.unfix(fixed);
        self.generics = outer_generics;
        let _ = member;
        signature
    }

    /// `equal(old, new) { … }`: `memo`'s comparator. It reads only its two props
    /// records (as passed: a prop with a default may be absent) and module names.
    fn equal_member(&mut self, v: &ViewDecl, e: &EqualDecl) {
        let first = v.members.iter().find_map(|m| if let Member::Equal(e) = m { Some(e.span) } else { None });
        if first != Some(e.span) {
            self.report(
                Diagnostic::error("B0435", e.keyword, "a view has one `equal`")
                    .label("a second comparator")
                    .help("join the conditions with `&&` in one `equal(old, new) { … }`")
                    .spec("71-a-view"),
            );
        }
        if v.kind != ViewKind::View || v.params.as_ref().is_none_or(Vec::is_empty) {
            self.report(
                Diagnostic::error("B0435", e.keyword, "`equal` compares a view's props, and this has none")
                    .label("not a view with props")
                    .help("a screen or layout is not memoised on props; a view without props never re-renders for them")
                    .spec("71-a-view"),
            );
        }
        let fields = self
            .view_params(v)
            .into_iter()
            .map(|p| {
                let ty = match (p.optional, self.resolve(&p.ty)) {
                    (true, Ty::Option(_)) | (false, _) => p.ty,
                    (true, other) => Ty::Option(Box::new(other)),
                };
                let default = if p.optional { FieldDefault::Undefined } else { FieldDefault::None };
                FieldDef {
                    name: p.name.unwrap_or_default(),
                    ty,
                    default,
                    mutable: true,
                    null: false,
                    nullable: false,
                    rest: false,
                }
            })
            .collect();
        let props = self.record_type(fields);
        // Only module names: the comparator runs outside any render.
        let inner = self.scopes.split_off(1);
        self.push();
        self.frames.push(Frame {
            ret: Ty::Bool,
            is_async: false,
            closure: false,
            written: HashSet::default(),
            task: false,
            render: false,
            spawn: false,
            cleanup: false,
            throws: false,
            raises: None,
            handled: 0,
            main: true,
        });
        self.declare(&e.old, props.clone(), LocalKind::Param);
        self.declare(&e.new, props, LocalKind::Param);
        self.block(&e.body, Some(&Ty::Bool));
        self.frames.pop();
        self.pop();
        self.scopes.extend(inner);
    }

    /// `effect { … }`: synchronous work after a render, which writes states as a
    /// handler does; a `defer` at its top is its cleanup.
    fn effect(&mut self, e: &EffectDecl) {
        if let Some(id) = &e.id {
            self.expr(id, None);
        }
        self.push();
        self.frames.push(Frame {
            ret: Ty::Unit,
            is_async: false,
            closure: false,
            written: HashSet::default(),
            task: false,
            render: false,
            spawn: false,
            cleanup: false,
            throws: false,
            raises: None,
            handled: 0,
            main: true,
        });
        for stmt in &e.body.stmts {
            if let StmtKind::Defer(block) = &stmt.kind {
                self.block(block, Some(&Ty::Unit));
                self.frames.last_mut().expect("the effect").cleanup = true;
            } else {
                self.stmt(stmt);
            }
        }
        self.frames.pop();
        self.pop();
    }

    /// `..name: [T]`: a list type, last, without a default.
    fn rest_param(&mut self, param: &Param, ty: &ParamTy, last: bool) {
        let problem = if !ty.rest {
            Some(("a rest parameter's type is a list", "write `[T]`"))
        } else if !last {
            Some(("a rest parameter comes last", "move it to the end"))
        } else if param.default.is_some() {
            Some((
                "a rest parameter has no default",
                "remove the default: it is `[]` when no argument is given",
            ))
        } else {
            None
        };
        if let Some((message, help)) = problem {
            self.report(
                Diagnostic::error("B0207", param.span, message)
                    .label("not a rest parameter")
                    .help(help)
                    .spec("5-values-functions-and-closures"),
            );
        }
    }

    /// Each forwarding view's handle (`@Forwarded let ref: ViewRef<T>?`): `T`'s, once `T` (a view
    /// of the file, in any order, or a forwarding one itself) has its own.
    fn forwarded_handles(&mut self, file: &File) {
        let mut pending: Vec<(String, TypeExpr)> = Vec::new();
        for item in &file.items {
            let ItemKind::View(v) = &item.kind else { continue };
            if v.kind != ViewKind::View || self.out.view_handles.contains_key(&v.name.name) {
                continue;
            }
            let has_funcs = v.surface.as_deref().is_some_and(|surface| {
                surface.members.iter().any(|m| {
                    m.visibility == Visibility::Public
                        && !m.modifiers.is_static
                        && matches!(&m.kind, TypeMemberKind::Func(f) if f.name.name != "init")
                })
            });
            if let (Some(first), false) = (forwarded_refs(v).first(), has_funcs)
                && let Some(TypeExpr { kind: TypeKind::Optional(target), .. }) = &first.ty
            {
                pending.push((v.name.name.clone(), (**target).clone()));
            }
        }
        // A target that is a forwarding view waits for it; a cycle resolves as it stands.
        while !pending.is_empty() {
            let waiting: HashSet<String> = pending.iter().map(|(name, _)| name.clone()).collect();
            let head = |t: &TypeExpr| match &t.kind {
                TypeKind::Named { name, .. } => Some(name.name.clone()),
                _ => None,
            };
            let (ready, wait): (Vec<_>, Vec<_>) = pending
                .iter()
                .cloned()
                .partition(|(_, target)| head(target).is_none_or(|h| !waiting.contains(&h)));
            let ready = if ready.is_empty() { wait.clone() } else { ready };
            for (name, target) in &ready {
                let ty = self.resolve_type(target);
                self.out.view_handles.insert(name.clone(), ty);
            }
            pending.retain(|(name, _)| !ready.iter().any(|(done, _)| done == name));
        }
    }

    /// A view's handle, when it has `public func`s (`struct Field: View { public func focus() }`):
    /// a record of those functions, named in TS by its fields (`{ readonly focus: () => void }`),
    /// what a parent's `ViewRef<Field>` holds and calls (`field?.focus()`).
    fn declare_handle(&mut self, v: &ViewDecl) {
        let Some(surface) = v.surface.as_deref() else { return };
        if v.kind != ViewKind::View {
            return;
        }
        let mut fields = Vec::new();
        for member in &surface.members {
            if member.visibility != Visibility::Public || member.modifiers.is_static {
                continue;
            }
            let TypeMemberKind::Func(f) = &member.kind else { continue };
            // A view's own `init` makes it; it is no function a caller's ref can reach.
            if f.name.name == "init" {
                continue;
            }
            let ty = self.fn_signature(f);
            fields.push(FieldDef {
                name: f.name.name.clone(),
                ty,
                default: FieldDefault::None,
                mutable: false,
                null: false,
                nullable: false,
                rest: false,
            });
        }
        // `@Forwarded let ref: ViewRef<T>?`: the handle is `T`'s, resolved once every view of
        // the file has its own (`forwarded_handles`).
        let forwarded = forwarded_refs(v);
        if let Some(first) = forwarded.first() {
            for extra in &forwarded[1..] {
                self.report(
                    Diagnostic::error("B0101", extra.attr_span, "a view forwards one ref")
                        .label("a second `@Forwarded`")
                        .with_label(first.attr_span, "the ref it forwards")
                        .help("keep one `@Forwarded let`: a caller's `.ref(r)` fills one")
                        .spec("73-reactivity-compile-time"),
                );
            }
            if !fields.is_empty() {
                self.report(
                    Diagnostic::error(
                        "B0101",
                        first.attr_span,
                        format!("`{}` forwards its ref and has `public func`s", v.name.name),
                    )
                    .label("its handle would be the forwarded view's")
                    .help("a view's handle is its `public func`s or a forwarded ref: make the functions internal, or drop `@Forwarded`")
                    .spec("73-reactivity-compile-time"),
                );
            }
            return;
        }
        if fields.is_empty() {
            return;
        }
        let id = self.out.defs.len();
        self.out.defs.push(Def {
            name: format!("{}Handle", v.name.name),
            generics: Vec::new(),
            kind: DefKind::Struct(fields),
            origin: Origin::Record,
            class: None,
            tagged: None,
            own_init: false,
            hashable: false,
            error: false,
            js_tag: None,
        });
        self.out.view_handles.insert(v.name.name.clone(), Ty::Adt(id, Vec::new()));
    }

    /// A view's type: a function of its props, generic over its type parameters
    /// (`struct ProfileGridList<T: ProfileGridEntry>: View`), whose protocol bounds take a
    /// witness (passed as a prop) and whose shapes take none.
    fn view_type(&mut self, v: &ViewDecl) -> Ty {
        let params = self.view_params(v);
        let outer =
            std::mem::replace(&mut self.generics, v.generics.iter().map(|g| g.name.clone()).collect());
        let bounded = self.bounds(&v.generics, &v.constraints);
        let witnesses: Vec<(String, u32, Bound)> = bounded
            .iter()
            .map(|(index, name, bound)| (witness_param(name, &bound.name()), *index, bound.clone()))
            .collect();
        if !witnesses.is_empty() {
            self.out.witness_params.insert(v.span, witnesses);
        }
        let bounds = bounded
            .into_iter()
            .map(|(index, name, bound)| (Ty::Param(index, name.as_str().into()), bound.name()))
            .collect();
        let shaped = self.shapes(&v.generics, &v.constraints);
        let shapes = shaped
            .iter()
            .map(|(index, shape)| {
                (Ty::Param(*index, v.generics[*index as usize].name.as_str().into()), shape.clone())
            })
            .collect();
        if !shaped.is_empty() {
            self.out.shapes.insert(v.span, shaped);
        }
        self.generics = outer;
        // A menu's actions (`.actions(…)`) or content (a `Menu`'s child) is that node, not a view.
        let node = match v.kind {
            ViewKind::MenuActions => "menuActions",
            ViewKind::MenuContent => "menuContent",
            // Applied with `.modifier(X(…))`, never drawn itself (B0421).
            ViewKind::Modifier => "viewModifier",
            _ => "view",
        };
        Ty::Fn(Rc::new(FnTy {
            params,
            ret: Ty::View(Some(node)),
            is_async: false,
            generics: v.generics.len() as u32,
            ts: false,
            options: false,
            throws: false,
            bounds,
            shapes,
            ret_null: false,
        }))
    }

    fn view_params(&mut self, v: &ViewDecl) -> Vec<ParamTy> {
        let outer =
            std::mem::replace(&mut self.generics, v.generics.iter().map(|g| g.name.clone()).collect());
        let out = self.view_params_in_scope(v);
        self.generics = outer;
        out
    }

    fn view_params_in_scope(&mut self, v: &ViewDecl) -> Vec<ParamTy> {
        let mut out = Vec::new();
        for p in v.params.iter().flatten() {
            if p.spread {
                out.extend(self.spread_props(p).map(|(_, props)| props).unwrap_or_default());
                continue;
            }
            out.push(ParamTy {
                labelled: false,
                positional: false,
                name: Some(p.name.name.clone()),
                ty: self.resolve_type(&p.ty),
                optional: p.default.is_some(),
                rest: false,
                inout: false,
                null: false,
            });
        }
        out
    }

    /// `..Props`: the type, and each of its fields as a prop (one with a default, or a
    /// TS optional one, may be left out). `None` when it has no fields Bloom can read.
    fn spread_props(&mut self, p: &Param) -> Option<(Ty, Vec<ParamTy>)> {
        let ty = self.resolve_type(&p.ty);
        let Ty::Adt(def, targs) = self.resolve(&ty) else { return None };
        if !matches!(self.out.defs[def].kind, DefKind::Struct(_)) {
            return None;
        }
        let props = self.out.defs[def]
            .fields()
            .iter()
            .map(|f| ParamTy {
                labelled: false,
                positional: false,
                name: Some(f.name.clone()),
                ty: substitute(&f.ty, &targs),
                optional: f.default != FieldDefault::None,
                rest: false,
                inout: false,
                null: false,
            })
            .collect();
        Some((ty, props))
    }

    /// A route file's screen or layout is drawn by the router, with no props: its props are its
    /// URL's params (`app/p/[id].bloom`'s `let id: String`). A String is read as written (`""`
    /// when absent); an `Int`, `Double` or `Bool` has no value to stand for an absent or
    /// malformed one, so it is optional or has a default (B0708). Other props stay a caller's.
    fn route_params(&mut self, index: usize, v: &ViewDecl) {
        if !crate::routes::is_route_file(&self.path.to_string_lossy(), self.options) {
            return;
        }
        let Some(info) = self.out.views.get(&index).cloned() else { return };
        let mut props = info.props.iter();
        let mut spreads = info.spreads.iter();
        for param in v.params.as_deref().unwrap_or_default() {
            if param.spread {
                if let Some((_, range)) = spreads.next() {
                    props.nth(range.len().saturating_sub(1));
                }
                continue;
            }
            let Some(local) = props.next() else { break };
            if param.default.is_some() {
                continue;
            }
            let ty = self.resolve(&self.out.locals[*local].ty.clone());
            if matches!(ty, Ty::Int | Ty::Float | Ty::Bool) {
                self.report(
                    Diagnostic::error(
                        "B0708",
                        param.name.span,
                        format!("`{}` is read from the route's URL, which may not hold one", param.name.name),
                    )
                    .label("an absent or malformed param has no value here")
                    .help(format!(
                        "make it optional (`let {}: {}?`) or give it a default",
                        param.name.name,
                        self.show(&ty).trim_matches('`')
                    ))
                    .spec("71-a-view"),
                );
            }
        }
    }

    fn view_decl(&mut self, index: usize, v: &ViewDecl) {
        self.view = Some(index);
        // A generic view's type parameters, protocol bounds and shapes are in scope in it.
        let outer_generics =
            std::mem::replace(&mut self.generics, v.generics.iter().map(|g| g.name.clone()).collect());
        let bounds: Vec<(String, Bound)> = self
            .bounds(&v.generics, &v.constraints)
            .into_iter()
            .map(|(_, name, bound)| (name, bound))
            .collect();
        let outer_bounds = std::mem::replace(&mut self.bounds_in_scope, bounds);
        let shapes: Vec<(String, Ty)> = self
            .shapes(&v.generics, &v.constraints)
            .into_iter()
            .map(|(index, shape)| (v.generics[index as usize].name.clone(), shape))
            .collect();
        let outer_shapes = std::mem::replace(&mut self.shapes_in_scope, shapes);
        self.view_decl_in_scope(index, v);
        self.generics = outer_generics;
        self.bounds_in_scope = outer_bounds;
        self.shapes_in_scope = outer_shapes;
    }

    fn view_decl_in_scope(&mut self, index: usize, v: &ViewDecl) {
        self.handle_fns = v
            .surface
            .as_deref()
            .map(|surface| {
                surface
                    .members
                    .iter()
                    .filter(|m| m.visibility == Visibility::Public && !m.modifiers.is_static)
                    .filter_map(|m| match &m.kind {
                        TypeMemberKind::Func(f) => Some(f.name.name.clone()),
                        _ => None,
                    })
                    .collect()
            })
            .unwrap_or_default();
        self.push();
        self.frames.push(Frame {
            ret: Ty::View(None),
            is_async: false,
            closure: false,
            written: HashSet::default(),
            task: false,
            render: true,
            spawn: false,
            cleanup: false,
            throws: false,
            raises: None,
            handled: 0,
            main: true,
        });
        let mut info = ViewInfo::default();
        let mut params = self.view_params(v).into_iter();
        for param in v.params.iter().flatten() {
            if param.spread {
                match self.spread_props(param) {
                    Some((ty, props)) => {
                        let start = info.props.len();
                        for _ in &props {
                            let prop = params.next().expect("a spread prop");
                            let name =
                                Ident { name: prop.name.clone().unwrap_or_default(), span: param.name.span };
                            info.props.push(self.declare(&name, prop.ty, LocalKind::Prop));
                        }
                        if let Some(whole) = &param.whole {
                            let local = self.declare(whole, ty.clone(), LocalKind::Prop);
                            self.out.whole_props.insert(local);
                        }
                        info.spreads.push((ty, start..info.props.len()));
                    }
                    None => {
                        let ty = self.resolve_type(&param.ty);
                        let shown = self.show(&ty);
                        self.report(
                            Diagnostic::error(
                                "B0204",
                                param.span,
                                format!("cannot spread {shown} into props"),
                            )
                            .label("not a struct or an interface Bloom reads")
                            .help("spread a struct, a record type or a TS interface: `..PostProps`")
                            .spec("71-a-view"),
                        );
                    }
                }
                continue;
            }
            let ty = params.next().expect("a prop");
            if let Some(default) = &param.default {
                self.expr(default, Some(&ty.ty));
            }
            if param.rest {
                self.report(
                    Diagnostic::error("B0207", param.span, "a view takes props, not a rest parameter")
                        .label("a prop is passed by name")
                        .help("take a list: `items: [T]`")
                        .spec("5-values-functions-and-closures"),
                );
            }
            // `@Binding var isOn: Bool`: read and written as a `Bool`, `$isOn` the binding.
            let bound = v.surface.as_ref().is_some_and(|body| {
                body.members.iter().any(|m| {
                    m.modifiers.attrs.first().is_some_and(|a| a.name.name == "Binding")
                        && matches!(&m.kind, TypeMemberKind::Stored { name, .. } if name.name == param.name.name)
                })
            });
            let local = match (bound, self.resolve(&ty.ty)) {
                (true, Ty::Binding(inner)) => self.declare(&param.name, *inner, LocalKind::Bound),
                _ => self.declare(&param.name, ty.ty, LocalKind::Prop),
            };
            info.props.push(local);
        }
        for member in &v.members {
            let locals = match member {
                Member::State(state) => {
                    let declared = state.ty.as_ref().map(|t| self.resolve_type(t));
                    let ty = match (&state.attr, &state.value.kind) {
                        (StateAttr::Env, ExprKind::KeyPath { root: None, path, .. }) if path.len() == 1 => {
                            self.environment_key(state, &path[0], declared.clone())
                        }
                        _ => Ty::Unknown,
                    };
                    let ty = match state.attr {
                        _ if ty != Ty::Unknown || self.out.env_keys.contains_key(&state.span) => ty,
                        StateAttr::State => {
                            let saved = self.unique_id_state.replace(state.value.id);
                            let ty = self.expr(&state.value, declared.as_ref());
                            self.unique_id_state = saved;
                            ty
                        }
                        StateAttr::Namespace => Ty::Foreign(NAMESPACE_TY.into()),
                        StateAttr::Ref => self.expr(&state.value, declared.as_ref()),
                        // The caller's ref, `ViewRef<T>?`.
                        StateAttr::Forwarded => declared.unwrap_or(Ty::Unknown),
                        // A bloom-data store or an environment key: its value is the store's.
                        _ => {
                            self.boundary(&state.value, None);
                            declared.unwrap_or_else(|| Ty::Foreign("".into()))
                        }
                    };
                    let kind = match state.attr {
                        // `@State private var id = UniqueID()`: a stable identity, never set.
                        StateAttr::State if self.out.unique_ids.contains(&state.value.id) => LocalKind::Hook,
                        StateAttr::State => LocalKind::State,
                        StateAttr::Ref | StateAttr::Forwarded => LocalKind::Ref,
                        _ => LocalKind::Hook,
                    };
                    let local = self.declare(&state.name, ty, kind);
                    if state.attr == StateAttr::Forwarded {
                        self.out.forwarded_refs.insert(local);
                    }
                    vec![local]
                }
                Member::Let(stmt) => {
                    self.hook_allowed = true;
                    self.was_hook = false;
                    let declared = stmt.ty.as_ref().map(|t| self.resolve_type(t));
                    let ty = self.expr(&stmt.value, declared.as_ref());
                    self.hook_allowed = false;
                    let kind = if self.was_hook { LocalKind::Hook } else { LocalKind::Derived };
                    if self.was_hook {
                        self.out.hook_lets.insert(stmt.span);
                    }
                    if let PatternKind::Bind(name) = &stmt.pattern.kind {
                        self.member_beside_prop(name);
                    }
                    let locals = self.bind_irrefutable(&stmt.pattern, &ty, kind);
                    // `let path = usePathname()`: the member keeps the TS value's claim.
                    if let ([local], PatternKind::Bind(_)) = (locals.as_slice(), &stmt.pattern.kind)
                        && self.ts_claimed(&stmt.value, &ty)
                    {
                        self.ts_claimed_locals.insert(*local);
                        if self.is_claim_only(&stmt.value) {
                            self.out.claim_only.insert(*local);
                        }
                    }
                    locals
                }
                Member::Fn(f) => {
                    let ty = self.fn_signature(f);
                    // A generic member's constraints take witnesses, as a module function's do
                    // (`func pick<T: Equatable>(…)` reads `$w_T_Equatable`, its caller passes it).
                    self.record_witness_params(f, &ty);
                    let live = live_view_signature(&ty);
                    let local = self.declare(&f.name, ty, LocalKind::Handler);
                    if live {
                        self.out.live_view_fns.insert(local);
                    }
                    self.fn_body(f, true, true);
                    vec![local]
                }
                Member::Effect(e) => {
                    self.effect(e);
                    Vec::new()
                }
                Member::Equal(e) => {
                    self.equal_member(v, e);
                    Vec::new()
                }
            };
            info.members.push(locals);
        }
        self.out.views.insert(index, info);
        match v.kind {
            // The tag → action table a chosen row runs (`MenuActionTable`).
            ViewKind::MenuActions => {
                let action = Ty::Fn(Rc::new(FnTy {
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
                }));
                self.block(&v.body, Some(&Ty::Map(Box::new(action))));
            }
            // A menu's rows: builder lines, as a container's children.
            ViewKind::MenuContent => {
                self.push();
                self.builder(&v.body.stmts);
                self.pop();
            }
            // A modifier's body: the view it wraps (`content`) in scope.
            ViewKind::Modifier => {
                self.push();
                if let Some(content) = &v.content {
                    self.declare(content, Ty::View(None), LocalKind::Let);
                }
                self.body(&v.body);
                self.pop();
            }
            _ => self.body(&v.body),
        }
        self.frames.pop();
        self.pop();
        self.view = None;
    }

    /// A view's `body { … }`: one view, whose root chain may carry `.task`.
    fn body(&mut self, block: &Block) {
        let site = self.modifier_site.replace(self.out.locals.len());
        self.body_in_site(block);
        self.modifier_site = site;
    }

    fn body_in_site(&mut self, block: &Block) {
        self.push();
        let mut views = 0;
        let mut loops = None;
        for stmt in &block.stmts {
            match &stmt.kind {
                StmtKind::Let(_) => self.stmt(stmt),
                StmtKind::For(_) => {
                    loops.get_or_insert(stmt.span);
                    self.builder_line(stmt);
                }
                StmtKind::Expr(expr) => {
                    views += 1;
                    if views == 2 {
                        self.report(
                            Diagnostic::error("B0504", expr.span, "a body is one view")
                                .label("a second view in the body")
                                .help("put the views in one container: `VStack { … }` or `Group { … }`")
                                .spec("71-a-view"),
                        );
                    }
                    self.task_allowed = true;
                    self.child(expr);
                    self.task_allowed = false;
                }
                _ => self.builder_line(stmt),
            }
        }
        if views == 0 {
            // A `for` draws its rows into a container; a body has no fragment form, so a body
            // that is only one needs the container (`Group` has no box of its own).
            let diagnostic = match loops {
                Some(span) => Diagnostic::error("B0504", span, "a `for` alone is not a body")
                    .label("its rows have no container")
                    .help("put the loop in a container: `Group { for … { … } }` (it draws no box of its own, and nothing when the list is empty), or a `VStack`"),
                None => Diagnostic::error("B0504", block.span, "this body draws nothing")
                    .label("no view here")
                    .help("write the view the body draws: `body { Text(\"…\") }`"),
            };
            self.report(diagnostic.spec("71-a-view"));
        }
        self.pop();
    }

    // ---- imports --------------------------------------------------------

    fn import(&mut self, import: &Import) {
        // `import Bloom`, `import Mention.Posts`: modules by name, resolved by the module graph
        // (crates/lang/src/modules.rs); `Bloom` is the implicit core.
        if matches!(import.kind, ImportKind::Module(_)) {
            return;
        }
        let specifier = match import.source.as_str() {
            "bloom/router" => "@oxy.so/bloom-language/router",
            "bloom/motion" => "@oxy.so/bloom-language",
            other => other,
        };
        // As TS would import it, for a `Foreign<"…">` that names what it brings.
        if let ImportKind::Named(specs) = &import.kind {
            let relative = specifier.starts_with("./") || specifier.starts_with("../");
            let dir = self.path.parent().unwrap_or(Path::new("."));
            let source = if relative
                && Path::new(specifier).extension().is_none()
                && dir.join(format!("{specifier}.bloom")).is_file()
            {
                format!("{specifier}.bloom")
            } else {
                specifier.to_string()
            };
            let names: Vec<String> = specs
                .iter()
                .map(|s| match &s.alias {
                    Some(alias) => format!("{} as {}", s.name.name, alias.name),
                    None => s.name.name.clone(),
                })
                .collect();
            self.foreign_imports.push(format!("import type {{ {} }} from {source:?};", names.join(", ")));
            self.foreign_names.extend(specs.iter().map(|s| s.local().name.clone()));
        }
        if specifier.ends_with(".bloom") {
            // Relative to this file, or through the `paths` map (`@/rows/row.bloom`).
            let path = ts::resolve(&self.path, specifier, self.options)
                .unwrap_or_else(|| self.path.parent().unwrap_or(Path::new(".")).join(specifier));
            self.import_bloom(import, &path);
            return;
        }
        // `import { Row } from "./Row"`: a `.bloom` module when one is there, never both.
        let relative = specifier.starts_with("./") || specifier.starts_with("../");
        // `./X` for a build of one platform (`Options::platform`, an editor's chosen one): its own
        // file first (`X.android.bloom`), then the native one off the web, then the default `X.bloom`, as
        // `modules::for_platform` picks a build's files.
        if relative
            && Path::new(specifier).extension().is_none()
            && let Some(platform) = self.options.platform
        {
            let own = match platform {
                crate::conditions::Platform::Web => "web",
                crate::conditions::Platform::Android => "android",
                crate::conditions::Platform::Ios => "ios",
            };
            let dir = self.path.parent().unwrap_or(Path::new("."));
            let native = (platform != crate::conditions::Platform::Web)
                .then(|| dir.join(format!("{specifier}.native.bloom")));
            let chosen = [Some(dir.join(format!("{specifier}.{own}.bloom"))), native]
                .into_iter()
                .flatten()
                .find(|p| p.is_file());
            if let Some(path) = chosen {
                self.import_bloom(import, &path);
                return;
            }
        }
        if relative && Path::new(specifier).extension().is_none() {
            let with_extension = format!("{specifier}.bloom");
            if self.path.parent().unwrap_or(Path::new(".")).join(&with_extension).is_file() {
                if let Some(ts_path) = ts::resolve(&self.path, specifier, self.options) {
                    self.report(
                        Diagnostic::error("B0610", import.source_span, format!("\"{specifier}\" is both a .bloom module and a TS module"))
                            .label(format!("also `{}`", ts_path.file_name().map_or(String::new(), |n| n.to_string_lossy().into_owned())))
                            .help(format!("remove one of them, or import the one you mean with its extension: \"{with_extension}\""))
                            .spec("10-modules-and-interop"),
                    );
                    return;
                }
                let path = self.path.parent().unwrap_or(Path::new(".")).join(&with_extension);
                self.import_bloom(import, &path);
                return;
            }
            // `./X` with only platform files (`X.native.bloom`, `X.web.bloom`): Metro picks
            // one per platform; the first is checked against.
            let dir = self.path.parent().unwrap_or(Path::new("."));
            if let Some(path) = crate::modules::PLATFORMS
                .iter()
                .map(|p| dir.join(format!("{specifier}.{p}.bloom")))
                .find(|p| p.is_file())
            {
                self.import_bloom(import, &path);
                return;
            }
        }
        if specifier == "js" {
            // `import { encodeURIComponent, Math } from "js"`: JS's globals, named before use.
            // TypeScript types them (lib.es and lib.dom) where they cross.
            if let ImportKind::Named(specs) = &import.kind {
                for spec in specs {
                    let local = spec.local().clone();
                    let value = Ty::Foreign(format!("typeof globalThis.{}", spec.name.name).into());
                    let id = self.declare_unique(&local, value, LocalKind::Import { hook: false });
                    self.js_globals.insert(id);
                    // A JS class is constructed by a call: `Date(x)` is `new Date(x)`.
                    if JS_CLASSES.contains(&spec.name.name.as_str()) {
                        self.out.constructors.insert(id);
                    }
                }
            }
            return;
        }
        let resolved = ts::resolve(&self.path, specifier, self.options);
        // `@/components/AccountBadge` through the `paths` map, with a `.bloom` module there and no
        // TS module but its declarations (`X.d.bloom.ts`): the module, read as any `.bloom` import
        // is, so a check and a build read one signature (lang-mention-22).
        if !relative
            && Path::new(specifier).extension().is_none()
            && resolved.as_deref().is_none_or(|p| p.to_string_lossy().ends_with(".d.bloom.ts"))
            && let Some(module) = ts::resolve(&self.path, &format!("{specifier}.bloom"), self.options)
            && module.is_file()
        {
            self.import_bloom(import, &module);
            return;
        }
        let file = resolved.as_deref().and_then(ts::read);
        if let Some(path) = resolved {
            self.out.dependencies.insert(path);
        }
        if self.options.paths.is_empty() && !relative {
            let root = self
                .options
                .root
                .clone()
                .unwrap_or_else(|| self.path.parent().unwrap_or(Path::new(".")).to_path_buf());
            let config = root.join("tsconfig.json");
            if config.is_file() {
                self.out.dependencies.insert(config);
            }
        }
        // An import the compiler wrote (an icon BloomUI names) is the platform's to resolve, and so is
        // an `extern native` module's bridge, which the build writes (or a library build stubs): its
        // names are typed by the `extern native` block itself.
        let native_bridge = matches!(import.kind, ImportKind::Namespace(_))
            && import.source.strip_prefix("./Native").is_some_and(|rest| rest.ends_with("Bridge"));
        // So is a `@worker extern module`'s `bloom-worker:<path>`, which each web build makes: its one name, `call`, is typed by the
        // block's functions.
        let worker_module = import.source.starts_with(crate::dom_runtime::WORKER_PREFIX);
        if file.is_none()
            && !native_bridge
            && !worker_module
            && !crate::codable::is_synthetic(import.source_span)
        {
            self.out.diagnostics.push(
                Diagnostic::warning(
                    "B0602",
                    import.source_span,
                    format!("cannot find TS declarations for \"{}\"", import.source),
                )
                .label("its names are `Foreign`: annotate them before Bloom logic uses them")
                .help("check the path, the `paths` map or that the package is installed")
                .spec("47-the-foreign-boundary"),
            );
        }
        match &import.kind {
            ImportKind::Module(_) => {}
            ImportKind::Namespace(name) => {
                if let Some(file) = &file {
                    self.ts_namespaces.insert(name.name.clone(), file.clone());
                }
                self.declare_unique(
                    name,
                    Ty::Foreign(format!("typeof {}", name.name).into()),
                    LocalKind::Import { hook: false },
                );
            }
            ImportKind::Named(specs) => {
                for spec in specs {
                    let local = spec.local().clone();
                    let mapped = match &file {
                        Some(file) => {
                            let mut mapper = ts::Mapper {
                                defs: &mut self.out.defs,
                                options: self.options,
                                named: &mut self.ts_named,
                                reads: &mut self.out.dependencies,
                                module: Some((file.path.clone(), specifier.to_string())),
                                from: Some(&self.path),
                            };
                            let mapped = mapper.export(file, &spec.name.name, &local.name, 0);
                            if mapped.is_none()
                                && let Some((path, name)) =
                                    ts::bloom_export(file, &spec.name.name, self.options, 0)
                            {
                                // A TS module that re-exports a `.bloom` module's item.
                                let exported = Ident { name, span: spec.name.span };
                                self.bloom_names(
                                    &path,
                                    &import.source,
                                    import.source_span,
                                    &[(exported, local, spec.span)],
                                );
                                continue;
                            }
                            if mapped.is_none() {
                                let exports: Vec<&str> = file.exports.keys().map(String::as_str).collect();
                                let help = closest(&spec.name.name, exports.iter().copied())
                                    .map(|near| format!("did you mean `{near}`?"));
                                self.report(
                                    Diagnostic::error(
                                        "B0603",
                                        spec.name.span,
                                        format!("\"{}\" has no export `{}`", import.source, spec.name.name),
                                    )
                                    .label("not exported there")
                                    .maybe_help(help)
                                    .help("import a name the module exports, or export it there (`public`)")
                                    .spec("10-modules-and-interop"),
                                );
                            }
                            mapped.unwrap_or_default()
                        }
                        None => ts::Mapped {
                            value: Some(Ty::Foreign(format!("typeof {}", local.name).into())),
                            ty: None,
                            component: None,
                            class: false,
                        },
                    };
                    if mapped.class
                        && let Some(Ty::Foreign(text)) = &mapped.ty
                    {
                        self.error_classes.insert(text.to_string(), local.name.clone());
                    }
                    if mapped.value.is_none() && mapped.component.is_none() && mapped.ty.is_some() {
                        self.out.type_only_imports.insert(spec.span);
                    }
                    if let Some(ty) = mapped.ty {
                        // `type NameComponent = React.ComponentType<NameProps>`: a value of it is a
                        // component, drawn where it is called (`$jsx`), never called.
                        if let Some(file) = &file
                            && let Some(ts::TsDecl::Alias { ty: ts::TsType::Ref(target, _), .. }) =
                                file.decls.get(&spec.name.name)
                            && ts::is_component_type(target)
                            && let Ty::Foreign(text) = &ty
                        {
                            self.component_aliases.insert(text.to_string());
                        }
                        self.type_names.insert(local.name.clone(), TypeName::Ty(ty));
                        self.out.type_imports.push(local.name.clone());
                    }
                    if spec.type_only {
                        continue;
                    }
                    let hook = is_hook_name(&local.name);
                    if let Some(props) = mapped.component {
                        self.declare_unique(&local, Ty::View(Some("embed")), LocalKind::Component { props });
                    } else if let Some(value) = mapped.value {
                        self.declare_unique(&local, value, LocalKind::Import { hook });
                    }
                }
            }
        }
    }

    /// `import lazy { X } from "./X"`: each name a view (a `.bloom` view or screen, or a TS
    /// component), drawn in a `Deferred` or `preload`ed (B0611).
    fn lazy_import(&mut self, import: &Import) {
        let ImportKind::Named(specs) = &import.kind else {
            self.report(
                Diagnostic::error("B0611", import.span, "`import lazy` names the views it loads")
                    .label("not a list of names")
                    .help("name them: `import lazy { ComposeScreen } from \"./ComposeScreen\"`")
                    .spec("10-modules-and-interop"),
            );
            return;
        };
        for spec in specs {
            let local = spec.local();
            let found = if spec.type_only { None } else { self.lookup(&local.name) };
            let view = found.filter(|l| {
                let info = &self.out.locals[*l];
                match &info.kind {
                    LocalKind::View | LocalKind::Component { .. } => true,
                    // An UpperCamel TS value Bloom could not type is a component where it is drawn.
                    LocalKind::Import { hook: false } => {
                        matches!(info.ty, Ty::Foreign(_))
                            && local.name.starts_with(|c: char| c.is_ascii_uppercase())
                    }
                    _ => false,
                }
            });
            match view {
                Some(l) => {
                    self.out.lazy_views.insert(l);
                }
                // Not there: the import reported it already.
                None if found.is_none()
                    && !spec.type_only
                    && !self.type_names.contains_key(local.name.as_str()) => {}
                None => self.report(
                    Diagnostic::error(
                        "B0611",
                        spec.span,
                        format!("`{}` is not a view: only a view loads lazily", local.name),
                    )
                    .label("`import lazy` names views")
                    .help(format!(
                        "import it as usual: `import {{ {} }} from \"{}\"`",
                        spec.name.name, import.source
                    ))
                    .spec("10-modules-and-interop"),
                ),
            }
        }
    }

    fn import_bloom(&mut self, import: &Import, path: &Path) {
        let ImportKind::Named(specs) = &import.kind else {
            self.report(
                Diagnostic::error("B0603", import.span, "a .bloom module is imported by name")
                    .label("`* as` is for TS modules")
                    .help("import the names: `import { Row } from \"./Row.bloom\"`")
                    .spec("10-modules-and-interop"),
            );
            return;
        };
        let names: Vec<(Ident, Ident, Span)> =
            specs.iter().map(|spec| (spec.name.clone(), spec.local().clone(), spec.span)).collect();
        self.bloom_names(path, &import.source, import.source_span, &names);
    }

    /// Declares `names` (exported name, local name, the import spec's span) of
    /// the `.bloom` module at `path`, imported as `specifier`.
    fn bloom_names(&mut self, path: &Path, specifier: &str, at: Span, names: &[(Ident, Ident, Span)]) {
        let Some(module) = signatures(path, specifier, self.options) else {
            self.report(
                Diagnostic::error("B0602", at, format!("cannot read \"{specifier}\""))
                    .label("no such .bloom file")
                    .help("check the path: it is relative to this file, or mapped by `paths`")
                    .spec("10-modules-and-interop"),
            );
            return;
        };
        // Its types are numbered from 0 there. Each is one already here when it is the same
        // declaration (read through another import, or this file's own read back through an
        // import cycle), else it is added: so a type is one def however many imports bring it,
        // and the defs a module carries grow with its types, not with its import graph.
        let map = self.import_defs(&module.defs);
        for (index, def) in module.defs.iter().enumerate() {
            // The module's own types are imported from here, by this import's specifier (what
            // it read through its own imports is named relative to it).
            if matches!(&def.origin, Origin::Bloom { specifier: own } if own == specifier)
                && matches!(self.out.defs[map[index]].origin, Origin::Bloom { .. })
            {
                self.out.defs[map[index]].origin = def.origin.clone();
            }
        }
        self.out.transparent.extend(module.transparent.iter().map(|d| map[*d]));
        // Only onto the same declaration: a merged same-named type with other cases (a private
        // enum another file declares) keeps its own order, or none.
        for d in &module.comparable {
            let names = |def: &Def| def.variants().iter().map(|v| v.name.clone()).collect::<Vec<_>>();
            if names(&self.out.defs[map[*d]]) == names(&module.defs[*d]) {
                self.comparable.insert(map[*d]);
            }
        }
        for (file, _) in &module.files {
            if !self.out.dependencies.contains(file) {
                self.out.dependencies.insert(file.clone());
            }
        }
        // A type's members read through it (`post.label`, `Badge.text()`) are called by their lowered names, whichever import names them.
        self.out.model_fns.extend(module.model_fns.iter().filter(|n| n.contains('$')).cloned());
        // A type's deprecated stored properties (`PushToken$get$value`) come with the type.
        for (key, availability) in &module.available {
            if let Some((owner, member, false)) = crate::extensions::demangle(key)
                && member.starts_with("get$")
                && module.types.contains_key(owner)
                && names.iter().any(|(name, _, _)| name.name == owner)
            {
                self.available.insert(key.clone(), availability.clone());
            }
        }
        for (name, local, spec_span) in names {
            if let Some(availability) = module.available.get(&name.name) {
                self.available.insert(local.name.clone(), availability.clone());
            }
            if let Some(def) = module.types.get(&name.name) {
                self.type_names.insert(local.name.clone(), TypeName::Def(map[*def]));
                self.out.type_imports.push(local.name.clone());
                self.out.type_only_imports.insert(*spec_span);
                continue;
            }
            if let Some((ty, n)) = module.aliases.get(&name.name) {
                let ty = remap(ty, &map);
                if module.named_aliases.contains(&name.name) {
                    self.note_foreign_alias(&local.name, &ty, *n, true);
                }
                self.type_names.insert(local.name.clone(), TypeName::Alias(ty, *n));
                self.out.type_imports.push(local.name.clone());
                self.out.type_only_imports.insert(*spec_span);
                continue;
            }
            match module.values.get(&name.name) {
                Some((ty, kind)) => {
                    // An imported `struct X: ViewModifier` is applied with `.modifier(X(…))` here too.
                    if let Some(&stateful) = module.modifiers.get(&name.name) {
                        self.modifier_decls.insert(local.name.clone(), stateful);
                    }
                    if module.screens.contains(&name.name) {
                        self.out.imported_screens.insert(local.name.clone());
                    }
                    let id = self.declare_unique(local, remap(ty, &map), kind.clone());
                    if module.live_fns.contains(&name.name) {
                        self.out.live_view_fns.insert(id);
                    }
                    if module.model_fns.contains(&name.name) {
                        self.out.model_fns.insert(local.name.clone());
                    }
                    if let Some(handle) = module.handles.get(&name.name) {
                        self.out.view_handles.insert(local.name.clone(), remap(handle, &map));
                    }
                    // An `EnvironmentKey` of that module: its value's type, for `@Environment(\.key)`.
                    if let Some(value) = module.key_values.get(&name.name) {
                        self.key_values.insert(id, remap(value, &map));
                    }
                }
                None => {
                    self.report(
                        Diagnostic::error(
                            "B0603",
                            name.span,
                            format!("\"{specifier}\" has no `pub` item `{}`", name.name),
                        )
                        .label("not exported there")
                        .help("mark it `pub` in its module")
                        .spec("10-modules-and-interop"),
                    );
                }
            }
        }
    }

    /// `@Valid` is on a field of a `Validatable` type (B0839), and a field of one has it (B0838, a
    /// warning: its constraints would never run, and a decode would report it as one opaque issue).
    fn validatable_rules(&mut self, item: &Item) {
        let ItemKind::Struct(s) = &item.kind else { return };
        let Some(surface) = &s.surface else { return };
        if !crate::validate::conforms(&surface.conformances) {
            return;
        }
        for field in &s.fields {
            let Some(member) = surface.members.iter().find(
                |m| matches!(&m.kind, TypeMemberKind::Stored { name, .. } if name.name == field.name.name),
            ) else {
                continue;
            };
            let valid = member.modifiers.attrs.iter().find(|a| a.name.name == "Valid");
            // What `@Valid` reads: the type itself, through `?`, `[T]` and `[String: T]`.
            let mut inner = &field.ty;
            while let TypeKind::Optional(e) | TypeKind::List(e) | TypeKind::Map(_, e) = &inner.kind {
                inner = e;
            }
            let TypeKind::Named { name, args, .. } = &inner.kind else { continue };
            if !args.is_empty() || crate::validate::is_plain_value(&name.name) {
                continue;
            }
            let ty = self.resolve_type(inner);
            if matches!(self.resolve(&ty), Ty::Unknown) {
                continue;
            }
            match (valid, self.conforms(&ty, "Validatable")) {
                (Some(attr), false) => self.report(
                    Diagnostic::error(
                        "B0839",
                        attr.span,
                        format!("`@Valid` checks a `Validatable` type; `{}` is not one", name.name),
                    )
                    .label("nothing to check")
                    .help(format!("declare `{}: Validatable`, or remove `@Valid`", name.name))
                    .spec("44-structs"),
                ),
                (None, true) => self.report(
                    Diagnostic::warning(
                        "B0838",
                        field.name.span,
                        format!(
                            "`{}` holds a `Validatable` `{}` and nothing checks it",
                            field.name.name, name.name
                        ),
                    )
                    .label("its constraints do not run")
                    .help(format!("write `@Valid` on `{}`", field.name.name))
                    .spec("44-structs"),
                ),
                _ => {}
            }
        }
    }

    /// `@Transparent`: on a struct with exactly one stored field, a `let` (B0106).
    /// `@unknownCase(other)`: on a `Codable` enum of `String` raw values, naming one of its cases
    /// with no payload, whose raw value is no other case's (B0833).
    fn unknown_case_rules(&mut self, item: &Item) {
        let Some(attr) = item.modifiers.attrs.iter().find(|a| a.name.name == "unknownCase") else { return };
        let fail = |this: &mut Self, span: Span, message: String, label: &str| {
            this.report(
                Diagnostic::error("B0833", span, message)
                    .label(label.to_string())
                    .help("write it on a `Codable` enum of `String` raw values, naming a case with no payload: `@unknownCase(other)`")
                    .spec("45-enums-option-and-result"),
            );
        };
        let ItemKind::Enum(e) = &item.kind else {
            return fail(self, attr.span, "`@unknownCase` is an enum's".into(), "not an enum");
        };
        let named = |name: &str| {
            e.conformances
                .iter()
                .any(|c| matches!(&c.kind, TypeKind::Named { name: n, args, .. } if n.name == name && args.is_empty()))
        };
        if !named("String") || !(named("Codable") || named("Decodable")) {
            return fail(
                self,
                attr.span,
                format!(
                    "`@unknownCase` is for a `Codable` enum of `String` raw values; `{}` is not one",
                    e.name.name
                ),
                "not a String-raw Codable enum",
            );
        }
        let Some(case) = crate::codable::unknown_case(&item.modifiers.attrs) else {
            return fail(
                self,
                attr.span,
                "`@unknownCase` names a case: `@unknownCase(other)`".into(),
                "no case named",
            );
        };
        let raw = |v: &Variant| match v.raw.as_ref().map(|r| &r.kind) {
            Some(ExprKind::Str { parts, .. }) => plain_text(parts),
            _ => v.name.name.clone(),
        };
        let Some(variant) = e.variants.iter().find(|v| v.name.name == case) else {
            return fail(self, attr.span, format!("`{}` has no case `{case}`", e.name.name), "no such case");
        };
        if !variant.payload.is_empty() {
            return fail(
                self,
                variant.span,
                format!("the unknown case `{case}` has a payload"),
                "an unknown value has none",
            );
        }
        let own = raw(variant);
        if let Some(other) = e.variants.iter().find(|v| v.name.name != case && raw(v) == own) {
            fail(
                self,
                other.span,
                format!("`{}` has the unknown case `{case}`'s raw value \"{own}\"", other.name.name),
                "the same raw value",
            );
        }
    }

    /// `@discriminator("type") enum Media { case image(ImageMedia) … }`: each case holds one
    /// unlabelled struct, whose fields sit beside the tag (flat on the wire and in TS), so none of
    /// them may be the tag's field.
    fn discriminator_rules(&mut self, item: &Item) {
        let Some(attr) = item.modifiers.attrs.iter().find(|a| a.name.name == "discriminator") else { return };
        let ItemKind::Enum(e) = &item.kind else {
            self.report(
                Diagnostic::error("B0106", attr.span, "`@discriminator` is an enum's")
                    .label("not an enum")
                    .help("write it on an enum whose every case holds one struct: `@discriminator(\"type\") enum Media { case image(ImageMedia) }`")
                    .spec("45-enums-option-and-result"),
            );
            return;
        };
        let Some(tag) = js_tag_of(item) else {
            self.report(
                Diagnostic::error("B0106", attr.span, "`@discriminator` names its tag field")
                    .label("no field named")
                    .help("name the field that holds the case: `@discriminator(\"type\")`")
                    .spec("45-enums-option-and-result"),
            );
            return;
        };
        let Some(TypeName::Def(def)) = self.type_names.get(&e.name.name).cloned() else { return };
        let variants = self.out.defs[def].variants().to_vec();
        for (variant, written) in variants.iter().zip(&e.variants) {
            let one = match variant.payload.as_slice() {
                [(None, Ty::Adt(target, _))] => {
                    let d = &self.out.defs[*target];
                    (matches!(d.kind, DefKind::Struct(_))
                        && d.class.is_none()
                        && !self.out.transparent.contains(target))
                    .then_some(*target)
                }
                _ => None,
            };
            let Some(target) = one else {
                self.report(
                    Diagnostic::error(
                        "B0106",
                        written.name.span,
                        format!("a `@discriminator` enum's case holds one struct, and `{}` does not", variant.name),
                    )
                    .label("one unlabelled struct here")
                    .help(format!(
                        "give the case one struct of its fields: `case {}({}Fields)`, or drop `@discriminator`",
                        variant.name,
                        upper_first(&variant.name)
                    ))
                    .spec("45-enums-option-and-result"),
                );
                continue;
            };
            if self.out.defs[target].fields().iter().any(|f| *f.name == *tag) {
                let name = self.out.defs[target].name.clone();
                self.report(
                    Diagnostic::error(
                        "B0217",
                        written.name.span,
                        format!(
                            "`{tag}` is this enum's tag, and a field of `{name}`, which case `{}` holds",
                            variant.name
                        ),
                    )
                    .label("the struct's fields sit beside the tag")
                    .help(format!(
                        "rename `{name}.{tag}`, or tag the enum by another field: `@discriminator(\"kind\")`"
                    ))
                    .spec("45-enums-option-and-result"),
                );
            }
        }
    }

    fn transparent_rules(&mut self, item: &Item) {
        let Some(attr) = item.modifiers.attrs.iter().find(|a| a.name.name == "Transparent") else { return };
        let ItemKind::Struct(s) = &item.kind else {
            self.report(
                Diagnostic::error("B0106", attr.span, "`@Transparent` is a struct's")
                    .label("not a struct")
                    .help("write it on a `struct` with one stored `let`: `@Transparent struct UserID { let raw: String }`")
                    .spec("44-structs"),
            );
            return;
        };
        if s.fields.len() != 1 {
            let span = s.fields.get(1).map_or(s.name.span, |f| f.name.span);
            let found = if s.fields.is_empty() { "none".to_string() } else { s.fields.len().to_string() };
            self.report(
                Diagnostic::error(
                    "B0106",
                    span,
                    format!("a `@Transparent` struct has exactly one stored property; `{}` has {found}", s.name.name),
                )
                .label(if s.fields.is_empty() { "no stored property" } else { "a second stored property" })
                .help("a transparent struct is its one field at run time; make the others computed properties, or drop `@Transparent`")
                .spec("44-structs"),
            );
            return;
        }
        let mutable = s.surface.as_ref().and_then(|body| {
            body.members.iter().find_map(|m| match &m.kind {
                TypeMemberKind::Stored { mutable: true, name, .. } if !m.modifiers.is_static => {
                    Some(name.span)
                }
                _ => None,
            })
        });
        if let Some(span) = mutable {
            self.report(
                Diagnostic::error("B0106", span, "a `@Transparent` struct's stored property is a `let`")
                    .label("a `var`")
                    .help("write `let`; a new value is a new struct: `UserID(raw: text)`")
                    .spec("44-structs"),
            );
        }
    }

    /// The `@available` of `file`'s declarations, by name (`report`: its errors are this file's). A struct's stored property is
    /// its getter's name (`PushToken$get$value`), as an extension's computed property is: a read of it is a use, except in the
    /// struct's own body (a computed property that reads it in place of its callers).
    fn availabilities(&mut self, file: &File, report: bool) {
        for item in &file.items {
            match crate::available::of(&item.modifiers.attrs) {
                Some(Ok(availability)) => {
                    self.available.insert(item.kind.name().name.clone(), Rc::new(availability));
                    self.available_spans.push(item.span);
                }
                Some(Err(diagnostic)) if report => self.report(diagnostic),
                _ => {}
            }
            let ItemKind::Struct(s) = &item.kind else { continue };
            for member in s.surface.iter().flat_map(|body| &body.members) {
                let TypeMemberKind::Stored { name, .. } = &member.kind else { continue };
                if member.modifiers.is_static {
                    continue;
                }
                match crate::available::of(&member.modifiers.attrs) {
                    Some(Ok(availability)) => {
                        let getter =
                            crate::extensions::mangle(&s.name.name, &format!("get${}", name.name), false);
                        self.available.insert(getter, Rc::new(availability));
                        self.available_spans.push(item.span);
                    }
                    Some(Err(diagnostic)) if report => self.report(diagnostic),
                    _ => {}
                }
            }
        }
    }

    /// A use, at `span`, of the declaration in scope as `name`: B0951 when it is deprecated,
    /// B0952 when unavailable, with its rename as the fix-it.
    pub(super) fn used(&mut self, name: &str, span: Span) {
        let Some(availability) = self.available.get(name).cloned() else { return };
        if self.available_spans.iter().any(|s| s.start <= span.start && span.end <= s.end) {
            return;
        }
        let shown = if crate::extensions::overload_base(name).is_some() {
            crate::extensions::overload_display(name)
        } else {
            crate::extensions::demangle(name)
                .map_or(name, |(_, member, _)| member.strip_prefix("get$").unwrap_or(member))
                .to_string()
        };
        self.report(availability.diagnostic(&shown, span));
    }

    /// A module value `name` resolved to `local`: a use of its declaration (not of a local that
    /// shadows it).
    pub(super) fn used_value(&mut self, name: &str, local: LocalId, span: Span) {
        if !self.available.is_empty() && self.scopes[0].get(name) == Some(&local) {
            self.used(name, span);
        }
    }

    /// Another module's `pub` types and signatures, for an import.
    fn declare_signatures(&mut self, file: &File, specifier: &str) {
        // Its imports name the types its signatures use: `.bloom` ones too (their
        // signatures are cached; a cycle reads as an unknown type).
        for import in &file.imports {
            self.import(import);
        }
        self.availabilities(file, false);
        let first = self.out.defs.len();
        let no_generics: Vec<Ident> = Vec::new();
        for item in &file.items {
            let (name, generics, kind) = match &item.kind {
                ItemKind::Struct(s) => (&s.name, &s.generics, DefKind::Struct(Vec::new())),
                ItemKind::Enum(e) => (&e.name, &e.generics, DefKind::Enum(Vec::new())),
                ItemKind::Class(c) => (&c.name, &c.generics, DefKind::Struct(Vec::new())),
                ItemKind::Protocol(p) => (&p.name, &no_generics, DefKind::Protocol(Vec::new())),
                _ => continue,
            };
            let class = match &item.kind {
                ItemKind::Class(c) => Some(ClassDef {
                    observable: c.observable,
                    actor: c.actor,
                    js_class: item.modifiers.attrs.iter().any(|a| a.name.name == "jsClass"),
                    main_actor: item.modifiers.attrs.iter().any(|a| a.name.name == "MainActor"),
                    ..ClassDef::default()
                }),
                _ => None,
            };
            let def = self.out.defs.len();
            self.out.defs.push(Def {
                name: name.name.clone(),
                generics: generics.iter().map(|g| g.name.clone()).collect(),
                kind,
                origin: Origin::Bloom { specifier: specifier.to_string() },
                class,
                tagged: None,
                own_init: own_init(item),
                hashable: false,
                error: false,
                js_tag: js_tag_of(item),
            });
            if is_transparent(item) {
                self.out.transparent.insert(def);
            }
            if is_discriminated(item) {
                self.out.flat_enums.insert(def);
            }
            self.type_names.insert(name.name.clone(), TypeName::Def(def));
        }
        self.mark_hashable(file);
        for item in &file.items {
            match &item.kind {
                ItemKind::Struct(s) => {
                    self.struct_fields(s);
                    let Some(TypeName::Def(def)) = self.type_names.get(&s.name.name).cloned() else {
                        continue;
                    };
                    // A default that is no literal is the function the file exports for it
                    // (`emit::struct_defaults`); a private struct's is no other file's to build.
                    let exported = item.visibility.exported(self.options.modules);
                    if let DefKind::Struct(fields) = &mut self.out.defs[def].kind {
                        for (field, decl) in fields.iter_mut().zip(&s.fields) {
                            field.default = match &decl.default {
                                Some(expr) => match default_literal_text(expr, &field.ty) {
                                    Some(text) => FieldDefault::Literal(text),
                                    None if exported => FieldDefault::Foreign {
                                        owner: s.name.name.clone(),
                                        field: decl.name.name.clone(),
                                    },
                                    None => FieldDefault::None,
                                },
                                None => FieldDefault::None,
                            };
                        }
                    }
                }
                ItemKind::Enum(e) => {
                    self.enum_variants(e, crate::codable::unknown_case(&item.modifiers.attrs))
                }
                ItemKind::Class(c) => self.class_fields(c),
                ItemKind::Alias(a) => {
                    let ty = self.resolve_type(&a.ty);
                    self.note_foreign_alias(&a.name.name, &ty, a.generics.len(), false);
                    self.type_names.insert(a.name.name.clone(), TypeName::Alias(ty, a.generics.len()));
                }
                _ => {}
            }
        }
        // A public constant can take its type from a private one declared even later in the file
        // (e.g. an EnvironmentKey's default). Read annotations, literals and initializers as for
        // stored properties, without exporting the private name or checking its body.
        let mut private_constants = Vec::new();
        for item in &file.items {
            if let ItemKind::Protocol(p) = &item.kind {
                self.protocol_requirements(p);
            } else if !item.visibility.exported(self.options.modules)
                && let ItemKind::Const(c) = &item.kind
            {
                let ty = match &c.ty {
                    Some(annotation) => self.resolve_type(annotation),
                    None if let Some(inferred) = crate::extensions::literal_type(&c.value) => {
                        self.resolve_type(&inferred)
                    }
                    None => continue,
                };
                self.declare(&c.name, ty, LocalKind::ModuleConst);
                private_constants.push(&c.name.name);
            }
        }
        let _ = first;
        // Its conformances' witnesses (`Post$$Titled`): values an importer's generic call, or a
        // protocol extension's member, passes.
        for (witness, protocol, visibility) in crate::extensions::witnesses(file) {
            let is_protocol = matches!(
                self.type_names.get(&protocol),
                Some(TypeName::Def(d)) if matches!(self.out.defs[*d].kind, DefKind::Protocol(_))
            );
            if is_protocol && visibility.exported(self.options.modules) {
                let name = Ident { name: witness, span: Span::new(0, 0) };
                self.declare(&name, Ty::Foreign("".into()), LocalKind::ModuleConst);
            }
        }
        for item in &file.items {
            if !item.visibility.exported(self.options.modules) {
                continue;
            }
            match &item.kind {
                ItemKind::Fn(f) => {
                    let ty = self.fn_signature(f);
                    let ty = self.js_options(item, ty, false);
                    let live = live_view_fn(item, &ty);
                    let local = self.declare(&f.name, ty, LocalKind::ModuleFn);
                    if live {
                        self.out.live_view_fns.insert(local);
                    }
                }
                ItemKind::View(v)
                    if v.kind == ViewKind::View || v.kind.is_menu() || v.kind == ViewKind::Modifier =>
                {
                    if v.kind == ViewKind::Modifier {
                        self.modifier_decls.insert(v.name.name.clone(), modifier_keeps_state(v));
                    }
                    let ty = self.view_type(v);
                    self.declare_handle(v);
                    self.declare(&v.name, ty, LocalKind::View);
                }
                // `public struct X: Screen` outside the app's routes: its module's named export
                // (a route's screen is the route's default export, which no module imports).
                ItemKind::View(v)
                    if matches!(v.kind, ViewKind::Screen | ViewKind::Layout)
                        && v.surface.is_some()
                        && !crate::routes::is_route_file(&self.path.to_string_lossy(), self.options) =>
                {
                    let ty = self.view_type(v);
                    self.declare(&v.name, ty, LocalKind::View);
                    self.out.imported_screens.insert(v.name.name.clone());
                }
                // `public let PostItem = PostItemContent`: the view itself, called as it is.
                ItemKind::Const(c) if let Some(v) = view_alias(file, &c.value) => {
                    let ty = self.view_type(v);
                    self.declare(&c.name, ty, LocalKind::View);
                }
                ItemKind::Const(c) => {
                    let ty = match &c.ty {
                        Some(t) => self.resolve_type(t),
                        None => self.const_value(&c.value, None),
                    };
                    let local = self.declare(&c.name, ty, LocalKind::ModuleConst);
                    // An `EnvironmentKey`: its value's type, which an importer's `@Environment` reads.
                    if let Some(value) = self.env_values.get(&c.value.id).cloned() {
                        self.key_values.insert(local, value);
                    }
                }
                _ => {}
            }
        } // A stored property whose type is its default's, for an importer.
        self.forwarded_handles(file);
        self.infer_field_types(file, false);
        for name in private_constants {
            self.scopes[0].remove(name);
        }
    }

    // ---- statements -----------------------------------------------------

    /// A block's value: its last line when that is an expression.
    fn block(&mut self, block: &Block, expected: Option<&Ty>) -> Ty {
        self.push();
        let ty = self.stmts(&block.stmts, expected, block.span);
        self.pop();
        ty
    }

    fn stmts(&mut self, stmts: &[Stmt], expected: Option<&Ty>, span: Span) -> Ty {
        let discard = expected.is_some_and(|e| self.resolve(e) == Ty::Unit);
        let mut ty = Ty::Unit;
        for (index, stmt) in stmts.iter().enumerate() {
            let last = index + 1 == stmts.len();
            match &stmt.kind {
                StmtKind::Expr(expr) if last && !discard => {
                    // A hook function's result may be a hook's (`fn useX() -> T { useY() }`).
                    self.hook_allowed = self.hook_body == Some(self.scopes.len());
                    ty = self.expr(expr, expected);
                    self.hook_allowed = false;
                }
                StmtKind::Return(_) => {
                    self.stmt(stmt);
                    ty = Ty::Never;
                }
                StmtKind::Deferred(d) => {
                    self.stmt(stmt);
                    self.deferred_flow(d, &stmts[index + 1..]);
                }
                _ => {
                    self.stmt(stmt);
                    // `if x == none { return … }`: `x` is present in the rest of the block.
                    if let StmtKind::Expr(e) = &stmt.kind
                        && let ExprKind::If(guard) = &e.kind
                        && guard.otherwise.is_none()
                        && guard.then.stmts.last().is_some_and(|s| matches!(s.kind, StmtKind::Return(_)))
                        && let Cond::Expr(test) = &guard.cond
                    {
                        self.narrow(test, BinaryOp::Eq, BinaryOp::Or);
                    }
                    if last {
                        ty = Ty::Unit;
                    }
                }
            }
        }
        if let Some(expected) = expected
            && !discard
            && !matches!(stmts.last().map(|s| &s.kind), Some(StmtKind::Expr(_) | StmtKind::Return(_)))
            && !stmts.last().is_some_and(|s| self.always_exits(s))
        {
            let expected = expected.clone();
            if !self.coerce(&Ty::Unit, &expected) {
                let at = stmts.last().map_or(span, |s| s.span);
                self.report(
                    Diagnostic::error(
                        "B0201",
                        at,
                        format!("this block gives no value; expected {}", self.show(&expected)),
                    )
                    .label("the last line is not an expression")
                    .help("end the block with the value (the last expression is the result)")
                    .spec("5-values-functions-and-closures"),
                );
            }
            return expected;
        }
        if discard { Ty::Unit } else { ty }
    }

    /// The `@State` a narrowed name is (`report` inside `if report != none`), through every
    /// narrowing of it: what a write or a `$` binding of the name names.
    fn narrowed_state(&self, local: LocalId) -> Option<LocalId> {
        let mut at = local;
        let mut steps = 0;
        while let Some(&(_, original)) = self.out.narrowed.values().find(|(narrowed, _)| *narrowed == at) {
            if original == at || steps > 16 {
                break;
            }
            at = original;
            steps += 1;
        }
        (at != local && self.out.locals[at].kind == LocalKind::State).then_some(at)
    }

    /// The name a TS error class is read by, when `ty` is one (`PollContractError`).
    fn error_class(&self, ty: &Ty) -> Option<String> {
        match self.resolve(ty) {
            Ty::Foreign(text) => self.error_classes.get(&*text).cloned(),
            _ => None,
        }
    }

    /// What `is` / `as?` of a TS error class tests: an error, or a TS value.
    fn class_subject(&mut self, subject: &Expr, value: &Ty, class: &str) {
        let resolved = match self.resolve(value) {
            Ty::Option(inner) => self.resolve(&inner),
            other => other,
        };
        if !matches!(resolved, Ty::JsError | Ty::Foreign(_) | Ty::Unknown | Ty::Var(_)) {
            self.report(
                Diagnostic::error(
                    "B0213",
                    subject.span,
                    format!("`{class}` is a TS error class, and this is {}", self.show(value)),
                )
                .label("not an error, nor a TS value")
                .help("test a caught error (`catch let e`) or a TS value")
                .spec("47-the-foreign-boundary"),
            );
        }
    }

    /// A statement no path falls out of: `return`, `throw`, `break`, `continue`, a call that
    /// returns `Never` (`fatal(…)`, Swift's `fatalError`), or a `do` whose body and catches all
    /// end so. Read after the statement is checked, from its call's type.
    fn always_exits(&self, stmt: &Stmt) -> bool {
        match &stmt.kind {
            StmtKind::Return(_)
            | StmtKind::Throw(_)
            | StmtKind::Break(_)
            | StmtKind::Continue(_)
            | StmtKind::Fallthrough => true,
            StmtKind::Expr(e) => self.never_call(e),
            StmtKind::Do(d) => {
                d.body.stmts.last().is_some_and(|s| self.always_exits(s))
                    && !d.catches.is_empty()
                    && d.catches.iter().all(|c| c.body.stmts.last().is_some_and(|s| self.always_exits(s)))
            }
            _ => false,
        }
    }

    /// A call (under `try` or `await`) whose type is `Never`.
    fn never_call(&self, expr: &Expr) -> bool {
        match &expr.kind {
            ExprKind::Try(inner) | ExprKind::Await(inner) | ExprKind::Paren(inner) => self.never_call(inner),
            ExprKind::Call(_) => {
                self.out.types.get(&expr.id).is_some_and(|t| matches!(self.resolve(t), Ty::Never))
            }
            _ => false,
        }
    }

    fn stmt(&mut self, stmt: &Stmt) {
        match &stmt.kind {
            // `let label: String`: declared now, assigned later (`deferred_flow`).
            StmtKind::Deferred(d) => {
                let ty = self.resolve_type(&d.ty);
                self.binding_stmt = true;
                let kind = if d.mutable { LocalKind::Var } else { LocalKind::Let };
                let local = self.declare(&d.name, ty, kind);
                self.binding_stmt = false;
                if !d.mutable {
                    self.deferred_lets.insert(local);
                }
            }
            StmtKind::Let(l) if l.is_async => self.async_let(l),
            StmtKind::Let(l) => {
                let declared = l.ty.as_ref().map(|t| self.resolve_type(t));
                // A hook function's top-level `let` may call a hook, as a view member does.
                let top = self.hook_body == Some(self.scopes.len());
                self.hook_allowed = top;
                let outer_hook = std::mem::take(&mut self.was_hook);
                let ty = self.expr(&l.value, declared.as_ref());
                self.hook_allowed = false;
                // Drawn on every call, never in the hook function's memo cache.
                if top && self.was_hook {
                    self.out.hook_lets.insert(l.span);
                }
                self.was_hook |= outer_hook;
                self.binding_stmt = true;
                let locals = self.bind_irrefutable(&l.pattern, &ty, LocalKind::Let);
                self.binding_stmt = false;
                if let ([local], PatternKind::Bind(_)) = (locals.as_slice(), &l.pattern.kind)
                    && self.ts_claimed(&l.value, &ty)
                {
                    self.ts_claimed_locals.insert(*local);
                    if self.is_claim_only(&l.value) {
                        self.out.claim_only.insert(*local);
                    }
                }
            }
            // `@State var x = v` in a hook function's body: its state, as a view's `@State` is.
            StmtKind::Var(v) if let Some(attr) = v.state => {
                let declared = v.ty.as_ref().map(|t| self.resolve_type(t));
                let in_hook = self.hook_body == Some(self.scopes.len());
                let saved = std::mem::replace(&mut self.unique_id_state, in_hook.then_some(v.value.id));
                let ty = self.expr(&v.value, declared.as_ref());
                self.unique_id_state = saved;
                if self.hook_body != Some(self.scopes.len()) {
                    self.report(
                        Diagnostic::error("B0420", attr.to(v.name.span), format!("`@State var {}` is outside a hook function's body", v.name.name))
                            .label("a state is a hook: it is kept across renders, in the same order")
                            .help("declare it at the top of a hook function (`func useX`), or as a view's `@State private var`")
                            .spec("73-reactivity-compile-time"),
                    );
                }
                // `@State var id = UniqueID()`: a stable identity, never set (`useId()`).
                let unique = self.out.unique_ids.contains(&v.value.id);
                self.binding_stmt = true;
                let local =
                    self.declare(&v.name, ty, if unique { LocalKind::Hook } else { LocalKind::State });
                self.binding_stmt = false;
                if !unique {
                    self.out.hook_states.insert(v.span, local);
                }
            }
            // A wrapped local below a function body's top level (`extensions::wrapped_locals`
            // lowers those at its top).
            StmtKind::Var(v) if !v.wrappers.is_empty() => {
                self.report(
                    Diagnostic::error("B0106", v.wrappers[0].span, "a wrapped local is declared at its function's top level")
                        .label("inside a block")
                        .help("declare it at the top of the function's body, or keep the wrapper in a `var` of its own")
                        .spec("44-structs"),
                );
                self.expr(&v.value, None);
            }
            StmtKind::Var(v) => {
                let declared = v.ty.as_ref().map(|t| self.resolve_type(t));
                let ty = self.expr(&v.value, declared.as_ref());
                self.binding_stmt = true;
                self.declare(&v.name, ty, LocalKind::Var);
                self.binding_stmt = false;
                let frame = self.frames.len() - 1;
                if !self.frames[frame].render && self.hook_frame != Some(frame) {
                    self.capturable.insert(v.name.span);
                }
            }
            StmtKind::Assign(a) => self.assign(a),
            StmtKind::Return(_) if self.frames.last().is_some_and(|f| f.cleanup) => {
                self.report(
                    Diagnostic::error("B0434", stmt.span, "an effect returns after its cleanup is set")
                        .label("a `defer` above set the cleanup")
                        .help("return before the `defer`, or put the rest in an `if`")
                        .spec("8-effects-tasks-and-concurrency"),
                );
            }
            // `return` in an `init` ends it with `self`; `return none` fails an `init?`.
            StmtKind::Return(value)
                if self.init_frame.is_some_and(|(frame, _)| frame + 1 == self.frames.len()) =>
            {
                let failable = self.init_frame.is_some_and(|(_, failable)| failable);
                match value {
                    Some(none) if failable && matches!(none.kind, ExprKind::None) => {}
                    Some(value) => {
                        self.expr(value, None);
                        self.report(
                            Diagnostic::error(
                                "B0201",
                                value.span,
                                "an `init` sets `self`: its `return` gives no value",
                            )
                            .label("a value")
                            .help(if failable {
                                "set `self = …` and `return`, or `return none` to fail"
                            } else {
                                "set `self = …` (or its fields), then `return`"
                            })
                            .spec("44-structs"),
                        );
                    }
                    None => {}
                }
            }
            StmtKind::Return(value) => {
                let ret = self.frames.last().expect("a frame").ret.clone();
                match value {
                    Some(value) => {
                        self.expr(value, Some(&ret));
                    }
                    None => {
                        if !self.coerce(&Ty::Unit, &ret) {
                            self.report(
                                Diagnostic::error(
                                    "B0201",
                                    stmt.span,
                                    format!(
                                        "`return` needs a value: this function returns {}",
                                        self.show(&ret)
                                    ),
                                )
                                .label("no value")
                                .help("return a value of the function's type, or declare it `-> Void`")
                                .spec("5-values-functions-and-closures"),
                            );
                        }
                    }
                }
            }
            StmtKind::While(w) => {
                // `while let x = next()`: what it binds is the loop's.
                self.push();
                self.cond(&w.cond);
                self.breakables
                    .push((self.frames.len(), Breakable::Loop(w.label.as_ref().map(|l| l.name.clone()))));
                self.block(&w.body, Some(&Ty::Unit));
                self.breakables.pop();
                self.pop();
            }
            StmtKind::For(f) => {
                let elem = self.iterable(&f.iter);
                self.push();
                if f.case {
                    // `for case let .item(x) in items`: an element that does not match is skipped.
                    let mut locals = Vec::new();
                    self.bind(&f.pattern, &elem, &LocalKind::Let, &mut locals);
                } else {
                    self.bind_irrefutable(&f.pattern, &elem, LocalKind::Let);
                }
                // `for x in xs where cond`: an element is skipped unless `cond` holds.
                if let Some(filter) = &f.filter {
                    self.expr(filter, Some(&Ty::Bool));
                }
                self.breakables
                    .push((self.frames.len(), Breakable::Loop(f.label.as_ref().map(|l| l.name.clone()))));
                self.stmts(&f.body.stmts, Some(&Ty::Unit), f.body.span);
                self.breakables.pop();
                self.pop();
            }
            StmtKind::Break(label) | StmtKind::Continue(label) => {
                let is_break = matches!(stmt.kind, StmtKind::Break(_));
                self.leave(stmt.span, label.as_ref(), is_break);
            }
            StmtKind::Defer(block) => {
                self.block(block, Some(&Ty::Unit));
            }
            // The else block first, without the names the condition binds; they are in
            // scope for the statements after the guard.
            StmtKind::Guard(g) => {
                self.block(&g.otherwise, Some(&Ty::Unit));
                if !g.otherwise.stmts.last().is_some_and(|s| self.always_exits(s)) {
                    self.report(
                        Diagnostic::error("B0110", g.otherwise.span, "a `guard`'s `else` must leave")
                            .label("this block falls through")
                            .help("end it with `return`, `throw`, `break` or `continue`")
                            .spec("6-expressions-and-control-flow"),
                    );
                }
                self.cond(&g.cond);
            }
            // `fallthrough`: checked where its `switch` is (`fallthroughs`); anywhere else, misplaced.
            StmtKind::Fallthrough => {
                if self.fallthrough_ok == 0 {
                    self.report(
                        Diagnostic::error(
                            "B0106",
                            stmt.span,
                            "`fallthrough` is a `switch` case's last statement",
                        )
                        .label("not the end of a case")
                        .help("end a `switch` case with it, before the next `case`")
                        .spec("6-expressions-and-control-flow"),
                    );
                }
            }
            // `func inner(…) { … }` (Swift's nested function): declared first, so it calls itself,
            // and checked where it is, seeing the names around it.
            StmtKind::Func(f) => {
                if !f.generics.is_empty() {
                    self.report(
                        Diagnostic::error("B0106", f.name.span, "a nested function is not generic yet")
                            .label("its type parameters")
                            .help("declare it at the file's top level")
                            .spec("5-values-functions-and-closures"),
                    );
                }
                let ty = self.fn_signature(f);
                self.declare(&f.name, ty, LocalKind::ModuleFn);
                // A nested function is isolated as the function around it is.
                let main = self.frames.last().is_some_and(|f| f.main);
                self.fn_body(f, false, main);
            }
            StmtKind::Throw(value) => {
                // `throw e` in a `func … throws(E)`: `e` is an `E`.
                let raises = self.frames.last().and_then(|f| f.raises.clone()).filter(|t| *t != Ty::Unknown);
                let handled = self.frames.last().is_some_and(|f| f.handled > 0);
                if !handled && self.frames.last().is_some_and(|f| f.closure) {
                    self.escaped_throw = true;
                }
                match raises {
                    Some(ty) if !handled => {
                        self.expr(value, Some(&ty));
                    }
                    _ => {
                        self.expr(value, None);
                    }
                }
            }
            StmtKind::Do(d) => {
                // The body's throws are handled only by a catch of every error (`catch`,
                // `catch let e`): with typed catches alone, as in Swift, another error leaves the
                // `do`, so its function must throw.
                let catches = d.catches.iter().any(|c| {
                    c.ty.is_none()
                        && c.pattern
                            .as_ref()
                            .is_none_or(|p| matches!(p.kind, PatternKind::Wildcard | PatternKind::Bind(_)))
                });
                if catches {
                    self.frames.last_mut().expect("a frame").handled += 1;
                }
                self.block(&d.body, Some(&Ty::Unit));
                if catches {
                    self.frames.last_mut().expect("a frame").handled -= 1;
                }
                for catch in &d.catches {
                    self.push();
                    // `catch ParseError.empty`: the pattern names the error's type (Swift's
                    // dynamic cast, then the match).
                    let named = match &catch.pattern {
                        Some(Pattern { kind: PatternKind::Case { ty: Some(owner), .. }, .. })
                            if catch.ty.is_none() =>
                        {
                            match self.type_names.get(&owner.name).cloned() {
                                Some(TypeName::Def(def))
                                    if matches!(self.out.defs[def].kind, DefKind::Enum(_)) =>
                                {
                                    Some(Ty::Adt(def, Vec::new()))
                                }
                                _ => None,
                            }
                        }
                        _ => None,
                    };
                    let ty = match named.clone() {
                        Some(ty) => ty,
                        None => catch.ty.as_ref().map_or(Ty::JsError, |t| self.resolve_type(t)),
                    };
                    // An untyped error caught as a Bloom enum: tested by the enum's cases.
                    if let Ty::Adt(def, _) = &ty
                        && matches!(self.out.defs[*def].kind, DefKind::Enum(_))
                        && (named.is_some() || catch.ty.is_some())
                        && self.cast_fn(&ty).is_none()
                    {
                        self.out.catch_enums.insert(catch.span, *def);
                    }
                    // `catch let e as HTTPError`: a type that casts is tested (R6).
                    if catch.ty.is_some()
                        && catch.pattern.is_none()
                        && let Some((func, _)) = self.cast_fn(&ty)
                    {
                        self.out.catch_casts.insert(catch.span, func);
                    }
                    // `catch let e as Missing` of a struct or class (a TS class too): tested to be one, never any error.
                    if catch.ty.is_some()
                        && catch.pattern.is_none()
                        && !self.out.catch_casts.contains_key(&catch.span)
                        && !self.out.catch_enums.contains_key(&catch.span)
                    {
                        let tested = match self.resolve(&ty) {
                            Ty::Adt(def, _) if matches!(self.out.defs[def].kind, DefKind::Struct(_)) => true,
                            Ty::Foreign(_) => true,
                            _ => false,
                        };
                        if tested {
                            let resolved = self.resolve(&ty);
                            self.out.catch_types.insert(catch.span, resolved);
                        }
                    }
                    match (&catch.pattern, &catch.name) {
                        (Some(pattern), _) => {
                            let mut locals = Vec::new();
                            self.bind(pattern, &ty, &LocalKind::Let, &mut locals);
                        }
                        (None, Some(name)) => {
                            self.declare(name, ty, LocalKind::Let);
                        }
                        // `catch { … }`: the error is `error`.
                        (None, None) => {
                            let name = Ident { name: "error".into(), span: catch.keyword };
                            self.declare(&name, ty, LocalKind::Let);
                        }
                    }
                    self.stmts(&catch.body.stmts, Some(&Ty::Unit), catch.body.span);
                    self.pop();
                }
            }
            StmtKind::Expr(expr) => {
                let mut core = expr;
                while let ExprKind::Paren(e) = &core.kind {
                    core = e;
                }
                if matches!(core.kind, ExprKind::Await(_)) {
                    self.discarded_await = Some(core.id);
                }
                // An `if … else` or a `switch` on a line of its own is a statement: each branch's
                // lines are statements (an async call in one is B0430 there), never a value.
                let statement = matches!(expr.kind, ExprKind::If(_) | ExprKind::Match(_));
                let ty = self.expr(expr, statement.then_some(&Ty::Unit));
                // A node on a line of its own outside a builder (a closure that is not a
                // builder, a function's body): built, then dropped, so nothing draws it.
                if matches!(self.resolve(&ty), Ty::View(_)) {
                    self.report(
                        Diagnostic::error("B0506", expr.span, "this node is built and never drawn")
                            .label("a line of a closure or function that is not a builder")
                            .help(
                                "return it (the last line is the value), or pass it where a view is \
                                 drawn: a node's or view's trailing builder, or a `View` prop",
                            )
                            .spec("72-builders-modifiers-and-tokens"),
                    );
                }
                if matches!(self.resolve(&ty), Ty::Async(_) | Ty::Promise(_))
                    && !self.frames.last().is_some_and(|f| f.spawn)
                {
                    self.report(
                        Diagnostic::error(
                            "B0430",
                            expr.span,
                            "this async call is neither awaited nor started as a task",
                        )
                        .label("its result (and any failure) would be dropped")
                        .help("write `await` before it, or start it on its own: `task { await … }`")
                        .spec("8-effects-tasks-and-concurrency"),
                    );
                }
            }
        }
    }

    /// Whether the file being checked is one of the standard library's, which builds Bloom's Swift
    /// names on the JS-named members beneath them.
    pub(super) fn in_standard_library(&self) -> bool {
        crate::stdlib::contains(&self.path) || self.path.parent().is_some_and(|p| p.ends_with("stdlib/Bloom"))
    }

    /// The elements of a range walked as a sequence (`for`, `.map`, `Array(…)`): its bounds, when
    /// they are `Int`s (Swift's `CountableRange`). A `Range<Double>` has no next value (B0201).
    pub(super) fn range_elements(&mut self, range: &Expr, span: Span, bound: &Ty, closed: bool) -> Ty {
        // `0..<count` with `count: Double`: the bound that is not an `Int`, as a count would be
        // (`.truncated()` converts it).
        let mut literal = range;
        while let ExprKind::Paren(inner) = &literal.kind {
            literal = inner;
        }
        if let ExprKind::Binary(op, lo, hi) = &literal.kind
            && op.is_range()
            && self.resolve(bound) == Ty::Float
        {
            for side in [lo, hi] {
                if let Some(ty) = self.out.types.get(&side.id).cloned()
                    && self.resolve(&ty) == Ty::Float
                {
                    self.mismatch(side.span, &Ty::Float, &Ty::Int);
                }
            }
            return Ty::Int;
        }
        match self.resolve(bound) {
            Ty::Int => Ty::Int,
            Ty::Unknown => Ty::Unknown,
            Ty::Var(_) => {
                self.unify(bound, &Ty::Int);
                Ty::Int
            }
            other => {
                let range = Ty::Range(Box::new(other.clone()), closed);
                self.report(
                    Diagnostic::error(
                        "B0201",
                        span,
                        format!("{} is not a sequence: its bounds are not `Int`s", self.show(&range)),
                    )
                    .help("step through it with `stride(from:to:by:)`, or test a value with `.contains(x)`")
                    .label("a range of values with no next one")
                    .spec("6-expressions-and-control-flow"),
                );
                Ty::Unknown
            }
        }
    }

    /// Whether a subscript's `index` is written as a range (`1..<3`, `2...`, `..<n`), checked
    /// here as one of `Int` indices.
    fn slice_index(&mut self, index: &Expr) -> bool {
        let mut inner = index;
        while let ExprKind::Paren(e) = &inner.kind {
            inner = e;
        }
        match &inner.kind {
            ExprKind::PartialRange { lo, hi, closed } => {
                for side in [lo, hi].into_iter().flatten() {
                    let ty = self.expr(side, Some(&Ty::Int));
                    if !self.coerce(&ty, &Ty::Int) {
                        self.mismatch(side.span, &ty, &Ty::Int);
                    }
                }
                self.record(inner, Ty::Range(Box::new(Ty::Int), *closed));
                true
            }
            ExprKind::Binary(op, ..) if op.is_range() => {
                let range = Ty::Range(Box::new(Ty::Int), *op == BinaryOp::Closed);
                self.expr(index, Some(&range));
                true
            }
            // `xs[r]` of a range named here.
            ExprKind::Name(name)
                if self.lookup(name).is_some_and(|local| {
                    matches!(self.resolve(&self.out.locals[local].ty), Ty::Range(..))
                }) =>
            {
                let ty = self.expr(index, None);
                if let Ty::Range(bound, closed) = self.resolve(&ty) {
                    self.range_elements(index, index.span, &bound, closed);
                }
                true
            }
            _ => false,
        }
    }

    /// The element type of what `for … in` walks.
    fn iterable(&mut self, expr: &Expr) -> Ty {
        let ty = self.expr(expr, None);
        match self.resolve(&ty) {
            Ty::List(elem) => *elem,
            // `for ch in s` (Swift's): its characters, each a `Character` (grapheme cluster).
            Ty::Str | Ty::Strings(_) => Ty::Str,
            // A dictionary's elements (Swift's `(key: Key, value: Value)`).
            Ty::Map(value) => Ty::entry(Ty::Str, *value),
            Ty::JsMap(key, value) | Ty::Dict(key, value) => Ty::entry(*key, *value),
            Ty::Set(elem) => *elem,
            // `for i in 0..<n`, `for i in xs.indices`: its `Int`s, counted.
            Ty::Range(bound, closed) => self.range_elements(expr, expr.span, &bound, closed),
            Ty::Unknown => Ty::Unknown,
            // A TS iterable: its items are TS's too.
            Ty::Foreign(text) => foreign_of(&text, |t| format!("{t}[number]")),
            Ty::Var(_) => {
                let elem = self.fresh();
                self.unify(&ty, &Ty::List(Box::new(elem.clone())));
                elem
            }
            other => {
                self.report(
                    Diagnostic::error(
                        "B0201",
                        expr.span,
                        format!("`for … in` walks a list, not {}", self.show(&other)),
                    )
                    .label("not a list")
                    .help("walk a list, a range (`0..<n`), a dictionary, a set or a string")
                    .spec("6-expressions-and-control-flow"),
                );
                Ty::Unknown
            }
        }
    }

    /// 2.0's places (`true` when `a` is one): `isOn = v` on a `@Binding`, a field of a
    /// class (written in place), and an element of a list (`posts[i].likes += 1`), rebuilt
    /// with value semantics.
    fn assign_place(&mut self, a: &AssignStmt) -> bool {
        enum Seg<'e> {
            Field(&'e Ident),
            Index(&'e Expr),
        }
        let mut segs = Vec::new();
        let mut root = &a.target;
        loop {
            match &root.kind {
                ExprKind::Field(inner, name) => {
                    segs.push(Seg::Field(name));
                    root = inner;
                }
                ExprKind::Index(inner, index) => {
                    segs.push(Seg::Index(index));
                    root = inner;
                }
                _ => break,
            }
        }
        segs.reverse();
        // A type's static member as the root (`Session.shared.beforeSignOut = …`): the place is in the object the static holds,
        // as it is through a local holding it. Its first segment is the static itself, the root the backends write from.
        let mut static_name = None;
        if let ExprKind::Name(type_name) = &root.kind
            && self.lookup(type_name).is_none()
            && self.type_names.contains_key(type_name.as_str())
            && let Some(Seg::Field(member)) = segs.first()
        {
            let mangled = crate::extensions::mangle(crate::extensions::key(type_name), &member.name, true);
            if self.lookup(&mangled).is_some() {
                let mut at = &a.target;
                while let ExprKind::Field(inner, _) | ExprKind::Index(inner, _) = &at.kind {
                    if matches!(&inner.kind, ExprKind::Name(n) if n == type_name) {
                        break;
                    }
                    at = inner;
                }
                root = at;
                segs.remove(0);
                static_name = Some(mangled);
            }
        }
        let name = match (&static_name, &root.kind) {
            (Some(mangled), _) => mangled,
            (None, ExprKind::Name(name)) => name,
            _ => return false,
        };
        let Some(local) = self.lookup(name) else { return false };
        if static_name.is_some() {
            self.out.static_place_roots.insert(root.id);
            self.expr(root, None);
        }
        let info = self.out.locals[local].clone();
        let class = match self.resolve(&info.ty) {
            Ty::Adt(def, _) => self.out.defs[def].class.clone().map(|c| (def, c)),
            _ => None,
        };
        let indexed = segs.iter().any(|s| matches!(s, Seg::Index(_)));
        let bound = info.kind == LocalKind::Bound && segs.is_empty();
        // The last segment whose owner is a class (`self.inner.count`: `count`, of `inner`): what is written, in that object; the
        // segments before it are only read (a `let` holding a class is written through, as Swift's is).
        // The expression each segment is read from (`self`, `self.inner` for `self.inner.count`), its type recorded for a backend
        // that asks whether it is a class's object (Kotlin writes in it, never a copy).
        let mut prefixes: Vec<&Expr> = Vec::new();
        let mut at = &a.target;
        while at.id != root.id
            && let ExprKind::Field(inner, _) | ExprKind::Index(inner, _) = &at.kind
        {
            prefixes.push(inner);
            at = inner;
        }
        prefixes.reverse();
        let written_from = {
            let mut ty = self.resolve(&info.ty);
            let mut last = None;
            for (index, seg) in segs.iter().enumerate() {
                if index > 0
                    && let Some(prefix) = prefixes.get(index)
                    && !matches!(ty, Ty::Unknown)
                {
                    self.out.types.entry(prefix.id).or_insert_with(|| ty.clone());
                }
                if let Ty::Option(inner) = ty {
                    ty = self.resolve(&inner);
                }
                let owner_class = matches!(&ty, Ty::Adt(def, _) if self.out.defs[*def].class.is_some());
                if owner_class && matches!(seg, Seg::Field(_)) {
                    last = Some(index);
                }
                ty = match (seg, &ty) {
                    (Seg::Field(field), Ty::Adt(def, args)) => self.out.defs[*def]
                        .fields()
                        .iter()
                        .find(|f| f.name == field.name)
                        .map_or(Ty::Unknown, |f| substitute(&f.ty, args)),
                    (Seg::Index(_), Ty::List(element) | Ty::Map(element) | Ty::Dict(_, element)) => {
                        (**element).clone()
                    }
                    _ => Ty::Unknown,
                };
                ty = self.resolve(&ty);
            }
            last
        };
        let model = (class.is_some() && !segs.is_empty()) || written_from.is_some_and(|k| k > 0);
        if !bound && !model && !indexed {
            return false;
        }
        // An element of a TS value (`patch[key] = "show"`, `patch` a TS `Partial<Record<K, V>>`
        // Bloom does not map): TS's own object, written in place as TS writes it; tsc checks it.
        if indexed && matches!(self.resolve(&info.ty), Ty::Foreign(_)) && info.kind != LocalKind::State {
            if info.kind == LocalKind::Var && info.frame != self.frames.len() - 1 {
                self.var_captured(&info, a.target.span);
            }
            self.expr(&a.target, None);
            self.boundary(&a.value, None);
            self.out.assigns.insert(a.span, AssignRes::Foreign);
            return true;
        }
        self.out.assign_targets.insert(root.id);
        self.out.names.insert(root.id, NameRes::Local(local));
        if !bound && !model && info.kind != LocalKind::Var {
            self.report(
                Diagnostic::error(
                    "B0403",
                    a.target.span,
                    format!("an element of `{name}` is assigned only in a `var`"),
                )
                .label("not a `var`")
                .with_label(info.span, "declared here")
                .help(format!("copy it first: `var next = {name}`, then assign into `next`"))
                .spec("43-soundness-rules"),
            );
        }
        if info.kind == LocalKind::Var && info.frame != self.frames.len() - 1 {
            self.var_captured(&info, a.target.span);
        }
        // The place's type, segment by segment.
        let mut ty = info.ty.clone();
        for (index, seg) in segs.iter().enumerate() {
            ty = match (seg, self.resolve(&ty)) {
                (Seg::Field(field), Ty::Adt(def, args))
                    if matches!(self.out.defs[def].kind, DefKind::Struct(_)) =>
                {
                    match self.out.defs[def].fields().iter().find(|f| f.name == field.name) {
                        Some(f) => {
                            let found = substitute(&f.ty, &args);
                            // A segment before the class whose field is written is read, not written.
                            let read_through = written_from.is_some_and(|k| index < k);
                            if read_through {
                            } else if let Some(owner) = self.out.defs[def].class.clone()
                                && (index > 0 || class.is_some())
                            {
                                self.model_write(def, &owner, field, index == 0 && name == "self");
                            } else {
                                let f = f.clone();
                                self.struct_let_write(def, &f, field.span, index == 0 && name == "self");
                            }
                            found
                        }
                        None => {
                            self.unknown_field(field, &Ty::Adt(def, args));
                            Ty::Unknown
                        }
                    }
                }
                (Seg::Index(i), Ty::List(element)) => {
                    // `xs[1..<3] = …`: a slice is read, never written (Swift's
                    // `replaceSubrange`).
                    let partial = matches!(i.kind, ExprKind::PartialRange { .. });
                    let given = if partial { Ty::Unknown } else { self.expr(i, Some(&Ty::Int)) };
                    if partial || matches!(self.resolve(&given), Ty::Range(..)) {
                        self.report(
                            Diagnostic::error("B0205", i.span, "a range of elements is read here, not assigned")
                                .label("a slice")
                                .help("assign the elements one by one, or build the new array: `xs[..<i] + new + xs[j...]`")
                                .spec("63-ranges"),
                        );
                        return true;
                    }
                    *element
                }
                (Seg::Index(i), Ty::Map(value)) => {
                    self.expr(i, Some(&Ty::Str));
                    self.out.map_writes.insert(i.id);
                    *value
                }
                (Seg::Index(i), Ty::Dict(key, value)) => {
                    self.expr(i, Some(&key));
                    self.out.map_writes.insert(i.id);
                    *value
                }
                (_, Ty::Unknown) => Ty::Unknown,
                (_, other) => {
                    let shown = self.show(&other);
                    self.report(
                        Diagnostic::error(
                            "B0205",
                            a.target.span,
                            format!("{shown} has no place to assign here"),
                        )
                        .label("not a struct's field, nor a list's element")
                        .help("assign a `var`, a field of one, or an element of a `var`'s list")
                        .spec("43-soundness-rules"),
                    );
                    Ty::Unknown
                }
            };
        }
        match a.op {
            AssignOp::Set => {
                self.expr(&a.value, Some(&ty));
            }
            op => {
                let value = self.expr(&a.value, Some(&ty));
                // `&=`, `|=`, `^=`, `<<=`, `>>=` take an `Int`.
                let numeric = if op.is_bitwise() {
                    matches!(self.resolve(&ty), Ty::Int | Ty::Unknown)
                } else {
                    matches!(self.resolve(&ty), Ty::Int | Ty::Float | Ty::Unknown)
                };
                // `s += "x"` of a string, and Swift's `xs += [x]` of an array.
                let text = op == AssignOp::Add && matches!(self.resolve(&ty), Ty::Str | Ty::List(_));
                if !numeric && !text {
                    self.report(
                        Diagnostic::error(
                            "B0201",
                            a.span,
                            format!("`{}` needs a number, found {}", op.text(), self.show(&value)),
                        )
                        .label("not a number")
                        .help("`+=` and the others add numbers; a `String` takes `+=` of a `String`, a list `+=` of a list")
                        .spec("61-precedence-high-to-low"),
                    );
                }
            }
        }
        let res = if bound {
            AssignRes::Bound { local }
        } else {
            let observable = class.as_ref().map(|(_, c)| c.observable);
            // A `lazy var`'s field (`lazy$total`, `extensions::lazy_members`) is never observed,
            // as Swift's `@Observable` takes a `lazy var` only `@ObservationIgnored`: its first
            // read fills it while the view draws.
            let lazy = matches!(&a.target.kind, ExprKind::Field(_, n) if n.name.starts_with("lazy$"));
            let raw = !model || self.in_init || observable == Some(false) || lazy;
            AssignRes::Place { local, model: model.then_some(observable.unwrap_or(false)), raw }
        };
        self.out.assigns.insert(a.span, res);
        true
    }

    /// A write to a struct's stored `let` (Swift's): set once, when the struct is made, so only
    /// its own `init` assigns it (`self.id = id`). A class's fields are `model_write`'s.
    fn struct_let_write(&mut self, def: DefId, field: &FieldDef, span: Span, through_self: bool) {
        if field.mutable || self.out.defs[def].class.is_some() || (self.in_init && through_self) {
            return;
        }
        let owner = self.out.defs[def].name.clone();
        self.report(
            Diagnostic::error("B0403", span, format!("cannot assign to `{}`: it is a `let`", field.name))
                .label(format!("a `let` of `{owner}`, set once when it is made"))
                .help(format!("declare it `var {}`, or make a new `{owner}` with the value", field.name))
                .spec("44-structs"),
        );
    }

    /// A write to a class's field: a `let` only in its `init`, a `private(set)` only in
    /// the class's own members.
    /// The functions of `file` (by their lowered names) that read an `@Observable` model's state through its type (`Store.shared.x`,
    /// `Store.current`), or call a function that does (of this file, or one already known: `CheckResult::model_fns`).
    fn model_reading_fns(&self, file: &File) -> HashSet<String> {
        let observable = |name: &str| matches!(self.type_names.get(name), Some(TypeName::Def(d)) if self.out.defs[*d].class.as_ref().is_some_and(|c| c.observable));
        let fns: Vec<(&str, &FnDecl)> = file
            .items
            .iter()
            .filter_map(|item| match &item.kind {
                ItemKind::Fn(f) => Some((f.name.name.as_str(), f)),
                _ => None,
            })
            .collect();
        let mut found: HashSet<String> = HashSet::default();
        loop {
            let mut grew = false;
            for (name, f) in &fns {
                if found.contains(*name) {
                    continue;
                }
                let mut reads = false;
                for stmt in &f.body.stmts {
                    crate::analysis::walk_stmt(stmt, &mut |node| {
                        let crate::analysis::Node::Expr(e) = node else { return };
                        match &e.kind {
                            ExprKind::Field(base, _) | ExprKind::OptField(base, _) if matches!(&base.kind, ExprKind::Name(t) if observable(t)) =>
                            {
                                reads = true;
                            }
                            ExprKind::Call(call)
                                if matches!(&call.callee.kind, ExprKind::Name(n)
                                    if found.contains(n.as_str()) || self.out.model_fns.contains(n.as_str())) =>
                            {
                                reads = true;
                            }
                            _ => {}
                        }
                    });
                }
                if reads {
                    found.insert((*name).to_string());
                    grew = true;
                }
            }
            if !grew {
                return found;
            }
        }
    }

    fn model_write(&mut self, def: DefId, class: &ClassDef, field: &Ident, through_self: bool) {
        let owner = &self.out.defs[def].name;
        let inside = self.member_fn.as_ref().is_some_and(|f| f.split('$').next() == Some(owner.as_str()));
        if class.constants.contains(&field.name) && !(self.in_init && through_self) {
            self.report(
                Diagnostic::error(
                    "B0403",
                    field.span,
                    format!("cannot assign to `{}`: it is a `let`", field.name),
                )
                .label("set once, in `init`")
                .help(format!("declare it `var {}`", field.name))
                .spec("49-classes-and-observable-models"),
            );
        } else if class.actor && !through_self {
            // An actor's state changes only in its own methods (Swift's isolation): a write
            // from outside would race the calls it queues.
            self.report(
                Diagnostic::error(
                    "B0404",
                    field.span,
                    format!("`{}` is an actor's: it changes only inside `{owner}`", field.name),
                )
                .label("actor-isolated")
                .help(format!("call a method of `{owner}` that changes it"))
                .spec("8-effects-tasks-and-concurrency"),
            );
        } else if class.sealed.contains(&field.name) && !inside {
            self.report(
                Diagnostic::error(
                    "B0404",
                    field.span,
                    format!("`{}` is assigned only inside `{owner}`", field.name),
                )
                .label("`private(set)` (or `private`)")
                .help(format!("call a method of `{owner}` that changes it"))
                .spec("49-classes-and-observable-models"),
            );
        }
    }

    /// `next[keyPath: key] = value` (Swift's, on a value type): a `var`'s or a `@State`'s copy
    /// with the field `key` names set. `false` for any other target.
    fn assign_key_path(&mut self, a: &AssignStmt) -> bool {
        let ExprKind::KeyPathIndex(object, key) = &a.target.kind else { return false };
        let field = self.expr(&a.target, None);
        let ExprKind::Name(name) = &object.kind else {
            self.report(
                Diagnostic::error("B0403", object.span, "a key path writes a `var` or a `@State`")
                    .label("not a name")
                    .help("copy it first: `var next = value`, then `next[keyPath: key] = …`")
                    .spec("44-structs"),
            );
            self.expr(&a.value, Some(&field));
            return true;
        };
        let Some(local) = self.lookup(name) else {
            self.expr(&a.value, Some(&field));
            return true;
        };
        let local = self.narrowed_state(local).unwrap_or(local);
        let info = self.out.locals[local].clone();
        if !matches!(info.kind, LocalKind::Var | LocalKind::State) {
            self.report(
                Diagnostic::error(
                    "B0403",
                    object.span,
                    format!("cannot assign to `{name}`: it is immutable"),
                )
                .label("immutable")
                .with_label(info.span, "declared here")
                .help(format!("copy it into a `var`: `var next = {name}`"))
                .spec("44-structs"),
            );
        } else if info.kind == LocalKind::Var && info.frame != self.frames.len() - 1 {
            self.var_captured(&info, a.target.span);
        }
        // Swift's rule: only a `WritableKeyPath` writes; a `KeyPath` (or one of a `let`) reads.
        if let Some(Ty::KeyPath(root, value, false)) = self.out.types.get(&key.id).map(|t| self.resolve(t)) {
            let shown = self.show(&Ty::KeyPath(root.clone(), value.clone(), false));
            // The segment that does not write: the first one that is not a struct's stored `var`.
            let field = match &key.kind {
                ExprKind::KeyPath { path, .. } => {
                    let mut at = self.resolve(&root);
                    let mut found = path.last().map(|f| f.name.clone());
                    for segment in path {
                        if let Ty::Option(inner) = at {
                            at = self.resolve(&inner);
                        }
                        let Ty::Adt(def, args) = &at else { break };
                        let Some(f) =
                            self.out.defs[*def].fields().iter().find(|f| f.name == segment.name).cloned()
                        else {
                            break;
                        };
                        if !f.mutable || self.out.defs[*def].class.is_some() {
                            found = Some(segment.name.clone());
                            break;
                        }
                        at = self.resolve(&substitute(&f.ty, args));
                    }
                    found
                }
                _ => None,
            };
            let help = match &field {
                Some(field) => {
                    format!("declare it `var {field}`; a `let` is set once, when the struct is made")
                }
                None => format!(
                    "take a `WritableKeyPath<{}, {}>`",
                    self.show(&root).trim_matches('`'),
                    self.show(&value).trim_matches('`')
                ),
            };
            self.report(
                Diagnostic::error(
                    "B0403",
                    key.span,
                    format!("cannot assign through {shown}: it is read-only"),
                )
                .label(match &field {
                    Some(field) => format!("`{field}` is a `let`"),
                    None => "a `KeyPath` reads; a `WritableKeyPath` writes".to_string(),
                })
                .help(help)
                .spec("44-structs"),
            );
        }
        match a.op {
            AssignOp::Set => {
                self.expr(&a.value, Some(&field));
            }
            // `next[keyPath: key] += 1`, as on any place.
            op => {
                let value = self.expr(&a.value, Some(&field));
                // `&=`, `|=`, `^=`, `<<=`, `>>=` take an `Int`.
                let numeric = if op.is_bitwise() {
                    matches!(self.resolve(&field), Ty::Int | Ty::Unknown)
                } else {
                    matches!(self.resolve(&field), Ty::Int | Ty::Float | Ty::Unknown)
                };
                let text = op == AssignOp::Add && matches!(self.resolve(&field), Ty::Str | Ty::List(_));
                if !numeric && !text {
                    self.report(
                        Diagnostic::error(
                            "B0201",
                            a.span,
                            format!("`{}` needs a number, found {}", op.text(), self.show(&value)),
                        )
                        .label("not a number")
                        .help("`+=` and the others add numbers; a `String` takes `+=` of a `String`, a list `+=` of a list")
                        .spec("61-precedence-high-to-low"),
                    );
                }
            }
        }
        let state = info.kind == LocalKind::State;
        if state {
            self.frames.last_mut().expect("a frame").written.insert(local);
        }
        self.out.assigns.insert(a.span, AssignRes::KeyPath { local, state });
        true
    }

    /// `Counter.count = v` (`+=`, …): a type's `static var` (`T$$count`), the file's own to write.
    fn assign_static(&mut self, a: &AssignStmt) -> bool {
        let ExprKind::Field(object, member) = &a.target.kind else { return false };
        let ExprKind::Name(type_name) = &object.kind else { return false };
        if self.lookup(type_name).is_some() || !self.type_names.contains_key(type_name.as_str()) {
            return false;
        }
        let name = crate::extensions::mangle(crate::extensions::key(type_name), &member.name, true);
        let Some(local) = self.lookup(&name) else { return false };
        let info = self.out.locals[local].clone();
        let target = self.expr(&a.target, None);
        if info.kind != LocalKind::Var {
            self.report(
                Diagnostic::error("B0403", a.target.span, format!("cannot assign to `{type_name}.{}`", member.name))
                    .label("a `static let`, or another file's `static var`")
                    .help(format!(
                        "declare it `static var`; another file changes it through a `static func` of `{type_name}`"
                    ))
                    .spec("43-soundness-rules"),
            );
            self.expr(&a.value, Some(&target));
            return true;
        }
        self.used(&name, member.span);
        if info.frame != self.frames.len() - 1 {
            self.var_captured(&info, a.target.span);
        }
        let value = self.expr(&a.value, Some(&target));
        if !self.coerce(&value, &target) {
            self.mismatch(a.value.span, &value, &target);
        }
        self.out.assigns.insert(a.span, AssignRes::Var { local, fields: Vec::new() });
        true
    }

    fn assign(&mut self, a: &AssignStmt) {
        // `_ = f()` (Swift's discard): the value is computed and dropped, nothing is assigned.
        if is_discard(a) {
            self.expr(&a.value, None);
            return;
        }
        if self.assign_setter(a) || self.assign_subscript(a) {
            return;
        }
        if self.assign_key_path(a) {
            return;
        }
        if self.assign_place(a) || self.assign_static(a) {
            return;
        }
        let mut fields = Vec::new();
        let mut root = &a.target;
        while let ExprKind::Field(inner, name) = &root.kind {
            fields.push(name.name.clone());
            root = inner;
        }
        fields.reverse();
        let ExprKind::Name(name) = &root.kind else { return };
        self.out.assign_targets.insert(root.id);
        let Some(local) = self.lookup(name) else {
            // A class's field through an expression (`Sheet.shared.open = true`, a static computed `shared`): written in the object
            // the expression gives, the value checked against the field's type.
            if let ExprKind::Field(object, field) = &a.target.kind
                && let recv = self.expr(object, None)
                && let Ty::Adt(def, args) = self.resolve(&recv)
                && let Some(class) = self.out.defs[def].class.clone()
                && let Some(declared) =
                    self.out.defs[def].fields().iter().find(|f| f.name == field.name).cloned()
            {
                self.model_write(def, &class, field, false);
                let ty = substitute(&declared.ty, &args);
                let value = self.expr(&a.value, Some(&ty));
                if a.op == AssignOp::Set && !self.coerce(&value, &ty) {
                    self.mismatch(a.value.span, &value, &ty);
                }
                self.out.types.entry(a.target.id).or_insert(ty);
                self.out.assigns.insert(a.span, AssignRes::Member { observable: class.observable });
                return;
            }
            // Through a type's static member (`Session.shared.beforeSignOut = { await leave() }`): the value is checked against the
            // place's type, as any other assignment's is, so a closure there is the function the place holds (an async one is no
            // task fired where it is written).
            let target = self.expr(&a.target, None);
            let expected = (!matches!(target, Ty::Unknown)).then_some(&target);
            let value = self.expr(&a.value, expected);
            if expected.is_some() && a.op == AssignOp::Set && !self.coerce(&value, &target) {
                self.mismatch(a.value.span, &value, &target);
            }
            return;
        };
        // `report = none` inside `if report != none { … }`: the write is the state's.
        let local = self.narrowed_state(local).unwrap_or(local);
        let info = self.out.locals[local].clone();
        // A field of a TS value (an expo-video player, a DOM node): TS's own object.
        let mut through = info.ty.clone();
        let mut foreign = false;
        for field in &fields {
            match self.resolve(&through) {
                Ty::Foreign(_) => {
                    foreign = true;
                    break;
                }
                // A TS-declared type Bloom reads (a TS call's inferred result): still TS's object.
                // A prop stays its parent's, whatever its type.
                Ty::Adt(def, _)
                    if info.kind != LocalKind::Prop
                        && matches!(self.out.defs[def].origin, Origin::Ts { .. }) =>
                {
                    foreign = true;
                    break;
                }
                Ty::Adt(def, args) => match self.out.defs[def].fields().iter().find(|f| f.name == *field) {
                    Some(f) => through = substitute(&f.ty, &args),
                    None => break,
                },
                _ => break,
            }
        }
        if foreign && info.kind != LocalKind::State {
            if info.kind == LocalKind::Var && info.frame != self.frames.len() - 1 {
                self.var_captured(&info, a.target.span);
            }
            self.expr(&a.target, None);
            self.boundary(&a.value, None);
            self.out.assigns.insert(a.span, AssignRes::Foreign);
            return;
        }
        // A deferred `let`'s assignment (`deferred_flow` holds it to once per path).
        let deferred =
            a.op == AssignOp::Set && self.mutating_receiver.is_none() && self.deferred_lets.contains(&local);
        let mutable = deferred || matches!(info.kind, LocalKind::State | LocalKind::Var | LocalKind::Ref);
        if !mutable {
            let identity = info.kind == LocalKind::Hook
                && self.out.transparent_field(&info.ty).is_some()
                && matches!(&info.ty, Ty::Adt(def, _) if self.out.defs[*def].name == "UniqueID");
            let help = match info.kind {
                _ if identity => {
                    "a `UniqueID` is the view's identity for its life; keep a `@State var` of another type for a value that changes"
                        .to_string()
                }
                LocalKind::Let | LocalKind::Derived => format!(
                    "declare it with `var {name} = …` (in a function) or make it `@state {name} = …` (in a view)"
                ),
                LocalKind::Prop => {
                    "a prop is its parent's: take a binding (`Binding<T>`) or a callback to change it"
                        .to_string()
                }
                _ => "only a `@state` or a `var` can be assigned".to_string(),
            };
            self.report(
                Diagnostic::error(
                    "B0403",
                    a.target.span,
                    match self.mutating_receiver {
                        Some(true) => format!("cannot use a mutating member on `{name}`: it is immutable"),
                        Some(false) => format!("cannot pass `{name}` as `inout`: it is immutable"),
                        None => format!("cannot assign to `{name}`: it is immutable"),
                    },
                )
                .label("immutable")
                .with_label(info.span, "declared here")
                .help(help)
                .spec("43-soundness-rules"),
            );
        }
        if info.kind == LocalKind::Var && info.frame != self.frames.len() - 1 {
            self.var_captured(&info, a.target.span);
        }
        // The place's type, field by field.
        let place_ty = {
            let mut ty = info.ty.clone();
            for (index, field) in fields.iter().enumerate() {
                ty = match self.resolve(&ty) {
                    Ty::Adt(def, args) => match self.out.defs[def].fields().iter().find(|f| f.name == *field)
                    {
                        Some(f) => {
                            let f = f.clone();
                            self.struct_let_write(def, &f, a.target.span, index == 0 && name == "self");
                            substitute(&f.ty, &args)
                        }
                        None => {
                            self.expr(&a.target, None);
                            Ty::Unknown
                        }
                    },
                    _ => {
                        self.expr(&a.target, None);
                        Ty::Unknown
                    }
                };
            }
            ty
        };
        if self.out.forwarded_refs.contains(&local) {
            self.forwarded_read(name, a.target.span);
        } else if info.kind == LocalKind::Ref && self.frames.last().is_some_and(|f| f.render) {
            self.ref_in_render(name, a.target.span);
        }
        if info.kind == LocalKind::State
            && (self.frames.last().is_some_and(|f| f.render)
                || self.hook_frame == Some(self.frames.len() - 1))
        {
            self.report(
                Diagnostic::error(
                    "B0401",
                    a.target.span,
                    format!("`{name}` is written while the view draws"),
                )
                .label("a state changes in an event, not in the body or a derived value")
                .help("write it in a handler (`fn`, `.onPress { … }`) or a `.task { … }`")
                .spec("73-reactivity-compile-time"),
            );
        }
        let reads_self = reads_name(&a.value, name);
        match a.op {
            AssignOp::Set => {
                self.expr(&a.value, Some(&place_ty));
            }
            // `p += q` of a type with `static func +=` (Swift's), or with `static func +`:
            // `p = T$$addAssign(p, q)` (its `inout` gives `p` back), or `p = T$$add(p, q)`.
            op if matches!(self.resolve(&place_ty), Ty::Adt(..))
                && let Some(base) = op.text().strip_suffix('=')
                && let Some((func, f)) = self
                    .operator_fn(&place_ty, op.text(), false, a.span)
                    .or_else(|| self.operator_fn(&place_ty, base, false, a.span)) =>
            {
                let value = self.expr(&a.value, Some(&f.params[1].ty));
                if !self.coerce(&value, &f.params[1].ty) {
                    self.mismatch(a.value.span, &value, &f.params[1].ty);
                }
                if !matches!(self.resolve(&f.ret), Ty::Unit) && !self.coerce(&f.ret, &place_ty) {
                    self.mismatch(a.span, &f.ret, &place_ty);
                }
                self.out.assign_operators.insert(a.span, func);
            }
            op => {
                let value = self.expr(&a.value, Some(&place_ty));
                // `&=`, `|=`, `^=`, `<<=`, `>>=` take an `Int`.
                let numeric = if op.is_bitwise() {
                    matches!(self.resolve(&place_ty), Ty::Int | Ty::Unknown)
                } else {
                    matches!(self.resolve(&place_ty), Ty::Int | Ty::Float | Ty::Unknown)
                };
                // `s += "x"` of a string, and Swift's `xs += [x]` of an array.
                let text = op == AssignOp::Add && matches!(self.resolve(&place_ty), Ty::Str | Ty::List(_));
                if !numeric && !text {
                    self.report(
                        Diagnostic::error(
                            "B0201",
                            a.span,
                            format!("`{}` needs a number, found {}", op.text(), self.show(&value)),
                        )
                        .label("not a number")
                        .help("`+=` and the others add numbers; a `String` takes `+=` of a `String`, a list `+=` of a list")
                        .spec("61-precedence-high-to-low"),
                    );
                }
            }
        }
        let functional = reads_self || a.op != AssignOp::Set || !fields.is_empty();
        let res = if info.kind == LocalKind::State {
            self.frames.last_mut().expect("a frame").written.insert(local);
            AssignRes::State { local, fields, functional }
        } else {
            AssignRes::Var { local, fields }
        };
        self.out.assigns.insert(a.span, res);
    }

    /// `&x`, an `inout` parameter's argument: a place of exactly the parameter's type, written
    /// back when the call returns (`CheckResult::inouts`).
    fn inout_arg(&mut self, expr: &Expr, place: &Expr, expected: Option<&Ty>) -> Ty {
        let ty = self.expr(place, None);
        if !self.inout_allowed.remove(&expr.id) {
            self.report(
                Diagnostic::error(
                    "B0406",
                    expr.span,
                    "`&` passes a place to an `inout` parameter, and this is none",
                )
                .label("not an `inout` parameter's argument")
                .help("pass the value itself, without `&`")
                .fix(Span::new(expr.span.start, place.span.start), "")
                .spec("5-values-functions-and-closures"),
            );
            return ty;
        }
        // Swift's `inout` is invariant: the place holds exactly the parameter's type. A
        // `[String: V]` place given for a generic `[K: V]` is passed as a `Map` and written back
        // as an object (`DictBridge`).
        if let Some(want) = expected
            && !self.unify(&ty, want)
        {
            match self.dict_bridge(&ty, want) {
                Some(bridge @ DictBridge::ToDict { optional: false }) => {
                    self.out.dict_bridges.insert(expr.id, bridge);
                }
                _ => self.mismatch(place.span, &ty, want),
            }
        }
        let target = AssignStmt {
            target: place.clone(),
            op: AssignOp::Set,
            value: Expr { id: ExprId(u32::MAX), kind: ExprKind::Error, span: place.span },
            span: expr.span,
        };
        self.mutating_receiver = Some(false);
        self.assign(&target);
        self.mutating_receiver = None;
        match self.out.assigns.remove(&expr.span) {
            Some(res) => {
                self.out.inouts.insert(expr.id, res);
            }
            None => {
                self.report(
                    Diagnostic::error("B0403", place.span, "an `inout` argument is a `var`'s place")
                        .label("not a `var`")
                        .help("copy it into a `var` first: `var next = …`, then pass `&next`")
                        .spec("43-soundness-rules"),
                );
            }
        }
        ty
    }

    /// A ref is read and written in handlers, effects and tasks; while the view draws
    /// it would not be what the next render sees.
    /// `resetViewerState({ clearCachedData })` where TS takes the argument unchecked: Bloom reads
    /// `{ clearCachedData }` as a closure (`() => clearCachedData`), JS as an object.
    fn shorthand_closure(&mut self, c: &Closure, span: Span) {
        let Some(StmtKind::Expr(Expr { kind: ExprKind::Name(name), .. })) = c.body.first().map(|s| &s.kind)
        else {
            return;
        };
        self.report(
            Diagnostic::error("B0201", span, format!("`{{ {name} }}` is a closure, not an object"))
                .label(format!(
                    "a closure returning `{name}` (`() => {name}`), passed where TS takes a value"
                ))
                .help(format!(
                    "write `{{ {name}: {name} }}` for an object, or `{{ () in {name} }}` for a closure"
                ))
                .spec("43-soundness-rules"),
        );
    }

    /// `@Forwarded let ref`: the caller's ref (a function or an object), only passed on.
    fn forwarded_read(&mut self, name: &str, span: Span) {
        self.report(
            Diagnostic::error("B0411", span, format!("`{name}` is a forwarded ref, only passed on"))
                .label("the caller's ref, filled by the view it is passed to")
                .help(format!("pass it on as is: `.ref({name})`; to call the view yourself, hold a `ViewRef` of your own"))
                .spec("73-reactivity-compile-time"),
        );
    }

    /// Whether a value of `ty` is never a function: an object, a value, a list, a generic's
    /// unsolved `T` (TS's `mutate(variables: TVariables)`); not a function type, an optional one,
    /// nor a type Bloom cannot read.
    fn takes_no_function(&self, ty: &Ty) -> bool {
        match self.resolve(ty) {
            Ty::Fn(_) | Ty::Foreign(_) | Ty::Unknown => false,
            Ty::Option(inner) => self.takes_no_function(&inner),
            _ => true,
        }
    }

    fn ref_in_render(&mut self, name: &str, span: Span) {
        self.report(
            Diagnostic::error("B0411", span, format!("`{name}` is a `@ref`, used while the view draws"))
                .label("a ref changes without a render, so the body would not follow it")
                .help("read or write it in a handler, an `effect` or a `.task`; make it `@state` to draw it; pass it to `.ref(x)` as is")
                .spec("73-reactivity-compile-time"),
        );
    }

    fn var_captured(&mut self, info: &Local, span: Span) {
        // A function's own `var`: its closures capture the binding, as Swift's do (JS's `let`).
        if self.capturable.contains(&info.span) {
            return;
        }
        self.report(
            Diagnostic::error(
                "B0402",
                span,
                format!("`{}` is a `var`, and a closure cannot capture it", info.name),
            )
            .label("captured here")
            .with_label(info.span, "declared here")
            .help("bind its value to a `let` before the closure, or make it `@state` (a function's own `var` may be captured; a view's render and a hook function's may not)")
            .spec("43-soundness-rules"),
        );
    }

    // ---- builders -------------------------------------------------------

    /// A builder's lines (spec 7.2): views, `if`, `match`, `for` and `let`.
    fn builder(&mut self, stmts: &[Stmt]) {
        // A branch of the body's root view (`if on { Row().task { … } } else { … }`): its own root view is the body's while it is
        // drawn, and takes a `.task` and an `.onChange` as the body's root does (each backend starts them with the branch).
        let root = std::mem::take(&mut self.branch_root);
        self.push();
        for stmt in stmts {
            if root && matches!(stmt.kind, StmtKind::Expr(_)) {
                self.task_allowed = true;
                self.builder_line(stmt);
                self.task_allowed = false;
            } else {
                self.builder_line(stmt);
            }
        }
        self.pop();
    }

    fn builder_line(&mut self, stmt: &Stmt) {
        match &stmt.kind {
            StmtKind::Let(_) => self.stmt(stmt),
            StmtKind::Expr(expr) => self.child(expr),
            StmtKind::For(f) => {
                if f.case || f.filter.is_some() {
                    self.report(
                        Diagnostic::error("B0106", f.pattern.span, "a view's `for` takes each element")
                            .label("`for case` and `where` are a statement's, not a builder's yet")
                            .help("filter the list first: `ForEach(items.filter { … })`, or `if case` inside")
                            .spec("71-a-view"),
                    );
                }
                let elem = self.iterable(&f.iter);
                self.push();
                self.bind_irrefutable(&f.pattern, &elem, LocalKind::Let);
                // A row: no stateful modifier is applied in it (one call per render, B0422).
                let site = self.modifier_site.take();
                self.builder(&f.body.stmts);
                self.modifier_site = site;
                self.pop();
            }
            _ => self.report(
                Diagnostic::error("B0504", stmt.span, "a builder line is a view")
                    .label("not a view, `if`, `for`, `match` or `let`")
                    .help("do this in a handler (`fn`, `.onPress { … }`); a builder only lists children")
                    .spec("72-builders-modifiers-and-tokens"),
            ),
        }
    }

    /// One child: a view, an optional view, a list of views, or a builder `if`/`match`.
    fn child(&mut self, expr: &Expr) {
        match &expr.kind {
            ExprKind::If(if_expr) => {
                // A root `if` (the body's, or a root branch's): each branch's view is a root too.
                let root = std::mem::take(&mut self.task_allowed);
                self.record(expr, Ty::View(None));
                self.push();
                self.cond(&if_expr.cond);
                self.branch_root = root;
                self.builder(&if_expr.then.stmts);
                self.pop();
                // The `else` narrows where the test fails, as an `if`'s value does
                // (`if item.origin == "server" { … } else { item.draft }`).
                self.push();
                if let Cond::Expr(test) = &if_expr.cond {
                    self.narrow(test, BinaryOp::Eq, BinaryOp::Or);
                }
                match if_expr.otherwise.as_deref() {
                    Some(Else::If(next)) => {
                        self.task_allowed = root;
                        self.child(next);
                        self.task_allowed = false;
                    }
                    Some(Else::Block(block)) => {
                        self.branch_root = root;
                        self.builder(&block.stmts);
                    }
                    None => {}
                }
                self.pop();
            }
            ExprKind::Match(m) => {
                let root = std::mem::take(&mut self.task_allowed);
                self.record(expr, Ty::View(None));
                self.match_arms(m, expr.span, &mut |checker, body| match body {
                    ArmBody::Expr(e) => {
                        checker.task_allowed = root;
                        checker.child(e);
                        checker.task_allowed = false;
                        Ty::View(None)
                    }
                    ArmBody::Block(b) => {
                        checker.branch_root = root;
                        checker.builder(&b.stmts);
                        Ty::View(None)
                    }
                });
            }
            _ => {
                // A child may be absent (`on ? Icon(i) : none`): nothing is drawn, as TS's `Child` allows.
                let optional = Ty::Option(Box::new(Ty::View(None)));
                self.child_slots.insert(expr.id);
                // `[rowView, c ? sheet : none]`: a list literal's items are children too.
                let list = Ty::List(Box::new(optional.clone()));
                let want = if matches!(expr.kind, ExprKind::List(_)) { list } else { optional };
                self.expr(expr, Some(&want));
            }
        }
    }

    fn record(&mut self, expr: &Expr, ty: Ty) {
        self.out.types.insert(expr.id, ty.clone());
        self.span_type((expr.span, ty));
    }

    // ---- patterns -------------------------------------------------------

    fn bind_irrefutable(&mut self, pattern: &Pattern, ty: &Ty, kind: LocalKind) -> Vec<LocalId> {
        let mut locals = Vec::new();
        self.bind(pattern, ty, &kind, &mut locals);
        let row = vec![self.to_pat(pattern)];
        let ty = self.zonk(ty);
        if !matches!(pattern.kind, PatternKind::Bind(_) | PatternKind::Wildcard)
            && !matches!(ty, Ty::Unknown | Ty::Foreign(_))
        {
            let missing = exhaust::missing(&[row], &ty, &self.out.defs);
            if !missing.is_empty() {
                self.report(
                    Diagnostic::error("B0304", pattern.span, "this pattern may not match")
                        .label(format!("it does not match {}", missing.join(", ")))
                        .help("use `if let` or `match` for a pattern that can fail")
                        .spec("45-enums-option-and-result"),
                );
            }
        }
        locals
    }

    /// Declares the names `pattern` binds, checking it against `ty`.
    fn bind(&mut self, pattern: &Pattern, ty: &Ty, kind: &LocalKind, locals: &mut Vec<LocalId>) {
        self.out.pattern_tys.insert(pattern.span, ty.clone());
        let resolved = self.resolve(ty);
        match &pattern.kind {
            PatternKind::Wildcard => {}
            PatternKind::Bind(name) => {
                let local = self.declare(name, ty.clone(), kind.clone());
                self.out.pattern_locals.insert(name.span, local);
                locals.push(local);
            }
            PatternKind::Literal(expr) => {
                self.expr(expr, Some(ty));
            }
            // `2..<5`: bounds of the value's type, which orders (a number, a string).
            PatternKind::Range { lo, hi, .. } => {
                if !matches!(
                    resolved,
                    Ty::Int | Ty::Float | Ty::Str | Ty::Unknown | Ty::Var(_) | Ty::Foreign(_)
                ) {
                    self.pattern_mismatch(pattern, "a range", &resolved);
                }
                for bound in [lo, hi].into_iter().flatten() {
                    self.expr(bound, Some(ty));
                }
            }
            PatternKind::None => {
                if !matches!(resolved, Ty::Option(_) | Ty::Unknown | Ty::Var(_)) {
                    self.pattern_mismatch(pattern, "`none`", &resolved);
                }
            }
            PatternKind::Tuple(items) => {
                let tys = match &resolved {
                    Ty::Tuple(tys, _) if tys.len() == items.len() => tys.clone(),
                    Ty::Unknown | Ty::Foreign(_) => vec![resolved.clone(); items.len()],
                    Ty::Var(_) => {
                        let tys: Vec<Ty> = items.iter().map(|_| self.fresh()).collect();
                        self.unify(&resolved, &Ty::tuple(tys.clone()));
                        tys
                    }
                    _ => {
                        self.pattern_mismatch(pattern, &format!("a tuple of {}", items.len()), &resolved);
                        vec![Ty::Unknown; items.len()]
                    }
                };
                for (item, ty) in items.iter().zip(tys) {
                    self.bind(item, &ty, kind, locals);
                }
            }
            PatternKind::Record(fields) => {
                for (name, sub) in fields {
                    let field_ty = match &resolved {
                        Ty::Adt(def, args) => {
                            match self.out.defs[*def].fields().iter().find(|f| f.name == name.name) {
                                Some(f) => substitute(&f.ty, args),
                                None => {
                                    self.unknown_field(name, &resolved);
                                    Ty::Unknown
                                }
                            }
                        }
                        Ty::Foreign(text) => foreign_field(text, &name.name),
                        Ty::Unknown => Ty::Unknown,
                        _ => {
                            self.pattern_mismatch(pattern, "a struct", &resolved);
                            Ty::Unknown
                        }
                    };
                    match sub {
                        Some(sub) => self.bind(sub, &field_ty, kind, locals),
                        None => {
                            let local = self.declare(name, field_ty, kind.clone());
                            self.out.pattern_locals.insert(name.span, local);
                            locals.push(local);
                        }
                    }
                }
            }
            PatternKind::Or(alternatives) => {
                for alternative in alternatives {
                    let before = locals.len();
                    self.bind(alternative, ty, kind, locals);
                    if locals.len() > before {
                        self.report(
                            Diagnostic::error(
                                "B0303",
                                alternative.span,
                                "the alternatives of `|` bind no names in phase 0",
                            )
                            .label("a name bound here")
                            .help("write one `case` per alternative that binds")
                            .spec("45-enums-option-and-result"),
                        );
                    }
                }
            }
            PatternKind::Case { ty: qualifier, name, args } => {
                let payload = self.case_payload(pattern, qualifier.as_ref(), name, &resolved);
                let Some(payload) = payload else {
                    for arg in args.iter().flatten() {
                        self.bind(arg, &Ty::Unknown, kind, locals);
                    }
                    return;
                };
                if let Some(args) = args {
                    if args.len() != payload.len() {
                        self.report(
                            Diagnostic::error(
                                "B0303",
                                pattern.span,
                                format!(
                                    "`.{}` carries {} value(s), not {}",
                                    name.name,
                                    payload.len(),
                                    args.len()
                                ),
                            )
                            .label("wrong number of patterns")
                            .help(if payload.is_empty() {
                                format!("write `.{}` without parentheses", name.name)
                            } else {
                                format!("write {} pattern(s), `_` for one you skip", payload.len())
                            })
                            .spec("45-enums-option-and-result"),
                        );
                    }
                    for (arg, ty) in args.iter().zip(payload.iter().chain(std::iter::repeat(&Ty::Unknown))) {
                        self.bind(arg, ty, kind, locals);
                    }
                }
            }
        }
    }

    /// The payload types of the case `name` of `ty`, or `None` after reporting.
    fn case_payload(
        &mut self,
        pattern: &Pattern,
        qualifier: Option<&Ident>,
        name: &Ident,
        ty: &Ty,
    ) -> Option<Vec<Ty>> {
        match ty {
            Ty::Option(inner) => match name.name.as_str() {
                "some" => Some(vec![(**inner).clone()]),
                "none" => Some(vec![]),
                _ => {
                    self.unknown_case(name, &["some", "none"], ty);
                    None
                }
            },
            Ty::Result(ok, err) => match result_case(&name.name) {
                Some("ok") => Some(vec![(**ok).clone()]),
                Some(_) => Some(vec![(**err).clone()]),
                None => {
                    self.unknown_case(name, &["ok", "err"], ty);
                    None
                }
            },
            Ty::Adt(def, args) if matches!(self.out.defs[*def].kind, DefKind::Enum(_)) => {
                let d = self.out.defs[*def].clone();
                if let Some(q) = qualifier
                    && q.name != d.name
                {
                    self.pattern_mismatch(pattern, &format!("`{}`", q.name), ty);
                    return None;
                }
                match d.variants().iter().find(|v| v.name == name.name) {
                    Some(v) => Some(v.payload.iter().map(|(_, t)| substitute(t, args)).collect()),
                    None => {
                        let names: Vec<&str> = d.variants().iter().map(|v| v.name.as_str()).collect();
                        self.unknown_case(name, &names, ty);
                        None
                    }
                }
            }
            Ty::Unknown => None,
            other => {
                self.pattern_mismatch(pattern, &format!("a case `.{}`", name.name), other);
                None
            }
        }
    }

    fn unknown_case(&mut self, name: &Ident, cases: &[&str], ty: &Ty) {
        let help = match closest(&name.name, cases.iter().copied()) {
            Some(near) => format!(
                "did you mean `.{near}`? the cases are {}",
                cases.iter().map(|c| format!("`.{c}`")).collect::<Vec<_>>().join(", ")
            ),
            None => format!(
                "the cases are {}",
                cases.iter().map(|c| format!("`.{c}`")).collect::<Vec<_>>().join(", ")
            ),
        };
        self.report(
            Diagnostic::error("B0216", name.span, format!("{} has no case `.{}`", self.show(ty), name.name))
                .label("no such case")
                .help(help)
                .spec("45-enums-option-and-result"),
        );
    }

    fn unknown_field(&mut self, name: &Ident, ty: &Ty) {
        let fields: Vec<String> = match self.resolve(ty) {
            Ty::Adt(def, _) => self.out.defs[def].fields().iter().map(|f| f.name.clone()).collect(),
            _ => Vec::new(),
        };
        // `VirtualList(posts, { post in post.title })`: the row is not the item.
        let row = matches!(self.resolve(ty), Ty::Adt(def, _) if self.out.defs[def].name.starts_with("VirtualListRow<"));
        let help = (row && name.name != "item" && name.name != "index")
            .then(|| {
                format!("a row is `{{ item, index }}`: the item's `{}` is `.item.{}`", name.name, name.name)
            })
            .or_else(|| {
                closest(&name.name, fields.iter().map(String::as_str))
                    .map(|near| format!("did you mean `{near}`?"))
            })
            .or_else(|| {
                (!fields.is_empty()).then(|| {
                    format!(
                        "its fields are {}",
                        fields.iter().map(|f| format!("`{f}`")).collect::<Vec<_>>().join(", ")
                    )
                })
            });
        self.report(
            Diagnostic::error("B0205", name.span, format!("{} has no field `{}`", self.show(ty), name.name))
                .label("no such field")
                .maybe_help(help)
                .help("match a field the type declares")
                .spec("44-structs"),
        );
    }

    fn pattern_mismatch(&mut self, pattern: &Pattern, what: &str, ty: &Ty) {
        self.report(
            Diagnostic::error("B0303", pattern.span, format!("{what} cannot match {}", self.show(ty)))
                .label(format!("the value is {}", self.show(ty)))
                .help("match a pattern of the value's type")
                .spec("45-enums-option-and-result"),
        );
    }

    /// A pattern in the exhaustiveness checker's terms.
    fn to_pat(&self, pattern: &Pattern) -> Pat {
        let ty = self.out.pattern_tys.get(&pattern.span).map(|t| self.zonk(t)).unwrap_or(Ty::Unknown);
        match &pattern.kind {
            PatternKind::Wildcard | PatternKind::Bind(_) => Pat::Wild,
            PatternKind::None => Pat::Ctor("none".into(), vec![]),
            // A range covers some values only, as a literal does.
            PatternKind::Range { .. } => {
                Pat::Lit(self.source[pattern.span.start as usize..pattern.span.end as usize].to_string())
            }
            PatternKind::Literal(expr) => match &expr.kind {
                ExprKind::Bool(b) => Pat::Ctor(b.to_string(), vec![]),
                ExprKind::Str { parts, .. } if matches!(ty, Ty::Strings(_)) => {
                    Pat::Ctor(format!("\"{}\"", plain_text(parts)), vec![])
                }
                ExprKind::Str { parts, .. } => Pat::Lit(format!("\"{}\"", plain_text(parts))),
                _ => Pat::Lit(self.source[expr.span.start as usize..expr.span.end as usize].to_string()),
            },
            PatternKind::Tuple(items) => {
                Pat::Ctor("tuple".into(), items.iter().map(|p| self.to_pat(p)).collect())
            }
            PatternKind::Record(fields) => match &ty {
                Ty::Adt(def, _) => {
                    let pats = self.out.defs[*def]
                        .fields()
                        .iter()
                        .map(|f| {
                            fields
                                .iter()
                                .find(|(name, _)| name.name == f.name)
                                .and_then(|(_, sub)| sub.as_ref())
                                .map_or(Pat::Wild, |sub| self.to_pat(sub))
                        })
                        .collect();
                    Pat::Ctor("struct".into(), pats)
                }
                _ => Pat::Wild,
            },
            PatternKind::Case { name, args, .. } => {
                let ctor = match (&ty, name.name.as_str()) {
                    (Ty::Result(..), case) if let Some(case) = result_case(case) => case.to_string(),
                    (Ty::Option(_), "some" | "none") => name.name.clone(),
                    _ => format!(".{}", name.name),
                };
                Pat::Ctor(ctor, args.iter().flatten().map(|p| self.to_pat(p)).collect())
            }
            // An alternative is expanded by the caller.
            PatternKind::Or(_) => Pat::Wild,
        }
    }

    /// The rows an arm contributes: one per alternative of `|`.
    fn rows(&self, pattern: &Pattern) -> Vec<Pat> {
        match &pattern.kind {
            PatternKind::Or(alternatives) => alternatives.iter().flat_map(|a| self.rows(a)).collect(),
            _ => vec![self.to_pat(pattern)],
        }
    }

    /// `lazy(() => import("./X"))` with React's `lazy` imported: a component whose props TS
    /// checks.
    fn lazy_props(&mut self, value: &Expr) -> Option<Ty> {
        let ExprKind::Call(call) = &value.kind else { return None };
        let ExprKind::Name(name) = &call.callee.kind else { return None };
        let local = self.lookup(name)?;
        if !matches!(self.out.locals[local].kind, LocalKind::Import { .. }) || name != "lazy" {
            return None;
        }
        let closure = match (call.args.as_slice(), &call.trailing) {
            ([arg], None) => match &arg.value.kind {
                ExprKind::Closure(c) => Some(c),
                // `lazy(loadReport)`: a loader of its own.
                _ => None,
            },
            ([], Some(c)) => Some(&**c),
            _ => return None,
        };
        // Whatever the loader gives, React's `lazy` makes a component of it. Its module, when
        // the loader is `import("./X")` or a chain on it (`import("pkg").then { m in … }`), is
        // TS's to read: the component's props are checked by the emitted
        // `satisfies ComponentProps<typeof X>`.
        let mut root = match closure.map(|c| c.body.as_slice()) {
            Some([Stmt { kind: StmtKind::Expr(body), .. }]) => Some(body),
            _ => None,
        };
        while let Some(expr) = root {
            match &expr.kind {
                ExprKind::Call(import) if matches!(&import.callee.kind, ExprKind::Name(n) if n == "import") =>
                {
                    if let [arg] = import.args.as_slice()
                        && let ExprKind::Str { parts, .. } = &arg.value.kind
                        && let [StrPart::Text(specifier)] = parts.as_slice()
                        && let Some(path) = ts::resolve(&self.path, specifier, self.options)
                    {
                        self.out.dependencies.insert(path);
                    }
                    break;
                }
                ExprKind::Call(call) => match &call.callee.kind {
                    ExprKind::Field(object, _) | ExprKind::OptField(object, _) => root = Some(&**object),
                    _ => break,
                },
                ExprKind::Await(inner) | ExprKind::Paren(inner) => root = Some(&**inner),
                _ => break,
            }
        }
        // Its loader is wrapped (`lazyLoader`): a module's Bloom view becomes a component, so the
        // loader's result is no longer held to `lazy`'s own (a view is not a React component).
        if let Some(closure) = closure {
            self.out.lazy_calls.insert(value.id);
            if let [Stmt { kind: StmtKind::Expr(body), .. }] = closure.body.as_slice() {
                self.out.foreign_checks.remove(&body.id);
            }
        }
        Some(Ty::Foreign("".into()))
    }

    // ---- control flow ---------------------------------------------------

    /// `if x != none { … }` (also `none != x`, and each side of `&&`): `x` is present in
    /// the block, as TS narrows it. Locals read as themselves only (not `@ref`/`@state`).
    fn narrow_present(&mut self, expr: &Expr) {
        self.narrow(expr, BinaryOp::Ne, BinaryOp::And);
    }

    /// `test` (`!=` joined by `&&`, or `==` joined by `||` for a guard that exits) holding
    /// for `name … none`: the name is present after it.
    fn narrow(&mut self, expr: &Expr, test: BinaryOp, join: BinaryOp) {
        // `(x != none) ? x : d`: through parentheses.
        if let ExprKind::Paren(inner) = &expr.kind {
            return self.narrow(inner, test, join);
        }
        // `!(x == "a")`: what holds is the inner test's other branch.
        if let ExprKind::Unary(UnaryOp::Not, inner) = &expr.kind {
            let flip = |op| if op == BinaryOp::Ne { BinaryOp::Eq } else { BinaryOp::Ne };
            let other = if join == BinaryOp::And { BinaryOp::Or } else { BinaryOp::And };
            return self.narrow(inner, flip(test), other);
        }
        let ExprKind::Binary(op, lhs, rhs) = &expr.kind else { return };
        // Where the test holds (`test` is `!=`: the branch that runs when it is true).
        let holds = test == BinaryOp::Ne;
        match op {
            op if *op == join => {
                self.narrow(lhs, test, join);
                self.narrow(rhs, test, join);
            }
            // `mode == "adaptive" || mode == "system"` holding: `mode` is one of the two.
            BinaryOp::And | BinaryOp::Or => self.narrow_any_of(expr, holds),
            // `rows.kind == "sources"` (where `!= none` would narrow) on a TS discriminated
            // union: `rows` is that member there, as TS narrows it; where `rows.kind !=
            // "sources"` holds, it is the other member. A literal union (`mode == "system"`) is
            // that value, or the others.
            BinaryOp::Eq | BinaryOp::Ne if literal_side(lhs, rhs).is_some() => {
                let (subject, value) = literal_side(lhs, rhs).expect("checked");
                let equal = (*op == BinaryOp::Eq) == holds;
                if equal {
                    self.narrow_tag(expr.id, subject, &value);
                } else {
                    self.narrow_tag_except(expr.id, subject, &value);
                }
                self.narrow_strings(subject, &[value], equal);
            }
            op if *op == test => {
                let subject = match (&lhs.kind, &rhs.kind) {
                    (_, ExprKind::None) => lhs,
                    (ExprKind::None, _) => rhs,
                    _ => return,
                };
                if !matches!(subject.kind, ExprKind::Name(_)) {
                    self.narrow_path(subject);
                    return;
                }
                let ExprKind::Name(name) = &subject.kind else { return };
                let Some(NameRes::Local(original)) = self.out.names.get(&subject.id).cloned() else { return };
                // A `@State` too: its value is the render's, as a `let`'s is (a write in a handler
                // is read again only after it, which is B0410).
                if !matches!(
                    self.out.locals[original].kind,
                    LocalKind::Let
                        | LocalKind::Param
                        | LocalKind::Prop
                        | LocalKind::Derived
                        | LocalKind::Hook
                        | LocalKind::State
                ) {
                    return;
                }
                let Ty::Option(inner) = self.resolve(&self.out.locals[original].ty.clone()) else { return };
                let ident = Ident { name: name.clone(), span: self.out.locals[original].span };
                let narrowed = self.declare(&ident, *inner, LocalKind::Let);
                self.narrowed_at(subject.id, narrowed, original);
            }
            _ => {}
        }
    }

    /// `x == "a" || x == "b"` holding (`holds`; or `x != "a" && x != "b"` not holding): a
    /// literal union `x` is one of those values.
    fn narrow_any_of(&mut self, expr: &Expr, holds: bool) {
        let ExprKind::Binary(any, ..) = &expr.kind else { return };
        let mut leaves = Vec::new();
        any_leaves(expr, *any, &mut leaves);
        let mut subject: Option<(&Expr, LocalId)> = None;
        let mut values = Vec::new();
        for leaf in leaves {
            let ExprKind::Binary(op @ (BinaryOp::Eq | BinaryOp::Ne), lhs, rhs) = &leaf.kind else { return };
            let Some((side, value)) = literal_side(lhs, rhs) else { return };
            if (*op == BinaryOp::Eq) != holds {
                return;
            }
            // One name throughout (`&&` narrows its right side by its left, so each `mode` may
            // read another local of that name).
            let Some(NameRes::Local(local)) = self.out.names.get(&side.id).cloned() else { return };
            match subject {
                Some((_, first)) if self.out.locals[first].name != self.out.locals[local].name => return,
                None => subject = Some((side, local)),
                _ => {}
            }
            values.push(value);
        }
        if let Some((side, _)) = subject {
            self.narrow_strings(side, &values, true);
        }
    }

    /// A name of a literal union narrowed to `values` (`keep`) or to its other values: declared
    /// again with that union, as `!= none` narrows an optional.
    fn narrow_strings(&mut self, subject: &Expr, values: &[String], keep: bool) {
        let ExprKind::Name(name) = &subject.kind else { return };
        let Some(NameRes::Local(original)) = self.out.names.get(&subject.id).cloned() else { return };
        if !matches!(
            self.out.locals[original].kind,
            LocalKind::Let
                | LocalKind::Param
                | LocalKind::Prop
                | LocalKind::Derived
                | LocalKind::Hook
                | LocalKind::State
        ) {
            return;
        }
        // What it is here (an earlier test of the same condition may have narrowed it).
        let current = self.lookup(name).unwrap_or(original);
        let (set, optional) = match self.resolve(&self.out.locals[current].ty.clone()) {
            Ty::Strings(set) if !set.token => (set, false),
            Ty::Option(inner) => match self.resolve(&inner) {
                Ty::Strings(set) if !set.token => (set, true),
                Ty::Foreign(text) => {
                    return self.narrow_foreign_union(subject, name, original, &text, true, values, keep);
                }
                _ => return,
            },
            Ty::Foreign(text) => {
                return self.narrow_foreign_union(subject, name, original, &text, false, values, keep);
            }
            _ => return,
        };
        let left: Vec<String> = set.values.iter().filter(|v| values.contains(v) == keep).cloned().collect();
        if left.is_empty() || left.len() == set.values.len() {
            return;
        }
        let shown = left.iter().map(|v| format!("{v:?}")).collect::<Vec<_>>().join(" | ");
        let narrowed = Ty::Strings(Rc::new(StrSet { name: shown, values: left, token: false }));
        // `x == "a"` holding: `x` is present too.
        let ty = if optional && !keep { Ty::Option(Box::new(narrowed)) } else { narrowed };
        let ident = Ident { name: name.clone(), span: self.out.locals[original].span };
        let local = self.declare(&ident, ty, LocalKind::Let);
        self.narrowed_at(subject.id, local, original);
    }

    /// A TS union of literals and plain types kept as it is (`width: Foreign<"number | '100%'">?`),
    /// tested against literals: where `width == "100%"` holds it is that literal; where it fails
    /// it is the other members, read as Bloom reads them (`number` is `Float`, so
    /// `width == "100%" ? "full" : width` gives the frame a `Float?`), as TS narrows it.
    #[allow(clippy::too_many_arguments)]
    fn narrow_foreign_union(
        &mut self,
        subject: &Expr,
        name: &str,
        original: LocalId,
        text: &str,
        optional: bool,
        values: &[String],
        keep: bool,
    ) {
        let Some(members) = ts_union_members(text) else { return };
        let absent = optional || members.iter().any(|m| matches!(m, UnionMember::Absent));
        let literal = |m: &UnionMember| match m {
            UnionMember::Literal(v) => Some(v.clone()),
            _ => None,
        };
        let ty = if keep {
            // `x == "100%"` holding: that literal, present.
            if !values.iter().all(|v| members.iter().any(|m| literal(m).as_ref() == Some(v))) {
                return;
            }
            let shown = values.iter().map(|v| format!("{v:?}")).collect::<Vec<_>>().join(" | ");
            Ty::Strings(Rc::new(StrSet { name: shown, values: values.to_vec(), token: false }))
        } else {
            let rest: Vec<&UnionMember> = members
                .iter()
                .filter(|m| !matches!(m, UnionMember::Absent))
                .filter(|m| literal(m).is_none_or(|v| !values.contains(&v)))
                .collect();
            if rest.len() == members.iter().filter(|m| !matches!(m, UnionMember::Absent)).count() {
                return;
            }
            let literals: Vec<String> = rest.iter().filter_map(|m| literal(m)).collect();
            let narrowed = match rest.as_slice() {
                [UnionMember::Plain(ty)] => ty.clone(),
                _ if !literals.is_empty() && literals.len() == rest.len() => {
                    let shown = literals.iter().map(|v| format!("{v:?}")).collect::<Vec<_>>().join(" | ");
                    Ty::Strings(Rc::new(StrSet { name: shown, values: literals, token: false }))
                }
                _ => return,
            };
            if absent { Ty::Option(Box::new(narrowed)) } else { narrowed }
        };
        let ident = Ident { name: name.to_string(), span: self.out.locals[original].span };
        let local = self.declare(&ident, ty, LocalKind::Let);
        self.narrowed_at(subject.id, local, original);
    }

    /// A narrowing read at `id`: `narrowed` stands for `original` there.
    fn narrowed_at(&mut self, id: ExprId, narrowed: LocalId, original: LocalId) {
        self.out.narrowed.insert(id, (narrowed, original));
        self.out.narrowings.insert(narrowed, original);
    }

    /// `item.origin != "server"` holding on a TS discriminated union of two members: the other
    /// one, as TS narrows it.
    fn narrow_tag_except(&mut self, id: ExprId, subject: &Expr, value: &str) {
        let other = |tagged: &Tagged| -> Option<Ty> {
            let rest: Vec<&(String, Ty)> = tagged.members.iter().filter(|(v, _)| v != value).collect();
            match rest.as_slice() {
                [(_, member)] if rest.len() < tagged.members.len() => Some(member.clone()),
                _ => None,
            }
        };
        if let Some((_, original, tagged)) = self.tagged_subject(subject) {
            let Some(member) = other(&tagged) else { return };
            let ident =
                Ident { name: self.out.locals[original].name.clone(), span: self.out.locals[original].span };
            let narrowed = self.declare(&ident, member, LocalKind::Let);
            self.narrowed_at(id, narrowed, original);
        } else if let Some((root, path, tagged)) = self.tagged_path(subject) {
            let Some(member) = other(&tagged) else { return };
            let depth = self.scopes.len();
            self.paths.push((depth, root, path, member));
        }
    }

    /// A member chain of an immutable local (`u.name`, `u?.name`), as a path.
    fn path_of(&self, expr: &Expr) -> Option<(LocalId, FieldPath)> {
        match &expr.kind {
            ExprKind::Paren(inner) => self.path_of(inner),
            ExprKind::Field(object, name) | ExprKind::OptField(object, name) => {
                let (root, mut path) = self.path_of(object)?;
                path.push((name.name.clone(), matches!(expr.kind, ExprKind::OptField(..))));
                Some((root, path))
            }
            ExprKind::Name(_) => match self.out.names.get(&expr.id) {
                Some(NameRes::Local(local))
                    if matches!(
                        self.out.locals[*local].kind,
                        LocalKind::Let
                            | LocalKind::Param
                            | LocalKind::Prop
                            | LocalKind::Derived
                            | LocalKind::Hook
                            | LocalKind::State
                    ) =>
                {
                    Some((*local, Vec::new()))
                }
                _ => None,
            },
            _ => None,
        }
    }

    /// `u.name != none`: values are immutable, so `u.name` is present where the test held.
    fn narrow_path(&mut self, subject: &Expr) {
        let Some((root, path)) = self.path_of(subject) else { return };
        let Some(ty) = self.out.types.get(&subject.id).cloned() else { return };
        let Ty::Option(inner) = self.resolve(&ty) else { return };
        let depth = self.scopes.len();
        self.paths.push((depth, root, path, *inner));
    }

    /// A member chain read where it was narrowed present: its present type.
    fn narrowed_path(&mut self, expr: &Expr, ty: Ty) -> Ty {
        let Some((root, path)) = self.path_of(expr) else { return ty };
        let Some(present) = self.paths.iter().rev().find(|p| p.1 == root && p.2 == path).map(|p| p.3.clone())
        else {
            return ty;
        };
        match self.resolve(&ty) {
            Ty::Option(_) => {}
            // A TS discriminated union narrowed on its tag: the member, read as it is.
            Ty::Adt(def, _) if self.out.defs[def].tagged.is_some() => return present,
            _ => return ty,
        }
        self.out.narrowed_paths.insert(expr.id);
        present
    }

    fn cond(&mut self, cond: &Cond) {
        match cond {
            // Each clause in turn: its bindings and narrowing hold for the ones after it.
            Cond::List(clauses) => clauses.iter().for_each(|c| self.cond(c)),
            Cond::Expr(expr) => {
                self.expr(expr, Some(&Ty::Bool));
                // `if x is T { … }`: `x` is a `T` in the block.
                if let ExprKind::Is(subject, _) = &expr.kind
                    && let ExprKind::Name(name) = &subject.kind
                    && let Some(NameRes::Local(original)) = self.out.names.get(&subject.id).cloned()
                    && let Some(ty) = self.out.is_tests.get(&expr.id).cloned()
                {
                    let ident = Ident { name: name.clone(), span: self.out.locals[original].span };
                    let narrowed = self.declare(&ident, ty, LocalKind::Let);
                    self.narrowed_at(expr.id, narrowed, original);
                }
                self.narrow_present(expr);
            }
            Cond::Let(pattern, value) => {
                let ty = self.expr(value, None);
                // `if let v = optional`: a bare name unwraps.
                let resolved = self.resolve(&ty);
                let bound = match (&pattern.kind, &resolved) {
                    (PatternKind::Bind(_), Ty::Option(inner)) => (**inner).clone(),
                    (PatternKind::Bind(_), Ty::Foreign(_) | Ty::Unknown) => resolved.clone(),
                    (PatternKind::Bind(name), _) => {
                        self.report(
                            Diagnostic::error(
                                "B0303",
                                value.span,
                                format!(
                                    "`if let {} = …` unwraps an optional, and this is {}",
                                    name.name,
                                    self.show(&resolved)
                                ),
                            )
                            .label("never `none`")
                            .help(format!(
                                "bind it with `let {} = …`, or match a case: `if let .ready(x) = …`",
                                name.name
                            ))
                            .spec("45-enums-option-and-result"),
                        );
                        resolved.clone()
                    }
                    _ => ty.clone(),
                };
                let mut locals = Vec::new();
                self.bind(pattern, &bound, &LocalKind::Let, &mut locals);
                // The value it unwraps, for the emitter.
                self.out.pattern_tys.insert(value.span, ty);
            }
            // `case .ready(let x) = load`: the value matched as it is (a bare name binds it whole).
            Cond::Case(pattern, value) => {
                let ty = self.expr(value, None);
                let mut locals = Vec::new();
                self.bind(pattern, &ty, &LocalKind::Let, &mut locals);
                self.out.pattern_tys.insert(value.span, ty);
            }
        }
    }

    fn if_expr(&mut self, if_expr: &IfExpr, expected: Option<&Ty>, span: Span) -> Ty {
        self.push();
        self.cond(&if_expr.cond);
        let Some(otherwise) = if_expr.otherwise.as_deref() else {
            // Where a `View?` is taken (`.accessory(if open { row })`), an `if` without `else`
            // is the optional child it is in a builder.
            let view = match expected.map(|e| self.resolve(e)) {
                Some(Ty::Option(inner)) => Some(self.resolve(&inner)),
                other => other,
            };
            if let Some(view @ Ty::View(_)) = view {
                self.block(&if_expr.then, Some(&view));
                self.pop();
                return Ty::Option(Box::new(view));
            }
            self.block(&if_expr.then, Some(&Ty::Unit));
            self.pop();
            return Ty::Unit;
        };
        let then = self.block(&if_expr.then, expected);
        self.pop();
        // `if x == none || x.isEmpty { … } else { … }`: where the test fails, `x` is present
        // (De Morgan's), as after an `if` whose branch returns.
        self.push();
        if let Cond::Expr(test) = &if_expr.cond {
            self.narrow(test, BinaryOp::Eq, BinaryOp::Or);
        }
        let other = match otherwise {
            Else::If(next) => self.expr(next, expected.or(Some(&then))),
            Else::Block(block) => self.block(block, expected.or(Some(&then))),
        };
        self.pop();
        self.join(&then, &other, span)
    }

    /// The type of two branches together: `T` and `none` make `T?`.
    fn join(&mut self, a: &Ty, b: &Ty, span: Span) -> Ty {
        let ra = self.resolve(a);
        let rb = self.resolve(b);
        match (&ra, &rb) {
            (Ty::Never, _) => rb,
            (_, Ty::Never) => ra,
            // A TS value beside `none` or a Bloom value: TS checks the whole where it lands.
            (Ty::Foreign(_), _) => ra,
            (_, Ty::Foreign(_)) => rb,
            (Ty::Option(_), _) if self.coerce(&rb, &ra) => ra,
            (_, Ty::Option(_)) if self.coerce(&ra, &rb) => rb,
            (Ty::Strings(_), Ty::Str) | (Ty::Str, Ty::Strings(_)) => Ty::Str,
            (Ty::Int, Ty::Float) | (Ty::Float, Ty::Int) => Ty::Float,
            (Ty::Strings(x), Ty::Strings(y)) if x.token && x.name == y.name => ra,
            (Ty::Strings(x), Ty::Strings(y)) if !x.token && !y.token => {
                let mut values = x.values.clone();
                values.extend(y.values.iter().filter(|v| !x.values.contains(v)).cloned());
                let name = values.iter().map(|v| format!("\"{v}\"")).collect::<Vec<_>>().join(" | ");
                Ty::Strings(Rc::new(StrSet { name, values, token: false }))
            }
            // An optional beside another type (`c ? "x" : d ? "y" : none`, R3): the optional of
            // the two joined, as TS's `"x" | "y" | null`.
            (Ty::Option(x), Ty::Option(y)) => Ty::Option(Box::new(self.join(x, y, span))),
            (Ty::Option(x), _) => Ty::Option(Box::new(self.join(x, &rb, span))),
            (_, Ty::Option(y)) => Ty::Option(Box::new(self.join(&ra, y, span))),
            _ => {
                if !self.coerce(&rb, &ra) {
                    self.report(
                        Diagnostic::error(
                            "B0201",
                            span,
                            format!("the branches give {} and {}", self.show(&ra), self.show(&rb)),
                        )
                        .label("every branch gives the same type")
                        .help("give every branch one type: convert one (`Double(x)`, `String(x)`), or make the result optional")
                        .spec("6-expressions-and-control-flow"),
                    );
                }
                ra
            }
        }
    }

    /// A `match`'s subject that is a TS discriminated union's tag (`rows.kind`, `rows` a local):
    /// the subject's id, the local, and the union.
    fn tagged_subject(&self, scrutinee: &Expr) -> Option<(ExprId, LocalId, Rc<Tagged>)> {
        let ExprKind::Field(object, field) = &scrutinee.kind else { return None };
        let ExprKind::Name(_) = &object.kind else { return None };
        let Some(NameRes::Local(local)) = self.out.names.get(&object.id).cloned() else { return None };
        let Ty::Adt(def, _) = self.resolve(&self.out.locals[local].ty) else { return None };
        let tagged = self.out.defs[def].tagged.clone()?;
        (tagged.tag == field.name).then_some((scrutinee.id, local, tagged))
    }

    /// A tag read on a member chain (`item.media.mode`, `item.media` a TS discriminated union):
    /// the chain as a path, and the union. Values are immutable, so the chain narrows as a name
    /// does.
    fn tagged_path(&self, scrutinee: &Expr) -> Option<(LocalId, FieldPath, Rc<Tagged>)> {
        let ExprKind::Field(object, field) = &scrutinee.kind else { return None };
        if matches!(object.kind, ExprKind::Name(_)) {
            return None;
        }
        let (root, path) = self.path_of(object)?;
        let ty = self.out.types.get(&object.id)?;
        let Ty::Adt(def, _) = self.resolve(ty) else { return None };
        let tagged = self.out.defs[def].tagged.clone()?;
        (tagged.tag == field.name).then_some((root, path, tagged))
    }

    /// Narrows a tag test's subject (a name or a member chain) to the member `value` names.
    fn narrow_tag(&mut self, id: ExprId, subject: &Expr, value: &str) {
        if let Some((_, original, tagged)) = self.tagged_subject(subject) {
            let Some((_, member)) = tagged.members.iter().find(|(v, _)| v == value) else { return };
            let ident =
                Ident { name: self.out.locals[original].name.clone(), span: self.out.locals[original].span };
            let narrowed = self.declare(&ident, member.clone(), LocalKind::Let);
            self.narrowed_at(id, narrowed, original);
        } else if let Some((root, path, tagged)) = self.tagged_path(subject) {
            let Some((_, member)) = tagged.members.iter().find(|(v, _)| v == value) else { return };
            let depth = self.scopes.len();
            self.paths.push((depth, root, path, member.clone()));
        }
    }

    /// Checks a `match`'s arms (exhaustive, reachable); `arm` checks each body.
    fn match_arms(
        &mut self,
        m: &MatchExpr,
        span: Span,
        arm: &mut dyn FnMut(&mut Self, &ArmBody) -> Ty,
    ) -> Vec<Ty> {
        let scrutinee = self.expr(&m.scrutinee, None);
        let scrutinee = self.resolve(&scrutinee);
        self.out.pattern_tys.insert(m.scrutinee.span, scrutinee.clone());
        let mut rows: Vec<Vec<Pat>> = Vec::new();
        let mut tys = Vec::new();
        let zonked = self.zonk(&scrutinee);
        let tagged = self.tagged_subject(&m.scrutinee).is_some() || self.tagged_path(&m.scrutinee).is_some();
        for a in &m.arms {
            self.push();
            let mut locals = Vec::new();
            self.bind(&a.pattern, &scrutinee, &LocalKind::Let, &mut locals);
            // `switch rows.kind { case "sources": … }` on a TS discriminated union: `rows` is that
            // member in the arm, as TS narrows it (`rows.sources`).
            if tagged
                && let PatternKind::Literal(literal) = &a.pattern.kind
                && let ExprKind::Str { parts, .. } = &literal.kind
                && let [StrPart::Text(value)] = parts.as_slice()
            {
                let value = value.clone();
                self.narrow_tag(literal.id, &m.scrutinee, &value);
            }
            if let Some(guard) = &a.guard {
                self.expr(guard, Some(&Ty::Bool));
            }
            let arm_rows = self.rows(&a.pattern);
            let reachable = arm_rows.iter().any(|row| {
                exhaust::useful(
                    &rows,
                    std::slice::from_ref(row),
                    std::slice::from_ref(&zonked),
                    &self.out.defs,
                )
            });
            if !reachable && !matches!(zonked, Ty::Unknown | Ty::Foreign(_)) {
                self.out.diagnostics.push(
                    Diagnostic::warning("B0302", a.pattern.span, "this arm is never reached")
                        .label("the arms above match every value it matches")
                        .help("remove it, or move it above the arm that covers it")
                        .spec("43-soundness-rules"),
                );
            }
            if a.guard.is_none() {
                rows.extend(arm_rows.into_iter().map(|p| vec![p]));
            }
            tys.push(arm(self, &a.body));
            self.pop();
        }
        if matches!(zonked, Ty::Foreign(_)) {
            self.report(
                Diagnostic::error("B0601", m.scrutinee.span, "a `Foreign` value is matched")
                    .label("Bloom cannot check these patterns against a TS value it could not type")
                    .help("annotate it first: `let value: T = …`, then `match value`")
                    .spec("47-the-foreign-boundary"),
            );
        }
        if !matches!(zonked, Ty::Unknown | Ty::Foreign(_)) {
            let missing = exhaust::missing(&rows, &zonked, &self.out.defs);
            if !missing.is_empty() {
                let list = missing.iter().map(|m| format!("`{m}`")).collect::<Vec<_>>().join(", ");
                let arms: String = missing.iter().map(|m| format!("\n      case {m} => …")).collect();
                self.report(
                    Diagnostic::error(
                        "B0301",
                        m.scrutinee.span,
                        format!("this {} does not cover {list}", if m.switch { "switch" } else { "match" }),
                    )
                    .label(format!("{} is not matched by every value", self.show(&zonked)))
                    .help(format!("add the missing arm(s), or `case _ =>` for the rest:{arms}"))
                    .spec("43-soundness-rules"),
                );
            }
        }
        let _ = span;
        tys
    }

    /// `break` / `continue` (with a loop's name or not): what it leaves, which is a loop of this
    /// frame (a closure's body is not its loop's), or for an unnamed `break` a `switch`.
    fn leave(&mut self, span: Span, label: Option<&Ident>, is_break: bool) {
        let word = if is_break { "break" } else { "continue" };
        let depth = self.frames.len();
        let here: Vec<Breakable> =
            self.breakables.iter().rev().take_while(|(d, _)| *d == depth).map(|(_, b)| b.clone()).collect();
        match label {
            Some(label) => {
                if !here.iter().any(|b| matches!(b, Breakable::Loop(Some(n)) if *n == label.name)) {
                    self.report(
                        Diagnostic::error(
                            "B0219",
                            label.span,
                            format!("no loop named `{}` is around this `{word}`", label.name),
                        )
                        .label("not the name of an enclosing loop")
                        .help(format!("name the loop: `{}: for … {{ … }}`", label.name))
                        .spec("62-control-flow-and-errors-20"),
                    );
                }
            }
            None => match here.iter().find(|b| is_break || matches!(b, Breakable::Loop(_))) {
                Some(Breakable::Switch(scrutinee)) => {
                    self.out.switch_breaks.insert(span, *scrutinee);
                }
                Some(Breakable::Loop(_)) => {}
                None => {
                    let what = if is_break { "a loop or a `switch`" } else { "a loop" };
                    self.report(
                        Diagnostic::error("B0219", span, format!("`{word}` is only valid inside {what}"))
                            .label("nothing here to leave")
                            .help("a closure's body is not its loop's: `return` leaves the closure")
                            .spec("62-control-flow-and-errors-20"),
                    );
                }
            },
        }
    }

    fn match_expr(&mut self, m: &MatchExpr, expected: Option<&Ty>, span: Span) -> Ty {
        self.breakables.push((self.frames.len(), Breakable::Switch(m.scrutinee.span)));
        let ty = self.match_value(m, expected, span);
        self.breakables.pop();
        // A `switch` that gives a value (`let n: Int = switch …`) has no `break`: each case is a
        // value, as in Swift, where a `break` left it giving nothing.
        let value = expected
            .map(|e| self.resolve(e))
            .is_some_and(|e| !matches!(e, Ty::Unit | Ty::Var(_) | Ty::Unknown));
        if value {
            let breaks: Vec<Span> = self
                .out
                .switch_breaks
                .iter()
                .filter(|(at, scrutinee)| {
                    **scrutinee == m.scrutinee.span && span.start <= at.start && at.end <= span.end
                })
                .map(|(at, _)| *at)
                .collect();
            for at in breaks {
                self.report(
                    Diagnostic::error("B0219", at, "`break` cannot leave a `switch` that gives a value")
                        .label("this case would give nothing")
                        .help("give the case a value, or make the `switch` a statement that assigns one")
                        .spec("62-control-flow-and-errors-20"),
                );
            }
        }
        ty
    }

    /// Each case's `fallthrough`, its last statement, into a next case that binds nothing.
    fn fallthroughs(&mut self, m: &MatchExpr) {
        for (index, arm) in m.arms.iter().enumerate() {
            let ArmBody::Block(b) = &arm.body else { continue };
            let Some(last) = b.stmts.last().filter(|s| matches!(s.kind, StmtKind::Fallthrough)) else {
                continue;
            };
            let next = m.arms.get(index + 1);
            let problem = match next {
                None => Some("the last case has no case to fall into"),
                Some(next) if crate::emit::binds(&next.pattern) => {
                    Some("the next case binds names it would not have")
                }
                _ => None,
            };
            if let Some(problem) = problem {
                self.report(
                    Diagnostic::error("B0106", last.span, "this `fallthrough` has no case to run")
                        .label(problem)
                        .help("fall through into a next case that binds nothing, or remove it")
                        .spec("6-expressions-and-control-flow"),
                );
            }
        }
    }

    fn match_value(&mut self, m: &MatchExpr, expected: Option<&Ty>, span: Span) -> Ty {
        self.fallthroughs(m);
        let expected = expected.cloned();
        let tys = self.match_arms(m, span, &mut |checker, body| match body {
            ArmBody::Expr(e) => checker.expr(e, expected.as_ref()),
            // A case's last `fallthrough` is allowed there (`fallthroughs` checked the case after).
            ArmBody::Block(b) => {
                let falls = b.stmts.last().is_some_and(|s| matches!(s.kind, StmtKind::Fallthrough));
                checker.fallthrough_ok += u32::from(falls);
                let ty = checker.block(b, expected.as_ref());
                checker.fallthrough_ok -= u32::from(falls);
                ty
            }
        });
        let mut ty = Ty::Never;
        for arm_ty in tys {
            ty = self.join(&ty, &arm_ty, span);
        }
        ty
    }

    // ---- expressions ----------------------------------------------------

    /// Checks `expr` against `expected` (when there is one) and records its type.
    pub fn expr(&mut self, expr: &Expr, expected: Option<&Ty>) -> Ty {
        if let (Some(recorded), Some(expected)) = (&mut self.expected, expected) {
            recorded.push((expr.span, expected.clone()));
        }
        let mut ty = self.infer(expr, expected);
        // `await a() + b()`: each Bloom async call the `await` covers is awaited where it is.
        if self.covering > 0 && !matches!(expr.kind, ExprKind::Await(_) | ExprKind::Paren(_)) {
            match self.resolve(&ty) {
                Ty::Async(inner) => {
                    self.out.implicit_awaits.insert(expr.id);
                    ty = *inner;
                }
                // `await field?.save() ?? false`: an optional chain's async call is awaited
                // where it is too, its value optional (`await undefined` is `undefined`).
                Ty::Option(opt) if let Ty::Async(inner) = self.resolve(&opt) => {
                    self.out.implicit_awaits.insert(expr.id);
                    ty = Ty::Option(inner);
                }
                _ => {}
            }
        }
        // A function value that does not await, where a Bloom `async` one is expected
        // (`let load: () async -> Int = count`): the emitter wraps it in an `async` function.
        if !matches!(expr.kind, ExprKind::Closure(_) | ExprKind::Paren(_))
            && let (Ty::Fn(f), Some(Ty::Fn(g))) = (self.resolve(&ty), expected.map(|e| self.resolve(e)))
            && !f.is_async
            && g.is_async
            && !g.ts
        {
            self.out.async_wraps.insert(expr.id);
        }
        if matches!(expr.kind, ExprKind::Field(..) | ExprKind::OptField(..)) && !self.paths.is_empty() {
            ty = self.narrowed_path(expr, ty);
        }
        self.out.types.insert(expr.id, ty.clone());
        self.span_type((expr.span, ty.clone()));
        // A TS value where a Bloom struct is expected (the interop rule, spec 10): it fits by its
        // fields, structurally, as TS's own types do (`ts_structs`): the value itself where the
        // struct is a plain object, else a copy of its declared fields; either way nothing else of
        // the TS object reaches `==`, Codable or a write. Bloom to Bloom stays nominal.
        if let Some(want @ Ty::Adt(target, _)) = expected.map(|e| self.resolve(e))
            && let Ty::Adt(source, _) = self.resolve(&ty)
            && source != target
            && self.ts_struct(source, target)
        {
            match self.ts_fits(&ty, &want) {
                Ok(()) => {
                    self.out.ts_structs.insert(expr.id, (self.zonk(&ty), self.zonk(&want)));
                }
                // A field TS has, of a type Bloom reads as another (a TS enum for a `String`, a
                // tuple for a list): copied, and TypeScript checks the copy (`satisfies`).
                Err((_, false)) => {
                    self.out.ts_structs.insert(expr.id, (self.zonk(&ty), self.zonk(&want)));
                    self.out.ts_unchecked.insert(expr.id);
                }
                // A required field TS does not have at all: Bloom's error says which.
                Err((field, true)) => {
                    let (shown, wanted) = (self.show(&ty), self.show(&want));
                    self.report(
                        Diagnostic::error(
                            "B0201",
                            expr.span,
                            format!("{shown} does not fit {wanted}: its `{field}` does not"),
                        )
                        .label(format!("a TS value, fit to {wanted} by its fields"))
                        .help(format!("give it a `{field}` of {wanted}'s type, or make the field optional"))
                        .spec("10-modules-and-interop"),
                    );
                }
            }
            return want;
        }
        // A value passed as `any P`: packed with its conformance's witness.
        if let Some(Ty::Any(protocol)) = expected.map(|e| self.resolve(e))
            && let Ty::Adt(def, _) = self.resolve(&ty)
        {
            let declared = self.out.conformances.iter().any(|c| c.def == def && c.protocol == protocol)
                || self.out.defs[def].origin != Origin::Local;
            if !declared {
                let (shown, name) = (self.show(&ty), self.out.defs[protocol].name.clone());
                self.report(
                    Diagnostic::error("B0232", expr.span, format!("{shown} does not conform to `{name}`"))
                        .label(format!("passed as `any {name}`"))
                        .help(format!("declare it: `extension {}: {name} {{ … }}`", self.out.defs[def].name))
                        .spec("48-protocols"),
                );
            }
            self.out.packs.insert(expr.id, (def, protocol));
            return Ty::Any(protocol);
        }
        match expected {
            Some(expected) => {
                // A TS value Bloom could not type is accepted where a type is
                // expected; the emitted `satisfies` lets TypeScript check it (spec 4.7).
                // Nothing known yet (a generic's `U`): the TS value's own type is what it is.
                if matches!(self.resolve(&ty), Ty::Foreign(_)) && matches!(self.resolve(expected), Ty::Var(_))
                {
                    self.unify(expected, &ty);
                    return ty;
                }
                if matches!(self.resolve(&ty), Ty::Foreign(_))
                    && !matches!(self.resolve(expected), Ty::Unknown | Ty::Foreign(_))
                {
                    if let Ty::Fn(f) = self.resolve(expected)
                        && f.is_async
                    {
                        let params: Vec<String> =
                            f.params.iter().map(|p| self.show(&p.ty).trim_matches('`').to_string()).collect();
                        let ret = self.show(&f.ret).trim_matches('`').to_string();
                        self.report(
                                Diagnostic::error("B0201", expr.span, "a TS function returns a promise, not a Bloom async result")
                                    .label("a TS value typed as a Bloom `async` function")
                                    .help(format!("type it with `Promise`: `({}) -> Promise<{ret}>`; awaiting it gives a `Result`", params.join(", ")))
                                    .spec("8-effects-tasks-and-concurrency"),
                            );
                    }
                    let mut expected = self.zonk(expected);
                    // Go on with the type the help writes, so one mistake is one error.
                    if let Ty::Fn(f) = &expected
                        && f.is_async
                    {
                        let ret = Ty::Promise(Box::new(f.ret.clone()));
                        expected = Ty::Fn(Rc::new(FnTy { ret, is_async: false, ..(**f).clone() }));
                    }
                    self.out.foreign_checks.insert(expr.id, expected.clone());
                    return expected;
                }
                // A list of views in a child's place (`Menu { glyph; rows }`): its items are
                // children (spec 7.2).
                if self.child_slots.contains(&expr.id)
                    && let Some(spread) = self.child_list(&ty)
                    && self.is_view(expected)
                {
                    if spread {
                        self.out.view_lists.insert(expr.id);
                    }
                    return expected.clone();
                }
                // A list of TS values where `[T]` is expected (`accounts: data ?? []`), or a
                // function given a TS value where it takes a `T` (`bans.map(renderBan)`): as a
                // single TS value, accepted, and TypeScript checks the whole (spec 4.7).
                if self.fits_through_ts(&ty, expected) {
                    let expected = self.zonk(expected);
                    let check = match (self.resolve(&ty), &expected) {
                        (Ty::List(_), Ty::Option(inner)) => (**inner).clone(),
                        _ => expected.clone(),
                    };
                    self.out.foreign_checks.insert(expr.id, check);
                    return expected;
                }
                // `[String: V]` given for a generic `[K: V]`, or the other way: one Swift type in
                // two representations, bridged.
                if let Some(bridge) = self.dict_bridge(&ty, expected) {
                    self.out.dict_bridges.insert(expr.id, bridge);
                    return expected.clone();
                }
                if !self.coerce(&ty, expected) {
                    self.mismatch(expr.span, &ty, expected);
                    return Ty::Unknown;
                }
                if let (Ty::Adt(..), Ty::JsError) = (self.resolve(&ty), self.resolve(expected)) {
                    self.out.error_values.insert(expr.id);
                }
                // A struct built here and passed as a record type with fewer fields: TS would
                // refuse the extra ones on a fresh object literal, so the emitter names it first.
                if let (Ty::Adt(built, _), Ty::Adt(record, _)) = (self.resolve(&ty), self.resolve(expected))
                    && built != record
                    && self.out.defs[record].origin == Origin::Record
                    && matches!(self.out.calls.get(&expr.id), Some(CallRes::Struct(_)))
                {
                    self.out.widened.insert(expr.id);
                }
                if matches!(self.resolve(&ty), Ty::Never) { ty } else { expected.clone() }
            }
            None => ty,
        }
    }

    /// Whether `actual` crosses into `expected` as a `[String: V]` in its other representation:
    /// a JS object for a generic `[K: V]` (binding `K` to `String`), or a `[K: V]` whose `K` is a
    /// `String` for a `[String: V]`. Each optional too (`[String: V]?`).
    fn dict_bridge(&mut self, actual: &Ty, expected: &Ty) -> Option<DictBridge> {
        let (actual, expected) = (self.resolve(actual), self.resolve(expected));
        let (actual, expected, optional) = match (&actual, &expected) {
            (Ty::Option(a), Ty::Option(e)) => (self.resolve(a), self.resolve(e), true),
            (_, Ty::Option(e)) => (actual.clone(), self.resolve(e), false),
            _ => (actual, expected, false),
        };
        let stringy = |ty: &Ty| matches!(ty, Ty::Str | Ty::Strings(_));
        match (&actual, &expected) {
            (Ty::Map(value), Ty::Dict(key, want)) => {
                let key = self.resolve(key);
                if !(matches!(key, Ty::Var(_)) || stringy(&key)) {
                    return None;
                }
                let (value, want) = ((**value).clone(), (**want).clone());
                if !self.coerce(&value, &want) {
                    return None;
                }
                if matches!(key, Ty::Var(_)) {
                    self.unify(&key, &Ty::Str);
                }
                Some(DictBridge::ToDict { optional })
            }
            (Ty::Dict(key, value), Ty::Map(want)) if stringy(&self.resolve(key)) => {
                let (value, want) = ((**value).clone(), (**want).clone());
                self.coerce(&value, &want).then_some(DictBridge::ToRecord { optional })
            }
            _ => None,
        }
    }

    /// An argument TS checks: `Foreign` and Bloom values alike, an `Int` where
    /// a TS `number` is, a closure whose untyped parameters TS infers.
    pub fn boundary(&mut self, expr: &Expr, ts_ty: Option<&Ty>) -> Ty {
        let hint = ts_ty.map(|t| self.resolve(t));
        // A `@ref` where TS takes a ref (`RefObject<…>`, `Ref<…>`): the ref itself. While the
        // view draws, where TS's type is not known to Bloom, too (its value would be B0411;
        // tsc checks the ref against what TS takes).
        let drawing = self.frames.last().is_some_and(|f| f.render);
        let ref_hint = match &hint {
            Some(Ty::Foreign(text)) => is_ref_type(text) || drawing,
            Some(Ty::Adt(def, _)) => is_ref_type(&format!("{}<", self.out.defs[*def].name)),
            None => drawing,
            _ => false,
        };
        if let ExprKind::Name(name) = &expr.kind
            && ref_hint
            && !self.ref_object
            && self.lookup(name).is_some_and(|l| self.out.locals[l].kind == LocalKind::Ref)
        {
            self.ref_object = true;
            let ty = self.boundary(expr, None);
            self.ref_object = false;
            return ty;
        }
        // `onLayout: IS_WEB ? none : { event in … }`, `header: c ? Text(…) : routeHeader`: each
        // branch is TS's to check where TS's type is expected, as one given alone is (a closure's
        // parameters from TS, a view crossing as an element), never typed from its sibling.
        if let ExprKind::Ternary(cond, then, otherwise) = &expr.kind
            && matches!(hint, None | Some(Ty::Foreign(_)))
            // A node's child or text run keeps its own rules (`HStack(c ? rows : none)`).
            && !self.child_slots.contains(&expr.id)
            && !self.run_slots.contains(&expr.id)
        {
            let hint = hint.clone();
            self.expr(cond, Some(&Ty::Bool));
            self.hook_allowed = false;
            self.push();
            self.narrow_present(cond);
            let a = self.boundary(then, hint.as_ref());
            self.pop();
            self.push();
            self.narrow(cond, BinaryOp::Eq, BinaryOp::Or);
            let b = self.boundary(otherwise, hint.as_ref());
            self.pop();
            // The branches together, quietly (TS checks them): `View` and `View?` are `View?`,
            // so a view in either crosses as an element where one is taken.
            let (ra, rb) = (self.resolve(&a), self.resolve(&b));
            let ty = if self.coerce(&rb, &ra) {
                ra
            } else if self.coerce(&ra, &rb) {
                rb
            } else {
                hint.unwrap_or_else(|| Ty::Foreign("".into()))
            };
            self.out.types.insert(expr.id, ty.clone());
            self.span_type((expr.span, ty.clone()));
            return ty;
        }
        // `update({ goldReputationCheck })` where TS takes an object (`SettingsPatch`, a generic
        // `TVariables`): JS's shorthand to the eye, a closure to Bloom, which TS would be handed as
        // a function. Reported as that, once, never as a function type's mismatch.
        let shorthand_object = matches!(expr.kind, ExprKind::Closure(_))
            && self.shorthand_args.contains(&expr.id)
            && hint.as_ref().is_some_and(|h| self.takes_no_function(h));
        let ty = match (&expr.kind, &hint) {
            (ExprKind::Closure(c), None | Some(Ty::Foreign(_))) => {
                if self.shorthand_args.remove(&expr.id) {
                    self.shorthand_closure(c, expr.span);
                }
                let ty = self.closure(c, None, true);
                self.out.types.insert(expr.id, ty.clone());
                ty
            }
            (ExprKind::Closure(c), _) if shorthand_object => {
                self.shorthand_args.remove(&expr.id);
                self.shorthand_closure(c, expr.span);
                let ty = self.closure(c, None, true);
                self.out.types.insert(expr.id, ty.clone());
                self.span_type((expr.span, ty.clone()));
                return ty;
            }
            _ => {
                // A closure TS calls throws: `?` and `fail(e)` there throw its error.
                if matches!(expr.kind, ExprKind::Closure(_)) {
                    self.closure_throws = true;
                }
                // A literal where a TS type is expected (`tsFunc([{ a }, { b }])`): each element and
                // field is TS's to check on its own, not typed from its sibling.
                let foreign_literal = literal_shaped(expr);
                // `.team` where TS takes an icon component (`leadingIcon: c ? .close : .menu`, a
                // record's `icon:`): the implicit member is read against that type, a glyph.
                let implicit =
                    matches!(expr.kind, ExprKind::ImplicitMember(_)) || implicit_root(expr).is_some();
                let ty = self.infer(
                    expr,
                    hint.as_ref().filter(|h| foreign_literal || implicit || !matches!(h, Ty::Foreign(_))),
                );
                if matches!(expr.kind, ExprKind::Field(..) | ExprKind::OptField(..)) && !self.paths.is_empty()
                {
                    self.narrowed_path(expr, ty)
                } else {
                    ty
                }
            }
        };
        self.out.types.insert(expr.id, ty.clone());
        self.span_type((expr.span, ty.clone()));
        if hint.as_ref().is_some_and(is_element) {
            self.element(expr);
        }
        // A function value (not a closure, which crosses its own result) where TS takes one
        // returning a React element (`renderCell: (item: T) => ReactElement`): what it gives
        // crosses as an element.
        if let Some(Ty::Fn(want)) = hint.as_ref().map(|h| self.resolve(h))
            && is_element(&self.resolve(&want.ret))
            && !matches!(expr.kind, ExprKind::Closure(_))
            && let Ty::Fn(given) = self.resolve(&ty)
            && match self.resolve(&given.ret) {
                Ty::View(_) => true,
                Ty::Option(inner) => matches!(self.resolve(&inner), Ty::View(_)),
                _ => false,
            }
        {
            self.out.elements.insert(expr.id);
        }
        if let Some(hint) = hint {
            // `merge<T extends Holder>(actor: T)` given a TS value: `T` is that value's type, so
            // the result is one too (it was left unsolved, `_`).
            let fits = (matches!(hint, Ty::Var(_)) && self.coerce(&ty, &hint))
                || matches!((self.resolve(&ty), &hint), (Ty::Int, Ty::Float))
                || matches!(self.resolve(&ty), Ty::Foreign(_))
                // A `Foreign?` where TS takes an optional (`account: account`): TS checks it.
                || matches!((self.resolve(&ty), &hint), (Ty::Option(inner), Ty::Option(_)) if matches!(self.resolve(&inner), Ty::Foreign(_)))
                // A list of TS values, or a function given one: TS checks it here too.
                || self.fits_through_ts(&ty, &hint)
                // `postPermalink(viewPost?.id)` with a TS `viewPost` TS says is there: optional only
                // by the guard Bloom kept, and `string` in TS's own type, which TS checks here.
                || matches!(self.resolve(&ty), Ty::Option(inner)
                    if !matches!(hint, Ty::Option(_)) && self.is_claim_only(expr) && self.coerce(&inner, &hint))
                || self.coerce(&ty, &hint)
                // A Bloom struct where TS takes its own struct type, with each field TS requires,
                // one Bloom reads as of another type: TypeScript decides (`satisfies`).
                || (self.bloom_to_ts_struct(&ty, &hint) == Some(None) && {
                    self.out.foreign_checks.insert(expr.id, self.zonk(&hint));
                    true
                });
            if !fits {
                match self.bloom_to_ts_struct(&ty, &hint) {
                    Some(Some(field)) => {
                        let (shown, wanted) = (self.show(&ty), self.show(&hint));
                        self.report(
                            Diagnostic::error(
                                "B0201",
                                expr.span,
                                format!("{shown} does not fit {wanted}: it has no `{field}`"),
                            )
                            .label(format!("a Bloom struct where TS takes {wanted}"))
                            .help(format!("add `{field}` to the struct, or pass a value of {wanted}"))
                            .spec("10-modules-and-interop"),
                        );
                    }
                    _ => self.mismatch(expr.span, &ty, &hint),
                }
            }
        }
        if matches!(self.resolve(&ty), Ty::Async(_)) {
            self.report(
                Diagnostic::error("B0430", expr.span, "a pending async call is passed to TS")
                    .label("an async Bloom call")
                    .help("write `await` before it, or pass the function itself")
                    .spec("8-effects-tasks-and-concurrency"),
            );
        }
        ty
    }

    fn infer(&mut self, expr: &Expr, expected: Option<&Ty>) -> Ty {
        let expected_resolved = expected.map(|e| self.resolve(e));
        // Swift's implicit member chain: `.dateTime.month(.abbreviated)` where a `DateFormat` is
        // expected starts from `DateFormat.dateTime`.
        if let Some(expected) = &expected_resolved
            && matches!(expr.kind, ExprKind::Call(_) | ExprKind::Field(..))
            && let Some(root) = implicit_root(expr)
        {
            self.implicit_chains.entry(root.id).or_insert_with(|| expected.clone());
        }
        match &expr.kind {
            ExprKind::Error => Ty::Unknown,
            // `2...` outside a subscript (a subscript reads it in `index`).
            ExprKind::PartialRange { lo, hi, .. } => {
                for side in [lo, hi].into_iter().flatten() {
                    self.expr(side, None);
                }
                self.report(
                    Diagnostic::error("B0201", expr.span, "a one-sided range is a subscript's index here")
                        .label("not a value")
                        .help("slice with it (`xs[2...]`, `xs[..<n]`), match with it (`case 90...:`), or give both bounds: `a..<b`")
                        .spec("63-ranges"),
                );
                Ty::Unknown
            }
            ExprKind::InOut(place) => self.inout_arg(expr, place, expected),
            ExprKind::Int(_) => match expected_resolved {
                // A literal is as polymorphic as the type it is written for.
                Some(Ty::Float) => Ty::Float,
                Some(Ty::Option(inner)) if *inner == Ty::Float => Ty::Float,
                _ => Ty::Int,
            },
            ExprKind::Float(_) => Ty::Float,
            ExprKind::Unit => Ty::Unit,
            ExprKind::Task(block) => {
                self.spawn(&block.stmts, block.span);
                Ty::Unit
            }
            ExprKind::Bool(_) => Ty::Bool,
            ExprKind::None => match expected_resolved {
                Some(Ty::Option(inner)) => Ty::Option(inner),
                _ => Ty::Option(Box::new(self.fresh())),
            },
            ExprKind::Str { parts, .. } => self.string(expr, parts, expected_resolved.as_ref()),
            ExprKind::Name(name) => self.name(expr, name),
            ExprKind::ImplicitMember(name) => self.implicit_member(expr, name, expected_resolved.as_ref()),
            ExprKind::Binding(path) => self.binding(expr, path),
            ExprKind::KeyPath { root, path, chained } => {
                self.key_path(expr, root.as_ref(), path, chained, expected_resolved.as_ref())
            }
            ExprKind::TypeApply { name, .. } => {
                self.report(
                    Diagnostic::error(
                        "B0201",
                        expr.span,
                        format!("`{}<…>` is a type here, not a value", name.name),
                    )
                    .label("a type")
                    .help("construct it: `Partial<Prefs>(likes: false)`, or name a case: `Load<Int>.loading`")
                    .spec("44-structs"),
                );
                Ty::Unknown
            }
            ExprKind::Paren(inner) => self.expr(inner, expected),
            ExprKind::Tuple(items, _) if items.is_empty() => Ty::Unit,
            ExprKind::Tuple(items, labels) => {
                let (expected_items, expected_labels) = match &expected_resolved {
                    Some(Ty::Tuple(tys, labels)) if tys.len() == items.len() => (tys.clone(), labels.clone()),
                    _ => (Vec::new(), Labels::NONE),
                };
                // Its own labels (`(min: lo, max: hi)`), or those of the tuple expected there.
                let labels = if labels.is_empty() { expected_labels } else { written_labels(labels) };
                Ty::Tuple(
                    items
                        .iter()
                        .enumerate()
                        .map(|(i, item)| self.expr(item, expected_items.get(i)))
                        .collect(),
                    labels,
                )
            }
            // `let s: Set<Int> = [1, 2]` (Swift's `ExpressibleByArrayLiteral`): a set of the items.
            ExprKind::List(items)
                if matches!(&expected_resolved, Some(Ty::Set(_)))
                    || matches!(&expected_resolved, Some(Ty::Option(inner)) if matches!(self.resolve(inner), Ty::Set(_))) =>
            {
                let elem = match &expected_resolved {
                    Some(Ty::Set(elem)) => (**elem).clone(),
                    Some(Ty::Option(inner)) => match self.resolve(inner) {
                        Ty::Set(elem) => *elem,
                        _ => self.fresh(),
                    },
                    _ => self.fresh(),
                };
                for item in items {
                    self.expr(item, Some(&elem));
                }
                self.require_hashable(&elem, expr.span, "a set's element");
                self.out.set_literals.insert(expr.id);
                Ty::Set(Box::new(elem))
            }
            ExprKind::List(items) => {
                // Where a `[T]?` is expected (`xs ?? ["anyone"]` beside a TS `ReplyPermission[]`), the
                // list is a `[T]`: its literals take `T` (a string literal union) as one would.
                let elem = match &expected_resolved {
                    Some(Ty::List(elem)) => (**elem).clone(),
                    Some(Ty::Option(inner)) => match self.resolve(inner) {
                        Ty::List(elem) => *elem,
                        _ => self.fresh(),
                    },
                    _ => self.fresh(),
                };
                // Where a TS type is expected, each literal item is TS's to check on its own (as a
                // TS value), never typed from its sibling; the list is that TS type.
                // (A TS prop that may be absent, `style?: StyleProp<ViewStyle>`, is `Foreign?`.)
                let foreign_expected = match &expected_resolved {
                    Some(foreign @ Ty::Foreign(_)) => Some(foreign.clone()),
                    Some(Ty::Option(inner)) => match self.resolve(inner) {
                        foreign @ Ty::Foreign(_) => Some(foreign),
                        _ => None,
                    },
                    _ => None,
                };
                if let Some(foreign) = foreign_expected
                    && items.iter().any(literal_shaped)
                {
                    let item_ty = Ty::Foreign("".into());
                    for item in items {
                        let (inner, spread) = match &item.kind {
                            ExprKind::Spread(inner) => (&**inner, true),
                            _ => (item, false),
                        };
                        let ty = if literal_shaped(inner) {
                            self.expr(inner, Some(&item_ty))
                        } else {
                            self.expr(inner, None)
                        };
                        if spread {
                            self.out.types.insert(item.id, ty);
                        }
                    }
                    return foreign;
                }
                // With no declared item type, an item that may be `none` (`c ? title : none`)
                // makes the items optional wherever it is (`[title, c ? title : none]` as
                // `[c ? title : none, title]`), as Swift's literal joins them.
                if matches!(self.resolve(&elem), Ty::Var(_))
                    && items
                        .iter()
                        .any(|item| !matches!(item.kind, ExprKind::Spread(_)) && self.may_be_absent(item))
                {
                    let some = self.fresh();
                    self.unify(&elem, &Ty::Option(Box::new(some)));
                }
                // With no declared item type, an item's expected type is its siblings': inferred.
                if matches!(self.resolve(&elem), Ty::Var(_)) {
                    for item in items {
                        match &item.kind {
                            ExprKind::Spread(inner) => inferred_calls(inner, &mut self.inferred_expected),
                            _ => inferred_calls(item, &mut self.inferred_expected),
                        }
                    }
                }
                for item in items {
                    if let ExprKind::Spread(inner) = &item.kind {
                        let list = Ty::List(Box::new(elem.clone()));
                        let ty = self.expr(inner, Some(&list));
                        // `[..stats.columns]` of a TS list: its items are TS's (`T[number]`), not `_`.
                        // A TS type it cannot name (`""`: an uninferred generic's) says nothing.
                        if let Ty::Foreign(text) = self.resolve(&ty)
                            && !text.is_empty()
                            && matches!(self.resolve(&elem), Ty::Var(_))
                        {
                            self.unify(&elem, &Ty::Foreign(format!("NonNullable<{text}>[number]").into()));
                        }
                        self.out.types.insert(item.id, ty);
                        continue;
                    }
                    let ty = self.expr(item, Some(&elem));
                    let _ = ty;
                }
                Ty::List(Box::new(elem))
            }
            ExprKind::Record(entries) => self.record_literal(expr, entries, expected),
            ExprKind::Is(subject, te) => {
                let ty = self.resolve_type(te);
                let value = self.expr(subject, None);
                // `err is PollContractError` of a TS error class: JS's `instanceof`.
                if let Some(class) = self.error_class(&ty) {
                    self.class_subject(subject, &value, &class);
                    self.out.is_tests.insert(expr.id, Ty::Foreign(class.into()));
                    return Ty::Bool;
                }
                let tested = matches!(ty, Ty::Str | Ty::Int | Ty::Float | Ty::Bool | Ty::List(_));
                if !tested {
                    self.report(
                        Diagnostic::error(
                            "B0213",
                            te.span,
                            format!(
                                "`is` tests for a string, a number, a bool or a list, not {}",
                                self.show(&ty)
                            ),
                        )
                        .label("not a type JS can test")
                        .help("a Bloom type's cases are an enum's: `match` on it")
                        .spec("47-the-foreign-boundary"),
                    );
                } else if !matches!(self.resolve(&value), Ty::Foreign(_) | Ty::Unknown | Ty::Var(_)) {
                    self.report(
                        Diagnostic::error(
                            "B0213",
                            subject.span,
                            format!("`is` tests a TS value, and this is {}", self.show(&value)),
                        )
                        .label("its type is already known")
                        .help("a Bloom value's cases are an enum's: `match` on it")
                        .spec("47-the-foreign-boundary"),
                    );
                }
                self.out.is_tests.insert(expr.id, ty);
                Ty::Bool
            }
            ExprKind::CastAs(subject, te, forced) => {
                let target = self.resolve_type(te);
                let value = self.expr(subject, None);
                if let Ty::Strings(set) = self.resolve(&target)
                    && !set.token
                {
                    return self.union_cast(expr, subject, &value, &target, set, *forced);
                }
                if *forced {
                    self.report(
                        Diagnostic::error(
                            "B0213",
                            te.span,
                            format!(
                                "`as!` casts to a string literal union, and {} is not one",
                                self.show(&target)
                            ),
                        )
                        .label("not a literal union")
                        .help("write `as?` and handle `none`, or `x!` on an optional")
                        .spec("62-control-flow-and-errors-20"),
                    );
                    return target;
                }
                // `item as? Post` of an `any Titled`: the value when its witness is `Post`'s
                // (Swift's dynamic cast of an existential).
                let opened = match self.resolve(&value) {
                    Ty::Option(inner) => self.resolve(&inner),
                    other => other,
                };
                if let Ty::Any(protocol) = opened
                    && let Ty::Adt(def, _) = self.resolve(&target)
                {
                    if !self.out.defs[def].generics.is_empty() {
                        self.no_cast(te.span, &target);
                        return Ty::Option(Box::new(target));
                    }
                    let conforms =
                        self.out.conformances.iter().any(|c| c.def == def && c.protocol == protocol)
                            || self.out.defs[def].origin != Origin::Local;
                    if !conforms {
                        let (shown, name) = (self.show(&target), self.out.defs[protocol].name.clone());
                        self.report(
                            Diagnostic::error(
                                "B0232",
                                te.span,
                                format!("{shown} does not conform to `{name}`, so this cast never succeeds"),
                            )
                            .help(format!("cast to a type that conforms to `{name}`"))
                            .label(format!("an `any {name}` is never one"))
                            .spec("48-protocols"),
                        );
                    }
                    self.out.existential_casts.insert(expr.id, (def, protocol));
                    return Ty::Option(Box::new(target));
                }
                // `err as? PollContractError` of a TS error class: the error when it is one.
                if let Some(class) = self.error_class(&target) {
                    self.class_subject(subject, &value, &class);
                    self.out.is_tests.insert(expr.id, Ty::Foreign(class.into()));
                    return Ty::Option(Box::new(target));
                }
                match self.cast_fn(&target) {
                    Some((func, f)) => {
                        // `error as? JSError` on a TS value (a `.catch` callback's error, a
                        // `JSONValue`): the cast tests it at run time, as Swift's `Any as? Error`.
                        let foreign_error = matches!(self.resolve(&value), Ty::Foreign(_))
                            && f.params.first().is_some_and(|p| self.resolve(&p.ty) == Ty::JsError);
                        if foreign_error {
                            self.out.foreign_casts.insert(expr.id);
                        } else if let Some(param) = f.params.first()
                            && !self.coerce(&value, &param.ty)
                        {
                            self.mismatch(subject.span, &value, &param.ty);
                        }
                        self.out.casts.insert(expr.id, func);
                        Ty::Option(Box::new(target))
                    }
                    None => {
                        self.no_cast(te.span, &target);
                        Ty::Option(Box::new(target))
                    }
                }
            }
            ExprKind::Spread(inner) => {
                self.report(
                    Diagnostic::error("B0207", expr.span, "`..` spreads a list into a list literal")
                        .label("not in `[…]`")
                        .help("write `[..a, b]`, or `S(..s)` for a struct")
                        .spec("6-expressions-and-control-flow"),
                );
                self.expr(inner, None)
            }
            ExprKind::Map(entries) => {
                // `[1: "a"]`, `[p: 2]` (Swift's `Dictionary<K, V>`): keyed by what is expected, or
                // by the first key; `["a": 1]` and `[:]` with nothing expected are `[String: V]`.
                let key = match &expected_resolved {
                    Some(Ty::Dict(key, _)) => Some((**key).clone()),
                    Some(Ty::Map(_)) => None,
                    _ => match entries.first() {
                        Some((first, _)) if !matches!(first.kind, ExprKind::Str { .. }) => {
                            let ty = self.expr(first, None);
                            match self.resolve(&ty) {
                                Ty::Str | Ty::Strings(_) | Ty::Unknown => None,
                                other => Some(other),
                            }
                        }
                        _ => None,
                    },
                };
                let value = match &expected_resolved {
                    Some(Ty::Map(value) | Ty::Dict(_, value)) => (**value).clone(),
                    _ => self.fresh(),
                };
                for (index, (k, item)) in entries.iter().enumerate() {
                    match &key {
                        // The first key, read already to key the literal.
                        Some(_) if index == 0 && !matches!(expected_resolved, Some(Ty::Dict(..))) => {}
                        Some(key) => {
                            self.expr(k, Some(key));
                        }
                        None => {
                            self.expr(k, Some(&Ty::Str));
                        }
                    }
                    self.expr(item, Some(&value));
                }
                match key {
                    Some(key) => {
                        if let Some((first, _)) = entries.first() {
                            self.require_hashable(&key, first.span, "a dictionary's key");
                        }
                        Ty::Dict(Box::new(key), Box::new(value))
                    }
                    None => Ty::Map(Box::new(value)),
                }
            }
            ExprKind::Unary(op, operand) => match op {
                UnaryOp::Not => {
                    self.expr(operand, Some(&Ty::Bool));
                    Ty::Bool
                }
                UnaryOp::BitNot => {
                    let ty = self.expr(operand, Some(&Ty::Int));
                    match self.resolve(&ty) {
                        Ty::Int | Ty::Unknown | Ty::Never => {}
                        Ty::Var(_) => {
                            self.unify(&ty, &Ty::Int);
                        }
                        other => self.operand_error(operand.span, "`~`", &other),
                    }
                    Ty::Int
                }
                UnaryOp::Neg => {
                    // A number, whatever optional is expected of the negation (`x ?? -1`).
                    let hint = match &expected_resolved {
                        Some(Ty::Option(inner)) => Some((**inner).clone()),
                        Some(Ty::Int | Ty::Float) => expected_resolved.clone(),
                        _ => None,
                    };
                    let ty = self.expr(operand, hint.as_ref());
                    let ty = self.resolve(&ty);
                    // A TS value negated is a number (`-event.translationY`), checked by TS.
                    if let Ty::Foreign(_) = ty {
                        self.out.foreign_checks.insert(operand.id, Ty::Float);
                        return Ty::Float;
                    }
                    // `-v` of a type with `static prefix func -`: its function (`T$$neg`).
                    if let Some((func, f)) = self.operator_fn(&ty, "-", true, expr.span) {
                        if !self.unify(&f.params[0].ty, &ty) {
                            self.mismatch(operand.span, &ty, &f.params[0].ty);
                        }
                        self.out.operator_calls.insert(expr.id, func);
                        return f.ret.clone();
                    }
                    if !matches!(ty, Ty::Int | Ty::Float | Ty::Unknown) {
                        self.operand_error(operand.span, "`-`", &ty);
                    }
                    ty
                }
            },
            ExprKind::Binary(op, lhs, rhs) => self.binary(expr, *op, lhs, rhs, expected_resolved.as_ref()),
            ExprKind::Ternary(cond, then, otherwise) => {
                // An item of a list literal (an open type): a chain that ends in `none` is the
                // optional of its branches, so they are not held to the first one's type.
                let open = expected.filter(|e| {
                    matches!(self.resolve(e), Ty::Var(_)) && (ends_in_none(then) || ends_in_none(otherwise))
                });
                if let Some(var) = open {
                    let var = var.clone();
                    let joined = self.infer(expr, None);
                    if !self.coerce(&joined, &var) {
                        self.mismatch(expr.span, &joined, &var);
                    }
                    return joined;
                }
                // Where a TS type is expected (`minHeight: web ? "var(…)" : 384`, RN's
                // `DimensionValue`): each branch is TS's to check against it, as a literal's
                // elements are, never joined to the other's type.
                if let Some(foreign @ Ty::Foreign(_)) = expected_resolved.as_ref().map(|e| match e {
                    Ty::Option(inner) => self.resolve(inner),
                    other => other.clone(),
                }) {
                    self.expr(cond, Some(&Ty::Bool));
                    self.hook_allowed = false;
                    self.push();
                    self.narrow_present(cond);
                    self.boundary(then, Some(&foreign));
                    self.pop();
                    self.push();
                    self.narrow(cond, BinaryOp::Eq, BinaryOp::Or);
                    self.boundary(otherwise, Some(&foreign));
                    self.pop();
                    return expected_resolved.clone().unwrap_or(foreign);
                }
                // In a child's place, so are its branches (`c ? Text(…) : xs.map(f)`).
                let slot = self.child_slots.contains(&expr.id);
                if slot {
                    self.child_slots.extend([then.id, otherwise.id]);
                }
                // A text run: each branch is a run of its own, a view or a string (`RawText(c ?
                // Text("v") : s ?? "")`), as TS's `<Text>{c ? <Link/> : s}</Text>` is.
                if self.run_slots.contains(&expr.id) {
                    self.run_slots.extend([then.id, otherwise.id]);
                    self.expr(cond, Some(&Ty::Bool));
                    self.hook_allowed = false;
                    self.push();
                    self.narrow_present(cond);
                    let a = self.expr(then, None);
                    self.pop();
                    self.push();
                    self.narrow(cond, BinaryOp::Eq, BinaryOp::Or);
                    let b = self.expr(otherwise, None);
                    self.pop();
                    let run = |this: &Self, ty: &Ty| {
                        let ty = match this.resolve(ty) {
                            Ty::Option(inner) => this.resolve(&inner),
                            other => other,
                        };
                        matches!(ty, Ty::Str | Ty::Strings(_) | Ty::Int | Ty::Float | Ty::Unknown | Ty::Never)
                            || this.is_view(&ty)
                    };
                    // A view and a string: a run either way. Two of a kind join as anywhere.
                    if run(self, &a) && run(self, &b) && self.is_view(&a) != self.is_view(&b) {
                        self.out.mixed_runs.insert(expr.id);
                        return Ty::View(None);
                    }
                    return self.join(&a, &b, expr.span);
                }
                self.expr(cond, Some(&Ty::Bool));
                // A hook in a branch runs only sometimes (B0420).
                self.hook_allowed = false;
                // `p != none ? p.x : d` / `p == none ? d : p.x`: present in the branch that knows.
                self.push();
                self.narrow_present(cond);
                // With nothing expected, a string literal branch is its literal (`c ? "96" : "48"`
                // is `"96" | "48"`, as TS's `const` infers), so it fits a token set.
                let then_lit = expected.is_none().then(|| string_literal(then)).flatten();
                let a = match &then_lit {
                    Some(lit) => self.expr(then, Some(&lit.clone())),
                    None => self.expr(then, expected),
                };
                self.pop();
                // `c ? f : none` is `F?`: `none` is not held to the other branch's type.
                // An `Int` branch does not hold a `Float` one to `Int` (`c ? 0 : 0.5` is `Float`).
                let int = Ty::Int == self.resolve(&a);
                let else_lit = expected.is_none().then(|| string_literal(otherwise)).flatten();
                // `c ? x : d ? y : none` (R3): the rest of the chain ends in `none`, so it is held
                // to `x`'s optional, not to `x`'s type.
                // `c ? s : opt?.x`: the other branch may be `none` too (an optional chain), so it
                // is held to `s`'s optional and the two join to it.
                // An optional `x` is its own optional: `c ? name : d ? "s" : none` of a `String?`
                // name is `String?`, never `String??` (Swift flattens none here either).
                let optional_a = (expected.is_none()
                    && (ends_in_none(otherwise) || optional_chain(otherwise)))
                .then(|| match self.resolve(&a) {
                    Ty::Option(_) => a.clone(),
                    _ => Ty::Option(Box::new(a.clone())),
                });
                let hint = match otherwise.kind {
                    _ if else_lit.is_some() => else_lit.as_ref(),
                    _ if then_lit.is_some() => None,
                    ExprKind::None => expected,
                    _ if int => expected,
                    _ if optional_a.is_some() => optional_a.as_ref(),
                    _ => expected.or(Some(&a)).filter(|_| !matches!(then.kind, ExprKind::None)),
                };
                // The first branch's type held to the other is inferred, not declared.
                if expected.is_none() {
                    inferred_calls(otherwise, &mut self.inferred_expected);
                }
                self.push();
                self.narrow(cond, BinaryOp::Eq, BinaryOp::Or);
                let b = self.expr(otherwise, hint);
                self.pop();
                // A view and a list of views, as a child: TS's `Child` is either.
                if slot
                    && (self.child_list(&a).is_some() || self.child_list(&b).is_some())
                    && [(&a, then), (&b, otherwise)].iter().all(|(t, e)| {
                        self.is_view(t) || self.child_list(t).is_some() || matches!(e.kind, ExprKind::None)
                    })
                {
                    return Ty::View(None);
                }
                self.join(&a, &b, expr.span)
            }
            ExprKind::Await(inner) => self.await_expr(expr, inner, expected_resolved.as_ref()),
            ExprKind::Try(inner) => self.try_expr(expr, inner),
            ExprKind::Force(inner) => self.force(inner, expected_resolved.as_ref()),
            // `try f()`: a JS exception propagates; `try? f()` is `none` when it throws.
            ExprKind::Throwing(kind, inner) => {
                let expected_inner = match (kind, expected.map(|e| self.resolve(e))) {
                    (TryKind::Optional, Some(Ty::Option(inner))) => Some(*inner),
                    (TryKind::Optional, _) => None,
                    // `try await`: what is awaited may be a TS promise's `Result`, unwrapped below.
                    _ if matches!(inner.kind, ExprKind::Await(_)) => None,
                    (_, want) => want,
                };
                if *kind == TryKind::Plain {
                    self.unhandled_try(expr.span);
                }
                // `try? f() ?? x`: the `try?` covers the `??` too (Swift's reading).
                let outer_default = self.try_default.take();
                if *kind == TryKind::Optional
                    && let ExprKind::Binary(BinaryOp::Default, ..) = &inner.kind
                {
                    self.try_default = Some((inner.id, expr.span.start));
                }
                let outer = std::mem::replace(&mut self.trying, true);
                let ty = self.expr(inner, expected_inner.as_ref());
                self.trying = outer;
                self.try_default = outer_default;
                // `try await` on a TS promise: its rejection is thrown, not a `Result`; `try?
                // await` is `none` on one, as for any throwing call.
                if let ExprKind::Await(_) = &inner.kind
                    && self.out.awaits.get(&inner.id) == Some(&AwaitRes::Ts)
                    && let Ty::Result(value, _) = self.resolve(&ty)
                {
                    self.out.awaits.insert(inner.id, AwaitRes::Bloom);
                    self.out.types.insert(inner.id, (*value).clone());
                    return match (kind, self.resolve(&value)) {
                        (TryKind::Optional, Ty::Option(_) | Ty::Unit) => *value,
                        (TryKind::Optional, _) => Ty::Option(value),
                        _ => *value,
                    };
                }
                match (kind, self.resolve(&ty)) {
                    (TryKind::Optional, Ty::Option(_)) => ty,
                    (TryKind::Optional, Ty::Unit) => Ty::Unit,
                    (TryKind::Optional, _) => Ty::Option(Box::new(ty)),
                    _ => ty,
                }
            }
            ExprKind::Field(object, name) => self.field(expr, object, name),
            ExprKind::OptField(object, name) => {
                let ty = self.expr(object, None);
                match self.resolve(&ty) {
                    Ty::Option(inner) => {
                        let field = self.member(expr, &inner, name, object.span);
                        let claim = self.is_claim_only(object);
                        self.claim_link(expr, claim, &field);
                        self.rechain(expr, field)
                    }
                    // `input?.object` of a held JSON value a test narrowed (`input != none && input?.object …`):
                    // the standard library's extension property, as `input.object` and `body["input"]?.object`
                    // read it. Read as a TS field it was `.object`, always `undefined` (Gemies' SDK, 2026-12-17).
                    Ty::Foreign(text) if is_json(&text) => {
                        let field = self.member(expr, &Ty::Foreign(text), name, object.span);
                        self.claim_link(expr, true, &field);
                        self.rechain(expr, field)
                    }
                    Ty::Foreign(text) => foreign_field(&text, &name.name),
                    Ty::Unknown => Ty::Unknown,
                    // `viewPost?.authors` where TS says `viewPost` is always there: kept, as a guard.
                    other if self.ts_claimed(object, &ty) => {
                        let field = self.member(expr, &other, name, object.span);
                        self.claim_link(expr, true, &field);
                        self.rechain(expr, field)
                    }
                    other => {
                        let shown = self.show(&other);
                        self.warn_optional_chain(
                            name.span,
                            &shown,
                            Span::new(name.span.start - 2, name.span.start),
                        );
                        self.member(expr, &other, name, object.span)
                    }
                }
            }
            ExprKind::OptIndex(object, index) => {
                let ty = self.expr(object, None);
                let inner = match self.resolve(&ty) {
                    Ty::Option(inner) => Some(self.resolve(&inner)),
                    Ty::Foreign(_) | Ty::Unknown => None,
                    // `post.tags?[0]` where TS says `tags` is always there: kept, as a guard.
                    other if self.ts_claimed(object, &ty) => Some(other),
                    other => {
                        self.report(
                            Diagnostic::error(
                                "B0201",
                                index.span,
                                format!("`?[…]` reads an optional, and this is {}", self.show(&other)),
                            )
                            .label("never `none`")
                            .help("write `[…]`")
                            .spec("45-enums-option-and-result"),
                        );
                        Some(other)
                    }
                };
                let json = match &inner {
                    Some(Ty::Foreign(text)) => is_json(text),
                    None => matches!(self.resolve(&ty), Ty::Foreign(text) if is_json(&text)),
                    _ => false,
                };
                if json {
                    let read = self.json_read(expr, index);
                    return self.rechain(expr, read);
                }
                match inner {
                    // `xs?[1..<3]`: the slice, `none` with `xs`.
                    Some(Ty::List(elem)) if self.slice_index(index) => {
                        self.out.slices.insert(expr.id);
                        self.rechain(expr, Ty::List(elem))
                    }
                    Some(Ty::List(elem)) => {
                        self.expr(index, Some(&Ty::Int));
                        self.rechain(expr, *elem)
                    }
                    Some(Ty::Map(value)) => {
                        self.expr(index, Some(&Ty::Str));
                        self.rechain(expr, Ty::Option(value))
                    }
                    Some(Ty::Dict(key, value)) => {
                        self.expr(index, Some(&key));
                        self.rechain(expr, Ty::Option(value))
                    }
                    Some(Ty::Foreign(text)) => {
                        self.boundary(index, None);
                        foreign_of(&text, |t| format!("{t}[number]"))
                    }
                    None => {
                        self.boundary(index, None);
                        match self.resolve(&ty) {
                            Ty::Foreign(text) => foreign_of(&text, |t| format!("{t}[number]")),
                            _ => Ty::Unknown,
                        }
                    }
                    Some(Ty::Unknown) => Ty::Unknown,
                    Some(other) => {
                        self.expr(index, None);
                        self.report(
                            Diagnostic::error(
                                "B0205",
                                index.span,
                                format!("{} has no subscript", self.show(&other)),
                            )
                            .label("not a list or a dictionary")
                            .help("declare a `subscript` on the type, or index a list or a dictionary")
                            .spec("12-standard-library-surface-draft"),
                        );
                        Ty::Unknown
                    }
                }
            }
            // `x[keyPath: kp]`: the field `kp` names, of the type it gives.
            ExprKind::KeyPathIndex(object, key) => {
                let root = self.expr(object, None);
                let value = self.fresh();
                let want = Ty::KeyPath(Box::new(root), Box::new(value.clone()), false);
                let given = self.expr(key, Some(&want));
                if !self.coerce(&given, &want) {
                    self.mismatch(key.span, &given, &want);
                }
                self.resolve(&value)
            }
            ExprKind::Index(object, index) => {
                let ty = self.expr(object, None);
                // `q?.xs[0]`: a subscript is a link of the chain, as Swift's is.
                let (ty, chained) = match self.unchain(object, &ty) {
                    Some(inner) => (inner, true),
                    None => (ty, false),
                };
                let read = match self.resolve(&ty) {
                    // `xs[1..<3]`, `xs[2...]`: the elements a range of indices covers.
                    Ty::List(elem) if self.slice_index(index) => {
                        self.out.slices.insert(expr.id);
                        Ty::List(elem)
                    }
                    // `s[1..<3]`, `s[..<n]`: the characters a range of `Int` offsets covers (Bloom
                    // indexes a string by its characters' offsets, where Swift takes
                    // `String.Index`).
                    Ty::Str | Ty::Strings(_) if self.slice_index(index) => {
                        self.out.slices.insert(expr.id);
                        Ty::Str
                    }
                    // `xs[i]` is the element, as in Swift: out of range is a trap (dev
                    // builds check it), and `xs.at(i)` is the optional read.
                    Ty::List(elem) => {
                        // `xs[window()]`, `xs[box.range]`: a value that may be a range is read for
                        // what it is, then held to `Int` when it is not one.
                        let probe =
                            matches!(index.kind, ExprKind::Call(_) | ExprKind::Field(..) | ExprKind::Name(_));
                        let given = self.expr(index, if probe { None } else { Some(&Ty::Int) });
                        if probe
                            && !matches!(self.resolve(&given), Ty::Range(..))
                            && !self.coerce(&given, &Ty::Int)
                        {
                            self.mismatch(index.span, &given, &Ty::Int);
                        }
                        // `xs[r]` of a range value: a slice too.
                        if let Ty::Range(bound, closed) = self.resolve(&given) {
                            self.range_elements(index, index.span, &bound, closed);
                            self.out.slices.insert(expr.id);
                            Ty::List(elem)
                        } else {
                            let optional = matches!(self.resolve(&elem), Ty::Option(_));
                            self.out.list_reads.insert(expr.id, optional);
                            *elem
                        }
                    }
                    Ty::Map(value) => {
                        self.expr(index, Some(&Ty::Str));
                        Ty::Option(value)
                    }
                    Ty::Dict(key, value) => {
                        self.expr(index, Some(&key));
                        Ty::Option(value)
                    }
                    // `grid[r, c]` of a type with a `subscript` (Swift's): its `T$subscript`.
                    ref root @ Ty::Adt(..) if self.has_subscript(root) => {
                        let call = subscript_call(object, index);
                        let member = Ident { name: "subscript".into(), span: index.span };
                        let root = root.clone();
                        self.extension_call(expr, &call, &root, &member).unwrap_or(Ty::Unknown)
                    }
                    // `prefs[key]`: a key path's field.
                    ref root @ (Ty::Adt(..) | Ty::Partial(_)) if self.is_struct(root) => {
                        let (base, partial) = match root {
                            Ty::Partial(inner) => (self.resolve(inner), true),
                            other => (other.clone(), false),
                        };
                        let value = self.fresh();
                        let key = Ty::KeyPath(Box::new(base.clone()), Box::new(value.clone()), false);
                        match &index.kind {
                            ExprKind::KeyPath { .. } => {
                                self.expr(index, Some(&key));
                            }
                            // `SIZES[size]` with `size: "small" | "large"`, TS's `T[K]`: the
                            // fields those keys name, joined.
                            _ => {
                                let given = self.expr(index, None);
                                match self.resolve(&given) {
                                    Ty::Strings(set) if !set.values.is_empty() => {
                                        let fields = match &base {
                                            Ty::Adt(def, args) => self.out.defs[*def]
                                                .fields()
                                                .iter()
                                                .map(|f| (f.name.clone(), substitute(&f.ty, args)))
                                                .collect::<Vec<_>>(),
                                            _ => Vec::new(),
                                        };
                                        let mut joined: Option<Ty> = None;
                                        for key_name in &set.values {
                                            match fields.iter().find(|(n, _)| n == key_name) {
                                                Some((_, ty)) => {
                                                    joined = Some(match joined {
                                                        Some(j) => self.join(&j, ty, expr.span),
                                                        None => ty.clone(),
                                                    });
                                                }
                                                None => {
                                                    let name =
                                                        Ident { name: key_name.clone(), span: index.span };
                                                    self.unknown_field(&name, &base);
                                                }
                                            }
                                        }
                                        if let Some(joined) = joined {
                                            self.unify(&value, &joined);
                                        }
                                    }
                                    other => {
                                        if !self.coerce(&other, &key) {
                                            self.mismatch(index.span, &other, &key);
                                        }
                                    }
                                }
                            }
                        }
                        let value = self.resolve(&value);
                        match value {
                            Ty::Option(_) => value,
                            other if partial => Ty::Option(Box::new(other)),
                            other => other,
                        }
                    }
                    Ty::Foreign(text) if is_json(&text) => self.json_read(expr, index),
                    Ty::Foreign(text) => {
                        self.boundary(index, None);
                        foreign_of(&text, |t| format!("{t}[number]"))
                    }
                    Ty::Unknown => Ty::Unknown,
                    other => {
                        self.report(
                            Diagnostic::error(
                                "B0201",
                                object.span,
                                format!("{} cannot be indexed", self.show(&other)),
                            )
                            .label("not a list or a map")
                            .help("index a list (`xs[0]`), a dictionary (`d[key]`), or a type with a `subscript`")
                            .spec("12-standard-library-surface-draft"),
                        );
                        Ty::Unknown
                    }
                };
                if chained { self.rechain(expr, read) } else { read }
            }
            ExprKind::Call(call) => self.call(expr, call, expected_resolved.as_ref()),
            // `{}` where a struct (or a patch) is expected is an empty record, not a closure;
            // where its optional is expected too (`viewPost?.metadata ?? {}`, a TS type whose
            // fields are all optional).
            ExprKind::Closure(c)
                if c.params.is_empty()
                    && c.body.is_empty()
                    && matches!(&expected_resolved, Some(Ty::Adt(..) | Ty::Partial(_))) =>
            {
                self.record_literal(expr, &[], expected)
            }
            ExprKind::Closure(c)
                if c.params.is_empty()
                    && c.body.is_empty()
                    && let Some(Ty::Option(inner)) = &expected_resolved
                    && matches!(self.resolve(inner), Ty::Adt(..) | Ty::Partial(_)) =>
            {
                let inner = self.resolve(inner);
                self.record_literal(expr, &[], Some(&inner))
            }
            // Where a TS object type Bloom does not map is expected (`var patch: Prefs = {}`, a
            // `Partial<Record<K, V>>`): the empty object, as TS's `{}`. A TS function type Bloom
            // maps is a function, so a `Foreign` here is an object unless its text says otherwise.
            ExprKind::Closure(c)
                if c.params.is_empty()
                    && c.body.is_empty()
                    && matches!(&expected_resolved, Some(Ty::Foreign(text))
                        if !text.is_empty() && !text.contains("=>") && !text.contains("Parameters<")) =>
            {
                self.out.empty_objects.insert(expr.id);
                expected_resolved.clone().expect("matched")
            }
            ExprKind::Closure(c) => self.closure(c, expected_resolved.as_ref(), false),
            ExprKind::If(if_expr) => self.if_expr(if_expr, expected, expr.span),
            ExprKind::Match(m) => self.match_expr(m, expected, expr.span),
        }
    }

    fn operand_error(&mut self, span: Span, op: &str, ty: &Ty) {
        if matches!(ty, Ty::Foreign(_)) {
            self.mismatch(span, ty, &Ty::Float);
            return;
        }
        self.report(
            Diagnostic::error("B0201", span, format!("{op} does not apply to {}", self.show(ty)))
                .label(format!("this is {}", self.show(ty)))
                .help("declare the operator on the type (`static func + (a: T, b: T) -> T`), or convert the operand")
                .spec("61-precedence-high-to-low"),
        );
    }

    fn string(&mut self, expr: &Expr, parts: &[StrPart], expected: Option<&Ty>) -> Ty {
        let mut interpolated = false;
        for part in parts {
            if let StrPart::Interp(inner) = part {
                interpolated = true;
                let ty = self.expr(inner, None);
                match self.resolve(&ty) {
                    Ty::Str
                    | Ty::Int
                    | Ty::Float
                    | Ty::Bool
                    | Ty::Strings(_)
                    | Ty::Foreign(_)
                    | Ty::Unknown
                    | Ty::Var(_) => {}
                    Ty::Adt(def, _) if self.out.defs[def].is_fieldless() => {}
                    Ty::Option(_) => self.report(
                        Diagnostic::error("B0201", inner.span, "an optional is interpolated")
                            .label("it may be `none`, which would print `undefined`")
                            .help("unwrap it first: `${name ?? \"\"}`")
                            .spec("2-lexical-structure"),
                    ),
                    other => self.report(
                        Diagnostic::error(
                            "B0201",
                            inner.span,
                            format!("{} is interpolated into a string", self.show(&other)),
                        )
                        .label("not text, a number or a Bool")
                        .help("interpolate one of its fields")
                        .spec("2-lexical-structure"),
                    ),
                }
            }
        }
        // A literal where an optional choice is expected (`tone ?? "calm"`) is one of its strings.
        let expected = match expected {
            Some(Ty::Option(inner)) => match self.resolve(inner) {
                Ty::Strings(set) => Some(Ty::Strings(set)),
                _ => None,
            },
            other => other.cloned(),
        };
        if let (Some(Ty::Strings(set)), false) = (expected.as_ref(), interpolated) {
            let text = plain_text(parts);
            if ui::token_ok(set, &text) {
                return Ty::Strings(set.clone());
            }
            self.bad_token(expr.span, set, &text, None);
            return Ty::Strings(set.clone());
        }
        Ty::Str
    }

    /// B0502: a literal that is not one of the set's tokens.
    pub fn bad_token(&mut self, span: Span, set: &Rc<StrSet>, text: &str, modifier: Option<&str>) {
        let kind = if set.token { format!("{} token", set.name) } else { format!("`{}`", set.name) };
        let suggestion = ui::closest_token(set, text);
        let shown: Vec<&str> = set
            .values
            .iter()
            .map(String::as_str)
            .filter(|t| {
                !t.starts_with('-')
                    && !t.chars().all(|c| c.is_ascii_digit() || c == '.' || c == '%' || c == '/')
            })
            .collect();
        let label = if shown.len() <= 16 {
            format!("expected one of: {}", shown.join(" "))
        } else {
            format!("expected one of: {} …", shown[..16].join(" "))
        };
        let mut diagnostic = Diagnostic::error("B0502", span, format!("`\"{text}\"` is not a {kind}"))
            .label(label)
            .docs(if set.token {
                ui::token_docs(set)
            } else {
                format!("{}#47-the-foreign-boundary", crate::diagnostic::SPEC_DOCS)
            });
        if let Some(near) = suggestion {
            diagnostic =
                diagnostic.help(format!("did you mean `\"{near}\"`?")).fix(span, format!("\"{near}\""));
        } else if let Some(modifier) = modifier {
            diagnostic = diagnostic.help(format!("see the tokens `.{modifier}()` takes"));
        }
        self.report(diagnostic);
    }

    fn name(&mut self, expr: &Expr, name: &str) -> Ty {
        if let Some(local) = self.lookup(name) {
            if self.out.lazy_views.contains(&local) {
                self.report(
                    Diagnostic::error(
                        "B0612",
                        expr.span,
                        format!("`{name}` loads lazily: it is drawn, not used as a value"),
                    )
                    .label("a lazy view's module is not loaded here")
                    .help(format!(
                        "draw it in a `Deferred {{ {name}(…) }}`, or start loading it with `preload({name})`"
                    ))
                    .spec("10-modules-and-interop"),
                );
            }
            self.used_value(name, local, expr.span);
            self.out.names.insert(expr.id, NameRes::Local(local));
            // `await a + b` of `async let`s: the covering `await` reads each (`implicit_awaits`).
            if self.out.async_lets.contains(&local) && self.covering > 0 {
                if let Some((throws, _)) = self.pending.remove(&local)
                    && throws
                    && !self.trying
                {
                    self.report(
                        Diagnostic::error(
                            "B0223",
                            expr.span,
                            "this `async let` can throw, and it is not awaited with `try`",
                        )
                        .label("its call throws")
                        .help("write `try await`")
                        .spec("6-expressions-and-control-flow"),
                    );
                }
            } else if self.out.async_lets.contains(&local) {
                self.report(
                    Diagnostic::error(
                        "B0227",
                        expr.span,
                        format!("`{name}` is an `async let`: read it with `await {name}`"),
                    )
                    .label("its result is not there yet")
                    .fix(Span::new(expr.span.start, expr.span.start), "await ")
                    .help("read it as `await name`")
                    .spec("8-effects-tasks-and-concurrency"),
                );
            }
            let info = self.out.locals[local].clone();
            if info.kind == LocalKind::Var && info.frame != self.frames.len() - 1 {
                self.var_captured(&info, expr.span);
            }
            if info.kind == LocalKind::Ref {
                if self.ref_object {
                    // `.ref(x)`: the ref itself, for the host view to fill.
                    self.out.ref_objects.insert(expr.id);
                } else if self.out.forwarded_refs.contains(&local) {
                    self.forwarded_read(name, expr.span);
                } else if self.frames.last().is_some_and(|f| f.render) {
                    self.ref_in_render(name, expr.span);
                }
            }
            if info.kind == LocalKind::State && self.frames.last().is_some_and(|f| f.written.contains(&local))
            {
                self.report(
                    Diagnostic::error(
                        "B0410",
                        expr.span,
                        format!("`{name}` is read after it is written in this closure"),
                    )
                    .label("this reads the value the view drew with, not the new one")
                    .help(format!("bind the new value first: `let next = …; {name} = next`, then use `next`"))
                    .spec("73-reactivity-compile-time"),
                );
            }
            return self.instantiate(&info.ty);
        }
        match name {
            "ok" | "err" | "fail" | "toast" | "navigate" | "sleep" | "all" | "race" | "Binding" | "Regex"
            | "catching" | "min" | "max" | "abs" | "round" | "floor" | "ceil" => {
                self.report(
                    Diagnostic::error("B0208", expr.span, format!("`{name}` is called, not passed"))
                        .label("call it")
                        .help(format!("write `{name}(…)`"))
                        .spec("10-modules-and-interop"),
                );
                return Ty::Unknown;
            }
            _ => {}
        }
        if ui::node_by_constructor(name).is_some() {
            self.report(
                Diagnostic::error("B0208", expr.span, format!("`{name}` is a node: call it"))
                    .label("a node constructor")
                    .help(format!("write `{name}(…)` or `{name} {{ … }}`"))
                    .spec("72-builders-modifiers-and-tokens"),
            );
            return Ty::Unknown;
        }
        if self.type_names.contains_key(name) {
            self.report(
                Diagnostic::error("B0208", expr.span, format!("`{name}` is a type, not a value"))
                    .label("a type")
                    .help(format!("construct it (`{name}(…)`) or name one of its cases (`{name}.case`)"))
                    .spec("41-the-types"),
            );
            return Ty::Unknown;
        }
        self.unknown_name(expr.span, name);
        Ty::Unknown
    }

    fn unknown_name(&mut self, span: Span, name: &str) {
        if let Some(renamed) = crate::retired::node(name) {
            self.report(crate::retired::diagnostic(name, renamed, span));
            return;
        }
        if self.overloaded.contains(name) {
            let shown = self.overloads_of(name).join("`, `");
            self.report(
                Diagnostic::error("B0202", span, format!("`{name}` is overloaded: name one by its labels"))
                    .label("more than one function has this name")
                    .help(format!("call one of `{shown}`"))
                    .spec("5-values-functions-and-closures"),
            );
            return;
        }
        let names = self.names_in_scope();
        let help =
            closest(name, names.iter().map(String::as_str)).map(|near| format!("did you mean `{near}`?"));
        let mut diagnostic = Diagnostic::error("B0202", span, format!("cannot find `{name}` in scope"))
            .label("not declared")
            .maybe_help(help.clone())
            .spec("10-modules-and-interop");
        if help.is_none() && name.chars().next().is_some_and(|c| c.is_ascii_lowercase()) {
            diagnostic = diagnostic.help("declare it with `let`, or import it from its module");
        }
        self.report(diagnostic);
    }

    /// A generic function's type with fresh variables for its parameters.
    fn instantiate(&mut self, ty: &Ty) -> Ty {
        match ty {
            Ty::Fn(f) if f.generics > 0 => {
                let args: Vec<Ty> = (0..f.generics).map(|_| self.fresh()).collect();
                // A TS generic's type variables are TS's to infer (`useShallow<S, U>`): one still
                // unknown where a member is read is a TS value (`member`).
                if f.ts {
                    self.ts_vars.extend(args.iter().filter_map(|a| match a {
                        Ty::Var(v) => Some(*v),
                        _ => None,
                    }));
                }
                let params =
                    f.params.iter().map(|p| ParamTy { ty: substitute(&p.ty, &args), ..p.clone() }).collect();
                let bounds = f.bounds.iter().map(|(t, p)| (substitute(t, &args), p.clone())).collect();
                let shapes = f
                    .shapes
                    .iter()
                    .map(|(t, shape)| (substitute(t, &args), substitute(shape, &args)))
                    .collect();
                Ty::Fn(Rc::new(FnTy {
                    params,
                    ret: substitute(&f.ret, &args),
                    bounds,
                    shapes,
                    generics: 0,
                    ..(**f).clone()
                }))
            }
            _ => ty.clone(),
        }
    }

    fn implicit_member(&mut self, expr: &Expr, name: &Ident, expected: Option<&Ty>) -> Ty {
        // The base of a chain (`.dateTime.month(.abbreviated).day()`): the chain's expected type.
        let chained = self.implicit_chains.remove(&expr.id);
        let target = match expected.or(chained.as_ref()) {
            Some(Ty::Option(inner)) => self.resolve(inner),
            Some(other) => self.resolve(other),
            None => Ty::Unknown,
        };
        match &target {
            // `.teamLine` where a `Glyph` is expected (a struct's `icon: Glyph`, `Icon`'s argument):
            // the icon set's glyph component it names.
            Ty::Foreign(text) if is_glyph_type(text) => {
                let component = crate::bloomui::icon_component(&name.name);
                if !crate::bloomui::icon_exists(&component) {
                    self.report(
                        Diagnostic::error(
                            "B0502",
                            name.span,
                            format!(
                                "`.{}` is not an icon of Bloom's set (runtime/icons/glyphs.txt)",
                                name.name
                            ),
                        )
                        .label("not a glyph")
                        .help("name a glyph of Bloom's icon set (docs/icons), or pass the component itself")
                        .spec("7-views"),
                    );
                    return Ty::Unknown;
                }
                self.out.glyphs.insert(expr.id, component);
                target.clone()
            }
            // `.center` where a token set is expected (an object field's `anchor`, `dialogPlacement`):
            // the token its Swift name names, as a modifier's own argument reads one.
            Ty::Strings(set)
                if set.token
                    && let Some(token) = ui::swift_token(&set.name, &name.name) =>
            {
                self.out.swift_tokens.insert(expr.id, token.to_string());
                Ty::Strings(set.clone())
            }
            Ty::Adt(def, args) if matches!(self.out.defs[*def].kind, DefKind::Enum(_)) => {
                let d = self.out.defs[*def].clone();
                match d.variants().iter().position(|v| v.name == name.name) {
                    Some(index) => {
                        if !d.variants()[index].payload.is_empty() {
                            self.report(
                                Diagnostic::error(
                                    "B0207",
                                    expr.span,
                                    format!("`.{}` carries a value", name.name),
                                )
                                .label("call it with its payload")
                                .help(format!("write `.{}(…)`", name.name))
                                .spec("45-enums-option-and-result"),
                            );
                        }
                        self.out.fields.insert(expr.id, FieldRes::EnumCase(*def, index));
                        Ty::Adt(*def, args.clone())
                    }
                    None => {
                        let names: Vec<&str> = d.variants().iter().map(|v| v.name.as_str()).collect();
                        self.unknown_case(name, &names, &target);
                        Ty::Unknown
                    }
                }
            }
            // `.relative`, `.dateTime` where a `DateFormat` is expected: a static member of the
            // struct, as Swift's implicit member expression reads one.
            Ty::Adt(def, _)
                if matches!(self.out.defs[*def].kind, DefKind::Struct(_))
                    && let Some(ty) = {
                        let owner = self.out.defs[*def].name.clone();
                        self.static_member(expr, &owner, name)
                    } =>
            {
                ty
            }
            // `.nan` where a `Double` is expected, `.zero` where an `Int` is: a static member of
            // the built-in type's extension.
            other
                if let Some(owner) = self.extension_owner(other)
                    && let Some(ty) = self.static_member(expr, &owner, name) =>
            {
                ty
            }
            _ => {
                self.report(
                    Diagnostic::error("B0212", expr.span, format!("which type's case is `.{}`?", name.name))
                        .label("no enum type is expected here")
                        .help(format!("name the type: `Type.{}`", name.name))
                        .spec("3-grammar-ebnf"),
                );
                Ty::Unknown
            }
        }
    }

    fn is_struct(&self, ty: &Ty) -> bool {
        match self.resolve(ty) {
            Ty::Adt(def, _) => matches!(self.out.defs[def].kind, DefKind::Struct(_)),
            Ty::Partial(inner) => self.is_struct(&inner),
            _ => false,
        }
    }

    /// `\.field` (its struct from the expected `KeyPath<S, V>`) or `\S.field`.
    /// `\.field`, `\.a.b`, `\.a?.b` (its root from the expected `KeyPath<S, V>`) or `\S.field`.
    /// Where a function is expected (`posts.map(\.title)`, Swift's SE-0249), the key path is
    /// one: `(S) -> V`.
    fn key_path(
        &mut self,
        expr: &Expr,
        root: Option<&Ident>,
        path: &[Ident],
        chained: &[bool],
        expected: Option<&Ty>,
    ) -> Ty {
        let as_fn = match expected {
            Some(Ty::Fn(f)) if f.params.len() == 1 => Some(f.clone()),
            _ => None,
        };
        let expected_root = match expected {
            Some(Ty::KeyPath(root, ..)) => Some(self.resolve(root)),
            Some(Ty::Option(inner)) => match self.resolve(inner) {
                Ty::KeyPath(root, ..) => Some(self.resolve(&root)),
                _ => None,
            },
            Some(Ty::Fn(f)) if f.params.len() == 1 => Some(self.resolve(&f.params[0].ty)),
            _ => None,
        };
        let root_ty = match root {
            Some(name) => match self.type_names.get(&name.name).cloned() {
                Some(TypeName::Def(def)) if matches!(self.out.defs[def].kind, DefKind::Struct(_)) => {
                    let args = match &expected_root {
                        Some(Ty::Adt(d, args)) if *d == def => args.clone(),
                        _ => (0..self.out.defs[def].generics.len()).map(|_| self.fresh()).collect(),
                    };
                    Ty::Adt(def, args)
                }
                _ => {
                    self.report(
                        Diagnostic::error("B0204", name.span, format!("`{}` is not a struct", name.name))
                            .label("a key path starts at a struct")
                            .help("start the key path at a struct: `\\Post.title`")
                            .spec("44-structs"),
                    );
                    return Ty::Unknown;
                }
            },
            None => match expected_root {
                Some(ty @ Ty::Adt(..)) => ty,
                _ => {
                    self.report(
                        Diagnostic::error("B0212", expr.span, "which struct is this key path into?")
                            .label("no `KeyPath<S, V>` is expected here")
                            .help(format!(
                                "name the struct: `\\Type.{}`",
                                path.first().map_or("field", |f| f.name.as_str())
                            ))
                            .spec("44-structs"),
                    );
                    return Ty::Unknown;
                }
            },
        };
        if path.is_empty() {
            return Ty::Unknown;
        }
        // Each segment a field of the struct (or class) before it; `?.` reads through an optional,
        // and makes the whole value optional (Swift's `\.author?.name: KeyPath<Post, String?>`).
        // Writable when every segment is a struct's stored `var` (a class's field is written in
        // place, not through a value's copy).
        let mut ty = root_ty.clone();
        let mut writable = true;
        let mut optional = false;
        for (index, field) in path.iter().enumerate() {
            let through = chained.get(index).copied().unwrap_or(false);
            let mut at = self.resolve(&ty);
            match (&at, through) {
                (Ty::Option(inner), true) => {
                    optional = true;
                    at = self.resolve(inner);
                }
                (Ty::Unknown, _) => return Ty::Unknown,
                (Ty::Option(_), false) => {
                    let shown = self.show(&at);
                    self.report(
                        Diagnostic::error(
                            "B0201",
                            field.span,
                            format!("`.{}` reads {shown}, an optional: write `?.{}`", field.name, field.name),
                        )
                        .label("may be `none`")
                        .fix(Span::new(field.span.start - 1, field.span.start), "?.")
                        .help("write `?.` to read it when it is there, or unwrap it first (`if let x = …`)")
                        .spec("45-enums-option-and-result"),
                    );
                    return Ty::Unknown;
                }
                (_, true) => {
                    let shown = self.show(&at);
                    self.warn_optional_chain(
                        field.span,
                        &shown,
                        Span::new(field.span.start - 2, field.span.start),
                    );
                }
                _ => {}
            }
            let Ty::Adt(def, args) = &at else {
                let shown = self.show(&at);
                self.report(
                    Diagnostic::error(
                        "B0204",
                        field.span,
                        format!("a key path reads a struct's field, and this is {shown}"),
                    )
                    .label("not a struct")
                    .help("read a stored field of a struct in the key path")
                    .spec("44-structs"),
                );
                return Ty::Unknown;
            };
            let Some(f) = self.out.defs[*def].fields().iter().find(|f| f.name == field.name).cloned() else {
                self.unknown_field(field, &at);
                return Ty::Unknown;
            };
            writable &= f.mutable && self.out.defs[*def].class.is_none();
            ty = substitute(&f.ty, args);
        }
        self.out.fields.insert(expr.id, FieldRes::Field);
        let value = match (optional, self.resolve(&ty)) {
            (true, Ty::Option(_)) | (false, _) => ty,
            (true, _) => Ty::Option(Box::new(ty)),
        };
        if let Some(f) = as_fn {
            self.out.key_path_fns.insert(expr.id);
            return Ty::Fn(Rc::new(FnTy {
                params: vec![ParamTy { ty: root_ty, ..f.params[0].clone() }],
                ret: value,
                is_async: false,
                throws: false,
                ..(*f).clone()
            }));
        }
        Ty::KeyPath(Box::new(root_ty), Box::new(value), writable)
    }

    fn binding(&mut self, expr: &Expr, path: &[Ident]) -> Ty {
        let root = &path[0];
        let Some(local) = self.lookup(&root.name) else {
            self.unknown_name(root.span, &root.name);
            return Ty::Unknown;
        };
        // `$report` inside `if report != none { … }`: a binding of the state, of the narrowed
        // type (TS's `[report, setReport]` with `report: string` there).
        let narrowed_ty = self.narrowed_state(local).map(|_| self.out.locals[local].ty.clone());
        let local = self.narrowed_state(local).unwrap_or(local);
        let mut info = self.out.locals[local].clone();
        if let Some(ty) = narrowed_ty {
            info.ty = ty;
        }
        if info.kind == LocalKind::Bound && path.len() == 1 {
            self.out.bindings.insert(expr.id, (local, Vec::new()));
            return Ty::Binding(Box::new(info.ty.clone()));
        }
        if info.kind != LocalKind::State {
            self.report(
                Diagnostic::error(
                    "B0505",
                    expr.span,
                    format!("`${}` binds a state, and `{}` is not one", root.name, root.name),
                )
                .label("not a `@state`")
                .with_label(info.span, "declared here")
                .help(format!(
                    "declare it `@state {} = …` in the view, or pass a `Binding(get: …, set: {{ v in … }})`",
                    root.name
                ))
                .spec("72-builders-modifiers-and-tokens"),
            );
            return Ty::Unknown;
        }
        let mut ty = info.ty.clone();
        let mut fields = Vec::new();
        for field in &path[1..] {
            ty = match self.resolve(&ty) {
                Ty::Adt(def, args) if matches!(self.out.defs[def].kind, DefKind::Struct(_)) => {
                    match self.out.defs[def].fields().iter().find(|f| f.name == field.name) {
                        Some(f) => substitute(&f.ty, &args),
                        None => {
                            self.unknown_field(field, &Ty::Adt(def, args));
                            return Ty::Unknown;
                        }
                    }
                }
                other => {
                    self.report(
                        Diagnostic::error(
                            "B0505",
                            field.span,
                            format!("{} has no fields to bind", self.show(&other)),
                        )
                        .label("not a struct")
                        .help("bind the fields of a struct or a record")
                        .spec("72-builders-modifiers-and-tokens"),
                    );
                    return Ty::Unknown;
                }
            };
            fields.push(field.name.clone());
        }
        self.out.bindings.insert(expr.id, (local, fields));
        Ty::Binding(Box::new(ty))
    }

    /// `a..<b` (`Range<Bound>`) and `a...b` (`ClosedRange<Bound>`), Swift's: the bounds are one
    /// `Comparable` type, the expected range's bound when one is expected, else theirs (an `Int`
    /// beside a `Double` widens, as in arithmetic). Where an array is expected, a range is not one
    /// (B0201, with `Array(…)` as its fix).
    fn range(&mut self, expr: &Expr, closed: bool, lhs: &Expr, rhs: &Expr, expected: Option<&Ty>) -> Ty {
        let expected = expected.map(|e| match self.resolve(e) {
            Ty::Option(inner) => self.resolve(&inner),
            other => other,
        });
        let written = Ty::Range(Box::new(Ty::Int), closed);
        match &expected {
            Some(Ty::Range(bound, expected_closed)) => {
                let bound = (**bound).clone();
                for side in [lhs, rhs] {
                    let ty = self.expr(side, Some(&bound));
                    if !self.coerce(&ty, &bound) {
                        self.mismatch(side.span, &ty, &bound);
                    }
                }
                let ty = Ty::Range(Box::new(bound), closed);
                if closed != *expected_closed {
                    self.mismatch(expr.span, &ty, expected.as_ref().unwrap());
                }
                return ty;
            }
            Some(list @ Ty::List(_)) => {
                let list = list.clone();
                for side in [lhs, rhs] {
                    self.expr(side, Some(&Ty::Int));
                }
                self.mismatch(expr.span, &written, &list);
                return list;
            }
            _ => {}
        }
        let numeric = |t: &Ty| matches!(t, Ty::Int | Ty::Float);
        let hint = expected.as_ref().filter(|e| numeric(e)).cloned();
        let left = self.expr(lhs, hint.as_ref());
        let left = self.actual(lhs, &left);
        let bound = match left {
            Ty::Int => {
                let right = self.expr(rhs, None);
                match self.actual(rhs, &right) {
                    Ty::Float => Ty::Float,
                    Ty::Int | Ty::Unknown | Ty::Never => Ty::Int,
                    Ty::Var(_) => {
                        self.unify(&right, &Ty::Int);
                        Ty::Int
                    }
                    other => {
                        self.mismatch(rhs.span, &other, &Ty::Int);
                        Ty::Int
                    }
                }
            }
            Ty::Float | Ty::Str | Ty::Date => {
                let right = self.expr(rhs, Some(&left));
                if !self.coerce(&right, &left) {
                    self.mismatch(rhs.span, &right, &left);
                }
                left
            }
            Ty::Strings(_) => {
                self.expr(rhs, Some(&Ty::Str));
                Ty::Str
            }
            Ty::Var(_) => {
                let right = self.expr(rhs, None);
                self.unify(&left, &right);
                self.resolve(&right)
            }
            Ty::Unknown | Ty::Never => {
                self.expr(rhs, None);
                Ty::Unknown
            }
            // Any `Comparable` bound (a struct with `static func <`, a `T: Comparable`, an enum's
            // cases): Swift's `Range<Bound: Comparable>`.
            ref comparable if self.ordering(comparable).is_some() => {
                let right = self.expr(rhs, Some(comparable));
                if !self.coerce(&right, comparable) {
                    self.mismatch(rhs.span, &right, comparable);
                }
                comparable.clone()
            }
            other => {
                self.operand_error(lhs.span, &format!("`{}`", if closed { "..." } else { "..<" }), &other);
                self.expr(rhs, None);
                Ty::Unknown
            }
        };
        Ty::Range(Box::new(bound), closed)
    }

    fn binary(&mut self, expr: &Expr, op: BinaryOp, lhs: &Expr, rhs: &Expr, expected: Option<&Ty>) -> Ty {
        match op {
            BinaryOp::HalfOpen | BinaryOp::Closed => {
                self.range(expr, op == BinaryOp::Closed, lhs, rhs, expected)
            }
            BinaryOp::And | BinaryOp::Or => {
                let left = self.expr(lhs, None);
                // A hook on the right runs only sometimes (B0420).
                self.hook_allowed = false;
                // `f || b` of a TS value `f`: JS's value `||`, `b` when `f` is falsy, typed
                // as `b` and checked by tsc (`satisfies`).
                if op == BinaryOp::Or
                    && matches!(self.resolve(&left), Ty::Foreign(_))
                    && !matches!(expected.map(|e| self.resolve(e)), Some(Ty::Bool))
                {
                    let right = self.expr(rhs, expected);
                    match self.resolve(&right) {
                        Ty::Bool | Ty::Foreign(_) | Ty::Unknown => {}
                        _ => {
                            self.out.foreign_checks.insert(expr.id, right.clone());
                        }
                    }
                    return right;
                }
                // `title || "Untitled"` of an optional that is not a `Bool` (a TS `string | null`
                // reads as `String?`): JS's value `||` too, the other side when it is absent or
                // falsy, as the TS it came from wrote it.
                if op == BinaryOp::Or
                    && let Ty::Option(inner) = self.resolve(&left)
                    && !matches!(self.resolve(&inner), Ty::Bool)
                    && !matches!(expected.map(|e| self.resolve(e)), Some(Ty::Bool))
                {
                    // The other side may be absent too (`user.username || user.handle`): then
                    // so is the whole, as JS's `||` gives it.
                    let optional = Ty::Option(inner.clone());
                    let right = self.expr(rhs, Some(&optional));
                    let mut inside = rhs;
                    while let ExprKind::Paren(e) = &inside.kind {
                        inside = e;
                    }
                    let own = self.out.types.get(&inside.id).cloned().unwrap_or(right);
                    let own = match self.resolve(&own) {
                        // Checked as the optional (`satisfies T | undefined`).
                        Ty::Foreign(_) => return optional,
                        Ty::Option(r) => *r,
                        other => other,
                    };
                    let joined = self.join(&inner, &own, expr.span);
                    return if self.may_be_absent(rhs) { Ty::Option(Box::new(joined)) } else { joined };
                }
                // As `expr(lhs, Some(Bool))` would have.
                if let Some(recorded) = &mut self.expected {
                    recorded.push((lhs.span, Ty::Bool));
                }
                if matches!(self.resolve(&left), Ty::Foreign(_)) {
                    self.out.foreign_checks.insert(lhs.id, Ty::Bool);
                } else if !self.coerce(&left, &Ty::Bool) {
                    self.mismatch(lhs.span, &left, &Ty::Bool);
                }
                // `x != none && x.isEmpty`: `x` is present on the right of `&&`.
                // `x == none || x.isEmpty`: present on the right of `||`.
                self.push();
                if op == BinaryOp::And {
                    self.narrow_present(lhs);
                } else {
                    self.narrow(lhs, BinaryOp::Eq, BinaryOp::Or);
                }
                self.expr(rhs, Some(&Ty::Bool));
                self.pop();
                Ty::Bool
            }
            BinaryOp::Default => {
                let left = self.expr(lhs, None);
                // A hook on the right runs only sometimes (B0420).
                self.hook_allowed = false;
                // `ts.authors ?? []` where TS says `authors` is always there: TS's claim, so the
                // fallback is kept, as for an optional.
                let left = match self.resolve(&left) {
                    Ty::Option(_) | Ty::Unknown | Ty::Foreign(_) | Ty::Var(_) => left,
                    other if self.ts_claimed(lhs, &left) => Ty::Option(Box::new(other)),
                    _ => left,
                };
                match self.resolve(&left) {
                    // `viewPost?.metadata ?? {}` where TS's type has required fields: TS's
                    // `State | {}`, every field optional, so it is a `Partial<State>`.
                    Ty::Option(inner)
                        if is_empty_braces(rhs)
                            && expected.is_none_or(|e| matches!(self.resolve(e), Ty::Var(_)))
                            && self.ts_claimed(lhs, &left)
                            && matches!(self.resolve(&inner), Ty::Adt(def, _)
                                if matches!(self.out.defs[def].kind, DefKind::Struct(_))
                                    && self.out.defs[def].fields().iter().any(|f| f.default == FieldDefault::None
                                        && !matches!(f.ty, Ty::Option(_)))) =>
                    {
                        let partial = Ty::Partial(inner.clone());
                        self.expr(rhs, Some(&partial));
                        self.out.partial_fallbacks.insert(rhs.id);
                        partial
                    }
                    Ty::Option(inner) => {
                        // A literal's optional (`c ? "x" : none`) falls back to any string, as TS's
                        // `"x" | ""`: the two are joined (R3).
                        let literal = matches!(self.resolve(&inner), Ty::Strings(set) if !set.token);
                        // `x ?? .nan`: an implicit member is the left side's type's, as in Swift.
                        let implicit = matches!(rhs.kind, ExprKind::ImplicitMember(_))
                            || (matches!(rhs.kind, ExprKind::Call(_) | ExprKind::Field(..))
                                && implicit_root(rhs).is_some());
                        let hint = match expected {
                            _ if implicit && !matches!(self.resolve(&inner), Ty::Var(_) | Ty::Unknown) => {
                                (*inner).clone()
                            }
                            Some(e) => e.clone(),
                            None if literal => Ty::Str,
                            None => (*inner).clone(),
                        };
                        // `x ?? (c ? a : b)` with no `none` branch: the branches are the value
                        // (Swift's `T? ?? T` is `T`), so they are not read as optionals.
                        let mut inner_rhs = rhs;
                        while let ExprKind::Paren(e) = &inner_rhs.kind {
                            inner_rhs = e;
                        }
                        let plain_ternary =
                            matches!(inner_rhs.kind, ExprKind::Ternary(..)) && !ends_in_none(inner_rhs);
                        // `x ?? JSONValue.null`: an untyped foreign value (`JSONValue`) is no
                        // optional, so its `null` stays JSON's `null` (not read as `none`).
                        let untyped = matches!(self.resolve(&hint), Ty::Foreign(text) if &*text == "unknown");
                        let rhs_expected = if plain_ternary || untyped {
                            hint.clone()
                        } else {
                            Ty::Option(Box::new(hint.clone()))
                        };
                        let right = self.expr(rhs, Some(&rhs_expected));
                        let _ = right;
                        // `x ?? y` is optional only when `y` is.
                        // Its own type, through parentheses (`a ?? (s == "GET")` is a `Bool`):
                        // a parenthesised value is recorded as what it was asked to be.
                        let right_ty = self
                            .out
                            .types
                            .get(&inner_rhs.id)
                            .or_else(|| self.out.types.get(&rhs.id))
                            .cloned()
                            .unwrap_or(Ty::Unknown);
                        match self.resolve(&right_ty) {
                            Ty::Option(_) => Ty::Option(inner),
                            // `x ?? foreign` (`user.color ?? cached?.color`): TS's, checked where it lands.
                            Ty::Foreign(_) => right_ty,
                            Ty::Str | Ty::Strings(_) if literal => self.join(&inner, &right_ty, expr.span),
                            _ => {
                                if self.coerce(&right_ty, &inner) {
                                    return *inner;
                                }
                                // Both sides fit what is expected (`headerAuthors ?? []` where a
                                // `[PostUser]` is taken, `HydratedAuthor` extending `PostUser`).
                                if let Some(e) = expected
                                    && self.coerce(&inner, e)
                                    && self.coerce(&right_ty, e)
                                {
                                    return e.clone();
                                }
                                self.mismatch(rhs.span, &right_ty, &inner);
                                *inner
                            }
                        }
                    }
                    Ty::Unknown => {
                        self.expr(rhs, None);
                        Ty::Unknown
                    }
                    // A TS type it cannot name (`""`: an uninferred generic's, TanStack's
                    // `setQueryData`) says nothing of `e`'s items.
                    Ty::Foreign(path) => {
                        // `foreign ?? e` takes `e`'s type (the left side may be `null` in TS too);
                        // TS checks the whole where it lands, typed as `e`. When `e` says less than
                        // TS knows (`data ?? []`), its items are the TS value's (`NonNullable<…>[number]`).
                        let right = self.expr(rhs, expected);
                        // A TS type it cannot name (`""`: an uninferred generic's, TanStack's
                        // `setQueryData`): its items are TS's too, unnamed (`""`).
                        let present = format!("NonNullable<{path}>");
                        let of = |index: &str| -> Ty {
                            Ty::Foreign(if path.is_empty() {
                                "".into()
                            } else {
                                format!("{present}[{index}]").into()
                            })
                        };
                        match self.resolve(&right) {
                            Ty::List(item) if matches!(self.resolve(&item), Ty::Var(_)) => {
                                self.unify(&item, &of("number"));
                            }
                            Ty::Map(value) if matches!(self.resolve(&value), Ty::Var(_)) => {
                                self.unify(&value, &of("string"));
                            }
                            _ => {}
                        }
                        right
                    }
                    // `try? f() ?? x` of an `f()` that is never `none`: the `try?` covers the
                    // `??`, so `x` is never used (Swift's warning); `(try? f()) ?? x` is the
                    // fallback of the `try?`.
                    other if self.try_default.is_some_and(|(id, _)| id == expr.id) => {
                        let (_, start) = self.try_default.expect("checked");
                        let written = &self.source[start as usize..lhs.span.end as usize];
                        let shown = self.show(&other);
                        self.report(
                            Diagnostic::warning(
                                "B0225",
                                lhs.span,
                                format!("`??` never falls back: the `try?` covers it, and this is {shown}"),
                            )
                            .label("never `none`")
                            .help(format!("for the fallback of the `try?`, write `({written}) ?? …`"))
                            .fix(Span::new(start, lhs.span.end), format!("({written})"))
                            .spec("62-control-flow-and-errors-20"),
                        );
                        self.expr(rhs, Some(&other));
                        other
                    }
                    other => {
                        self.report(
                            Diagnostic::error(
                                "B0201",
                                lhs.span,
                                format!(
                                    "`??` gives a fallback for an optional, and this is {}",
                                    self.show(&other)
                                ),
                            )
                            .label("never `none`")
                            .help("remove `?? …`: the value is always there")
                            .spec("45-enums-option-and-result"),
                        );
                        self.expr(rhs, None);
                        other
                    }
                }
            }
            BinaryOp::Eq | BinaryOp::Ne => {
                let left = self.expr(lhs, None);
                // `T == T?` compares as optionals (as Swift does).
                let hint = match self.resolve(&left) {
                    Ty::Option(_) | Ty::Unknown | Ty::Var(_) | Ty::Never => left.clone(),
                    other => Ty::Option(Box::new(other)),
                };
                // A literal union (`Tab?`, TS's `'videos' | 'following'`) compares with any
                // `String`, as TS's does; a string literal is still held to its values (R3), and a
                // token written as a case (`direction == .left`) is one of the set's.
                let hint = match self.resolve(&hint) {
                    Ty::Option(inner)
                        if matches!(self.resolve(&inner), Ty::Strings(_))
                            && string_literal(rhs).is_none()
                            && !matches!(rhs.kind, ExprKind::ImplicitMember(_)) =>
                    {
                        Ty::Option(Box::new(Ty::Str))
                    }
                    _ => hint,
                };
                // A name not yet typed (a closure's parameter, `p.id == id`) is what it is compared
                // with, not its optional: the hint would fix it as `String?`.
                let untyped =
                    !matches!(self.resolve(&left), Ty::Option(_) | Ty::Unknown | Ty::Var(_) | Ty::Never)
                        && self.untyped_name(rhs);
                if untyped {
                    let right = self.expr(rhs, None);
                    let _ = self.unify(&right, &left);
                } else {
                    self.expr(rhs, Some(&hint));
                }
                // The right side's own type (`expr` gives back the expected one).
                let right = self.out.types.get(&rhs.id).cloned().unwrap_or(Ty::Unknown);
                let optional =
                    matches!(self.resolve(&right), Ty::Option(_)) && !matches!(rhs.kind, ExprKind::None);
                let ty = if optional { self.zonk(&hint) } else { self.zonk(&left) };
                // `x != none` tests presence, whatever `x` holds.
                let presence = matches!(lhs.kind, ExprKind::None) || matches!(rhs.kind, ExprKind::None);
                if let Some(witness) = self.equatable_param(&ty) {
                    self.out.witness_eq.insert(expr.id, witness);
                    return Ty::Bool;
                }
                match if presence { Equality::Identity } else { equality(&self.out.defs, &ty) } {
                    Equality::Identity => {}
                    Equality::Structural => {
                        self.out.structural.insert(expr.id, ty);
                    }
                    Equality::None(part) => {
                        let what = if part == ty {
                            self.show(&ty)
                        } else {
                            format!("{} (it holds {})", self.show(&ty), self.show(&part))
                        };
                        let help = match part {
                            Ty::Param(..) => {
                                "compare a field of it, or take a comparison function: `(T, T) -> Bool`"
                            }
                            _ => "compare what they hold (a field, an id) instead",
                        };
                        self.report(
                            Diagnostic::error("B0210", lhs.span.to(rhs.span), format!("`{}` cannot compare {what}", op.text()))
                                .label("functions, views, bindings, pending calls and type parameters have no equality")
                                .help(help)
                                .spec("43-soundness-rules"),
                        );
                    }
                }
                Ty::Bool
            }
            // `a === b`: the same object, as Swift's `===` (a class instance, a TS object); a
            // value type has no identity.
            BinaryOp::Identical | BinaryOp::NotIdentical => {
                let left = self.expr(lhs, None);
                // `a === b` with either optional, as Swift's `AnyObject?`.
                let hint = match self.resolve(&left) {
                    Ty::Option(_) | Ty::Unknown | Ty::Var(_) | Ty::Never => left.clone(),
                    other => Ty::Option(Box::new(other)),
                };
                self.expr(rhs, Some(&hint));
                let right = self.out.types.get(&rhs.id).cloned().unwrap_or(Ty::Unknown);
                let value = [(lhs, left), (rhs, right)]
                    .into_iter()
                    .filter(|(side, _)| !matches!(side.kind, ExprKind::None))
                    .map(|(side, ty)| (side.span, self.zonk(&ty)))
                    .find(|(_, ty)| !self.has_identity(ty));
                if let Some((span, ty)) = value {
                    let shown = self.show(&ty);
                    self.report(
                        Diagnostic::error(
                            "B0210",
                            span,
                            format!("`{}` compares objects, and {shown} is a value", op.text()),
                        )
                        .label(
                            "no identity: a struct, an enum, a number, a string or a collection is its value",
                        )
                        .help(format!(
                            "compare it with `{}`",
                            if op == BinaryOp::Identical { "==" } else { "!=" }
                        ))
                        .spec("43-soundness-rules"),
                    );
                }
                Ty::Bool
            }
            BinaryOp::Lt | BinaryOp::Le | BinaryOp::Gt | BinaryOp::Ge => {
                let left = self.expr(lhs, None);
                let left = self.resolve(&left);
                // A TS value compared with a number (or a string) is one (`item.pokeCount > 1`):
                // the emitted `satisfies` lets TS check it, as in arithmetic. Two TS values are
                // compared as TS compares them.
                if let Ty::Foreign(_) = left {
                    let right = self.expr(rhs, None);
                    let checked = match self.actual(rhs, &right) {
                        Ty::Int | Ty::Float => Some(Ty::Float),
                        Ty::Str | Ty::Strings(_) => Some(Ty::Str),
                        Ty::Foreign(_) | Ty::Unknown | Ty::Never | Ty::Var(_) => None,
                        other => {
                            self.operand_error(rhs.span, &format!("`{}`", op.text()), &other);
                            None
                        }
                    };
                    if let Some(ty) = checked {
                        self.out.foreign_checks.insert(lhs.id, ty);
                    }
                    return Ty::Bool;
                }
                // `a < b` of a `Comparable` type: its `static func <`, or its cases' order.
                if let Some(order) = self.ordering(&left) {
                    self.expr(rhs, Some(&left));
                    self.out.orderings.insert(expr.id, order);
                    return Ty::Bool;
                }
                if !matches!(
                    left,
                    Ty::Int | Ty::Float | Ty::Str | Ty::Strings(_) | Ty::Date | Ty::Unknown | Ty::Var(_)
                ) {
                    self.operand_error(lhs.span, &format!("`{}`", op.text()), &left);
                }
                let hint = if matches!(left, Ty::Strings(_)) { Ty::Str } else { left };
                self.expr(rhs, Some(&hint));
                Ty::Bool
            }
            // `a & b`, `a << n`, `a &+ b` (Swift's): `Int`s only, an `Int` out.
            BinaryOp::BitAnd
            | BinaryOp::BitOr
            | BinaryOp::BitXor
            | BinaryOp::Shl
            | BinaryOp::Shr
            | BinaryOp::WrapAdd
            | BinaryOp::WrapSub
            | BinaryOp::WrapMul => {
                for side in [lhs, rhs] {
                    let ty = self.expr(side, Some(&Ty::Int));
                    match self.resolve(&ty) {
                        Ty::Int | Ty::Unknown | Ty::Never => {}
                        Ty::Var(_) => {
                            self.unify(&ty, &Ty::Int);
                        }
                        other => self.operand_error(side.span, &format!("`{}`", op.text()), &other),
                    }
                }
                Ty::Int
            }
            BinaryOp::Add | BinaryOp::Sub | BinaryOp::Mul | BinaryOp::Div | BinaryOp::Rem => {
                let left = self.expr(lhs, expected.filter(|e| matches!(e, Ty::Int | Ty::Float)));
                // The operand's own type: an `Int` stays one where a `Float` is expected, so
                // `i / j` truncates even then.
                let left = self.actual(lhs, &left);
                if let Some(ret) = self.binary_operator(expr, op, &left, lhs, rhs) {
                    return ret;
                }
                match &left {
                    Ty::Str | Ty::Strings(_) if op == BinaryOp::Add => {
                        let right = self.expr(rhs, None);
                        if !matches!(self.resolve(&right), Ty::Str | Ty::Strings(_) | Ty::Unknown) {
                            self.report(
                                Diagnostic::error(
                                    "B0201",
                                    rhs.span,
                                    format!("`+` joins strings, and this is {}", self.show(&right)),
                                )
                                .label("not a String")
                                .help("interpolate it instead: `\"${a}${b}\"`")
                                .spec("61-precedence-high-to-low"),
                            );
                        }
                        Ty::Str
                    }
                    Ty::Float => {
                        self.expr(rhs, Some(&left));
                        left
                    }
                    // Swift's `a + b` of two arrays: a new one, `a`'s elements then `b`'s.
                    Ty::List(_) if op == BinaryOp::Add => {
                        let right = self.expr(rhs, Some(&left));
                        if !self.coerce(&right, &left) {
                            self.mismatch(rhs.span, &right, &left);
                        }
                        left
                    }
                    // Swift's `date + seconds`, `date - seconds`: the instant that much later or
                    // earlier.
                    Ty::Date if matches!(op, BinaryOp::Add | BinaryOp::Sub) => {
                        self.expr(rhs, Some(&Ty::Float));
                        self.out.date_arithmetic.insert(expr.id);
                        Ty::Date
                    }
                    // `Int` with a `Float` is a `Float` (the `Int` widens).
                    Ty::Int => {
                        let right = self.expr(rhs, expected.filter(|e| matches!(e, Ty::Int | Ty::Float)));
                        match self.actual(rhs, &right) {
                            Ty::Float => Ty::Float,
                            Ty::Int | Ty::Unknown | Ty::Never => Ty::Int,
                            Ty::Var(_) => {
                                self.unify(&right, &Ty::Int);
                                Ty::Int
                            }
                            // A TS value beside an `Int` is a number (`2 * Math.PI`).
                            Ty::Foreign(_) => {
                                self.out.foreign_checks.insert(rhs.id, Ty::Float);
                                Ty::Float
                            }
                            other => {
                                self.mismatch(rhs.span, &other, &Ty::Int);
                                Ty::Int
                            }
                        }
                    }
                    Ty::Var(_) => {
                        let right = self.expr(rhs, None);
                        self.unify(&left, &right);
                        right
                    }
                    Ty::Unknown => {
                        self.expr(rhs, None);
                        Ty::Unknown
                    }
                    // A TS value beside a number (or, for `+`, a string) is one (`insets.top + 4`):
                    // the emitted `satisfies` lets TS check it.
                    Ty::Foreign(_) => {
                        let right = self.expr(rhs, expected.filter(|e| matches!(e, Ty::Int | Ty::Float)));
                        let ty = match self.actual(rhs, &right) {
                            Ty::Int | Ty::Float => Ty::Float,
                            Ty::Str | Ty::Strings(_) if op == BinaryOp::Add => Ty::Str,
                            Ty::Foreign(_) | Ty::Unknown => return right,
                            other => {
                                self.operand_error(rhs.span, &format!("`{}`", op.text()), &other);
                                return Ty::Unknown;
                            }
                        };
                        self.out.foreign_checks.insert(lhs.id, ty.clone());
                        ty
                    }
                    other => {
                        self.operand_error(lhs.span, &format!("`{}`", op.text()), other);
                        self.expr(rhs, None);
                        Ty::Unknown
                    }
                }
            }
        }
    }

    /// A Bloom view where TS takes a React element crosses as one (`toElement(view)`); an
    /// optional one is, branch by branch (`bare ? none : Text("foot")`), and otherwise whole.
    /// Whether `expr` names a component (not a call of one), or chooses between such names.
    fn names_component(&self, expr: &Expr) -> bool {
        match &expr.kind {
            ExprKind::Name(_) => matches!(
                self.out.names.get(&expr.id),
                Some(NameRes::Local(local))
                    if matches!(self.out.locals[*local].kind, LocalKind::Component { .. } | LocalKind::View)
            ),
            ExprKind::Paren(inner) => self.names_component(inner),
            ExprKind::Ternary(_, then, otherwise) => {
                self.names_component(then) && self.names_component(otherwise)
            }
            _ => false,
        }
    }

    pub(super) fn element(&mut self, expr: &Expr) {
        // `(Text("paren"))` (`bloom migrate` keeps TS's `control: (<Switch …/>)`): the view inside.
        if let ExprKind::Paren(inner) = &expr.kind {
            return self.element(inner);
        }
        if matches!(expr.kind, ExprKind::None) {
            return;
        }
        // A component named, not called (`icon: GlyphLink` where TS takes a `ComponentType`): the
        // component itself, never an element of it; so is a choice of them (`live ? GlyphA : GlyphB`).
        if self.names_component(expr) {
            return;
        }
        let Some(ty) = self.out.types.get(&expr.id).cloned() else { return };
        match self.resolve(&ty) {
            Ty::View(_) => {
                self.out.elements.insert(expr.id);
            }
            Ty::Option(inner) if matches!(self.resolve(&inner), Ty::View(_)) => match &expr.kind {
                ExprKind::Paren(inside) => self.element(inside),
                ExprKind::Ternary(_, then, otherwise) => {
                    self.element(then);
                    self.element(otherwise);
                }
                _ => {
                    self.out.elements.insert(expr.id);
                }
            },
            _ => {}
        }
    }

    /// Whether `expr`, checked against an optional, may be `none`: its own type, through the
    /// branches and fallbacks that pass the optional down (`(a || (c ? b : d))`).
    fn may_be_absent(&self, expr: &Expr) -> bool {
        match &expr.kind {
            ExprKind::None => true,
            ExprKind::Paren(inner) => self.may_be_absent(inner),
            ExprKind::Ternary(_, then, otherwise) => {
                self.may_be_absent(then) || self.may_be_absent(otherwise)
            }
            // `a || "user"` of an optional or a TS value (`displayName || "user"`): absent only when
            // its right side may be, in parentheses or not.
            ExprKind::Binary(BinaryOp::Or | BinaryOp::Default, lhs, rhs)
                if matches!(
                    self.out.types.get(&lhs.id).map(|t| self.resolve(t)),
                    Some(Ty::Option(_) | Ty::Foreign(_))
                ) =>
            {
                self.may_be_absent(rhs)
            }
            _ => matches!(self.out.types.get(&expr.id).map(|t| self.resolve(t)), Some(Ty::Option(_))),
        }
    }

    /// The type `expr` has itself, before it met what was expected of it (`returned`).
    fn actual(&mut self, expr: &Expr, returned: &Ty) -> Ty {
        match self.out.types.get(&expr.id).map(|own| self.resolve(own)) {
            // A TS value taken as what was expected (its `satisfies` checks it).
            Some(Ty::Foreign(_)) | None => self.resolve(returned),
            Some(own) => own,
        }
    }

    /// `async let x = f()`: `f()` starts now; `x` holds its promise until `await x`.
    fn async_let(&mut self, l: &LetStmt) {
        let frame = self.frames.last_mut().expect("a frame");
        // A closure that starts one is async, as one that awaits is (a `queryFn: { … }`).
        if frame.closure {
            frame.is_async = true;
        } else if !frame.is_async {
            self.report(
                Diagnostic::error("B0215", l.span, "`async let` is only allowed in an async function")
                    .label("this function is not async")
                    .help("mark the function `async`")
                    .spec("8-effects-tasks-and-concurrency"),
            );
        }
        let PatternKind::Bind(name) = &l.pattern.kind else {
            self.report(
                Diagnostic::error("B0227", l.pattern.span, "`async let` binds one name")
                    .label("not a name")
                    .help("write `async let x = f()`, and destructure `await x`")
                    .spec("8-effects-tasks-and-concurrency"),
            );
            return;
        };
        // Its errors surface where it is awaited (`try await x`), not here.
        let before = self.out.diagnostics.len();
        // Its child task awaits the value (Swift's): main-actor work here hops there
        // (`main_awaits`, by the value's id).
        let outer_hop = self.hop_await.replace(l.value.id);
        let ty = self.expr(&l.value, None);
        self.hop_await = outer_hop;
        let mut throws = false;
        let mut index = before;
        while index < self.out.diagnostics.len() {
            if self.out.diagnostics[index].code == "B0223" {
                let removed = self.out.diagnostics.remove(index);
                self.reported.remove(&removed.span);
                throws = true;
            } else {
                index += 1;
            }
        }
        let value = match self.resolve(&ty) {
            Ty::Async(value) => *value,
            // A TS call's promise (`async let rooms = roomsService.getRooms()`): started now,
            // awaited where `await rooms` is; it may reject, so that is a `try await`.
            Ty::Promise(value) => {
                throws = true;
                *value
            }
            Ty::Foreign(text) => {
                throws = true;
                foreign_of(&text, |t| format!("Awaited<{t}>"))
            }
            Ty::Unknown => Ty::Unknown,
            other => {
                self.report(
                    Diagnostic::error(
                        "B0215",
                        l.value.span,
                        format!("`async let` starts an async call, and this is {}", self.show(&other)),
                    )
                    .label("not an async call")
                    .help("write `let`")
                    .spec("8-effects-tasks-and-concurrency"),
                );
                other
            }
        };
        if let Some(declared) = l.ty.as_ref().map(|t| self.resolve_type(t))
            && !self.unify(&value, &declared)
        {
            self.mismatch(l.value.span, &value, &declared);
        }
        let local = self.declare(name, Ty::Async(Box::new(value)), LocalKind::Let);
        self.out.async_lets.insert(local);
        self.pending.insert(local, (throws, self.scopes.len()));
    }

    /// `await x` of an `async let` (or `await (a, b)` of several): its result, once.
    fn await_pending(&mut self, expr: &Expr, inner: &Expr) -> Option<Ty> {
        let names: Vec<&Expr> = match &inner.kind {
            ExprKind::Name(_) => vec![inner],
            ExprKind::Tuple(items, _) if !items.is_empty() => items.iter().collect(),
            ExprKind::Paren(inside) => return self.await_pending(expr, inside),
            _ => return None,
        };
        let mut locals = Vec::new();
        for name in &names {
            let ExprKind::Name(text) = &name.kind else { return None };
            let local = self.lookup(text)?;
            if !self.out.async_lets.contains(&local) {
                return None;
            }
            locals.push((local, *name));
        }
        let mut tys = Vec::new();
        for (local, name) in locals {
            self.out.names.insert(name.id, NameRes::Local(local));
            let ty = self.out.locals[local].ty.clone();
            self.out.types.insert(name.id, ty.clone());
            if let Some((throws, _)) = self.pending.remove(&local)
                && throws
                && !self.trying
            {
                self.report(
                    Diagnostic::error(
                        "B0223",
                        name.span,
                        "this `async let` can throw, and it is not awaited with `try`",
                    )
                    .label("its call throws")
                    .help("write `try await`")
                    .fix(Span::new(expr.span.start, expr.span.start), "try ")
                    .spec("6-expressions-and-control-flow"),
                );
            }
            tys.push(match ty {
                Ty::Async(value) => *value,
                other => other,
            });
        }
        self.out.awaits.insert(expr.id, AwaitRes::Bloom);
        if names.len() == 1 && !matches!(inner.kind, ExprKind::Tuple(_, _)) {
            return tys.pop();
        }
        self.out.await_all.insert(expr.id);
        Some(Ty::tuple(tys))
    }

    fn await_expr(&mut self, expr: &Expr, inner: &Expr, expected: Option<&Ty>) -> Ty {
        // What handles a TS promise's rejection here: an enclosing `try` (`try await`, `try?`),
        // a `?` on its `Result` (`await f()?`), or its `Result` read as one (`match await f()`,
        // `let r = await f()`, `let r: Result<T, Error> = …`). Dropped (a line of its own) or
        // where a plain value is expected, its rejection would be lost: B0223.
        let questioned = std::mem::take(&mut self.questioned);
        let discarded = self.discarded_await.take() == Some(expr.id);
        let plain =
            expected.is_some_and(|e| !matches!(self.resolve(e), Ty::Result(..) | Ty::Var(_) | Ty::Unknown));
        let handled = self.trying || questioned || !(discarded || plain);
        // `await a() + b()`: an operand that is no call of its own covers the calls in it.
        let mut core = inner;
        while let ExprKind::Paren(e) = &core.kind {
            core = e;
        }
        if matches!(core.kind, ExprKind::Binary(..)) {
            let frame = self.frames.last_mut().expect("a frame");
            if frame.closure {
                frame.is_async = true;
            } else if !frame.is_async {
                self.report(
                    Diagnostic::error("B0215", expr.span, "`await` is only allowed in an async function")
                        .label("this function is not async")
                        .help("mark the function `async fn`, or await in a closure (`.onPress { await … }`)")
                        .spec("8-effects-tasks-and-concurrency"),
                );
            }
            let before = self.out.implicit_awaits.len();
            self.covering += 1;
            let outer_hop = self.hop_await.replace(expr.id);
            let ty = self.expr(inner, None);
            self.hop_await = outer_hop;
            self.covering -= 1;
            if self.out.implicit_awaits.len() > before {
                self.out.covering_awaits.insert(expr.id);
                return ty;
            }
            if self.out.main_awaits.contains(&expr.id) {
                self.out.awaits.insert(expr.id, AwaitRes::Main);
                return ty;
            }
            self.report(
                Diagnostic::error("B0215", inner.span, "`await` waits for an async call, and this has none")
                    .label("nothing to wait for")
                    .help("remove `await`")
                    .spec("8-effects-tasks-and-concurrency"),
            );
            return ty;
        }
        if let Some(ty) = self.await_pending(expr, inner) {
            let frame = self.frames.last_mut().expect("a frame");
            if frame.closure {
                frame.is_async = true;
            }
            return ty;
        }
        let frame = self.frames.last_mut().expect("a frame");
        if frame.closure {
            frame.is_async = true;
        } else if !frame.is_async {
            self.report(
                Diagnostic::error("B0215", expr.span, "`await` is only allowed in an async function")
                    .label("this function is not async")
                    .help("mark the function `async fn`, or await in a closure (`.onPress { await … }`)")
                    .spec("8-effects-tasks-and-concurrency"),
            );
        }
        // A member read on a call (`try await api.get(…).data`, `await load().next?.uppercased()`):
        // Swift's `await` covers the whole postfix expression, so each Bloom async call in it is
        // awaited where it is, and the member read on its value. With none (a TS promise at the
        // end of a chain), the value is awaited as any other.
        let member = reads_a_call(core);
        let before = self.out.implicit_awaits.len();
        if member {
            self.covering += 1;
        }
        let outer_hop = self.hop_await.replace(expr.id);
        let ty = self.expr(inner, None);
        self.hop_await = outer_hop;
        if member {
            self.covering -= 1;
            if self.out.implicit_awaits.len() > before {
                self.out.covering_awaits.insert(expr.id);
                return ty;
            }
        }
        match self.resolve(&ty) {
            Ty::Async(t) => {
                self.out.awaits.insert(expr.id, AwaitRes::Bloom);
                *t
            }
            // A `@MainActor` member read or called from off the main actor: the hop is the wait.
            _ if self.out.main_awaits.contains(&expr.id) && !self.promised(&ty) => {
                self.out.awaits.insert(expr.id, AwaitRes::Main);
                ty
            }
            Ty::Promise(t) => {
                self.out.awaits.insert(expr.id, AwaitRes::Ts);
                if !handled {
                    self.unhandled_rejection(expr);
                    return *t;
                }
                Ty::Result(t, Box::new(Ty::JsError))
            }
            // An optional TS promise: TS's `void | Promise<void>` (a callback that may finish
            // later) or `Promise<T> | undefined`. JS awaits either, so the call is awaited and
            // a rejection reaches the `catch`; the result is `T?` (`Unit` for `void`).
            Ty::Option(inner) if matches!(self.resolve(&inner), Ty::Promise(_)) => {
                let Ty::Promise(t) = self.resolve(&inner) else { unreachable!() };
                self.out.awaits.insert(expr.id, AwaitRes::Ts);
                let value = match self.resolve(&t) {
                    Ty::Unit => Ty::Unit,
                    Ty::Option(t) => Ty::Option(t),
                    t => Ty::Option(Box::new(t)),
                };
                if !handled {
                    self.unhandled_rejection(expr);
                    return value;
                }
                Ty::Result(Box::new(value), Box::new(Ty::JsError))
            }
            Ty::Foreign(text) => {
                self.out.awaits.insert(expr.id, AwaitRes::Ts);
                let value = foreign_of(&text, |t| format!("Awaited<{t}>"));
                if !handled {
                    self.unhandled_rejection(expr);
                    return value;
                }
                Ty::Result(Box::new(value), Box::new(Ty::JsError))
            }
            Ty::Unknown => Ty::Unknown,
            other => {
                self.report(
                    Diagnostic::error(
                        "B0215",
                        inner.span,
                        format!("`await` waits for an async call, and this is {}", self.show(&other)),
                    )
                    .label("nothing to wait for")
                    .help("remove `await`")
                    .spec("8-effects-tasks-and-concurrency"),
                );
                other
            }
        }
    }

    /// `x!` (2.0): the value of an optional; `none` traps (checked in a dev build).
    fn force(&mut self, inner: &Expr, expected: Option<&Ty>) -> Ty {
        let expected = expected.map(|t| match t {
            Ty::Option(_) => t.clone(),
            other => Ty::Option(Box::new(other.clone())),
        });
        let ty = self.expr(inner, expected.as_ref());
        match self.resolve(&ty) {
            Ty::Option(value) => *value,
            Ty::Foreign(text) => Ty::Foreign(text),
            Ty::Unknown => Ty::Unknown,
            other => {
                self.report(
                    Diagnostic::error(
                        "B0201",
                        Span::new(inner.span.end, inner.span.end + 1),
                        format!("`!` unwraps an optional, and this is {}", self.show(&other)),
                    )
                    .label("never `none`")
                    .help("remove `!`")
                    .fix(Span::new(inner.span.end, inner.span.end + 1), "")
                    .spec("45-enums-option-and-result"),
                );
                other
            }
        }
    }

    /// `await f()` of a TS promise that nothing handles: it can reject (a JS promise may), and
    /// Swift's `await` of a throwing call is `try await`, so this is B0223, never a dropped
    /// failure.
    fn unhandled_rejection(&mut self, expr: &Expr) {
        // Only an `await` written as one: a synthesized one (an extern function's body, B0821's)
        // is the compiler's.
        let written = self.source.get(expr.span.start as usize..expr.span.end as usize);
        if !written.is_some_and(|w| w.starts_with("await")) {
            return;
        }
        self.report(
            Diagnostic::error(
                "B0223",
                expr.span,
                "this TS promise can reject, and it is not marked with `try`",
            )
            .label("a call that can fail")
            .help(
                "write `try await` (`try? await` for `none` on a rejection, `do { try await … } catch { … }` \
                     to handle it)",
            )
            .fix(Span::new(expr.span.start, expr.span.start), "try ")
            .spec("8-effects-tasks-and-concurrency"),
        );
    }

    fn try_expr(&mut self, expr: &Expr, inner: &Expr) -> Ty {
        let mut core = inner;
        while let ExprKind::Paren(e) = &core.kind {
            core = e;
        }
        let outer = std::mem::replace(&mut self.questioned, matches!(core.kind, ExprKind::Await(_)));
        let ty = self.expr(inner, None);
        self.questioned = outer;
        let ret = self.frames.last().expect("a frame").ret.clone();
        let ret_resolved = self.resolve(&ret);
        match self.resolve(&ty) {
            Ty::Result(ok, _) if self.frames.last().is_some_and(|f| f.throws) => {
                self.out.tries.insert(expr.id, TryRes::Throw);
                *ok
            }
            Ty::Result(ok, err) => {
                self.out.tries.insert(expr.id, TryRes::Result);
                match ret_resolved {
                    Ty::Result(_, fn_err) => {
                        if !self.coerce(&err, &fn_err) {
                            self.report(
                                Diagnostic::error(
                                    "B0214",
                                    expr.span,
                                    format!(
                                        "`?` returns {} early, and this function's error is {}",
                                        self.show(&err),
                                        self.show(&fn_err)
                                    ),
                                )
                                .label("the error types differ")
                                .help("convert it first: `.mapErr { e in … }?`")
                                .spec("45-enums-option-and-result"),
                            );
                        }
                    }
                    Ty::Var(_) => {
                        let ok_var = self.fresh();
                        self.unify(&ret, &Ty::Result(Box::new(ok_var), err));
                    }
                    _ => self.try_outside(expr, &ret_resolved, "a `Result`"),
                }
                *ok
            }
            Ty::Option(inner_ty) => {
                self.out.tries.insert(expr.id, TryRes::Option);
                match ret_resolved {
                    Ty::Option(_) => {}
                    Ty::Var(_) => {
                        let some = self.fresh();
                        self.unify(&ret, &Ty::Option(Box::new(some)));
                    }
                    _ => self.try_outside(expr, &ret_resolved, "an optional"),
                }
                *inner_ty
            }
            Ty::Unknown => Ty::Unknown,
            other => {
                self.report(
                    Diagnostic::error(
                        "B0214",
                        expr.span,
                        format!("`?` unwraps a `Result` or an optional, and this is {}", self.show(&other)),
                    )
                    .label("nothing to unwrap")
                    .help("remove `?`")
                    .spec("45-enums-option-and-result"),
                );
                other
            }
        }
    }

    fn try_outside(&mut self, expr: &Expr, ret: &Ty, what: &str) {
        self.report(
            Diagnostic::error(
                "B0214",
                expr.span,
                format!(
                    "`?` on {what} needs a function that returns one, and this one returns {}",
                    self.show(ret)
                ),
            )
            .label("cannot return early from here")
            .help("`match` the value instead, or make the function return a `Result`")
            .spec("45-enums-option-and-result"),
        );
    }

    fn field(&mut self, expr: &Expr, object: &Expr, name: &Ident) -> Ty {
        // `Card.fallback`: a view's `static let`, the type's constant `Card$$fallback`.
        if let ExprKind::Name(type_name) = &object.kind
            && self.lookup(type_name).is_some_and(|l| self.out.locals[l].kind == LocalKind::View)
            && let Some(ty) = self.static_member(expr, type_name, name)
        {
            return ty;
        }
        // `Type.case` and `Task.signal`, before values.
        if let ExprKind::Name(type_name) = &object.kind
            && self.lookup(type_name).is_none()
        {
            if self.type_names.contains_key(type_name) {
                self.used(type_name, object.span);
            }
            // `Double.nan` / `Double.infinity` (Swift's), the standard library's where it is in
            // scope (a package's), else JS's own constants.
            if type_name == "Double"
                && let Some(js) = match name.name.as_str() {
                    "nan" => Some("NaN"),
                    "infinity" => Some("Infinity"),
                    _ => None,
                }
                && self.lookup(&crate::extensions::mangle("Double", &name.name, true)).is_none()
            {
                self.out.fields.insert(expr.id, FieldRes::JsConstant(js));
                return Ty::Float;
            }
            if type_name == "Task" && matches!(name.name.as_str(), "signal" | "isCancelled" | "cancellation")
            {
                if !self.frames.iter().any(|f| f.task) {
                    self.report(
                        Diagnostic::error(
                            "B0432",
                            expr.span,
                            format!("`Task.{}` is read outside a `.task {{ … }}`", name.name),
                        )
                        .label("no task here")
                        .help("read it inside `.task { … }` on the body")
                        .spec("8-effects-tasks-and-concurrency"),
                    );
                }
                if name.name == "isCancelled" {
                    self.out.fields.insert(expr.id, FieldRes::TaskCancelled);
                    return Ty::Bool;
                }
                if name.name == "cancellation" {
                    self.out.fields.insert(expr.id, FieldRes::TaskCancellation);
                    return Ty::Async(Box::new(Ty::Unit));
                }
                self.out.fields.insert(expr.id, FieldRes::TaskSignal);
                return Ty::Foreign("AbortSignal".into());
            }
            if name.name == "self"
                && let Some(ty) = self.codec_param(expr, type_name)
            {
                return ty;
            }
            if let Some(ty) = self.static_member(expr, type_name, name) {
                return ty;
            }
            if let Some(TypeName::Def(def)) = self.type_names.get(type_name).cloned() {
                return self.enum_case_value(expr, def, name, Vec::new());
            }
        }
        if let ExprKind::TypeApply { name: type_name, args } = &object.kind
            && let Some(TypeName::Def(def)) = self.type_names.get(&type_name.name).cloned()
        {
            let args = args.iter().map(|a| self.resolve_type(a)).collect();
            return self.enum_case_value(expr, def, name, args);
        }
        let ty = self.expr(object, None);
        let out = match self.unchain(object, &ty) {
            Some(inner) => {
                let field = self.member(expr, &inner, name, object.span);
                let claim = self.is_claim_only(object);
                self.claim_link(expr, claim, &field);
                self.rechain(expr, field)
            }
            None => self.member(expr, &ty, name, object.span),
        };
        match self.out.fields.get(&expr.id).cloned() {
            Some(FieldRes::Field) => self.observe(object, Read::Field(name.name.clone())),
            Some(FieldRes::Extension(func)) => self.observe(object, Read::Member(func.to_string())),
            _ => {}
        }
        let recv = self.resolve(&ty);
        self.main_member(&recv, name);
        // An actor's stored `var` read from outside it (Swift's actor isolation): `await
        // counter.count`, after the actor's calls queued before it. Its own members read
        // `self.count` in place, and a `let` never changes, so it is read as it is.
        if self.out.fields.get(&expr.id) == Some(&FieldRes::Field)
            && !matches!(&object.kind, ExprKind::Name(n) if n == "self")
            && let Ty::Adt(def, _) = self.resolve(&ty)
            && let Some(class) = &self.out.defs[def].class
            && class.actor
            && !class.constants.contains(&name.name)
        {
            self.out.actor_reads.insert(expr.id);
            return Ty::Async(Box::new(out));
        }
        out
    }

    /// Whether `expr`'s type is TS's claim, not Bloom's guarantee: a TS value, a value of a type
    /// read from a `.d.ts`, or what is read from one (`viewPost.authors`, a TS call's result).
    /// TS says `authors` is always there; the data at run time may lack it, so a `?.` or `??`
    /// written on it is kept (lead decision, 2026-11-27).
    pub(super) fn ts_claimed(&self, expr: &Expr, ty: &Ty) -> bool {
        let from_ts = |checker: &Self, ty: &Ty| {
            let ty = match checker.resolve(ty) {
                Ty::Option(inner) => checker.resolve(&inner),
                other => other,
            };
            match ty {
                Ty::Foreign(_) => true,
                Ty::Adt(def, _) => matches!(checker.out.defs[def].origin, Origin::Ts { .. }),
                _ => false,
            }
        };
        if from_ts(self, ty) {
            return true;
        }
        let ty_of = |e: &Expr| self.out.types.get(&e.id).cloned().unwrap_or(Ty::Unknown);
        match &expr.kind {
            ExprKind::Paren(inner) => self.ts_claimed(inner, &ty_of(inner)),
            ExprKind::Field(object, _)
            | ExprKind::OptField(object, _)
            | ExprKind::Index(object, _)
            | ExprKind::OptIndex(object, _) => self.ts_claimed(object, &ty_of(object)),
            ExprKind::Call(_) => matches!(self.out.calls.get(&expr.id), Some(CallRes::Ts)),
            ExprKind::Name(_) => matches!(
                self.out.names.get(&expr.id),
                Some(NameRes::Local(l))
                    if matches!(self.out.locals[*l].kind, LocalKind::Import { .. })
                        || self.ts_claimed_locals.contains(l)
            ),
            _ => false,
        }
    }

    /// The value an optional chain carries on, when `object` is optional only by a `?.` in it.
    pub(super) fn unchain(&mut self, object: &Expr, ty: &Ty) -> Option<Ty> {
        if !self.chained.contains(&object.id) {
            return None;
        }
        match self.resolve(ty) {
            Ty::Option(inner) => {
                self.out.chain_links.insert(object.id);
                Some(self.resolve(&inner))
            }
            _ => None,
        }
    }

    /// A link of an optional chain: `none` when an earlier `?.` was. Marks it when the
    /// option is the chain's own, so the next link reads through it.
    /// A link of an optional chain read through a guard TS says never fires (`claim`), whose own
    /// member is present: optional only by the guard.
    pub(super) fn claim_link(&mut self, expr: &Expr, claim: bool, member: &Ty) {
        if claim && !matches!(self.resolve(member), Ty::Option(_) | Ty::Foreign(_) | Ty::Unknown) {
            self.claim_only.insert(expr.id);
        }
    }

    /// Whether `expr` is optional only through guards kept on TS values TS says are present.
    pub(super) fn is_claim_only(&self, expr: &Expr) -> bool {
        match &expr.kind {
            ExprKind::Paren(inner) => self.is_claim_only(inner),
            ExprKind::Name(_) => matches!(
                self.out.names.get(&expr.id),
                Some(NameRes::Local(l)) if self.out.claim_only.contains(l)
            ),
            _ => self.claim_only.contains(&expr.id),
        }
    }

    pub(super) fn rechain(&mut self, expr: &Expr, ty: Ty) -> Ty {
        match self.resolve(&ty) {
            Ty::Option(_) | Ty::Unit | Ty::Unknown | Ty::Never => ty,
            // A TS member read through `?.` stays `Foreign` (not `Foreign?`): TS's absence is
            // its own, checked where the value lands (`server?.robots` beside a `String?`).
            Ty::Foreign(_) => {
                self.chained.insert(expr.id);
                ty
            }
            other => {
                self.chained.insert(expr.id);
                Ty::Option(Box::new(other))
            }
        }
    }

    fn enum_case_value(&mut self, expr: &Expr, def: DefId, name: &Ident, args: Vec<Ty>) -> Ty {
        let d = self.out.defs[def].clone();
        if !matches!(d.kind, DefKind::Enum(_)) {
            self.report(
                Diagnostic::error(
                    "B0205",
                    expr.span,
                    format!("`{}` is a struct; `{}.{}` names nothing", d.name, d.name, name.name),
                )
                .label("structs have no cases")
                .help(format!("construct it: `{}(…)`", d.name))
                .spec("44-structs"),
            );
            return Ty::Unknown;
        }
        let Some(index) = d.variants().iter().position(|v| v.name == name.name) else {
            let names: Vec<&str> = d.variants().iter().map(|v| v.name.as_str()).collect();
            self.unknown_case(name, &names, &Ty::Adt(def, args));
            return Ty::Unknown;
        };
        if !d.variants()[index].payload.is_empty() {
            self.report(
                Diagnostic::error("B0207", expr.span, format!("`{}.{}` carries a value", d.name, name.name))
                    .label("call it with its payload")
                    .help(format!("write `{}.{}(…)`", d.name, name.name))
                    .spec("45-enums-option-and-result"),
            );
        }
        self.out.fields.insert(expr.id, FieldRes::EnumCase(def, index));
        let args = if args.is_empty() { d.generics.iter().map(|_| self.fresh()).collect() } else { args };
        Ty::Adt(def, args)
    }

    /// The type of a place's value without checking it (a local, then its fields): what tells a
    /// computed property's `set` before the place is checked once.
    fn peek_place(&self, expr: &Expr) -> Option<Ty> {
        match &expr.kind {
            ExprKind::Name(name) => self.lookup(name).map(|l| self.resolve(&self.out.locals[l].ty)),
            ExprKind::Field(inner, name) => match self.peek_place(inner)? {
                Ty::Adt(def, args) => self.out.defs[def]
                    .fields()
                    .iter()
                    .find(|f| f.name == name.name)
                    .map(|f| self.resolve(&substitute(&f.ty, &args))),
                _ => None,
            },
            _ => None,
        }
    }

    /// Whether `ty` declares a `subscript` (one, or several told apart by their labels).
    fn has_subscript(&self, ty: &Ty) -> bool {
        if self.extension_fn(ty, "subscript", false).is_some() {
            return true;
        }
        self.extension_owner(ty).is_some_and(|owner| {
            !self.overload_locals(&crate::extensions::mangle(&owner, "subscript", false)).is_empty()
        })
    }

    /// `grid[r, c] = v` (`+=`, …) of a type with a `subscript` (Swift's): its `T$set$subscript`,
    /// as a computed property's `set` (`AssignRes::Setter`, the index its arguments).
    fn assign_subscript(&mut self, a: &AssignStmt) -> bool {
        let ExprKind::Index(object, index) = &a.target.kind else { return false };
        let Some(Ty::Adt(def, _)) = self.peek_place(object) else { return false };
        let owner = self.out.defs[def].name.clone();
        let arity = subscript_call(object, index).args.len();
        // Each by its arity, among subscripts told apart by their labels (`T$subscript$0$_`).
        let getter = self.subscript_fn(&owner, "subscript", arity + 1);
        let Some((func, local)) = self.subscript_fn(&owner, "set$subscript", arity + 2) else {
            if getter.is_none() {
                if !self.has_subscript(&Ty::Adt(def, Vec::new())) {
                    return false;
                }
                self.expr(object, None);
                self.expr(&a.value, None);
                self.report(
                    Diagnostic::error(
                        "B0207",
                        index.span,
                        format!("no `subscript` of `{owner}` takes {arity} argument(s)"),
                    )
                    .label("its subscripts take other arguments")
                    .help("pass as many indices as one of its subscripts takes")
                    .spec("5-values-functions-and-closures"),
                );
                return true;
            }
            self.expr(object, None);
            self.expr(&a.value, None);
            self.report(
                Diagnostic::error("B0403", a.target.span, "cannot assign through a get-only `subscript`")
                    .label("no `set`")
                    .help("give it one: `subscript(…) -> T { get { … } set { … newValue … } }`")
                    .spec("44-structs"),
            );
            return true;
        };
        let getter =
            getter.map_or_else(|| crate::extensions::mangle(&owner, "subscript", false).into(), |(g, _)| g);
        let fn_ty = self.out.locals[local].ty.clone();
        let Ty::Fn(f) = self.instantiate(&fn_ty) else { return false };
        let Some((this, rest)) = f.params.split_first() else { return false };
        let Some((value, indices)) = rest.split_last() else { return false };
        let class = self.out.defs[def].class.is_some();
        let object_ty = self.expr(object, None);
        if !self.unify(&this.ty, &object_ty) {
            self.mismatch(object.span, &object_ty, &this.ty);
        }
        self.used(&func, index.span);
        let call = subscript_call(object, index);
        if call.args.len() != indices.len() {
            self.report(
                Diagnostic::error(
                    "B0207",
                    index.span,
                    format!("this `subscript` takes {} argument(s), not {}", indices.len(), call.args.len()),
                )
                .label("the subscript's arguments")
                .help("pass as many indices as the subscript takes")
                .spec("5-values-functions-and-closures"),
            );
        }
        for (arg, param) in call.args.iter().zip(indices) {
            self.expr(&arg.value, Some(&param.ty));
        }
        let given = self.expr(&a.value, Some(&value.ty));
        if !self.coerce(&given, &value.ty) {
            self.mismatch(a.value.span, &given, &value.ty);
        }
        let place = if class {
            None
        } else {
            // The value's own place, written back with the copy the setter gives.
            let target = AssignStmt {
                target: (**object).clone(),
                op: AssignOp::Set,
                value: Expr { id: ExprId(u32::MAX), kind: ExprKind::Error, span: object.span },
                span: a.span,
            };
            self.mutating_receiver = Some(true);
            self.assign(&target);
            self.mutating_receiver = None;
            match self.out.assigns.remove(&a.span) {
                Some(res) => Some(Box::new(res)),
                None => return true,
            }
        };
        self.out.assigns.insert(a.span, AssignRes::Setter { func, getter, place });
        true
    }

    /// `owner`'s subscript function `member` (`subscript`, `set$subscript`) taking `arity`
    /// parameters, `self` included: the one of the name, or the overload of it.
    fn subscript_fn(&self, owner: &str, member: &str, arity: usize) -> Option<(Rc<str>, LocalId)> {
        let base = crate::extensions::mangle(owner, member, false);
        let mut locals = self.overload_locals(&base);
        locals.extend(self.lookup(&base));
        locals.into_iter().find_map(|local| match &self.out.locals[local].ty {
            Ty::Fn(f) if f.params.len() == arity => {
                Some((self.out.locals[local].name.as_str().into(), local))
            }
            _ => None,
        })
    }

    /// `x.name = v` (`+=`, …) with `name` a computed property that has a `set` (Swift's).
    fn assign_setter(&mut self, a: &AssignStmt) -> bool {
        let ExprKind::Field(object, name) = &a.target.kind else { return false };
        let Some(Ty::Adt(def, _)) = self.peek_place(object) else { return false };
        let owner = self.out.defs[def].name.clone();
        let func = crate::extensions::mangle(&owner, &format!("set${}", name.name), false);
        // A stored property with observers (`didSet`) is set through its setter, but in the
        // setter itself and in the type's `init` (Swift's: no observer runs there).
        if self.out.defs[def].fields().iter().any(|f| f.name == name.name) {
            let init = crate::extensions::mangle(&owner, "init", true);
            let inside = self.member_fn.as_deref().is_some_and(|f| f == func || f.starts_with(&init));
            if inside || self.lookup(&func).is_none() {
                return false;
            }
        }
        let getter = crate::extensions::mangle(&owner, &name.name, false);
        let Some(local) = self.lookup(&func) else {
            // A get-only computed property (Swift's: no `set`).
            if self.lookup(&getter).is_some() {
                self.expr(object, None);
                self.expr(&a.value, None);
                self.report(
                    Diagnostic::error(
                        "B0403",
                        name.span,
                        format!("cannot assign to `{}`: it is a get-only computed property", name.name),
                    )
                    .label("no `set`")
                    .help(format!(
                        "give it one: `var {}: T {{ get {{ … }} set {{ … newValue … }} }}`",
                        name.name
                    ))
                    .spec("44-structs"),
                );
                return true;
            }
            return false;
        };
        let fn_ty = self.out.locals[local].ty.clone();
        let Ty::Fn(f) = self.instantiate(&fn_ty) else { return false };
        let [this, value] = f.params.as_slice() else { return false };
        let class = self.out.defs[def].class.is_some();
        let object_ty = self.expr(object, None);
        if !self.unify(&this.ty, &object_ty) {
            self.mismatch(object.span, &object_ty, &this.ty);
        }
        self.used(&func, name.span);
        let given = self.expr(&a.value, Some(&value.ty));
        if !self.coerce(&given, &value.ty) {
            self.mismatch(a.value.span, &given, &value.ty);
        }
        let place = if class {
            None
        } else {
            // The value's own place, written back with the copy the setter gives.
            let target = AssignStmt {
                target: (**object).clone(),
                op: AssignOp::Set,
                value: Expr { id: ExprId(u32::MAX), kind: ExprKind::Error, span: object.span },
                span: a.span,
            };
            self.mutating_receiver = Some(true);
            self.assign(&target);
            self.mutating_receiver = None;
            match self.out.assigns.remove(&a.span) {
                Some(res) => Some(Box::new(res)),
                None => return true,
            }
        };
        self.out
            .assigns
            .insert(a.span, AssignRes::Setter { func: func.into(), getter: getter.into(), place });
        true
    }

    /// The type an extension of `ty` is keyed by (`crate::extensions`).
    pub(super) fn extension_owner(&self, ty: &Ty) -> Option<String> {
        Some(match ty {
            Ty::Str | Ty::Strings(_) => "String".into(),
            Ty::Int => "Int".into(),
            Ty::Float => "Double".into(),
            Ty::Bool => "Bool".into(),
            Ty::List(_) => "Array".into(),
            Ty::Map(_) | Ty::Dict(..) => "Dictionary".into(),
            Ty::Set(_) => "Set".into(),
            Ty::Range(_, closed) => if *closed { "ClosedRange" } else { "Range" }.into(),
            Ty::Option(_) => "Optional".into(),
            Ty::Result(..) => "Result".into(),
            Ty::JsError => "Error".into(),
            Ty::Date => "Date".into(),
            // `JSONValue` (`Foreign<"unknown">`): the standard library's lenient reads.
            Ty::Foreign(text) if is_json(text) => "JSONValue".into(),
            Ty::Adt(def, _) => self.out.defs[*def].name.clone(),
            _ => return None,
        })
    }

    /// Whether a value of `ty` is an object `===` compares by identity: a class instance, a TS
    /// object, an error (an optional of one too).
    fn has_identity(&self, ty: &Ty) -> bool {
        match self.resolve(ty) {
            Ty::Option(inner) => self.has_identity(&inner),
            Ty::Adt(def, _) => {
                self.out.defs[def].class.is_some() || matches!(self.out.defs[def].origin, Origin::Ts { .. })
            }
            Ty::Foreign(text) => !matches!(&*text, "string" | "number" | "boolean" | "bigint"),
            Ty::JsError | Ty::Unknown | Ty::Never | Ty::Var(_) => true,
            _ => false,
        }
    }

    /// `value["key"]` / `value[i]` of a `JSONValue`: its member or element, `none` when the value
    /// is not an object (an array) or has none there.
    fn json_read(&mut self, expr: &Expr, index: &Expr) -> Ty {
        let key = self.expr(index, None);
        match self.resolve(&key) {
            Ty::Str | Ty::Strings(_) | Ty::Int | Ty::Unknown => {}
            other => self.report(
                Diagnostic::error(
                    "B0205",
                    index.span,
                    format!(
                        "a `JSONValue` is read by a `String` key or an `Int` index, and this is {}",
                        self.show(&other)
                    ),
                )
                .label("not a key")
                .help("read an object by a `String` key, an array by an `Int` index")
                .spec("12-standard-library-surface-draft"),
            ),
        }
        self.out.json_reads.insert(expr.id);
        Ty::Option(Box::new(Ty::Foreign("unknown".into())))
    }

    /// The lowered function of `ty`'s extension member `name`, when there is one in scope.
    /// A type's operator function (`static func + (a: Vec2, b: Vec2) -> Vec2`, `T$$add`), for
    /// `op` on a value of `ty`; `prefix`: a prefix operator's (`-v`, `T$$neg`).
    fn operator_fn(&mut self, ty: &Ty, op: &str, prefix: bool, span: Span) -> Option<(Rc<str>, Rc<FnTy>)> {
        if !matches!(self.resolve(ty), Ty::Adt(..)) {
            return None;
        }
        let name = crate::extensions::operator_name(op, prefix)?;
        let (func, local) = self.extension_fn(ty, name, true)?;
        let fn_ty = self.out.locals[local].ty.clone();
        let Ty::Fn(f) = self.instantiate(&fn_ty) else { return None };
        if f.params.len() != if prefix { 1 } else { 2 } {
            return None;
        }
        self.used(&func, span);
        Some((func, f))
    }

    /// `a + b` of a type with `static func +`: its function, called (`operator_calls`).
    fn binary_operator(
        &mut self,
        expr: &Expr,
        op: BinaryOp,
        left: &Ty,
        lhs: &Expr,
        rhs: &Expr,
    ) -> Option<Ty> {
        let (func, f) = self.operator_fn(left, op.text(), false, expr.span)?;
        if !self.unify(&f.params[0].ty, left) {
            self.mismatch(lhs.span, left, &f.params[0].ty);
        }
        let right = self.expr(rhs, Some(&f.params[1].ty));
        if !self.coerce(&right, &f.params[1].ty) {
            self.mismatch(rhs.span, &right, &f.params[1].ty);
        }
        self.out.operator_calls.insert(expr.id, func);
        Some(f.ret.clone())
    }

    pub(super) fn extension_fn(&self, ty: &Ty, name: &str, is_static: bool) -> Option<(Rc<str>, LocalId)> {
        let owner = self.extension_owner(ty)?;
        let func = crate::extensions::mangle(&owner, name, is_static);
        let local = self.lookup(&func)?;
        Some((func.into(), local))
    }

    /// The lowered `static func cast(_ error: Error) -> T?` of `ty`'s extension, which `as? T`
    /// and `catch let e as T` call (`HTTPError$$cast`).
    pub(super) fn cast_fn(&mut self, ty: &Ty) -> Option<(Rc<str>, Rc<FnTy>)> {
        let (func, local) = self.extension_fn(ty, "cast", true)?;
        let fn_ty = self.out.locals[local].ty.clone();
        match self.instantiate(&fn_ty) {
            Ty::Fn(f) if f.params.len() == 1 => Some((func, f)),
            _ => None,
        }
    }

    /// `x as? Tab`: `x` (a `String`, a `String?`, another literal union or a TS value) when it is
    /// one of `Tab`'s values, else `none`. `x as! Tab`: `x` as a `Tab`, a trap in a dev build
    /// when it is not one (a plain cast in a release build, as `x!` is).
    fn union_cast(
        &mut self,
        expr: &Expr,
        subject: &Expr,
        value: &Ty,
        target: &Ty,
        set: Rc<StrSet>,
        forced: bool,
    ) -> Ty {
        let inner = match self.resolve(value) {
            Ty::Option(inner) => self.resolve(&inner),
            other => other,
        };
        if !matches!(inner, Ty::Str | Ty::Strings(_) | Ty::Foreign(_) | Ty::Unknown) {
            self.report(
                Diagnostic::error(
                    "B0213",
                    subject.span,
                    format!(
                        "a cast to {} tests a string, and this is {}",
                        self.show(target),
                        self.show(value)
                    ),
                )
                .label("not a string")
                .help("cast a `String` (or a `String?`)")
                .spec("62-control-flow-and-errors-20"),
            );
        }
        self.out.union_casts.insert(expr.id, set);
        if forced { target.clone() } else { Ty::Option(Box::new(target.clone())) }
    }

    fn no_cast(&mut self, span: Span, ty: &Ty) {
        let shown = self.show(ty);
        self.report(
            Diagnostic::error("B0213", span, format!("`as?` casts to a type that says how, and {shown} does not"))
                .label("no `cast` in its extensions")
                .help(format!(
                    "declare `extension {shown} {{ static func cast(_ error: Error) -> {shown}? {{ … }} }}`, or test a TS value with `is`"
                ))
                .spec("62-control-flow-and-errors-20"),
        );
    }

    /// `T.m` with `m` a static member of an extension of `T` (`T$$m`).
    pub(super) fn static_member(&mut self, expr: &Expr, type_name: &str, name: &Ident) -> Option<Ty> {
        let owner = crate::extensions::key(type_name);
        let getter = crate::extensions::mangle(owner, &format!("get${}", name.name), true);
        if let Some(local) = self.lookup(&getter) {
            let ty = self.out.locals[local].ty.clone();
            if let Ty::Fn(f) = self.instantiate(&ty) {
                self.used(&getter, name.span);
                self.out.fields.insert(expr.id, FieldRes::StaticGet(getter.into()));
                return Some(f.ret.clone());
            }
        }
        let func = crate::extensions::mangle(owner, &name.name, true);
        let local = self.lookup(&func)?;
        self.used(&func, name.span);
        self.out.fields.insert(expr.id, FieldRes::Static(func.into()));
        let ty = self.out.locals[local].ty.clone();
        Some(self.instantiate(&ty))
    }

    /// `x.p` with `p` a computed property of an extension of `x`'s type: its function's result.
    fn extension_property(&mut self, expr: &Expr, ty: &Ty, name: &Ident) -> Option<Ty> {
        let (func, local) = self.extension_fn(ty, &name.name, false)?;
        let fn_ty = self.out.locals[local].ty.clone();
        let Ty::Fn(f) = self.instantiate(&fn_ty) else { return None };
        if f.params.len() != 1 {
            return None;
        }
        if !self.unify(&f.params[0].ty, ty) {
            self.mismatch(name.span, ty, &f.params[0].ty);
        }
        self.used(&func, name.span);
        self.out.fields.insert(expr.id, FieldRes::Extension(func));
        Some(f.ret.clone())
    }

    /// `x.p` with `p` a computed property of a protocol extension `x`'s type conforms to.
    fn protocol_property(&mut self, expr: &Expr, ty: &Ty, name: &Ident) -> Option<Ty> {
        let (func, local) = self.protocol_member(ty, &name.name)?;
        let fn_ty = self.out.locals[local].ty.clone();
        let Ty::Fn(f) = self.instantiate(&fn_ty) else { return None };
        if f.params.len() != 1 {
            return None;
        }
        if !self.unify(&f.params[0].ty, ty) {
            self.mismatch(name.span, ty, &f.params[0].ty);
        }
        self.used(&func, name.span);
        self.witnesses_of(expr, name.span, &f);
        if matches!(self.resolve(ty), Ty::Any(_))
            && let ExprKind::Field(object, _) = &expr.kind
        {
            self.out.opened.insert(object.id);
        }
        self.out.fields.insert(expr.id, FieldRes::Extension(func));
        Some(f.ret.clone())
    }

    /// `items.count` of a TS value Bloom could not type: Swift's collection properties
    /// (`count`, `isEmpty`, `first`, `last`) are `.length`, `.size` or a method call in
    /// TS, and which one depends on a type Bloom cannot see, so it would emit the Swift name
    /// as a TS field (`undefined` at run time, with no error). The TS field the name could be
    /// is read with a subscript, `items["count"]`.
    fn collection_property_of_foreign(&mut self, text: &str, name: &Ident) {
        let (swift, ts) = match name.name.as_str() {
            "count" => ("count", "`.length` of an array or a string, `.size` of a Map or a Set"),
            "isEmpty" => {
                ("isEmpty", "`.length === 0` of an array or a string, `.size === 0` of a Map or a Set")
            }
            "first" => ("first", "`[0]` of an array"),
            "last" => ("last", "`.at(-1)` of an array"),
            _ => return,
        };
        if text == BLOOM_LOCALE_TS {
            return;
        }
        let shown = if text.is_empty() {
            "a TS value Bloom could not type".to_string()
        } else {
            format!("a TS value Bloom could not type (`{text}`)")
        };
        self.report(
            Diagnostic::error(
                "B0601",
                name.span,
                format!("`.{swift}` of a `Foreign` value has no one TS meaning"),
            )
            .label(shown)
            .help(format!(
                "annotate the value first (`let items: [String] = …`) so Bloom writes the TS one ({ts}); \
                 for a field of that name on a TS object, read it as `value[\"{swift}\"]`"
            ))
            .spec("47-the-foreign-boundary"),
        );
    }

    /// `value.name` on a value of type `ty`.
    fn member(&mut self, expr: &Expr, ty: &Ty, name: &Ident, object_span: Span) -> Ty {
        let mut resolved = self.resolve(ty);
        // `useShallow { state in state.trends }`: a TS generic's parameter Bloom cannot see is a
        // TS value (TS infers it from the outer call), read as TS reads it. A Bloom generic's
        // unsolved variable stays an error.
        if let Ty::Var(v) = resolved
            && self.ts_vars.contains(&v)
        {
            let foreign = Ty::Foreign("any".into());
            self.unify(&resolved, &foreign);
            resolved = foreign;
        }
        let builtin = matches!(
            (&resolved, name.name.as_str()),
            (
                Ty::Str | Ty::Strings(_) | Ty::List(_) | Ty::Map(_) | Ty::JsMap(..) | Ty::Set(_),
                "count" | "isEmpty"
            ) | (Ty::List(_), "first" | "last")
                | (Ty::Map(_) | Ty::JsMap(..), "keys" | "values" | "entries")
                | (Ty::Dict(..), "count" | "isEmpty" | "keys" | "values")
                | (Ty::Set(_), "values")
                | (Ty::Result(..), "isOk")
                | (Ty::JsError, "message" | "name")
                | (Ty::Float | Ty::Int, "isNaN" | "isFinite" | "isInfinite")
        );
        let field = match &resolved {
            Ty::Adt(def, _) => self.out.defs[*def].fields().iter().any(|f| f.name == name.name),
            _ => false,
        };
        if !builtin
            && !field
            && let Some(ty) = self.extension_property(expr, &resolved, name)
        {
            return ty;
        }
        // `tab.rawValue` of a raw-value enum (Swift's): its raw value, the case itself in TS.
        if name.name == "rawValue"
            && let Ty::Adt(def, _) = &resolved
            && let Some(raw) = self.raw_type(*def)
        {
            self.out.fields.insert(expr.id, FieldRes::RawValue);
            return raw;
        }
        if matches!(resolved, Ty::Param(..) | Ty::Any(_))
            && let Some((witness, requirement)) = self.requirement(&resolved, &name.name)
            && !requirement.method
        {
            self.out.fields.insert(expr.id, FieldRes::Witness { witness, member: name.name.clone() });
            return requirement.ty;
        }
        // A protocol extension's computed property (`var shout: String { … }`), for a type that
        // conforms: `Titled$shout(x, Post$$Titled)`.
        if !builtin
            && !field
            && let Some(ty) = self.protocol_property(expr, &resolved, name)
        {
            return ty;
        }
        // `item.postId` where `item: T` and `T: ProfileGridEntry`: the shape's field, read
        // from the value itself.
        if let Some(shape) = self.shape_of(&resolved) {
            return self.member(expr, &shape, name, object_span);
        }
        let prop = |checker: &mut Self, recv: Recv, n: &'static str, ty: Ty| {
            checker.out.fields.insert(expr.id, FieldRes::Prop { recv, name: n });
            ty
        };
        match (&resolved, name.name.as_str()) {
            (Ty::Adt(def, args), _) if matches!(self.out.defs[*def].kind, DefKind::Struct(_)) => {
                match self.out.defs[*def].fields().iter().find(|f| f.name == name.name) {
                    Some(f) => {
                        let ty = substitute(&f.ty, args);
                        self.out.fields.insert(expr.id, FieldRes::Field);
                        if !self.available.is_empty() {
                            let owner = self.out.defs[*def].name.clone();
                            self.used(
                                &crate::extensions::mangle(&owner, &format!("get${}", name.name), false),
                                name.span,
                            );
                        }
                        ty
                    }
                    None => {
                        self.unknown_field(name, &resolved);
                        Ty::Unknown
                    }
                }
            }
            (Ty::Partial(inner), _) => {
                let field = self.member(expr, inner, name, object_span);
                match field {
                    Ty::Option(_) | Ty::Unknown => field,
                    other => Ty::Option(Box::new(other)),
                }
            }
            // `t.key` of a `(key: K, value: V)`: its element, as `t.0` is.
            (Ty::Tuple(items, labels), label) if labels.index(label).is_some() => {
                let index = labels.index(label).expect("checked");
                self.out.fields.insert(expr.id, FieldRes::Index(index));
                items[index].clone()
            }
            (Ty::Tuple(items, _), index) if index.parse::<usize>().is_ok() => {
                let index: usize = index.parse().expect("checked");
                match items.get(index) {
                    Some(ty) => {
                        self.out.fields.insert(expr.id, FieldRes::Index(index));
                        ty.clone()
                    }
                    None => {
                        self.report(
                            Diagnostic::error(
                                "B0205",
                                name.span,
                                format!("this tuple has {} items; `.{index}` is past them", items.len()),
                            )
                            .label("out of range")
                            .help("read an index below the tuple's length, or one of its labels")
                            .spec("41-the-types"),
                        );
                        Ty::Unknown
                    }
                }
            }
            (Ty::Str | Ty::Strings(_), "count") => prop(self, Recv::Str, "count", Ty::Int),
            (Ty::Str | Ty::Strings(_), "isEmpty") => prop(self, Recv::Str, "isEmpty", Ty::Bool),
            (Ty::List(_), "count") => prop(self, Recv::List, "count", Ty::Int),
            (Ty::List(_), "isEmpty") => prop(self, Recv::List, "isEmpty", Ty::Bool),
            (Ty::List(elem), "first") => prop(self, Recv::List, "first", Ty::Option(elem.clone())),
            (Ty::List(elem), "last") => prop(self, Recv::List, "last", Ty::Option(elem.clone())),
            (Ty::Map(_), "count") => prop(self, Recv::Map, "count", Ty::Int),
            (Ty::Map(_), "isEmpty") => prop(self, Recv::Map, "isEmpty", Ty::Bool),
            (Ty::Map(_), "keys") => prop(self, Recv::Map, "keys", Ty::List(Box::new(Ty::Str))),
            (Ty::Map(value), "values") => prop(self, Recv::Map, "values", Ty::List(value.clone())),
            (Ty::Dict(..), "count") => prop(self, Recv::Dict, "count", Ty::Int),
            (Ty::Dict(..), "isEmpty") => prop(self, Recv::Dict, "isEmpty", Ty::Bool),
            (Ty::Dict(key, _), "keys") => prop(self, Recv::Dict, "keys", Ty::List(key.clone())),
            (Ty::Dict(_, value), "values") => prop(self, Recv::Dict, "values", Ty::List(value.clone())),
            (Ty::Map(value), "entries") => {
                prop(self, Recv::Map, "entries", Ty::List(Box::new(Ty::entry(Ty::Str, (**value).clone()))))
            }
            (Ty::JsMap(..), "count") => prop(self, Recv::JsMap, "count", Ty::Int),
            (Ty::JsMap(..), "isEmpty") => prop(self, Recv::JsMap, "isEmpty", Ty::Bool),
            (Ty::JsMap(key, _), "keys") => prop(self, Recv::JsMap, "keys", Ty::List(key.clone())),
            (Ty::JsMap(_, value), "values") => prop(self, Recv::JsMap, "values", Ty::List(value.clone())),
            (Ty::JsMap(key, value), "entries") => prop(
                self,
                Recv::JsMap,
                "entries",
                Ty::List(Box::new(Ty::entry((**key).clone(), (**value).clone()))),
            ),
            (Ty::Set(_), "count") => prop(self, Recv::Set, "count", Ty::Int),
            (Ty::Set(_), "isEmpty") => prop(self, Recv::Set, "isEmpty", Ty::Bool),
            (Ty::Set(elem), "values") => prop(self, Recv::Set, "values", Ty::List(elem.clone())),
            // A range's bounds; its `count`, `first` and `last` are its `Int`s'.
            (Ty::Range(bound, _), "lowerBound") => prop(self, Recv::Range, "lowerBound", (**bound).clone()),
            (Ty::Range(bound, _), "upperBound") => prop(self, Recv::Range, "upperBound", (**bound).clone()),
            (Ty::Range(bound, _), "isEmpty") => {
                // A `Comparable` type's bounds (an enum's cases): emptiness by its order.
                if let Some(order) = self.ordering(bound) {
                    self.out.orderings.insert(expr.id, order);
                }
                prop(self, Recv::Range, "isEmpty", Ty::Bool)
            }
            (Ty::Range(bound, closed), "count" | "first" | "last") => {
                let (bound, closed) = ((**bound).clone(), *closed);
                let (ExprKind::Field(object, _) | ExprKind::OptField(object, _)) = &expr.kind else {
                    return Ty::Unknown;
                };
                let elem = self.range_elements(object, name.span, &bound, closed);
                match name.name.as_str() {
                    "count" => prop(self, Recv::Range, "count", Ty::Int),
                    "first" => prop(self, Recv::Range, "first", Ty::Option(Box::new(elem))),
                    _ => prop(self, Recv::Range, "last", Ty::Option(Box::new(elem))),
                }
            }
            (Ty::Result(..), "isOk") => prop(self, Recv::Result, "isOk", Ty::Bool),
            // Swift's classification of a `Double` (`isNaN`, `isFinite`, `isInfinite`).
            (Ty::Float | Ty::Int, "isNaN") => prop(self, Recv::Float, "isNaN", Ty::Bool),
            (Ty::Float | Ty::Int, "isFinite") => prop(self, Recv::Float, "isFinite", Ty::Bool),
            (Ty::Float | Ty::Int, "isInfinite") => prop(self, Recv::Float, "isInfinite", Ty::Bool),
            (Ty::JsError, "message" | "name") => {
                self.out.fields.insert(expr.id, FieldRes::ErrorField);
                Ty::Str
            }
            // A `JSONValue` (TS's `unknown`) has no members of its own: only the standard library's reads (`string`, `number`,
            // `int`, `bool`, `array`, `object`), which `extension_property` took above. Any other name reads nothing on the web
            // (TS's `unknown` has no properties) and is no member of the native backends' value either. A read reaches here only
            // where its extension is not in scope (a file checked outside a package, as `bloom migrate` checks a draft): it is
            // the TS value's field, as before.
            (Ty::Foreign(text), _)
                if is_json(text)
                    && !self.in_standard_library()
                    && !JSON_READS.contains(&name.name.as_str()) =>
            {
                let near = match name.name.as_str() {
                    "double" | "float" | "num" => Some("number"),
                    "boolean" => Some("bool"),
                    "str" | "text" => Some("string"),
                    other => closest(other, JSON_READS.iter().copied()),
                };
                self.report(
                    Diagnostic::error("B0205", name.span, format!("`JSONValue` has no member `{}`", name.name))
                        .label("no such member")
                        .help(match near {
                            Some(n) => format!("did you mean `.{n}`? A `JSONValue` reads with `.string`, `.number`, `.int`, `.bool`, `.array` or `.object`, or by key: `value[\"key\"]`"),
                            None => "read it with `.string`, `.number`, `.int`, `.bool`, `.array` or `.object`, or by key: `value[\"key\"]`".to_string(),
                        })
                        .spec("12-standard-library-surface-draft"),
                );
                Ty::Unknown
            }
            (Ty::Foreign(text), _) => {
                self.collection_property_of_foreign(text, name);
                self.out.fields.insert(expr.id, FieldRes::Field);
                foreign_field(text, &name.name)
            }
            (Ty::Unknown, _) => Ty::Unknown,
            (Ty::Option(_), _) => {
                self.report(
                    Diagnostic::error("B0201", name.span, format!("{} may be `none`", self.show(&resolved)))
                        .label(format!("`.{}` would read nothing when it is `none`", name.name))
                        .help(format!("write `?.{}`, or unwrap it first (`if let`, `??`)", name.name))
                        .fix(Span::new(name.span.start - 1, name.span.start), "?.")
                        .spec("45-enums-option-and-result"),
                );
                let _ = object_span;
                Ty::Unknown
            }
            (Ty::View(_), modifier) => {
                self.report(
                    Diagnostic::error("B0208", name.span, format!("`.{modifier}` is a modifier: call it"))
                        .label("a modifier is a call")
                        .help(format!("write `.{modifier}(…)`"))
                        .spec("72-builders-modifiers-and-tokens"),
                );
                Ty::Unknown
            }
            _ => {
                let methods = call::method_names(&resolved);
                let help = if methods.contains(&name.name.as_str()) {
                    Some(format!("`{}` is a method: call it, `.{}(…)`", name.name, name.name))
                } else {
                    closest(&name.name, methods.iter().copied())
                        .map(|near| format!("did you mean `.{near}`?"))
                };
                self.report(
                    Diagnostic::error(
                        "B0205",
                        name.span,
                        format!("{} has no member `{}`", self.show(&resolved), name.name),
                    )
                    .label("no such member")
                    .maybe_help(help)
                    .help("read a member the type declares, or extend it (`extension T { … }`)")
                    .spec("12-standard-library-surface-draft"),
                );
                Ty::Unknown
            }
        }
    }

    /// A closure; `boundary`: TS takes it, so untyped parameters are TS's to infer.
    /// A closure's result where TS takes a React element: a Bloom view it gives crosses as one.
    pub(crate) fn element_tail(&mut self, c: &Closure) {
        self.element_body(&c.body);
    }

    /// What a body gives where a React element is wanted (a closure TS takes, a `func … ->
    /// ReactElement`): each view it returns crosses as an element.
    fn element_body(&mut self, body: &[Stmt]) {
        // `{ surface in return Text("Details") }` and an early `return Text(…)` in an `if` or a
        // `guard`: each view it returns is an element too (not a nested closure's).
        self.element_returns(body);
        let Some(Stmt { kind: StmtKind::Expr(tail), .. }) = body.last() else { return };
        // `{ nested in (Row(post: nested)) }`: the view inside the parentheses.
        let mut tail: &Expr = tail;
        while let ExprKind::Paren(inner) = &tail.kind {
            tail = inner;
        }
        if let Some(tail_ty) = self.out.types.get(&tail.id).cloned()
            && matches!(self.resolve(&tail_ty), Ty::View(_))
        {
            self.out.elements.insert(tail.id);
        }
    }

    /// The views `stmts` return (`return Text(…)`), through `if`/`else` and `guard` blocks.
    fn element_returns(&mut self, stmts: &[Stmt]) {
        for stmt in stmts {
            match &stmt.kind {
                StmtKind::Return(Some(value)) => {
                    let mut value: &Expr = value;
                    while let ExprKind::Paren(inner) = &value.kind {
                        value = inner;
                    }
                    if let Some(ty) = self.out.types.get(&value.id).cloned()
                        && matches!(self.resolve(&ty), Ty::View(_))
                    {
                        self.out.elements.insert(value.id);
                    }
                }
                StmtKind::Guard(g) => self.element_returns(&g.otherwise.stmts),
                StmtKind::Expr(Expr { kind: ExprKind::If(branch), .. }) => {
                    let mut branch = Some(branch);
                    while let Some(b) = branch {
                        self.element_returns(&b.then.stmts);
                        branch = match b.otherwise.as_deref() {
                            Some(Else::Block(block)) => {
                                self.element_returns(&block.stmts);
                                None
                            }
                            Some(Else::If(Expr { kind: ExprKind::If(next), .. })) => Some(next),
                            _ => None,
                        };
                    }
                }
                _ => {}
            }
        }
    }

    pub fn closure(&mut self, c: &Closure, expected: Option<&Ty>, boundary: bool) -> Ty {
        // An `await` around a closure does not cover what the closure does when it runs.
        let outer_hop = self.hop_await.take();
        let ty = self.closure_body(c, expected, boundary);
        self.hop_await = outer_hop;
        ty
    }

    /// `closure`'s work.
    fn closure_body(&mut self, c: &Closure, expected: Option<&Ty>, boundary: bool) -> Ty {
        let task_work = self.task_work == Some(c.span);
        let expected_fn = match expected.map(|e| self.resolve(e)) {
            Some(Ty::Fn(f)) => Some(f),
            // A closure where an optional function is expected (`filter: ((T) -> Bool)?`).
            Some(Ty::Option(inner)) => match self.resolve(&inner) {
                Ty::Fn(f) => Some(f),
                _ => None,
            },
            // `Foreign<"NonNullable<SettingsProps['onUpdated']>">`: a TS type's member, read
            // through the interface it names, so the closure's parameters are typed.
            Some(Ty::Foreign(text)) => match self.indexed_ts(&text).map(|t| self.resolve(&t)) {
                Some(Ty::Fn(f)) => Some(f),
                Some(Ty::Option(inner)) => match self.resolve(&inner) {
                    Ty::Fn(f) => Some(f),
                    _ => None,
                },
                _ => None,
            },
            _ => None,
        };
        // A `() -> View` closure of several lines (Swift's `@ViewBuilder`): each line a child.
        if let Some(f) = &expected_fn
            && f.params.is_empty()
            && !f.is_async
            && c.params.is_empty()
            && matches!(self.resolve(&f.ret), Ty::View(_))
            && !matches!(c.body.as_slice(), [Stmt { kind: StmtKind::Expr(_), .. }])
        {
            self.builder(&c.body);
            self.out.closures.insert(
                c.span,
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
            return Ty::Fn(f.clone());
        }
        self.push();
        let mut params = Vec::new();
        let mut param_tys = Vec::new();
        // `{ k, v in … }` where a function of one tuple is expected (`d.filter { k, v in … }`, of
        // `(key: K, value: V)`): Swift takes the tuple apart, as `{ (k, v) in … }` does.
        let mut splat_labels = None;
        if !c.tuple
            && c.params.len() >= 2
            && let Some(f) = expected_fn.as_ref()
            && let [only] = f.params.as_slice()
            && let Ty::Tuple(items, labels) = self.resolve(&only.ty)
            && items.len() == c.params.len()
        {
            splat_labels = Some(labels);
            self.out.splat_closures.insert(c.span);
        }
        let tuple = c.tuple || splat_labels.is_some();
        // `{ (a, b) in … }`: the one parameter is a tuple, its items named.
        let items = match (tuple, expected_fn.as_ref().and_then(|f| f.params.first())) {
            (true, Some(p)) => match self.resolve(&p.ty) {
                Ty::Tuple(items, _) if items.len() == c.params.len() => Some(items),
                Ty::Var(_) => None,
                other => {
                    self.report(
                        Diagnostic::error(
                            "B0201",
                            c.span,
                            format!(
                                "`({{ … }}) in` takes a tuple of {}, and this is {}",
                                c.params.len(),
                                self.show(&other)
                            ),
                        )
                        .label("not a tuple of that many items")
                        .help("take the tuple apart with as many names as it has items")
                        .spec("5-values-functions-and-closures"),
                    );
                    None
                }
            },
            _ => None,
        };
        for (index, param) in c.params.iter().enumerate() {
            let expected_param = match (&items, tuple) {
                (Some(items), _) => Some(items[index].clone()),
                (None, true) => None,
                (None, false) => expected_fn.as_ref().and_then(|f| f.params.get(index)).map(|p| p.ty.clone()),
            };
            let ty = match (&param.ty, expected_param) {
                (Some(te), Some(want)) => {
                    let ty = self.resolve_type(te);
                    // `{ file: File? in … }` where `(File) -> …` is expected: a parameter may
                    // take more than it is given, as Swift's `(T?) -> U` fits `(T) -> U`.
                    let wider = matches!(self.resolve(&ty), Ty::Option(_))
                        && !matches!(self.resolve(&want), Ty::Option(_) | Ty::Var(_))
                        && self.coerce(&want, &ty);
                    if !wider && !self.unify(&ty, &want) {
                        self.mismatch(te.span, &ty, &want);
                    }
                    ty
                }
                (Some(te), None) => self.resolve_type(te),
                (None, Some(want)) => want,
                (None, None) if boundary => Ty::Foreign("".into()),
                (None, None) => self.fresh(),
            };
            param_tys.push(ParamTy {
                labelled: false,
                positional: false,
                name: Some(param.name.name.clone()),
                ty: ty.clone(),
                optional: false,
                rest: false,
                inout: false,
                null: false,
            });
            params.push((param, ty));
        }
        if tuple {
            let tuple = Ty::Tuple(
                param_tys.iter().map(|p| p.ty.clone()).collect(),
                splat_labels.unwrap_or(Labels::NONE),
            );
            param_tys = vec![ParamTy {
                labelled: false,
                positional: false,
                name: None,
                ty: tuple,
                optional: false,
                rest: false,
                inout: false,
                null: false,
            }];
        }
        // A closure TS calls whose type Bloom does not know (`.onPress { … }`): a last `if … else`
        // or `switch` is a statement, as in a handler, not a value (Swift reads an `if` as a value
        // only where one is expected), so each branch's lines are statements.
        let statement_tail = boundary
            && expected_fn.is_none()
            && c.ret.is_none()
            && match c.body.last().map(|s| &s.kind) {
                Some(StmtKind::Expr(e)) => match &e.kind {
                    ExprKind::If(i) => i.otherwise.is_some(),
                    ExprKind::Match(_) => true,
                    _ => false,
                },
                _ => false,
            };
        let mut ret = match &expected_fn {
            Some(f) => f.ret.clone(),
            None if statement_tail => Ty::Unit,
            None => self.fresh(),
        };
        // `{ () -> [Item] in … }`: the written result type, which each `return` is checked against.
        if let Some(written) = &c.ret {
            let declared = self.resolve_type(written);
            if expected_fn.is_some() && !self.coerce(&declared, &ret) {
                self.mismatch(written.span, &declared, &ret);
            }
            ret = declared;
        }
        // TS's `() => Promise<void> | void` (read as `Promise<Unit>?`): a closure that returns
        // nothing, or one that awaits (its promise), fits it (R1).
        if let Ty::Option(inner) = self.resolve(&ret) {
            let inner = self.resolve(&inner);
            if inner == Ty::Unit || matches!(&inner, Ty::Promise(value) if self.resolve(value) == Ty::Unit) {
                let awaits = c.body.iter().any(crate::emit::stmt_awaits);
                ret = if awaits { Ty::Promise(Box::new(Ty::Unit)) } else { Ty::Unit };
            }
        }
        // TS's `() => Promise<T>` taking a closure that awaits: the closure's result is `T`.
        let promised = match self.resolve(&ret) {
            Ty::Promise(inner) if c.body.iter().any(crate::emit::stmt_awaits) => Some(*inner),
            _ => None,
        };
        let throws = std::mem::take(&mut self.closure_throws) || boundary || promised.is_some();
        if let Some(inner) = promised {
            ret = inner;
        }
        let task = self.frames.last().is_some_and(|f| f.task);
        // A closure runs where it is written: on the main actor in a main-isolated frame. An
        // async one may be run elsewhere (an actor's method awaits it on the actor's thread), so
        // it is not isolated, and reaches main-actor state with `await`; `Task.run`'s work
        // starts where it is written, and keeps the actor (Swift's `Task { }`).
        let handed_off = expected_fn.as_ref().is_some_and(|f| f.is_async) && !task_work;
        let main = self.frames.last().is_some_and(|f| f.main) && !handed_off;
        self.frames.push(Frame {
            ret: ret.clone(),
            is_async: false,
            closure: true,
            written: HashSet::default(),
            task,
            render: false,
            spawn: false,
            cleanup: false,
            throws,
            raises: expected_fn.as_ref().filter(|f| f.throws).map(|_| Ty::Unknown),
            handled: 0,
            main,
        });
        let mut locals = Vec::new();
        for (param, ty) in params {
            // `reduce(into:)`'s result: a `var` the closure changes.
            let kind =
                if std::mem::take(&mut self.mutable_first_param) { LocalKind::Var } else { LocalKind::Param };
            locals.push(self.declare(&param.name, ty, kind));
        }
        let ret_resolved = self.resolve(&ret);
        if c.ret.is_none() {
            closure_results(&c.body, true, &mut self.callback_results);
        }
        let trying = std::mem::take(&mut self.trying);
        let outer_escaped = std::mem::take(&mut self.escaped_throw);
        let body_ty = self.stmts(&c.body, Some(&ret), c.span);
        self.trying = trying;
        let escaped = std::mem::replace(&mut self.escaped_throw, outer_escaped);
        // A TS callback that returns a React element (`(surface) => ReactNode`): its view crosses
        // as one.
        if is_element(&ret_resolved) {
            self.element_tail(c);
        }
        // A Bloom async call is awaited or started as a task, never returned unawaited.
        if let (Ty::Async(_), Some(Stmt { kind: StmtKind::Expr(tail), .. })) =
            (self.resolve(&body_ty), c.body.last())
        {
            self.report(
                Diagnostic::error(
                    "B0430",
                    tail.span,
                    "this async call is neither awaited nor started as a task",
                )
                .label("its result (and any failure) would be dropped")
                .help("write `await` before it, or start it on its own: `task { await … }`")
                .spec("8-effects-tasks-and-concurrency"),
            );
        }
        if matches!(ret_resolved, Ty::Var(_)) {
            self.unify(&ret, &body_ty);
        }
        let frame = self.frames.pop().expect("the closure's frame");
        self.pop();
        // A closure where a Bloom `async` function is expected is one, `await` or not (Swift's):
        // the call site gets its promise.
        let is_async = frame.is_async || expected_fn.as_ref().is_some_and(|f| f.is_async && !f.ts);
        let null_ret = expected_fn.as_ref().is_some_and(|f| f.ret_null);
        let info = ClosureInfo {
            params: locals,
            is_async,
            ret: ret.clone(),
            builder: false,
            null_ret,
            returns_first: false,
            // Where nothing is expected (a node's `.onPress`, whose spec type is any value) or a function that is not async.
            fires: frame.is_async && expected_fn.as_ref().is_none_or(|f| !f.is_async),
        };
        self.out.closures.insert(c.span, info);
        let throws = escaped && expected_fn.as_ref().is_none_or(|f| f.throws);
        if throws {
            self.throwing_closures.insert(c.span);
        }
        Ty::Fn(Rc::new(FnTy {
            params: param_tys,
            ret,
            is_async,
            generics: 0,
            ts: false,
            options: false,
            // A closure whose `try` or `throw` nothing in it catches throws (Swift's inference),
            // where a throwing function, or any, is expected. Where TS or a Bloom function expects
            // one that does not throw it is typed so, as before (its error reaches the caller as
            // a JS exception).
            throws,
            bounds: Vec::new(),
            shapes: Vec::new(),
            ret_null: false,
        }))
    }
}

/// `a == "x"` / `"x" == a`: the side tested and the literal.
fn literal_side<'e>(lhs: &'e Expr, rhs: &'e Expr) -> Option<(&'e Expr, String)> {
    let (subject, parts) = match (&lhs.kind, &rhs.kind) {
        (_, ExprKind::Str { parts, .. }) => (lhs, parts),
        (ExprKind::Str { parts, .. }, _) => (rhs, parts),
        _ => return None,
    };
    match parts.as_slice() {
        [StrPart::Text(value)] => Some((subject, value.clone())),
        [] => Some((subject, String::new())),
        _ => None,
    }
}

/// The leaves of a chain of `op` (`a || b || c`), through parentheses.
fn any_leaves<'e>(expr: &'e Expr, op: BinaryOp, out: &mut Vec<&'e Expr>) {
    match &expr.kind {
        ExprKind::Paren(inner) => any_leaves(inner, op, out),
        ExprKind::Binary(o, lhs, rhs) if *o == op => {
            any_leaves(lhs, op, out);
            any_leaves(rhs, op, out);
        }
        _ => out.push(expr),
    }
}

/// A view's `@Forwarded let`s (one, or B0101).
fn forwarded_refs(v: &ViewDecl) -> Vec<&StateDecl> {
    v.members
        .iter()
        .filter_map(|m| match m {
            Member::State(s) if s.attr == StateAttr::Forwarded => Some(s),
            _ => None,
        })
        .collect()
}

/// A `.bloom` module's public signatures as its importers see them: its types
/// (numbered from 0), its type names and values, and the files they were
/// read from, with their stamps.
struct Signatures {
    defs: Vec<Def>,
    types: HashMap<String, DefId>,
    /// Its exported `type X = …` aliases: the type and how many parameters it takes.
    aliases: HashMap<String, (Ty, usize)>,
    /// Its `Foreign<"…">` aliases whose text names what the file imports: an importer writes
    /// their names, never their text (`foreign_aliases`).
    named_aliases: HashSet<String>,
    values: HashMap<String, (Ty, LocalKind)>,
    /// Its values that are live view functions (`CheckResult::live_view_fns`), by name.
    live_fns: HashSet<String>,
    /// Its functions that read a model's state (`CheckResult::model_fns`), by name.
    model_fns: HashSet<String>,
    /// Its `EnvironmentKey`s' value types (`feedMode`: `FeedMode`), what an importer's
    /// `@Environment(\.feedMode)` reads.
    key_values: HashMap<String, Ty>,
    /// Its views' handles (`Checker::view_handles`).
    handles: HashMap<String, Ty>,
    /// Its `@Transparent` structs.
    transparent: HashSet<DefId>,
    /// Its enums declared `Comparable` (case order), and those it imports.
    comparable: HashSet<DefId>,
    /// Its `struct X: ViewModifier`s: whether each keeps state.
    modifiers: HashMap<String, bool>,
    /// Its screens (`struct X: Screen`), each a React component an importer mounts.
    screens: HashSet<String>,
    /// Its `@available` declarations, by name.
    available: HashMap<String, Rc<crate::available::Availability>>,
    files: Vec<(PathBuf, ts::Stamp)>,
    checked: std::cell::Cell<u64>,
}

thread_local! {
    /// The `.bloom` modules whose signatures are being read (an import cycle stops there).
    static READING: std::cell::RefCell<std::collections::BTreeSet<PathBuf>> =
        const { std::cell::RefCell::new(std::collections::BTreeSet::new()) };
    /// Reading a module's signatures inside an import cycle: what it imports is read as
    /// [`shell_signatures`], its types' names, so the read ends.
    static SHELLS: std::cell::Cell<bool> = const { std::cell::Cell::new(false) };
}

/// Marks a module's signatures as read when dropped.
struct Reading(PathBuf);

impl Drop for Reading {
    fn drop(&mut self) {
        READING.with(|r| r.borrow_mut().remove(&self.0));
    }
}

thread_local! {
    /// Imported `.bloom` modules, by path and the specifier their types are imported by.
    /// Never dropped: see [`ts::ThreadCache`].
    static MODULES: ts::ThreadCache<HashMap<(PathBuf, String, crate::conditions::Mode), Rc<Signatures>>> =
        ts::thread_cache(HashMap::default());
    /// The same, read inside an import cycle (its own types whole, its imports' as names): what
    /// another read in a cycle is given. Deterministic for the files it read, so kept as they are.
    static CYCLES: ts::ThreadCache<HashMap<(PathBuf, String, crate::conditions::Mode), Rc<Signatures>>> =
        ts::thread_cache(HashMap::default());
}

thread_local! {
    /// How many `.bloom` modules' signatures this thread read (not found in its cache, [`MODULES`]): what the
    /// performance gate bounds (`signature_reads`). Per thread like the cache it measures: a count of the whole
    /// process also counted the reads of every other compile running beside the one measured (the tests of one
    /// binary run side by side).
    pub static SIGNATURE_READS: std::cell::Cell<u64> = const { std::cell::Cell::new(0) };
}

/// `path` without its `.` and `..` segments, as written (no file system read).
fn normalized(path: &Path) -> PathBuf {
    use std::path::Component;
    let mut out = PathBuf::new();
    for part in path.components() {
        match part {
            Component::CurDir => {}
            Component::ParentDir if matches!(out.components().next_back(), Some(Component::Normal(_))) => {
                out.pop();
            }
            other => out.push(other),
        }
    }
    out
}

/// Forgets the imported modules read from `path` (or every one).
pub fn forget(path: Option<&Path>) {
    for cache in [&MODULES, &CYCLES] {
        cache.with(|m| match path {
            Some(path) => m.borrow_mut().retain(|_, sig| sig.files.iter().all(|(p, _)| p != path)),
            None => m.borrow_mut().clear(),
        });
    }
}

/// The signatures of the `.bloom` module at `path`, read once and reused while
/// it and what it imports are unchanged on disk (checked once per compile).
fn signatures(path: &Path, specifier: &str, options: &Options) -> Option<Rc<Signatures>> {
    // One file is one module however it is reached (`a/../b.bloom` is `b.bloom`): read once.
    let normal = normalized(path);
    let path = normal.as_path();
    // Its conditionals read as this build reads them (`#if os(web)`): one entry per build.
    let key = (path.to_path_buf(), specifier.to_string(), crate::conditions::mode());
    let epoch = ts::epoch();
    let cached = MODULES.with(|m| m.borrow().get(&key).cloned());
    if let Some(sig) = cached
        && (sig.checked.get() == epoch
            || sig.files.iter().all(|(p, stamp)| ts::stamp(p).unwrap_or((None, 0)) == *stamp))
    {
        sig.checked.set(epoch);
        return Some(sig);
    }
    if SHELLS.with(std::cell::Cell::get) {
        return shell_signatures(path, specifier, options);
    }
    // An import cycle (two files of a module naming each other's types, `ToneDeltaPair`'s
    // `roleA: ColorRole` in one and `ColorRole` in the other): the module is read again, its
    // own types whole and what it imports as their names only, so each type is the module's own
    // whatever order the files are read in. Never cached: only the read that started the cycle
    // is.
    let cycle = READING.with(|r| r.borrow().contains(path));
    // A read inside a cycle that was read so before, its files unchanged: the stdlib's modules
    // import one another, and each was read again for each module that imported it.
    if cycle
        && let Some(sig) = CYCLES.with(|m| m.borrow().get(&key).cloned())
        && (sig.checked.get() == epoch
            || sig.files.iter().all(|(p, stamp)| ts::stamp(p).unwrap_or((None, 0)) == *stamp))
    {
        sig.checked.set(epoch);
        return Some(sig);
    }
    SIGNATURE_READS.with(|n| n.set(n.get() + 1));
    let source = std::fs::read_to_string(path).ok()?;
    if !cycle {
        READING.with(|r| r.borrow_mut().insert(path.to_path_buf()));
    }
    let _reading = (!cycle).then(|| Reading(path.to_path_buf()));
    let (mut file, _, _) = crate::parser::parse(&source);
    crate::extensions::lower(&mut file);
    let outer_shells = SHELLS.with(|s| s.replace(cycle));
    // Its module imports, as the names its signatures use (`crate::modules`).
    crate::modules::prepare(&mut file, &source, &path.to_string_lossy(), options);
    let mut sub = Checker::new(&source, &path.to_string_lossy(), options);
    sub.declare_signatures(&file, specifier);
    SHELLS.with(|s| s.set(outer_shells));
    // What a plain `import` brings is the file's own (TS's import): an importer of this module
    // sees it only through a `public import` (`export { X } from …`), or where an item of the
    // file declares the name too.
    let declared: HashSet<&str> = file.items.iter().map(|i| i.kind.name().name.as_str()).collect();
    let private_imports: HashSet<String> = file
        .imports
        .iter()
        .filter(|i| !i.public)
        .flat_map(|i| match &i.kind {
            ImportKind::Named(specs) => specs.iter().map(|s| s.local().name.clone()).collect(),
            ImportKind::Namespace(name) => vec![name.name.clone()],
            ImportKind::Module(_) => Vec::new(),
        })
        .filter(|name| !declared.contains(name.as_str()))
        .collect();
    let types = sub
        .type_names
        .iter()
        .filter(|(name, _)| !private_imports.contains(*name))
        .filter_map(|(name, t)| match t {
            TypeName::Def(def) => Some((name.clone(), *def)),
            _ => None,
        })
        .collect();
    let aliases = file
        .items
        .iter()
        .filter(|i| matches!(i.kind, ItemKind::Alias(_)) && i.visibility.exported(options.modules))
        .filter_map(|i| match sub.type_names.get(&i.kind.name().name) {
            Some(TypeName::Alias(ty, n)) => Some((i.kind.name().name.clone(), (sub.zonk(ty), *n))),
            _ => None,
        })
        .collect();
    let values = sub.scopes[0]
        .iter()
        .filter(|(name, _)| !private_imports.contains(*name))
        .map(|(name, id)| {
            let local = &sub.out.locals[*id];
            (name.clone(), (sub.zonk(&local.ty), local.kind.clone()))
        })
        .collect();
    let own_model_fns = sub.model_reading_fns(&file);
    sub.out.model_fns.extend(own_model_fns);
    let model_fns =
        sub.out.model_fns.iter().filter(|name| !private_imports.contains(*name)).cloned().collect();
    let live_fns = sub.scopes[0]
        .iter()
        .filter(|(name, id)| !private_imports.contains(*name) && sub.out.live_view_fns.contains(*id))
        .map(|(name, _)| name.clone())
        .collect();
    let key_values = sub.scopes[0]
        .iter()
        .filter_map(|(name, id)| sub.key_values.get(id).map(|ty| (name.clone(), sub.zonk(ty))))
        .collect();
    let mut files = sorted_files(std::mem::take(&mut sub.out.dependencies));
    files.push(path.to_path_buf());
    let files = files.into_iter().map(|p| {
        let stamp = ts::stamp(&p).unwrap_or((None, 0));
        (p, stamp)
    });
    let sig = Rc::new(Signatures {
        defs: sub.out.defs.iter().map(|d| Def { kind: zonk_kind(&sub, &d.kind), ..d.clone() }).collect(),
        types,
        aliases,
        named_aliases: sub.out.foreign_aliases.values().cloned().collect(),
        values,
        live_fns,
        model_fns,
        key_values,
        handles: sub.out.view_handles.iter().map(|(name, ty)| (name.clone(), sub.zonk(ty))).collect(),
        transparent: std::mem::take(&mut sub.out.transparent),
        comparable: std::mem::take(&mut sub.comparable),
        modifiers: std::mem::take(&mut sub.modifier_decls),
        screens: std::mem::take(&mut sub.out.imported_screens),
        available: std::mem::take(&mut sub.available),
        files: files.collect(),
        checked: std::cell::Cell::new(epoch),
    });
    if cycle {
        CYCLES.with(|m| m.borrow_mut().insert(key.clone(), sig.clone()));
    }
    if !cycle {
        MODULES.with(|m| m.borrow_mut().insert(key, sig.clone()));
    }
    Some(sig)
}

/// A module's exported types by name alone (their kind and type parameters, no fields, cases
/// or values): what a module read inside an import cycle sees of what it imports. A type is
/// the same declaration as the whole one by its name ([`Checker::same_declaration`]).
fn shell_signatures(path: &Path, specifier: &str, options: &Options) -> Option<Rc<Signatures>> {
    let source = std::fs::read_to_string(path).ok()?;
    let (mut file, _, _) = crate::parser::parse(&source);
    crate::extensions::lower(&mut file);
    let mut defs = Vec::new();
    let mut types = HashMap::default();
    let mut transparent = HashSet::default();
    for item in &file.items {
        if !item.visibility.exported(options.modules) {
            continue;
        }
        let (name, generics, kind) = match &item.kind {
            ItemKind::Struct(s) => (&s.name, &s.generics, DefKind::Struct(Vec::new())),
            ItemKind::Enum(e) => (&e.name, &e.generics, DefKind::Enum(Vec::new())),
            ItemKind::Class(c) => (&c.name, &c.generics, DefKind::Struct(Vec::new())),
            ItemKind::Protocol(p) => (&p.name, &Vec::new(), DefKind::Protocol(Vec::new())),
            _ => continue,
        };
        if is_transparent(item) {
            transparent.insert(defs.len());
        }
        types.insert(name.name.clone(), defs.len());
        defs.push(Def {
            name: name.name.clone(),
            generics: generics.iter().map(|g| g.name.clone()).collect(),
            kind,
            origin: Origin::Bloom { specifier: specifier.to_string() },
            class: match &item.kind {
                ItemKind::Class(c) => Some(ClassDef {
                    observable: c.observable,
                    actor: c.actor,
                    js_class: item.modifiers.attrs.iter().any(|a| a.name.name == "jsClass"),
                    main_actor: item.modifiers.attrs.iter().any(|a| a.name.name == "MainActor"),
                    ..ClassDef::default()
                }),
                _ => None,
            },
            tagged: None,
            own_init: own_init(item),
            hashable: false,
            error: false,
            js_tag: None,
        });
    }
    Some(Rc::new(Signatures {
        defs,
        types,
        aliases: HashMap::default(),
        named_aliases: HashSet::default(),
        values: HashMap::default(),
        live_fns: HashSet::default(),
        model_fns: HashSet::default(),
        key_values: HashMap::default(),
        handles: HashMap::default(),
        transparent,
        comparable: HashSet::default(),
        modifiers: HashMap::default(),
        screens: HashSet::default(),
        available: HashMap::default(),
        files: vec![(path.to_path_buf(), ts::stamp(path).unwrap_or((None, 0)))],
        checked: std::cell::Cell::new(ts::epoch()),
    }))
}

/// What other files see of the `.bloom` file `file` (at `path`, its module imports
/// prepared): the types and signatures [`signatures`] reads for an import, as text,
/// one declaration per line, sorted. Each line starts with who sees it: `public`
/// (the modules that import its module; every importer outside a package) or
/// `internal` (the other files of its module). Bodies, comments and private items
/// are not in it, except a private type a visible signature names, so a build keys
/// a file's importers on the lines they see.
pub fn interface(file: &File, source: &str, path: &Path, options: &Options) -> String {
    let mut sub = Checker::new(source, &path.to_string_lossy(), options);
    sub.declare_signatures(file, "");
    // Who sees a name: 2 other modules, 1 its module, 0 its file only.
    let mut items: std::collections::BTreeMap<&str, u8> = Default::default();
    for item in &file.items {
        let seen = match item.visibility {
            v if !v.exported(options.modules) => 0,
            Visibility::Internal => 1,
            _ => 2,
        };
        let entry = items.entry(item.kind.name().name.as_str()).or_default();
        *entry = (*entry).max(seen);
    }
    let defs: Vec<Def> =
        sub.out.defs.iter().map(|d| Def { kind: zonk_kind(&sub, &d.kind), ..d.clone() }).collect();
    let field_types = |kind: &DefKind| -> Vec<Ty> {
        match kind {
            DefKind::Struct(fields) => fields.iter().map(|f| f.ty.clone()).collect(),
            DefKind::Enum(variants) => {
                variants.iter().flat_map(|v| v.payload.iter().map(|(_, t)| t.clone())).collect()
            }
            DefKind::Protocol(requirements) => requirements.iter().map(|r| r.ty.clone()).collect(),
        }
    };
    // A type is seen as widely as the widest visible declaration that names it.
    let mut seen = vec![0u8; defs.len()];
    let mut work: Vec<(Ty, u8)> = Vec::new();
    for (&name, &level) in &items {
        if level == 0 {
            continue;
        }
        if let Some(TypeName::Def(def)) = sub.type_names.get(name) {
            work.push((Ty::Adt(*def, Vec::new()), level));
        }
        if let Some(id) = sub.scopes[0].get(name) {
            work.push((sub.zonk(&sub.out.locals[*id].ty), level));
        }
    }
    while let Some((ty, level)) = work.pop() {
        map_ty(&ty, &mut |t| {
            if let Ty::Adt(def, _) | Ty::Any(def) = t
                && seen[*def] < level
            {
                seen[*def] = level;
                work.extend(field_types(&defs[*def].kind).into_iter().map(|t| (t, level)));
            }
            None
        });
    }
    // Types by name, not by number, so a new private type leaves the others' lines alone.
    let keys: Vec<String> = defs
        .iter()
        .map(|d| match &d.origin {
            Origin::Bloom { specifier } if specifier.is_empty() => d.name.clone(),
            origin => format!("{}@{origin:?}", d.name),
        })
        .collect();
    fn named(ty: &Ty, keys: &[String]) -> Ty {
        map_ty(ty, &mut |t| match t {
            Ty::Adt(def, args) => {
                let args: Vec<Ty> = args.iter().map(|a| named(a, keys)).collect();
                Some(Ty::Foreign(format!("{}{args:?}", keys[*def]).into()))
            }
            Ty::Any(def) => Some(Ty::Foreign(format!("any {}", keys[*def]).into())),
            _ => None,
        })
    }
    let who = |level: u8| if level == 2 { "public" } else { "internal" };
    let mut lines = Vec::new();
    for (&name, &level) in &items {
        if level == 0 {
            continue;
        }
        let mut line = format!("{} {name}", who(level));
        if let Some(TypeName::Def(def)) = sub.type_names.get(name) {
            let transparent = if sub.out.transparent.contains(def) { "@Transparent " } else { "" };
            line.push_str(&format!(" {transparent}type {}", keys[*def]));
            // An enum's synthesized `Comparable`: a sibling's `sorted()` of it checks by it.
            if sub.comparable.contains(def) {
                line.push_str(": Comparable");
            }
            // Declared `Error`: what an `Error` parameter takes of it (`coerce`), so a caller is
            // checked again when the conformance goes (Devin on #1159).
            if defs[*def].error {
                line.push_str(": Error");
            }
        }
        if let Some(id) = sub.scopes[0].get(name) {
            let local = &sub.out.locals[*id];
            line.push_str(&format!(" value {:?} {:?}", named(&sub.zonk(&local.ty), &keys), local.kind));
        }
        lines.push(line);
    }
    for (def, d) in defs.iter().enumerate() {
        if seen[def] == 0 {
            continue;
        }
        let kind = match &d.kind {
            DefKind::Struct(fields) => DefKind::Struct(
                fields.iter().map(|f| FieldDef { ty: named(&f.ty, &keys), ..f.clone() }).collect(),
            ),
            DefKind::Enum(variants) => DefKind::Enum(
                variants
                    .iter()
                    .map(|v| VariantDef {
                        payload: v.payload.iter().map(|(n, t)| (n.clone(), named(t, &keys))).collect(),
                        ..v.clone()
                    })
                    .collect(),
            ),
            DefKind::Protocol(requirements) => DefKind::Protocol(
                requirements
                    .iter()
                    .map(|r| RequirementDef { ty: named(&r.ty, &keys), ..r.clone() })
                    .collect(),
            ),
        };
        lines.push(format!("{} def {} {:?} {kind:?}", who(seen[def]), keys[def], d.generics));
    }
    lines.sort();
    let mut text = lines.join("\n");
    text.push('\n');
    text
}

fn zonk_kind(checker: &Checker, kind: &DefKind) -> DefKind {
    match kind {
        DefKind::Struct(fields) => DefKind::Struct(
            fields.iter().map(|f| FieldDef { ty: checker.zonk(&f.ty), ..f.clone() }).collect(),
        ),
        DefKind::Enum(variants) => DefKind::Enum(
            variants
                .iter()
                .map(|v| VariantDef {
                    payload: v.payload.iter().map(|(n, t)| (n.clone(), checker.zonk(t))).collect(),
                    ..v.clone()
                })
                .collect(),
        ),
        DefKind::Protocol(requirements) => DefKind::Protocol(
            requirements.iter().map(|r| RequirementDef { ty: checker.zonk(&r.ty), ..r.clone() }).collect(),
        ),
    }
}

/// Whether a def has no fields, cases or requirements (as an import cycle's shell has).
fn empty_kind(kind: &DefKind) -> bool {
    match kind {
        DefKind::Struct(fields) => fields.is_empty(),
        DefKind::Enum(variants) => variants.is_empty(),
        DefKind::Protocol(requirements) => requirements.is_empty(),
    }
}

/// `ty` with every struct and enum renumbered by `map` (an imported module's numbering to this
/// one's).
fn remap(ty: &Ty, map: &[DefId]) -> Ty {
    map_ty(ty, &mut |t| match t {
        Ty::Adt(def, args) => Some(Ty::Adt(map[*def], args.iter().map(|a| remap(a, map)).collect())),
        Ty::Any(def) => Some(Ty::Any(map[*def])),
        _ => None,
    })
}

fn remap_def(def: &Def, map: &[DefId]) -> Def {
    let kind = match &def.kind {
        DefKind::Struct(fields) => {
            DefKind::Struct(fields.iter().map(|f| FieldDef { ty: remap(&f.ty, map), ..f.clone() }).collect())
        }
        DefKind::Enum(variants) => DefKind::Enum(
            variants
                .iter()
                .map(|v| VariantDef {
                    payload: v.payload.iter().map(|(n, t)| (n.clone(), remap(t, map))).collect(),
                    ..v.clone()
                })
                .collect(),
        ),
        DefKind::Protocol(requirements) => DefKind::Protocol(
            requirements.iter().map(|r| RequirementDef { ty: remap(&r.ty, map), ..r.clone() }).collect(),
        ),
    };
    let tagged = def.tagged.as_ref().map(|t| {
        Rc::new(Tagged {
            tag: t.tag.clone(),
            members: t.members.iter().map(|(v, ty)| (v.clone(), remap(ty, map))).collect(),
        })
    });
    Def { kind, tagged, ..def.clone() }
}

/// Whether a `struct X: ViewModifier` keeps state, so it is called once per render at the top of
/// the view applying it: a member other than a `func` (`@State`, `@Environment`, a `let`, which
/// may call a hook, an effect), or a `.task`/`.onChange` on its body.
pub fn modifier_keeps_state(v: &ViewDecl) -> bool {
    if v.members.iter().any(|m| !matches!(m, Member::Fn(_))) {
        return true;
    }
    let mut effects = false;
    for stmt in &v.body.stmts {
        crate::analysis::walk_stmt(stmt, &mut |node| {
            if let crate::analysis::Node::Expr(e) = node
                && let ExprKind::Call(call) = &e.kind
                && let ExprKind::Field(_, name) = &call.callee.kind
                && matches!(name.name.as_str(), "task" | "onChange")
            {
                effects = true;
            }
        });
    }
    effects
}

/// `let Alias = SomeView` where `SomeView` is a view this file declares: that view.
fn view_alias<'f>(file: &'f File, value: &Expr) -> Option<&'f ViewDecl> {
    let ExprKind::Name(name) = &value.kind else { return None };
    file.items.iter().find_map(|item| match &item.kind {
        ItemKind::View(v) if v.name.name == *name && (v.kind == ViewKind::View || v.kind.is_menu()) => {
            Some(v)
        }
        _ => None,
    })
}

/// The standard library's lenient reads of a `JSONValue` (`JSON.bloom`'s extension).
const JSON_READS: [&str; 6] = ["string", "number", "int", "bool", "array", "object"];

/// A `JSONValue` (`Foreign<"unknown">`, TS's `unknown`).
fn is_json(text: &str) -> bool {
    text == "unknown"
}

/// `@Transparent struct X { let field: T }`: a struct emitted as its one stored field.
/// An enum `@discriminator("type")` makes flat (`Checked::flat_enums`).
fn is_discriminated(item: &Item) -> bool {
    matches!(item.kind, ItemKind::Enum(_))
        && item.modifiers.attrs.iter().any(|a| a.name.name == "discriminator")
}

/// `name` with its first letter upper-cased (`image` → `Image`).
fn upper_first(name: &str) -> String {
    let mut chars = name.chars();
    chars.next().map(|c| c.to_uppercase().chain(chars).collect()).unwrap_or_default()
}

fn is_transparent(item: &Item) -> bool {
    matches!(item.kind, ItemKind::Struct(_))
        && item.modifiers.attrs.iter().any(|a| a.name.name == "Transparent")
}

/// How `==` compares values of a type (spec 4.3).
#[derive(Debug, PartialEq)]
pub enum Equality {
    /// `===`: numbers, strings, `Bool`, fieldless enums, key paths, a TS value.
    Identity,
    /// Field by field (structs, tuples, payload enums, lists, maps, `Result`).
    Structural,
    /// Not comparable: the part that has no equality.
    None(Ty),
}

pub fn equality(defs: &[Def], ty: &Ty) -> Equality {
    let mut seen = Vec::new();
    equality_in(defs, ty, &mut seen)
}

fn equality_in(defs: &[Def], ty: &Ty, seen: &mut Vec<DefId>) -> Equality {
    let all = |tys: &mut dyn Iterator<Item = Ty>, seen: &mut Vec<DefId>| -> Equality {
        for t in tys {
            if let Equality::None(part) = equality_in(defs, &t, seen) {
                return Equality::None(part);
            }
        }
        Equality::Structural
    };
    match ty {
        Ty::Int
        | Ty::Float
        | Ty::Bool
        | Ty::Str
        | Ty::Unit
        | Ty::Strings(_)
        | Ty::KeyPath(..)
        | Ty::JsError
        | Ty::Foreign(_)
        | Ty::Never
        | Ty::Var(_)
        | Ty::Unknown => Equality::Identity,
        Ty::Option(inner) => match equality_in(defs, inner, seen) {
            Equality::Identity => Equality::Identity,
            other => other,
        },
        // Two `Date`s are equal at the same instant (a JS `Date` is an object).
        Ty::Date => Equality::Structural,
        // A class is compared by identity, as Swift's `===`; an existential has no `==`.
        Ty::Adt(def, _) if defs[*def].class.is_some() => Equality::Identity,
        Ty::Any(_) => Equality::None(ty.clone()),
        Ty::Adt(def, args) => {
            if defs[*def].is_fieldless() {
                return Equality::Identity;
            }
            if seen.contains(def) {
                return Equality::Structural;
            }
            seen.push(*def);
            let parts: Vec<Ty> = match &defs[*def].kind {
                DefKind::Struct(fields) => fields.iter().map(|f| substitute(&f.ty, args)).collect(),
                DefKind::Enum(variants) => {
                    variants.iter().flat_map(|v| v.payload.iter().map(|(_, t)| substitute(t, args))).collect()
                }
                DefKind::Protocol(_) => Vec::new(),
            };
            let out = all(&mut parts.into_iter(), seen);
            seen.pop();
            out
        }
        Ty::Partial(inner) => equality_in(defs, inner, seen),
        Ty::Tuple(items, _) => all(&mut items.iter().cloned(), seen),
        Ty::List(t) | Ty::Map(t) | Ty::Range(t, _) => all(&mut std::iter::once((**t).clone()), seen),
        Ty::Dict(k, v) => all(&mut [(**k).clone(), (**v).clone()].into_iter(), seen),
        Ty::Result(a, b) => all(&mut [(**a).clone(), (**b).clone()].into_iter(), seen),
        Ty::Fn(_)
        | Ty::View(_)
        | Ty::Binding(_)
        | Ty::Async(_)
        | Ty::Promise(_)
        | Ty::Param(..)
        | Ty::JsMap(..)
        | Ty::Set(_) => Equality::None(ty.clone()),
    }
}

/// Whether `expr` reads the name `name` (a state's own value, for a functional update).
pub fn reads_name(expr: &Expr, name: &str) -> bool {
    let mut found = false;
    walk_names(expr, &mut |n, _| {
        if n == name {
            found = true;
        }
    });
    found
}

/// JS's built-in classes, which only `new` makes (`Map(pairs)` without it throws): calling one
/// from "js" constructs it. The functions that convert when called (`String`, `Number`, `Array`,
/// `Object`, `Boolean`, `Symbol`, `BigInt`) are not among them.
const JS_CLASSES: &[&str] = &[
    "AbortController",
    "AggregateError",
    "ArrayBuffer",
    "Audio",
    "BigInt64Array",
    "BigUint64Array",
    "Blob",
    "BroadcastChannel",
    "CustomEvent",
    "DOMParser",
    "DataView",
    "Date",
    "Error",
    "Event",
    "EventTarget",
    "File",
    "FileReader",
    "FinalizationRegistry",
    "Float32Array",
    "Float64Array",
    "FormData",
    "Headers",
    "Image",
    "Int16Array",
    "Int32Array",
    "Int8Array",
    "IntersectionObserver",
    "Map",
    "MessageChannel",
    "MutationObserver",
    "Promise",
    "Proxy",
    "RangeError",
    "ReadableStream",
    "ReferenceError",
    "RegExp",
    "Request",
    "ResizeObserver",
    "Response",
    "Set",
    "SharedArrayBuffer",
    "SyntaxError",
    "TextDecoder",
    "TextEncoder",
    "TypeError",
    "URIError",
    "URL",
    "URLSearchParams",
    "Uint16Array",
    "Uint32Array",
    "Uint8Array",
    "Uint8ClampedArray",
    "WeakMap",
    "WeakRef",
    "WeakSet",
    "WebSocket",
    "Worker",
    "XMLHttpRequest",
];

/// Every name `expr` reads, with its expression id (closures included).
pub fn walk_names(expr: &Expr, f: &mut dyn FnMut(&str, ExprId)) {
    match &expr.kind {
        ExprKind::Name(name) => f(name, expr.id),
        ExprKind::Binding(path) => f(&path[0].name, expr.id),
        ExprKind::Str { parts, .. } => {
            for part in parts {
                if let StrPart::Interp(inner) = part {
                    walk_names(inner, f);
                }
            }
        }
        ExprKind::Paren(e)
        | ExprKind::Spread(e)
        | ExprKind::Is(e, _)
        | ExprKind::CastAs(e, ..)
        | ExprKind::Unary(_, e)
        | ExprKind::Await(e)
        | ExprKind::Try(e)
        | ExprKind::Force(e)
        | ExprKind::InOut(e)
        | ExprKind::Throwing(_, e)
        | ExprKind::Field(e, _)
        | ExprKind::OptField(e, _) => walk_names(e, f),
        ExprKind::Tuple(items, _) | ExprKind::List(items) => items.iter().for_each(|e| walk_names(e, f)),
        ExprKind::Record(entries) => entries.iter().for_each(|e| walk_names(e.value(), f)),
        ExprKind::Map(entries) => entries.iter().for_each(|(k, v)| {
            walk_names(k, f);
            walk_names(v, f);
        }),
        ExprKind::PartialRange { lo, hi, .. } => {
            [lo, hi].into_iter().flatten().for_each(|e| walk_names(e, f))
        }
        ExprKind::Binary(_, a, b)
        | ExprKind::Index(a, b)
        | ExprKind::OptIndex(a, b)
        | ExprKind::KeyPathIndex(a, b) => {
            walk_names(a, f);
            walk_names(b, f);
        }
        ExprKind::Ternary(a, b, c) => {
            walk_names(a, f);
            walk_names(b, f);
            walk_names(c, f);
        }
        ExprKind::Call(call) => {
            walk_names(&call.callee, f);
            call.args.iter().for_each(|a| walk_names(&a.value, f));
            if let Some(c) = &call.trailing {
                walk_stmts(&c.body, f);
            }
        }
        ExprKind::Closure(c) => walk_stmts(&c.body, f),
        ExprKind::Task(block) => walk_stmts(&block.stmts, f),
        ExprKind::If(i) => walk_if(i, f),
        ExprKind::Match(m) => {
            walk_names(&m.scrutinee, f);
            for arm in &m.arms {
                walk_pattern(&arm.pattern, f);
                if let Some(g) = &arm.guard {
                    walk_names(g, f);
                }
                match &arm.body {
                    ArmBody::Expr(e) => walk_names(e, f),
                    ArmBody::Block(b) => walk_stmts(&b.stmts, f),
                }
            }
        }
        ExprKind::Int(_)
        | ExprKind::Unit
        | ExprKind::Float(_)
        | ExprKind::Bool(_)
        | ExprKind::None
        | ExprKind::ImplicitMember(_)
        | ExprKind::TypeApply { .. }
        | ExprKind::KeyPath { .. }
        | ExprKind::Error => {}
    }
}

fn walk_pattern(pattern: &Pattern, f: &mut dyn FnMut(&str, ExprId)) {
    match &pattern.kind {
        PatternKind::Literal(e) => walk_names(e, f),
        PatternKind::Case { args: Some(args), .. } | PatternKind::Tuple(args) | PatternKind::Or(args) => {
            args.iter().for_each(|p| walk_pattern(p, f))
        }
        PatternKind::Record(fields) => {
            fields.iter().filter_map(|(_, p)| p.as_ref()).for_each(|p| walk_pattern(p, f))
        }
        _ => {}
    }
}

fn walk_if(i: &IfExpr, f: &mut dyn FnMut(&str, ExprId)) {
    for clause in i.cond.clauses() {
        match clause {
            Cond::Expr(e) => walk_names(e, f),
            Cond::Let(p, e) | Cond::Case(p, e) => {
                walk_pattern(p, f);
                walk_names(e, f);
            }
            Cond::List(_) => {}
        }
    }
    walk_stmts(&i.then.stmts, f);
    match i.otherwise.as_deref() {
        Some(Else::If(e)) => walk_names(e, f),
        Some(Else::Block(b)) => walk_stmts(&b.stmts, f),
        None => {}
    }
}

pub fn walk_stmts(stmts: &[Stmt], f: &mut dyn FnMut(&str, ExprId)) {
    for stmt in stmts {
        match &stmt.kind {
            StmtKind::Let(l) => walk_names(&l.value, f),
            StmtKind::Deferred(_) => {}
            StmtKind::Var(v) => walk_names(&v.value, f),
            StmtKind::Assign(a) => {
                walk_names(&a.target, f);
                walk_names(&a.value, f);
            }
            StmtKind::Return(Some(e)) | StmtKind::Expr(e) => walk_names(e, f),
            StmtKind::Return(None) => {}
            StmtKind::Break(_) | StmtKind::Continue(_) | StmtKind::Fallthrough => {}
            StmtKind::Func(func) => walk_stmts(&func.body.stmts, f),
            StmtKind::Defer(block) => walk_stmts(&block.stmts, f),
            StmtKind::While(w) => {
                w.cond.exprs().for_each(|e| walk_names(e, f));
                walk_stmts(&w.body.stmts, f);
            }
            StmtKind::Guard(g) => {
                for clause in g.cond.clauses() {
                    match clause {
                        Cond::Expr(e) | Cond::Let(_, e) | Cond::Case(_, e) => walk_names(e, f),
                        Cond::List(_) => {}
                    }
                }
                walk_stmts(&g.otherwise.stmts, f);
            }
            StmtKind::Throw(e) => walk_names(e, f),
            StmtKind::Do(d) => {
                walk_stmts(&d.body.stmts, f);
                d.catches.iter().for_each(|c| walk_stmts(&c.body.stmts, f));
            }
            StmtKind::For(fs) => {
                walk_names(&fs.iter, f);
                walk_stmts(&fs.body.stmts, f);
            }
        }
    }
}

/// Whether a TS type is a React element (`ReactNode`, `ReactElement`, `JSX.Element`), which a
/// Bloom view crosses into as `toElement(view)`.
pub(crate) fn is_element(ty: &Ty) -> bool {
    match ty {
        Ty::Foreign(text) => text.starts_with("import(\"react\")."),
        Ty::Option(inner) => is_element(inner),
        _ => false,
    }
}

/// An enum's `@jsTag("type")` (or `@discriminator("type")`): the field its TS discriminated union
/// is tagged by (else `kind`).
fn js_tag_of(item: &Item) -> Option<Rc<str>> {
    let attr =
        item.modifiers.attrs.iter().find(|a| matches!(a.name.name.as_str(), "jsTag" | "discriminator"))?;
    match &attr.args.first()?.value.kind {
        ExprKind::Str { parts, .. } if parts.iter().all(|p| matches!(p, StrPart::Text(_))) => {
            Some(plain_text(parts).into())
        }
        _ => None,
    }
}

/// Whether a TS type's text is an icon component's (`Glyph`, `IconComponent`): what `.name` of
/// Bloom's icon set fills.
pub(crate) fn is_glyph_type(text: &str) -> bool {
    text.ends_with("IconComponent")
}

/// The member a value is called by (Swift's): `f(x)` of a value `f` whose type declares it.
pub(crate) const CALL_AS_FUNCTION: &str = "callAsFunction";

/// The id of `callable_call`'s callee: a call already written as its `callAsFunction`'s.
pub(crate) const CALLABLE_CALLEE: ExprId = ExprId(u32::MAX - 3);

/// `f(a, b)` of a value whose type has a `callAsFunction`, as the call of that member it is
/// (`T$callAsFunction(f, a, b)`): the same arguments and trailing closure.
pub(crate) fn callable_call(call: &Call) -> Call {
    let member = Ident { name: CALL_AS_FUNCTION.into(), span: call.callee.span };
    let callee = Expr {
        id: CALLABLE_CALLEE,
        kind: ExprKind::Field(call.callee.clone(), member),
        span: call.callee.span,
    };
    Call { callee: Box::new(callee), ..call.clone() }
}

/// `x[a, b]` as the call of `x`'s `subscript` it is (`T$subscript(x, a, b)`): its arguments are
/// the index's items (the parser reads `[a, b]` as a tuple of them), each by position.
pub(crate) fn subscript_call(object: &Expr, index: &Expr) -> Call {
    let items = match &index.kind {
        ExprKind::Tuple(items, _) => items.clone(),
        _ => vec![index.clone()],
    };
    let member = Ident { name: "subscript".into(), span: index.span };
    let callee = Expr {
        id: ExprId(u32::MAX - 2),
        kind: ExprKind::Field(Box::new(object.clone()), member),
        span: object.span.to(index.span),
    };
    Call {
        callee: Box::new(callee),
        args: items
            .into_iter()
            .map(|value| Arg { label: None, spread: false, span: value.span, value })
            .collect(),
        parens: true,
        trailing: None,
        optional: false,
    }
}

/// Whether `expr` is an optional chain (`selected?.label`, `user?.name.count`, `f?()`), which
/// gives `none` when what it reads through is.
/// `{}`: an empty record where a struct is expected (else a closure of nothing).
fn is_empty_braces(expr: &Expr) -> bool {
    matches!(&expr.kind, ExprKind::Closure(c) if c.params.is_empty() && c.body.is_empty())
}

fn optional_chain(expr: &Expr) -> bool {
    match &expr.kind {
        ExprKind::OptField(..) | ExprKind::OptIndex(..) => true,
        ExprKind::Paren(inner) | ExprKind::Field(inner, _) | ExprKind::Index(inner, _) => {
            optional_chain(inner)
        }
        ExprKind::Call(call) => call.optional || optional_chain(&call.callee),
        _ => false,
    }
}

/// Whether a conditional chain gives `none` in one of its branches (`d ? y : none`).
/// The calls `expr` gives, through parentheses, branches and `??`: their expected type is
/// inferred from a sibling.
fn inferred_calls(expr: &Expr, out: &mut HashSet<ExprId>) {
    match &expr.kind {
        ExprKind::Call(_) => {
            out.insert(expr.id);
        }
        ExprKind::Paren(inner) | ExprKind::Await(inner) | ExprKind::Try(inner) | ExprKind::Force(inner) => {
            inferred_calls(inner, out);
        }
        ExprKind::Ternary(_, then, otherwise) | ExprKind::Binary(BinaryOp::Default, then, otherwise) => {
            inferred_calls(then, out);
            inferred_calls(otherwise, out);
        }
        _ => {}
    }
}

/// The record literals a closure's body gives: its tail (when `tail`) and its `return`s, through
/// parentheses, branches, `??` and list literals, not inside a nested closure.
fn closure_results(stmts: &[Stmt], tail: bool, out: &mut HashSet<ExprId>) {
    fn given(expr: &Expr, out: &mut HashSet<ExprId>) {
        match &expr.kind {
            ExprKind::Record(_) => {
                out.insert(expr.id);
            }
            ExprKind::Paren(inner) => given(inner, out),
            ExprKind::Ternary(_, then, otherwise) | ExprKind::Binary(BinaryOp::Default, then, otherwise) => {
                given(then, out);
                given(otherwise, out);
            }
            ExprKind::List(items) => items.iter().for_each(|item| given(item, out)),
            ExprKind::If(i) => {
                closure_results(&i.then.stmts, true, out);
                match i.otherwise.as_deref() {
                    Some(Else::If(e)) => given(e, out),
                    Some(Else::Block(b)) => closure_results(&b.stmts, true, out),
                    None => {}
                }
            }
            ExprKind::Match(m) => m.arms.iter().for_each(|arm| match &arm.body {
                ArmBody::Expr(e) => given(e, out),
                ArmBody::Block(b) => closure_results(&b.stmts, true, out),
            }),
            _ => {}
        }
    }
    /// The `return`s inside a statement-level `if` or `switch`.
    fn returns(expr: &Expr, out: &mut HashSet<ExprId>) {
        match &expr.kind {
            ExprKind::If(i) => {
                closure_results(&i.then.stmts, false, out);
                match i.otherwise.as_deref() {
                    Some(Else::If(e)) => returns(e, out),
                    Some(Else::Block(b)) => closure_results(&b.stmts, false, out),
                    None => {}
                }
            }
            ExprKind::Match(m) => m.arms.iter().for_each(|arm| {
                if let ArmBody::Block(b) = &arm.body {
                    closure_results(&b.stmts, false, out);
                }
            }),
            _ => {}
        }
    }
    for (index, stmt) in stmts.iter().enumerate() {
        match &stmt.kind {
            StmtKind::Return(Some(e)) => given(e, out),
            StmtKind::Expr(e) if tail && index + 1 == stmts.len() => given(e, out),
            StmtKind::Expr(e) => returns(e, out),
            StmtKind::While(w) => closure_results(&w.body.stmts, false, out),
            StmtKind::For(f) => closure_results(&f.body.stmts, false, out),
            StmtKind::Guard(g) => closure_results(&g.otherwise.stmts, false, out),
            StmtKind::Do(d) => {
                closure_results(&d.body.stmts, false, out);
                d.catches.iter().for_each(|c| closure_results(&c.body.stmts, false, out));
            }
            _ => {}
        }
    }
}

/// The implicit member a chain of member reads and calls starts from (`.dateTime` of
/// `.dateTime.month(.abbreviated).day()`), if it starts from one.
fn implicit_root(expr: &Expr) -> Option<&Expr> {
    let mut at = expr;
    loop {
        at = match &at.kind {
            ExprKind::Call(call) => match &call.callee.kind {
                ExprKind::Field(object, _) => object,
                // `.linear(duration: 300).delay(80)`: a chain from a static call.
                ExprKind::ImplicitMember(_) if !std::ptr::eq(at, expr) => return Some(at),
                _ => return None,
            },
            ExprKind::Field(object, _) => object,
            ExprKind::ImplicitMember(_) if !std::ptr::eq(at, expr) => return Some(at),
            _ => return None,
        };
    }
}

/// A literal Swift types from its context: a list, a record, or a ternary or parentheses of them.
fn literal_shaped(expr: &Expr) -> bool {
    match &expr.kind {
        ExprKind::List(_) | ExprKind::Record(_) => true,
        ExprKind::Paren(inner) => literal_shaped(inner),
        ExprKind::Ternary(_, then, otherwise) => literal_shaped(then) || literal_shaped(otherwise),
        _ => false,
    }
}

fn ends_in_none(expr: &Expr) -> bool {
    match &expr.kind {
        ExprKind::None => true,
        ExprKind::Paren(inner) => ends_in_none(inner),
        ExprKind::Ternary(_, then, otherwise) => ends_in_none(then) || ends_in_none(otherwise),
        _ => false,
    }
}

/// A member of a TS union written as text (`number | '100%' | null`).
enum UnionMember {
    /// A string literal.
    Literal(String),
    /// `number`, `string` or `boolean`, as Bloom reads it.
    Plain(Ty),
    /// `null` or `undefined`.
    Absent,
}

/// The members of a TS union of literals and plain types, or `None` for any other TS type.
fn ts_union_members(text: &str) -> Option<Vec<UnionMember>> {
    let parts: Vec<&str> = text.split('|').map(str::trim).collect();
    if parts.len() < 2 {
        return None;
    }
    parts
        .into_iter()
        .map(|part| {
            let quoted = |q: char| part.len() >= 2 && part.starts_with(q) && part.ends_with(q);
            Some(match part {
                "number" => UnionMember::Plain(Ty::Float),
                "string" => UnionMember::Plain(Ty::Str),
                "boolean" => UnionMember::Plain(Ty::Bool),
                "null" | "undefined" => UnionMember::Absent,
                _ if quoted('\'') || quoted('"') => UnionMember::Literal(part[1..part.len() - 1].to_string()),
                _ => return None,
            })
        })
        .collect()
}

/// React's rule for a hook's name, which the language keeps (`useKeyedQuery`, what `@Query(key:)` lowers onto): `use` and a capital.
pub fn is_hook_name(name: &str) -> bool {
    name.strip_prefix("use").and_then(|rest| rest.chars().next()).is_some_and(|c| c.is_ascii_uppercase())
}

/// A string literal's text (no interpolation).
/// A string literal without interpolation, as its one-value literal type.
fn string_literal(expr: &Expr) -> Option<Ty> {
    let ExprKind::Str { parts, .. } = &expr.kind else { return None };
    if !parts.iter().all(|p| matches!(p, StrPart::Text(_))) {
        return None;
    }
    let value = plain_text(parts);
    Some(Ty::Strings(Rc::new(StrSet { name: format!("{value:?}"), values: vec![value], token: false })))
}

pub fn plain_text(parts: &[StrPart]) -> String {
    parts
        .iter()
        .map(|part| match part {
            StrPart::Text(text) => text.as_str(),
            StrPart::Interp(_) => "",
        })
        .collect()
}

/// A `Bool`, `String` (no interpolation) or number literal, negated or not: what fixes a struct's
/// `let` (`FieldDef::fixed`).
pub(crate) fn is_fixed_literal(expr: &Expr) -> bool {
    match &expr.kind {
        ExprKind::Int(_) | ExprKind::Float(_) | ExprKind::Bool(_) => true,
        ExprKind::Str { parts, .. } => parts.iter().all(|p| matches!(p, StrPart::Text(_))),
        ExprKind::Unary(UnaryOp::Neg, inner) => matches!(inner.kind, ExprKind::Int(_) | ExprKind::Float(_)),
        _ => false,
    }
}

/// A literal default as TS text, for a struct imported from another module.
/// A field default another file can write as it is where it builds the struct (`FieldDefault::Literal`): a literal whose text is
/// its value whatever the field's type. An empty `[]` or `[:]` for a `Set` or a dictionary is not: it is a `new Set(…)` or a map
/// class built with the field's type, which only the struct's own file writes (its exported default function), so another
/// module's construction got a bare array for a `Set<String>` field (`hidden.has is not a function`).
pub(crate) fn default_literal_text(expr: &Expr, ty: &Ty) -> Option<String> {
    let mut held = ty;
    while let Ty::Option(inner) = held {
        held = inner;
    }
    if matches!(held, Ty::Set(_) | Ty::Dict(..) | Ty::JsMap(..))
        && matches!(expr.kind, ExprKind::List(_) | ExprKind::Map(_))
    {
        return None;
    }
    literal_text(expr)
}

pub(crate) fn literal_text(expr: &Expr) -> Option<String> {
    Some(match &expr.kind {
        ExprKind::Int(v) => v.to_string(),
        ExprKind::Float(v) => v.to_string(),
        ExprKind::Bool(v) => v.to_string(),
        ExprKind::None => "undefined".into(),
        ExprKind::Str { parts, .. } if parts.iter().all(|p| matches!(p, StrPart::Text(_))) => {
            format!("{:?}", plain_text(parts))
        }
        ExprKind::List(items) if items.is_empty() => "[]".into(),
        ExprKind::Map(entries) if entries.is_empty() => "{}".into(),
        ExprKind::Field(object, case) if matches!(object.kind, ExprKind::Name(_)) => {
            format!("{:?}", case.name)
        }
        ExprKind::Unary(UnaryOp::Neg, inner) => format!("-{}", literal_text(inner)?),
        _ => return None,
    })
}

/// Whether a struct's own body declares an `init` (it has no memberwise init then).
fn own_init(item: &Item) -> bool {
    let ItemKind::Struct(s) = &item.kind else { return false };
    s.surface.as_ref().is_some_and(|body| {
        body.members.iter().any(|m| matches!(&m.kind, TypeMemberKind::Func(f) if f.name.name == "init"))
    })
}

/// What makes two defs one type across imports: the name, the number of generics, the kind, whether it is a class and where it is
/// from (every `.bloom` module is one place; a record type and each TS path another). Borrowed, so the index costs no allocation:
/// it was a `format!` of each def (its origin through `Debug`) for every def of the file on every import.
#[derive(PartialEq, Eq, Hash)]
struct DefKey<'a> {
    name: &'a str,
    generics: usize,
    kind: std::mem::Discriminant<DefKind>,
    class: bool,
    record: bool,
    ts: Option<&'a str>,
}

impl<'a> DefKey<'a> {
    fn of(d: &'a Def) -> DefKey<'a> {
        DefKey {
            name: &d.name,
            generics: d.generics.len(),
            kind: std::mem::discriminant(&d.kind),
            class: d.class.is_some(),
            record: matches!(d.origin, Origin::Record),
            ts: match &d.origin {
                Origin::Ts { path } => Some(path),
                _ => None,
            },
        }
    }
}

/// `defs` (another module's types, numbered from 0 there) as defs of `here`: each one already
/// there when it is the same declaration, else added. The map from theirs to ours.
fn import_defs_into(here_defs: &mut Vec<Def>, defs: &[Def]) -> Vec<DefId> {
    let mut here: HashMap<DefKey, DefId> = HashMap::default();
    here.reserve(here_defs.len() + defs.len());
    for (id, d) in here_defs.iter().enumerate() {
        here.entry(DefKey::of(d)).or_insert(id);
    }
    let mut next = here_defs.len();
    let mut map = Vec::with_capacity(defs.len());
    let mut added = Vec::new();
    for (index, d) in defs.iter().enumerate() {
        match here.entry(DefKey::of(d)) {
            std::collections::hash_map::Entry::Occupied(found) => map.push(*found.get()),
            std::collections::hash_map::Entry::Vacant(slot) => {
                slot.insert(next);
                map.push(next);
                added.push(index);
                next += 1;
            }
        }
    }
    drop(here);
    for index in added {
        let def = remap_def(&defs[index], &map);
        here_defs.push(def);
    }
    for (index, d) in defs.iter().enumerate() {
        let id = map[index];
        // A conformance the module declares (`struct RuntimeError: Error`) holds of the type read
        // here before, through another import (lang-land4: format-app's `describe(RuntimeError(…))`
        // was "expected `Error`" when the std's Core was read first without its own marking).
        if d.error {
            here_defs[id].error = true;
        }
        if empty_kind(&here_defs[id].kind) && !empty_kind(&d.kind) {
            let whole = remap_def(d, &map);
            here_defs[id].kind = whole.kind;
            here_defs[id].tagged = whole.tagged;
        } else if d.class.is_some()
            && matches!(d.origin, Origin::Bloom { .. })
            && here_defs[id].origin == d.origin
            && let (DefKind::Struct(local), DefKind::Struct(imported)) = (&mut here_defs[id].kind, &d.kind)
        {
            // An import cycle can bring in a class before the return type of
            // its field's factory is known. Complete only the missing types,
            // using the importing file's numbering for the new references.
            for (field, known) in local.iter_mut().zip(imported) {
                if matches!(field.ty, Ty::Unknown)
                    && !matches!(known.ty, Ty::Unknown)
                    && field.name == known.name
                {
                    field.ty = remap(&known.ty, &map);
                }
            }
        }
        // A class first read as a placeholder (its name, before its fields) gets what its members
        // say of their fields: `private(set)`, `let`, `@ObservationIgnored` (`crate::refresh`).
        if let (Some(here), Some(theirs)) = (here_defs[id].class.as_mut(), d.class.as_ref()) {
            for (mine, more) in [
                (&mut here.sealed, &theirs.sealed),
                (&mut here.constants, &theirs.constants),
                (&mut here.unobserved, &theirs.unobserved),
            ] {
                for name in more {
                    if !mine.contains(name) {
                        mine.push(name.clone());
                    }
                }
            }
        }
    }
    map
}

/// The type `name` of the `.bloom` module at `path` (imported as `specifier` from the file being
/// compiled), as a def of `defs`, and how many type parameters it takes: what a TS type naming
/// it (`import type { Row } from './Row.bloom'`) is.
pub(crate) fn bloom_type(
    defs: &mut Vec<Def>,
    path: &Path,
    specifier: &str,
    name: &str,
    options: &Options,
) -> Option<(DefId, usize)> {
    let module = signatures(path, specifier, options)?;
    let def = *module.types.get(name)?;
    let map = import_defs_into(defs, &module.defs);
    Some((map[def], module.defs[def].generics.len()))
}

/// A tuple's written labels (`(key: K, value: V)`), every element's or none.
fn written_labels(labels: &[Ident]) -> Labels {
    if labels.is_empty() {
        Labels::NONE
    } else {
        Labels(Some(labels.iter().map(|l| Rc::from(l.name.as_str())).collect()))
    }
}

/// A `Result`'s case by either name: `ok` / `err`, or Swift's `success` / `failure` (main's
/// ruling: the same cases, the TS shape unchanged). A backend reads a `Result` pattern's or
/// implicit member's name through it.
pub fn result_case(name: &str) -> Option<&'static str> {
    match name {
        "ok" | "success" => Some("ok"),
        "err" | "failure" => Some("err"),
        _ => None,
    }
}

/// `_ = value`: Swift's discard of a value (a call's result), never an assignment.
pub(crate) fn is_discard(a: &AssignStmt) -> bool {
    matches!(a.op, AssignOp::Set) && matches!(&a.target.kind, ExprKind::Name(n) if n == "_")
}

/// `ty` as Bloom writes a type, to be written into the source and parsed again: Swift's names
/// (`Double`, `Void`), a record by its fields (`{ name: String, press: (() -> Void)? }`), a TS
/// type Bloom cannot read as `Foreign<"…">`. `None` for what no source can write (an unsolved
/// or unknown type).
pub fn bloom_type_text(ty: &Ty, defs: &[Def]) -> Option<String> {
    let all =
        |items: &[Ty]| -> Option<Vec<String>> { items.iter().map(|t| bloom_type_text(t, defs)).collect() };
    Some(match ty {
        Ty::Var(_) | Ty::Unknown | Ty::Never => return None,
        Ty::Int => "Int".into(),
        Ty::Float => "Double".into(),
        Ty::Bool => "Bool".into(),
        Ty::Str => "String".into(),
        Ty::Unit => "Void".into(),
        Ty::Tuple(items, _) if items.is_empty() => "Void".into(),
        Ty::List(t) => format!("[{}]", bloom_type_text(t, defs)?),
        Ty::Map(t) => format!("[String: {}]", bloom_type_text(t, defs)?),
        Ty::Dict(k, v) => format!("[{}: {}]", bloom_type_text(k, defs)?, bloom_type_text(v, defs)?),
        Ty::Set(t) => format!("Set<{}>", bloom_type_text(t, defs)?),
        Ty::Range(t, closed) => {
            format!("{}<{}>", if *closed { "ClosedRange" } else { "Range" }, bloom_type_text(t, defs)?)
        }
        Ty::Option(t) => match &**t {
            Ty::Fn(_) => format!("({})?", bloom_type_text(t, defs)?),
            _ => format!("{}?", bloom_type_text(t, defs)?),
        },
        Ty::Result(a, b) => format!("Result<{}, {}>", bloom_type_text(a, defs)?, bloom_type_text(b, defs)?),
        Ty::Tuple(items, Labels(Some(labels))) => {
            let items = all(items)?;
            let parts: Vec<String> = labels.iter().zip(items).map(|(l, t)| format!("{l}: {t}")).collect();
            format!("({})", parts.join(", "))
        }
        Ty::Tuple(items, _) => format!("({})", all(items)?.join(", ")),
        Ty::Fn(f) => {
            let params: Vec<String> =
                f.params.iter().map(|p| bloom_type_text(&p.ty, defs)).collect::<Option<_>>()?;
            let effects = match (f.is_async, f.throws) {
                (true, true) => " async throws",
                (true, false) => " async",
                (false, true) => " throws",
                (false, false) => "",
            };
            format!("({}){effects} -> {}", params.join(", "), bloom_type_text(&f.ret, defs)?)
        }
        Ty::Adt(def, args) => {
            let d = defs.get(*def)?;
            if matches!(d.origin, Origin::Record) {
                let DefKind::Struct(fields) = &d.kind else { return None };
                let fields: Vec<String> = fields
                    .iter()
                    .map(|f| {
                        let optional = if f.default == FieldDefault::Undefined { "?" } else { "" };
                        Some(format!("{}{optional}: {}", f.name, bloom_type_text(&f.ty, defs)?))
                    })
                    .collect::<Option<_>>()?;
                format!("{{ {} }}", fields.join(", "))
            } else if args.is_empty() {
                d.name.clone()
            } else {
                format!("{}<{}>", d.name, all(args)?.join(", "))
            }
        }
        Ty::Foreign(text) if text.is_empty() => return None,
        Ty::Foreign(text) => format!("Foreign<{}>", crate::emit::string_literal(text)),
        other => Display { ty: other, defs }.to_string(),
    })
}

/// A member read (or subscript, or method call) whose receiver is, or reads from, a call:
/// `api.get(…).data`, `load().items[0]`, `fetch().next?.uppercased()`. Under `await` each async
/// call in it is awaited, not only the outermost.
fn reads_a_call(expr: &Expr) -> bool {
    match &expr.kind {
        ExprKind::Call(call) => match &call.callee.kind {
            ExprKind::Field(object, _) | ExprKind::OptField(object, _) => {
                let mut object = &**object;
                while let ExprKind::Paren(e) = &object.kind {
                    object = e;
                }
                matches!(object.kind, ExprKind::Call(_)) || reads_a_call(object)
            }
            _ => false,
        },
        ExprKind::Field(object, _) | ExprKind::OptField(object, _) | ExprKind::Index(object, _) => {
            let mut object = &**object;
            while let ExprKind::Paren(e) = &object.kind {
                object = e;
            }
            matches!(object.kind, ExprKind::Call(_)) || reads_a_call(object)
        }
        _ => false,
    }
}

/// The type of a `@Namespace`'s value (the glass and matched-geometry scope), as the checker spells it: what `scope: Namespace` names.
pub const NAMESPACE_TY: &str = "Bloom.Namespace";

#[cfg(test)]
mod normalized_paths {
    use super::normalized;
    use std::path::Path;

    /// A module reached by two relative paths is one key (`signatures`'s cache): the stdlib was
    /// read again for each directory that imported it.
    #[test]
    fn a_path_through_dot_dot_is_the_file_it_names() {
        let a =
            normalized(Path::new("/app/components/Post/Attachments/../../../.bloom/std/Bloom/JSON.bloom"));
        let b = normalized(Path::new("/app/components/settings/pages/../../../.bloom/std/Bloom/JSON.bloom"));
        assert_eq!(a, Path::new("/app/.bloom/std/Bloom/JSON.bloom"));
        assert_eq!(a, b);
        assert_eq!(normalized(Path::new("./a/./b.bloom")), Path::new("a/b.bloom"));
        assert_eq!(normalized(Path::new("../a.bloom")), Path::new("../a.bloom"));
    }
}
