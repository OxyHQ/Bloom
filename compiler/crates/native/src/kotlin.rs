//! `--target kotlin-compose`: a checked Bloom program as Kotlin and Jetpack Compose.
//!
//! | Bloom | Kotlin |
//! |---|---|
//! | `struct Post: Equatable { let id: String; var likes: Int = 0 }` | `data class Post(val id: String, val likes: Int = 0)`: value semantics, `==` derived |
//! | `enum PrefKey { case likes … }` | `enum class PrefKey { likes, … }` |
//! | `enum PostKind { case text; case image(url: String) }` | `sealed interface PostKind` with `data object Text` and `data class Image(val url: String)` |
//! | `extension Post { func liked(_ on: Bool) -> Post; var age: String {…} }` | extension functions and properties |
//! | `func f(of name: String) async throws -> T` | `suspend fun f(of: String): T`: labels are Kotlin parameter names |
//! | `struct Row: View { let post: Post; @State var x = 0; func f() {…}; var body … }` | `@Composable fun Row(post: Post, modifier: Modifier = Modifier)`, `var x by remember { mutableStateOf(0) }`, a local `fun f()` |
//! | `.task { … }`, `.onAppear { … }`, `.onChange(of: v) { old, new in … }` | `LaunchedEffect(Unit) { … }`, `OnChange(v) { old, new -> … }` |
//! | `task { await f() }` | `bloomScope.launch { f() }` over `val bloomScope = rememberBloomScope()` (a throw is logged) |
//! | `VStack(spacing: .lg) { … }.padding(.horizontal, .lg)` | `VStack(spacing = Space.lg, modifier = Modifier.bloomPadding(Edge.horizontal, Space.lg)) { … }` |
//! | `switch x { case .a: …; case .b(let v): … }` | `when (val s = x) { X.a -> …; is X.B -> { val v = s.v; … } }` |
//!
//! The views (`VStack`, `Toggle`, `GroupedSection`, `Action`…) and the standard library
//! (`range`, `sleep(for:)`, `ContinuousClock`, `print`) are the Kotlin runtime in
//! `runtime/android/` (`so.oxy.bloom.ui`), drawn with Compose Foundation, not Material.

use std::collections::{BTreeSet, HashMap, HashSet};
use std::fmt::Write as _;
use std::path::{Path, PathBuf};

use bloom_lang::ast::*;
use bloom_lang::backend::Ty;

use crate::replace_ident;
use crate::{
    Decls, Emitted, EnumInfo, ParamInfo, Problem, Program, SourceFile, escape, is_synthetic, static_name,
    upper_first,
};

const KEYWORDS: &[&str] = &[
    "as",
    "break",
    "class",
    "continue",
    "do",
    "else",
    "false",
    "for",
    "fun",
    "if",
    "in",
    "interface",
    "is",
    "null",
    "object",
    "package",
    "return",
    "super",
    "this",
    "throw",
    "true",
    "try",
    "typealias",
    "typeof",
    "val",
    "var",
    "when",
    "while",
];

pub(super) fn kw(name: &str) -> String {
    escape(name, KEYWORDS)
}

/// Kotlin's modifier and soft keywords (`external`, `data`, `contract`…). They are names almost
/// everywhere, but an enum class's entry list reads one at the start of an entry as a modifier
/// (`external("external")` does not parse), so an entry's declaration backticks them.
const ENTRY_KEYWORDS: &[&str] = &[
    "abstract",
    "actual",
    "annotation",
    "by",
    "companion",
    "const",
    "constructor",
    "context",
    "contract",
    "crossinline",
    "data",
    "dynamic",
    "enum",
    "expect",
    "external",
    "field",
    "file",
    "final",
    "get",
    "import",
    "infix",
    "init",
    "inline",
    "inner",
    "internal",
    "lateinit",
    "noinline",
    "open",
    "operator",
    "out",
    "override",
    "param",
    "private",
    "property",
    "protected",
    "public",
    "receiver",
    "reified",
    "sealed",
    "set",
    "setparam",
    "suspend",
    "tailrec",
    "value",
    "vararg",
    "where",
];

/// An enum class entry's name as declared: a hard keyword escaped as anywhere (`kw`), and a
/// modifier or soft keyword backticked too. Uses (`Kind.external`) need neither.
fn entry_name(name: &str) -> String {
    if ENTRY_KEYWORDS.contains(&name) { format!("`{name}`") } else { case_ident(name) }
}

/// An enum class entry's name where it is used: `name` and `ordinal` are every Kotlin enum's own members, so an entry of either
/// name is `name_` (`OxyFilesSort.name_`); any other is the case's own name.
fn case_ident(name: &str) -> String {
    if matches!(name, "name" | "ordinal") { format!("{name}_") } else { kw(name) }
}

/// The widget runtime's names a widget's file imports by name (`so.oxy.bloom.widget`), over any the standard library's
/// star import also has.
const WIDGET_NAMES: &[&str] =
    &["Modifier", "VStack", "HStack", "ZStack", "Text", "Image", "Button", "Colors"];

/// BloomUI's tokens and enums, the same on a widget: what the backend writes for `.spacing(.sm)`, `.font(.xs)`, `.align(.center)`.
const WIDGET_TOKENS: &[&str] = &[
    "Space",
    "Corner",
    "Font",
    "Weight",
    "Length",
    "LengthFraction",
    "Edge",
    "HAlign",
    "VAlign",
    "Justify",
    "Align",
    "TextAlignment",
    "ContentFit",
    "fontOfSize",
];

/// The Kotlin package of a Bloom module.
pub fn package_of(app: &str, module: &str) -> String {
    format!("bloom.{}.{}", app.to_lowercase(), module.to_lowercase())
}

/// The Kotlin package of the module an `import` names, beside `package` (`bloom.<app>.<module>`).
fn package_of_import(package: &str, module: &str) -> String {
    match package.rsplit_once('.') {
        Some((app, _)) => format!("{app}.{}", module.to_lowercase()),
        None => module.to_lowercase(),
    }
}

pub fn emit(program: &Program) -> Result<Vec<Emitted>, Vec<Problem>> {
    let (out, problems) = emit_all(program);
    if problems.is_empty() { Ok(out) } else { Err(problems) }
}

/// Every file's Kotlin, and the constructs left uncovered in it (as `TODO()`).
pub fn emit_all(program: &Program) -> (Vec<Emitted>, Vec<Problem>) {
    let mut out = Vec::new();
    let mut problems = Vec::new();
    let package_for = |m: &crate::Module| {
        if m.std { "so.oxy.bloom.std".to_string() } else { package_of(&program.name, &m.name) }
    };
    let packages: Vec<String> = program.modules.iter().filter(|m| !m.std).map(package_for).collect();
    let scoped_program =
        program.modules.iter().any(|m| !m.std && m.files.iter().any(|f| !f.ast.imports.is_empty()));
    // Each app type's package, by the files that declare it: a type that one module declares is imported by its name where
    // another needs it; a name two modules declare is left to the file's own imports.
    let mut declaring: HashMap<String, BTreeSet<String>> = HashMap::new();
    for module in program.modules.iter().filter(|m| !m.std) {
        for file in &module.files {
            for item in &file.ast.items {
                if let ItemKind::Struct(StructDecl { name, .. })
                | ItemKind::Enum(EnumDecl { name, .. })
                | ItemKind::Class(ClassDecl { name, .. }) = &item.kind
                {
                    declaring.entry(name.name.clone()).or_default().insert(package_for(module));
                }
            }
        }
    }
    let type_packages: HashMap<&str, String> = declaring
        .iter()
        .filter(|(_, packages)| packages.len() == 1)
        .filter_map(|(name, packages)| Some((name.as_str(), packages.iter().next()?.clone())))
        .collect();
    // Each module's free functions and constants by name, with whether each is `public`: a name one module declares
    // `public` and another imported module keeps to itself (Orbit's RiskKit `public func decisionTone` beside Payments' own
    // `func decisionTone`) is one name to Bloom, which sees only the public one across modules, but two to Kotlin's star
    // imports, which see both. The public one is imported by its name, which Kotlin prefers to a star import.
    let mut top_level: HashMap<String, Vec<(String, bool)>> = HashMap::new();
    for module in program.modules.iter().filter(|m| !m.std) {
        for file in &module.files {
            for item in &file.ast.items {
                let name = match &item.kind {
                    ItemKind::Fn(f) => &f.name.name,
                    ItemKind::Const(c) => &c.name.name,
                    _ => continue,
                };
                if item.visibility == Visibility::Private {
                    continue;
                }
                let public = matches!(item.visibility, Visibility::Public | Visibility::PubDefault);
                let entry = top_level.entry(name.clone()).or_default();
                if !entry.contains(&(package_for(module), public)) {
                    entry.push((package_for(module), public));
                }
            }
        }
    }
    top_level.retain(|_, packages| packages.len() > 1 && packages.iter().any(|(_, public)| !public));
    // Each public type of an app module named as a type of the runtime's star-imported packages (an app's `ComposerAttachment`
    // beside `so.oxy.bloom.ui.ComposerAttachment`, Inbox#401), by the packages that declare it: to Bloom the name is the app's,
    // as BloomUI's runtime classes are no Bloom names, but a file of another module star-imports both packages, and kotlinc
    // finds the name ambiguous ("unresolved reference"). The app's is imported by its name, which Kotlin prefers to a star
    // import, as the declaring module's own files already prefer their package's.
    let mut runtime_named: HashMap<String, BTreeSet<String>> = HashMap::new();
    for module in program.modules.iter().filter(|m| !m.std) {
        for file in &module.files {
            for item in &file.ast.items {
                let name = match &item.kind {
                    ItemKind::Struct(StructDecl { name, .. })
                    | ItemKind::Enum(EnumDecl { name, .. })
                    | ItemKind::Class(ClassDecl { name, .. })
                    | ItemKind::Protocol(ProtocolDecl { name, .. })
                    | ItemKind::Alias(AliasDecl { name, .. }) => &name.name,
                    _ => continue,
                };
                if matches!(item.visibility, Visibility::Public | Visibility::PubDefault)
                    && crate::android::runtime_declares(name)
                {
                    runtime_named.entry(name.clone()).or_default().insert(package_for(module));
                }
            }
        }
    }
    // Each package's record shapes, once (the std's modules share one package).
    let mut records_done: HashMap<String, std::collections::HashSet<String>> = HashMap::new();
    for module in &program.modules {
        let package = package_for(module);
        let island = program.islands.contains(&module.name).then_some(module.name.as_str());
        let done = records_done.entry(package.clone()).or_default();
        let mut records = String::new();
        for file in &module.files {
            let e = Emitter::new(&program.decls, file);
            records.push_str(&e.record_classes(done));
        }
        for (i, file) in module.files.iter().enumerate() {
            // A view of a module this file cannot see under a node's name (a route's own `Search` beside BloomUI's): the
            // file's `Search(…)` is the node, as the checker reads it.
            let hidden: Vec<&String> = program
                .decls
                .views
                .keys()
                .filter(|v| NODES.contains(&v.as_str()))
                .filter(|v| {
                    let Some(path) = program.decls.views_in.get(*v) else { return false };
                    let Some(owner) =
                        program.modules.iter().find(|m| m.files.iter().any(|f| f.path == *path))
                    else {
                        return false;
                    };
                    owner.name != module.name && !file.ast.imports.iter().any(|i| i.source == owner.name)
                })
                .collect();
            let seen = program.declarations_for(module, file);
            let base = seen.as_ref().unwrap_or(&program.decls);
            let scoped;
            let decls = if hidden.is_empty() {
                base
            } else {
                let mut d = base.clone();
                for v in hidden {
                    d.views.remove(v);
                }
                scoped = d;
                &scoped
            };
            let mut e = Emitter::new(decls, file);
            e.scoped_program = scoped_program;
            e.island = island;
            e.island_target = !program.islands.is_empty();
            e.widget =
                !module.std && module.name == bloom_lang::widgets::MODULE && !program.app.widgets.is_empty();
            let mut text = e.file(&package, &packages);
            // A type an implicit member names from a module the file does not import (`.docked`, a `SidebarForm` of
            // the module that declares the view it is passed to): imported by its name, beside the file's own imports.
            let named: Vec<String> = e
                .implicit_types
                .iter()
                .filter_map(|t| type_packages.get(t.as_str()).map(|p| (t, p)))
                .filter(|(_, p)| **p != package && !text.contains(&format!("\nimport {p}.*\n")))
                .map(|(t, p)| format!("import {p}.{t}\n"))
                .collect();
            if !named.is_empty()
                && let Some(at) = text.find("\nimport so.oxy.bloom.std.*\n")
            {
                let at = at + "\nimport so.oxy.bloom.std.*\n".len();
                text.insert_str(at, &named.concat());
            }
            // A name an imported module declares `public` and another imported module keeps to itself: the public one, by
            // its name (`top_level`). The file's own package's declaration is Kotlin's first choice already, as it is Bloom's.
            let star = |p: &str| text.contains(&format!("\nimport {p}.*\n"));
            let mut chosen: Vec<String> = top_level
                .iter()
                .filter(|(_, packages)| !packages.iter().any(|(p, _)| *p == package))
                .filter_map(|(name, packages)| {
                    let seen: Vec<&(String, bool)> = packages.iter().filter(|(p, _)| star(p)).collect();
                    let public: Vec<&&(String, bool)> = seen.iter().filter(|(_, public)| *public).collect();
                    match public.as_slice() {
                        [(p, _)] if seen.len() > 1 => Some(format!("import {p}.{}\n", kw(name))),
                        _ => None,
                    }
                })
                .collect();
            // An app type named as a runtime type (`runtime_named`): the one star-imported app package's, by its name.
            for (name, packages) in &runtime_named {
                if packages.contains(&package) {
                    continue;
                }
                let seen: Vec<&String> = packages.iter().filter(|p| star(p)).collect();
                if let [p] = seen.as_slice() {
                    let line = format!("import {p}.{}\n", kw(name));
                    if !text.contains(&line) && !chosen.contains(&line) {
                        chosen.push(line);
                    }
                }
            }
            chosen.sort();
            if !chosen.is_empty()
                && let Some(at) = text.find("\nimport so.oxy.bloom.std.*\n")
            {
                let at = at + "\nimport so.oxy.bloom.std.*\n".len();
                text.insert_str(at, &chosen.concat());
            }
            // The module's record shapes go in its first file, with the types of other modules they hold
            // (`Record_VirtualListRowPostUser(item: PostUser)`) imported by name.
            if i == 0 && !records.is_empty() {
                let named: BTreeSet<String> = records
                    .split(|c: char| !(c.is_alphanumeric() || c == '_'))
                    .filter_map(|w| type_packages.get(w).map(|p| (w, p)))
                    .filter(|(_, p)| **p != package && !text.contains(&format!("\nimport {p}.*\n")))
                    .map(|(w, p)| format!("import {p}.{w}\n"))
                    .filter(|line| !text.contains(line.as_str()))
                    .collect();
                if !named.is_empty()
                    && let Some(at) = text.find("\nimport so.oxy.bloom.std.*\n")
                {
                    let at = at + "\nimport so.oxy.bloom.std.*\n".len();
                    text.insert_str(at, &named.into_iter().collect::<String>());
                }
                text.push('\n');
                text.push_str(&records);
            }
            problems.extend(e.problems);
            let stem = kotlin_file_name(module.dir.as_deref(), &file.path);
            let dir: PathBuf = package.split('.').collect();
            out.push(Emitted { path: dir.join(format!("{stem}.kt")), text });
        }
    }
    (out, problems)
}

/// A source file's Kotlin file name: its stem, or, below its module's directory, its path from
/// there (`(tabs)/index.bloom` → `tabs_index`), so two files of a module never share a facade class.
fn kotlin_file_name(module_dir: Option<&Path>, path: &Path) -> String {
    // A route file's name (`[id]`, `+not-found`, `@[handle]`) as a plain file name.
    let stem: String = path
        .file_stem()
        .unwrap_or_default()
        .to_string_lossy()
        .chars()
        .map(|c| if matches!(c, '[' | ']' | '+' | '(' | ')' | '@') { '_' } else { c })
        .collect();
    let Some(relative) = module_dir.and_then(|d| path.parent()?.strip_prefix(d).ok()) else { return stem };
    if relative.as_os_str().is_empty() {
        return stem;
    }
    let mut parts: Vec<String> = relative
        .components()
        .map(|c| {
            c.as_os_str()
                .to_string_lossy()
                .chars()
                .filter(|c| c.is_ascii_alphanumeric() || *c == '_')
                .collect()
        })
        .filter(|p: &String| !p.is_empty())
        .collect();
    parts.push(stem);
    parts.join("_")
}

/// What a block of statements is emitted as.
#[derive(Clone, Copy, PartialEq, Eq)]
enum Mode {
    /// A function's body whose last expression is its value (`return` is written).
    Value,
    /// Statements whose values are dropped.
    Unit,
    /// A lambda's body: its last expression is its value, without `return`.
    Lambda,
    /// A view builder: each expression is a view, drawn.
    View,
    /// The last expression gives a caller a nullable composable to place in its own layout.
    ViewSlot,
}

struct Emitter<'a> {
    decls: &'a Decls,
    file: &'a SourceFile,
    problems: Vec<Problem>,
    /// Emitting the item of a `for` the runtime's `BloomItems` draws (`item_transition`): its `.transition` is the list's, not the view's.
    in_item_transition: bool,
    /// The view being emitted uses `task { }`: it needs a coroutine scope.
    needs_scope: bool,
    /// Names bound in the current function to their Bloom types, where known (receivers).
    locals: Vec<HashMap<String, String>>,
    /// `$0` in the closure being emitted is Kotlin's `it`.
    shorthand_it: bool,
    /// The chain's `.anchor(…)` (the runtime's `Anchor`) while its modifiers are drawn: the point
    /// its `.rotation` turns about.
    rotation_anchor: Option<String>,
    /// The enum the statement being emitted switches over, for its patterns.
    fresh: u32,
    /// The layout scopes the view being emitted is drawn in, innermost last: `row` (an
    /// `HStack`'s `RowScope`), `column` (a `VStack`'s), or `other` (a box, a list, a lambda).
    scopes: Vec<&'static str>,
    /// Emitting an actor's members: its methods run isolated.
    actor: bool,
    /// Emitting a `@MainActor` class's members: its async methods run on the main actor.
    main_actor: bool,
    /// Locals declared with no value (`let label: String`): their first write has no name entry in
    /// the checker's tables, and a top-level function of the same name must not take it.
    deferred: HashSet<String>,
    /// `return` inside a lambda body (an actor's `isolated { }`): `return@label`.
    return_label: Option<String>,
    /// The types an implicit member names (`.docked` where a `SidebarForm` goes): one of a module the file does not import
    /// is imported by name (`emit_all`).
    implicit_types: BTreeSet<String>,
    /// The program names its modules by imports (some file imports one): a file that imports none sees only its own.
    scoped_program: bool,
    /// Emitting a closure whose views are a text's runs (`Text(..xs.flatMap { x in … })`): a view it holds or returns is runs, and
    /// the names it binds to views hold runs (`run_lets`).
    runs_mode: bool,
    run_lets: HashSet<String>,
    /// The methods of the view being emitted (its composable's local functions): one named as a
    /// value (`Binding(get: v, set: go)`) is a function reference, `::go`.
    view_methods: HashSet<String>,
    /// The view's methods' parameters (`func sectionHeader(_ title:, action:, heading:, onAction:)`): a call names its arguments past a
    /// default left out, and a trailing closure fills its own parameter.
    view_method_params: HashMap<String, Vec<ParamInfo>>,
    /// The indent of a view effect's body (`.onAppear`, `.onDisappear`, `effect`): its top-level
    /// `defer`s are its cleanup, run when the effect leaves (TS returns them from `useEffect`).
    effect_body: Option<usize>,
    /// In a `ViewModifier`'s body: its `content` parameter (the view it wraps).
    modifier_content: Option<String>,
    /// The type parameters of the type whose members are being emitted.
    owner_generics: Vec<String>,
    /// The Kotlin package of the file being emitted.
    package: String,
    /// The file's private items' names (a public inline view may not call them).
    private_names: Vec<String>,
    /// In a function with `Codable` witnesses: each type parameter's codec parameter.
    codecs: HashMap<String, String>,
    /// The view's `@Binding` props: a read is `.value`, a write `.set(…)`, `$x` the binding.
    binding_props: std::collections::HashSet<String>,
    /// A view's `@State` holding an instance of a class (`@State var player = VideoPlayer(…)`):
    /// a reference, so a write to its field is the field's (`player.isMuted = m`), not a copy.
    class_states: std::collections::HashSet<String>,
    /// A view's `@State` holding a struct (`@State var draft = StoryDraft()`): a value, so `$draft.text` writes a copy back.
    value_states: std::collections::HashSet<String>,
    /// The view's `@State var x = ViewRef<V>()` handles, reported uncovered (the Kotlin `BloomRef`
    /// is to come): every expression reading one (`x?.clear()`) is a `TODO()`, so it compiles.
    dropped_refs: std::collections::HashSet<String>,
    /// Static members of the item being emitted: top-level declarations (`Post__decode`),
    /// written after it. A static member has no companion object, so a call site, a derived
    /// coder and a witness all name it one way, as the TypeScript backend's `Post$$decode`.
    hoisted: String,
    /// In a static member's body: its type's lowered name (`Counter`), whose statics a bare name
    /// and `Self.x` read and write (`count += step` is `Counter__count += Counter__step`).
    static_owner: Option<String>,
    /// The module being emitted is a Compose island: its view of the same name gets the entry
    /// the island host calls (`island_entry`).
    island: Option<&'a str>,
    /// The program is emitted for islands (`bloom-native emit --module …`): its views are drawn in a
    /// host's screen, which draws the screen's chrome.
    island_target: bool,
    /// The modifier a `Group` gives each of its views (`Group { … }.testID("x")`, which has no box of its own), while they are drawn: a
    /// `for` of a builder that is given it passes it to each pass's views (`for_body_modifier`), as an `if` does.
    group_each: Option<String>,
    /// The modifier the `for` about to be drawn gives each pass's views (taken by it).
    for_body_modifier: Option<String>,
    /// A file of the app's `Widgets` module (docs/home-screen-widgets.mdx): its views draw with the Glance subset of the
    /// runtime (`so.oxy.bloom.widget`), not Compose's nodes.
    widget: bool,
    /// The spans of the view being emitted's root views (its body's own, through `if` and
    /// ternaries): the screen's root view. `.onBack` puts the top toolbar's back arrow only there; on an
    /// inner view (a confirmation box) it is only the platform's BACK.
    root_views: Vec<Span>,
    /// The view being emitted is one of the app's root views (`Decls::app_roots`: `App`, and the view that is all of it): its root
    /// view's colour scope is the app's, and the system bars follow it.
    app_root: bool,
    /// Copy-on-write (the checker's `copy_on_write`): the `var`s that own their array or
    /// dictionary (a `MutableList`/`MutableMap`, written in place) and the reads that copy one.
    cow: bloom_lang::backend::Cow,
    /// The current function's `inout` parameters, by their names' spans: each an `InOut` box, read
    /// and written as `.value`.
    inout_params: std::collections::HashSet<Span>,
    /// The `if let` bindings, by their span: Kotlin's `val x = v` before `if (x != null)` declares `x` nullable and only
    /// smart-casts it, so a `var y = x` inside would infer the nullable type (Inbox's `var name = v`, `String?` where `String` was meant).
    nullable_bindings: std::collections::HashSet<Span>,
    /// `&place` arguments of the call being emitted: the `InOut` box each one passes.
    inout_boxes: HashMap<bloom_lang::backend::ExprId, String>,
    /// The assignment being emitted writes through this `inout` parameter's box: its bare name as
    /// the target (which the checker resolves by the assignment, not by `names`) is `name.value`.
    boxed_target: Option<String>,
    /// In a value type's `init` (a factory, `T__init_label…`): how it makes `self`.
    init_mode: Option<InitMode>,
    /// The class being emitted has an `init` of its own, which assigns its `let` fields.
    class_has_init: bool,
    /// The class being emitted (its name, Kotlin's `this@Name` label).
    this_class: Option<String>,
    /// How many `Task { … }` bodies (`launch { … }`, a lambda whose `this` is the coroutine's scope) the code is in.
    in_launch: usize,
    /// The types a nested type is declared in, outermost first, qualified (`Locale`).
    nest: Vec<String>,
    /// Objects of Swift's optional chain bound non-null while the member or method read through
    /// them is emitted (`through_chain`): each expression's id to its binding's name.
    chained: HashMap<bloom_lang::backend::ExprId, String>,
    /// A body's views held in a `let` (`let row = HStack { … }.padding(…)`), drawn where they are
    /// used, with the modifiers each use adds (`row.border(…)` in one branch, `row` in the other).
    view_lets: HashMap<String, Expr>,
    /// The states the modifier chain being emitted reads (`.when(.hovered)`, `.when(.focused)`): its chain is drawn in
    /// `bloomViewStates`, which follows them.
    view_states: Vec<&'static str>,
    /// The node's own modifiers in the `.when(…)` variants of the chain being emitted (`v.font("48")`, a stack's
    /// `v.spacing(.none)`), each with its condition: the node's argument is the variant's while it holds (`node`).
    node_variants: Vec<(String, String, Call)>,
    /// The indent of a top toolbar's item slot (`.toolbar { … }`, `.toolbarLeading { … }`) while it is emitted: an `if` written there with no `else`
    /// is an item that appears and leaves with its context (`ToolbarItemPresence`), as the DOM's toolbar plays it.
    toolbar_items: Option<usize>,
    /// Inside a `.when`'s `{ v in v.… }`, whose `v` the checker leaves untyped: a token written as
    /// text (`"background/80"`, `"sm"`) is read as the parameter's token.
    text_tokens: bool,
    /// The text whose `.font`s [`Emitter::text_font`] reads is a heading (`.headingLevel(n)`, `.role(.header)`): its face is the
    /// display face unless it names one, as the DOM's `.bl-text[role=heading]` and the kit's `Text` set a heading.
    text_heading: bool,
    /// Emitting one of the checker's lowered member functions (`Counter$bump(inout self, …)`,
    /// `Gauge$set$level($self, newValue)`): its `self` is a parameter like any other, not `this`.
    lowered_fn: bool,
    /// `extension Array where Element == Int`: each type parameter the extension fixes, to its
    /// Kotlin type (`Element` is `Long` in its members).
    type_subst: HashMap<String, String>,
    /// The function being emitted's implicit type parameters (`C.Item` of a `C: Container`,
    /// `assoc_generics`), each Kotlin's own (`C_Item`).
    assoc_scope: Vec<String>,
    /// The observed fields of the class being emitted (`var count = 0 { didSet { … } }`), each to
    /// its store: a write that bypasses the observers (the class's own `init`, the observers' own
    /// writes; the checker's raw `Place`) writes the store.
    observed_stores: HashMap<String, String>,
    /// The stored fields of the class being emitted: a bare one in its methods is the field, even
    /// where the checker resolves the name to an imported function (`settled[key] = v` beside
    /// another module's `settled(_:)`).
    class_fields: HashSet<String>,
    /// Emitting a `-> View?` function: it gives back the lambda that draws its view, or `null` for none, so a caller can tell the two
    /// apart (`if let story = storyAvatar` takes its branch only when there is a view).
    optional_view_fn: bool,
    /// Emitting a `let`'s closure value (`let reload = { await load() }`): an async function of its own, never started as a task.
    binding_closure: bool,
    /// The labels of the function being emitted that are not its parameters' names (`collections filed:`): Kotlin's
    /// parameter takes the label, so a field of that name is written `this.collections` there.
    shadowing_labels: HashSet<String>,
    /// In a class's `init`, which assigns its `let` fields: Kotlin sees an assignment only outside a lambda.
    in_class_init: bool,
    /// The closure about to be emitted is a binding's value (`let add = { tag in … }`): its
    /// parameters' Kotlin types, which Kotlin cannot infer there.
    annotate_closure: Option<Vec<String>>,
    /// The parameter count the closure about to be emitted is passed where (its call's function
    /// type), when it takes fewer: Kotlin's lambda is given the rest as `_` (`fit_arity`).
    closure_arity: Option<usize>,
    /// `extension Titled where Self: Pinned`: its members extend a `Self` with these bounds.
    ext_where: Vec<String>,
    /// The covariant type parameters of the generic enum whose members are being emitted: a
    /// parameter's type names them `@UnsafeVariance`.
    unsafe_variance: Vec<String>,
    /// The block being emitted is a function's body (an `async let` there scopes the rest of it,
    /// its `return`s the function's).
    fn_body: bool,
    /// The function being emitted draws a view (`-> View`, `-> View?`): its own `return v` (not a
    /// closure's) draws `v`, then returns.
    view_fn: bool,
    /// Emitting a view's composable (its body and its members): a `Task { }` launches on the
    /// view's handler scope (`rememberBloomScope()`, which the view leaving does not cancel); anywhere else on the runtime's detached scope.
    in_view: bool,
    /// Inside an `async let`'s structured scope (`coroutineScope`): a later one joins it.
    async_scope: bool,
}

/// How an `init` of a struct, an enum or a built-in type makes its value (Swift's definite
/// initialization): `self` set whole (`var self: T`), or one local per stored field, constructed
/// at each `return`.
#[derive(Clone)]
struct InitMode {
    owner: String,
    whole: bool,
    /// The stored fields, in the constructor's order.
    fields: Vec<String>,
    /// The fields a parameter shares a name with (`init(hi: Int) { self.hi = hi }`): their locals
    /// are `hi_`, so the parameter stays readable.
    clash: HashSet<String>,
}

impl InitMode {
    /// The local that holds field `name` while the `init` builds the value.
    fn local(&self, name: &str) -> String {
        if self.clash.contains(name) { format!("{name}_") } else { kw(name) }
    }
}

/// The spans of a view body's root views: its own expressions, and the branches of an `if` or a
/// ternary at its top (each branch is the screen's root while it is drawn).
fn root_views(stmts: &[Stmt], out: &mut Vec<Span>) {
    fn expr(e: &Expr, out: &mut Vec<Span>) {
        match &e.kind {
            ExprKind::Paren(inner) => expr(inner, out),
            ExprKind::Ternary(_, a, b) => {
                expr(a, out);
                expr(b, out);
            }
            ExprKind::If(i) => {
                root_views(&i.then.stmts, out);
                match i.otherwise.as_deref() {
                    Some(Else::Block(b)) => root_views(&b.stmts, out),
                    Some(Else::If(e)) => expr(e, out),
                    None => {}
                }
            }
            _ => out.push(e.span),
        }
    }
    for stmt in stmts {
        if let StmtKind::Expr(e) = &stmt.kind {
            expr(e, out);
        }
    }
}

/// A view expression unwound: the node or view call at its base, and the modifiers on it
/// in source order (innermost first).
struct Chain<'e> {
    name: &'e str,
    call: &'e Call,
    mods: Vec<(&'e str, &'e Call)>,
    /// The modifiers of a platform's variant (`.when("native") { v in … }`) spliced into `mods`.
    variants: Vec<&'e Call>,
}

/// Whether the modifier `.name(…)` makes its view a heading: `.headingLevel(n)` (a level, not `none`) or `.role(.header)`.
fn is_heading(name: &str, call: &Call) -> bool {
    let arg = call.args.first().map(|a| &a.value.kind);
    match name {
        "headingLevel" => !matches!(arg, Some(ExprKind::None) | None),
        "role" => matches!(arg, Some(ExprKind::ImplicitMember(m)) if m.name == "header"),
        _ => false,
    }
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
                let mut variants = Vec::new();
                let mods = settle_platform_variants(mods, &mut variants);
                return Some(Chain { name, call, mods, variants });
            }
            _ => return None,
        }
    }
}

/// Text that names a token, as a variant writes one before the checker types it: a name
/// (`"floating"`, `"background"`), with a color's opacity after a slash (`"background/80"`). A
/// number (`"384"`) is not one.
fn token_text(text: &str) -> bool {
    let (name, pct) = match text.split_once('/') {
        Some((name, pct)) => (name, Some(pct)),
        None => (text, None),
    };
    name.starts_with(|c: char| c.is_ascii_alphabetic())
        && name.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
        && pct.is_none_or(|p| !p.is_empty() && p.chars().all(|c| c.is_ascii_digit()))
}

/// A `.when(…)` variant's condition when it names a token of the spec's `condition` set
/// (`"native"`, `.pressed`), rather than a `Bool` of the app's.
fn condition_token(call: &Call) -> Option<&str> {
    match &call.args.first()?.value.kind {
        ExprKind::Str { parts, .. } => match parts.as_slice() {
            [StrPart::Text(t)] => Some(t.as_str()),
            _ => None,
        },
        ExprKind::ImplicitMember(m) => Some(m.name.as_str()),
        _ => None,
    }
}

/// A token of `class` in Kotlin: its member (`Font.title`), or, for a size the spec names by its number (`.font("48")`,
/// `.leading("48px")`), that size, which no table has to list.
fn token_value(class: &str, token: &str) -> String {
    match class {
        "Font" if let Ok(points) = token.parse::<f64>() => format!("fontOfSize({points:?})"),
        "Leading" if let Some(Ok(points)) = token.strip_suffix("px").map(str::parse::<f64>) => {
            format!("leadingOf({points:?})")
        }
        // `.ring(.none)`: no ring, as the web draws none; the theme's `Colors` has no `none`.
        "Colors" if token == "none" => "androidx.compose.ui.graphics.Color.Transparent".into(),
        _ => format!("{class}.{}", token_name(token)),
    }
}

/// An accent tone's `default` on a colour role's `.tint` (`GroupedSectionIcon(…).tint(.default)`): the primary, as the DOM draws it
/// (`rows.ts`); the theme's `Colors` has no `default`.
fn accent_default<'a>(class: &str, param: &str, token: &'a str) -> &'a str {
    if class == "Colors" && param == "tint" && token == "default" { "primary" } else { token }
}

/// A state the view settles as it renders that the runtime follows (`bloomViewStates`).
fn view_state(condition: &str) -> Option<&'static str> {
    match condition {
        "hovered" => Some("hovered"),
        "focused" => Some("focused"),
        _ => None,
    }
}

/// `drawn` in the scope of the media viewers' pictures it presents from (`GallerySourceScope`), innermost last.
fn in_gallery_scopes(scopes: &[String], drawn: String, indent: usize) -> String {
    scopes.iter().rev().fold(drawn, |drawn, sources| {
        let p = pad(indent);
        let inner: String = drawn.lines().map(|l| format!("  {l}\n")).collect();
        format!("{p}GallerySourceScope({sources}) {{\n{inner}{p}}}\n")
    })
}

/// A modifier chain that reads the view's states (`states`, from its `.when(.hovered)` variants), drawn in
/// `bloomViewStates`, which follows them outside the chain.
fn in_view_states(states: &[&str], chain: String) -> String {
    if states.is_empty() {
        return chain;
    }
    let follows: Vec<String> = states.iter().map(|s| format!("{s} = true")).collect();
    format!(".bloomViewStates({}) {{ bloomViewState -> Modifier{chain} }}", follows.join(", "))
}

/// A weighted child already starts at zero. Applying its basis as a fixed frame
/// would collapse the child inside its share, including a slot holding a screen.
fn zero_basis_grows(call: &Call, mods: &[(&str, &Call)]) -> bool {
    mods.iter().any(|(m, _)| *m == "grow")
        && call
            .args
            .first()
            .is_some_and(|a| matches!(&a.value.kind, ExprKind::ImplicitMember(t) if t.name == "none"))
}

/// The grow alone determines the child's weight, independent of modifier order.
fn coalesce_grow(layout: &mut Vec<String>) {
    if layout.iter().any(|m| m == ".weight(1f)") {
        layout.retain(|m| m != ".weight(1f, fill = false)" && !m.starts_with(".flexShrink("));
    }
}

/// A view's layout modifiers, written in Bloom's order (the first innermost, as `.bloom` reads them), in Compose's: reversed,
/// the outermost first. Except that a view's `.aspectRatio` is inside its `.frame`s whichever is written last: the frame sizes the
/// box, and the ratio gives the side the frame leaves open (`.frame(width: "2/5").aspectRatio(r)` is two fifths of the parent wide
/// and as tall as `r` makes it). The DOM puts both on one element (`width` and `aspect-ratio`, in no order) and SwiftUI's frame
/// hands its width to the ratio's layout (`FrameHost.bloomAspectRatio`). In Compose the outer one is measured first: a ratio outside
/// the frame took the parent's whole width and handed the frame a fixed size it could not change, so a logo `.frame(width: share)`
/// was drawn across its whole card.
fn in_compose_order(layout: &mut Vec<String>) {
    let frame = |m: &str| m.starts_with(".bloomFrame(");
    if let Some(first) = layout.iter().position(|m| frame(m)) {
        // Each ratio written after a frame moves just inside the innermost one, the ratios in the order written.
        let mut at = first;
        for i in first + 1..layout.len() {
            if layout[i].starts_with(".bloomAspectRatio(") {
                let ratio = layout.remove(i);
                layout.insert(at, ratio);
                at += 1;
            }
        }
    }
    layout.reverse();
}

/// A breakpoint condition's rung, in dp (`spec.scales.breakpoint`: the web's min-width of the same name).
fn breakpoint_width(condition: &str) -> Option<u32> {
    match condition {
        "sm" => Some(640),
        "md" => Some(768),
        "lg" => Some(1024),
        "xl" => Some(1280),
        "2xl" => Some(1536),
        _ => None,
    }
}

/// A platform condition as Android reads it: `native` and `android` always hold, `web` and
/// `ios` never; any other condition is settled as the view renders (`None`).
fn platform_holds(condition: &str) -> Option<bool> {
    match condition {
        "native" | "android" => Some(true),
        "web" | "ios" => Some(false),
        _ => None,
    }
}

/// A `.when(c) { v in v.padding(…)… }` variant's modifiers, in source order (innermost first):
/// the closure (trailing or the second argument) is one chain on its parameter.
fn variant_mods(call: &Call) -> Option<Vec<(&str, &Call)>> {
    let closure = match (call.trailing.as_deref(), call.args.get(1).map(|a| &a.value.kind)) {
        (Some(c), _) => c,
        (None, Some(ExprKind::Closure(c))) => c,
        _ => return None,
    };
    let [param] = closure.params.as_slice() else { return None };
    let [stmt] = closure.body.as_slice() else { return None };
    let StmtKind::Expr(e) = &stmt.kind else { return None };
    let mut mods = Vec::new();
    let mut at = e;
    while let ExprKind::Call(c) = &at.kind
        && let ExprKind::Field(inner, name) = &c.callee.kind
    {
        mods.push((name.name.as_str(), c));
        at = inner;
    }
    if !matches!(&at.kind, ExprKind::Name(n) if *n == param.name.name) {
        return None;
    }
    mods.reverse();
    Some(mods)
}

/// A variant under a platform condition is settled at compile time: on Android `.when("native")`'s
/// modifiers are the view's own, in its place in the chain, and `.when(.web)`'s are dropped.
fn settle_platform_variants<'e>(
    mods: Vec<(&'e str, &'e Call)>,
    variants: &mut Vec<&'e Call>,
) -> Vec<(&'e str, &'e Call)> {
    let mut settled = Vec::with_capacity(mods.len());
    for (name, call) in mods {
        if name == "when"
            && let Some(holds) = condition_token(call).and_then(platform_holds)
            && let Some(inner) = variant_mods(call)
        {
            if holds {
                let inner = settle_platform_variants(inner, variants);
                for (_, c) in &inner {
                    if !variants.iter().any(|v| std::ptr::eq(*v, *c)) {
                        variants.push(c);
                    }
                }
                settled.extend(inner);
            }
            continue;
        }
        settled.push((name, call));
    }
    settled
}

/// Whether a statement of a stack's body draws a view that fills the stack's width
/// (`.frame(width: .full)` on it).
fn fills_width(stmt: &Stmt) -> bool {
    let StmtKind::Expr(e) = &stmt.kind else { return false };
    let mut at = e;
    loop {
        match &at.kind {
            ExprKind::Call(call) => {
                if let ExprKind::Field(inner, name) = &call.callee.kind {
                    if name.name == "frame"
                        && call.args.iter().any(|a| {
                            a.label.as_ref().is_some_and(|l| l.name == "width")
                                && matches!(&a.value.kind, ExprKind::ImplicitMember(m) if m.name == "full")
                        })
                    {
                        return true;
                    }
                    at = inner;
                } else {
                    return false;
                }
            }
            ExprKind::Paren(inner) => at = inner,
            _ => return false,
        }
    }
}

/// The built-in nodes the runtime draws (BloomUI's names, as Bloom writes them).
/// The built-in members a Swift spelling names (the checker's `swift_builtin`: `hasPrefix` is
/// `startsWith`, `components(separatedBy:)` `split`, `element(at:)` `at`), which the runtime
/// spells by these names.
const SWIFT_SPELLED: &[&str] =
    &["startsWith", "endsWith", "split", "replace", "find", "findIndex", "indexOf", "any", "all", "at"];

const NODES: &[&str] = &[
    "Text",
    // A segmented control and its options (`Segmented.kt`).
    "Segmented",
    "Option",
    // One choice of its options, as rows, cards, chips or swatches (`RadioGroup.kt`).
    "RadioGroup",
    // Pages side by side, swiped one at a time (`Pager.kt`).
    "Pager",
    // A select's pill and its list of options (`Picker.kt`).
    "Picker",
    // The command palette: a search field over the commands it filters (`Command.kt`).
    "Command",
    "CommandGroup",
    "CommandItem",
    // A shortcut's hint, a pill for each chord (`Kbd.kt`).
    "Kbd",
    // A contribution graph: weeks of days coloured by their counts (`ActivityHeatmap.kt`).
    "ActivityHeatmap",
    // A rating on a 5 scale: a star or five, the value and its count (`Rating.kt`).
    "Rating",
    // A table of columns and rows (`Table.kt`).
    "Table",
    "TableHeader",
    "TableColumn",
    "TableBody",
    "TableRow",
    "TableCell",
    // A trail of pages to the current one (`Breadcrumb.kt`).
    "Breadcrumb",
    "BreadcrumbItem",
    // Sections that open and close under their headings (`Accordion.kt`).
    "Accordion",
    "AccordionItem",
    "AccordionTrigger",
    "AccordionContent",
    "Icon",
    "IconCircle",
    // A grouped row's leading badge: the tone's fill on a 28 disc (`Views.kt`).
    "GroupedSectionIcon",
    "Avatar",
    "AvatarGroup",
    "Image",
    "Spacer",
    "EmptyView",
    "ProgressView",
    // `Loading()` is `ProgressView()` (`Shapes.kt`).
    "Loading",
    // Bloom's spinner glyph alone, and a silhouette as a picture (`Shapes.kt`).
    "SpinnerIcon",
    "Shape",
    "Toggle",
    "Checkbox",
    // A value chosen along a track (`Slider.kt`), a settings row's value field (`Settings.kt`) and a choice's radio mark (`Checkbox.kt`).
    "Slider",
    "SettingsValue",
    "RadioIndicator",
    "TextField",
    "Search",
    "SecureField",
    "Field",
    "Label",
    "InputOtp",
    "DatePicker",
    // A typed time of day (`DatePicker.kt`'s `TimeField`).
    "TimeField",
    "Admonition",
    "Search",
    "Button",
    "VStack",
    "HStack",
    "ZStack",
    "ScrollView",
    "ScrollArea",
    "VirtualList",
    "List",
    "GroupedSection",
    "GroupedSectionItem",
    "SettingsSection",
    "SettingsSelect",
    "DetentTrack",
    "ComposerFocusLayout",
    "KeyboardOverlay",
    "PowerSelector",
    "Grid",
    "ActionBar",
    "Action",
    "NavigationStack",
    "NavigationLink",
    "NavigationPanel",
    "Divider",
    "Tabs",
    "TabItem",
    "Video",
    // A Lottie animation (`Lottie.kt`): Oxy's stickers.
    "PeerVideo",
    "Lottie",
    // Bloom's map markers (`MapMarkers.kt`): a price pill and a cluster's count, `MapView`'s.
    "MapPriceMarker",
    "MapClusterMarker",
    "LinearGradient",
    "RadialGradient",
    "EdgeScrim",
    "SVGIcon",
    "FollowButton",
    "RawText",
    "TextEditor",
    "AiChatShell",
    "SuggestionStack",
    "PortableComposer",
    "Menu",
    "ContextMenu",
    "HoldPicker",
    "HoldOption",
    "MessageContextMenu",
    "Row",
    "Card",
    // A card's header, body and footer, its title and description (`Card.kt`).
    "CardHeader",
    "CardBody",
    "CardFooter",
    "CardTitle",
    "CardDescription",
    // Chips in a row that scrolls sideways (`Display.kt`), and children shown while a binding says so (`Collapsible.kt`); a grouped
    // section's rows the same way (`Views.kt`'s `GroupedSectionCollapse`).
    "ChipRow",
    "Collapsible",
    "GroupedSectionCollapse",
    // A bubble of words while a finger holds its trigger, `.help`'s (`Help.kt`).
    "Tooltip",
    "ListItem",
    "Section",
    "Submenu",
    "Item",
    "ErrorBoundary",
    "TrustBadge",
    "ButtonGroup",
    "FAB",
    "BottomToolbar",
    "ToolbarGroup",
    "AgentAvatar",
    "AgentAvatarSelection",
    "ChatEmptyState",
    // A product's plans and the chosen one's price, benefits and purchase action (`SubscriptionPlans.kt`).
    "SubscriptionPlans",
    "ComposerBanner",
    "SuggestionList",
    "MessageBubble",
    "ImageMessage",
    "TypingBubble",
    "Markdown",
    "Skeleton",
    "SkeletonGroup",
    "Badge",
    "Chip",
    "EmptyState",
    "StatBar",
    "SplitBar",
    "Meter",
    "ProgressBar",
    // The share as an arc of a circle (`Display.kt`'s `MeterRing`).
    "MeterRing",
    "ProgressRing",
    // A task's progress round the outline of the box it covers (`Display.kt`'s `ProgressOutline`).
    "ProgressOutline",
    "Sparkline",
    // A cartesian chart's plot (`ChartPlot.kt`): its series' areas and lines, the grid, the hovered category.
    "ChartPlot",
    "CappedChipRow",
    "SortableChipRow",
    "SortableChip",
    "AmbientField",
    "AiChatUserMessage",
    "AiChatAssistantMessage",
    "AiChatMessageLine",
    "SocialButton",
    // A phone number and its country's calling code (`PhoneInput.kt`).
    "PhoneInput",
    // A text field's shell around a control and its addons (`InputGroup.kt`).
    "InputGroup",
    "InputGroupAddon",
    // BloomUI's Deck: its row, panels, cards, separators, grip and add slot (`Deck.kt`).
    "DeckRow",
    "DeckPanel",
    "DeckPart",
    "DeckSeparator",
    "DeckPartSeparator",
    "DeckHandle",
    "DeckAdd",
    // The separator between two panes that resizes them (`ResizeHandle.kt`).
    "ResizeHandle",
];

/// A modifier's category, from the spec (`modifierCategories`): `node` when it is an option
/// of its node's own implementation.
fn category(name: &str) -> &'static str {
    bloom_language_compiler::spec::MODIFIER_CATEGORIES
        .iter()
        .find(|(m, _)| *m == name)
        .map_or("node", |(_, c)| c)
}

/// A modifier drawn around any node: a layout or paint modifier (by the spec's category), a
/// `Modifier` extension of the runtime (`Modifier.bloomPadding`). Text traits, environment
/// values and a node's own options are its parameters.
fn universal(name: &str) -> bool {
    // Of the motion modifiers, `.scrollLinked` (the view's transform and opacity through the scroll)
    // and `.rotation` (a turn in its draw layer, about the chain's `.anchor`) are the ones the
    // runtime draws on any view; `scale` and `anchor` alone are not yet.
    name == "onTapGesture"
        || matches!(name, "disabled" | "testID" | "liveRegion" | "accessibilityState" | "onLayout")
        // The room a top toolbar's action may grow to (`Modifier.bloomOnToolbarRoom`, Chrome.kt), on any view.
        || name == "onToolbarRoom"
        || matches!(category(name), "layout" | "paint")
        || (category(name) == "motion" && matches!(name, "scrollLinked" | "rotation" | "scale"))
        || name == "allowsHitTesting"
        // A press told as it goes down and comes up (`LayerGestures.kt`), on any view.
        || matches!(name, "onPressingChanged" | "selectionItem" | "onSelectionDrag")
        // The device shaken while the view is drawn (`LayerGestures.kt`, the accelerometer), on any view.
        || name == "onShake"
        // A pointer coming over the view and leaving it (a mouse or a stylus held above the screen), on any view.
        || name == "onHover"
        // A single tap given where it went down (`Modifiers.kt`'s `bloomOnTap`), on any view.
        || name == "onTap"
        // The D-pad's focus and the remote's keys (`Focus.kt`, `docs/tv.mdx`), on any view.
        || matches!(
            name,
            "focusable"
                | "focusSection"
                | "defaultFocus"
                | "onMoveCommand"
                | "onPlayPauseCommand"
                | "onExitCommand"
                | "onFocusChange"
                // `.focused($on)` on a view that is not a field (a field's is its own, `node_owns`): `bloomFocused`.
                | "focused"
        )
        // A screensaver's helpers (`Screensaver.kt`, docs/screensaver.mdx): the screen kept on while the view is drawn, and its drift.
        || matches!(name, "keepAwake" | "burnInDrift")
        // A shell's own layer (an `AppShell` corner) steps aside for a full-screen route (`BottomToolbar.kt`, toolbar contract §10).
        || name == "stepsAsideForFullScreen"
        // SwiftUI's `.rotationEffect(_:anchor:)` and `.rotation3DEffect(_:axis:anchor:perspective:)`, as written (the native
        // tree's form).
        || matches!(name, "rotationEffect" | "rotation3DEffect")
}

/// `.toastHost()`: what is drawn, in the runtime's `BloomToastHost` (sized as it is), which draws the toasts while it is the host in front.
fn toast_host_around(drawn: String, indent: usize) -> String {
    let p = pad(indent);
    let inner: String = drawn.lines().map(|l| format!("  {l}\n")).collect();
    format!("{p}BloomToastHost {{\n{inner}{p}}}\n")
}

/// Whether `.name(…)` applies to a `Group`, which has no box: an effect beside its views (`.task`, `.onAppear`, `.onChange`), what
/// it presents after them, a scope around them (a colour, an environment value, haptics, an identity), the document's title, a key
/// shortcut that runs its own action, or what Android draws nothing for. Anything else needs a box, and is reported on a group.
fn group_applies(name: &str) -> bool {
    matches!(
        name,
        "task"
            | "onAppear"
            | "onChange"
            | "sheet"
            | "dialog"
            | "fullScreenCover"
            | "environment"
            | "controlSize"
            | "rootToolbarLeading"
            | "rootToolbarTrailing"
            | "replacesRootToolbarLeading"
            | "haptics"
            | "colorPreset"
            | "seed"
            | "colorScope"
            | "secondarySeed"
            | "tertiarySeed"
            | "colorVariant"
            | "contrast"
            | "imageSeed"
            | "colorPalette"
            | "id"
            | "keyboardShortcut"
            | "documentTitle"
            | "documentMeta"
            | "documentLink"
            | "documentLanguage"
            | "documentStructuredData"
            | "cursor"
            | "sticky"
            | "panelGap"
            | "expandedPanel"
            | "matchedGeometry"
    )
}

/// Whether `node`'s runtime takes `.label(…)` as its own parameter (the text it draws or announces
/// itself) rather than as the view's content description. A `FAB`'s is the floating action's own
/// content description (`FAB(label:)`). `Toggle`'s is the switch's own
/// accessibility label (`Toggle(…).label("Sync")`, as SettingsSection's rows write it), and a
/// `TrustBadge`'s names its button. An `Icon`'s is its own content description
/// (`Icon(.moreFill).label("More")`, the menu trigger's). A `Button` of content
/// (`Button(Icon(.search)).label("Search")`) takes its own too; a `Button("Send")`'s is the view's
/// (the arm reads the call).
fn owns_label(node: &str, name: &str) -> bool {
    name == "label"
        && matches!(
            node,
            "EmptyState"
                | "FAB"
                | "Icon"
                | "Sparkline"
                | "SkeletonGroup"
                | "Toggle"
                | "Slider"
                | "TrustBadge"
                | "TypingBubble"
                | "AgentAvatar"
                | "AgentAvatarSelection"
                | "DeckHandle"
                // A resize handle names its separator, "Resize panels" when the app names it nothing.
                | "ResizeHandle"
                // A select's `.label` names its pill and its list.
                | "Picker"
        )
}

/// Whether `node` gives the universal modifier `name` a meaning of its own, as its parameter
/// (`GroupedSection(…).title("General")`), rather than the screen's.
fn node_owns(node: &str, name: &str) -> bool {
    matches!(
        (node, name),
        ("GroupedSection" | "GroupedSectionItem" | "Section", "title")
            // A form control's disabled state is its own paint (the quiet text, no dimming), and a
            // field hands it to its control; a menu row's is its own (no press, the quiet text).
            | ("TextField" | "SecureField" | "TextEditor" | "Search" | "InputOtp" | "DatePicker" | "TimeField" | "SettingsSelect" | "Field" | "Label" | "Item" | "Submenu" | "Checkbox" | "Slider" | "RadioIndicator", "disabled")
            // A Button's disabled state is its own paint too: the one glass base in the palette's disabled tint, its label the quiet
            // text, no dimming (the web's `.bl-button:disabled`, the original's disabled paint).
            | ("Button", "disabled")
            // A field's focus is its own (the text input's, the keyboard's), the binding its parameter.
            | ("TextField" | "SecureField" | "TextEditor" | "Search", "focused")
            // A list row dims itself and takes no press.
            | ("Row", "disabled" | "subtitle")
            // A select's disabled state is its pill's (no press, the quiet ink), an option's its row's (faded, chooses nothing),
            // a breadcrumb item's its own (no press, half its ink).
            | ("Picker" | "Option" | "BreadcrumbItem", "disabled")
            // A palette command's second line and its disabled state are its row's (shown, skipped, takes no press).
            | ("CommandItem", "subtitle" | "disabled")
            | ("GroupedSectionItem", "disabled")
            // A menu's `.label` names it (not the screen's chrome); a menu row's `.subtitle` is its own.
            | ("Menu", "label")
            | ("Menu", "menuWidth")
            | ("Item", "subtitle")
            // The style of the tab bar a stack draws: the stack's own option.
            | ("NavigationStack", "tabBarStyle")
            // A card's padding is inside its fill and border (React Native's style), and its
            // `.clipped()` clips its content to its corner, not its shadow.
            | ("Card", "padding" | "clipped")
            // A list row dims itself and takes no press; its `.label` is its name.
            | ("ListItem", "disabled" | "label" | "subtitle")
            // A sortable chip row's disabled stops its drag, keys and actions; its chips keep their own presses and paint.
            | ("SortableChipRow", "disabled")
            // A search's `.label` is its name and its placeholder (Bloom's `label` prop).
            | ("Search", "label")
            // A phone number's disabled reaches both its halves, the number and the country.
            | ("PhoneInput", "disabled")
            // An input group's disabled reaches every field in it (`LocalInputGroup`), and paints its shell.
            | ("InputGroup", "disabled")
    )
}

/// The token class an implicit member is read from, by the modifier or argument it is in.
fn token_class(node: &str, param: &str) -> &'static str {
    match (node, param) {
        (_, "spacing" | "horizontalSpacing" | "verticalSpacing") => "Space",
        // `.colorPreset(.gemies)` and `.colorScope(.dark)`: the runtime's own enums (`ColorScope`).
        (_, "colorPreset") => "ColorPreset",
        (_, "colorScope") => "ColorScopeMode",
        (_, "colorVariant") => "ColorVariant",
        ("HStack", "alignment" | "align") => "VAlign",
        ("VStack", "alignment" | "align") => "HAlign",
        ("ZStack", "alignment") => "Align",
        ("HStack" | "VStack", "justify") => "Justify",
        // A table column's (or cell's) width: a rung of the space scale or `.fit`; its alignment across; its sort order.
        ("TableColumn" | "TableCell", "width") => "Length",
        ("TableColumn" | "TableCell", "alignment" | "align") => "HAlign",
        ("TableColumn", "sort") => "TableSort",
        // A table's look (spec `tableStyle`): its own, or the dashboard's inset rows.
        ("Table", "style") => "TableStyle",
        // A settings section's label inset, a rung of the space scale.
        ("SettingsSection", "inset") => "Space",
        // A grid's narrowest cell (a rung of the space scale) and its flow (spec `gridFlow`).
        ("Grid", "minCellWidth") => "Space",
        ("Grid", "flow") => "GridFlow",
        // A grouped section's card fill and what sets its rows apart (spec `groupedSectionStyle`,
        // `groupedSeparator`).
        ("GroupedSection", "style") => "GroupedSectionStyle",
        ("GroupedSection", "separator") => "GroupedSeparator",
        (_, "font") => "Font",
        (_, "foregroundStyle") | (_, "foreground") | (_, "background") => "Colors",
        ("Avatar" | "AvatarGroup", "size") => "AvatarSize",
        ("AvatarGroup", "ringColor") => "Colors",
        ("Avatar", "shape") => "AvatarShape",
        // An initials disc's tint (spec `avatarColor`), the runtime's `AvatarColor`.
        ("Avatar", "tint") => "AvatarColor",
        ("AvatarGroup", "layout") => "AvatarGroupLayout",
        ("AvatarGroup", "overflow") => "AvatarGroupOverflow",
        ("AvatarGroup", "motion") => "AvatarMotion",
        ("Menu" | "SettingsSelect", "menuStyle") => "MenuStyle",
        ("NavigationStack", "tabBarStyle") => "BottomBarStyle",
        ("Item" | "Submenu" | "Button", "iconSize") => "IconSize",
        ("Item" | "Submenu", "iconForeground") => "Colors",
        ("Icon" | "IconCircle", "size") => "IconSize",
        ("GroupedSectionIcon", "tint") => "Colors",
        ("AgentAvatar" | "AgentAvatarSelection", "size") => "AvatarSize",
        ("AgentAvatar", "mood") => "AvatarMood",
        ("ComposerBanner", "tint") => "Colors",
        // A radio swatch's colour is a role of the theme (`RadioGroup(…).style(.swatch)`'s options).
        ("Option", "tint") => "Colors",
        ("MessageBubble", "groupPosition") => "MessagePosition",
        ("MessageBubble", "mediaFit") => "MessageMediaFit",
        ("Markdown", "size") => "MarkdownSize",
        ("Badge", "size") => "BadgeSize",
        ("Chip", "size") => "ChipSize",
        ("Badge", "style") => "BadgeStyle",
        // Where an attached badge sits on its view (`BloomBadged`, `Display.kt`).
        ("Badge", "placement") => "BadgePlacement",
        ("MapPriceMarker" | "MapClusterMarker", "style") => "MapMarkerState",
        ("MapPriceMarker", "size") => "MapPriceMarkerSize",
        ("Chip", "style") => "ChipStyle",
        ("Segmented", "style") => "SegmentedStyle",
        ("Pager", "pageTransition") => "PageTransition",
        ("EmptyState", "style") => "EmptyStateStyle",
        ("EmptyState", "media") => "EmptyStateMedia",
        // A meter's colours are the theme's roles, its thickness a rung of the space scale; a
        // sparkline's tone and curve are the runtime's own enums.
        ("StatBar" | "SplitBar" | "Meter" | "ProgressBar", "tint" | "trackTint") => "Colors",
        // A contribution graph's empty day and its steps.
        ("ActivityHeatmap", "emptyTint" | "colorScale") => "Colors",
        ("StatBar" | "SplitBar" | "Meter" | "ProgressBar", "thickness") => "Space",
        ("MeterRing" | "ProgressRing", "tint" | "trackTint" | "backdrop") => "Colors",
        ("MeterRing" | "ProgressRing", "thickness" | "size") => "Space",
        ("ProgressOutline", "tint") => "Colors",
        ("ProgressOutline", "thickness") => "Space",
        ("ProgressOutline", "cornerRadius") => "Corner",
        ("Sparkline", "tint") => "SparklineTone",
        ("Sparkline", "shape") => "ChartShape",
        ("ChartPlot", "style") => "ChartPlotStyle",
        // A resize handle's look (`ResizeHandle.kt`), and its strip's depth, a rung of the space scale.
        ("ResizeHandle", "style") => "ResizeHandleStyle",
        ("ResizeHandle", "thickness") => "Space",
        ("ChartPlot", "shape") => "ChartShape",
        // A price's tone: up, down or neither, a sparkline's.
        ("ChartPlot", "tint") => "SparklineTone",
        // How a text's change rolls (`RollingText`).
        ("Text", "contentTransition") => "ContentTransition",
        ("SpinnerIcon", "tint") | ("Shape", "fill" | "stroke") => "Colors",
        // A slider's colours are the theme's roles, its rail and thumb a rung of the space scale.
        ("Slider", "fillTint" | "trackTint" | "thumbTint") => "Colors",
        ("Slider", "thickness" | "thumbSize") => "Space",
        ("SpinnerIcon", "size") => "IconSize",
        ("Shape", "size") => "Space",
        ("FollowButton", "size") => "FollowButtonSize",
        // A Button's own scale (ADR 0015): compact, regular, large, then the older rungs.
        ("Button", "size" | "controlSize") => "ButtonSize",
        ("Tooltip", "size") => "TooltipSize",
        (_, "size") | (_, "controlSize") => "ControlSize",
        ("Button" | "FollowButton", "style" | "buttonStyle") => "ButtonStyle",
        ("Button", "linkTone") => "LinkTone",
        ("SocialButton", "style") => "SocialButtonStyle",
        ("SocialButton", "intent") => "SocialIntent",
        ("Button", "shape") => "ButtonShape",
        ("TextField" | "SecureField", "shape") => "FieldShape",
        ("Tabs", "style") => "TabsStyle",
        ("Tabs", "pressOpenTab") => "PressOpenTab",
        // `.separator(.none)`: the underline strip without its baseline (spec `groupedSeparator`, Tabs' params).
        ("Tabs", "separator") => "GroupedSeparator",
        ("Card", "style") => "CardStyle",
        ("Card", "radius") => "Corner",
        ("Card", "elevation") => "CardElevation",
        ("Card", "outline") => "CardBorder",
        ("ListItem", "density") => "ListItemDensity",
        ("ListItem", "supportingLines") => "ListItemLines",
        (_, "contentFit") => "ContentFit",
        (_, "textAlign") => "TextAlignment",
        (_, "textCase") => "TextCase",
        (_, "truncation") => "Truncation",
        (_, "wordBreak") => "WordBreak",
        (_, "textBoxTrim") => "TextBoxTrim",
        ("ChipRow", "contentInset" | "ringInset") => "Space",
        ("Tooltip", "side") => "TooltipSide",
        (_, "tracking") => "Tracking",
        ("LinearGradient" | "RadialGradient", "color") => "Colors",
        ("LinearGradient" | "RadialGradient", "anchor") => "Anchor",
        ("EdgeScrim", "color") => "Colors",
        ("Video", "videoGravity") => "VideoGravity",
        ("Video", "controls") => "VideoControls",
        (_, "corner") => "Corner",
        (_, "rotation") => "Rotation",
        (_, "liveRegion") => "LiveRegion",
        // `ActionBar.tint`: the bar's surface (`engagementBarTone`), not an action's tone.
        ("ActionBar", "tint") => "EngagementBarTone",
        ("Divider", "tint") => "Colors",
        (_, "tint") => "Tone",
        (_, "icon" | "trailingIcon") => "Icons",
        (_, "edge") => "Edge",
        ("BottomBar", "style") => "BottomBarStyle",
        ("TopToolbar" | "BottomToolbar", "presentation") => "TopToolbarPresentation",
        (_, "scale") => "Scale",
        (_, "topToolbarPlacement") => "ChromePlacement",
        (_, "titleReveal") => "TitleReveal",
        ("TopToolbar", "tone") => "TopToolbarTone",
        ("Loading", "style") => "LoadingStyle",
        (_, "titleLayout") => "TitleLayout",
        ("TopToolbar", "titleDisplay") => "TitleDisplay",
        (_, "titleAppearance") => "TitleAppearance",
        (_, "scrollEdge") => "ScrollEdge",
        (_, "length") => "Length",
        (_, "weight") => "Weight",
        (_, "leading") => "Leading",
        (_, "borderColor") => "Colors",
        (_, "borderWidth") => "BorderWidth",
        (_, "borderEdge") => "BorderEdge",
        (_, "cornerSide") => "CornerSide",
        (_, "scrollAnchor") => "ScrollAnchor",
        (_, "axis") => "Axis",
        // The text inputs' and form nodes' own tokens (spec `enums`).
        (_, "keyboard") => "Keyboard",
        (_, "inputMode") => "InputMode",
        (_, "autocapitalize") => "Autocapitalize",
        (_, "contentType") => "ContentType",
        (_, "textContentType") => "TextContentType",
        (_, "submitLabel") => "SubmitLabel",
        ("InputOtp", "characters") => "OtpCharacters",
        ("Divider", "lineStyle") => "DividerStyle",
        ("Divider", "align") => "DividerAlign",
        ("Admonition", "style") => "AdmonitionStyle",
        (_, "alignSelf") => "SelfAlign",
        _ => "Tokens",
    }
}

impl<'a> Emitter<'a> {
    // Navigation is supplied by the runtime. Its environment keys are available even
    // though its Bloom declarations are not compiled into the application's package.
    fn environment_package(&self, key: &str) -> Option<&str> {
        self.decls
            .env_keys
            .get(key)
            .map(String::as_str)
            .or_else(|| matches!(key, "adaptiveControls" | "adaptiveGalleries").then_some("so.oxy.bloom.ui"))
    }

    fn new(decls: &'a Decls, file: &'a SourceFile) -> Self {
        Emitter {
            decls,
            file,
            problems: Vec::new(),
            in_item_transition: false,
            needs_scope: false,
            locals: vec![HashMap::new()],
            shorthand_it: false,
            rotation_anchor: None,
            fresh: 0,
            scopes: Vec::new(),
            actor: false,
            main_actor: false,
            deferred: HashSet::new(),
            return_label: None,
            implicit_types: BTreeSet::new(),
            scoped_program: false,
            runs_mode: false,
            run_lets: HashSet::new(),
            view_methods: HashSet::new(),
            view_method_params: HashMap::new(),
            effect_body: None,
            modifier_content: None,
            owner_generics: Vec::new(),
            binding_props: Default::default(),
            class_states: Default::default(),
            value_states: Default::default(),
            dropped_refs: Default::default(),
            package: String::new(),
            private_names: Vec::new(),
            codecs: HashMap::new(),
            hoisted: String::new(),
            static_owner: None,
            island: None,
            island_target: false,
            group_each: None,
            for_body_modifier: None,
            widget: false,
            root_views: Vec::new(),
            app_root: false,
            cow: kotlin_copy_on_write(&file.lowered, &file.checked),
            inout_params: Default::default(),
            nullable_bindings: Default::default(),
            inout_boxes: HashMap::new(),
            boxed_target: None,
            init_mode: None,
            class_has_init: false,
            this_class: None,
            in_launch: 0,
            nest: Vec::new(),
            chained: HashMap::new(),
            view_lets: HashMap::new(),
            view_states: Vec::new(),
            node_variants: Vec::new(),
            toolbar_items: None,
            text_tokens: false,
            text_heading: false,
            lowered_fn: false,
            type_subst: HashMap::new(),
            assoc_scope: Vec::new(),
            observed_stores: HashMap::new(),
            class_fields: HashSet::new(),
            optional_view_fn: false,
            binding_closure: false,
            shadowing_labels: HashSet::new(),
            in_class_init: false,
            annotate_closure: None,
            closure_arity: None,
            ext_where: Vec::new(),
            unsafe_variance: Vec::new(),
            fn_body: false,
            view_fn: false,
            in_view: false,
            async_scope: false,
        }
    }

    /// A type's name as the checker names it: within a nested declaration, qualified by the
    /// types around it (`HourCycle` in `Locale` is `Locale.HourCycle`).
    fn qualified(&self, ty: &str) -> String {
        match self.nest.last() {
            Some(outer) => format!("{outer}.{ty}"),
            None => ty.to_string(),
        }
    }

    /// A `URL` (or `URL?`) as the text the runtime's media views load (`absoluteString`).
    fn url_text(&mut self, e: &Expr) -> String {
        let v = self.expr(e);
        match self.ty_of(e) {
            Some(Ty::Option(_)) => format!("{v}?.absoluteString"),
            Some(Ty::Str | Ty::Strings(_)) => v,
            _ => format!("{v}.absoluteString"),
        }
    }

    /// `\.a.b` (Swift's key path, `Ty::KeyPath`): the runtime's `KeyPath`, its field's name and
    /// its read, and, for a `WritableKeyPath` (a `var` field's), its write: the root's copy with
    /// the field changed, nested along the path.
    fn key_path(&mut self, e: &Expr, path: &[Ident], chained: &[bool]) -> String {
        let names: Vec<String> = path.iter().map(|i| kw(&i.name)).collect();
        // `\.editor?.handle`: each segment read through `?.` as written.
        let dot = |i: usize| if chained.get(i).copied().unwrap_or(false) { "?." } else { "." };
        let mut reads = String::from("it");
        for (i, n) in names.iter().enumerate() {
            reads.push_str(dot(i));
            reads.push_str(n);
        }
        // `posts.map(\.title)` (`key_path_fns`): a function of the root.
        if self.file.checked.key_path_fns.contains(&e.id) {
            return format!("{{ {reads} }}");
        }
        let Some(Ty::KeyPath(root, value, writable)) = self.ty_of(e).cloned() else {
            return self.unsupported(e.span, "a key path whose type the checker did not give");
        };
        let (Some(root), Some(value)) = (self.kty(&root), self.kty(&value)) else {
            return self.unsupported(e.span, "a key path of this root or value type");
        };
        let name = path.iter().map(|i| i.name.as_str()).collect::<Vec<_>>().join(".");
        let read = format!("{{ {reads} }}");
        if !writable {
            return format!("KeyPath<{root}, {value}>(\"{name}\", {read})");
        }
        // `o.copy(a = o.a.copy(b = v))`, from the innermost field out.
        let mut write = "v".to_string();
        for depth in (0..names.len()).rev() {
            let mut base = String::from("o");
            for (i, n) in names[..depth].iter().enumerate() {
                base.push_str(dot(i));
                base.push_str(n);
            }
            write = format!("{base}{}copy({} = {write})", dot(depth), names[depth]);
        }
        format!("WritableKeyPath<{root}, {value}>(\"{name}\", {read}, {{ o, v -> {write} }})")
    }

    /// The Kotlin class of a record shape (`Origin::Record`'s def, named by its fields:
    /// `{ x: Int, y: Int }`): its fields' names and a hash of the whole shape, so two shapes with
    /// the same names and other types are two classes.
    fn record_class(name: &str) -> String {
        let mut hash: u32 = 0x811c_9dc5;
        for b in name.bytes() {
            hash = (hash ^ u32::from(b)).wrapping_mul(16_777_619);
        }
        let fields: String = name
            .trim_matches(|c| c == '{' || c == '}' || c == ' ')
            .split(", ")
            .filter_map(|f| f.split(':').next())
            .map(|f| {
                f.trim_end_matches('?').chars().filter(|c| c.is_ascii_alphanumeric()).collect::<String>()
            })
            .filter(|f| !f.is_empty())
            .take(4)
            .collect::<Vec<_>>()
            .join("_");
        format!("Record_{fields}_{:06x}", hash & 0xff_ffff)
    }

    /// Whether `def` is a record shape (a record literal's or an inline record type's).
    fn is_record(&self, def: bloom_lang::backend::DefId) -> bool {
        self.file.checked.defs.get(def).is_some_and(|d| d.origin == bloom_lang::backend::Origin::Record)
    }

    /// This file's record shapes not yet in `done`, as data classes (a field that may be absent,
    /// `FieldDefault::Undefined`, defaults to null).
    fn record_classes(&self, done: &mut std::collections::HashSet<String>) -> String {
        let mut out = String::new();
        for def in &self.file.checked.defs {
            if def.origin != bloom_lang::backend::Origin::Record || !def.generics.is_empty() {
                continue;
            }
            let class = Self::record_class(&def.name);
            if !done.insert(class.clone()) {
                continue;
            }
            let fields: Vec<String> = def
                .fields()
                .iter()
                .map(|f| {
                    let mut ty = self.kty(&f.ty).unwrap_or_else(|| "Any?".into());
                    let absent = f.default == bloom_lang::backend::FieldDefault::Undefined;
                    if absent && !ty.ends_with('?') {
                        ty = if ty.contains("->") { format!("({ty})?") } else { format!("{ty}?") };
                    }
                    let default = if absent { " = null" } else { "" };
                    format!("  val {}: {ty}{default},\n", ident(&f.name))
                })
                .collect();
            let _ = write!(
                out,
                "/** `{}` */\n@Immutable\ndata class {class}(\n{})\n\n",
                def.name,
                fields.concat()
            );
        }
        out
    }

    /// The record shape an inline record type names (`{ title: String, subtitle: String? }`): the
    /// checker's def with those fields, in order (by their Kotlin types too, when names repeat).
    fn record_type(&mut self, fields: &[(Ident, TypeExpr)]) -> Option<String> {
        let names: Vec<&str> = fields.iter().map(|(n, _)| n.name.as_str()).collect();
        let candidates: Vec<(String, Vec<Ty>)> = self
            .file
            .checked
            .defs
            .iter()
            .filter(|d| d.origin == bloom_lang::backend::Origin::Record)
            .filter(|d| d.fields().iter().map(|f| f.name.as_str()).eq(names.iter().copied()))
            .map(|d| (d.name.clone(), d.fields().iter().map(|f| f.ty.clone()).collect()))
            .collect();
        if candidates.len() <= 1 {
            return candidates.first().map(|(n, _)| Self::record_class(n));
        }
        let wanted: Vec<String> = fields.iter().map(|(_, t)| self.ty(t)).collect();
        candidates
            .iter()
            .find(|(_, tys)| {
                tys.iter().zip(&wanted).all(|(t, w)| {
                    self.kty(t).is_some_and(|k| k.trim_end_matches('?') == w.trim_end_matches('?'))
                })
            })
            .map(|(n, _)| Self::record_class(n))
    }

    /// A record literal (`{ a: 1, ..b }`), as the type the checker gave it: a declared struct's
    /// constructor, or a record shape's class, with named arguments; spreading a value of the
    /// same struct is its `copy`, of another its fields.
    fn record_literal(&mut self, e: &Expr, entries: &[RecordEntry]) -> String {
        let Some(Ty::Adt(def, _)) = self.ty_of(e).cloned() else {
            return self.unsupported(e.span, "a record literal of this type");
        };
        let Some(d) = self.file.checked.defs.get(def).cloned() else {
            return self.unsupported(e.span, "a record literal of this type");
        };
        let class = if d.origin == bloom_lang::backend::Origin::Record {
            Self::record_class(&d.name)
        } else {
            d.name.clone()
        };
        let given: Vec<(String, String)> = entries
            .iter()
            .filter_map(|en| match en {
                RecordEntry::Field { key, value } => Some((key.name.clone(), value)),
                RecordEntry::Spread(_) => None,
            })
            .map(|(k, v)| (k, self.expr(v)))
            .collect();
        let spreads: Vec<&Expr> = entries
            .iter()
            .filter_map(|en| match en {
                RecordEntry::Spread(v) => Some(v),
                RecordEntry::Field { .. } => None,
            })
            .collect();
        let named = |pairs: &[(String, String)]| -> String {
            pairs.iter().map(|(k, v)| format!("{} = {v}", ident(k))).collect::<Vec<_>>().join(", ")
        };
        match spreads.as_slice() {
            [] => format!("{class}({})", named(&given)),
            [spread] => {
                let same = matches!(self.ty_of(spread), Some(Ty::Adt(sd, _)) if *sd == def);
                let s = self.expr(spread);
                if same {
                    return format!("{s}.copy({})", named(&given));
                }
                // Another type's fields, then the written ones over them.
                let theirs: Vec<String> = match self.ty_of(spread) {
                    Some(Ty::Adt(sd, _)) => self
                        .file
                        .checked
                        .defs
                        .get(*sd)
                        .map(|x| x.fields().iter().map(|f| f.name.clone()).collect())
                        .unwrap_or_default(),
                    _ => Vec::new(),
                };
                self.fresh += 1;
                let tmp = format!("spread{}", self.fresh);
                let mut pairs: Vec<(String, String)> = Vec::new();
                for f in d.fields() {
                    if let Some((_, v)) = given.iter().rev().find(|(k, _)| *k == f.name) {
                        pairs.push((f.name.clone(), v.clone()));
                    } else if theirs.contains(&f.name) {
                        pairs.push((f.name.clone(), format!("{tmp}.{}", ident(&f.name))));
                    }
                }
                format!("kotlin.run {{ val {tmp} = {s}; {class}({}) }}", named(&pairs))
            }
            _ => self.unsupported(e.span, "a record literal with more than one spread"),
        }
    }

    /// A struct passed where a record shape with fewer fields is wanted (the checker's `widened`):
    /// the record of its fields.
    fn widened(&mut self, value: String, target: &Ty) -> String {
        let Ty::Adt(def, _) = target else { return value };
        let Some(d) =
            self.file.checked.defs.get(*def).filter(|d| d.origin == bloom_lang::backend::Origin::Record)
        else {
            return value;
        };
        let class = Self::record_class(&d.name);
        self.fresh += 1;
        let w = format!("wide{}", self.fresh);
        let fields: Vec<String> =
            d.fields().iter().map(|f| format!("{n} = {w}.{n}", n = ident(&f.name))).collect();
        format!("kotlin.run {{ val {w} = {value}; {class}({}) }}", fields.join(", "))
    }

    /// The value an `init` gives at a `return` (or its end).
    fn init_result(&self) -> String {
        let Some(mode) = &self.init_mode else { unreachable!("in an init") };
        if mode.whole {
            "self".into()
        } else {
            let args: Vec<String> =
                mode.fields.iter().map(|f| format!("{} = {}", kw(f), mode.local(f))).collect();
            format!("{}({})", mode.owner, args.join(", "))
        }
    }

    /// An `init` of a struct, an enum or a built-in type (Swift's): a factory named as the checker
    /// lowers it (`Temperature$$init$fahrenheit`, Kotlin's `Temperature__init_fahrenheit`), which
    /// makes the value as Swift's definite initialization does. An `init?` gives `T?`.
    fn init_func(&mut self, owner: &str, f: &FnDecl, vis: &str, indent: usize) -> String {
        let labels: Vec<String> =
            f.params.iter().map(|p| crate::param_info(p, true).label.unwrap_or_else(|| "_".into())).collect();
        let name = static_name(&crate::init_name(owner, labels.iter().map(|l| Some(l.as_str()))));
        // A generic struct's value names its type parameters (`QuerySpec<T>`), which the function takes (`fun <T> QuerySpec__init…`).
        let generics = self
            .file
            .ast
            .items
            .iter()
            .find_map(|i| match &i.kind {
                ItemKind::Struct(st) if st.name.name == owner => Some(Self::generics(&st.generics)),
                _ => None,
            })
            .unwrap_or_default();
        let owner_ty = format!("{owner}{generics}");
        let ret = if f.ret.is_some() { format!("{owner_ty}?") } else { owner_ty.clone() };
        // The owner's def: the one with its fields (a file read inside an import cycle can hold another of the same name with none).
        let def = self
            .file
            .checked
            .defs
            .iter()
            .filter(|d| d.name == owner && d.class.is_none())
            .max_by_key(|d| d.fields().len())
            .cloned();
        let fields: Vec<bloom_lang::backend::FieldDef> = def.map(|d| d.fields().to_vec()).unwrap_or_default();
        let mut whole = fields.is_empty();
        for stmt in &f.body.stmts {
            bloom_lang::analysis::walk_stmt(stmt, &mut |node| {
                if let bloom_lang::analysis::Node::Stmt(Stmt { kind: StmtKind::Assign(a), .. }) = node
                    && matches!(&a.target.kind, ExprKind::Name(n) if n == "self")
                {
                    whole = true;
                }
            });
        }
        // The owner's stored fields as its declaration writes them (their types and defaults).
        let declared: Vec<(String, Option<TypeExpr>, Option<Expr>)> = self
            .file
            .ast
            .items
            .iter()
            .find_map(|i| match &i.kind {
                ItemKind::Struct(st) if st.name.name == owner => Some(
                    st.fields
                        .iter()
                        .map(|f| (f.name.name.clone(), Some(f.ty.clone()), f.default.clone()))
                        .collect(),
                ),
                _ => None,
            })
            .unwrap_or_default();
        let p = pad(indent + 1);
        let mut head = String::new();
        let clash: HashSet<String> = f
            .params
            .iter()
            .flat_map(|q| [Some(q.name.name.clone()), q.label.as_ref().map(|l| l.name.clone())])
            .flatten()
            .filter(|n| fields.iter().any(|f| f.name == *n))
            .collect();
        // A struct with no fields and no generics is a `data object` (`struct_decl`): `self` is that
        // one value, there is nothing to assign it, and an explicit `init() {}` returns it.
        let object = fields.is_empty()
            && self.file.ast.items.iter().any(|i| {
                matches!(&i.kind, ItemKind::Struct(st) if st.name.name == owner && st.generics.is_empty())
            });
        if whole && object {
            let _ = writeln!(head, "{p}var self: {owner} = {owner}");
        } else if whole {
            let _ = writeln!(head, "{p}var self: {owner_ty}");
        } else {
            for field in &fields {
                let written = declared.iter().find(|(n, _, _)| *n == field.name);
                let ty = match written.and_then(|(_, t, _)| t.as_ref()) {
                    Some(t) => self.ty(t),
                    None => self.kty(&field.ty).unwrap_or_else(|| "Any?".into()),
                };
                let default = match (written.and_then(|(_, _, v)| v.as_ref()), &field.default) {
                    (Some(v), _) => format!(" = {}", self.expr(v)),
                    (None, bloom_lang::backend::FieldDefault::Literal(text)) => format!(" = {text}"),
                    _ => String::new(),
                };
                let local =
                    if clash.contains(&field.name) { format!("{}_", field.name) } else { kw(&field.name) };
                let _ = writeln!(head, "{p}var {local}: {ty}{default}");
            }
        }
        let params = self.params(&f.params, true);
        let saved = self.init_mode.replace(InitMode {
            owner: owner.to_string(),
            whole,
            fields: fields.iter().map(|f| f.name.clone()).collect(),
            clash,
        });
        self.locals.push(HashMap::new());
        let mut body = self.rebinds(&f.params, true, indent + 1);
        body.push_str(&head);
        body.push_str(&self.block(&f.body.stmts, indent + 1, Mode::Unit));
        let _ = writeln!(body, "{p}return {}", self.init_result());
        self.locals.pop();
        self.init_mode = saved;
        let q = pad(indent);
        format!("{q}{vis}fun {name}({params}): {ret} {{\n{body}{q}}}\n")
    }

    /// Whether `local` is an `inout` parameter of the function being emitted.
    fn local_is_inout(&self, local: bloom_lang::backend::LocalId) -> bool {
        self.file.checked.locals.get(local).is_some_and(|l| self.inout_params.contains(&l.span))
    }

    /// `guard let x` (or `guard let x = x`) over a `let` named `x`: a Kotlin `val` that may sit in
    /// the same block (a `case let`'s binding), where a second `val x` is a conflicting
    /// declaration. The `val` is smart cast after a null test instead.
    fn smart_casts(&self, name: &str, value: &Expr) -> bool {
        matches!(&value.kind, ExprKind::Name(m) if m == name)
            && self.local_of(value).and_then(|l| self.file.checked.locals.get(l)).is_some_and(|l| {
                matches!(l.kind, bloom_lang::backend::LocalKind::Let | bloom_lang::backend::LocalKind::Param)
            })
    }

    /// The local a name resolves to, by the checker.
    fn local_of(&self, e: &Expr) -> Option<bloom_lang::backend::LocalId> {
        match (&e.kind, self.file.checked.names.get(&e.id)) {
            (ExprKind::Name(_), Some(bloom_lang::backend::NameRes::Local(l))) => Some(*l),
            _ => None,
        }
    }

    /// Whether `e` names a `var` that owns its array or dictionary (a `MutableList`/`MutableMap`),
    /// an `inout` one among them.
    fn is_owned(&self, e: &Expr) -> bool {
        self.local_of(e).is_some_and(|l| self.cow.owned.contains(&l))
    }

    /// Whether the class `def`'s field `name` owns its array, dictionary or set (`bloom_lang::cow`'s
    /// `fields`: a `private var` of a non-observable class, written in place): a `MutableList`,
    /// `MutableMap` or `MutableSet`, so `self.grid[i] = v` is one store, not a copy of the whole list.
    /// A `[Double: V]` (the runtime's `DoubleKeyMap`) keeps its copies.
    fn owns_field_of(&self, def: bloom_lang::backend::DefId, name: &str) -> bool {
        self.cow.fields.contains(&(def, name.to_string()))
            && self.file.checked.defs[def]
                .fields()
                .iter()
                .any(|f| f.name == name && !double_keyed(Some(&f.ty)))
    }

    /// Whether `place` is `object.field` of an owned class field ([`Self::owns_field_of`]).
    fn is_owned_field(&self, place: &Expr) -> bool {
        if self.cow.fields.is_empty() {
            return false;
        }
        let ExprKind::Field(object, name) = &place.kind else { return false };
        let ty = match (self.ty_of(object), self.file.checked.names.get(&object.id)) {
            (Some(ty), _) => Some(ty),
            (None, Some(bloom_lang::backend::NameRes::Local(l))) => {
                self.file.checked.locals.get(*l).map(|l| &l.ty)
            }
            _ => None,
        };
        matches!(ty, Some(Ty::Adt(def, _)) if self.owns_field_of(*def, &name.name))
    }

    /// Whether the field `field` of this file's class `owner` is owned ([`Self::owns_field_of`]).
    fn owned_field_named(&self, owner: &str, field: &str) -> bool {
        !self.cow.fields.is_empty()
            && self.file.checked.defs.iter().enumerate().any(|(def, d)| {
                d.name == owner
                    && d.origin == bloom_lang::backend::Origin::Local
                    && d.class.is_some()
                    && self.owns_field_of(def, field)
            })
    }

    /// Whether `e` names an `inout` parameter of the function being emitted (an `InOut` box).
    fn is_inout_param(&self, e: &Expr) -> bool {
        self.local_of(e)
            .and_then(|l| self.file.checked.locals.get(l))
            .is_some_and(|l| self.inout_params.contains(&l.span))
    }

    /// The owned `var` declared at `span`, if the declaration there is one.
    fn owned_decl(&self, span: Span) -> Option<bloom_lang::backend::LocalId> {
        self.file
            .checked
            .locals
            .iter()
            .enumerate()
            .find(|(id, l)| l.span == span && self.cow.owned.contains(id))
            .map(|(id, _)| id)
    }

    /// `value` as a fresh `MutableList`/`MutableMap` an owned `var` holds: a literal is built
    /// mutable, `Array(repeating:count:)` already is, anything else is copied.
    fn mutable_value(&mut self, value: &Expr) -> String {
        // `Set<String>()`, `[Int]()`: empty storage of the type.
        if let Some(ty) = self.file.checked.empty_inits.get(&value.id).cloned() {
            return self.empty_of(&ty, true);
        }
        // `["a", "b"]` where a `Set<String>` goes: a set of the items.
        if let ExprKind::List(items) = &value.kind
            && self.file.checked.set_literals.contains(&value.id)
        {
            return self.set_literal(value, items, true);
        }
        match &value.kind {
            ExprKind::List(items) if !items.iter().any(|i| matches!(i.kind, ExprKind::Spread(_))) => {
                if items.is_empty() {
                    match self.ty_of(value).and_then(|t| self.kty(t)) {
                        Some(t) if t.starts_with("List<") => {
                            format!("mutableListOf<{}>()", &t[5..t.len() - 1])
                        }
                        _ => "mutableListOf()".into(),
                    }
                } else {
                    let items: Vec<String> =
                        items.iter().map(|i| comparison_apart(i, self.expr(i))).collect();
                    format!("mutableListOf({})", items.join(", "))
                }
            }
            // A `[Double: V]` is the runtime's `DoubleKeyMap` (Swift's `Double` key).
            ExprKind::Map(entries) if double_keyed(self.ty_of(value)) => {
                let items: Vec<String> = entries.iter().map(|(k, v)| self.pair(k, v)).collect();
                if items.is_empty() {
                    let ty = self.ty_of(value).cloned().unwrap_or(Ty::Unknown);
                    self.empty_of(&ty, true)
                } else {
                    format!("doubleKeyMapOf({})", items.join(", "))
                }
            }
            ExprKind::Map(entries) => {
                if entries.is_empty() {
                    match self.ty_of(value).and_then(|t| self.kty(t)) {
                        Some(t) if t.starts_with("Map<") => format!("mutableMapOf<{}>()", &t[4..t.len() - 1]),
                        _ => "mutableMapOf()".into(),
                    }
                } else {
                    let items: Vec<String> = entries.iter().map(|(k, v)| self.pair(k, v)).collect();
                    format!("mutableMapOf({})", items.join(", "))
                }
            }
            ExprKind::Call(_)
                if matches!(
                    self.file.checked.calls.get(&value.id),
                    Some(bloom_lang::backend::CallRes::ArrayRepeating)
                ) =>
            {
                self.expr(value)
            }
            // `Set<Int>()`: empty storage of its own.
            ExprKind::Call(call)
                if call.args.is_empty()
                    && let Some(bloom_lang::backend::CallRes::Collection(ty)) =
                        self.file.checked.calls.get(&value.id) =>
            {
                let ty = ty.clone();
                self.empty_of(&ty, true)
            }
            _ => {
                // An owned name is copied once, here, not read as a copy and copied again.
                // `a ?? []`: the whole value copied (`(a ?: listOf()).toMutableList()`), not its last operand.
                let v = if self.is_owned(value) { self.place_read(value) } else { self.expr(value) };
                format!("{}.{}()", wrap_postfix(&v), copy_member(self.ty_of(value), true))
            }
        }
    }

    /// An empty collection of `ty` (`[Int]()`, `Set<String>()`, `[:]`), mutable storage or a value.
    fn empty_of(&self, ty: &Ty, mutable: bool) -> String {
        if double_keyed(Some(ty))
            && let Ty::Dict(_, v) | Ty::JsMap(_, v) = ty
        {
            return match self.kty(v) {
                Some(v) => format!("DoubleKeyMap<{v}>()"),
                None => "DoubleKeyMap()".into(),
            };
        }
        let pre = if mutable { "mutable" } else { "" };
        let (kind, args) = match ty {
            Ty::List(t) => ("ListOf", self.kty(t).map(|t| vec![t])),
            Ty::Set(t) => ("SetOf", self.kty(t).map(|t| vec![t])),
            Ty::Map(v) => ("MapOf", self.kty(v).map(|v| vec!["String".to_string(), v])),
            Ty::JsMap(k, v) | Ty::Dict(k, v) => {
                ("MapOf", self.kty(k).zip(self.kty(v)).map(|(k, v)| vec![k, v]))
            }
            _ => ("ListOf", None),
        };
        let name = if mutable { kind.to_string() } else { lower_first(kind) };
        match args {
            Some(args) => format!("{pre}{name}<{}>()", args.join(", ")),
            None => format!("{pre}{name}()"),
        }
    }

    /// The arguments of a call of the lowered function `func` (in the file's lowered tree) by the
    /// checker's `order` (each parameter's argument, `None` for its default; the trailing closure is
    /// the one past the written arguments): positional until a default is left out, named after.
    fn ordered_args(&mut self, func: &str, order: &[Option<usize>], call: &Call) -> Vec<String> {
        let params: Vec<ParamInfo> = self
            .file
            .lowered
            .items
            .iter()
            .find_map(|i| match &i.kind {
                ItemKind::Fn(f) if f.name.name == func => Some(
                    f.params
                        .iter()
                        .filter(|p| p.name.name != "self")
                        .map(|p| crate::param_info(p, true))
                        .collect(),
                ),
                _ => None,
            })
            // Another file's (the standard library's `init`s).
            .or_else(|| self.decls.lowered_params.get(func).cloned())
            .unwrap_or_default();
        let mut args = Vec::new();
        let mut named = false;
        for (j, at) in order.iter().enumerate() {
            let Some(i) = *at else {
                named = true;
                continue;
            };
            let value = match call.args.get(i) {
                Some(a) => self.expr(&a.value),
                None => match call.trailing.as_deref() {
                    Some(c) => self.closure(c),
                    None => continue,
                },
            };
            match params.get(j) {
                Some(p) if named => {
                    let name = p.label.clone().unwrap_or(p.name.clone());
                    args.push(format!("{} = {value}", kw(&name)));
                }
                _ => args.push(value),
            }
        }
        args
    }

    /// A call of a type's lowered `callAsFunction` `func` on `recv`: its arguments by the checker's
    /// `order` (a parameter left to its default makes every later one named), a struct's
    /// function taking the value first, a class's a member.
    fn call_as_function(&mut self, func: &str, order: &[Option<usize>], recv: &Expr, call: &Call) -> String {
        let mut args = self.ordered_args(func, order, call);
        let b = self.expr(recv);
        let owner = bloom_lang::backend::demangle(func).map(|(o, _, _)| o.to_string()).unwrap_or_default();
        if self.decls.classes.contains(&owner) {
            format!("{}.{}({})", wrap_postfix(&b), static_name(func), args.join(", "))
        } else {
            args.insert(0, b);
            format!("{}({})", static_name(func), args.join(", "))
        }
    }

    /// A call of a type's lowered subscript `func` (`Grid$subscript$0$_$_`, `Board$set$subscript`)
    /// on `base` with the indices of `index` (several are a tuple), then `value` for a setter: a
    /// struct's is a top-level function taking the value first, a class's a member.
    fn subscript_call(&mut self, func: &str, base: &Expr, index: &Expr, value: Option<String>) -> String {
        let items: Vec<&Expr> = match &index.kind {
            ExprKind::Tuple(items, _) => items.iter().collect(),
            _ => vec![index],
        };
        let mut args: Vec<String> = items.into_iter().map(|i| self.expr(i)).collect();
        args.extend(value);
        let b = self.expr(base);
        let owner = bloom_lang::backend::demangle(func).map(|(o, _, _)| o.to_string()).unwrap_or_default();
        if self.decls.classes.contains(&owner) {
            format!("{}.{}({})", wrap_postfix(&b), static_name(func), args.join(", "))
        } else {
            args.insert(0, b);
            format!("{}({})", static_name(func), args.join(", "))
        }
    }

    /// `["a", "b"]` where a `Set<T>` is expected (`set_literals`): a set of the items.
    fn set_literal(&mut self, e: &Expr, items: &[Expr], mutable: bool) -> String {
        if items.is_empty() {
            let ty = self.ty_of(e).cloned().unwrap_or(Ty::Set(Box::new(Ty::Unknown)));
            return self.empty_of(&ty, mutable);
        }
        let items: Vec<String> = items.iter().map(|i| self.expr(i)).collect();
        let f = if mutable { "mutableSetOf" } else { "setOf" };
        format!("{f}({})", items.join(", "))
    }

    /// An owned or `inout` name read in place (its storage itself, never a copy).
    fn place_read(&self, e: &Expr) -> String {
        let ExprKind::Name(n) = &e.kind else { unreachable!("a name") };
        let name = kw(&n.replace('$', "p"));
        if self.is_inout_param(e) { format!("{name}.value") } else { name }
    }

    /// Swift's mutating members (`CallRes::Mutating`): on an owned `var` the runtime's in-place
    /// member (`xs.bloomAppend(v)`); on any other place (a struct's field, a `@State`, a
    /// non-owned `var`, an element) a copy is changed and written back.
    fn mutating(&mut self, object: &Expr, name: &str, call: &Call) -> String {
        let plain = Call {
            args: call.args.iter().map(|a| Arg { label: None, ..a.clone() }).collect(),
            ..call.clone()
        };
        let args = self.args_by(None, &plain).join(", ");
        let member = format!("bloom{}", upper_first(name));
        if self.is_owned(object) {
            return format!("{}.{member}({args})", self.place_read(object));
        }
        if self.is_owned_field(object) {
            return format!("{}.{member}({args})", wrap_postfix(&self.expr(object)));
        }
        self.fresh += 1;
        let n = self.fresh;
        let copy = copy_member(self.ty_of(object), true);
        let current = self.expr(object);
        let m = format!("inPlace{n}");
        let write = self.write_back(object, m.clone());
        let gives = matches!(
            name,
            "removeAt" | "removeFirst" | "removeLast" | "popLast" | "removeValue" | "updateValue" | "remove"
        );
        if gives {
            format!(
                "kotlin.run {{ val {m} = {current}.{copy}(); val r{n} = {m}.{member}({args}); {write}; r{n} }}"
            )
        } else {
            format!("kotlin.run {{ val {m} = {current}.{copy}(); {m}.{member}({args}); {write} }}")
        }
    }

    /// The statement that writes `value` to the place `target` (a binding prop's through `set`).
    fn write_back(&mut self, target: &Expr, value: String) -> String {
        let root = Self::place_root(target).map(String::from);
        let (place, rebuilt) = self.place(target, value);
        match root {
            Some(n) if self.binding_props.contains(&n) => format!("{}.set({rebuilt})", kw(&n)),
            _ => format!("{place} = {rebuilt}"),
        }
    }

    /// A call with `&place` arguments: each place in an `InOut` box (an owned `var` its own
    /// storage, an `inout` parameter its own box), the call, then each box written back.
    fn inout_call(&mut self, e: &Expr, call: &Call) -> String {
        let mut pre = Vec::new();
        let mut post = Vec::new();
        for a in &call.args {
            let ExprKind::InOut(place) = &a.value.kind else { continue };
            if self.is_inout_param(place) {
                let ExprKind::Name(n) = &place.kind else { unreachable!("a name") };
                self.inout_boxes.insert(a.value.id, kw(n));
                continue;
            }
            self.fresh += 1;
            let r = format!("inOut{}", self.fresh);
            let init = if self.is_owned(place) {
                self.place_read(place)
            } else {
                let v = self.expr(place);
                match self.ty_of(place) {
                    Some(Ty::List(_) | Ty::Map(_) | Ty::JsMap(..) | Ty::Dict(..) | Ty::Set(_)) => {
                        format!("{}.{}()", wrap_postfix(&v), copy_member(self.ty_of(place), true))
                    }
                    _ => v,
                }
            };
            pre.push(format!("val {r} = InOut({init})"));
            post.push(self.write_back(place, format!("{r}.value")));
            self.inout_boxes.insert(a.value.id, r);
        }
        let text = self.call(e, call);
        if pre.is_empty() && post.is_empty() {
            return text;
        }
        let pre = pre.join("; ");
        let post = post.join("; ");
        if matches!(self.ty_of(e), None | Some(Ty::Unit)) {
            format!("kotlin.run {{ {pre}; {text}; {post} }}")
        } else {
            self.fresh += 1;
            let res = format!("res{}", self.fresh);
            format!("kotlin.run {{ {pre}; val {res} = {text}; {post}; {res} }}")
        }
    }

    fn unsupported(&mut self, span: Span, what: impl Into<String>) -> String {
        self.problems.push(Problem {
            file: self.file.path.clone(),
            span,
            message: format!("kotlin-compose: {} is not supported by this backend yet", what.into()),
        });
        "TODO()".into()
    }

    fn type_at(&self, span: Span) -> Option<&str> {
        self.file.types.get(&span).map(|s| s.as_str())
    }

    /// A checker type as Kotlin writes it, where it has one (`[String: [Post]]` is
    /// `Map<String, List<Post>>`): what an empty literal or a narrowed binding is annotated with.
    fn kty(&self, ty: &Ty) -> Option<String> {
        Some(match ty {
            Ty::Int => "Long".into(),
            Ty::Float => "Double".into(),
            Ty::Bool => "Boolean".into(),
            Ty::Str => "String".into(),
            Ty::Unit => "Unit".into(),
            Ty::Date => "Date".into(),
            Ty::JsError => "Throwable".into(),
            Ty::List(t) => format!("List<{}>", self.kty(t)?),
            Ty::Map(v) => format!("Map<String, {}>", self.kty(v)?),
            Ty::JsMap(k, v) => format!("Map<{}, {}>", self.kty(k)?, self.kty(v)?),
            // core17's `[K: V]` of a `Hashable` key: Kotlin's `Map` (a data class's `hashCode`).
            Ty::Dict(k, v) => format!("Map<{}, {}>", self.kty(k)?, self.kty(v)?),
            Ty::Set(t) => format!("Set<{}>", self.kty(t)?),
            Ty::Binding(t) => format!("Binding<{}>", self.kty(t)?),
            // TS's `Partial<T>` (a patch of some of `T`'s fields): the runtime's, by field name.
            Ty::Partial(t) => format!("Partial<{}>", self.kty(t)?),
            // core19a's ranges: an `Int` range is Kotlin's `LongRange` (`a..b`, `a..<b`), any other
            // bound's a `ClosedRange` (`ClosedFloatingPointRange` for `Double`) or an `OpenEndRange`.
            Ty::Range(t, _) if matches!(t.as_ref(), Ty::Int) => "LongRange".into(),
            Ty::Range(t, true) if matches!(t.as_ref(), Ty::Float) => {
                "ClosedFloatingPointRange<Double>".into()
            }
            Ty::Range(t, true) => format!("ClosedRange<{}>", self.kty(t)?),
            Ty::Range(t, false) => format!("OpenEndRange<{}>", self.kty(t)?),
            Ty::Option(t) => {
                let inner = self.kty(t)?;
                if inner.ends_with('?') || inner.contains("->") {
                    format!("({inner})?")
                } else {
                    format!("{inner}?")
                }
            }
            Ty::Result(a, b) => format!("BloomResult<{}, {}>", self.kty(a)?, self.kty(b)?),
            Ty::Tuple(items, _) if items.len() == 2 => {
                format!("Pair<{}, {}>", self.kty(&items[0])?, self.kty(&items[1])?)
            }
            Ty::Tuple(items, _) if items.len() == 3 => {
                format!(
                    "Triple<{}, {}, {}>",
                    self.kty(&items[0])?,
                    self.kty(&items[1])?,
                    self.kty(&items[2])?
                )
            }
            // Kotlin's tuples stop at `Triple`: the runtime's `Tuple4` … `Tuple8` go on.
            Ty::Tuple(items, _) if (4..=8).contains(&items.len()) => {
                let items: Option<Vec<String>> = items.iter().map(|t| self.kty(t)).collect();
                format!("Tuple{}<{}>", items.as_ref()?.len(), items?.join(", "))
            }
            // A TS literal union (`"a" | "b"`): its values are strings.
            Ty::Strings(set) if !set.token => "String".into(),
            // A colour (a role, `Color(hex:)`): Compose's `Color`, as the runtime's `Colors` are.
            Ty::Strings(set) if set.name == "color" => "androidx.compose.ui.graphics.Color".into(),
            // Every other token set is a Kotlin type ([`token_value_type`]).
            Ty::Strings(set)
                if set.token
                    && bloom_language_compiler::spec::TOKEN_SETS.iter().any(|(s, _)| *s == set.name) =>
            {
                token_value_type(&set.name)
            }
            // `C.Item` (an associated type of `C`) is the function's own `C_Item`.
            Ty::Param(_, name) => name.replace('.', "_"),
            // A glyph (`Glyph`, TS's `IconComponent`): the runtime's `IconData`.
            Ty::Foreign(text) if text.contains("IconComponent") => "IconData".into(),
            // A `@Namespace`'s value: the runtime's `BloomGlassNamespace` (`remember { BloomGlassNamespace() }`).
            Ty::Foreign(text) if &**text == "Bloom.Namespace" => "BloomGlassNamespace".into(),
            Ty::Foreign(_) => "Any?".into(),
            Ty::Adt(id, _) if self.is_record(*id) => {
                Self::record_class(&self.file.checked.defs.get(*id)?.name)
            }
            Ty::Adt(id, args) => {
                let def = self.file.checked.defs.get(*id)?;
                if args.is_empty() {
                    def.name.clone()
                } else {
                    let args: Option<Vec<String>> = args.iter().map(|a| self.kty(a)).collect();
                    format!("{}<{}>", def.name, args?.join(", "))
                }
            }
            _ => return None,
        })
    }

    /// The checker's type of the binding declared at `span` (a `let`, a `guard let`'s name).
    fn binding_ty(&self, span: Span) -> Option<String> {
        let local = self.file.checked.locals.iter().find(|l| l.span == span)?;
        self.kty(&local.ty)
    }

    /// Whether the name `e` is a local binding (a parameter, a `let`), by the checker.
    /// A static stored property named as a place or a value: `Counter.count`, `Self.next`, and
    /// a bare `count` in one of `Counter`'s static members (Swift's implicit `Self.`): its
    /// top-level Kotlin name (`Counter__count`).
    fn static_name_of(&self, e: &Expr) -> Option<String> {
        let (owner, member) = match &e.kind {
            ExprKind::Name(n) if !self.is_local(e) => (self.static_owner.clone()?, n.as_str()),
            ExprKind::Field(base, field) => match &base.kind {
                ExprKind::Name(t) if t == "Self" => (self.static_owner.clone()?, field.name.as_str()),
                ExprKind::Name(t) if !self.is_local(base) && self.decls.declared.contains(t.as_str()) => {
                    (t.clone(), field.name.as_str())
                }
                _ => return None,
            },
            _ => return None,
        };
        let lowered = bloom_lang::backend::mangle(&owner, member, true);
        self.decls.static_lets.contains(&lowered).then(|| static_name(&lowered))
    }

    /// Whether `e` reads a `@State` optional the checker types non-optional there (narrowed).
    fn narrowed_state(&self, e: &Expr) -> bool {
        // The checker binds a narrowed name to a local of its own (`narrowed`: it, and the one it
        // narrows).
        let Some(id) = self.local_of(e) else { return false };
        self.file.checked.narrowed.values().any(|(narrow, of)| {
            *narrow == id
                && self.file.checked.locals.get(*of).is_some_and(|l| {
                    matches!(l.kind, bloom_lang::backend::LocalKind::State) && matches!(l.ty, Ty::Option(_))
                })
        })
    }

    /// Whether `e` names an `async let` (the checker's `async_lets`): its value is its child's.
    fn is_async_let(&self, e: &Expr) -> bool {
        matches!(e.kind, ExprKind::Name(_))
            && self.local_of(e).is_some_and(|l| self.file.checked.async_lets.contains(&l))
    }

    /// Whether the name `e` resolves to a module function (the checker's `ModuleFn` local).
    fn is_module_fn(&self, e: &Expr) -> bool {
        self.local_of(e)
            .and_then(|l| self.file.checked.locals.get(l))
            .is_some_and(|l| matches!(l.kind, bloom_lang::backend::LocalKind::ModuleFn))
    }

    /// Whether `e` is a chain (`outer?.reveal(2)`, `outer!.clear`) rooted at one of the view's
    /// uncovered `ViewRef` states (`dropped_refs`, the checker's `Ref` locals), not another local
    /// of the same name.
    fn reads_dropped_ref(&self, e: &Expr) -> bool {
        let mut cur = e;
        loop {
            match &cur.kind {
                ExprKind::Field(base, _)
                | ExprKind::OptField(base, _)
                | ExprKind::Force(base)
                | ExprKind::Paren(base) => cur = base,
                ExprKind::Call(call) => cur = &call.callee,
                ExprKind::Name(n) => {
                    return self.dropped_refs.contains(n)
                        && self
                            .local_of(cur)
                            .and_then(|l| self.file.checked.locals.get(l))
                            .is_none_or(|l| matches!(l.kind, bloom_lang::backend::LocalKind::Ref));
                }
                _ => return false,
            }
        }
    }

    fn is_local(&self, e: &Expr) -> bool {
        self.file.checked.names.contains_key(&e.id)
    }

    /// A name the checker left unresolved and untyped (a `var`'s assignment target, the read
    /// `x += y` makes of it) that a local declared before it in this file names: the local, not a
    /// function of the same name (`var digits = ""` beside the standard library's `digits(_:)`).
    fn untyped_local(&self, e: &Expr, name: &str) -> bool {
        self.ty_of(e).is_none()
            && self.file.checked.locals.iter().any(|l| l.name == name && l.span.start < e.span.start)
    }

    /// The checker's type of `e` (the checked IR, by expression id).
    fn ty_of(&self, e: &Expr) -> Option<&Ty> {
        self.file.checked.types.get(&e.id)
    }

    /// Whether `e` is typed and never `none` (`?.` on it is read as `.`, B0951's warning).
    fn never_none(&self, e: &Expr) -> bool {
        matches!(self.ty_of(e), Some(t) if !matches!(t, Ty::Option(_) | Ty::Foreign(_) | Ty::Unknown | Ty::Var(_)))
    }

    /// `E.allCases`: the enum class's `entries`, less an `@unknownCase`'s case (no case to list,
    /// as on TS).
    fn all_cases(&self, n: &str) -> String {
        let unknown = self.file.checked.defs.iter().find_map(|d| match &d.kind {
            bloom_lang::backend::DefKind::Enum(variants) if d.name == n => {
                variants.iter().find(|v| v.unknown).map(|v| v.name.clone())
            }
            _ => None,
        });
        match unknown {
            Some(case) => format!("{n}.entries.filter {{ it != {n}.{} }}", kw(&case)),
            None => format!("{n}.entries"),
        }
    }

    /// `ty` as Bloom writes it, from the checker's definitions.
    fn bloom_name(&self, ty: &Ty) -> String {
        bloom_lang::backend::display(ty, &self.file.checked)
    }

    /// The definition an expression's type names (a struct, an enum, a class).
    fn def_of(&self, e: &Expr) -> Option<&bloom_lang::backend::Def> {
        match self.ty_of(e)? {
            Ty::Adt(id, _) => self.file.checked.defs.get(*id),
            Ty::Option(inner) => match inner.as_ref() {
                Ty::Adt(id, _) => self.file.checked.defs.get(*id),
                _ => None,
            },
            _ => None,
        }
    }

    fn file(&mut self, package: &str, packages: &[String]) -> String {
        self.package = package.to_string();
        // What a public inline view may not draw (Kotlin's "public-API inline function cannot access non-public-API function"): the
        // file's private items, and an extern module's functions, whose Kotlin is `internal` (`HTMLContent` calls its surface).
        self.private_names = self
            .file
            .ast
            .items
            .iter()
            .flat_map(|i| match &i.kind {
                ItemKind::Extern(e) => e.items.iter().collect::<Vec<_>>(),
                _ => vec![i],
            })
            .filter(|i| i.visibility == Visibility::Private)
            .filter_map(|i| match &i.kind {
                ItemKind::View(v) => Some(v.name.name.clone()),
                ItemKind::Fn(f) => Some(f.name.name.clone()),
                ItemKind::Struct(s) => Some(s.name.name.clone()),
                ItemKind::Const(c) => Some(c.name.name.clone()),
                ItemKind::Enum(e) => Some(e.name.name.clone()),
                ItemKind::Class(c) => Some(c.name.name.clone()),
                _ => None,
            })
            .collect();
        let mut out = String::new();
        let _ = writeln!(
            out,
            "// Generated by bloom-native --target kotlin-compose from {}. Do not edit.",
            self.file_name()
        );
        out.push_str("@file:Suppress(\"UNUSED_VARIABLE\", \"UNUSED_PARAMETER\", \"NAME_SHADOWING\", \"unused\", \"RedundantSuppression\")\n\n");
        let _ = writeln!(out, "package {package}\n");
        if package == "so.oxy.bloom.std" {
            // The standard library draws next to nothing: Compose's runtime (its stability annotations
            // and state), and, for a view it declares (`CameraPreview`, `QRCodeView`), its modifier and the
            // nodes it draws with.
            out.push_str("import androidx.compose.runtime.*\n");
            // ColorPresets.bloom names the runtime's presets (`ColorPreset`, the theme's own enum).
            if self.file.path.file_stem().is_some_and(|s| s == "ColorPresets") {
                out.push_str("import so.oxy.bloom.ui.ColorPreset\n");
            }
            // Appearance.bloom's `scheme` is what `.colorScope` takes: the runtime's `ColorScopeMode`.
            if self.file.path.file_stem().is_some_and(|s| s == "Appearance") {
                out.push_str("import so.oxy.bloom.ui.ColorScopeMode\n");
            }
            if self.file.ast.items.iter().any(|i| matches!(i.kind, ItemKind::View(_))) {
                out.push_str("import androidx.compose.ui.Modifier\nimport so.oxy.bloom.ui.*\n");
            } else if calls_toast(&self.file.ast) {
                // `toast(…)` (Data.bloom's `Mutation(success:failure:)`) is the runtime's callable object (Toast.kt), in BloomUI's package.
                out.push_str("import so.oxy.bloom.ui.toast\n");
            }
        } else if self.widget {
            // A widget's views draw with Glance (`so.oxy.bloom.widget`): its nodes, its `Modifier` and its colours by name,
            // over the star imports, and BloomUI's tokens and enums, which mean the same on a widget.
            out.push_str("import androidx.compose.runtime.*\nimport kotlinx.coroutines.launch\nimport so.oxy.bloom.std.*\nimport so.oxy.bloom.widget.*\n");
            for name in WIDGET_NAMES {
                let _ = writeln!(out, "import so.oxy.bloom.widget.{name}");
            }
            for name in WIDGET_TOKENS {
                let _ = writeln!(out, "import so.oxy.bloom.ui.{name}");
            }
        } else {
            out.push_str("import androidx.compose.runtime.*\nimport androidx.compose.ui.Modifier\nimport kotlinx.coroutines.launch\nimport so.oxy.bloom.ui.*\nimport so.oxy.bloom.std.*\n");
        }
        // The standard library sees no app module; an app file sees the modules it imports (Swift's
        // rule), so two modules' same names (`renderURL`, `PostUser`) never meet in one file. A
        // package whose modules are not named by imports (one module, the islands' host) sees them
        // all, as before.
        let imported: Vec<String> = self
            .file
            .ast
            .imports
            .iter()
            .map(|i| package_of_import(package, &i.source))
            .filter(|p| packages.contains(p))
            .collect();
        let scoped = !imported.is_empty() || self.scoped_program;
        for other in packages.iter().filter(|p| p.as_str() != package && package != "so.oxy.bloom.std") {
            if scoped && !imported.contains(other) {
                continue;
            }
            let _ = writeln!(out, "import {other}.*");
            // BloomUI's ChatComposer, which the runtime also ships as it is generated (`PortableComposer.generated.kt`,
            // `ComposerBar.generated.kt`): its names from the module the file imports, not two star imports' same name.
            if other.ends_with(".chatcomposer") {
                for name in [
                    "PortableComposer",
                    "PortableMessageAction",
                    "ComposerAction",
                    "composerAction",
                    "composerLineLimit",
                ] {
                    let _ = writeln!(out, "import {other}.{name}");
                }
            }
        }
        out.push('\n');
        let items = self.file.ast.items.clone();
        let derived = self.derived_items();
        // A top-level `val` after the ones it reads (`item_order`): Kotlin initializes a file's properties in order.
        let order = bloom_lang::analysis::item_order(&self.file.ast);
        for item in order.iter().map(|&i| &items[i]) {
            let text = self.item(item);
            if !text.is_empty() {
                out.push_str(&text);
                out.push('\n');
            }
            let hoisted = std::mem::take(&mut self.hoisted);
            if !hoisted.is_empty() {
                out.push_str(&hoisted);
                out.push('\n');
            }
            // The island's entry, beside the view named after its module.
            if let ItemKind::View(v) = &item.kind
                && self.island == Some(v.name.name.as_str())
            {
                out.push_str(&self.island_entry(v));
                out.push('\n');
            }
            // What the compiler derives for a type (`Codable`'s coders), beside it.
            if let Some(name) = Self::item_type_name(item) {
                for d in derived.iter().filter(|(owner, _)| owner == name) {
                    let text = self.item(&d.1);
                    out.push_str(&text);
                    out.push('\n');
                }
            }
        }
        out
    }

    /// `<Island>__island(props, emit)`: what the island host (`bloom build`'s `IslandRegistry`,
    /// #1074) draws. `props` is the React Native side's JSON object of the view's props: each
    /// is decoded by its type's `Codable` decoder, remembered by its own JSON value, so a props
    /// change re-decodes only what changed (and Compose skips what is equal). Each event prop
    /// (`(T) -> Void`) emits its name and its value's JSON, which `onIslandEvent` carries out.
    fn island_entry(&mut self, v: &ViewDecl) -> String {
        let name = v.name.name.clone();
        let mut body =
            String::from("  val json = remember(props) { JSON__parse(props.ifEmpty { \"{}\" }) }\n");
        let mut args = Vec::new();
        for p in v.params.iter().flatten() {
            let prop = p.name.name.clone();
            let at = format!("{name}.{prop}");
            let value = format!("jsonField(json, \"{prop}\", \"{name}\")");
            match &p.ty.kind {
                _ if Self::is_view_type(&p.ty) => {
                    // The host owns the child. Only its position in the host and measured size
                    // travel as JSON; Compose places that same child inside this view.
                    let local = format!("p_{prop}");
                    let _ = writeln!(body, "  val {local} = {value}");
                    for (field, decoder) in [("index", "Int"), ("width", "Double"), ("height", "Double")] {
                        let _ = writeln!(
                            body,
                            "  val {local}_{field} = remember({local}) {{ {decoder}__decode(jsonField({local}, \"{field}\", \"{at}\"), \"{at}.{field}\") }}"
                        );
                    }
                    args.push(format!("{} = {{ so.oxy.bloom.islands.BloomHostedSlot(Math.toIntExact({local}_index), {local}_width.toFloat(), {local}_height.toFloat()) }}", kw(&prop)));
                }
                TypeKind::Fn { params, ret, .. } if is_void(ret) => {
                    let emit = match params.as_slice() {
                        [] => format!("{{ emit(\"{prop}\", \"null\") }}"),
                        [one] => match coder(one, false) {
                            Some(enc) => format!("{{ v -> emit(\"{prop}\", JSON__stringify(({enc})(v))) }}"),
                            None => self.unsupported(one.span, "an island event of a type with no encoder"),
                        },
                        _ => self.unsupported(p.ty.span, "an island event with more than one value"),
                    };
                    args.push(format!("{} = {emit}", kw(&prop)));
                }
                _ => {
                    let optional = matches!(p.ty.kind, TypeKind::Optional(_));
                    let decode = match (&p.default, optional) {
                        (Some(d), false) => {
                            let wrapped = TypeExpr {
                                kind: TypeKind::Optional(Box::new(p.ty.clone())),
                                span: p.ty.span,
                            };
                            let d = self.expr(d);
                            coder(&wrapped, true).map(|dec| format!("({dec})(member, \"{at}\") ?: {d}"))
                        }
                        _ => coder(&p.ty, true).map(|dec| format!("({dec})(member, \"{at}\")")),
                    };
                    let Some(decode) = decode else {
                        self.unsupported(p.ty.span, "an island prop of a type with no decoder");
                        continue;
                    };
                    let local = format!("p_{prop}");
                    let _ = writeln!(body, "  val {local}Json = {value}");
                    let _ = writeln!(
                        body,
                        "  val {local} = remember({local}Json) {{ val member = {local}Json; {decode} }}"
                    );
                    args.push(format!("{} = {local}", kw(&prop)));
                }
            }
        }
        format!(
            "/** The island host's entry for `{name}` (`IslandRegistry`): its props decoded from `props`, its events to `emit`. */\n@Composable\nfun {name}__island(props: String, emit: (String, String) -> Unit) {{\n{body}  {name}({})\n}}\n",
            args.join(", ")
        )
    }

    fn item_type_name(item: &Item) -> Option<&str> {
        match &item.kind {
            ItemKind::Struct(s) => Some(&s.name.name),
            ItemKind::Enum(e) => Some(&e.name.name),
            _ => None,
        }
    }

    /// The derived `Codable` and `Validatable` members of the file's types, from the checked tree
    /// (`codable.rs`: `T$$decode`, `T$$encode` and `T$$self`; `validate.rs`: `T$$validate`,
    /// `T$$validateInto` and `T$$decodeInto`; typed by the checker), by their type.
    fn derived_items(&self) -> Vec<(String, Item)> {
        self.file
            .lowered
            .items
            .iter()
            .filter(|i| is_synthetic(i.span))
            .filter_map(|i| {
                let name = match &i.kind {
                    ItemKind::Fn(f) => &f.name.name,
                    ItemKind::Const(c) => &c.name.name,
                    _ => return None,
                };
                let (owner, member, true) = bloom_lang::backend::demangle(name)? else { return None };
                matches!(member, "decode" | "encode" | "self" | "validate" | "validateInto" | "decodeInto")
                    .then(|| (owner.to_string(), i.clone()))
            })
            .collect()
    }

    fn is_std(&self) -> bool {
        self.package == "so.oxy.bloom.std"
    }

    /// Whether `name` is the standard library's type (`Task`), not one of the program's own of that name.
    fn is_std_type(&self, name: &str) -> bool {
        self.decls.declared_in.get(name).is_none_or(|file| bloom_lang::stdlib::contains(file))
    }

    fn file_name(&self) -> String {
        self.file.path.file_name().unwrap_or_default().to_string_lossy().into_owned()
    }

    fn visibility(v: Visibility) -> &'static str {
        match v {
            Visibility::Private => "private ",
            _ => "",
        }
    }

    // ---- types -------------------------------------------------------------------------

    /// A written type as the storage of a `var` that owns its array or dictionary: `[String: String]` is
    /// `MutableMap<String, String>`, and so is an alias of one (`typealias Params = [String: String]`, whose Kotlin
    /// `typealias` is the read-only `Map`: `var out: Params = [:]` then `out[k] = v` did not compile).
    fn mutable_written(&mut self, t: &TypeExpr) -> String {
        let written = self.ty(t);
        let mutable = mutable_ty(&written);
        if mutable != written {
            return mutable;
        }
        self.file
            .checked
            .type_exprs
            .get(&t.span)
            .cloned()
            .and_then(|ty| self.kty(&ty))
            .map(|k| mutable_ty(&k))
            .filter(|m| m.starts_with("Mutable"))
            .unwrap_or(written)
    }

    fn ty(&mut self, t: &TypeExpr) -> String {
        match &t.kind {
            TypeKind::Named { name, args, .. }
                if args.is_empty()
                    && let Some(t) = self.type_subst.get(&name.name) =>
            {
                t.clone()
            }
            // `C.Item` of a `C: Container` (an associated type): the function's own `C_Item`.
            TypeKind::Named { name, args, .. }
                if args.is_empty() && self.assoc_scope.contains(&name.name) =>
            {
                name.name.replace('.', "_")
            }
            TypeKind::Named { name, args, .. } => {
                let base = match name.name.as_str() {
                    "Bool" => "Boolean".to_string(),
                    // `Int` is 64-bit in the language (ADR 0003), as Swift's is.
                    "Int" => "Long".to_string(),
                    "Float" | "Double" => "Double".to_string(),
                    "String" | "Character" => "String".to_string(),
                    "Void" | "Unit" => "Unit".to_string(),
                    // `fatal()`: it never returns.
                    "Never" => "Nothing".to_string(),
                    // A view value (a prop, a builder's result): something to draw.
                    "View" => return "@Composable () -> Unit".into(),
                    // A `@Namespace`'s value handed on (`scope: Namespace`).
                    "Namespace" => return "BloomGlassNamespace".into(),
                    "Self" => return "Self".into(),
                    // `Foreign<"unknown">` (`JSONValue`): a value of the platform's own.
                    "Foreign" => return "Any?".into(),
                    // Bloom's `Result` (`ok` / `err`), not Kotlin's.
                    "Result" if args.len() == 2 => {
                        return format!("BloomResult<{}, {}>", self.ty(&args[0]), self.ty(&args[1]));
                    }
                    // `any P`: a value of a type conforming to `P` is a `P` (an interface).
                    "any" if args.len() == 1 => return self.ty(&args[0]),
                    "Set" if args.len() == 1 => return format!("Set<{}>", self.ty(&args[0])),
                    // A property wrapper's storage (`$wrapper$Clamped<Int>`, lowered before checking):
                    // the wrapper, of the wrapped value's type when it is generic.
                    w if let Some(wrapper) = w.strip_prefix("$wrapper$") => {
                        let generic = self
                            .file
                            .checked
                            .defs
                            .iter()
                            .any(|d| d.name == wrapper && !d.generics.is_empty());
                        return match args.first() {
                            Some(a) if generic => format!("{wrapper}<{}>", self.ty(a)),
                            _ => wrapper.to_string(),
                        };
                    }
                    // core19a's ranges, as `kty` maps `Ty::Range`.
                    "Range" | "ClosedRange" if args.len() == 1 => {
                        let bound = self.ty(&args[0]);
                        return match (name.name.as_str(), bound.as_str()) {
                            (_, "Long") => "LongRange".into(),
                            ("ClosedRange", "Double") => "ClosedFloatingPointRange<Double>".into(),
                            ("ClosedRange", b) => format!("ClosedRange<{b}>"),
                            (_, b) => format!("OpenEndRange<{b}>"),
                        };
                    }
                    // What `throw` throws and `catch` binds.
                    "Error" if args.is_empty() => return "Throwable".into(),
                    // A glyph as a value (#1205's `Glyph`, the std's alias of an icon component):
                    // the runtime's `IconData`, what `Icon` draws, unless the file names its own.
                    "Glyph"
                        if args.is_empty() && !self.file.checked.defs.iter().any(|d| d.name == "Glyph") =>
                    {
                        return "IconData".into();
                    }
                    // The language's colour (a role, `Color(hex:)`), unless the file names its own:
                    // Compose's `Color`, as the runtime's `Colors` are.
                    "Color"
                        if args.is_empty() && !self.file.checked.defs.iter().any(|d| d.name == "Color") =>
                    {
                        return "androidx.compose.ui.graphics.Color".into();
                    }
                    // `.textAlign`'s type written as a value's (`func align(_ x: Double) -> TextAlign`), unless the file names its own:
                    // the runtime's `TextAlignment`, the enum `.textAlign(…)` takes.
                    "TextAlign"
                        if args.is_empty()
                            && !self.file.checked.defs.iter().any(|d| d.name == "TextAlign") =>
                    {
                        return "TextAlignment".into();
                    }
                    // A token type written as a value's (`let rowLabel: Font`, `let sizing: SheetSizing`), unless the file names
                    // its own: what the runtime's token object holds (`Font.body2` is a `TextStyle`, `Space.lg` a `Dp`), else
                    // the set's class ([`token_value_type`]).
                    token
                        if args.is_empty()
                            && token != "Length"
                            && !self.file.checked.defs.iter().any(|d| d.name == token)
                            && let Some(set) = bloom_lang::backend::token_set_by_type(token) =>
                    {
                        return token_value_type(&set.name);
                    }
                    // A frame's length written as a value's type (`func cardWidth(_ s: Double) -> Length`), unless the file
                    // names its own: a `Dp` (`"44"`, `.full`), a `LengthFraction` (`"80%"`, `"3/4"`) or `LengthFit` (`.fit`),
                    // which share no Kotlin type but `Any`, what `bloomFrame` takes (a frame's `Space` prop is the same).
                    "Length"
                        if args.is_empty() && !self.file.checked.defs.iter().any(|d| d.name == "Length") =>
                    {
                        return "Any".into();
                    }
                    other => other.to_string(),
                };
                // `Page` in `Paged<T>`'s members (a nested type capturing `T`): `Page<T>`.
                if args.is_empty()
                    && !base.contains('.')
                    && let Some(def) = self.file.checked.defs.iter().find(|d| {
                        d.name.ends_with(&format!(".{base}"))
                            && !d.generics.is_empty()
                            && self.owner_generics == d.generics
                    })
                {
                    return format!("{base}<{}>", def.generics.join(", "));
                }
                if args.is_empty() {
                    base
                } else {
                    let args: Vec<String> = args.iter().map(|a| self.ty(a)).collect();
                    format!("{base}<{}>", args.join(", "))
                }
            }
            TypeKind::List(inner) => format!("List<{}>", self.ty(inner)),
            TypeKind::Map(k, v) => format!("Map<{}, {}>", self.ty(k), self.ty(v)),
            TypeKind::Optional(inner) => {
                let inner = self.ty(inner);
                // `(() -> Unit)?`: a function type takes parentheses before its `?`.
                if inner.contains("->") { format!("({inner})?") } else { format!("{inner}?") }
            }
            // `() -> View`: a builder, drawn where it is called.
            TypeKind::Fn { params, ret, .. } if Self::is_view_type(ret) => {
                let params: Vec<String> = params.iter().map(|p| self.ty(p)).collect();
                format!("@Composable ({}) -> Unit", params.join(", "))
            }
            // `(Item) -> View?`: the view to draw, or none, chosen in the composition (its body may call the view's own functions,
            // which compose): a composable lambda that gives back a composable lambda or `null`.
            TypeKind::Fn { params, ret, .. } if matches!(&ret.kind, TypeKind::Optional(inner) if Self::is_view_type(inner)) =>
            {
                let params: Vec<String> = params.iter().map(|p| self.ty(p)).collect();
                format!("@Composable ({}) -> (@Composable () -> Unit)?", params.join(", "))
            }
            TypeKind::Fn { is_async, params, ret, .. } => {
                let params: Vec<String> = params.iter().map(|p| self.ty(p)).collect();
                let ret = self.ty(ret);
                let suspend = if *is_async { "suspend " } else { "" };
                format!("{suspend}({}) -> {ret}", params.join(", "))
            }
            TypeKind::Tuple(items, _) if items.is_empty() => "Unit".into(),
            TypeKind::Tuple(items, _) if items.len() == 2 => {
                format!("Pair<{}, {}>", self.ty(&items[0]), self.ty(&items[1]))
            }
            TypeKind::Tuple(items, _) if items.len() == 3 => {
                format!("Triple<{}, {}, {}>", self.ty(&items[0]), self.ty(&items[1]), self.ty(&items[2]))
            }
            TypeKind::Tuple(items, _) if (4..=8).contains(&items.len()) => {
                let items: Vec<String> = items.iter().map(|t| self.ty(t)).collect();
                format!("Tuple{}<{}>", items.len(), items.join(", "))
            }
            // `"a" | "b"`: a string that is one of them (the checker holds which).
            TypeKind::Strings(_) => "String".into(),
            TypeKind::Record(fields) => match self.record_type(fields) {
                Some(class) => class,
                None => self.unsupported(t.span, "this record type"),
            },
            _ => self.unsupported(t.span, "this type"),
        }
    }

    fn is_view_type(t: &TypeExpr) -> bool {
        matches!(&t.kind, TypeKind::Named { name, .. } if name.name == "View")
    }

    /// A function's result a view builder draws: `View`, or `View?` (`none` draws nothing).
    fn is_drawn_result(t: &TypeExpr) -> bool {
        Self::is_view_type(t) || matches!(&t.kind, TypeKind::Optional(inner) if Self::is_view_type(inner))
    }

    // ---- items -------------------------------------------------------------------------

    fn item(&mut self, item: &Item) -> String {
        let vis = Self::visibility(item.visibility);
        match &item.kind {
            ItemKind::Struct(s) => self.struct_decl(vis, s),
            ItemKind::Enum(e) => self.enum_decl(vis, e),
            ItemKind::Class(c) => {
                self.main_actor = is_main_actor(item);
                let text = self.class_decl(vis, c);
                self.main_actor = false;
                text
            }
            ItemKind::Protocol(p) => self.protocol_decl(vis, p),
            // An overload by labels is declared under its overload's name (`stride_0_from_through_by`).
            ItemKind::Fn(f) if self.decls.overloaded.contains(&f.name.name) => {
                let mut f = f.clone();
                f.name.name = crate::overload_kotlin(&f.name.name, &crate::fn_labels(&f));
                self.func(vis, &f, None, 0)
            }
            // Logger.bloom's `print(_:)`: the runtime's own (`Std.kt`), which every program has,
            // and which goes to the same sink.
            ItemKind::Fn(f) if self.is_std() && f.name.name == "print" => String::new(),
            // `@MainActor async func`: its work runs on the main actor, wherever it is called from.
            ItemKind::Fn(f) if is_main_actor(item) && f.is_async && f.generics.is_empty() => {
                self.isolated_method(vis, f, 0, "mainIsolated")
            }
            ItemKind::Fn(f) => self.func(vis, f, None, 0),
            ItemKind::View(v) => self.view(vis, v),
            // `public let Row = RowContent`: the view itself, which a call of `Row(…)` draws.
            // `public let liveRoomTokens = liveTokens`: another name for a token table. Kotlin reaches a nested object through its
            // object's name only, never through a value holding it (`val a = liveTokens; a.color` does not compile), so the alias is
            // an object of its own whose scales are the table's (`val color = liveTokens.color`), read as the table's are.
            ItemKind::Const(c)
                if let ExprKind::Name(target) = &c.value.kind
                    && let Some(scales) = self.decls.token_scales.get(target) =>
            {
                let mut out = format!("{vis}object {} {{\n", decl_name(&c.name.name));
                for scale in scales {
                    out.push_str(&format!("  val {0} = {1}.{0}\n", kw(scale), decl_name(target)));
                }
                out.push_str("}\n");
                out
            }
            ItemKind::Const(c) if self.decls.view_aliases.contains_key(&c.name.name) => String::new(),
            // `let sizes = defineTokens({ space: { trendW: 50 }, avatarSize: { face: 18 } })`: an
            // app's own tokens, a scale at a time (`sizes.space.trendW`), as nested objects.
            ItemKind::Const(c)
                if let ExprKind::Call(call) = &c.value.kind
                    && matches!(&call.callee.kind, ExprKind::Name(n) if n == "defineTokens")
                    && let [arg] = call.args.as_slice()
                    && arg.label.is_none()
                    && let ExprKind::Record(scales) = &arg.value.kind =>
            {
                self.define_tokens(vis, &c.name.name, scales)
            }
            // `defineTokens(color: { white: "white" })`: the labelled call of its one object
            // parameter, a scale per label.
            ItemKind::Const(c)
                if let ExprKind::Call(call) = &c.value.kind
                    && matches!(&call.callee.kind, ExprKind::Name(n) if n == "defineTokens")
                    && !call.args.is_empty()
                    && call.args.iter().all(|a| a.label.is_some() && !a.spread) =>
            {
                let scales: Vec<RecordEntry> = call
                    .args
                    .iter()
                    .filter_map(|a| {
                        Some(RecordEntry::Field { key: a.label.clone()?, value: a.value.clone() })
                    })
                    .collect();
                self.define_tokens(vis, &c.name.name, &scales)
            }
            // `let footerless = Sidebar()…`: the shell's sidebar, which is the native host's, as
            // `AppLayout` is (ADR 0004). Reported, and a `TODO()` so the file still compiles.
            ItemKind::Const(c) if matches!(self.ty_of(&c.value), Some(Ty::View(Some("sidebar")))) => {
                let todo = self.unsupported(
                    c.value.span,
                    "`Sidebar` (the app shell's sidebar) outside an island, until the native host (ADR 0004)",
                );
                format!("{vis}val {}: Any = {todo}\n", decl_name(&c.name.name))
            }
            ItemKind::Const(c) => {
                let mut ty = c.ty.as_ref().map(|t| format!(": {}", self.ty(t))).unwrap_or_default();
                // An `EnvironmentKey` of a function or a builder (`default: { DeckNoActions() }`, `default: noSplit`): typed by its
                // default as the checker reads it, so the default is a composable lambda or a plain function, not what Kotlin infers.
                if ty.is_empty()
                    && let ExprKind::Call(call) = &c.value.kind
                    && matches!(&call.callee.kind, ExprKind::Name(n) if n == "EnvironmentKey")
                    && let Some(d) =
                        call.args.iter().find(|a| a.label.as_ref().is_some_and(|l| l.name == "default"))
                    && let Some(Ty::Fn(f)) = self.ty_of(&d.value).cloned()
                    && let Some(params) =
                        f.params.iter().map(|p| self.kty(&p.ty)).collect::<Option<Vec<String>>>()
                {
                    let params = params.join(", ");
                    let fn_ty = match &f.ret {
                        Ty::View(_) => Some(format!("@Composable ({params}) -> Unit")),
                        Ty::Unit => Some(format!("({params}) -> Unit")),
                        ret => self.kty(ret).map(|r| format!("({params}) -> {r}")),
                    };
                    if let Some(k) = fn_ty {
                        ty = format!(": EnvironmentKey<{k}>");
                    }
                }
                let value = self.expr(&c.value);
                let kind = if c.mutable { "var" } else { "val" };
                // A colour of each scheme (`let GOLD = Color(light: …, dark: …)`) is chosen where it is drawn, from the composition's
                // scheme: a composable getter, read anew in each view, not a value fixed once.
                if !c.mutable && !ty.is_empty() && value.starts_with("bloomColorPair(") {
                    return format!(
                        "{vis}val {}{ty}\n  @Composable get() = {value}\n",
                        decl_name(&c.name.name)
                    );
                }
                format!("{vis}{kind} {}{ty} = {value}\n", decl_name(&c.name.name))
            }
            // A generic type of this file extended for some of its arguments (`extension Paged where T: PageOfItems`).
            ItemKind::Extension(x)
                if !x.constraints.is_empty()
                    && self.decls.declared_here(&x.name.name, &self.file.path)
                    && !self.decls.protocols.contains_key(&x.name.name) =>
            {
                self.constrained_extension(x)
            }
            // A type the program declares takes its extensions' members inside its class.
            ItemKind::Extension(x) if self.decls.declared_here(&x.name.name, &self.file.path) => {
                String::new()
            }
            ItemKind::Extension(x) => self.extension(x),
            // `typealias PQ = P & Q` declares no type: a bound naming it is its protocols.
            ItemKind::Alias(a) if matches!(a.ty.kind, TypeKind::Composition(_)) => String::new(),
            // Concurrency's platform types (`typealias TaskHandle<T> = Foreign<"any">`): the runtime's
            // own classes, under the same names (`ConcurrencyExterns.kt`).
            ItemKind::Alias(a)
                if self.is_std()
                    && matches!(
                        a.name.name.as_str(),
                        "TaskSignal" | "TaskHandle" | "Pending" | "Channel"
                    ) =>
            {
                String::new()
            }
            ItemKind::Alias(a) => {
                let ty = self.ty(&a.ty);
                // Its type parameters as written, as its uses name them (`ModelHandle<T>` of `typealias ModelHandle<T> = Foreign<"any">`),
                // even when the expansion does not use them (kotlinc only warns).
                format!("{vis}typealias {}{} = {ty}\n", a.name.name, Self::generics(&a.generics))
            }
            // The standard library's externs are the runtime's, hand-written in Kotlin under their
            // Bloom names (`so.oxy.bloom.std`'s `Externs.kt`).
            ItemKind::Extern(_) if self.is_std() => String::new(),
            ItemKind::Extern(x) => self.unsupported(x.package.span, "an extern module").replace("TODO()", ""),
            ItemKind::Test(_) => String::new(),
        }
    }

    /// A type's Kotlin supertypes: the program's protocols it conforms to, and the runtime's
    /// `Identifiable`. Equatable, Hashable and CaseIterable are what a data class or an enum
    /// class already is; Codable is the emitted coder's (`codable.rs`, to come).
    fn supertypes(&self, ty: &str) -> Vec<String> {
        self.decls
            .conforms
            .get(ty)
            .into_iter()
            .flatten()
            .filter(|p| {
                p.as_str() == "Identifiable"
                    || p.as_str() == "Routable"
                    || self.decls.protocols.contains_key(p.as_str())
            })
            .map(|p| {
                // A protocol with associated types: as this type gives them (`Container<Long>`).
                let conformance = self.file.checked.conformances.iter().find(|c| {
                    self.file.checked.defs.get(c.def).is_some_and(|d| d.name == ty)
                        && self.file.checked.defs.get(c.protocol).is_some_and(|d| d.name == *p)
                });
                let mut args: Vec<String> = Vec::new();
                if self.decls.self_protocols.contains(p) {
                    args.push(ty.to_string());
                }
                if let Some(c) = conformance {
                    args.extend(c.assoc.iter().map(|t| self.kty(t).unwrap_or_else(|| "Any?".into())));
                }
                if args.is_empty() { p.clone() } else { format!("{p}<{}>", args.join(", ")) }
            })
            .collect()
    }

    /// Whether `ty` conforms to the standard library's `Routable` (a `NavigationStack`'s routes).
    fn routable(&self, ty: &str) -> bool {
        self.decls.conforms.get(ty).is_some_and(|c| c.iter().any(|p| p == "Routable"))
    }

    /// A `Comparable` type with its own `static func <` (`T$$lt`): Kotlin's `Comparable<T>`, its
    /// `compareTo` read through `<` as Swift reads `>` through it, so a generic `T: Comparable`
    /// (Kotlin's `T : Comparable<T>`) and `sorted()` order it. The supertype and the member.
    fn comparable_impl(&self, name: &str, generics: &[Ident]) -> Option<(String, String)> {
        let conforms = self.decls.conforms.get(name).is_some_and(|c| c.iter().any(|p| p == "Comparable"));
        let lt = bloom_lang::backend::mangle(&self.qualified(name), "lt", true);
        if !conforms || !self.decls.static_fns.contains(&lt) {
            return None;
        }
        let ty = format!("{name}{}", Self::generics(generics));
        let f = static_name(&lt);
        Some((
            format!("Comparable<{ty}>"),
            format!(
                "  override fun compareTo(other: {ty}): Int = if ({f}(this, other)) -1 else if ({f}(other, this)) 1 else 0\n"
            ),
        ))
    }

    /// Protocol `p` as a bound of (or supertype for) the type `who`: `Scaled<Size>` of a protocol
    /// naming `Self`, `Container<C_Item>` of one with associated types, else `P`.
    fn protocol_of(&self, p: &str, who: &str) -> String {
        let mut args = Vec::new();
        if self.decls.self_protocols.contains(p) {
            args.push(who.to_string());
        }
        args.extend(self.assoc_names(p).iter().map(|a| format!("{who}_{a}")));
        if args.is_empty() { p.to_string() } else { format!("{p}<{}>", args.join(", ")) }
    }

    /// A protocol's associated types, in order (`Container`'s `Item`).
    fn assoc_names(&self, protocol: &str) -> Vec<String> {
        self.file
            .checked
            .defs
            .iter()
            .find(|d| d.name == protocol && matches!(d.kind, bloom_lang::backend::DefKind::Protocol(_)))
            .map(|d| d.requirements().iter().filter(|r| r.assoc).map(|r| r.name.clone()).collect())
            .unwrap_or_default()
    }

    /// A type's members: its own, then every extension's in the program, in file order.
    fn members_of(&self, ty: &str, own: &[TypeMember]) -> Vec<TypeMember> {
        let mut all = own.to_vec();
        // A nested type's extensions are keyed by its qualified name (`extension Clock.Cycle`).
        let ty = &self.qualified(ty);
        for (_, body) in
            self.decls.extensions.get(ty).into_iter().flatten().filter(|(p, _)| *p == self.file.path)
        {
            all.extend(body.members.iter().cloned());
        }
        all
    }

    fn generics(names: &[Ident]) -> String {
        if names.is_empty() {
            String::new()
        } else {
            format!("<{}>", names.iter().map(|g| g.name.clone()).collect::<Vec<_>>().join(", "))
        }
    }

    /// A class body's members at `indent`; the static ones are top-level (`hoisted`).
    fn class_body(&mut self, ty: &str, members: &[TypeMember], indent: usize) -> String {
        let saved_subst = self.type_subst.clone();
        // `typealias Item = String` in a type (an associated type it gives): Kotlin has no nested
        // alias, so the name is the type itself in the members.
        for m in members {
            if let TypeMemberKind::Type(item) = &m.kind
                && let ItemKind::Alias(a) = &item.kind
                && a.generics.is_empty()
            {
                let t = self.ty(&a.ty);
                self.type_subst.insert(a.name.name.clone(), t);
            }
        }
        let body = self.class_body_members(ty, members, indent);
        self.type_subst = saved_subst;
        body
    }

    fn class_body_members(&mut self, ty: &str, members: &[TypeMember], indent: usize) -> String {
        let mut body = String::new();
        let class = self.decls.classes.contains(ty);
        // The members that change a value (a struct's `mutating func`, computed `set`, observed
        // `var`) and every `subscript`: the checker's lowered functions, which take `self` (Swift's
        // `inout self`, or a copy given back), emitted beside the type (a class's inside it).
        let owner = self.qualified(ty);
        let mut lowered: Vec<String> = Vec::new();
        for m in members.iter().filter(|m| !m.modifiers.is_static) {
            match &m.kind {
                TypeMemberKind::Func(f) if !class && m.modifiers.is_mutating => {
                    lowered.push(bloom_lang::backend::mangle(&owner, &f.name.name, false));
                }
                TypeMemberKind::Computed { name, setter: Some(_), .. } if !class => {
                    lowered.push(bloom_lang::backend::mangle(&owner, &format!("set${}", name.name), false));
                }
                TypeMemberKind::Stored { name, observers: Some(_), .. } if !class => {
                    lowered.push(bloom_lang::backend::mangle(&owner, &format!("set${}", name.name), false));
                }
                // `func callAsFunction(…)` (Swift's): its lowered functions, overloads by labels
                // apart (`Adder$callAsFunction$0$times`), which a call of the value names.
                TypeMemberKind::Func(f) if f.name.name == CALL_AS_FUNCTION => {
                    let name = bloom_lang::backend::mangle(&owner, CALL_AS_FUNCTION, false);
                    if !lowered.contains(&name) {
                        lowered.push(name);
                    }
                }
                TypeMemberKind::Subscript { .. } => {
                    for member in ["subscript", "set$subscript"] {
                        let name = bloom_lang::backend::mangle(&owner, member, false);
                        if !lowered.contains(&name) {
                            lowered.push(name);
                        }
                    }
                }
                _ => {}
            }
        }
        for name in &lowered {
            for f in self.lowered_fns(name) {
                if class {
                    // A class's: a member, its `self` the instance (`this`), so it reads private fields.
                    let mut f = f.clone();
                    if f.params.first().is_some_and(|p| p.name.name == "self") {
                        f.params.remove(0);
                    }
                    // The lowered function takes the class's type parameters (`Mutation$callAsFunction<Input, Output>`); a member
                    // has them from its class, and its own of the same names would shadow them (`fun <Input, Output>` in
                    // `class Mutation<Input, Output>`: kotlinc reads the instance's `Input` as another type).
                    f.generics.retain(|g| !self.owner_generics.contains(&g.name));
                    body.push_str(&self.func("", &f, None, indent));
                } else {
                    let saved = std::mem::replace(&mut self.lowered_fn, true);
                    let text = self.func("", &f, None, 0);
                    self.lowered_fn = saved;
                    self.hoisted.push_str(&text);
                }
            }
        }
        for m in members {
            if let TypeMemberKind::Func(f) = &m.kind
                && f.name.name == "init"
                && !self.decls.classes.contains(ty)
            {
                let vis = Self::visibility(m.visibility);
                let generics = self.owner_generics.clone();
                let owner = self.qualified(ty);
                let text = with_type_params(self.init_func(&owner, f, vis, 0), &generics);
                self.hoisted.push_str(&text);
            } else if m.modifiers.is_static {
                let generics = self.owner_generics.clone();
                let text = self.static_member(ty, m, &generics);
                self.hoisted.push_str(&text);
            } else if !matches!(&m.kind, TypeMemberKind::Func(f) if f.name.name == CALL_AS_FUNCTION) {
                body.push_str(&self.member(ty, m, indent));
            }
        }
        body
    }

    /// The checker's lowered functions of a member (`Grid$subscript`, and its overloads told
    /// apart by their labels, `Grid$subscript$0$_$_`), in the file's lowered tree.
    fn lowered_fns(&self, name: &str) -> Vec<FnDecl> {
        let overloads = format!("{name}{}", bloom_lang::backend::OVERLOAD);
        self.file
            .lowered
            .items
            .iter()
            .filter_map(|i| match &i.kind {
                ItemKind::Fn(f) if f.name.name == name || f.name.name.starts_with(&overloads) => {
                    Some(f.clone())
                }
                _ => None,
            })
            .collect()
    }

    /// A static member of `owner` as a top-level declaration named as the checker lowers it
    /// (`Post.decode` is `Post$$decode`, Kotlin's `Post__decode`). A static function of a
    /// generic type takes the type's parameters as its own (`Array__decode<Element>`).
    fn static_member(&mut self, owner: &str, m: &TypeMember, generics: &[String]) -> String {
        let vis = Self::visibility(m.visibility);
        let owner = &self.qualified(owner);
        let lowered = |member: &str| bloom_lang::backend::mangle(owner, member, true);
        match &m.kind {
            TypeMemberKind::Type(_) => String::new(),
            TypeMemberKind::Subscript { span, .. } => {
                self.unsupported(*span, "a static `subscript`");
                String::new()
            }
            TypeMemberKind::Func(f) if f.name.name == "==" => String::new(),
            TypeMemberKind::Func(f) => {
                let mut f = f.clone();
                // `static func +`, `static prefix func -`, `static func <`: `T$$add`, `T$$neg`,
                // `T$$lt`, which `a + b`, `-a` and `a < b` call (`operator_calls`, `orderings`).
                let member = bloom_lang::backend::operator_name(&f.name.name, m.modifiers.is_prefix)
                    .map_or(f.name.name.clone(), String::from);
                f.name.name = lowered(&member);
                // Overloads told apart by their labels: the checker's name for this one
                // (`Temp$$make$0$celsius`), which its calls name.
                let overload = format!("{}{}", f.name.name, bloom_lang::backend::OVERLOAD);
                if let Some(named) = self.file.lowered.items.iter().find_map(|i| match &i.kind {
                    ItemKind::Fn(g) if g.span == f.span && g.name.name.starts_with(&overload) => {
                        Some(g.name.name.clone())
                    }
                    _ => None,
                }) {
                    f.name.name = named;
                }
                let saved = self.static_owner.replace(owner.clone());
                let text = self.func(vis, &f, None, 0);
                self.static_owner = saved;
                with_type_params(text, generics)
            }
            TypeMemberKind::Stored { mutable, name, ty: t, value: Some(v), .. } => {
                if !generics.is_empty() {
                    self.unsupported(
                        name.span,
                        format!("a static stored property of the generic type `{owner}`"),
                    );
                    return String::new();
                }
                let kind = if *mutable { "var" } else { "val" };
                let t = t.as_ref().map(|t| format!(": {}", self.ty(t))).unwrap_or_default();
                // A sibling static read bare in the value (Swift's implicit `Self.`) is the type's own (`Sheet__held`).
                let saved = self.static_owner.replace(owner.clone());
                let v = self.expr(v);
                self.static_owner = saved;
                format!("{vis}{kind} {}{t} = {v}\n", static_name(&lowered(&name.name)))
            }
            TypeMemberKind::Computed { name, ty: rty, body, setter } => {
                if let Some(st) = setter {
                    self.unsupported(st.span, "a static computed property's `set`");
                }
                let rt = self.ty(rty);
                self.locals.push(HashMap::new());
                // A sibling static read bare in the getter (`static var shared: Sheet { held }`) is the type's own.
                let saved = self.static_owner.replace(owner.clone());
                let body_text = self.block(&body.stmts, 2, Mode::Value);
                self.static_owner = saved;
                self.locals.pop();
                let head = format!("{vis}val {}: {rt}", static_name(&lowered(&name.name)));
                if generics.is_empty() {
                    format!("{head}\n  get() {{\n{body_text}  }}\n")
                } else {
                    self.unsupported(name.span, format!("a static property of the generic type `{owner}`"));
                    String::new()
                }
            }
            TypeMemberKind::Stored { name, .. } => {
                self.unsupported(name.span, "a static stored property with no value");
                String::new()
            }
            TypeMemberKind::Let(l) => {
                self.unsupported(l.span, "a static `let` pattern");
                String::new()
            }
        }
    }

    fn braces(body: String) -> String {
        if body.is_empty() { "\n".into() } else { format!(" {{\n{body}}}\n") }
    }

    fn struct_decl(&mut self, vis: &str, s: &StructDecl) -> String {
        let name = &s.name.name;
        // Its fields name its type parameters (and a nested type's, `[Page]` is `List<Page<T>>`);
        // the outer type's are back after it (a nested type is emitted among its members).
        let own_generics = self.decl_generics(name, &s.generics);
        let outer_generics = std::mem::replace(&mut self.owner_generics, own_generics);
        let mut fields = Vec::new();
        for f in &s.fields {
            // A field written with a default and no type (`var count = 0`; core19c's parser
            // writes `$inferred`): its type is the checker's, from the struct's def.
            let ty = match &f.ty.kind {
                TypeKind::Named { name: n, .. } if n.name.starts_with('$') => {
                    self.struct_field_ty(name, &f.name.name).unwrap_or_else(|| {
                        self.unsupported(f.ty.span, "a field whose type the checker did not give")
                    })
                }
                _ => self.ty(&f.ty),
            };
            let default = match &f.default {
                Some(d) => format!(" = {}", self.expr(d)),
                None => String::new(),
            };
            let over = if self.decls.is_requirement(name, &f.name.name) { "override " } else { "" };
            fields.push(format!("  {over}val {}: {ty}{default},", kw(&f.name.name)));
        }
        let mut supers = self.supertypes(name);
        let compare = self.comparable_impl(name, &s.generics);
        if let Some((sup, _)) = &compare {
            supers.push(sup.clone());
        }
        let supers = if supers.is_empty() { String::new() } else { format!(" : {}", supers.join(", ")) };
        let own = s.surface.as_ref().map(|b| b.members.clone()).unwrap_or_default();
        let members = self.members_of(name, &own);
        let mut body = self.class_body(name, &members, 1);
        if let Some((_, member)) = compare {
            body.push_str(&member);
        }
        self.owner_generics = outer_generics.clone();
        // A struct is a value: `data class` gives it structural `==`, `hashCode` and `copy`,
        // and Compose treats a class of `val`s of stable types as stable (it skips on `==`).
        let generic_names = self.decl_generics(name, &s.generics);
        if fields.is_empty() && generic_names.is_empty() {
            return format!("{vis}data object {name}{supers}{}", Self::braces(body));
        }
        // `@Transparent` (one field, the value is that field's): a `@JvmInline value class`,
        // its field's value at runtime, `==` the field's.
        let transparent = self
            .file
            .checked
            .defs
            .iter()
            .enumerate()
            .any(|(id, d)| d.name == *name && self.file.checked.transparent.contains(&id));
        if transparent && fields.len() == 1 && s.generics.is_empty() {
            let field = fields[0].trim().trim_end_matches(',');
            return format!("@JvmInline\n{vis}value class {name}({field}){supers}{}", Self::braces(body));
        }
        let generics =
            if generic_names.is_empty() { String::new() } else { format!("<{}>", generic_names.join(", ")) };
        format!(
            "@Immutable\n{vis}data class {name}{generics}(\n{}\n){supers}{}",
            fields.join("\n"),
            Self::braces(body)
        )
    }

    /// A declaration's type parameters: its own, or, for a type nested in a generic one, the outer
    /// type's it captures (Swift's: `Page` in `Paged<T>` is `Paged<T>.Page`), as the checker's def has.
    fn decl_generics(&self, name: &str, own: &[Ident]) -> Vec<String> {
        let qualified = self.qualified(name);
        match self.file.checked.defs.iter().find(|d| d.name == qualified) {
            Some(d) if d.generics.len() > own.len() => d.generics.clone(),
            _ => own.iter().map(|g| g.name.clone()).collect(),
        }
    }

    /// A struct's field type as the checker resolved it (`DefKind::Struct`), in Kotlin.
    fn struct_field_ty(&self, owner: &str, field: &str) -> Option<String> {
        let def = self.file.checked.defs.iter().find(|d| d.name == *owner)?;
        let bloom_lang::backend::DefKind::Struct(fields) = &def.kind else { return None };
        let f = fields.iter().find(|f| f.name == field)?;
        self.kty(&f.ty)
    }

    fn enum_decl(&mut self, vis: &str, e: &EnumDecl) -> String {
        let name = &e.name.name;
        // A nested enum is the program's by its qualified name (`Paged.Step`).
        let info = self
            .decls
            .enums
            .get(&self.qualified(name))
            .or_else(|| self.enum_info(name))
            .cloned()
            .unwrap_or_default();
        let members = self.members_of(name, &e.members);
        let supers = self.supertypes(name);
        let mut out = String::new();
        if !info.has_payload() {
            // `enum Tab: String` / `enum Level: Int` (Swift's raw values): each case holds its
            // `rawValue`, which `Tab(rawValue:)` finds it by.
            // (The enum by its name and kind: a struct of the standard library of the same name, `Tab`, is not it.)
            let raws: Vec<Option<String>> = match self
                .file
                .checked
                .defs
                .iter()
                .find(|d| d.name == *name && matches!(d.kind, bloom_lang::backend::DefKind::Enum(_)))
                .map(|d| &d.kind)
            {
                Some(bloom_lang::backend::DefKind::Enum(variants)) => variants
                    .iter()
                    .map(|v| match &v.raw {
                        Some(bloom_lang::backend::RawValue::Str(s)) => {
                            Some(format!("{s:?}").replace('$', "\\$"))
                        }
                        Some(bloom_lang::backend::RawValue::Int(n)) => Some(format!("{n}L")),
                        _ => None,
                    })
                    .collect(),
                _ => Vec::new(),
            };
            let raw_ty = match self
                .file
                .checked
                .defs
                .iter()
                .find(|d| d.name == *name && matches!(d.kind, bloom_lang::backend::DefKind::Enum(_)))
                .map(|d| &d.kind)
            {
                Some(bloom_lang::backend::DefKind::Enum(variants)) => {
                    variants.iter().find_map(|v| match &v.raw {
                        Some(bloom_lang::backend::RawValue::Str(_)) => Some("String"),
                        Some(bloom_lang::backend::RawValue::Int(_)) => Some("Long"),
                        _ => None,
                    })
                }
                _ => None,
            }
            // `enum WatchFilter: String { case all … }`: raw values all left to the cases' names.
            .or_else(|| {
                e.conformances
                    .iter()
                    .any(|c| matches!(&c.kind, TypeKind::Named { name, args, .. } if name.name == "String" && args.is_empty()))
                    .then_some("String")
            });
            let cases: Vec<String> = e
                .variants
                .iter()
                .enumerate()
                .map(|(i, v)| match (raws.get(i).cloned().flatten(), raw_ty) {
                    (Some(raw), Some(_)) => format!("{}({raw})", entry_name(&v.name.name)),
                    // A `String` raw value not written is the case's name.
                    (None, Some("String")) => format!("{}({:?})", entry_name(&v.name.name), v.name.name),
                    _ => entry_name(&v.name.name),
                })
                .collect();
            // A raw-valued enum codes as its raw value (`case fullTime = "full_time"` is `"full_time"`
            // on the wire, as on TS): the runtime's `RawValued` gives `decodeCase` and `encodeCase` it.
            let ctor = raw_ty.map(|t| format!("(override val rawValue: {t})")).unwrap_or_default();
            let mut supers = supers.clone();
            if let Some(t) = raw_ty {
                supers.push(format!("RawValued<{t}>"));
            }
            let supers = if supers.is_empty() { String::new() } else { format!(" : {}", supers.join(", ")) };
            let mut body = self.class_body(name, &members, 1);
            if self.routable(name) {
                // `Routable`: the case's path, `/settings` (the router's table, `navigation.rs`).
                // A case with `@route("/settings/privacy")` is served under that path (literal segments: a case with no values has no parameter).
                let written: Vec<String> = e
                    .variants
                    .iter()
                    .filter_map(|v| {
                        let text = self.route_text(v)?;
                        let pattern = bloom_lang::route::parse(&text).ok()?;
                        let list: Vec<String> =
                            pattern.segments.iter().map(|s| format!("{:?}", s.prefix)).collect();
                        Some(format!("      {} -> listOf({})\n", entry_name(&v.name.name), list.join(", ")))
                    })
                    .collect();
                if written.is_empty() {
                    body.push_str(
                        "  override val routeSegments: List<String> get() = listOf(routeSegment(name))\n",
                    );
                } else {
                    body.push_str(&format!(
                        "  override val routeSegments: List<String> get() = when (this) {{\n{}      else -> listOf(routeSegment(name))\n    }}\n",
                        written.concat()
                    ));
                }
                // `@tab("/settings")`: the address of the screen whose tab the case is (no values to fill in here).
                let tabs: Vec<String> = e
                    .variants
                    .iter()
                    .filter_map(|v| {
                        Some(format!("      {} -> {:?}\n", entry_name(&v.name.name), self.tab_text(v)?))
                    })
                    .collect();
                if !tabs.is_empty() {
                    body.push_str(&format!(
                        "  override val routeTabOf: String? get() = when (this) {{\n{}      else -> null\n    }}\n",
                        tabs.concat()
                    ));
                }
                // The way back, for a deep link: the case whose path is the link's.
                body.push_str("  override val routeTable: RouteTable? get() = Companion\n\n");
                body.push_str("  companion object : RouteTable {\n    override fun route(segments: List<String>): Any? =\n      entries.firstOrNull { it.routeSegments == segments }\n  }\n");
            }
            let _ = write!(out, "{vis}enum class {name}{ctor}{supers} {{\n  {}", cases.join(", "));
            if body.is_empty() {
                out.push_str("\n}\n");
            } else {
                let _ = write!(out, ";\n\n{body}}}\n");
            }
            return out;
        }
        // A generic enum (its own parameters, or its outer type's it captures): covariant, so a case
        // with no payload is one object of `Nothing` (`Change.Same` is every `Change<T>`'s).
        let names = self.decl_generics(name, &e.generics);
        let generics = if names.is_empty() { String::new() } else { format!("<{}>", names.join(", ")) };
        let declared = if names.is_empty() {
            String::new()
        } else {
            format!("<{}>", names.iter().map(|n| format!("out {n}")).collect::<Vec<_>>().join(", "))
        };
        let nothing = if names.is_empty() {
            String::new()
        } else {
            format!("<{}>", names.iter().map(|_| "Nothing").collect::<Vec<_>>().join(", "))
        };
        let supers = if supers.is_empty() { String::new() } else { format!(" : {}", supers.join(", ")) };
        let _ = writeln!(out, "@Immutable\n{vis}sealed interface {name}{declared}{supers} {{");
        for v in &e.variants {
            let class = info.class(&v.name.name);
            // `Routable`: the case's path, its name then its values (`/post/42`), as the router's
            // table writes it (`navigation.rs`), or its `@route` pattern (`/@:handle`: a literal prefix and a value).
            // The Optional values at the end that are `none` are left off the path (`/search`, `/clips` for `/clips/:postId/:mediaIndex`).
            let route = |me: &mut Self, fields: &[String]| {
                let (pattern, _) = me.route_pattern(v);
                let labels: Vec<String> = v
                    .payload
                    .iter()
                    .map(|p| p.name.as_ref().map(|n| n.name.clone()).unwrap_or_default())
                    .collect();
                let optional_at = |seg: &bloom_lang::route::Segment| {
                    !seg.rest
                        && seg.param.as_ref().is_some_and(|param| {
                            labels
                                .iter()
                                .position(|l| l == param)
                                .is_some_and(|at| matches!(v.payload[at].ty.kind, TypeKind::Optional(_)))
                        })
                };
                let tail_start = pattern.segments.len()
                    - pattern.segments.iter().rev().take_while(|s| optional_at(s)).count();
                let mut segments = Vec::new();
                let mut tail = String::new();
                // Two Optional values or more at the end: each written while it or one after it holds a value.
                let mut absent = Vec::new();
                for (i, seg) in pattern.segments.iter().enumerate() {
                    match &seg.param {
                        None => segments.push(format!("{:?}", seg.prefix)),
                        Some(param) => {
                            let at = labels.iter().position(|l| l == param).unwrap_or(0);
                            let field = &fields[at];
                            let payload = &v.payload[at];
                            let prefix = seg.prefix.replace('$', "\\$");
                            let optional = i >= tail_start;
                            if seg.rest {
                                // A catch-all: the rest of the path is the list's segments.
                                tail = format!(" + {field}");
                            } else if optional && tail_start + 1 == pattern.segments.len() {
                                tail = format!(
                                    " + listOfNotNull({field}?.let {{ \"{prefix}${{{}}}\" }})",
                                    me.segment_text("it", &payload.ty)
                                );
                            } else if optional {
                                absent.push(format!(
                                    "{field}?.let {{ \"{prefix}${{{}}}\" }}",
                                    me.segment_text("it", &payload.ty)
                                ));
                            } else {
                                segments.push(format!(
                                    "\"{prefix}${{{}}}\"",
                                    me.segment_text(field, &payload.ty)
                                ));
                            }
                        }
                    }
                }
                if !absent.is_empty() {
                    tail = format!(
                        " + listOf<String?>({}).dropLastWhile {{ it == null }}.map {{ it.orEmpty() }}",
                        absent.join(", ")
                    );
                }
                // A catch-all alone (`/[...path]`) leaves Kotlin no element to infer the list's type from.
                let typed = if segments.is_empty() { "<String>" } else { "" };
                let list = format!("listOf{typed}({}){tail}", segments.join(", "));
                // `@tab("/@:handle")`: the address of the screen whose tab the case is, its values filled in (`/@pepe`): the navigator keeps the screen
                // while the stack moves between two cases whose tab addresses are the same.
                let tab = me.tab_text(v).map_or(String::new(), |text| {
                    let pattern = bloom_lang::route::parse(&text).ok();
                    let mut address = String::new();
                    for seg in pattern.iter().flat_map(|p| p.segments.iter()) {
                        address.push('/');
                        address.push_str(&seg.prefix.replace('$', "\\$").replace('"', "\\\""));
                        if let Some(param) = &seg.param
                            && let Some(at) = labels.iter().position(|l| l == param)
                        {
                            address.push_str(&format!(
                                "${{{}}}",
                                me.segment_text(&fields[at], &v.payload[at].ty)
                            ));
                        }
                    }
                    if address.is_empty() {
                        address.push('/');
                    }
                    format!("; override val routeTabOf: String? get() = \"{address}\"")
                });
                // `@reuse`: the navigator keeps the screen in front while the stack pushes another address of its case.
                let reuse =
                    if v.reuse.is_some() { "; override val routeReuses: Boolean get() = true" } else { "" };
                format!(" {{ override val routeSegments: List<String> get() = {list}{tab}{reuse} }}")
            };
            let routable = self.routable(name);
            if v.payload.is_empty() {
                let body = if routable { route(self, &[]) } else { String::new() };
                let _ = writeln!(out, "  data object {class} : {name}{nothing}{body}");
            } else {
                let fields: Vec<String> = v
                    .payload
                    .iter()
                    .enumerate()
                    .map(|(i, p)| {
                        let field = p.name.as_ref().map(|n| n.name.clone()).unwrap_or(format!("_{i}"));
                        format!("val {}: {}", kw(&field), self.ty(&p.ty))
                    })
                    .collect();
                let names: Vec<String> = v
                    .payload
                    .iter()
                    .enumerate()
                    .map(|(i, p)| kw(&p.name.as_ref().map(|n| n.name.clone()).unwrap_or(format!("_{i}"))))
                    .collect();
                let body = if routable { route(self, &names) } else { String::new() };
                let _ = writeln!(
                    out,
                    "  data class {class}{generics}({}) : {name}{generics}{body}",
                    fields.join(", ")
                );
            }
        }
        // Its members take its parameters in (`func isTo(_ v: T)`): Kotlin's `@UnsafeVariance`, as a
        // value of the enum is never written through them.
        let saved = std::mem::replace(&mut self.unsafe_variance, names.clone());
        let body = self.class_body(name, &members, 1);
        self.unsafe_variance = saved;
        if self.routable(name) && names.is_empty() {
            out.push('\n');
            out.push_str(&self.route_table(e));
        }
        if !body.is_empty() {
            out.push('\n');
            out.push_str(&body);
        }
        out.push_str("}\n");
        out
    }

    /// A case's `@tab("…")` text, when it has one (a plain string literal).
    fn tab_text(&self, v: &Variant) -> Option<String> {
        match &v.tab.as_ref()?.kind {
            ExprKind::Str { parts, .. } if parts.iter().all(|p| matches!(p, StrPart::Text(_))) => {
                Some(parts.iter().map(|p| if let StrPart::Text(t) = p { t.as_str() } else { "" }).collect())
            }
            _ => None,
        }
    }

    /// A case's `@route("…")` text, when it has one (a plain string literal).
    fn route_text(&self, v: &Variant) -> Option<String> {
        match &v.route.as_ref()?.kind {
            ExprKind::Str { parts, .. } if parts.iter().all(|p| matches!(p, StrPart::Text(_))) => {
                Some(parts.iter().map(|p| if let StrPart::Text(t) = p { t.as_str() } else { "" }).collect())
            }
            _ => None,
        }
    }

    /// A case's path: its `@route` pattern, else its name then its values (`/post/:id`). The second is whether it was written.
    fn route_pattern(&self, v: &Variant) -> (bloom_lang::route::Pattern, bool) {
        if let Some(text) = self.route_text(v)
            && let Ok(pattern) = bloom_lang::route::parse(&text)
        {
            return (pattern, true);
        }
        let mut segments = vec![bloom_lang::route::Segment {
            prefix: route_segment(&v.name.name),
            param: None,
            rest: false,
        }];
        for (i, p) in v.payload.iter().enumerate() {
            let label = p.name.as_ref().map(|n| n.name.clone()).unwrap_or(format!("_{i}"));
            segments.push(bloom_lang::route::Segment {
                prefix: String::new(),
                param: Some(label),
                rest: false,
            });
        }
        (bloom_lang::route::Pattern { segments, query: Vec::new() }, false)
    }

    /// Whether `ty` (Kotlin, without its `?`) is an enum of the program with raw values: a path segment holds its raw value.
    fn is_raw_enum(&self, ty: &str) -> bool {
        self.file.checked.defs.iter().any(|d| {
            d.name == ty
                && matches!(&d.kind, bloom_lang::backend::DefKind::Enum(vs) if vs.first().is_some_and(|v| v.raw.is_some()))
        })
    }

    /// A value as the text of a path segment: itself for text, its `toString()` for a number or `Bool`, its raw value for an enum.
    fn segment_text(&mut self, expr: &str, ty: &TypeExpr) -> String {
        let ty = self.ty(ty);
        let base = ty.trim_end_matches('?');
        if self.is_raw_enum(base) { format!("{expr}.rawValue") } else { expr.to_string() }
    }

    /// A `Routable` enum's way back from a path to a route (a deep link, `Navigation.open`): each
    /// case whose values a path segment can hold (text, numbers, `Bool`, an enum with raw values), by its path
    /// (its name and its values' segments, `/post/42`, or its `@route` pattern, `/@pepe`). The cases are tried by how fixed their
    /// first segment is (a literal one, then a literal prefix and a value, then a bare value), fewer values first, then as declared:
    /// a static route wins over a dynamic one, and `/@pepe` is never taken for a static route.
    fn route_table(&mut self, e: &EnumDecl) -> String {
        let info = self
            .decls
            .enums
            .get(&self.qualified(&e.name.name))
            .or_else(|| self.enum_info(&e.name.name))
            .cloned()
            .unwrap_or_default();
        let mut order: Vec<(u8, usize, usize, &Variant)> = e
            .variants
            .iter()
            .enumerate()
            .map(|(i, v)| {
                let (pattern, _) = self.route_pattern(v);
                // A catch-all is tried after the patterns of its rank.
                let rank = bloom_lang::route::rank(&pattern) * 2 + u8::from(pattern.rest().is_some());
                (rank, pattern.params().len(), i, v)
            })
            .collect();
        order.sort_by_key(|(rank, params, i, _)| (*rank, *params, *i));
        let mut out = String::from(
            "  override val routeTable: RouteTable? get() = Companion\n\n  companion object : RouteTable {\n    override fun route(segments: List<String>): Any? = route(segments, emptyMap())\n\n    override fun route(segments: List<String>, query: Map<String, String>): Any? {\n",
        );
        for (_, _, _, v) in order {
            let class = info.class(&v.name.name);
            let n = v.payload.len();
            let (pattern, _) = self.route_pattern(v);
            let labels: Vec<String> = v
                .payload
                .iter()
                .enumerate()
                .map(|(i, p)| p.name.as_ref().map(|n| n.name.clone()).unwrap_or(format!("_{i}")))
                .collect();
            // The Optional values at the end of the path (whole segments) may be absent from it, the last first (`/clips/:postId/:mediaIndex` is
            // `/clips`, `/clips/42` and `/clips/42/1`): the path is at least as long as the segments before them.
            let optional_label = |label: &str| {
                labels
                    .iter()
                    .position(|l| l == label)
                    .is_some_and(|i| matches!(v.payload[i].ty.kind, TypeKind::Optional(_)))
            };
            let tail = pattern
                .segments
                .iter()
                .rev()
                .take_while(|seg| {
                    !seg.rest && seg.prefix.is_empty() && seg.param.as_deref().is_some_and(optional_label)
                })
                .count();
            let tail_start = pattern.segments.len() - tail;
            // The segment each value comes from, and what makes the segment match.
            let mut conds = Vec::new();
            let mut values: Vec<Option<String>> = vec![None; n];
            let mut convertible = true;
            // The values that may be absent, by the segment each comes from.
            let mut absent: Vec<Option<usize>> = vec![None; n];
            for (i, seg) in pattern.segments.iter().enumerate() {
                let at = format!("segments[{i}]");
                match &seg.param {
                    None => conds.push(format!("{at} == {:?}", seg.prefix)),
                    Some(param) => {
                        let Some(index) = labels.iter().position(|l| l == param) else {
                            convertible = false;
                            continue;
                        };
                        if seg.rest {
                            // A catch-all: the segments from here on, one or more.
                            values[index] = Some(format!("segments.drop({i})"));
                            continue;
                        }
                        if i >= tail_start {
                            absent[index] = Some(i);
                        }
                        let prefix = seg.prefix.replace('$', "\\$");
                        let raw = if seg.prefix.is_empty() {
                            at.clone()
                        } else {
                            format!("{at}.substring({})", seg.prefix.len())
                        };
                        if !seg.prefix.is_empty() {
                            conds.push(format!(
                                "{at}.startsWith(\"{prefix}\") && {at}.length > {}",
                                seg.prefix.len()
                            ));
                        }
                        let ty = self.ty(&v.payload[index].ty);
                        let base = ty.trim_end_matches('?').to_string();
                        let conversion = match base.as_str() {
                            "String" => Some(raw.clone()),
                            "Long" => Some(format!("{raw}.toLongOrNull()")),
                            "Int" => Some(format!("{raw}.toIntOrNull()")),
                            "Double" => Some(format!("{raw}.toDoubleOrNull()")),
                            "Boolean" => Some(format!("{raw}.toBooleanStrictOrNull()")),
                            // An enum with raw values: the case whose raw value is the segment's.
                            b if self.is_raw_enum(b) => {
                                Some(format!("{b}.entries.firstOrNull {{ it.rawValue.toString() == {raw} }}"))
                            }
                            // A value no path segment holds: no link opens this case.
                            _ => None,
                        };
                        match conversion {
                            Some(c) => values[index] = Some(c),
                            None => convertible = false,
                        }
                    }
                }
            }
            // A label the path does not name is the address's query (`/search?q=x`, `push(href:)` and a deep link pass it), under its
            // own name or the one `@query("screen")` gave it (`@route("/login?screen=:startsAt")`): an Optional one absent is `null`, a
            // required one absent (or not converting) opens no case.
            let mut query_none = vec![false; n];
            for (index, label) in labels.iter().enumerate() {
                if pattern.params().contains(&label.as_str()) {
                    continue;
                }
                let raw = format!("query[{:?}]", pattern.query_name(label));
                let ty = self.ty(&v.payload[index].ty);
                let conversion = match ty.trim_end_matches('?') {
                    "String" => Some(raw),
                    "Long" => Some(format!("{raw}?.toLongOrNull()")),
                    "Int" => Some(format!("{raw}?.toIntOrNull()")),
                    "Double" => Some(format!("{raw}?.toDoubleOrNull()")),
                    "Boolean" => Some(format!("{raw}?.toBooleanStrictOrNull()")),
                    b if self.is_raw_enum(b) => Some(format!(
                        "{raw}?.let {{ q -> {b}.entries.firstOrNull {{ it.rawValue.toString() == q }} }}"
                    )),
                    _ => None,
                };
                let optional = matches!(v.payload[index].ty.kind, TypeKind::Optional(_));
                match conversion {
                    Some(c) => {
                        values[index] = Some(c);
                        query_none[index] = optional;
                    }
                    None if optional => {
                        values[index] = Some("null".to_string());
                        query_none[index] = true;
                    }
                    None => {}
                }
            }
            if !convertible || values.iter().any(|v| v.is_none()) {
                continue;
            }
            let full = pattern.segments.len();
            let size = if pattern.rest().is_some() {
                format!("segments.size >= {full}")
            } else if tail_start < full {
                let sizes: Vec<String> =
                    (tail_start..=full).map(|n| format!("segments.size == {n}")).collect();
                format!("({})", sizes.join(" || "))
            } else {
                format!("segments.size == {full}")
            };
            // With an optional segment left off, the conditions on it do not apply.
            let conds: Vec<String> = conds
                .into_iter()
                .map(|c| match (tail_start..full).find(|at| c.contains(&format!("segments[{at}]"))) {
                    Some(at) => {
                        let shorter: Vec<String> =
                            (tail_start..=at).map(|n| format!("segments.size == {n}")).collect();
                        format!("({} || {c})", shorter.join(" || "))
                    }
                    None => c,
                })
                .collect();
            let cond = std::iter::once(size).chain(conds).collect::<Vec<_>>().join(" && ");
            let _ = writeln!(out, "      kotlin.run {{\n        if ({cond}) {{");
            for (i, value) in values.iter().enumerate() {
                let mut value = value.clone().unwrap_or_default();
                if let Some(at) = absent[i] {
                    // Absent: `null` (the segment is not there to read).
                    value = format!("if (segments.size < {}) null else {value}", at + 1);
                }
                let _ = writeln!(out, "          val v{i} = {value}");
            }
            // A value that did not convert (`"abc".toLongOrNull()`) is no match: the next case is tried.
            let required: Vec<String> = (0..n)
                .filter(|i| absent[*i].is_none() && !query_none[*i])
                .map(|i| format!("v{i} != null"))
                .collect();
            let guard =
                if required.is_empty() { String::new() } else { format!("if ({}) ", required.join(" && ")) };
            let args: Vec<String> = (0..n).map(|i| format!("v{i}")).collect();
            if n == 0 {
                let _ = writeln!(out, "          return {class}");
            } else {
                let _ = writeln!(out, "          {guard}return {class}({})", args.join(", "));
            }
            out.push_str("        }\n      }\n");
        }
        out.push_str("      return null\n    }\n  }\n");
        out
    }

    /// `final class` and `@Observable final class` (2.0): a Kotlin class. An `@Observable`
    /// class's stored `var`s are snapshot state, so a composable that reads one field is
    /// invalidated by that field's writes only (ADR 0002's field-level subscriptions).
    fn class_decl(&mut self, vis: &str, c: &ClassDecl) -> String {
        let name = &c.name.name;
        let members = self.members_of(name, &c.body.members);
        let inits: Vec<&FnDecl> = members
            .iter()
            .filter_map(|m| match &m.kind {
                TypeMemberKind::Func(f) if f.name.name == "init" => Some(f),
                _ => None,
            })
            .collect();
        if inits.len() > 1 {
            self.unsupported(inits[1].name.span, "a class with more than one `init`");
        }
        let init = inits.first().cloned().cloned();
        let saved_has_init = std::mem::replace(&mut self.class_has_init, init.is_some());
        let saved_this = self.this_class.replace(name.clone());
        let ctor = match &init {
            Some(f) => format!("({})", self.params(&f.params, f.func)),
            None => String::new(),
        };
        let mut supers = self.supertypes(name);
        if c.actor {
            supers.insert(0, "BloomActor()".into());
        }
        let compare = self.comparable_impl(name, &c.generics);
        if let Some((sup, _)) = &compare {
            supers.push(sup.clone());
        }
        let supers = if supers.is_empty() { String::new() } else { format!(" : {}", supers.join(", ")) };
        let mut body = String::new();
        let saved_stores = std::mem::take(&mut self.observed_stores);
        let fields = members
            .iter()
            .filter_map(|m| match &m.kind {
                TypeMemberKind::Stored { name: field, .. } if !m.modifiers.is_static => {
                    Some(field.name.clone())
                }
                _ => None,
            })
            .collect();
        let saved_fields = std::mem::replace(&mut self.class_fields, fields);
        for m in &members {
            if let TypeMemberKind::Stored { name: field, observers: Some(_), .. } = &m.kind
                && !m.modifiers.is_static
            {
                let store =
                    if c.observable { format!("{}_store", field.name) } else { format!("{}Raw", field.name) };
                self.observed_stores.insert(field.name.clone(), store);
            }
        }
        for m in &members {
            // `static let limit = 10`: hoisted under the class's qualified name, as a struct's
            // statics are, which is how its uses (`Budget.limit`) are written.
            if matches!(&m.kind, TypeMemberKind::Stored { .. }) && m.modifiers.is_static {
                let text = self.static_member(name, m, &[]);
                self.hoisted.push_str(&text);
                continue;
            }
            if let TypeMemberKind::Stored { mutable, name: field, ty, value, observers } = &m.kind {
                let observers = observers.as_deref();
                // `var identifier` beside `func setIdentifier(_:)` (or `let x` beside `func getX()`):
                // the same JVM method; the accessor takes another JVM name, Kotlin's is unchanged. Kotlin names
                // an `isMuted` property's setter `setMuted` (its getter stays `isMuted`), so `func setMuted(_:)`
                // beside `var isMuted` is that clash too.
                let cap = capitalize(&field.name);
                let set_cap = match field.name.strip_prefix("is") {
                    Some(rest) if rest.starts_with(|c: char| c.is_ascii_uppercase()) => rest.to_string(),
                    _ => cap.clone(),
                };
                let clashes = |prefix: &str, named: &str, arity: usize| {
                    members.iter().any(|f| {
                        matches!(&f.kind, TypeMemberKind::Func(g)
                            if !f.modifiers.is_static && g.name.name == format!("{prefix}{named}") && g.params.len() == arity)
                    })
                };
                if *mutable && clashes("set", &set_cap, 1) {
                    let _ = writeln!(body, "  @set:JvmName(\"set{cap}\\$field\")");
                }
                if clashes("get", &cap, 0) {
                    let _ = writeln!(body, "  @get:JvmName(\"get{cap}\\$field\")");
                }
                body.push_str(&self.stored(
                    name,
                    c,
                    m,
                    *mutable,
                    field,
                    ty.as_ref(),
                    value.as_ref(),
                    observers,
                ));
            }
        }
        if let Some(f) = &init {
            self.locals.push(HashMap::new());
            let mut inner = self.rebinds(&f.params, f.func, 2);
            let saved_init = std::mem::replace(&mut self.in_class_init, true);
            let saved_shadowing =
                std::mem::replace(&mut self.shadowing_labels, shadowing_labels(&f.params, f.func));
            inner.push_str(&self.block(&f.body.stmts, 2, Mode::Unit));
            self.shadowing_labels = saved_shadowing;
            self.in_class_init = saved_init;
            self.locals.pop();
            let _ = write!(body, "\n  init {{\n{inner}  }}\n");
        }
        let rest: Vec<TypeMember> = members
            .iter()
            .filter(|m| {
                !matches!(&m.kind, TypeMemberKind::Stored { .. })
                    && !matches!(&m.kind, TypeMemberKind::Func(f) if f.name.name == "init")
            })
            .cloned()
            .collect();
        self.actor = c.actor;
        // Its static functions are top-level (`Mutation__make`): they take the class's type parameters as a struct's do.
        let own_generics = self.decl_generics(name, &c.generics);
        let outer_generics = std::mem::replace(&mut self.owner_generics, own_generics);
        let methods = self.class_body(name, &rest, 1);
        self.owner_generics = outer_generics;
        self.actor = false;
        self.observed_stores = saved_stores;
        self.class_fields = saved_fields;
        let methods = match compare {
            Some((_, member)) => format!("{methods}{member}"),
            None => methods,
        };
        if !methods.is_empty() {
            body.push('\n');
            body.push_str(&methods);
        }
        self.class_has_init = saved_has_init;
        self.this_class = saved_this;
        let stable = if c.observable { "@Stable\n" } else { "" };
        format!(
            "{stable}{vis}class {name}{}{ctor}{supers}{}",
            Self::generics(&c.generics),
            Self::braces(body)
        )
    }

    /// A class's field type as the checker resolved it, in Kotlin.
    fn class_field_kty(&self, owner: &str, field: &str) -> Option<String> {
        let def = self.file.checked.defs.iter().find(|d| d.name == *owner)?;
        let f = def.fields().iter().find(|f| f.name == field)?;
        self.kty(&f.ty)
    }

    /// A class's stored property.
    #[allow(clippy::too_many_arguments)]
    fn stored(
        &mut self,
        owner: &str,
        c: &ClassDecl,
        m: &TypeMember,
        mutable: bool,
        field: &Ident,
        ty: Option<&TypeExpr>,
        value: Option<&Expr>,
        observers: Option<&Observers>,
    ) -> String {
        // A class's static functions are emitted beside it, outside the Kotlin class: a private field one of them names
        // (`session.stopLifecycle = …` in `static func start`) is the module's, not the class's alone.
        let statics_read = m.visibility == Visibility::Private
            && c.body.members.iter().any(|other| {
                other.modifiers.is_static
                    && matches!(&other.kind, TypeMemberKind::Func(f) if mentions_ident(&f.body, &field.name))
            });
        let vis = if statics_read { "" } else { Self::visibility(m.visibility) };
        let over = if self.decls.is_requirement(owner, &field.name) { "override " } else { "" };
        // A field that owns its array or dictionary (`bloom_lang::cow`): mutable storage of its own,
        // written in place (`self.dark[i] = v` is one store, never a copy of the whole list).
        if mutable
            && observers.is_none()
            && !m.modifiers.is_lazy
            && self.owned_field_named(owner, &field.name)
        {
            let kty = match ty {
                Some(t) => Some(self.mutable_written(t)),
                None => self.class_field_kty(owner, &field.name).map(|t| mutable_ty(&t)),
            };
            let annotated = kty.map(|t| format!(": {t}")).unwrap_or_default();
            let name = kw(&field.name);
            return match value {
                Some(v) => {
                    let v = self.mutable_value(v);
                    format!("  {over}{vis}var {name}{annotated} = {v}\n")
                }
                None => format!("  {over}{vis}var {name}{annotated}\n"),
            };
        }
        let written = ty.map(|t| self.ty(t));
        let annotated = written.as_ref().map(|t| format!(": {t}")).unwrap_or_default();
        let setter = match m.modifiers.setter {
            Some((Visibility::Private, _)) => "\n    private set",
            _ => "",
        };
        let name = kw(&field.name);
        // `lazy var total: Int = e` (Swift's): `e` evaluated on the first read, and settable.
        if m.modifiers.is_lazy
            && let Some(v) = value
        {
            let annotated = match &written {
                Some(t) => format!(": {t}"),
                None => {
                    self.class_field_kty(owner, &field.name).map(|t| format!(": {t}")).unwrap_or_default()
                }
            };
            let v = self.expr(v);
            return format!("  {over}{vis}var {name}{annotated} by BloomLazy {{ {v} }}\n");
        }
        // `var cursor: String?` starts as none, as Swift's optional does. A `let` does not: an `init` that
        // writes it (`self.id = id`) is its one assignment, which Kotlin refuses over a default.
        let none = Expr { id: bloom_lang::backend::ExprId(u32::MAX), kind: ExprKind::None, span: field.span };
        let set_by_init = !mutable && self.class_has_init;
        let value = value.or(match ty.map(|t| &t.kind) {
            Some(TypeKind::Optional(_)) if !set_by_init => Some(&none),
            _ => None,
        });
        // `var count = 0 { willSet { … } didSet { … } }`: Kotlin's `set`, the observers around the
        // store. An `@Observable` field keeps its snapshot state in a private backing property.
        if let Some(o) = observers {
            let Some(v) = value else {
                self.unsupported(o.span, "an observed property with no initial value");
                return String::new();
            };
            let v = self.expr(v);
            let (store, decl) = if c.observable {
                let store = format!("{}_store", field.name);
                let state = match &written {
                    Some(t) => format!("mutableStateOf<{t}>({v})"),
                    None => format!("mutableStateOf({v})"),
                };
                (
                    store.clone(),
                    format!(
                        "  private var {store} by {state}\n  {over}{vis}var {name}{annotated}\n    get() = {store}\n"
                    ),
                )
            } else {
                // A store of its own, so a write that bypasses the observers can reach it.
                let store = format!("{}Raw", field.name);
                let annotated = match &written {
                    Some(t) => format!(": {t}"),
                    None => {
                        self.class_field_kty(owner, &field.name).map(|t| format!(": {t}")).unwrap_or_default()
                    }
                };
                (
                    store.clone(),
                    format!(
                        "  private var {store}{annotated} = {v}\n  {over}{vis}var {name}{annotated}\n    get() = {store}\n"
                    ),
                )
            };
            let mut set = String::from("    set(bloomNew) {\n");
            if let Some(w) = &o.will_set {
                let n = w.param.as_ref().map_or("newValue".to_string(), |n| kw(&n.name));
                let _ = writeln!(set, "      val {n} = bloomNew");
                set.push_str(&self.block(&w.body.stmts, 3, Mode::Unit));
            }
            if let Some(d) = &o.did_set {
                let n = d.param.as_ref().map_or("oldValue".to_string(), |n| kw(&n.name));
                let _ = writeln!(set, "      val {n} = {store}");
                let _ = writeln!(set, "      {store} = bloomNew");
                set.push_str(&self.block(&d.body.stmts, 3, Mode::Unit));
            } else {
                let _ = writeln!(set, "      {store} = bloomNew");
            }
            set.push_str("    }\n");
            if !setter.is_empty() {
                self.unsupported(o.span, "an observed property with a `private(set)`");
            }
            return format!("{decl}{set}");
        }
        // `@ObservationIgnored var`: a plain field, its writes never a recomposition (a `@State`
        // Mutation's callbacks, written again in each composition: `state_refresh`).
        let ignored = m.modifiers.attrs.iter().any(|a| a.name.name == "ObservationIgnored");
        match (mutable && c.observable && !ignored, value) {
            (true, Some(v)) => {
                let v = self.expr(v);
                let state = match &written {
                    Some(t) => format!("mutableStateOf<{t}>({v})"),
                    None => format!("mutableStateOf({v})"),
                };
                format!("  {over}{vis}var {name}{annotated} by {state}{setter}\n")
            }
            // Written by `init` (`self.collapsed = collapsed`): snapshot state from that first write.
            (true, None) => {
                let annotated = match &written {
                    Some(t) => format!(": {t}"),
                    None => {
                        self.class_field_kty(owner, &field.name).map(|t| format!(": {t}")).unwrap_or_default()
                    }
                };
                format!("  {over}{vis}var {name}{annotated} by BloomInitState(){setter}\n")
            }
            (false, Some(v)) => {
                let v = self.expr(v);
                let kind = if mutable { "var" } else { "val" };
                format!("  {over}{vis}{kind} {name}{annotated} = {v}{setter}\n")
            }
            // Assigned by `init`, in the class's `init { }` block.
            (false, None) => {
                let kind = if mutable { "var" } else { "val" };
                format!("  {over}{vis}{kind} {name}{annotated}{setter}\n")
            }
        }
    }

    /// `protocol P: Q { var x: T { get }; func f(_ a: A) -> R }`: a Kotlin interface.
    fn protocol_decl(&mut self, vis: &str, p: &ProtocolDecl) -> String {
        let parents: Vec<String> = p.inherits.iter().filter_map(crate::type_name).collect();
        let supers = if parents.is_empty() { String::new() } else { format!(" : {}", parents.join(", ")) };
        let mut body = String::new();
        for r in &p.requirements {
            match r {
                Requirement::Property { is_static: true, span, .. } => {
                    self.unsupported(*span, "a static requirement (a type's witness)");
                }
                Requirement::Func { decl, is_static: true } => {
                    self.unsupported(decl.span, "a static requirement (a type's witness)");
                }
                // `associatedtype Item`: the interface's type parameter (`interface Container<Item>`).
                Requirement::AssociatedType { .. } => {}
                Requirement::Property { name, ty, settable, .. } => {
                    let kind = if *settable { "var" } else { "val" };
                    let _ = writeln!(body, "  {kind} {}: {}", kw(&name.name), self.ty(ty));
                }
                Requirement::Func { decl, .. }
                    if let Some(f) = self.default_of(&p.name.name, &decl.name.name) =>
                {
                    // Swift's default implementation (an extension's member of the name): the
                    // interface's own body, which a conformer's member overrides.
                    body.push_str(&self.func("", &f, None, 1));
                }
                Requirement::Func { decl, .. } => {
                    let params = self.params(&decl.params, decl.func);
                    let ret = match &decl.ret {
                        Some(t) if !Self::is_drawn_result(t) => format!(": {}", self.ty(t)),
                        _ => String::new(),
                    };
                    let suspend = if decl.is_async { "suspend " } else { "" };
                    let _ = writeln!(body, "  {suspend}fun {}({params}){ret}", kw(&decl.name.name));
                }
            }
        }
        // Its associated types are its type parameters, in order, each bounded as declared.
        let assoc: Vec<String> = p
            .requirements
            .iter()
            .filter_map(|r| match r {
                Requirement::AssociatedType { name, bound, .. } => {
                    let bound = bound.as_ref().and_then(|b| match crate::type_name(b).as_deref() {
                        Some(
                            "Equatable" | "Hashable" | "Sendable" | "Codable" | "Encodable" | "Decodable",
                        ) => None,
                        Some("Comparable") => Some(format!("Comparable<{}>", name.name)),
                        _ => Some(self.ty(b)),
                    });
                    Some(match bound {
                        Some(b) => format!("{} : {b}", name.name),
                        None => name.name.clone(),
                    })
                }
                _ => None,
            })
            .collect();
        let mut assoc = assoc;
        if self.decls.self_protocols.contains(&p.name.name) {
            // Inside the protocol its associated types are its own type parameters (`Item`), not a conformer's (`Self_Item`).
            let mut args = vec!["Self".to_string()];
            args.extend(self.assoc_names(&p.name.name));
            assoc.insert(0, format!("Self : {}<{}>", p.name.name, args.join(", ")));
        }
        let generics = if assoc.is_empty() { String::new() } else { format!("<{}>", assoc.join(", ")) };
        format!("{vis}interface {}{generics}{supers}{}", p.name.name, Self::braces(body))
    }

    fn extension(&mut self, x: &ExtensionDecl) -> String {
        let mut out = String::new();
        if !x.body.conformances.is_empty() {
            let why = if self.decls.declared.contains(&x.name.name) {
                "a type declared in another file"
            } else {
                "a type the program does not declare"
            };
            self.unsupported(x.name.span, format!("a conformance added to `{}`, {why}", x.name.name));
        }
        let saved = std::mem::take(&mut self.type_subst);
        for (name, ty) in &x.same_types {
            let t = self.ty(ty);
            self.type_subst.insert(name.name.clone(), t);
        }
        // A protocol's extension: a requirement's default is the interface's own (`protocol_decl`).
        let protocol = self.decls.protocols.contains_key(&x.name.name);
        let defaults = if protocol && x.constraints.is_empty() {
            self.protocol_defaults(&x.name.name)
        } else {
            Vec::new()
        };
        // `where Self: Pinned`: a `Self` bounded by the protocol and each constraint.
        let saved_where = std::mem::take(&mut self.ext_where);
        if protocol && !x.constraints.is_empty() {
            self.ext_where.push(format!("Self : {}", self.protocol_of(&x.name.name, "Self")));
            for (_, bound) in &x.constraints {
                let b = match crate::type_name(bound) {
                    Some(p) if self.decls.protocols.contains_key(&p) => self.protocol_of(&p, "Self"),
                    _ => self.ty(bound),
                };
                self.ext_where.push(format!("Self : {b}"));
            }
        }
        for m in &x.body.members {
            if let TypeMemberKind::Func(f) = &m.kind
                && defaults.contains(&f.name.name)
            {
                continue;
            }
            out.push_str(&self.extension_member(&x.name.name, m));
        }
        self.ext_where = saved_where;
        self.type_subst = saved;
        out
    }

    /// `extension Paged where T: PageOfItems` of a generic type declared here: its members read what the constraints give the type's
    /// parameters (`T.Item`, `replacingItems`), which a member of its class cannot (the class takes any `T`). Each is a Kotlin
    /// extension of the type, its parameters bounded as the constraints say (`fun <T : PageOfItems<T, T_Item>, T_Item>
    /// Paged<T>.mapItems(…)`), which a call reads as it reads a member.
    fn constrained_extension(&mut self, x: &ExtensionDecl) -> String {
        let generics: Vec<String> = self
            .file
            .ast
            .items
            .iter()
            .find_map(|i| match &i.kind {
                ItemKind::Struct(s) if s.name.name == x.name.name => Some(&s.generics),
                ItemKind::Class(c) if c.name.name == x.name.name => Some(&c.generics),
                _ => None,
            })
            .map(|g| g.iter().map(|g| g.name.clone()).collect())
            .unwrap_or_default();
        let mut params = Vec::new();
        let mut implied = Vec::new();
        let mut scope = Vec::new();
        let mut wheres = Vec::new();
        for g in &generics {
            let mut bounds = Vec::new();
            for (_, bound) in x.constraints.iter().filter(|(n, _)| n.name == *g) {
                bounds.push(match crate::type_name(bound) {
                    Some(p) if self.decls.protocols.contains_key(&p) => {
                        for a in self.assoc_names(&p) {
                            implied.push(format!("{g}_{a}"));
                            scope.push(format!("{g}.{a}"));
                        }
                        self.protocol_of(&p, g)
                    }
                    _ => self.ty(bound),
                });
            }
            match bounds.as_slice() {
                [] => params.push(g.clone()),
                [one] => params.push(format!("{g} : {one}")),
                many => {
                    params.push(g.clone());
                    wheres.extend(many.iter().map(|b| format!("{g} : {b}")));
                }
            }
        }
        params.extend(implied);
        let receiver = format!("{}<{}>", x.name.name, generics.join(", "));
        let head = params.join(", ");
        let where_clause =
            if wheres.is_empty() { String::new() } else { format!(" where {}", wheres.join(", ")) };
        let saved = std::mem::replace(&mut self.assoc_scope, scope.clone());
        let mut out = String::new();
        for m in &x.body.members {
            let vis = Self::visibility(m.visibility);
            match &m.kind {
                TypeMemberKind::Func(f) if !m.modifiers.is_static => {
                    let text = self.func(vis, f, Some(&receiver), 0);
                    // `func` reads the member's own associated types (its scope) and type parameters (`fun <U> `).
                    self.assoc_scope = scope.clone();
                    let text = if text.contains("fun <") {
                        text.replacen("fun <", &format!("fun <{head}, "), 1)
                    } else {
                        text.replacen("fun ", &format!("fun <{head}> "), 1)
                    };
                    out.push_str(&text.replacen(" {\n", &format!("{where_clause} {{\n"), 1));
                }
                TypeMemberKind::Computed { name, ty: rty, body, setter: None } if !m.modifiers.is_static => {
                    let rt = self.ty(rty);
                    self.locals.push(HashMap::new());
                    let body_text = self.block(&body.stmts, 2, Mode::Value);
                    self.locals.pop();
                    let _ = write!(
                        out,
                        "{vis}val <{head}> {receiver}.{}: {rt}{where_clause}\n  get() {{\n{body_text}  }}\n",
                        kw(&name.name)
                    );
                }
                _ => {
                    self.unsupported(
                        m.span,
                        format!("this member of a constrained extension of `{}`", x.name.name),
                    );
                }
            }
        }
        self.assoc_scope = saved;
        out
    }

    /// Whether `name` is this file's `let name = defineTokens(…)`, or another file's of the program that this file does not
    /// shadow with a declaration of its own.
    fn is_token_table(&self, name: &str) -> bool {
        // An alias of a table (`let liveRoomTokens = liveTokens`) is read as its table is.
        if let Some(target) = self.decls.token_aliases.get(name)
            && target != name
            && self.decls.token_tables.contains(target)
            && !self.file.ast.items.iter().any(|i| matches!(&i.kind, ItemKind::Const(c) if c.name.name == name && !matches!(&c.value.kind, ExprKind::Name(_))))
        {
            return true;
        }
        if self.decls.token_tables.contains(name)
            && !self
                .file
                .ast
                .items
                .iter()
                .any(|i| matches!(&i.kind, ItemKind::Const(c) if c.name.name == name))
        {
            return true;
        }
        self.file.ast.items.iter().any(|i| match &i.kind {
                ItemKind::Const(c) if c.name.name == name => matches!(&c.value.kind,
                    ExprKind::Call(call) if matches!(&call.callee.kind, ExprKind::Name(f) if f == "defineTokens")),
                _ => false,
            })
    }

    /// The default implementation of `protocol`'s requirement `name` in this file.
    fn default_of(&self, protocol: &str, name: &str) -> Option<FnDecl> {
        if !self.protocol_defaults(protocol).iter().any(|n| n == name) {
            return None;
        }
        self.file.ast.items.iter().find_map(|i| match &i.kind {
            ItemKind::Extension(x) if x.name.name == protocol && x.constraints.is_empty() => {
                x.body.members.iter().find_map(|m| match &m.kind {
                    TypeMemberKind::Func(f) if f.name.name == name && !m.modifiers.is_static => {
                        Some(f.clone())
                    }
                    _ => None,
                })
            }
            _ => None,
        })
    }

    /// The requirements of `protocol` an unconstrained extension of it in this file implements
    /// (Swift's default implementations), by name.
    fn protocol_defaults(&self, protocol: &str) -> Vec<String> {
        let Some(required) = self.decls.protocols.get(protocol) else { return Vec::new() };
        self.file
            .ast
            .items
            .iter()
            .filter_map(|i| match &i.kind {
                ItemKind::Extension(x) if x.name.name == protocol && x.constraints.is_empty() => Some(x),
                _ => None,
            })
            .flat_map(|x| x.body.members.iter())
            .filter_map(|m| match &m.kind {
                TypeMemberKind::Func(f) if !m.modifiers.is_static && required.contains(&f.name.name) => {
                    Some(f.name.name.clone())
                }
                _ => None,
            })
            .collect()
    }

    /// A member of a type the program does not declare (`String`, `[T]`): a Kotlin extension.
    fn extension_member(&mut self, ty: &str, m: &TypeMember) -> String {
        let vis = Self::visibility(m.visibility);
        let (mut receiver, all_params) = builtin_receiver(ty);
        // `where Element == Int`: the receiver of that argument, `Element` no parameter of it.
        let params: Vec<&str> = all_params
            .iter()
            .copied()
            .filter(|p| !self.type_subst.contains_key(p.split(" :").next().unwrap_or(p)))
            .collect();
        for (name, t) in &self.type_subst {
            receiver = receiver
                .replace(&format!("<{name}>"), &format!("<{t}>"))
                .replace(&format!("{name}?"), &format!("{t}?"));
            receiver = receiver.replace(&format!(", {name}>"), &format!(", {t}>"));
        }
        // `extension Scaled` of a protocol naming `Self`: its members extend `Self : Scaled<Self>`,
        // so `doubled() -> Self` is the conformer's own type.
        let self_bound = format!("Self : {ty}<Self>");
        let mut params = params;
        let constrained = !self.ext_where.is_empty() && !m.modifiers.is_static;
        if constrained {
            receiver = "Self".into();
            params.insert(0, "Self");
        } else if self.decls.self_protocols.contains(ty) && !m.modifiers.is_static {
            receiver = "Self".into();
            params.insert(0, self_bound.as_str());
        }
        let params = params.as_slice();
        let generic = if params.is_empty() { String::new() } else { format!("<{}> ", params.join(", ")) };
        let generic = generic.as_str();
        // `init(…)` of a built-in type (`Date(timeIntervalSince1970:)`): a function of its labels
        // returning the value its body makes (`Date__init_timeIntervalSince1970`), as the checker
        // lowers it (`init_name`).
        if let TypeMemberKind::Func(f) = &m.kind
            && f.name.name == "init"
            && !self.decls.declared.contains(ty)
        {
            let text = self.init_func(&receiver, f, vis, 0);
            return with_type_params(text, &params.iter().map(|p| p.to_string()).collect::<Vec<_>>());
        }
        // A static member of any type is a top-level declaration (`String__decode`).
        if m.modifiers.is_static {
            let params: Vec<String> = params.iter().map(|p| p.to_string()).collect();
            return self.static_member(ty, m, &params);
        }
        // `extension Optional`'s members extend `Wrapped?`, which every Kotlin type is: named
        // `Optional_m` so they never take a list's `flatMap` (its calls name them so, `call`).
        let renamed;
        let m = if ty == "Optional"
            && let TypeMemberKind::Func(f) = &m.kind
        {
            let mut f = f.clone();
            f.name.name = format!("Optional_{}", f.name.name);
            renamed = TypeMember { kind: TypeMemberKind::Func(f), ..m.clone() };
            &renamed
        } else if let TypeMemberKind::Func(f) = &m.kind
            && self.decls.overloaded_members.contains(&(ty.to_string(), f.name.name.clone()))
        {
            // Methods told apart by their labels (`spelled(digits:)`, `spelled(currency:)`): named by them, as their calls name them.
            let mut f = f.clone();
            f.name.name = crate::overload_kotlin(&f.name.name, &crate::fn_labels(&f));
            renamed = TypeMember { kind: TypeMemberKind::Func(f), ..m.clone() };
            &renamed
        } else {
            m
        };
        match &m.kind {
            TypeMemberKind::Subscript { span, .. } => {
                self.unsupported(*span, "a `subscript` in an extension");
                String::new()
            }
            TypeMemberKind::Func(f) if !params.is_empty() && !f.generics.is_empty() => {
                let text = self.func(vis, f, Some(&receiver), 0);
                text.replacen("fun <", &format!("fun <{}, ", params.join(", ")), 1)
            }
            TypeMemberKind::Func(f) if constrained => {
                let text = self.func(vis, f, Some(&receiver), 0);
                let text = text.replacen("fun ", &format!("fun {generic}"), 1);
                text.replacen(" {\n", &format!(" where {} {{\n", self.ext_where.join(", ")), 1)
            }
            TypeMemberKind::Func(f) => {
                let text = self.func(vis, f, Some(&receiver), 0);
                text.replacen("fun ", &format!("fun {generic}"), 1)
            }
            TypeMemberKind::Computed { name, ty: rty, body, setter } => {
                if let Some(st) = setter {
                    self.unsupported(st.span, "a `set` in an extension");
                }
                let rt = self.ty(rty);
                self.locals.push(HashMap::new());
                let body_text = self.block(&body.stmts, 2, Mode::Value);
                self.locals.pop();
                format!(
                    "{vis}val {generic}{receiver}.{}: {rt}\n  get() {{\n{body_text}  }}\n",
                    kw(&name.name)
                )
            }
            TypeMemberKind::Stored { name, .. } => {
                self.unsupported(name.span, "a stored property in an extension");
                String::new()
            }
            TypeMemberKind::Let(l) => {
                self.unsupported(l.span, "a `let` in an extension of a type the program does not declare");
                String::new()
            }
            TypeMemberKind::Type(item) => {
                self.unsupported(
                    item.span,
                    "a nested type in an extension of a type the program does not declare",
                );
                String::new()
            }
        }
    }

    /// A member inside its type's Kotlin class, interface or enum class, at `indent`.
    fn member(&mut self, ty: &str, m: &TypeMember, indent: usize) -> String {
        let p = pad(indent);
        let over = if !m.modifiers.is_static && self.decls.is_requirement(ty, Self::member_name(m)) {
            "override "
        } else {
            ""
        };
        let vis = format!("{over}{}", Self::visibility(m.visibility));
        match &m.kind {
            // `static func ==`: a data class's `==` is structural already.
            TypeMemberKind::Func(f) if f.name.name == "==" => String::new(),
            TypeMemberKind::Func(f) if self.actor && !m.modifiers.is_static => {
                self.isolated_method(&vis, f, indent, "isolated")
            }
            // A `@MainActor` class's async method: on the main actor, wherever it is called from.
            // Its synchronous ones are called in place, from code isolated there already.
            TypeMemberKind::Func(f)
                if self.main_actor && !m.modifiers.is_static && f.is_async && f.generics.is_empty() =>
            {
                self.isolated_method(&vis, f, indent, "mainIsolated")
            }
            // A struct's `mutating func`: its lowered function (`class_body`).
            TypeMemberKind::Func(_) if m.modifiers.is_mutating && !self.decls.classes.contains(ty) => {
                String::new()
            }
            // One of the type's methods that share a name and differ by their labels: named by them (`invalidate_0_exactly_refetch`),
            // as its calls name it.
            TypeMemberKind::Func(f)
                if !m.modifiers.is_static
                    && self.decls.overloaded_members.contains(&(ty.to_string(), f.name.name.clone())) =>
            {
                let mut f = f.clone();
                f.name.name = crate::overload_kotlin(&f.name.name, &crate::fn_labels(&f));
                self.func(&vis, &f, None, indent)
            }
            TypeMemberKind::Func(f) => self.func(&vis, f, None, indent),
            // `var area: Double { get { … } set { … } }` of a class: Kotlin's own `set(newValue)`,
            // which `x.area = v` calls. A struct's runs on a copy written back (`T$set$name`): not yet.
            TypeMemberKind::Computed { name, ty: rty, body, setter: Some(st) }
                if self.decls.classes.contains(ty) =>
            {
                let rt = self.ty(rty);
                self.locals.push(HashMap::new());
                let get = self.block(&body.stmts, indent + 2, Mode::Value);
                let param = st.param.as_ref().map_or("newValue".to_string(), |n| kw(&n.name));
                let set = self.block(&st.body.stmts, indent + 2, Mode::Unit);
                self.locals.pop();
                format!(
                    "{p}{vis}var {}: {rt}\n{p}  get() {{\n{get}{p}  }}\n{p}  set({param}) {{\n{set}{p}  }}\n",
                    kw(&name.name)
                )
            }
            // A struct's: the getter here, its `set` the lowered `T$set$name` (`class_body`), which a
            // write calls on a copy and writes back.
            TypeMemberKind::Computed { name, ty: rty, body, .. } => {
                let rt = self.ty(rty);
                self.locals.push(HashMap::new());
                let text = match body.stmts.as_slice() {
                    [Stmt { kind: StmtKind::Expr(e), .. }]
                        if !matches!(e.kind, ExprKind::If(_) | ExprKind::Match(_)) =>
                    {
                        format!("{p}{vis}val {}: {rt}\n{p}  get() = {}\n", kw(&name.name), self.expr(e))
                    }
                    stmts => {
                        let body_text = self.block(stmts, indent + 2, Mode::Value);
                        format!("{p}{vis}val {}: {rt}\n{p}  get() {{\n{body_text}{p}  }}\n", kw(&name.name))
                    }
                };
                self.locals.pop();
                text
            }
            TypeMemberKind::Let(l) => {
                let text = self.let_stmt(l, indent);
                format!("{p}{vis}{}", text.trim_start())
            }
            // A nested type (Swift's): a Kotlin nested class, so `Locale.HourCycle` names it as
            // written. Its statics are hoisted under its qualified name (`Locale_HourCycle__…`).
            TypeMemberKind::Type(item) if matches!(&item.kind, ItemKind::Alias(a) if a.generics.is_empty()) => {
                String::new()
            }
            TypeMemberKind::Type(item) => {
                let outer = self.qualified(ty);
                self.nest.push(outer);
                let text = self.item(item);
                self.nest.pop();
                text.lines()
                    .map(|l| if l.is_empty() { "\n".to_string() } else { format!("{p}{l}\n") })
                    .collect()
            }
            // `static let shared = …`: a companion object's property.
            TypeMemberKind::Stored { mutable, name, ty: t, value: Some(v), .. } if m.modifiers.is_static => {
                let kind = if *mutable { "var" } else { "val" };
                let t = t.as_ref().map(|t| format!(": {}", self.ty(t))).unwrap_or_default();
                let v = self.expr(v);
                format!("{p}{vis}{kind} {}{t} = {v}\n", kw(&name.name))
            }
            // A struct's stored properties are its constructor's fields (`struct_decl`); its
            // observers run in its lowered setter (`T$set$name`, `class_body`), which a write calls.
            TypeMemberKind::Stored { .. } => String::new(),
            // `class_body` emits the lowered getter and setter.
            TypeMemberKind::Subscript { .. } => String::new(),
        }
    }

    fn member_name(m: &TypeMember) -> &str {
        match &m.kind {
            TypeMemberKind::Func(f) => &f.name.name,
            TypeMemberKind::Computed { name, .. } | TypeMemberKind::Stored { name, .. } => &name.name,
            TypeMemberKind::Subscript { .. } => "subscript",
            TypeMemberKind::Let(_) | TypeMemberKind::Type(_) => "",
        }
    }

    /// A method whose body runs isolated through `runner`: an actor's, on the actor's own serial
    /// dispatcher (`BloomActor.isolated`), so it is `suspend` to its callers, as Swift's are
    /// `async`; a `@MainActor` async one's, on the main actor (`mainIsolated`).
    fn isolated_method(&mut self, vis: &str, f: &FnDecl, indent: usize, runner: &str) -> String {
        let p = pad(indent);
        let params = self.params(&f.params, f.func);
        let ret = match &f.ret {
            Some(t) => format!(": {}", self.ty(t)),
            None => String::new(),
        };
        self.locals.push(HashMap::new());
        let saved = self.return_label.replace(runner.into());
        let mut body = self.rebinds(&f.params, f.func, indent + 1);
        let saved_shadowing =
            std::mem::replace(&mut self.shadowing_labels, shadowing_labels(&f.params, f.func));
        let mode = if f.ret.is_some() { Mode::Lambda } else { Mode::Unit };
        // The lambda is the method's whole body: a `return` after an `async let` returns from it.
        self.fn_body = true;
        body.push_str(&self.block(&f.body.stmts, indent + 1, mode));
        self.fn_body = false;
        self.shadowing_labels = saved_shadowing;
        self.return_label = saved;
        self.locals.pop();
        format!("{p}{vis}suspend fun {}({params}){ret} = {runner} {{\n{body}{p}}}\n", kw(&f.name.name))
    }

    fn params(&mut self, params: &[Param], func: bool) -> String {
        let mut out = Vec::new();
        for p in params {
            let info = crate::param_info(p, func);
            // The label is what call sites write, so it is the Kotlin name; the body's name
            // for it is bound below when they differ.
            let name = info.label.clone().unwrap_or_else(|| p.name.name.replace('$', "p"));
            let ty = self.ty(&p.ty);
            // `_ xs: Int...` (Swift's variadic): Kotlin's `vararg`, a list again in the body
            // (`rebinds`).
            if p.rest {
                let elem =
                    ty.strip_prefix("List<").and_then(|t| t.strip_suffix('>')).unwrap_or(&ty).to_string();
                out.push(format!("vararg {}: {elem}", kw(&name)));
                continue;
            }
            // `inout`: the caller's place in a box; an array or a dictionary is written in place, and so is an alias of one
            // (`inout errors: LinkFormErrors` of `typealias LinkFormErrors = [String: String]`, Kotlin's read-only `Map`).
            let ty = if p.inout { format!("InOut<{}>", self.mutable_written(&p.ty)) } else { ty };
            let ty = self.unsafe_variance.iter().fold(ty, |t, g| {
                if mentions(&t, g) { replace_ident(&t, g, &format!("@UnsafeVariance {g}")) } else { t }
            });
            let default = match &p.default {
                Some(d) => format!(" = {}", self.expr(d)),
                None => String::new(),
            };
            out.push(format!("{}: {ty}{default}", kw(&name)));
        }
        out.join(", ")
    }

    /// Binds a parameter's body name when its label differs (`of name: String`).
    fn rebinds(&self, params: &[Param], func: bool, indent: usize) -> String {
        let mut out = String::new();
        for p in params {
            let info = crate::param_info(p, func);
            if p.rest {
                let given = info.label.clone().unwrap_or_else(|| p.name.name.replace('$', "p"));
                let _ = writeln!(out, "{}val {} = {}.toList()", pad(indent), kw(&p.name.name), kw(&given));
            } else if let Some(label) = &info.label
                && label != &p.name.name
            {
                let _ = writeln!(out, "{}val {} = {}", pad(indent), kw(&p.name.name), kw(label));
            }
        }
        out
    }

    fn func(&mut self, vis: &str, f: &FnDecl, receiver: Option<&str>, indent: usize) -> String {
        let implicit = self.file.checked.assoc_generics.get(&f.span).cloned().unwrap_or_default();
        let saved = std::mem::replace(&mut self.assoc_scope, implicit);
        // `where U == T`: `U` is no type parameter of its own, but `T` in the signature and body.
        let saved_subst = self.type_subst.clone();
        let mut f = std::borrow::Cow::Borrowed(f);
        if !f.same_types.is_empty() {
            let fixed: Vec<(String, String)> =
                f.same_types.iter().map(|(n, t)| (n.name.clone(), self.ty(t))).collect();
            let owned = f.to_mut();
            owned.generics.retain(|g| !fixed.iter().any(|(n, _)| *n == g.name));
            for (n, t) in fixed {
                self.type_subst.insert(n, t);
            }
        }
        let text = self.func_text(vis, &f, receiver, indent);
        self.type_subst = saved_subst;
        self.assoc_scope = saved;
        text
    }

    fn func_text(&mut self, vis: &str, f: &FnDecl, receiver: Option<&str>, indent: usize) -> String {
        let returns_view = f.ret.as_ref().is_some_and(Self::is_drawn_result);
        // `-> View?`: the lambda that draws the view, or none (`null`), never a drawing that may be empty.
        let optional_view = matches!(f.ret.as_ref().map(|t| &t.kind), Some(TypeKind::Optional(inner)) if Self::is_view_type(inner));
        let ret = match &f.ret {
            Some(_) if optional_view => ": (@Composable () -> Unit)?".to_string(),
            Some(t) if returns_view => {
                let _ = t;
                String::new()
            }
            Some(t) => format!(": {}", self.ty(t)),
            None => String::new(),
        };
        let suspend = if f.is_async { "suspend " } else { "" };
        // A hook (a function with `@State var`s, or calling a hook) composes: its state is
        // remembered in its caller's composition.
        // A hook by React's rule (`useKeyedQuery`) that calls another (`useKeyedQueryState`, Compose's) composes too.
        let hook = f.body.stmts.iter().any(|s| matches!(&s.kind, StmtKind::Var(v) if v.state.is_some()))
            || (bloom_lang::backend::is_hook_name(&f.name.name) && calls_hook(&f.body));
        // A colour is the theme's, read from the composition (`Colors.primary` is a composable getter): a function that gives one
        // back reads it there too, as the getters do (`@ReadOnlyComposable`), so a view's body or another such function calls it.
        let reads_theme = !returns_view
            && !hook
            && !f.is_async
            && ret.trim_start_matches(": ").trim_end_matches('?') == "androidx.compose.ui.graphics.Color";
        let composable = if returns_view || hook {
            "@Composable "
        } else if reads_theme {
            "@Composable @ReadOnlyComposable "
        } else {
            ""
        };
        let recv = receiver.map(|r| format!("{r}.")).unwrap_or_default();
        let (type_params, where_clause) = self.type_params(f);
        let mut params = self.params(&f.params, f.func);
        let saved_codecs = std::mem::take(&mut self.codecs);
        for (name, ty, comparable) in self.witness_params_of(f) {
            if !params.is_empty() {
                params.push_str(", ");
            }
            if comparable {
                // `T: Comparable`'s `<`, which `a < b` and `sorted()` of a `T` call.
                let _ = write!(params, "{name}: ({ty}, {ty}) -> Boolean");
            } else {
                let _ = write!(params, "{name}: Codec<{ty}>");
                self.codecs.insert(ty, name);
            }
        }
        let mut scope = HashMap::new();
        for p in &f.params {
            if let TypeKind::Named { name, .. } = &p.ty.kind {
                scope.insert(p.name.name.clone(), name.name.clone());
            }
        }
        self.locals.push(scope);
        let mode = if optional_view {
            Mode::ViewSlot
        } else if returns_view {
            Mode::View
        } else if f.ret.is_some() {
            Mode::Value
        } else {
            Mode::Unit
        };
        let saved_inouts = std::mem::replace(
            &mut self.inout_params,
            f.params.iter().filter(|p| p.inout).map(|p| p.name.span).collect(),
        );
        let mut body = self.rebinds(&f.params, f.func, indent + 1);
        let saved_shadowing =
            std::mem::replace(&mut self.shadowing_labels, shadowing_labels(&f.params, f.func));
        self.fn_body = true;
        let saved_view_fn = std::mem::replace(&mut self.view_fn, returns_view);
        let saved_optional = std::mem::replace(&mut self.optional_view_fn, optional_view);
        let saved_label = self.return_label.take();
        body.push_str(&self.block(&f.body.stmts, indent + 1, mode));
        if optional_view {
            let _ = writeln!(body, "{}return null", pad(indent + 1));
        }
        self.return_label = saved_label;
        self.view_fn = saved_view_fn;
        self.optional_view_fn = saved_optional;
        self.fn_body = false;
        self.shadowing_labels = saved_shadowing;
        self.inout_params = saved_inouts;
        self.locals.pop();
        self.codecs = saved_codecs;
        let p = pad(indent);
        format!(
            "{p}{composable}{vis}{suspend}fun {type_params}{recv}{}({params}){ret}{where_clause} {{\n{body}{p}}}\n",
            decl_name(&f.name.name)
        )
    }

    /// A generic function's witness parameters a Kotlin call passes, in order: each one's name,
    /// its type parameter, and whether it is a `Comparable`'s `<` (else a `Codable`'s codec, which
    /// `T.self` reads). A call passes them after its arguments (`witness_args`).
    fn witness_params_of(&self, f: &FnDecl) -> Vec<(String, String, bool)> {
        let Some(params) = self.file.checked.witness_params.get(&f.span) else { return Vec::new() };
        params
            .iter()
            .filter_map(|(name, index, bound)| {
                let comparable = match bound {
                    bloom_lang::backend::Bound::Codable => false,
                    bloom_lang::backend::Bound::Comparable => true,
                    _ => return None,
                };
                let ty = f.generics.get(*index as usize)?.name.clone();
                Some((witness_name(name), ty, comparable))
            })
            .collect()
    }

    /// The witnesses a generic call passes after its arguments: its codecs.
    fn witness_args(&mut self, call_id: bloom_lang::backend::ExprId) -> Vec<String> {
        use bloom_lang::backend::WitnessArg;
        let Some(args) = self.file.checked.witness_args.get(&call_id) else { return Vec::new() };
        args.iter()
            .flatten()
            .filter_map(|w| match w {
                WitnessArg::Codec(text) => Some(text.replace("$$", "__")),
                WitnessArg::Param(name) if name.contains("Codable") || name.contains("Comparable") => {
                    Some(witness_name(name))
                }
                // `Comparable`'s `<` of the type the call gives (a tuple's, lexicographic).
                WitnessArg::Lt(order) => {
                    let order = order.clone();
                    Some(format!("{{ a, b -> {} }}", self.lt_text(&order, "a", "b")))
                }
                _ => None,
            })
            .collect()
    }

    /// A generic function's type parameters and their bounds: `<T : Titled> `, and a
    /// `where` clause when one has several (`P & Q`, or `where T: P, T: Q`). `Equatable` and
    /// `Hashable` bound nothing: every Kotlin value has `==` and `hashCode`.
    fn type_params(&mut self, f: &FnDecl) -> (String, String) {
        if f.generics.is_empty() {
            return (String::new(), String::new());
        }
        let mut heads = Vec::new();
        let mut wheres = Vec::new();
        for g in &f.generics {
            let mut bounds = Vec::new();
            for (name, bound) in f.constraints.iter().filter(|(n, _)| n.name == g.name) {
                let _ = name;
                match crate::type_name(bound).as_deref() {
                    Some("Equatable" | "Hashable" | "Sendable") => {}
                    // Its `<` is a witness parameter (`witness_params_of`): no Kotlin bound, so a tuple
                    // or a type ordered by its `static func <` is one.
                    Some("Comparable") if self.file.checked.witness_params.contains_key(&f.span) => {}
                    Some("Comparable") => bounds.push(format!("Comparable<{}>", g.name)),
                    // A codec is passed as a witness parameter (`codec_params`), as the
                    // TypeScript backend passes it: no Kotlin bound.
                    Some("Codable" | "Encodable" | "Decodable") => {}
                    // `C: Container` with `associatedtype Item`: `Container<C_Item>`, `C_Item` the
                    // function's own type parameter (below); `T: Scaled` (naming `Self`): `Scaled<T>`.
                    Some(p) if !self.assoc_names(p).is_empty() || self.decls.self_protocols.contains(p) => {
                        bounds.push(self.protocol_of(p, &g.name));
                    }
                    // `T: PQ` of `typealias PQ = P & Q`: each of its protocols.
                    Some(p) if let Some(parts) = self.decls.compositions.get(p).cloned() => {
                        for part in &parts {
                            bounds.push(self.ty(part));
                        }
                    }
                    // `T: P & Q`: a bound per protocol.
                    _ if let TypeKind::Composition(parts) = &bound.kind => {
                        for part in parts {
                            bounds.push(self.ty(part));
                        }
                    }
                    _ => bounds.push(self.ty(bound)),
                }
            }
            match bounds.len() {
                0 => heads.push(g.name.clone()),
                1 => heads.push(format!("{} : {}", g.name, bounds[0])),
                _ => {
                    heads.push(g.name.clone());
                    wheres.extend(bounds.into_iter().map(|b| format!("{} : {b}", g.name)));
                }
            }
        }
        for implicit in self.file.checked.assoc_generics.get(&f.span).into_iter().flatten() {
            heads.push(implicit.replace('.', "_"));
        }
        let where_clause =
            if wheres.is_empty() { String::new() } else { format!(" where {}", wheres.join(", ")) };
        (format!("<{}> ", heads.join(", ")), where_clause)
    }

    /// Whether `name` is one of the view's `static let`s (`static let fallback = …`).
    fn view_static(v: &ViewDecl, name: &str) -> bool {
        v.surface.iter().flat_map(|b| b.members.iter()).any(|m| {
            m.modifiers.is_static
                && matches!(&m.kind, TypeMemberKind::Stored { name: n, mutable: false, value: Some(_), .. } if n.name == name)
        })
    }

    fn view(&mut self, vis: &str, v: &ViewDecl) -> String {
        // A view's `static let fallback = …`: the type's top-level constant (`Card__fallback`), which
        // its own body reads unqualified too.
        for m in v.surface.iter().flat_map(|b| b.members.iter()).filter(|m| m.modifiers.is_static) {
            let text = self.static_member(&v.name.name, m, &[]);
            self.hoisted.push_str(&text);
        }
        let saved_owner = self.static_owner.replace(v.name.name.clone());
        let text = self.view_text(vis, v);
        self.static_owner = saved_owner;
        text
    }

    /// Where a `Task { }` launches: the view's `rememberBloomScope()` (a handler's work completes after the view
    /// leaves, as the language says) inside a view, else `bloomDetachedTasks`, the runtime's scope for work no view owns
    /// (a plain function's fire-and-forget request).
    fn task_scope(&mut self) -> &'static str {
        if self.in_view {
            self.needs_scope = true;
            "bloomScope"
        } else {
            "bloomDetachedTasks"
        }
    }

    fn view_text(&mut self, vis: &str, v: &ViewDecl) -> String {
        let methods = v
            .members
            .iter()
            .filter_map(|m| match m {
                Member::Fn(f) => Some(f.name.name.clone()),
                _ => None,
            })
            .collect();
        let saved_methods = std::mem::replace(&mut self.view_methods, methods);
        let params: HashMap<String, Vec<ParamInfo>> = v
            .members
            .iter()
            .filter_map(|m| match m {
                Member::Fn(f) => Some((
                    f.name.name.clone(),
                    f.params.iter().map(|p| crate::param_info(p, f.func)).collect(),
                )),
                _ => None,
            })
            .collect();
        let saved_params = std::mem::replace(&mut self.view_method_params, params);
        let saved = std::mem::replace(&mut self.in_view, true);
        let previous_bindings = std::mem::take(&mut self.binding_props);
        let text = self.view_text_in(vis, v);
        self.binding_props = previous_bindings;
        self.in_view = saved;
        self.view_methods = saved_methods;
        self.view_method_params = saved_params;
        text
    }

    fn view_text_in(&mut self, vis: &str, v: &ViewDecl) -> String {
        self.needs_scope = false;
        let mut props = Vec::new();
        let mut scope = HashMap::new();
        // The `Space` props a frame alone reads (`.frame(width: width)`), which may be a fraction of the parent (`"55%"`).
        let mut frame_spaces: Vec<String> = Vec::new();
        for p in v.params.iter().flatten() {
            // `@Spread let avatar: AvatarSpec` (`..Props`): a struct's fields as the view's props.
            // Not drawn here yet: refused, never a parameter named after the type.
            if p.spread {
                self.unsupported(p.span, "a spread prop (`@Spread let x: Props`)");
                continue;
            }
            let ty = self.ty(&p.ty);
            let default = match &p.default {
                Some(d) => format!(" = {}", self.expr(d)),
                None => String::new(),
            };
            props.push(format!("{}: {ty}{default}", kw(&p.name.name)));
            if p.default.is_none()
                && matches!(&p.ty.kind, TypeKind::Named { name, args, .. } if name.name == "Space" && args.is_empty())
            {
                frame_spaces.push(kw(&p.name.name));
            }
            if let TypeKind::Named { name, .. } = &p.ty.kind {
                scope.insert(p.name.name.clone(), name.name.clone());
                // `@Binding var isOn: Bool`: read through `.value`, written through `.set`.
                if name.name == "Binding" {
                    self.binding_props.insert(p.name.name.clone());
                }
            }
        }
        props.push("modifier: Modifier = Modifier".into());
        // `struct X: ViewModifier`: the view it wraps, drawn with the modifier its body gives it
        // (last, so a call site passes it as a trailing lambda).
        let content = (v.kind == ViewKind::Modifier)
            .then(|| v.content.as_ref().map_or_else(|| "content".to_string(), |c| kw(&c.name)));
        if let Some(c) = &content {
            props.push(format!("{c}: @Composable (Modifier) -> Unit"));
        }
        let outer_content = std::mem::replace(&mut self.modifier_content, content);
        self.locals.push(scope);
        let mut body = String::new();
        self.class_states.clear();
        self.value_states.clear();
        self.dropped_refs = v
            .members
            .iter()
            .filter_map(|m| match m {
                Member::State(s) if s.attr == StateAttr::Ref => Some(s.name.name.clone()),
                _ => None,
            })
            .collect();
        for m in &v.members {
            match m {
                Member::State(s) if s.attr == StateAttr::Namespace => {
                    let _ =
                        writeln!(body, "  val {} = remember {{ BloomGlassNamespace() }}", kw(&s.name.name));
                }
                Member::State(s) if s.attr == StateAttr::State => {
                    if self.constructs_class(&s.value) {
                        self.class_states.insert(s.name.name.clone());
                    } else if let Some(Ty::Adt(id, _)) = self.ty_of(&s.value)
                        && self.file.checked.defs.get(*id).is_some_and(|d| d.class.is_none())
                    {
                        self.value_states.insert(s.name.name.clone());
                    }
                    // Remember a view's composition as well as its lambda. A shell can move the
                    // same retained stack between a document and a bounded panel without discarding
                    // its navigator, effects or scroll position. Ordinary views still compose in place.
                    // A state that holds a view (`@State var kept: View = VStack { main }`): the lambda that draws it.
                    let value = if matches!(self.ty_of(&s.value), Some(Ty::View(_)))
                        && !matches!(s.value.kind, ExprKind::Name(_) | ExprKind::Field(..))
                    {
                        let drawn = self.view_stmt(&s.value, 2, None);
                        format!("androidx.compose.runtime.movableContentOf {{\n{drawn}  }}")
                    } else {
                        self.expr(&s.value)
                    };
                    let ty = match s.ty.as_ref() {
                        Some(t) => format!("<{}>", self.ty(t)),
                        None => self.generic_class_state_ty(&s.value),
                    };
                    let _ = writeln!(
                        body,
                        "  var {} by remember {{ mutableStateOf{ty}({value}) }}",
                        kw(&s.name.name)
                    );
                    body.push_str(&self.state_refresh(&s.name.name, &s.value, 1));
                }
                // `@Environment(\.k) var k`: the value in scope. A built-in one is the runtime's
                // (`Environment.disabled`); an app's `EnvironmentKey` is read from its key,
                // named by its package, since the local takes the key's own name.
                Member::State(s) if s.attr == StateAttr::Env => {
                    let key = match &s.value.kind {
                        ExprKind::KeyPath { root: None, path, .. } if path.len() == 1 => {
                            Some(path[0].name.clone())
                        }
                        _ => None,
                    };
                    match key {
                        Some(k) if let Some(package) = self.environment_package(&k) => {
                            let _ =
                                writeln!(body, "  val {} = {package}.{}.current", kw(&s.name.name), kw(&k));
                        }
                        // `\.locale` (#1127): the standard library's `Locale` of the one the view is
                        // drawn in (the configuration's, which recomposes the view when it changes).
                        Some(k) if k == "locale" => {
                            let _ = writeln!(
                                body,
                                "  val {} = Locale(identifier = Environment.localeIdentifier)",
                                kw(&s.name.name)
                            );
                        }
                        // `\.safeAreaInsets` (#1204): the std's `EdgeInsets` of the window's safe area as
                        // the view is drawn, in points (Compose's `WindowInsets.safeDrawing` in dp).
                        Some(k) if k == "safeAreaInsets" => {
                            let _ = writeln!(
                                body,
                                "  val {} = Environment.safeArea.let {{ EdgeInsets(top = it.top, leading = it.leading, bottom = it.bottom, trailing = it.trailing) }}",
                                kw(&s.name.name)
                            );
                        }
                        // `\.contentInsets`: the room a full-bleed view keeps clear (the safe area and the
                        // screen's resting chrome), as the std's `EdgeInsets`, in points.
                        Some(k) if k == "contentInsets" => {
                            let _ = writeln!(
                                body,
                                "  val {} = Environment.contentInsets.let {{ EdgeInsets(top = it.top, leading = it.leading, bottom = it.bottom, trailing = it.trailing) }}",
                                kw(&s.name.name)
                            );
                        }
                        // `\.screensaver`: the std's `ScreensaverContext` inside the app's screensaver (which host draws it, the runtime's
                        // `LocalScreensaver`), `null` anywhere else (docs/screensaver.mdx).
                        Some(k) if k == "screensaver" => {
                            let _ = writeln!(
                                body,
                                "  val {} = Environment.screensaver?.let {{ ScreensaverContext(host = if (it == \"system\") ScreensaverHost.system else ScreensaverHost.app) }}",
                                kw(&s.name.name)
                            );
                        }
                        // `\.openURL` (#1155): `openURL(url)`, and `openURL(url) {{ accepted in … }}` told
                        // whether anything could open it; the std's `URL` by its `absoluteString`.
                        Some(k) if k == "openURL" => {
                            let _ = writeln!(
                                body,
                                "  val {} = BloomOpenURL<URL>(Environment.openUri) {{ it.absoluteString }}",
                                kw(&s.name.name)
                            );
                        }
                        // Any other built-in (`\.disabled`, `\.pathname`): the runtime's value of that
                        // name, `Environment.pathname` the path of the route in front.
                        Some(k) => {
                            let _ = writeln!(body, "  val {} = Environment.{}", kw(&s.name.name), kw(&k));
                        }
                        None => {
                            self.unsupported(s.value.span, "this environment key");
                        }
                    }
                }
                Member::State(s) => {
                    self.unsupported(s.span, format!("`@{}`", s.attr.word()));
                }
                // A `static let` (`view`): its body's unqualified name reads the type's constant,
                // built once at the top level, never the value again on every recomposition.
                Member::Let(l)
                    if let PatternKind::Bind(n) = &l.pattern.kind
                        && Self::view_static(v, &n.name) =>
                {
                    let constant = static_name(&bloom_lang::backend::mangle(&v.name.name, &n.name, true));
                    let _ = writeln!(body, "  val {} = {constant}", kw(&n.name));
                }
                Member::Let(l) => body.push_str(&self.let_stmt(l, 1)),
                Member::Fn(f) => body.push_str(&self.func("", f, None, 1)),
                Member::Effect(e) => {
                    // A `return` in it leaves the effect's lambda: `return@LaunchedEffect`; its top-level
                    // `defer`s are its cleanup.
                    // `.onScreenFocus`/`.onScreenBlur`: the runtime's `ScreenFocusEffect` runs the body
                    // each time the screen comes into focus and cancels it (its `defer`s) when it
                    // loses it (core42's `screen-focus-kotlin-spec.md`).
                    let label = if e.focus { "ScreenFocusEffect" } else { "BloomEffect" };
                    let saved = self.return_label.replace(label.into());
                    let outer = self.effect_body.replace(2);
                    let inner = self.block(&e.body.stmts, 2, Mode::Unit);
                    self.effect_body = outer;
                    self.return_label = saved;
                    if e.focus {
                        // `.onScreenFocus(initial: false)`: only each time the screen comes into focus again.
                        let call = if e.initial {
                            "ScreenFocusEffect"
                        } else {
                            "ScreenFocusEffect(initial = false)"
                        };
                        let _ = writeln!(body, "  {call} {{\n{inner}  }}");
                        continue;
                    }
                    let key = match &e.id {
                        Some(id) if !matches!(id.kind, ExprKind::Unit) => self.expr(id),
                        _ => "Unit".into(),
                    };
                    // The runtime's `BloomEffect`: a throw goes to the `ErrorBoundary` around the view, else it is logged.
                    let _ = writeln!(body, "  BloomEffect({key}) {{\n{inner}  }}");
                }
                // `static func ==`: Compose's strong skipping compares a row's props itself
                // (stable values by `==`, lambdas by what they capture).
                Member::Equal(_) => {}
            }
        }
        let mut roots = Vec::new();
        root_views(&v.body.stmts, &mut roots);
        let outer_roots = std::mem::replace(&mut self.root_views, roots);
        let outer_app = std::mem::replace(&mut self.app_root, self.decls.app_roots.contains(&v.name.name));
        let drawn = self.view_block(&v.body.stmts, 1, Some("modifier"));
        // A `Space` prop only a frame reads is the frame's length (`bloomFrame` takes a `Dp` or a `LengthFraction`), not a `Dp`.
        for name in &frame_spaces {
            let framed = [
                " width = ",
                " height = ",
                "(width = ",
                "(height = ",
                " minWidth = ",
                " maxWidth = ",
                " minHeight = ",
                " maxHeight = ",
            ];
            let uses = drawn.match_indices(name.as_str()).filter(|(at, _)| {
                let ident = |c: char| c.is_alphanumeric() || c == '_';
                !drawn[..*at].chars().next_back().is_some_and(ident)
                    && !drawn[at + name.len()..].chars().next().is_some_and(ident)
                    // A named argument's label (`bloomFrame(width = …)`) is not the prop.
                    && !drawn[at + name.len()..].starts_with(" = ")
            });
            let mut any = false;
            let only_frames = uses
                .map(|(at, _)| {
                    any = true;
                    framed.iter().any(|f| drawn[..at].ends_with(f))
                })
                .collect::<Vec<_>>()
                .into_iter()
                .all(|b| b);
            if any && only_frames && !mentions(&body, name) {
                let typed = format!("{name}: androidx.compose.ui.unit.Dp");
                if let Some(p) = props.iter_mut().find(|p| **p == typed) {
                    *p = format!("{name}: Any");
                }
            }
        }
        self.app_root = outer_app;
        self.root_views = outer_roots;
        self.modifier_content = outer_content;
        self.dropped_refs.clear();
        self.locals.pop();
        let scope_line = if self.needs_scope { "  val bloomScope = rememberBloomScope()\n" } else { "" };
        // A stateless one-node view (the TypeScript backend's `inlineView`) is an inline
        // composable: no restart scope or skipping of its own, its body drawn in its caller's,
        // as it costs no component on React Native. Its lambdas are `noinline` (they are passed
        // on, not called in place), and a public one inlines only what is public.
        let inline = self.inlinable(v)
            && (vis == "private " || !self.private_names.iter().any(|n| mentions(&drawn, n)));
        let (head, props) = if inline {
            let props: Vec<String> = props
                .iter()
                .map(|p| match p.split_once(": ") {
                    Some((name, ty)) if ty.contains("->") || self.is_fn_alias(ty) => {
                        format!("noinline {name}: {ty}")
                    }
                    _ => p.clone(),
                })
                .collect();
            ("inline ", props)
        } else {
            ("", props)
        };
        let (generics, where_clause) = self.view_type_params(v);
        // A view names its applier (`@UiComposable`, Compose UI's nodes; a widget's are Glance's, left to inference): Compose's
        // applier inference otherwise walks the whole call graph from each unannotated composable, as deep as an app's, and a
        // release compile of Mention overflowed the compiler's stack (`StackOverflowError`, 2026-12-11).
        let target = if self.widget { "" } else { " @androidx.compose.ui.UiComposable" };
        format!(
            "@Composable{target}\n{vis}{head}fun {generics}{}({}){where_clause} {{\n{scope_line}{body}{drawn}}}\n",
            v.name.name,
            props.join(", ")
        )
    }

    /// Whether `ty` (a prop's Kotlin type, `RowRenderer` or `RowRenderer?`) names this file's
    /// `typealias` of a function type: a lambda, `noinline` in an inline view as one written out.
    fn is_fn_alias(&mut self, ty: &str) -> bool {
        let name = ty.trim_end_matches('?');
        let alias = self.file.ast.items.iter().find_map(|i| match &i.kind {
            ItemKind::Alias(a) if a.name.name == name => Some(a.ty.clone()),
            _ => None,
        });
        alias.is_some_and(|t| matches!(t.kind, TypeKind::Fn { .. }) || self.ty(&t).contains("->"))
    }

    /// A generic view's type parameters (`struct TitledList<T: Titled>: View`): `<T : Titled> `,
    /// and a `where` clause for several bounds, by [`Self::type_params`]' rules (`Equatable`,
    /// `Hashable` and the codecs bound nothing).
    fn view_type_params(&mut self, v: &ViewDecl) -> (String, String) {
        if v.generics.is_empty() {
            return (String::new(), String::new());
        }
        let mut heads = Vec::new();
        let mut wheres = Vec::new();
        for g in &v.generics {
            let mut bounds = Vec::new();
            for (_, bound) in v.constraints.iter().filter(|(n, _)| n.name == g.name) {
                match crate::type_name(bound).as_deref() {
                    Some("Equatable" | "Hashable" | "Sendable" | "Codable" | "Encodable" | "Decodable") => {}
                    Some("Comparable") => bounds.push(format!("Comparable<{}>", g.name)),
                    Some(p) if let Some(parts) = self.decls.compositions.get(p).cloned() => {
                        bounds.extend(parts.iter().map(|part| self.ty(part)));
                    }
                    _ if let TypeKind::Composition(parts) = &bound.kind => {
                        bounds.extend(parts.iter().map(|part| self.ty(part)));
                    }
                    _ => bounds.push(self.ty(bound)),
                }
            }
            match bounds.len() {
                0 => heads.push(g.name.clone()),
                1 => heads.push(format!("{} : {}", g.name, bounds[0])),
                _ => {
                    heads.push(g.name.clone());
                    wheres.extend(bounds.into_iter().map(|b| format!("{} : {b}", g.name)));
                }
            }
        }
        let where_clause =
            if wheres.is_empty() { String::new() } else { format!(" where {}", wheres.join(", ")) };
        (format!("<{}> ", heads.join(", ")), where_clause)
    }

    /// The TypeScript backend's `inlineView` rule (`emit.rs`, `inlinable`): a view with no
    /// members (state, environment, `let`s, methods, effects, a comparator), not generic,
    /// reading no `@Observable` model, whose body is one view call with no `.task`, no
    /// `.onChange` and no `.id()` of its own.
    fn inlinable(&self, v: &ViewDecl) -> bool {
        if v.kind != ViewKind::View || !v.generics.is_empty() || !v.members.is_empty() {
            return false;
        }
        let [stmt] = v.body.stmts.as_slice() else { return false };
        let StmtKind::Expr(root) = &stmt.kind else { return false };
        if !matches!(root.kind, ExprKind::Call(_)) || !matches!(self.ty_of(root), Some(Ty::View(_))) {
            return false;
        }
        let Some(chain) = unwind(root) else { return false };
        // `Deferred(after: load())` at the root: its effect and its state, as `.task`'s.
        if chain.name == "Deferred"
            && chain.call.args.iter().any(|a| a.label.as_ref().is_some_and(|l| l.name == "after"))
        {
            return false;
        }
        !chain.mods.iter().any(|(name, _)| matches!(*name, "task" | "onChange" | "onAppear" | "id"))
    }

    // ---- statements ----------------------------------------------------------------

    /// A closure's parameter types, from the checker, when the closure is `e` itself.
    fn closure_param_types(&self, e: &Expr) -> Option<Vec<String>> {
        let ExprKind::Closure(_) = &e.kind else { return None };
        let Some(Ty::Fn(f)) = self.ty_of(e) else { return None };
        f.params.iter().map(|p| self.kty(&p.ty)).collect()
    }

    /// `x op= v` of an `Int` (its `+=`, `-=`, `*=` trap on overflow): the target's type, or the
    /// value's where the target has none recorded (a local).
    fn int_assign(&self, a: &bloom_lang::ast::AssignStmt) -> bool {
        match self.ty_of(&a.target) {
            Some(t) => matches!(t, Ty::Int),
            None => matches!(self.ty_of(&a.value), Some(Ty::Int)),
        }
    }

    /// An argument where a function type of `want` parameters goes: a closure that takes fewer is
    /// given the rest as `_` (`closure_with`), and a function value that takes fewer (`h(two)` for a
    /// 4-parameter `g`) is called from a lambda that takes them all, as TS's extra arguments go unread.
    fn fit_arity(&mut self, e: &Expr, want: Option<usize>) -> String {
        let Some(n) = want else { return self.expr(e) };
        // `ok ? { go("/a") } : none`: each branch fitted to the parameter.
        if let ExprKind::Ternary(c, a, b) = &e.kind {
            let c = self.expr(c);
            let (a, b) = (self.fit_arity(a, want), self.fit_arity(b, want));
            return format!("(if ({c}) {} else {})", lambda_value(a), lambda_value(b));
        }
        if let ExprKind::Paren(inner) = &e.kind {
            return self.fit_arity(inner, want);
        }
        if let ExprKind::Closure(_) = &e.kind {
            self.closure_arity = Some(n);
            let text = self.expr(e);
            self.closure_arity = None;
            return text;
        }
        let have = match self.ty_of(e) {
            Some(Ty::Fn(f)) if f.params.len() < n => f.params.len(),
            _ => return self.expr(e),
        };
        let value = self.expr(e);
        let names: Vec<String> = (0..have).map(|i| format!("p{i}")).collect();
        let mut params = names.clone();
        params.resize(n, "_".to_string());
        let callee = match value.strip_prefix("::") {
            Some(name) => name.to_string(),
            None => wrap_postfix(&value),
        };
        format!("{{ {} -> {callee}({}) }}", params.join(", "), names.join(", "))
    }

    /// A closure returning a view, as a Kotlin function type (`@Composable (Person) -> Unit`).
    fn view_closure_type(&self, e: &Expr) -> Option<String> {
        let ExprKind::Closure(_) = &e.kind else { return None };
        let Some(Ty::Fn(f)) = self.ty_of(e) else { return None };
        if !matches!(f.ret, Ty::View(_)) {
            return None;
        }
        let params: Option<Vec<String>> = f.params.iter().map(|p| self.kty(&p.ty)).collect();
        Some(format!("@Composable ({}) -> Unit", params?.join(", ")))
    }

    fn let_stmt(&mut self, l: &LetStmt, indent: usize) -> String {
        // `async let a = f()`: a child of the block's scope, started now (`block`).
        if l.is_async
            && let PatternKind::Bind(name) = &l.pattern.kind
        {
            let mut value = self.expr(&l.value);
            // Main-actor work started off the main actor: its child task runs it there.
            if self.file.checked.main_awaits.contains(&l.value.id) {
                value = format!("mainIsolated {{ {value} }}");
            }
            return format!("{}val {} = bloomAsync {{ {value} }}\n", pad(indent), kw(&name.name));
        }
        // In a runs closure, a view bound to a name is its runs (`let named = rendered ? Text(a) : Text(a).underline()`).
        if self.runs_mode
            && let PatternKind::Bind(name) = &l.pattern.kind
            && matches!(self.ty_of(&l.value), Some(Ty::View(_)))
        {
            let runs = self.element_runs(&l.value);
            self.run_lets.insert(name.name.clone());
            return format!("{}val {} = {runs}\n", pad(indent), kw(&name.name));
        }
        // `let parts = runs.map { r in r.kind == "" ? Text(r.text) : Text(r.text).onPress { … } }`, spread into a `Text(..parts)`:
        // texts made one per element are that text's runs, as a spread of the `map` itself is.
        if let PatternKind::Bind(name) = &l.pattern.kind
            && matches!(self.ty_of(&l.value), Some(Ty::List(t)) if matches!(**t, Ty::View(_)))
            && let ExprKind::Call(call) = &l.value.kind
            && let ExprKind::Field(base, method) = &call.callee.kind
            && method.name == "map"
            && let Some(c) = call.trailing.as_deref().or_else(|| {
                call.args.first().and_then(|x| match &x.value.kind {
                    ExprKind::Closure(c) => Some(c),
                    _ => None,
                })
            })
            && let [Stmt { kind: StmtKind::Expr(body), .. }] = c.body.as_slice()
            && only_texts(body)
        {
            let list = self.expr(base);
            let param = c.params.first().map_or_else(|| "it".to_string(), |p| kw(&p.name.name));
            let run = self.text_run(body);
            return format!("{}val {} = {list}.map {{ {param} -> {run} }}\n", pad(indent), kw(&name.name));
        }
        // `let header = VStack { … }` in a function: a view, held as the composable lambda that draws it.
        if let PatternKind::Bind(name) = &l.pattern.kind
            && matches!(self.ty_of(&l.value), Some(Ty::View(_)))
            && !matches!(l.value.kind, ExprKind::Name(_) | ExprKind::Field(..))
            && !matches!(&l.value.kind, ExprKind::Call(c) if matches!(self.ty_of(&c.callee), Some(Ty::Fn(f)) if !matches!(f.ret, Ty::View(_))))
        {
            let drawn = self.view_stmt(&l.value, indent + 1, None);
            let p = pad(indent);
            return format!("{p}val {}: @Composable () -> Unit = {{\n{drawn}{p}}}\n", kw(&name.name));
        }
        if l.ty.is_none() {
            self.annotate_closure = self.closure_param_types(&l.value);
        }
        let outer_binding =
            std::mem::replace(&mut self.binding_closure, matches!(l.value.kind, ExprKind::Closure(_)));
        let value = self.expr(&l.value);
        self.binding_closure = outer_binding;
        self.annotate_closure = None;
        match &l.pattern.kind {
            PatternKind::Bind(name) => {
                let ty = match &l.ty {
                    Some(t) => format!(": {}", self.ty(t)),
                    // A closure that draws (`let row = { (p: Person) in Text(p.name) }`): Kotlin
                    // infers no `@Composable` lambda, so the `val` is given its type.
                    None => self.view_closure_type(&l.value).map(|t| format!(": {t}")).unwrap_or_default(),
                };
                if let Some(t) = self.type_at(name.span).map(String::from) {
                    self.bind(&name.name, &t);
                }
                format!("{}val {}{ty} = {value}\n", pad(indent), kw(&name.name))
            }
            PatternKind::Wildcard => format!("{}{value}\n", pad(indent)),
            // `let (x, y) = point`: Kotlin's destructuring of a `Pair`/`Triple`/`TupleN`.
            PatternKind::Tuple(items)
                if items.iter().all(|q| matches!(q.kind, PatternKind::Bind(_) | PatternKind::Wildcard)) =>
            {
                let names: Vec<String> = items
                    .iter()
                    .map(|q| match &q.kind {
                        PatternKind::Bind(n) => kw(&n.name),
                        _ => "_".into(),
                    })
                    .collect();
                format!("{}val ({}) = {value}\n", pad(indent), names.join(", "))
            }
            // `let { user, canPost: allowed } = auth`: the value once, then each field it names.
            PatternKind::Record(_) => {
                self.fresh += 1;
                let tmp = format!("rec{}", self.fresh);
                let mut out = format!("{}val {tmp} = {value}\n", pad(indent));
                match self.record_binds(&l.pattern, &tmp, indent) {
                    Some(binds) => out.push_str(&binds),
                    None => {
                        return format!(
                            "{}{}\n",
                            pad(indent),
                            self.unsupported(l.span, "a destructuring `let` of this pattern")
                        );
                    }
                }
                out
            }
            _ => format!("{}{}\n", pad(indent), self.unsupported(l.span, "a destructuring `let`")),
        }
    }

    /// A record pattern's bindings read from `from` (`{ a, b: p, c: { d } }`): `val a = from.a`,
    /// `val p = from.b`, a nested record through its own value. None for a pattern other than a
    /// name, `_` or a record inside it.
    fn record_binds(&mut self, pattern: &Pattern, from: &str, indent: usize) -> Option<String> {
        let PatternKind::Record(fields) = &pattern.kind else { return None };
        let mut out = String::new();
        for (field, sub) in fields {
            let read = format!("{from}.{}", kw(&field.name));
            match sub.as_ref().map(|q| &q.kind) {
                None => {
                    if let Some(t) = self.type_at(field.span).map(String::from) {
                        self.bind(&field.name, &t);
                    }
                    let _ = writeln!(out, "{}val {} = {read}", pad(indent), kw(&field.name));
                }
                Some(PatternKind::Bind(name)) => {
                    if let Some(t) = self.type_at(name.span).map(String::from) {
                        self.bind(&name.name, &t);
                    }
                    let _ = writeln!(out, "{}val {} = {read}", pad(indent), kw(&name.name));
                }
                Some(PatternKind::Wildcard) => {}
                Some(PatternKind::Record(_)) => {
                    self.fresh += 1;
                    let tmp = format!("rec{}", self.fresh);
                    let _ = writeln!(out, "{}val {tmp} = {read}", pad(indent));
                    out.push_str(&self.record_binds(sub.as_ref()?, &tmp, indent)?);
                }
                _ => return None,
            }
        }
        Some(out)
    }

    fn bind(&mut self, name: &str, ty: &str) {
        if let Some(scope) = self.locals.last_mut() {
            scope.insert(name.to_string(), ty.to_string());
        }
    }

    fn block(&mut self, stmts: &[Stmt], indent: usize, mode: Mode) -> String {
        let fn_body = std::mem::take(&mut self.fn_body);
        let mut out = String::new();
        for (i, stmt) in stmts.iter().enumerate() {
            let last = i + 1 == stmts.len();
            // `async let a = f()` (Swift's): the rest of the block runs in a structured scope
            // (`coroutineScope`), each `async let` a child started now (`bloomAsync`) and awaited where
            // it is read, so the calls overlap and none outlives the block.
            if let StmtKind::Let(l) = &stmt.kind
                && l.is_async
                && !self.async_scope
            {
                self.fresh += 1;
                let label = format!("scope{}", self.fresh);
                let saved_label = self.return_label.replace(label.clone());
                self.async_scope = true;
                let inner_mode = if mode == Mode::Unit { Mode::Unit } else { Mode::Lambda };
                let rest = self.block(&stmts[i..], indent + 1, inner_mode);
                self.async_scope = false;
                self.return_label = saved_label.clone();
                let p = pad(indent);
                let returns = rest.contains(&format!("return@{label}"));
                // In a nested block of a function that returns nothing, a `return` leaves the function, not only the scope:
                // the scope says whether it returned, and the block returns after it.
                if returns && !fn_body && mode == Mode::Unit {
                    let rest = rest.replace(&format!("return@{label}\n"), &format!("return@{label} true\n"));
                    let leave = match &saved_label {
                        Some(outer) => format!("return@{outer}"),
                        None => "return".to_string(),
                    };
                    let q = pad(indent + 1);
                    let _ = write!(
                        out,
                        "{p}if (kotlinx.coroutines.coroutineScope {label}@{{\n{rest}{q}false\n{p}}}) {leave}\n"
                    );
                    return out;
                }
                if returns && !fn_body {
                    let _ = writeln!(
                        out,
                        "{p}{}",
                        self.unsupported(stmt.span, "a `return` after an `async let` in a nested block")
                    );
                }
                // In an isolated method's lambda (its whole body), the scope's value is the lambda's.
                let head = match (mode, &self.return_label) {
                    (Mode::Unit, _) => String::new(),
                    (Mode::Lambda, Some(outer)) => format!("return@{outer} "),
                    _ => "return ".to_string(),
                };
                let _ = write!(out, "{p}{head}kotlinx.coroutines.coroutineScope {label}@{{\n{rest}{p}}}\n");
                return out;
            }
            if let StmtKind::Defer(deferred) = &stmt.kind {
                // `defer { … }`: the rest of the block runs in `try`, the deferred work in `finally`.
                // At the top of a view effect's body it is the effect's cleanup (`.onDisappear`):
                // after the rest the effect waits until it is cancelled (the view leaves, or its
                // id changes), so `finally` runs then and not as soon as the body ends.
                let cleanup = self.effect_body == Some(indent);
                let more = stmts[i + 1..].iter().any(|s| matches!(s.kind, StmtKind::Defer(_)));
                let outer = std::mem::replace(&mut self.effect_body, (cleanup && more).then_some(indent + 1));
                let mut rest = self.block(&stmts[i + 1..], indent + 1, mode);
                self.effect_body = None;
                let fin = self.block(&deferred.stmts, indent + 1, Mode::Unit);
                self.effect_body = outer;
                if cleanup && !more {
                    let _ = writeln!(rest, "{}kotlinx.coroutines.awaitCancellation()", pad(indent + 1));
                }
                let p = pad(indent);
                let _ = write!(out, "{p}try {{\n{rest}{p}}} finally {{\n{fin}{p}}}\n");
                return out;
            }
            out.push_str(&self.stmt(stmt, indent, if last { mode } else { Mode::Unit }));
        }
        out
    }

    fn stmt(&mut self, stmt: &Stmt, indent: usize, mode: Mode) -> String {
        let p = pad(indent);
        match &stmt.kind {
            StmtKind::Let(l) => self.let_stmt(l, indent),
            // `@State var x = v` in a hook function (2.0): the composable's own state, as a view's.
            StmtKind::Var(v) if v.state.is_some() => {
                let ty = match v.ty.as_ref() {
                    Some(t) => format!("<{}>", self.ty(t)),
                    None => self.generic_class_state_ty(&v.value),
                };
                let value = self.expr(&v.value);
                let refresh = self.state_refresh(&v.name.name, &v.value, indent);
                format!(
                    "{p}var {} by remember {{ mutableStateOf{ty}({value}) }}\n{refresh}",
                    kw(&v.name.name)
                )
            }
            // A `var` that writes its array or dictionary in place: its own mutable storage.
            StmtKind::Var(v) if let Some(local) = self.owned_decl(v.name.span) => {
                let ty = match &v.ty {
                    Some(t) => Some(self.mutable_written(t)),
                    None => {
                        let ty = self.file.checked.locals[local].ty.clone();
                        self.kty(&ty).map(|t| mutable_ty(&t))
                    }
                };
                let ty = ty.map(|t| format!(": {t}")).unwrap_or_default();
                let value = self.mutable_value(&v.value);
                format!("{p}var {}{ty} = {value}\n", kw(&v.name.name))
            }
            // `let label: String` / `var n: Int` with no value (core19b's deferred initialization):
            // a typed `var` with no initializer, Kotlin's definite assignment. Not `val`: Swift
            // lets a `let` be set once in a `do` and once in its `catch`, which Kotlin's `val`
            // refuses; the checker already holds a `let` to one write per path.
            StmtKind::Deferred(d) => {
                self.deferred.insert(d.name.name.clone());
                format!("{p}var {}: {}\n", kw(&d.name.name), self.ty(&d.ty))
            }
            StmtKind::Var(v) => {
                let mut ty = v.ty.as_ref().map(|t| format!(": {}", self.ty(t))).unwrap_or_default();
                // A `var` that starts as one case of an enum with payloads (`var outcome = .signedOut(d)`): the enum's
                // type, as Kotlin would infer the case's own class and take no other case after.
                if v.ty.is_none()
                    && let Some(k) = self.enum_case_ty(&v.value)
                {
                    ty = format!(": {k}");
                }
                // A `var` that starts as an `if let`'s binding (`if let v = mailbox { var name = v … }`): its checked type, as
                // Kotlin would infer the binding's declared nullable one and refuse the `var` where the type is wanted.
                if v.ty.is_none()
                    && ty.is_empty()
                    && self
                        .local_of(&v.value)
                        .and_then(|l| self.file.checked.locals.get(l))
                        .is_some_and(|l| self.nullable_bindings.contains(&l.span))
                    && let Some(t) = self.binding_ty(v.name.span)
                {
                    ty = format!(": {t}");
                }
                if v.ty.is_none() {
                    self.annotate_closure = self.closure_param_types(&v.value);
                }
                let value = self.expr(&v.value);
                self.annotate_closure = None;
                format!("{p}var {}{ty} = {value}\n", kw(&v.name.name))
            }
            // An owned `var` set (a fresh copy) or appended to (`xs += ys`, in place).
            StmtKind::Assign(a)
                if let Some(bloom_lang::backend::AssignRes::Var { local, fields }) =
                    self.file.checked.assigns.get(&a.span)
                    && fields.is_empty()
                    && self.cow.owned.contains(local)
                    && matches!(a.op, AssignOp::Set | AssignOp::Add) =>
            {
                let target = match &a.target.kind {
                    ExprKind::Name(n) if self.local_is_inout(*local) => format!("{}.value", kw(n)),
                    _ => self.place_read(&a.target),
                };
                if a.op == AssignOp::Set {
                    let value = self.mutable_value(&a.value);
                    format!("{p}{target} = {value}\n")
                } else {
                    let value = self.expr(&a.value);
                    format!("{p}{target}.addAll({value})\n")
                }
            }
            // An owned class field set (fresh storage of its own) or appended to (`self.items += ys`, in place).
            StmtKind::Assign(a)
                if self.is_owned_field(&a.target)
                    && (a.op == AssignOp::Set
                        || (a.op == AssignOp::Add && matches!(self.ty_of(&a.value), Some(Ty::List(_))))) =>
            {
                let target = self.expr(&a.target);
                if a.op == AssignOp::Set {
                    let value = self.mutable_value(&a.value);
                    format!("{p}{target} = {value}\n")
                } else {
                    let value = self.expr(&a.value);
                    format!("{p}{target}.addAll({value})\n")
                }
            }
            // `g.level = 2` through a value type's setter (a computed `set`, an observed `var`) and
            // `grid[r, c] = v` through a `subscript`'s (`AssignRes::Setter`): the lowered setter on
            // the object (`T$set$name(x, v)`), a struct's copy written back to its place; `+=` reads
            // the getter first. A class's computed property is Kotlin's own `set` (the arm below).
            StmtKind::Assign(a)
                if let Some(bloom_lang::backend::AssignRes::Setter { func, getter, place }) =
                    self.file.checked.assigns.get(&a.span).cloned()
                    && (place.is_some() || matches!(a.target.kind, ExprKind::Index(..))) =>
            {
                let value = self.expr(&a.value);
                let (base, index) = match &a.target.kind {
                    ExprKind::Field(base, _) => (base.as_ref(), None),
                    ExprKind::Index(base, index) => (base.as_ref(), Some(index.as_ref())),
                    _ => return format!("{p}{}\n", self.unsupported(a.span, "this setter's place")),
                };
                let value = match a.op {
                    AssignOp::Set => value,
                    op => {
                        let read = match index {
                            Some(index) => self.subscript_call(&getter, base, index, None),
                            None => self.expr(&a.target),
                        };
                        compound(op, read, value, &a.value, self.int_assign(a))
                    }
                };
                let call = match index {
                    Some(index) => self.subscript_call(&func, base, index, Some(value)),
                    None => {
                        let b = self.expr(base);
                        format!("{}({b}, {value})", static_name(&func))
                    }
                };
                if place.is_none() {
                    return format!("{p}{call}\n");
                }
                format!("{p}{}\n", self.write_back(base, call))
            }
            // `p += q` of a type with operator functions: its `static func +=` (whose `inout`
            // writes `p`), or its `+` (`p = T__add(p, q)`).
            StmtKind::Assign(a)
                if let Some(func) = self.file.checked.assign_operators.get(&a.span).cloned() =>
            {
                let value = self.expr(&a.value);
                let target = self.expr(&a.target);
                let f = static_name(&func);
                if func.ends_with("Assign") {
                    self.fresh += 1;
                    let r = format!("inOut{}", self.fresh);
                    let back = self.write_back(&a.target, format!("{r}.value"));
                    format!("{p}kotlin.run {{ val {r} = InOut({target}); {f}({r}, {value}); {back} }}\n")
                } else {
                    let (place, rebuilt) = self.place(&a.target, format!("{f}({target}, {value})"));
                    format!("{p}{place} = {rebuilt}\n")
                }
            }
            // `_ = value` (Swift's discard): the value, evaluated for its effects.
            StmtKind::Assign(a) if matches!(&a.target.kind, ExprKind::Name(n) if n == "_") => {
                format!("{p}{}\n", self.expr(&a.value))
            }
            // A write to an observed field that bypasses its observers (the class's `init`, the
            // observers' own writes): its store.
            StmtKind::Assign(a)
                if matches!(
                    self.file.checked.assigns.get(&a.span),
                    Some(bloom_lang::backend::AssignRes::Place { raw: true, .. })
                ) && let Some(store) = self.observed_store(&a.target) =>
            {
                let value = self.expr(&a.value);
                let value = match a.op {
                    AssignOp::Set => value,
                    op => compound(op, store.clone(), value, &a.value, self.int_assign(a)),
                };
                format!("{p}{store} = {value}\n")
            }
            StmtKind::Assign(a) => {
                let saved = self.boxed_target.take();
                if let Some(
                    bloom_lang::backend::AssignRes::Var { local, .. }
                    | bloom_lang::backend::AssignRes::Place { local, .. },
                ) = self.file.checked.assigns.get(&a.span)
                    && self.local_is_inout(*local)
                {
                    self.boxed_target = Self::place_root(&a.target).map(String::from);
                }
                let value = self.expr(&a.value);
                // `x op= v` reads the place first: `x = x op v`, so a value's copy is rebuilt.
                let value = match a.op {
                    AssignOp::Set => value,
                    op => {
                        let target = self.expr(&a.target);
                        compound(op, target, value, &a.value, self.int_assign(a))
                    }
                };
                let root = Self::place_root(&a.target);
                let (place, rebuilt) = self.place(&a.target, value);
                let text = match root {
                    Some(n) if self.binding_props.contains(n) => format!("{p}{}.set({rebuilt})\n", kw(n)),
                    _ => format!("{p}{place} = {rebuilt}\n"),
                };
                self.boxed_target = saved;
                text
            }
            // In an `init`: `return none` fails (an `init?`), a bare `return` gives the value.
            StmtKind::Return(Some(_)) if self.init_mode.is_some() => format!("{p}return null\n"),
            StmtKind::Return(None) if self.init_mode.is_some() => {
                format!("{p}return {}\n", self.init_result())
            }
            // A view builder's own `return v`: `v` drawn, then the builder returns (`return none`
            // of a `-> View?` draws nothing).
            // A `-> View?` function's: the lambda that draws `v`, or `null` for `return none`.
            StmtKind::Return(Some(e))
                if self.view_fn && self.optional_view_fn && self.return_label.is_none() =>
            {
                self.return_view_slot(e, indent)
            }
            StmtKind::Return(None)
                if self.view_fn && self.optional_view_fn && self.return_label.is_none() =>
            {
                format!("{p}return null\n")
            }
            StmtKind::Return(Some(e)) if self.view_fn && self.return_label.is_none() => {
                format!("{}{p}return\n", self.view_stmt(e, indent, None))
            }
            StmtKind::Return(Some(e)) => {
                let label = self.return_label.as_ref().map(|l| format!("@{l}")).unwrap_or_default();
                format!("{p}return{label} {}\n", self.expr(e))
            }
            StmtKind::Return(None) => {
                let label = self.return_label.as_ref().map(|l| format!("@{l}")).unwrap_or_default();
                format!("{p}return{label}\n")
            }
            StmtKind::Defer(_) => unreachable!("handled by block"),
            // A nested `func`: Kotlin's local function, which sees the names around it and itself.
            StmtKind::Func(f) => self.func("", f, None, indent),
            // `fallthrough` is the `switch`'s (`arm_body`); anywhere else the checker refuses it.
            StmtKind::Fallthrough => format!(
                "{p}{}\n",
                self.unsupported(stmt.span, "a `fallthrough` outside a `switch` arm's end")
            ),
            // `break` / `continue`, and a labelled loop's (`outer: for …`, `break outer`):
            // Kotlin's `break@outer` on a loop written `outer@ for …`.
            StmtKind::Break(label) => match label {
                Some(l) => format!("{p}break@{}\n", l.name),
                None => format!("{p}break\n"),
            },
            StmtKind::Continue(label) => match label {
                Some(l) => format!("{p}continue@{}\n", l.name),
                None => format!("{p}continue\n"),
            },
            StmtKind::While(w) => {
                let label = w.label.as_ref().map(|l| format!("{}@ ", l.name)).unwrap_or_default();
                let body = self.block(&w.body.stmts, indent + 1, Mode::Unit);
                match &w.cond {
                    // `repeat { … } while c`: Kotlin's `do … while`; `continue` goes to the test.
                    Cond::Expr(c) if w.repeat => {
                        let cond = self.expr(c);
                        format!("{p}{label}do {{\n{body}{p}}} while ({cond})\n")
                    }
                    Cond::Expr(c) => {
                        let cond = self.expr(c);
                        format!("{p}{label}while ({cond}) {{\n{body}{p}}}\n")
                    }
                    // `while let x = next(), x > 0`: tested at the top of each turn, the turn's
                    // bindings in scope for its body.
                    cond => {
                        let exit = match &w.label {
                            Some(l) => format!("break@{}", l.name),
                            None => "break".to_string(),
                        };
                        let test = self.cond_exits(cond, &exit, indent + 1);
                        format!("{p}{label}while (true) {{\n{test}{body}{p}}}\n")
                    }
                }
            }
            StmtKind::For(f) => {
                let iter = self.expr(&f.iter);
                // `for entry in d`: a dictionary's elements are `(key:, value:)` pairs, Kotlin's
                // `Pair`s (its own iteration gives `Map.Entry`s).
                let iter = if matches!(self.ty_of(&f.iter), Some(Ty::Map(_) | Ty::JsMap(..) | Ty::Dict(..)))
                    && !self.file.checked.elements_of.contains_key(&f.iter.id)
                {
                    format!("{}.toList()", wrap_postfix(&iter))
                } else if matches!(self.ty_of(&f.iter), Some(Ty::Str)) {
                    // `for ch in text`: its characters (grapheme clusters, Swift's), not Kotlin's `Char`s.
                    format!("{}.characters()", wrap_postfix(&iter))
                } else {
                    iter
                };
                let name = match &f.pattern.kind {
                    PatternKind::Bind(n) => kw(&n.name),
                    // `for _ in 0..<3`: Kotlin has no unnamed loop variable (yet), so a fresh name.
                    PatternKind::Wildcard => {
                        self.fresh += 1;
                        format!("unused{}", self.fresh)
                    }
                    // `for (i, p) in xs.enumerated()`: Kotlin destructures `withIndex()`'s pairs.
                    PatternKind::Tuple(items) => {
                        let names: Vec<String> = items
                            .iter()
                            .map(|q| match &q.kind {
                                PatternKind::Bind(n) => kw(&n.name),
                                _ => "_".into(),
                            })
                            .collect();
                        format!("({})", names.join(", "))
                    }
                    // `for case let .ready(n) in all`: each element is matched, and skipped if not.
                    _ if f.case => {
                        self.fresh += 1;
                        format!("e{}", self.fresh)
                    }
                    _ => self.unsupported(f.pattern.span, "this `for` pattern"),
                };
                let mut skip = String::new();
                if f.case && !matches!(f.pattern.kind, PatternKind::Bind(_) | PatternKind::Wildcard) {
                    let enum_ty = self.elem_enum(&f.iter);
                    let (test, binds) = self.pattern_test(&f.pattern, enum_ty.as_ref(), &name, indent + 1);
                    let _ = writeln!(skip, "{}if (!({test})) continue", pad(indent + 1));
                    skip.push_str(&binds);
                }
                // `for x in xs where x > 0`: an element the condition rejects is skipped.
                if let Some(cond) = &f.filter {
                    let _ = writeln!(skip, "{}if (!({})) continue", pad(indent + 1), self.expr(cond));
                }
                // What a group gives each of its views, for each pass's views (`for_body_modifier`).
                let each = self.for_body_modifier.take();
                // `for x in xs { Row(x).id(x.id).transition(.reveal) }`: the items come and go on their transition as the list changes
                // (the runtime's `BloomItems`, `ItemPresence.kt`), each kept by its `.id`.
                if mode == Mode::View
                    && skip.is_empty()
                    && let PatternKind::Bind(_) = &f.pattern.kind
                    && let Some((transition, id)) = item_transition(&f.body.stmts)
                {
                    let key = self.expr(id);
                    let outer = std::mem::replace(&mut self.in_item_transition, true);
                    let body = self.view_block(&f.body.stmts, indent + 1, each.as_deref());
                    self.in_item_transition = outer;
                    return format!(
                        "{p}BloomItems({iter}, key = {{ {name} -> {key} }}, transition = BloomTransition.{transition}) {{ {name} ->\n{body}{p}}}\n"
                    );
                }
                // In a view builder, each pass draws its views.
                let body = if mode == Mode::View {
                    self.view_block(&f.body.stmts, indent + 1, each.as_deref())
                } else {
                    self.block(&f.body.stmts, indent + 1, Mode::Unit)
                };
                let body = format!("{skip}{body}");
                let label = f.label.as_ref().map(|l| format!("{}@ ", l.name)).unwrap_or_default();
                format!("{p}{label}for ({name} in {iter}) {{\n{body}{p}}}\n")
            }
            StmtKind::Guard(g) if matches!(g.cond, Cond::List(_) | Cond::Case(..)) => {
                let otherwise = self.block(&g.otherwise.stmts, indent + 1, Mode::Unit);
                let otherwise = format!("kotlin.run {{\n{otherwise}{p}}}");
                self.cond_exits(&g.cond, &otherwise, indent)
            }
            StmtKind::Guard(g) => {
                let otherwise = self.block(&g.otherwise.stmts, indent + 1, Mode::Unit);
                match &g.cond {
                    Cond::Expr(c) => {
                        let c = self.expr(c);
                        format!("{p}if (!({c})) {{\n{otherwise}{p}}}\n")
                    }
                    Cond::Let(pat, value) => match &pat.kind {
                        PatternKind::Bind(n) if self.smart_casts(&n.name, value) => {
                            format!("{p}if ({} == null) {{\n{otherwise}{p}}}\n", kw(&n.name))
                        }
                        // Annotated with the unwrapped type: a smart-cast `T & Any` would make a
                        // later `fold(first)` infer the non-null type.
                        PatternKind::Bind(n) => {
                            let v = self.expr(value);
                            let bound = self.binding_ty(n.span);
                            // Its type is the scope's: a class's field written through it (`panel.width = w`) is the object's.
                            if let Some(t) = &bound
                                && let Some(scope) = self.locals.last_mut()
                            {
                                scope.insert(n.name.clone(), t.clone());
                            }
                            let ty = bound.map(|t| format!(": {t}")).unwrap_or_default();
                            format!("{p}val {}{ty} = {v} ?: kotlin.run {{\n{otherwise}{p}}}\n", kw(&n.name))
                        }
                        _ => format!("{p}{}\n", self.unsupported(pat.span, "this `guard let` pattern")),
                    },
                    Cond::Case(..) | Cond::List(_) => unreachable!("the arm above"),
                }
            }
            // A thrown `Error` is a `Throwable` already; any other value is wrapped (`BloomError`).
            StmtKind::Throw(e)
                if matches!(self.ty_of(e), Some(Ty::JsError))
                    || self.file.checked.error_values.contains(&e.id) =>
            {
                format!("{p}throw {}\n", self.expr(e))
            }
            StmtKind::Throw(e) => format!("{p}throw BloomError({})\n", self.expr(e)),
            // `catch ParseError.notANumber(let s)`, `catch let e as ParseError`, `catch Flag.stop`:
            // one Kotlin `catch`, the thrown value (a non-`Error` value is in a `BloomError`) tested
            // against each in turn; one that matches none is thrown on.
            StmtKind::Do(d) if d.catches.iter().any(|c| c.pattern.is_some() || c.ty.is_some()) => {
                let body = self.block(&d.body.stmts, indent + 1, Mode::Unit);
                self.fresh += 1;
                let (caught, thrown) = (format!("caught{}", self.fresh), format!("thrown{}", self.fresh));
                let q = pad(indent + 1);
                let mut out = format!("{p}try {{\n{body}{p}}} catch ({caught}: Throwable) {{\n");
                // A trap or a cancellation is no Bloom error: thrown on (`bloomUncatchable`).
                let _ = writeln!(out, "{q}bloomUncatchable({caught})");
                let _ = writeln!(out, "{q}val {thrown} = bloomThrown({caught})");
                let _ = writeln!(out, "{q}when {{");
                let mut all = false;
                for c in &d.catches {
                    let enum_ty = self
                        .file
                        .checked
                        .catch_enums
                        .get(&c.span)
                        .and_then(|def| self.file.checked.defs.get(*def))
                        .and_then(|def| self.enum_named(&def.name));
                    let (test, binds) = match (&c.pattern, &c.ty) {
                        (Some(pat), _) => self.pattern_test(pat, enum_ty.as_ref(), &thrown, indent + 3),
                        // `catch let e as HTTPError` of a type that casts (`catch_casts`): its `cast`
                        // tests the error (`HTTPError$$cast`), as the TypeScript backend's does.
                        (None, Some(_))
                            if let Some(cast) = self.file.checked.catch_casts.get(&c.span).cloned() =>
                        {
                            let name = c.name.as_ref().map_or("error".to_string(), |n| kw(&n.name));
                            let f = static_name(&cast);
                            (
                                format!("{f}({caught}) != null"),
                                format!("{}val {name} = {f}({caught})!!\n", pad(indent + 3)),
                            )
                        }
                        (None, Some(t)) => {
                            let t = self.ty(t);
                            let name = c.name.as_ref().map_or("error".to_string(), |n| kw(&n.name));
                            (
                                format!("{thrown} is {t}"),
                                format!("{}val {name} = {thrown} as {t}\n", pad(indent + 3)),
                            )
                        }
                        (None, None) => {
                            let name = c.name.as_ref().map_or("error".to_string(), |n| kw(&n.name));
                            ("true".to_string(), format!("{}val {name} = {caught}\n", pad(indent + 3)))
                        }
                    };
                    let inner = self.block(&c.body.stmts, indent + 3, Mode::Unit);
                    let head = if test == "true" { "else".to_string() } else { test.clone() };
                    let _ = write!(out, "{q}  {head} -> {{\n{binds}{inner}{q}  }}\n");
                    if test == "true" {
                        all = true;
                        break;
                    }
                }
                if !all {
                    let _ = writeln!(out, "{q}  else -> throw {caught}");
                }
                let _ = writeln!(out, "{q}}}");
                let _ = writeln!(out, "{p}}}");
                out
            }
            // `do { … }` with no `catch`: a scope of its own (Kotlin's `try` needs a catch).
            StmtKind::Do(d) if d.catches.is_empty() => {
                let body = self.block(&d.body.stmts, indent + 1, Mode::Unit);
                format!("{p}kotlin.run {{\n{body}{p}}}\n")
            }
            StmtKind::Do(d) => {
                let body = self.block(&d.body.stmts, indent + 1, Mode::Unit);
                let mut out = format!("{p}try {{\n{body}{p}}}");
                for c in &d.catches {
                    let name = c.name.as_ref().map(|n| n.name.clone()).unwrap_or("error".into());
                    let inner = self.block(&c.body.stmts, indent + 1, Mode::Unit);
                    let _ = write!(
                        out,
                        " catch ({n}: Throwable) {{\n{}bloomUncatchable({n})\n{inner}{p}}}",
                        pad(indent + 1),
                        n = kw(&name)
                    );
                }
                out.push('\n');
                out
            }
            StmtKind::Expr(e) => match mode {
                Mode::ViewSlot => self.return_view_slot(e, indent),
                Mode::View => self.view_stmt(e, indent, None),
                Mode::Value => match &e.kind {
                    ExprKind::If(_) | ExprKind::Match(_) => format!("{p}return {}\n", self.expr(e)),
                    _ => format!("{p}return {}\n", self.expr(e)),
                },
                Mode::Lambda | Mode::Unit => match &e.kind {
                    ExprKind::If(i) if mode == Mode::Unit => self.if_stmt(i, indent, Mode::Unit, None),
                    ExprKind::Match(m) if mode == Mode::Unit => self.match_stmt(m, indent, Mode::Unit, None),
                    _ => format!("{p}{}\n", self.expr(e)),
                },
            },
        }
    }

    fn holds_view_slot(&self, e: &Expr) -> bool {
        matches!(self.ty_of(e), Some(Ty::Option(inner)) if matches!(inner.as_ref(), Ty::View(_)))
    }

    /// Choose a slot now and draw its contents only where the caller places it. A missing
    /// branch falls through to the function's `return null` instead of occupying an empty slot.
    fn return_view_slot(&mut self, e: &Expr, indent: usize) -> String {
        let p = pad(indent);
        match &e.kind {
            ExprKind::If(i) => self.if_stmt(i, indent, Mode::ViewSlot, None),
            ExprKind::Match(m) => self.match_stmt(m, indent, Mode::ViewSlot, None),
            ExprKind::Paren(inner) => self.return_view_slot(inner, indent),
            ExprKind::None | ExprKind::Ternary(..) | ExprKind::Binary(BinaryOp::Default, ..) => {
                format!("{p}return {}\n", self.view_value(e))
            }
            _ if self.holds_view_slot(e) || self.optional_view_map(e).is_some() => {
                format!("{p}return {}\n", self.view_value(e))
            }
            _ => format!("{p}return {{\n{}{p}}}\n", self.view_stmt(e, indent + 1, None)),
        }
    }

    fn if_stmt(&mut self, i: &IfExpr, indent: usize, mode: Mode, modifier: Option<&str>) -> String {
        let p = pad(indent);
        // `if let x = v { … }`: `run { val x = v; if (x != null) { … } }`, so `x` is the
        // smart-cast value inside and nothing outside (Swift's scoping), and `v` is read once.
        if let Cond::Let(pat, value) = &i.cond {
            // `if let _ = v { … }`: only whether `v` is there, nothing bound.
            if matches!(pat.kind, PatternKind::Wildcard) {
                let v = self.expr(value);
                return self.if_branches(format!("({v}) != null"), String::new(), i, indent, mode, modifier);
            }
            let PatternKind::Bind(n) = &pat.kind else {
                return format!("{p}{}\n", self.unsupported(pat.span, "this `if let` pattern"));
            };
            let v = self.expr(value);
            let name = kw(&n.name);
            self.nullable_bindings.insert(n.span);
            // In a class's `init` (`if let given = transport { self.registry = given } else { … }`): a `when` on the
            // value, whose branches assign the `let` fields as Kotlin's definite assignment reads them (not a lambda).
            if self.in_class_init && mode == Mode::Unit {
                let then = self.block(&i.then.stmts, indent + 2, mode);
                let otherwise = match i.otherwise.as_deref() {
                    Some(Else::Block(b)) => self.block(&b.stmts, indent + 2, mode),
                    Some(Else::If(e)) => match &e.kind {
                        ExprKind::If(nested) => self.if_stmt(nested, indent + 2, mode, modifier),
                        _ => String::new(),
                    },
                    None => String::new(),
                };
                let q = pad(indent + 1);
                return format!(
                    "{p}when (val {name} = {v}) {{\n{q}null -> {{\n{otherwise}{q}}}\n{q}else -> {{\n{then}{q}}}\n{p}}}\n"
                );
            }
            let inner =
                self.if_branches(format!("{name} != null"), String::new(), i, indent + 1, mode, modifier);
            return format!("{p}kotlin.run {{\n{p}  val {name} = {v}\n{inner}{p}}}\n");
        }
        if matches!(i.cond, Cond::List(_) | Cond::Case(..)) {
            return self.if_chain(i, indent, mode, modifier);
        }
        let (head, bind) = self.cond(&i.cond, indent + 1);
        self.if_branches(head, bind, i, indent, mode, modifier)
    }

    /// `if let a = x, let b = a.y, b > 0 { … } else { … }` and `if case .ready(let n) = load`:
    /// one nested `if` per clause in a labelled `run`, so each clause's bindings are in scope
    /// for the clauses after it and for the block, and a clause runs only when those before it
    /// hold. The block leaves the `run`; falling out of the clauses is the `else`.
    fn if_chain(&mut self, i: &IfExpr, indent: usize, mode: Mode, modifier: Option<&str>) -> String {
        let p = pad(indent);
        self.fresh += 1;
        let label = format!("if{}", self.fresh);
        let (open, depth) = self.cond_open(&i.cond, indent + 1);
        let inner = indent + 1 + depth;
        let then = if mode == Mode::View {
            self.view_block(&i.then.stmts, inner, modifier)
        } else {
            self.block(&i.then.stmts, inner, mode)
        };
        let mut out = format!("{p}kotlin.run {label}@{{\n{open}{then}");
        if i.otherwise.is_some() && !matches!(mode, Mode::Value | Mode::ViewSlot) {
            let _ = writeln!(out, "{}return@{label}", pad(inner));
        }
        for d in (0..depth).rev() {
            let _ = writeln!(out, "{}}}", pad(indent + 1 + d));
        }
        match i.otherwise.as_deref() {
            Some(Else::Block(b)) => out.push_str(&if mode == Mode::View {
                self.view_block(&b.stmts, indent + 1, modifier)
            } else {
                self.block(&b.stmts, indent + 1, mode)
            }),
            Some(Else::If(e)) => {
                if let ExprKind::If(nested) = &e.kind {
                    out.push_str(&self.if_stmt(nested, indent + 1, mode, modifier));
                }
            }
            None => {}
        }
        let _ = writeln!(out, "{p}}}");
        out
    }

    /// An `if` with a condition list or a `case` as a value: `run L@{ …clauses… { return@L then } ; else }`.
    fn if_chain_value(&mut self, i: &IfExpr) -> String {
        self.fresh += 1;
        let label = format!("if{}", self.fresh);
        let (open, depth) = self.cond_open(&i.cond, 2);
        let then = self.value_of(&i.then.stmts);
        let mut out = format!("kotlin.run {label}@{{\n{open}{}return@{label} {then}\n", pad(2 + depth));
        for d in (0..depth).rev() {
            let _ = writeln!(out, "{}}}", pad(2 + d));
        }
        let otherwise = match i.otherwise.as_deref() {
            Some(Else::Block(b)) => self.value_of(&b.stmts),
            Some(Else::If(x)) => self.expr(x),
            None => "Unit".into(),
        };
        let _ = write!(out, "  {otherwise}\n}}");
        out
    }

    /// A condition's clauses opened as nested `if`s at `indent` (each binding first): the text,
    /// and how many braces it leaves open.
    fn cond_open(&mut self, c: &Cond, indent: usize) -> (String, usize) {
        let p = pad(indent);
        match c {
            Cond::Expr(e) => (format!("{p}if ({}) {{\n", self.expr(e)), 1),
            Cond::Let(pat, value) => match &pat.kind {
                PatternKind::Bind(n) => {
                    let name = kw(&n.name);
                    let v = self.expr(value);
                    // Nullable as declared, only smart-cast below: a `var` it starts takes its checked type (`nullable_bindings`).
                    self.nullable_bindings.insert(n.span);
                    (format!("{p}val {name} = {v}\n{p}if ({name} != null) {{\n"), 1)
                }
                PatternKind::Wildcard => (format!("{p}if (({}) != null) {{\n", self.expr(value)), 1),
                _ => (format!("{p}if ({}) {{\n", self.unsupported(pat.span, "this `if let` pattern")), 1),
            },
            Cond::Case(pat, value) => {
                let v = self.expr(value);
                // A bare name binds the value whole, with no unwrap.
                if let PatternKind::Bind(n) = &pat.kind {
                    return (format!("{p}val {} = {v}\n", kw(&n.name)), 0);
                }
                let enum_ty = self.subject_enum(value);
                self.fresh += 1;
                let subject = format!("s{}", self.fresh);
                let (test, binds) = self.pattern_test(pat, enum_ty.as_ref(), &subject, indent + 1);
                (format!("{p}val {subject} = {v}\n{p}if ({test}) {{\n{binds}"), 1)
            }
            Cond::List(cs) => {
                let mut out = String::new();
                let mut depth = 0;
                for c in cs {
                    let (text, d) = self.cond_open(c, indent + depth);
                    out.push_str(&text);
                    depth += d;
                }
                (out, depth)
            }
        }
    }

    /// A condition as early exits at `indent` (`guard`, a `while`'s test): each clause that
    /// fails runs `exit` (a block that leaves, or `break`), its bindings left in scope after.
    fn cond_exits(&mut self, c: &Cond, exit: &str, indent: usize) -> String {
        let p = pad(indent);
        match c {
            Cond::Expr(e) => format!("{p}if (!({})) {exit}\n", self.expr(e)),
            Cond::Let(pat, value) => match &pat.kind {
                PatternKind::Bind(n) if self.smart_casts(&n.name, value) => {
                    format!("{p}if ({} == null) {exit}\n", kw(&n.name))
                }
                PatternKind::Bind(n) => {
                    let v = self.expr(value);
                    let ty = self.binding_ty(n.span).map(|t| format!(": {t}")).unwrap_or_default();
                    format!("{p}val {}{ty} = {v} ?: {exit}\n", kw(&n.name))
                }
                _ => format!("{p}{}\n", self.unsupported(pat.span, "this `let` pattern in a condition")),
            },
            Cond::Case(pat, value) => {
                let v = self.expr(value);
                if let PatternKind::Bind(n) = &pat.kind {
                    return format!("{p}val {} = {v}\n", kw(&n.name));
                }
                let enum_ty = self.subject_enum(value);
                self.fresh += 1;
                let subject = format!("s{}", self.fresh);
                let (test, binds) = self.pattern_test(pat, enum_ty.as_ref(), &subject, indent);
                format!("{p}val {subject} = {v}\n{p}if (!({test})) {exit}\n{binds}")
            }
            Cond::List(cs) => cs.iter().map(|c| self.cond_exits(c, exit, indent)).collect(),
        }
    }

    /// `l < r` in `order` (`CheckResult::orderings`): a type's `static func <` (`T__lt`), Kotlin's
    /// own `<` for numbers, strings, dates and an enum's cases (an enum class is ordered by its
    /// declaration), and a tuple's lexicographic order, element by element.
    fn lt_text(&mut self, order: &bloom_lang::backend::Ordering, l: &str, r: &str) -> String {
        use bloom_lang::backend::Ordering;
        match order {
            Ordering::Lt(func) => format!("{}({l}, {r})", static_name(func)),
            Ordering::Native | Ordering::Cases(_) => format!("({l} < {r})"),
            // A generic `T: Comparable`: its witness, the `<` its caller passes (a tuple's too).
            Ordering::Witness(w) => format!("{}({l}, {r})", kw(&w.replace('$', "_"))),
            Ordering::Tuple(items) => {
                const PARTS: [&str; 8] =
                    ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth"];
                // a < b: a.0 < b.0 || !(b.0 < a.0) && (a.1 < b.1 || …).
                let mut text = String::from("false");
                for (i, item) in items.iter().enumerate().rev() {
                    let part = PARTS.get(i).copied().unwrap_or("first");
                    let (a, b) = (format!("{l}.{part}"), format!("{r}.{part}"));
                    let lt = self.lt_text(item, &a, &b);
                    let gt = self.lt_text(item, &b, &a);
                    text = format!("({lt} || !({gt}) && {text})");
                }
                text
            }
        }
    }

    /// `xs.sorted()`/`min()`/`max()` of a `Comparable` type with an order of its own: a Kotlin
    /// `Comparator` through its `<`. `None` for Kotlin's own (natural) order.
    fn comparator(&mut self, call: &Expr) -> Option<String> {
        let order = self.file.checked.orderings.get(&call.id).cloned()?;
        if matches!(order, bloom_lang::backend::Ordering::Native | bloom_lang::backend::Ordering::Cases(_)) {
            return None;
        }
        let lt = self.lt_text(&order, "x", "y");
        let gt = self.lt_text(&order, "y", "x");
        Some(format!("{{ x, y -> if ({lt}) -1 else if ({gt}) 1 else 0 }}"))
    }

    /// A pattern as a test of `subject` (a `when` arm's head as a Boolean), and its bindings.
    fn pattern_test(
        &mut self,
        pat: &Pattern,
        enum_ty: Option<&(String, EnumInfo)>,
        subject: &str,
        indent: usize,
    ) -> (String, String) {
        if let PatternKind::Or(ps) = &pat.kind {
            let tests: Vec<String> =
                ps.iter().map(|q| self.pattern_test(q, enum_ty, subject, indent).0).collect();
            return (tests.join(" || "), String::new());
        }
        // `case (let x?, nil)`, `case (.a, 1...)`: each element against its own pattern, by the
        // type the checker gives it (`pattern_tys`).
        if let PatternKind::Tuple(items) = &pat.kind {
            const PARTS: [&str; 8] =
                ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth"];
            let mut tests = Vec::new();
            let mut binds = String::new();
            for (i, q) in items.iter().enumerate() {
                let part = format!("{subject}.{}", PARTS.get(i).copied().unwrap_or("first"));
                let sub_enum =
                    self.file.checked.pattern_tys.get(&q.span).cloned().and_then(|t| self.enum_of_ty(&t));
                let (t, b) = self.pattern_test(q, sub_enum.as_ref(), &part, indent);
                if t != "true" {
                    tests.push(format!("({t})"));
                }
                binds.push_str(&b);
            }
            let test = if tests.is_empty() { "true".to_string() } else { tests.join(" && ") };
            return (test, binds);
        }
        let (head, binds) = self.arm_head(pat, enum_ty, subject, indent);
        let test = match head.as_str() {
            "else" => "true".to_string(),
            h if h.starts_with("is ") || h.starts_with("in ") => format!("{subject} {h}"),
            h => format!("{subject} == {h}"),
        };
        (test, binds)
    }

    /// The enum a sequence's elements are (`for case .ready(let n) in all`).
    fn elem_enum(&self, iter: &Expr) -> Option<(String, EnumInfo)> {
        let Some(Ty::List(inner)) = self.ty_of(iter) else { return None };
        let Ty::Adt(def, _) = inner.as_ref() else { return None };
        let name = self.file.checked.defs.get(*def)?.name.to_string();
        self.enum_info(&name).map(|info| (name.clone(), info.clone()))
    }

    /// An `if`'s test, then its branches.
    fn if_branches(
        &mut self,
        head: String,
        bind: String,
        i: &IfExpr,
        indent: usize,
        mode: Mode,
        modifier: Option<&str>,
    ) -> String {
        let p = pad(indent);
        let then = if mode == Mode::View {
            self.view_block(&i.then.stmts, indent + 1, modifier)
        } else {
            self.block(&i.then.stmts, indent + 1, mode)
        };
        let mut out = format!("{p}if ({head}) {{\n{bind}{then}{p}}}");
        match i.otherwise.as_deref() {
            Some(Else::Block(b)) => {
                let body = if mode == Mode::View {
                    self.view_block(&b.stmts, indent + 1, modifier)
                } else {
                    self.block(&b.stmts, indent + 1, mode)
                };
                let _ = write!(out, " else {{\n{body}{p}}}");
            }
            Some(Else::If(e)) => {
                if let ExprKind::If(inner) = &e.kind {
                    let nested = self.if_stmt(inner, indent, mode, modifier);
                    let _ = write!(out, " else {}", nested.trim_start());
                    return out;
                }
            }
            None => {}
        }
        out.push('\n');
        out
    }

    /// A write to a place, with value semantics: the place's root (a name, or a field of a
    /// class, which is a reference) and the value rebuilt up to it. `posts[i].likes = v` on
    /// a list of structs is `posts = posts.replacing(i, posts[i].copy(likes = v))`: each
    /// struct on the way is copied with its field changed, each list or dictionary replaced.
    fn place(&mut self, target: &Expr, value: String) -> (String, String) {
        if let Some(mode) = self.init_mode.clone() {
            match &target.kind {
                // `self = v`, `self.x = v` and `x = v` in an `init`.
                ExprKind::Name(n) if n == "self" && mode.whole => return ("self".into(), value),
                ExprKind::Field(base, field)
                    if matches!(&base.kind, ExprKind::Name(n) if n == "self")
                        && !mode.whole
                        && mode.fields.contains(&field.name) =>
                {
                    return (mode.local(&field.name), value);
                }
                ExprKind::Name(n) if !self.is_local(target) && mode.fields.contains(n) => {
                    return if mode.whole {
                        ("self".into(), format!("self.copy({} = {value})", kw(n)))
                    } else {
                        (mode.local(n), value)
                    };
                }
                _ => {}
            }
        }
        if let Some(text) = self.static_name_of(target) {
            return (text, value);
        }
        match &target.kind {
            ExprKind::Field(base, field) if !self.is_reference(base) => {
                let b = self.expr(base);
                self.place(base, format!("{b}.copy({} = {value})", kw(&field.name)))
            }
            // `root[keyPath: k] = v`: the root's copy through the key path, written back.
            ExprKind::KeyPathIndex(object, key) => {
                let rebuilt = format!("{}.set({}, {value})", self.expr(key), self.expr(object));
                self.place(object, rebuilt)
            }
            ExprKind::Index(base, index) => {
                let b = self.expr(base);
                let i = self.expr(index);
                // An owned `var`'s element: written in place (`MutableList.set`, `MutableMap.set`).
                if self.is_owned(base) || self.is_owned_field(base) {
                    return (format!("{b}[{i}]"), value);
                }
                // The key and the value as the operands of `to`, which binds tighter than `?:`, comparisons and the logic:
                // `d[a ?? ""] = v` is `d + ((a ?: "") to v)`, never `a ?: ("" to v)`.
                let entry = loose_text(&value);
                let key = infix_operand(index, i.clone());
                let rebuilt = match self.ty_of(base) {
                    // A `DoubleKeyMap`'s copy is one too.
                    t if double_keyed(t) => format!("{b}.setting({i}, {value})"),
                    Some(Ty::Map(_) | Ty::JsMap(..) | Ty::Dict(..)) => format!("{b} + ({key} to {entry})"),
                    _ if self.file.checked.map_writes.contains(&index.id) => {
                        format!("{b} + ({key} to {entry})")
                    }
                    // A local whose type the checker keeps by its declaration, not this span:
                    // a string key is a dictionary's (`out[k] = v` on `[String: String]`).
                    None if matches!(self.ty_of(index), Some(Ty::Str | Ty::Strings(_))) => {
                        format!("{b} + ({key} to {entry})")
                    }
                    _ => format!("{b}.replacing({i}, {value})"),
                };
                if self.is_reference(base) {
                    return (b, rebuilt);
                }
                self.place(base, rebuilt)
            }
            _ => (self.expr(target), value),
        }
    }

    /// The store of the observed field `target` names in its class's own members (`count`,
    /// `self.count`).
    fn observed_store(&self, target: &Expr) -> Option<String> {
        let name = match &target.kind {
            ExprKind::Name(n) if !self.is_local(target) => n,
            ExprKind::Field(base, field) if matches!(&base.kind, ExprKind::Name(n) if n == "self") => {
                &field.name
            }
            _ => return None,
        };
        self.observed_stores.get(name).cloned()
    }

    /// The name a place starts from (`posts` in `posts[i].likes`).
    fn place_root(target: &Expr) -> Option<&str> {
        match &target.kind {
            ExprKind::Name(n) => Some(n),
            ExprKind::Field(base, _) | ExprKind::Index(base, _) => Self::place_root(base),
            _ => None,
        }
    }

    /// Whether `e` is a class instance (a reference: its fields are written in place) or
    /// `self` in a class's own members, rather than a value.
    /// Whether `value` builds a class's instance: a class of the program, or one the runtime
    /// gives the standard library (`VideoPlayer`, an `@Observable final class`).
    fn constructs_class(&self, value: &Expr) -> bool {
        const RUNTIME_CLASSES: &[&str] = &["VideoPlayer"];
        matches!(&value.kind, ExprKind::Call(call)
            if matches!(&call.callee.kind, ExprKind::Name(c)
                if self.decls.classes.contains(c.as_str()) || RUNTIME_CLASSES.contains(&c.as_str())))
    }

    fn is_reference(&self, e: &Expr) -> bool {
        if let ExprKind::Name(n) = &e.kind
            && self.class_states.contains(n.as_str())
        {
            return true;
        }
        if let ExprKind::Name(n) = &e.kind
            && n == "self"
            && !self.lowered_fn
        {
            return self.def_of(e).is_none_or(|d| d.class.is_some());
        }
        if let Some(def) = self.def_of(e) {
            return def.class.is_some();
        }
        // A binding of a class's instance (`for part in panel.parts`, `if let open = …`, `guard let a = …`): its local's type.
        if let Some(l) = self.local_of(e)
            && let Some(local) = self.file.checked.locals.get(l)
        {
            let ty = match &local.ty {
                Ty::Option(inner) => inner.as_ref(),
                t => t,
            };
            if let Ty::Adt(id, _) = ty {
                return self.file.checked.defs.get(*id).is_some_and(|d| d.class.is_some());
            }
        }
        self.receiver_type(e).is_some_and(|t| self.decls.classes.contains(t.trim_end_matches('?')))
    }

    /// An `if` condition: its Kotlin test, and the bindings an `if let` makes in its body.
    fn cond(&mut self, c: &Cond, indent: usize) -> (String, String) {
        match c {
            Cond::Expr(e) => (self.expr(e), String::new()),
            Cond::Let(pat, value) => match &pat.kind {
                PatternKind::Bind(n) => {
                    let v = self.expr(value);
                    self.fresh += 1;
                    let tmp = format!("v{}", self.fresh);
                    (
                        format!("{v}.let {{ {tmp} = it; true }} ?: false"),
                        format!("{}val {} = {tmp}!!\n", pad(indent), kw(&n.name)),
                    )
                }
                PatternKind::Wildcard => (format!("({}) != null", self.expr(value)), String::new()),
                _ => (self.unsupported(pat.span, "this `if let` pattern"), String::new()),
            },
            // `if_stmt` and the value form take these through `if_chain`.
            Cond::Case(..) | Cond::List(_) => unreachable!("a condition list or case is an if_chain"),
        }
    }

    /// The enum a `switch` subject is, by the checker's type of it.
    fn subject_enum(&self, scrutinee: &Expr) -> Option<(String, EnumInfo)> {
        let ty = self.type_at(scrutinee.span).map(String::from).or_else(|| self.receiver_type(scrutinee))?;
        self.enum_named(&ty)
    }

    /// The enum a checker type is (`LoadState`, `LoadState?`, a `Result`).
    fn enum_of_ty(&self, ty: &Ty) -> Option<(String, EnumInfo)> {
        let name = self.bloom_name(ty);
        self.enum_named(&name)
    }

    /// The enum `name` names in this file. A name two modules declare with different cases (`Decls::shared_enums`) is the
    /// declaration whose cases are those of the enum this file's checker resolved it to, not whichever was collected last.
    fn enum_info(&self, name: &str) -> Option<&EnumInfo> {
        let Some(all) = self.decls.shared_enums.get(name) else { return self.decls.enums.get(name) };
        let checked = self.file.checked.defs.iter().find_map(|d| match &d.kind {
            bloom_lang::backend::DefKind::Enum(variants) if d.name == name => Some(
                variants
                    .iter()
                    .map(|v| {
                        let payload = v
                            .payload
                            .iter()
                            .enumerate()
                            .map(|(i, (n, _))| n.clone().unwrap_or(format!("_{i}")))
                            .collect::<Vec<_>>();
                        (v.name.clone(), payload)
                    })
                    .collect::<Vec<_>>(),
            ),
            _ => None,
        });
        checked
            .and_then(|cases| all.iter().find(|info| info.cases == cases))
            .or_else(|| self.decls.enums.get(name))
    }

    fn enum_named(&self, ty: &str) -> Option<(String, EnumInfo)> {
        let ty = ty.trim_end_matches('?').to_string();
        // `Change<T>`, `Paged<String>.Step`: the enum by its name, as Kotlin's pattern names it.
        if !ty.starts_with("Result<") && ty.contains('<') {
            let plain = strip_type_args(&ty);
            return self.enum_info(&plain).map(|info| (plain.clone(), info.clone()));
        }
        // Bloom's `Result`: the runtime's `BloomResult.Ok(value)` / `BloomResult.Err(error)`.
        if ty.starts_with("Result<") {
            let cases = vec![
                ("ok".to_string(), vec!["value".to_string()]),
                ("err".to_string(), vec!["error".to_string()]),
            ];
            return Some(("BloomResult".into(), EnumInfo { cases, ..Default::default() }));
        }
        self.enum_info(&ty).map(|info| (ty.clone(), info.clone()))
    }

    fn arm_head(
        &mut self,
        pat: &Pattern,
        enum_ty: Option<&(String, EnumInfo)>,
        subject: &str,
        indent: usize,
    ) -> (String, String) {
        match &pat.kind {
            PatternKind::Wildcard => ("else".into(), String::new()),
            PatternKind::Literal(e) => (self.expr(e), String::new()),
            PatternKind::None => ("null".into(), String::new()),
            // `case let n?` (`.some(n)`, core19a): a value there, bound unwrapped.
            PatternKind::Case { name, args: Some(args), .. }
                if name.name == "some" && enum_ty.is_none() && args.len() == 1 =>
            {
                // A tuple's element (`s1.first`) is not smart-cast by the test: it is non-null there.
                let value = if subject.contains('.') { format!("{subject}!!") } else { subject.to_string() };
                let binds = match &args[0].kind {
                    PatternKind::Bind(n) => format!("{}val {} = {value}\n", pad(indent), kw(&n.name)),
                    PatternKind::Wildcard => String::new(),
                    _ => {
                        self.unsupported(args[0].span, "a pattern inside `?`");
                        String::new()
                    }
                };
                ("is Any".into(), binds)
            }
            // `Result`'s cases by Swift's names (`.success`, `.failure`) are `.ok` and `.err`.
            PatternKind::Case { name, args, ty: case_ty }
                if enum_ty.is_some_and(|(t, _)| t == "BloomResult")
                    && matches!(name.name.as_str(), "success" | "failure") =>
            {
                let renamed =
                    Ident { name: if name.name == "success" { "ok" } else { "err" }.into(), span: name.span };
                let pat = Pattern {
                    kind: PatternKind::Case { name: renamed, args: args.clone(), ty: case_ty.clone() },
                    span: pat.span,
                };
                self.arm_head(&pat, enum_ty, subject, indent)
            }
            PatternKind::Case { name, args, .. } => {
                let Some((ty, info)) = enum_ty else {
                    return (
                        self.unsupported(pat.span, "a case pattern on a value whose enum is unknown"),
                        String::new(),
                    );
                };
                if !info.has_payload() {
                    return (format!("{ty}.{}", case_ident(&name.name)), String::new());
                }
                let class = info.class(&name.name);
                let fields = info.payload(&name.name).map(|f| f.to_vec()).unwrap_or_default();
                if fields.is_empty() {
                    return (format!("{ty}.{class}"), String::new());
                }
                // A generic enum's case is tested as `Case<*>`; each payload is read back at the type the
                // checker gives its binding.
                let arity = self
                    .file
                    .checked
                    .defs
                    .iter()
                    .find(|d| d.name == *ty && matches!(d.kind, bloom_lang::backend::DefKind::Enum(_)))
                    .map_or(0, |d| d.generics.len());
                let stars =
                    if arity == 0 { String::new() } else { format!("<{}>", vec!["*"; arity].join(", ")) };
                let mut binds = String::new();
                for (i, arg) in args.iter().flatten().enumerate() {
                    if let PatternKind::Bind(n) = &arg.kind
                        && let Some(field) = fields.get(i)
                    {
                        let read = match (arity, self.binding_ty(n.span)) {
                            (0, _) | (_, None) => format!("{subject}.{}", kw(field)),
                            (_, Some(t)) => {
                                format!("({subject} as {ty}.{class}{stars}).{} as {t}", kw(field))
                            }
                        };
                        let _ = writeln!(binds, "{}val {} = {read}", pad(indent), kw(&n.name));
                    }
                }
                (format!("is {ty}.{class}{stars}"), binds)
            }
            PatternKind::Or(ps) => {
                let heads: Vec<String> =
                    ps.iter().map(|p| self.arm_head(p, enum_ty, subject, indent).0).collect();
                (heads.join(", "), String::new())
            }
            // `case let k where k > 1`: every value, bound whole.
            PatternKind::Bind(n) => {
                ("else".into(), format!("{}val {} = {subject}\n", pad(indent), kw(&n.name)))
            }
            // `2..<5`, `0...9`, `..<0`, `90...`: a value within the bounds (a missing one is the
            // type's end).
            PatternKind::Range { lo, hi, closed } => {
                let float = lo.iter().chain(hi.iter()).any(|b| matches!(self.ty_of(b), Some(Ty::Float)));
                let (min, max) = if float {
                    ("Double.NEGATIVE_INFINITY", "Double.POSITIVE_INFINITY")
                } else {
                    ("Long.MIN_VALUE", "Long.MAX_VALUE")
                };
                let lo = lo.as_ref().map_or(min.to_string(), |b| self.expr(b));
                let (op, hi) = match hi {
                    Some(b) => (if *closed { ".." } else { "..<" }, self.expr(b)),
                    None => ("..", max.to_string()),
                };
                (format!("in ({lo}){op}({hi})"), String::new())
            }
            _ => (self.unsupported(pat.span, "this pattern"), String::new()),
        }
    }

    fn match_stmt(&mut self, m: &MatchExpr, indent: usize, mode: Mode, modifier: Option<&str>) -> String {
        let p = pad(indent);
        let enum_ty = self.subject_enum(&m.scrutinee);
        let scrutinee = self.expr(&m.scrutinee);
        self.fresh += 1;
        let subject = format!("s{}", self.fresh);
        // A tuple pattern is no `when` condition: each arm is its test, the subject bound first.
        if m.arms.iter().any(|a| matches!(a.pattern.kind, PatternKind::Tuple(_))) {
            return self.match_tests(m, &scrutinee, &subject, indent, mode, modifier);
        }
        // A name the checker narrowed present (`guard let retry else { … }; switch retry`): its subject is typed as the narrowed
        // value, which kotlinc does not carry into the `when`'s own `val` (it asked for a `null` arm).
        // (The Kotlin `val` of `guard let retry` is the parameter itself, smart cast: a name's checked type is what it is here.)
        let typed = match (&m.scrutinee.kind, self.ty_of(&m.scrutinee).cloned()) {
            (ExprKind::Name(_), Some(ty @ Ty::Adt(..))) => self.kty(&ty).map(|t| format!(": {t}")),
            _ => None,
        }
        .unwrap_or_default();
        let mut out = format!("{p}when (val {subject}{typed} = {scrutinee}) {{\n");
        let mut has_else = false;
        for (i, arm) in m.arms.iter().enumerate() {
            let (head, binds) = self.arm_head(&arm.pattern, enum_ty.as_ref(), &subject, indent + 2);
            has_else |= head == "else" && arm.guard.is_none();
            // `case .image(let url, _) where url.isEmpty`: Kotlin 2.2's guard condition, the
            // payload bound inside it as it is inside the body.
            let guard = match &arm.guard {
                Some(g) if binds.is_empty() => format!(" if ({})", self.expr(g)),
                Some(g) => {
                    let lets: Vec<String> = binds.lines().map(|l| l.trim().to_string()).collect();
                    format!(" if (kotlin.run {{ {}; {} }})", lets.join("; "), self.expr(g))
                }
                None => String::new(),
            };
            // Kotlin's guards follow a condition, never `else`: a guarded catch-all tests the type.
            let head = match (head.as_str(), guard.is_empty()) {
                (_, true) => head,
                ("else", false) => format!("is Any?{guard}"),
                _ => format!("{head}{guard}"),
            };
            let body = self.arm_body(&m.arms, i, indent + 2, mode, modifier);
            let _ = write!(out, "{p}  {head} -> {{\n{binds}{body}{p}  }}\n");
        }
        if !has_else && enum_ty.is_none() {
            // Swift's `switch` is exhaustive: a value's has no case left.
            if matches!(mode, Mode::Value | Mode::Lambda) {
                let _ = writeln!(out, "{p}  else -> throw IllegalStateException(\"unreachable\")");
            } else {
                let _ = writeln!(out, "{p}  else -> {{}}");
            }
        }
        let _ = writeln!(out, "{p}}}");
        out
    }

    /// A `switch` whose arms are tests (a tuple's patterns): `run { val s = v; when { … } }`.
    fn match_tests(
        &mut self,
        m: &MatchExpr,
        scrutinee: &str,
        subject: &str,
        indent: usize,
        mode: Mode,
        modifier: Option<&str>,
    ) -> String {
        let p = pad(indent);
        let enum_ty = self.subject_enum(&m.scrutinee);
        let mut out = format!("{p}val {subject} = {scrutinee}\n{p}when {{\n");
        let mut has_else = false;
        for (i, arm) in m.arms.iter().enumerate() {
            let (test, binds) = self.pattern_test(&arm.pattern, enum_ty.as_ref(), subject, indent + 2);
            let test = match &arm.guard {
                Some(g) => {
                    let lets: Vec<String> = binds.lines().map(|l| l.trim().to_string()).collect();
                    let g = self.expr(g);
                    if lets.is_empty() {
                        format!("({test}) && ({g})")
                    } else {
                        format!("({test}) && kotlin.run {{ {}; {g} }}", lets.join("; "))
                    }
                }
                None => test,
            };
            has_else |= test == "true";
            let head = if test == "true" { "else".to_string() } else { test };
            let body = self.arm_body(&m.arms, i, indent + 2, mode, modifier);
            let _ = write!(out, "{p}  {head} -> {{\n{binds}{body}{p}  }}\n");
            if has_else {
                break;
            }
        }
        if !has_else {
            if matches!(mode, Mode::Value | Mode::Lambda) {
                let _ = writeln!(out, "{p}  else -> throw IllegalStateException(\"unreachable\")");
            } else {
                let _ = writeln!(out, "{p}  else -> {{}}");
            }
        }
        let _ = writeln!(out, "{p}}}");
        if matches!(mode, Mode::Value) {
            // The `when` is the value: `run { val s = v; when { … } }`.
            return format!(
                "{p}return kotlin.run {{\n{}{p}}}\n",
                out.lines().map(|l| format!("  {l}\n")).collect::<String>()
            );
        }
        format!("{p}kotlin.run {{\n{}{p}}}\n", out.lines().map(|l| format!("  {l}\n")).collect::<String>())
    }

    /// The statements of a `switch`'s arm `i`.
    fn arm_stmts(arm: &Arm) -> Vec<Stmt> {
        match &arm.body {
            ArmBody::Expr(e) => vec![Stmt { kind: StmtKind::Expr(e.clone()), span: e.span }],
            ArmBody::Block(b) => b.stmts.clone(),
        }
    }

    /// Arm `i`'s body. One that ends in `fallthrough` (Swift's) runs on into the next arm's body
    /// without testing its pattern (which binds nothing, the checker's rule): Kotlin's `when` has no
    /// fallthrough, so the next body follows it here, in a `run { }` of its own when it declares
    /// names (two arms may both declare `x`).
    fn arm_body(
        &mut self,
        arms: &[Arm],
        i: usize,
        indent: usize,
        mode: Mode,
        modifier: Option<&str>,
    ) -> String {
        let stmts = Self::arm_stmts(&arms[i]);
        if let [own @ .., Stmt { kind: StmtKind::Fallthrough, .. }] = stmts.as_slice()
            && i + 1 < arms.len()
        {
            let mut text = self.block(own, indent, Mode::Unit);
            let next = Self::arm_stmts(&arms[i + 1]);
            let declares = next.iter().any(|s| {
                matches!(
                    s.kind,
                    StmtKind::Let(_) | StmtKind::Var(_) | StmtKind::Deferred(_) | StmtKind::Func(_)
                )
            });
            if declares {
                let inner = self.arm_body(arms, i + 1, indent + 1, mode, modifier);
                let p = pad(indent);
                let _ = write!(text, "{p}kotlin.run {{\n{inner}{p}}}\n");
            } else {
                text.push_str(&self.arm_body(arms, i + 1, indent, mode, modifier));
            }
            return text;
        }
        if mode == Mode::View {
            self.view_block(&stmts, indent, modifier)
        } else {
            self.block(&stmts, indent, mode)
        }
    }

    // ---- views ---------------------------------------------------------------------

    /// A view builder's statements, drawn. `modifier`, when given, is applied to each view
    /// drawn at this level (a view's root: only one of its branches draws).
    fn view_block(&mut self, stmts: &[Stmt], indent: usize, modifier: Option<&str>) -> String {
        let mut out = String::new();
        let outer_lets = self.view_lets.clone();
        // The views held as values (`let screen = kept`), where they go in `out`, for a use that is not drawn in place.
        let mut held_lets: Vec<(usize, String, String)> = Vec::new();
        for stmt in stmts {
            match &stmt.kind {
                // `let row = HStack { … }`: a view, not a value Compose can hold; drawn at each use.
                StmtKind::Let(l)
                    if !l.is_async
                        && let PatternKind::Bind(name) = &l.pattern.kind
                        && matches!(self.ty_of(&l.value), Some(Ty::View(_))) =>
                {
                    // Held too, for a use that is not a view of the builder (`compactShell(screen)`): a view held as a value.
                    let held = match &l.value.kind {
                        ExprKind::Name(_) | ExprKind::Field(..) => self.expr(&l.value),
                        _ => {
                            let drawn = self.view_stmt(&l.value, indent + 1, None);
                            format!("{{\n{drawn}{}}}", pad(indent))
                        }
                    };
                    // Kept only if the rest of the builder names it (a view drawn in place is the let's own expression).
                    held_lets.push((
                        out.len(),
                        kw(&name.name),
                        format!("{}val {}: @Composable () -> Unit = {held}\n", pad(indent), kw(&name.name)),
                    ));
                    self.view_lets.insert(name.name.clone(), l.value.clone());
                }
                StmtKind::Expr(e) => out.push_str(&self.view_stmt(e, indent, modifier)),
                StmtKind::For(_) => {
                    // A group's views drawn by a `for`: each pass's views take what the group gives each of its views.
                    if modifier.is_some() && self.group_each.as_deref() == modifier {
                        self.for_body_modifier = modifier.map(str::to_string);
                    }
                    out.push_str(&self.stmt(stmt, indent, Mode::View))
                }
                _ => out.push_str(&self.stmt(stmt, indent, Mode::Unit)),
            }
        }
        self.view_lets = outer_lets;
        // Each held view whose name the rest of the builder reads, declared where it was bound (last first, so the places hold).
        for (at, name, decl) in held_lets.into_iter().rev() {
            if mentions(&out[at..], &name) {
                out.insert_str(at, &decl);
            }
        }
        out
    }

    /// `defineTokens({ scale: { name: value } })` (runtime/web/src/tokens.ts): an object
    /// of the app's tokens, one nested object per scale. A length (`space`, `iconSize`,
    /// `avatarSize`, `corner`, a `length` of points) is a `Dp`, a `length` that is a percentage a
    /// `LengthFraction`, a `leading` a `Double`, a `color` the colour its text names (a hex,
    /// `rgb()`/`rgba()` of numbers, or `white`, `black`, `transparent`); a `motion` is reported. A
    /// token named by no identifier (`"48%"`, `"13"`) is `token_ident`'s name for it.
    fn define_tokens(&mut self, vis: &str, name: &str, scales: &[RecordEntry]) -> String {
        let mut out = format!("{vis}object {} {{\n", decl_name(name));
        for entry in scales {
            let RecordEntry::Field { key: scale, value } = entry else {
                out.push_str(&format!(
                    "  // {}\n",
                    self.unsupported(entry.value().span, "a spread in `defineTokens`")
                ));
                continue;
            };
            let ExprKind::Record(tokens) = &value.kind else {
                out.push_str(&format!(
                    "  // {}\n",
                    self.unsupported(value.span, "a `defineTokens` scale that is not a record literal")
                ));
                continue;
            };
            out.push_str(&format!(
                "  object {} {{
",
                kw(&scale.name)
            ));
            for token in tokens {
                let RecordEntry::Field { key, value } = token else {
                    out.push_str(&format!(
                        "    // {}
",
                        self.unsupported(token.value().span, "a spread in `defineTokens`")
                    ));
                    continue;
                };
                let number = match &value.kind {
                    ExprKind::Int(n) => Some(*n as f64),
                    ExprKind::Float(f) => Some(*f),
                    _ => None,
                };
                let text = match &value.kind {
                    ExprKind::Str { parts, .. } => match parts.as_slice() {
                        [StrPart::Text(t)] => Some(t.as_str()),
                        _ => None,
                    },
                    _ => None,
                };
                let decl = match (scale.name.as_str(), number, text) {
                    // An app length that is a percentage of the parent (`"48%"`): its fraction, which
                    // `bloomFrame` fills (`fillMaxWidth(0.48f)`).
                    // A space token is a length too where it is a frame's (`space: { name: "55%" }`), as CSS reads it.
                    ("length" | "space", None, Some(t)) => percent_fraction(t)
                        .map(|f| format!("LengthFraction = LengthFraction({}f)", kotlin_number(f))),
                    ("space" | "iconSize" | "avatarSize" | "length" | "corner", Some(n), _) => Some(format!(
                        "androidx.compose.ui.unit.Dp = androidx.compose.ui.unit.Dp({}f)",
                        kotlin_number(n)
                    )),
                    ("leading", Some(n), _) => Some(format!("Double = {}", kotlin_number(n))),
                    ("color", _, Some(t)) => {
                        app_color(t).map(|c| format!("androidx.compose.ui.graphics.Color = {c}"))
                    }
                    _ => None,
                };
                match decl {
                    Some(d) => out.push_str(&format!("    val {}: {d}\n", token_ident(&key.name))),
                    None => {
                        let what = format!("the `{}.{}` token of `defineTokens`", scale.name, key.name);
                        out.push_str(&format!("    // {}\n", self.unsupported(value.span, what)));
                    }
                }
            }
            out.push_str("  }\n");
        }
        out.push_str("}\n");
        out
    }

    /// `e` with a view held in a `let` (its chain's base, `row.border(…)`) put back in its place.
    fn inline_view_let(&self, e: &Expr) -> Option<Expr> {
        match &e.kind {
            ExprKind::Name(n) => self.view_lets.get(n).cloned(),
            ExprKind::Paren(inner) => self.inline_view_let(inner),
            ExprKind::Call(call) => {
                let ExprKind::Field(object, member) = &call.callee.kind else { return None };
                let base = self.inline_view_let(object)?;
                let mut c = call.clone();
                c.callee = Box::new(Expr {
                    id: call.callee.id,
                    kind: ExprKind::Field(Box::new(base), member.clone()),
                    span: call.callee.span,
                });
                Some(Expr { id: e.id, kind: ExprKind::Call(c), span: e.span })
            }
            _ => None,
        }
    }

    /// A modifier chain on a view value (`dot.padding(…)`): `Box(Modifier…) { dot() }`, its layout
    /// and paint modifiers on the box; any other is reported.
    fn modified_view_value(&mut self, e: &Expr, indent: usize, mut outer: Option<&str>) -> Option<String> {
        let mut mods: Vec<(&str, &Call)> = Vec::new();
        let mut at = e;
        // A view a value's closure draws (`mode.icon(.md).frame(…)`) is the chain's base too: the call of a field that is no
        // view itself (a view function of the file's, `row(item).id(…)`, is a chain of its own).
        while let ExprKind::Call(call) = &at.kind
            && let ExprKind::Field(object, name) = &call.callee.kind
            && matches!(self.ty_of(object), Some(Ty::View(_)))
        {
            mods.push((name.name.as_str(), call));
            at = object;
        }
        // So is a function that returns a view (`IllustrationView(mark, size: 56).frame(…)`), which takes no modifier of
        // its own.
        let drawn_by_call = matches!(&at.kind, ExprKind::Call(c) if match (&c.callee.kind, self.ty_of(&c.callee)) {
            (ExprKind::Field(..), Some(Ty::Fn(_))) => true,
            (ExprKind::Name(n), Some(Ty::Fn(f))) => matches!(f.ret, Ty::View(_))
                && n.chars().next().is_some_and(char::is_uppercase)
                && !self.decls.views.contains_key(n.as_str())
                && !NODES.contains(&n.as_str()),
            _ => false,
        });
        let n = match &at.kind {
            ExprKind::Name(n) => format!("{}()", kw(n)),
            _ if drawn_by_call => self.expr(at),
            _ => return None,
        };
        // A `ViewModifier`'s `content` takes its modifiers as its own (`content_expr`).
        if mods.is_empty()
            || (!drawn_by_call
                && self.modifier_content.as_deref().map(|c| format!("{c}()")) == Some(n.clone()))
            || !matches!(self.ty_of(at), Some(Ty::View(_)))
        {
            return None;
        }
        let p = pad(indent);
        let mut layout = Vec::new();
        // `.hidden()` and the `v.hidden()` of a `.when(.lg)` variant decide one expression, in source order
        // (the last that holds wins): `mods` is outermost first, so the source order is its reverse.
        let mut hidden_chain: Option<String> = None;
        // `content.sheet(open, { … })`: the sheet the value presents, drawn after it as a node's is.
        let mut presentations = String::new();
        let mut related = Vec::new();
        // A popover's anchor, declared before the view that records it (`rememberBloomPopoverAnchor()`).
        let mut popover_decls = String::new();
        // A media viewer's pictures (`rememberGallerySources()`): the view is drawn in their scope, so the viewer flies from them.
        let mut gallery_scopes: Vec<String> = Vec::new();
        let outer_states = std::mem::take(&mut self.view_states);
        let outer_node_variants = std::mem::take(&mut self.node_variants);
        // `main.bottomToolbar(footer, { placement: "overlay" })`: the screen's bar at the foot of the view, as a node's.
        let mut screen_mods: Vec<(&str, &Call)> = Vec::new();
        // `.toastHost()`: the value hosts the toasts raised while it is in front, as a node's.
        let mut toast_host = false;
        // `.glassID(id, scope)`: the view a presentation unfolds from (`BloomGlassSource`), as a node's.
        let mut glass_source: Option<(String, String)> = None;
        // `shell.overlay(notice, .top)`: views drawn over the value at an alignment, sized by it and taking no room (`BloomOverlay`).
        // `.badge(Badge(…))`: a badge on a corner of the value (`BloomBadged`), with the overlays in the order the chain writes them.
        let mut overlays: Vec<(&str, &Call)> = Vec::new();
        // `drawn.id(item.messageId)`: the value's identity, Compose's `key(v) { … }` around all it draws, as a node's.
        let mut identity: Option<String> = None;
        for (name, call) in mods.iter().rev() {
            match *name {
                "id" if call.args.len() == 1 => identity = Some(self.expr(&call.args[0].value)),
                "bottomToolbar" if self.island.is_none() => screen_mods.push((name, call)),
                "toastHost" => toast_host = self.island.is_none(),
                "overlay" | "badge"
                    if matches!(call.args.first().and_then(|a| self.ty_of(&a.value)), Some(Ty::View(_))) =>
                {
                    overlays.push((name, call))
                }
                "glassID" => {
                    if let [id, namespace] = call.args.as_slice() {
                        glass_source = Some((self.expr(&id.value), self.expr(&namespace.value)));
                    } else {
                        self.unsupported(call.callee.span, "glassID needs an ID and a namespace");
                    }
                }
                // Held at its scroll's edge on the web; drawn in place on Android, as a node's `.sticky` is.
                "sticky" | "expandedPanel" => {}
                "hidden" => {
                    hidden_chain =
                        Some(call.args.first().map_or_else(|| "true".to_string(), |a| self.expr(&a.value)));
                }
                "when" => {
                    if let Some(m) = self.bool_variant("VStack", call, &mut hidden_chain, None) {
                        layout.insert(0, m);
                    }
                }
                "sheet" => self.collect_sheet(call, indent, &mut presentations, &mut related),
                "dialog" => presentations.push_str(&self.dialog_presentation(call, indent)),
                "fullScreenCover" => {
                    let (decl, cover, scope) = self.cover_presentation(call, indent);
                    popover_decls.push_str(&decl);
                    presentations.push_str(&cover);
                    gallery_scopes.extend(scope);
                }
                // `.popover($open, Popover { … })`: the view records where it is, the popover is drawn after it against that.
                "popover" => {
                    let (decl, anchor, popover) = self.popover_presentation(call, indent);
                    popover_decls.push_str(&decl);
                    layout.insert(0, anchor);
                    presentations.push_str(&popover);
                }
                "basis" if zero_basis_grows(call, &mods) => {}
                n if universal(n) => layout.insert(0, self.layout_modifier("VStack", n, call)),
                // A view value pressed (`content.role(.button).label(name).onPress { open() }`, BloomSocial's story tile): the
                // press, the role and the label a node takes, on the box around it; labelled and pressed, it is read as one.
                "onPress" => layout.insert(0, self.layout_modifier("VStack", "onTapGesture", call)),
                "role"
                    if let [a] = call.args.as_slice()
                        && let ExprKind::ImplicitMember(m) = &a.value.kind =>
                {
                    layout.insert(0, format!(".bloomRole(AccessibilityRole.{})", m.name));
                }
                "label" if let [a] = call.args.as_slice() => {
                    let value = self.expr(&a.value);
                    let group = mods.iter().any(|(m, _)| matches!(*m, "onPress" | "role"));
                    let group = if group { ", group = true" } else { "" };
                    layout.insert(0, format!(".bloomLabel({value}{group})"));
                }
                n => {
                    self.unsupported(call.callee.span, format!("`.{n}` on a view value"));
                }
            }
        }
        if let Some(hidden) = hidden_chain {
            layout.insert(0, format!(".bloomHidden({hidden})"));
        }
        coalesce_grow(&mut layout);
        let states = std::mem::replace(&mut self.view_states, outer_states);
        if !states.is_empty() {
            layout = vec![in_view_states(&states, layout.concat())];
        }
        for (_, name, call) in std::mem::replace(&mut self.node_variants, outer_node_variants) {
            self.unsupported(call.callee.span, format!("`.{name}` in a `.when(…)` variant"));
        }
        // Read outermost first, Compose's order. A value that only presents is drawn as it is. A glass source takes the outer
        // modifier (its place in the parent) and holds the box of the rest.
        // With an overlay, the parent's modifier is the overlay's box (it is what the parent lays out), not the value's.
        let overlay_outer = if overlays.is_empty() { None } else { outer.take() };
        let base = if glass_source.is_some() { "Modifier" } else { outer.unwrap_or("Modifier") };
        let drawn = if layout.is_empty() && (outer.is_none() || glass_source.is_some()) {
            format!("{p}{n}\n")
        } else {
            format!(
                "{p}androidx.compose.foundation.layout.Box(modifier = {base}{}) {{\n{p}  {n}\n{p}}}\n",
                layout.concat()
            )
        };
        let drawn = match glass_source {
            Some((id, namespace)) => {
                let inner: String = drawn.lines().map(|l| format!("  {l}\n")).collect();
                let source_modifier = outer.unwrap_or("Modifier");
                format!("{p}BloomGlassSource({id}, {namespace}, {source_modifier}) {{\n{inner}{p}}}\n")
            }
            None => drawn,
        };
        let drawn =
            if screen_mods.is_empty() { drawn } else { self.screen_chrome("", &screen_mods, drawn, indent) };
        let drawn = if toast_host { toast_host_around(drawn, indent) } else { drawn };
        // Each overlay over what is drawn so far, the outermost last (the order the chain writes them).
        let drawn = overlays.into_iter().fold(drawn, |drawn, (name, call)| {
            let view = self.view_arg(&call.args[0].value, indent);
            if name == "badge" {
                // The badge on the corner its `.placement` names, 4 past it (`BloomBadged`, `Display.kt`).
                let inner: String = drawn.lines().map(|l| format!("  {l}\n")).collect();
                let modifier = overlay_outer.map(|m| format!("modifier = {m}, ")).unwrap_or_default();
                return format!("{p}BloomBadged({modifier}badge = {view}) {{\n{inner}{p}}}\n");
            }
            let alignment = call.args.get(1).map_or("Align.center".to_string(), |a| match &a.value.kind {
                ExprKind::ImplicitMember(m) => format!("Align.{}", m.name),
                _ => self.expr(&a.value),
            });
            let inner: String = drawn.lines().map(|l| format!("  {l}\n")).collect();
            let modifier = overlay_outer.map(|m| format!(", modifier = {m}")).unwrap_or_default();
            format!("{p}BloomOverlay({alignment}{modifier}, overlay = {view}) {{\n{inner}{p}}}\n")
        });
        let drawn = in_gallery_scopes(&gallery_scopes, drawn, indent);
        let drawn = self.in_related_sheets(related, drawn, indent);
        let drawn = popover_decls + &drawn + &presentations;
        Some(match identity {
            Some(k) => {
                let inner: String = drawn.lines().map(|l| format!("  {l}\n")).collect();
                format!("{p}key({k}) {{\n{inner}{p}}}\n")
            }
            None => drawn,
        })
    }

    fn view_stmt(&mut self, e: &Expr, indent: usize, modifier: Option<&str>) -> String {
        let p = pad(indent);
        // A call of a `-> View?` function of the program drawn where it stands: its view when it gives one.
        if modifier.is_none()
            && let ExprKind::Call(call) = &e.kind
            && matches!(&call.callee.kind, ExprKind::Name(_))
            && matches!(self.ty_of(&call.callee), Some(Ty::Fn(f)) if matches!(&f.ret, Ty::Option(inner) if matches!(inner.as_ref(), Ty::View(_))))
        {
            return format!("{p}{}?.invoke()\n", self.expr(e));
        }
        if !self.view_lets.is_empty()
            && let Some(inlined) = self.inline_view_let(e)
        {
            return self.view_stmt(&inlined, indent, modifier);
        }
        // `(c ? A : B).style(.compact)`: the modifiers are each branch's own, as the chain reads.
        if let Some(pushed) = ternary_chain(e) {
            return self.view_stmt(&pushed, indent, modifier);
        }
        // `dot.padding(.all, .xs)` on a view held as a value (a `View` prop, or one unwrapped by
        // `if let`), a composable lambda: drawn in a box that wears the modifiers.
        if let Some(text) = self.modified_view_value(e, indent, modifier) {
            return text;
        }
        match &e.kind {
            ExprKind::None => String::new(),
            // A toolbar item an `if` brings and takes (`.toolbar { if signedIn { … } }`): it appears and leaves with its context. Only a plain
            // condition with no `else`: its views do not lean on what the condition proved, so the item may play out after it no longer holds.
            ExprKind::If(i)
                if self.toolbar_items == Some(indent)
                    && i.otherwise.is_none()
                    && matches!(i.cond, Cond::Expr(_)) =>
            {
                let Cond::Expr(c) = &i.cond else { unreachable!() };
                let cond = self.expr(c);
                let outer = self.toolbar_items.take();
                let then = self.view_block(&i.then.stmts, indent + 1, modifier);
                self.toolbar_items = outer;
                format!("{p}so.oxy.bloom.ui.ToolbarItemPresence(visible = {cond}) {{\n{then}{p}}}\n")
            }
            ExprKind::If(i) => self.if_stmt(i, indent, Mode::View, modifier),
            ExprKind::Match(m) => self.match_stmt(m, indent, Mode::View, modifier),
            ExprKind::Paren(inner) => self.view_stmt(inner, indent, modifier),
            // `c ? Text("a") : none`: the branch drawn (`none` draws nothing).
            ExprKind::Ternary(c, a, b) => {
                let cond = self.expr(c);
                let then = self.view_stmt(a, indent + 1, modifier);
                let other = self.view_stmt(b, indent + 1, modifier);
                if other.is_empty() {
                    format!("{p}if ({cond}) {{\n{then}{p}}}\n")
                } else {
                    format!("{p}if ({cond}) {{\n{then}{p}}} else {{\n{other}{p}}}\n")
                }
            }
            // A modifier's `content`: drawn with the modifier it is given.
            ExprKind::Name(n) if self.modifier_content.as_deref() == Some(kw(n).as_str()) => {
                self.content_expr(e, indent, modifier).unwrap_or_default()
            }
            // A view value (a prop of type `View`): drawn by calling it.
            ExprKind::Name(n) if matches!(self.ty_of(e), Some(Ty::View(_))) => format!("{p}{}()\n", kw(n)),
            // `ForEach(xs) { x in … }`: the builder's `for x in xs { … }`, each pass drawing its views
            // (the checker lowers it so; this backend reads the tree as written).
            ExprKind::Call(call)
                if matches!(&call.callee.kind, ExprKind::Name(n) if n == "ForEach")
                    && !self.decls.views.contains_key("ForEach")
                    && !self.is_local_view_fn("ForEach")
                    && call.trailing.as_deref().is_some_and(|c| c.params.len() <= 1)
                    && call.args.iter().filter(|a| a.label.is_none()).count() == 1 =>
            {
                let items = call.args.iter().find(|a| a.label.is_none()).map(|a| a.value.clone()).unwrap();
                let closure = call.trailing.as_deref().unwrap().clone();
                let stmt = bloom_lang::bloomui::for_each(items, closure, e.span);
                self.stmt(&stmt, indent, Mode::View)
            }
            // `Redirect(to: href)`: draws nothing; once it appears, the runtime's navigator puts the
            // path in place of the route in front (expo-router's `<Redirect href>`). The navigator
            // and the path are read in the composition, the replace runs in the effect.
            ExprKind::Call(call)
                if self.file.checked.calls.get(&e.id) == Some(&bloom_lang::backend::CallRes::Redirect) =>
            {
                let href = call.args.first().map_or_else(|| "\"/\"".to_string(), |a| self.expr(&a.value));
                format!(
                    "{p}kotlin.run {{\n{p}  val bloomRedirectNavigator = Environment.navigator\n{p}  val bloomRedirectTo = {href}\n{p}  LaunchedEffect(Unit) {{ bloomRedirectNavigator.replace(bloomRedirectTo) }}\n{p}}}\n"
                )
            }
            // `Slot()`: where a layout draws the route below it; the runtime's `Slot()` composable
            // (core42's `slot-kotlin-spec.md`).
            ExprKind::Call(_)
                if self.file.checked.calls.get(&e.id) == Some(&bloom_lang::backend::CallRes::Slot) =>
            {
                format!("{p}Slot()\n")
            }
            _ => match self.view_expr(e, indent, modifier) {
                Some(text) => text,
                // A node of Bloom's the runtime does not draw yet (`TopToolbar`): reported.
                None if let Some(root) = root_call(e)
                    && let Some(bloom_lang::backend::CallRes::Node(n)) =
                        self.file.checked.calls.get(&root.id)
                    && !NODES.contains(n)
                    && !self.decls.views.contains_key(*n) =>
                {
                    // A top toolbar drawn where it is written (`.inPage()`, a sheet's own bar, a function that returns the
                    // screen's): the runtime's `TopToolbar`, in place.
                    if *n == "TopToolbar"
                        && let Some(h) = unwind(e)
                        && h.name == "TopToolbar"
                    {
                        let args = self.top_toolbar_args(&h, indent);
                        return format!("{p}TopToolbar({})\n", args.join(", "));
                    }
                    let what = if *n == "AppLayout" {
                        "`AppLayout` (the app's shell) outside an island, until the native host (ADR 0004)"
                            .to_string()
                    } else {
                        format!("the `{n}` node")
                    };
                    format!("{p}{}\n", self.unsupported(root.span, what))
                }
                // A node the runtime does not draw, inside a chain's base (`(if t { EmptyState(t) }
                // else { EmptyState() }).style(.compact)`): reported, never emitted unresolved.
                None if let Some((n, span)) = self.undrawn_node(e) => {
                    format!("{p}{}\n", self.unsupported(span, format!("the `{n}` node")))
                }
                // A call that draws (`rows()`, `names(xs)`): a composable call, as it is.
                None if matches!(e.kind, ExprKind::Call(_)) && matches!(self.ty_of(e), Some(Ty::View(_))) => {
                    format!("{p}{}\n", self.expr(e))
                }
                // A view a value holds (`slide.content`): drawn by calling it.
                None if matches!(e.kind, ExprKind::Field(..))
                    && matches!(self.ty_of(e), Some(Ty::View(_))) =>
                {
                    format!("{p}{}()\n", self.expr(e))
                }
                // `header ?? VStack {}`: the view held while there is one, else the other.
                None if let ExprKind::Binary(BinaryOp::Default, held, otherwise) = &e.kind => {
                    let held = self.expr(held);
                    let otherwise = self.view_stmt(otherwise, indent + 2, None);
                    let q = pad(indent + 1);
                    format!(
                        "{p}kotlin.run {{\n{q}val held = {held}\n{q}if (held != null) held() else {{\n{otherwise}{q}}}\n{p}}}\n"
                    )
                }
                None if let ExprKind::Paren(inner) = &e.kind => self.view_stmt(inner, indent, modifier),
                None => format!("{p}{}\n", self.unsupported(e.span, "this expression as a view")),
            },
        }
    }

    /// `Deferred(after: load()) { … } placeholder: { … }`: the content is a static call here, but
    /// the placeholder stays until `load()` has finished (a failure too), run once in a
    /// `LaunchedEffect`. A value with no Kotlin form (a TS promise) is reported, and the content
    /// drawn at once so the file still compiles.
    fn deferred_after(
        &mut self,
        after: &Expr,
        content: &Closure,
        placeholder: Option<&Closure>,
        indent: usize,
        outer: Option<&str>,
    ) -> String {
        let wait = match self.ty_of(after) {
            // A Bloom `async` call: a suspend call, awaited where it stands.
            Some(Ty::Async(_)) => self.expr(after),
            // A platform promise (Concurrency's `Pending<T>`) held in a value: the runtime's `await`.
            Some(Ty::Foreign(text))
                if text.contains("Promise") && !matches!(after.kind, ExprKind::Call(_)) =>
            {
                format!("{}.await()", wrap_postfix(&self.expr(after)))
            }
            _ => {
                let _ = self.unsupported(
                    after.span,
                    "`Deferred(after:)` of a value with no Kotlin form (a TS promise)",
                );
                return self.view_block(&content.body, indent, outer);
            }
        };
        self.fresh += 1;
        let name = format!("settled{}", self.fresh);
        let (p, q, r) = (pad(indent), pad(indent + 1), pad(indent + 2));
        let content = self.view_block(&content.body, indent + 2, outer);
        let placeholder =
            placeholder.map(|c| self.view_block(&c.body, indent + 2, outer)).unwrap_or_default();
        format!(
            "{p}kotlin.run {{\n{q}var {name} by remember {{ mutableStateOf(false) }}\n{q}LaunchedEffect(Unit) {{\n{r}bloomTry {{ {wait} }}\n{r}{name} = true\n{q}}}\n{q}if ({name}) {{\n{content}{q}}} else {{\n{placeholder}{q}}}\n{p}}}\n"
        )
    }

    /// A view expression (a node or view call with its modifiers), drawn at `indent`.
    fn view_expr(&mut self, e: &Expr, indent: usize, outer: Option<&str>) -> Option<String> {
        self.view_expr_with_slots(e, indent, outer, None)
    }

    /// Slots belong to the single PortableComposer call synthesized by lowering.
    /// They cannot leak into a child view or be cleared by a nested composer.
    fn view_expr_with_slots(
        &mut self,
        e: &Expr,
        indent: usize,
        outer: Option<&str>,
        composer_slots: Option<&HashMap<String, String>>,
    ) -> Option<String> {
        if let Some(drawn) = self.content_expr(e, indent, outer) {
            return Some(drawn);
        }
        let chain = unwind(e)?;
        // `Composer($draft)` and `ChatComposer($draft, { onSend: send, onMicPress: dictate })`: the one
        // compiled composer, its options named as the public node names them.
        if matches!(chain.name, "Composer" | "ChatComposer") && !self.decls.views.contains_key(chain.name) {
            return match bloom_lang::portable_composer::native_call_with(e, true) {
                Ok(view) => {
                    let extras = if chain.name == "ChatComposer" {
                        self.chat_composer_extras(chain.call, indent)
                    } else {
                        Vec::new()
                    };
                    let slots = if chain.name == "Composer" {
                        self.composer_pill_slots(chain.call, indent + 1)
                    } else {
                        self.composer_attachments_held(chain.call)
                            .map(|held| HashMap::from([("hasAttachments".into(), held)]))
                            .unwrap_or_default()
                    };
                    if extras.is_empty() {
                        self.view_expr_with_slots(&view, indent, outer, Some(&slots))
                    } else {
                        let bar = self.view_expr_with_slots(&view, indent + 1, outer, Some(&slots));
                        // Suggestions, a banner and the attachments over the bar, as one stack.
                        let p = pad(indent);
                        Some(format!(
                            "{p}ChatComposerStack({}) {{\n{}{p}}}\n",
                            extras.join(", "),
                            bar.unwrap_or_default()
                        ))
                    }
                }
                Err(reason) => Some(self.unsupported(e.span, reason)),
            };
        }
        if chain.name == "BottomBar" && !self.decls.views.contains_key(chain.name) {
            // `BottomBar(tabs)`: one list of tabs (an app's one declaration of its destinations, which a `NavigationStack(tabs:)` takes too) is the
            // bar's list as it is; tabs written one by one are listed.
            let tabs = match chain.call.args.as_slice() {
                [only] if matches!(self.ty_of(&only.value), Some(Ty::List(_))) => self.expr(&only.value),
                args => format!(
                    "listOf({})",
                    args.iter().map(|arg| self.expr(&arg.value)).collect::<Vec<_>>().join(", ")
                ),
            };
            let mut selection = "null".to_string();
            let mut style = "BottomBarStyle.glass".to_string();
            let mut action = String::new();
            let mut modifier = outer.unwrap_or("Modifier").to_string();
            for (name, call) in &chain.mods {
                // `.accessory { MiniPlayer(…) }`: the view above the tabs, as its arguments or its trailing block.
                if *name == "accessory" {
                    action.push_str(&format!(", accessory = {}", self.chrome_views(call, indent)));
                    continue;
                }
                // `.onSearch { open() }`, `.onSearch(open, "Search music")`: search beside the tabs and its name.
                if *name == "onSearch" {
                    let run = match (call.trailing.as_deref(), call.args.first()) {
                        (Some(c), _) => self.closure(c),
                        (None, Some(a)) => self.press_action(&a.value),
                        (None, None) => {
                            return Some(
                                self.unsupported(call.callee.span, "BottomBar.onSearch with no action"),
                            );
                        }
                    };
                    action.push_str(&format!(", onSearch = {run}"));
                    let label = if call.trailing.is_some() { call.args.first() } else { call.args.get(1) };
                    if let Some(label) = label {
                        action.push_str(&format!(", searchLabel = {}", self.expr(&label.value)));
                    }
                    continue;
                }
                let Some(arg) = call.args.first() else {
                    return Some(self.unsupported(call.callee.span, format!("BottomBar.{name}")));
                };
                match *name {
                    "selection" => selection = self.expr(&arg.value),
                    "action" => action.push_str(&format!(", action = {}", self.chrome_views(call, indent))),
                    "style" => style = self.token_or_expr("BottomBar", "style", &arg.value),
                    "testID" | "id" => modifier.push_str(&format!(".bloomTestID({})", self.expr(&arg.value))),
                    other => return Some(self.unsupported(call.callee.span, format!("BottomBar.{other}"))),
                }
            }
            return Some(format!(
                "{}BottomBar({tabs}, {selection}, {style}, {modifier}{action})\n",
                pad(indent)
            ));
        }
        if chain.name == "BottomSheet" && !self.decls.views.contains_key(chain.name) {
            // A BottomSheet describes content for its presenting view's `.sheet`, which reads it there. One a helper builds
            // (`func accountSheet(_ content: View) -> View { BottomSheet { content }.bleed() }`, given to `.sheet` as
            // `{ accountSheet(…) }`) is reached here, inside the sheet the `.sheet` already presents: its content is drawn.
            let mut out = String::new();
            for a in chain.call.args.iter().filter(|a| a.label.is_none()) {
                out.push_str(&self.view_stmt(&a.value, indent, outer));
            }
            if let Some(content) = &chain.call.trailing {
                out.push_str(&self.view_block(&content.body, indent, outer));
            }
            return Some(out);
        }
        for call in &chain.variants {
            self.untyped_variant(call, false);
        }
        // `Deferred { X(…) } placeholder: { … }`: a lazy view is a static call on native (one APK,
        // as Metro inlines `import()`), so the content is drawn at once and the placeholder never.
        if chain.name == "Deferred"
            && let Some(content) = &chain.call.trailing
            && let Some(bloom_lang::backend::CallRes::Deferred) =
                self.file.checked.calls.get(&root_call(e).map_or(e.id, |r| r.id))
        {
            // Its modifiers (a frame, a padding) go on a box around what it draws, the content or the placeholder, as the DOM's
            // wrapper carries them; a modifier a box cannot carry is reported.
            let mut layout = Vec::new();
            for (name, call) in &chain.mods {
                if universal(name) {
                    layout.push(self.layout_modifier("Deferred", name, call));
                } else {
                    let p = pad(indent);
                    let what = format!("`.{name}` on `Deferred`");
                    return Some(format!("{p}{}\n", self.unsupported(call.callee.span, what)));
                }
            }
            in_compose_order(&mut layout);
            let boxed = !layout.is_empty();
            let inner = if boxed { indent + 1 } else { indent };
            let inner_outer = if boxed { None } else { outer };
            let drawn = if let Some(after) =
                chain.call.args.iter().find(|a| a.label.as_ref().is_some_and(|l| l.name == "after"))
            {
                let placeholder = chain.call.args.iter().find_map(|a| match &a.value.kind {
                    ExprKind::Closure(c) if a.label.as_ref().is_some_and(|l| l.name == "placeholder") => {
                        Some(c)
                    }
                    _ => None,
                });
                self.deferred_after(&after.value, content, placeholder, inner, inner_outer)
            } else {
                self.view_block(&content.body, inner, inner_outer)
            };
            if !boxed {
                return Some(drawn);
            }
            let p = pad(indent);
            let modifier = format!("{}{}", outer.unwrap_or("Modifier"), layout.concat());
            return Some(format!(
                "{p}androidx.compose.foundation.layout.Box(modifier = {modifier}, propagateMinConstraints = true) {{\n{drawn}{p}}}\n"
            ));
        }
        // `Embed(children)`: a view handed in (a `View` prop) drawn where it stands, as React draws
        // the element it holds. A React element (a TS value) has no Kotlin view and stays reported.
        if chain.name == "Embed"
            && chain.mods.is_empty()
            && chain.call.trailing.is_none()
            && let [a] = chain.call.args.as_slice()
            && !a.spread
            && a.label.is_none()
            && matches!(self.ty_of(&a.value), Some(Ty::View(_)))
        {
            return Some(self.view_stmt(&a.value, indent, outer));
        }
        // `HoverCard(trigger) { card }`: the runtime's `BloomHoverCard` (`Popover.kt`), the DOM's `hover-card.ts`: the trigger drawn as it
        // is, and the card in a panel against it while `.presented` holds or a mouse rests on the trigger. A touch opens nothing (a tap
        // is the trigger's press), so on a phone the card shows only when the app presents it; its view is composed only then.
        if chain.name == "HoverCard"
            && !self.decls.views.contains_key("HoverCard")
            && !self.is_local_view_fn("HoverCard")
            && let Some(trigger) = chain.call.args.first()
        {
            return Some(self.hover_card(&chain, &trigger.value, outer, indent));
        }
        // `Dialog(content).presented($open)`: Bloom's dialog, which a phone presents from the bottom as the
        // `.sheet` does (`BloomDialog` over `BloomSheet`): its name, padding, width, ceiling and scroll, and
        // whether a press beside it closes it.
        if chain.name == "Dialog"
            && !self.decls.views.contains_key("Dialog")
            && !self.is_local_view_fn("Dialog")
        {
            return Some(self.dialog_node(&chain, indent));
        }
        // `Group { … }`: no view of its own (React's `Fragment`, the DOM's `display: contents`): its views, where it is, as if they were
        // there. What needs no box applies to it as to any view (below, with the group's views drawn in place of a node): its effects
        // (`.task`, `.onAppear`, `.onChange`, BACK), what it presents (a sheet, a dialog), the scopes around its views (a colour, an
        // environment value, haptics) and its identity. They were dropped, and a gate's `.task` never loaded what its screen waited for
        // (Mention's supervision: search, lists and feeds on a skeleton forever). Its screen chrome (`.title`, `.toolbar`) is its screen's,
        // as a stack's is, and its `.testID` each of its views' (SwiftUI's). What needs a box (a padding, a press, a label) has none to go
        // on: reported, so `bloom check` says so; its title's `.headingLevel` too.
        let group = chain.name == "Group"
            && !self.decls.views.contains_key("Group")
            && !self.is_local_view_fn("Group");
        // `.testID` on a group: its views' (SwiftUI's modifiers on a `Group` apply to each of its views).
        let mut each: Option<String> = None;
        let chain = if group {
            let mut mods = Vec::new();
            for (name, call) in chain.mods {
                if group_applies(name) {
                    mods.push((name, call));
                } else if name == "testID"
                    && let [a] = call.args.as_slice()
                {
                    each = Some(format!("Modifier.bloomTestID({})", self.expr(&a.value)));
                // The screen's chrome of a group at a screen's root is the screen's, as a stack's is (`screen_chrome`, below).
                } else if category(name) == "screen" {
                    mods.push((name, call));
                } else if name == "headingLevel" {
                    if !self.island_target {
                        self.unsupported(
                            call.callee.span,
                            format!("`.{name}` (the screen's chrome) outside an island, until the native host (ADR 0004)"),
                        );
                    }
                } else {
                    self.unsupported(
                        call.callee.span,
                        format!("`.{name}` on a `Group`, which has no box of its own (put it on a stack, or on each of its views)"),
                    );
                }
            }
            Chain { mods, ..chain }
        } else {
            chain
        };
        // `v.modifier(X(…))`: `X` wraps `v` (everything before it); what follows applies to `X`.
        if let Some(k) = chain.mods.iter().rposition(|(name, _)| *name == "modifier")
            && let ExprKind::Field(inner, _) = &chain.mods[k].1.callee.kind
            && let Some(arg) = chain.mods[k].1.args.first()
            && let ExprKind::Call(wrap) = &arg.value.kind
            && let ExprKind::Name(wrapper) = &wrap.callee.kind
        {
            let p = pad(indent);
            let mut layout = Vec::new();
            for (name, call) in &chain.mods[k + 1..] {
                if universal(name) {
                    layout.push(self.layout_modifier(wrapper, name, call));
                } else {
                    self.unsupported(call.callee.span, format!("`.{name}` after `.modifier(…)`"));
                }
            }
            in_compose_order(&mut layout);
            let mut args = self.call_args(wrapper, wrap);
            match (outer, layout.is_empty()) {
                (Some(o), _) => args.push(format!("modifier = {o}{}", layout.concat())),
                (None, false) => args.push(format!("modifier = Modifier{}", layout.concat())),
                (None, true) => {}
            }
            let content = self.view_expr(inner, indent + 1, Some("contentModifier")).unwrap_or_default();
            return Some(format!(
                "{p}{}({}) {{ contentModifier ->\n{content}{p}}}\n",
                kw(wrapper),
                args.join(", ")
            ));
        }
        let p = pad(indent);
        // Effects ride on the view: emitted beside it, in the same composable.
        let mut effects = String::new();
        let mut presentations = String::new();
        let mut related = Vec::new();
        // A popover's anchor, declared before the view that records it (`rememberBloomPopoverAnchor()`).
        let mut popover_decls = String::new();
        // A media viewer's pictures (`rememberGallerySources()`): the view is drawn in their scope, so the viewer flies from them.
        let mut gallery_scopes: Vec<String> = Vec::new();
        let mut glass_source = None;
        // `box.overlay(view, .top)`: views drawn over the node at an alignment, sized by it and taking no room (`BloomOverlay`), as a
        // view value's are. Without it a node's overlay was reported, and a box outlined by its progress (FileUpload) drew none.
        let mut overlays: Vec<(&str, &Call)> = Vec::new();
        let mut identity: Option<String> = None;
        let mut node_mods: Vec<(&str, &Call)> = Vec::new();
        let mut screen_mods: Vec<(&str, &Call)> = Vec::new();
        // `.toastHost()`: the view hosts the toasts raised while it is in front (`BloomToastHost`, `Toast.kt`).
        let mut toast_host = false;
        // `.colorPreset(…)`, `.seed(…)` and `.colorScope(…)`: the colour recipe and scheme the view
        // and what is inside it are drawn in (`ColorScope`), as one scope.
        let mut theme: Vec<String> = Vec::new();
        let mut haptics: Option<String> = None;
        // `.environment(\.k, v)`: the app's `EnvironmentKey`s this view provides to what it holds.
        let mut env_provides: Vec<String> = Vec::new();
        // `.font`, `.weight`, `.leading` and `.tracking` on a view that draws no text of its own (a stack, a view of the app): what
        // the texts inside it take where they name none (`BloomTextTraits`), as the DOM's inherited font.
        let mut text_traits: Vec<(&str, &Call)> = Vec::new();
        let mut layout: Vec<String> = Vec::new();
        // `.onLongPress { }`: one gesture with the view's `.onPress` (a hold runs it and not the
        // tap), or, with none, a hold alone. A press of
        // these, of a TrustBadge (which it makes a button), of a menu's `Item` (its row) and of a
        // grouped section's row (its chevron and pressed paint are the row's) is the node's own
        // `onPress`. A list row's press is its own (its pressed presence), not the view's.
        let pressable = !matches!(
            chain.name,
            "Button"
                // A chip's press and hold are its Button's (`Display.kt`): the Button takes every tap on the pill.
                | "Chip"
                | "FAB"
                | "Action"
                | "TrustBadge"
                | "Item"
                | "GroupedSectionItem"
                | "BreadcrumbItem"
                | "CommandItem"
                | "TableRow"
        ) && !(chain.name == "Row" && !self.decls.views.contains_key("Row"))
            && !(chain.name == "ListItem" && !self.decls.views.contains_key("ListItem"));
        let long_press =
            chain.mods.iter().find(|(name, _)| *name == "onLongPress").filter(|_| pressable).map(
                |(_, call)| match call.trailing.as_deref() {
                    Some(c) => self.closure(c),
                    None => call.args.first().map(|a| self.expr(&a.value)).unwrap_or_default(),
                },
            );
        // `.onDoubleTap { }`: a second tap within the platform's double-tap window, one gesture
        // with the view's `.onPress` (whose tap then waits out that window, as React Native's
        // deferred single tap does), or a double tap alone.
        let double_tap =
            chain.mods.iter().find(|(name, _)| *name == "onDoubleTap").filter(|_| pressable).map(
                |(_, call)| match call.trailing.as_deref() {
                    Some(c) => self.closure(c),
                    None => call.args.first().map(|a| self.expr(&a.value)).unwrap_or_default(),
                },
            );
        // `.onDoubleTap { point in … }`: the runtime's `onDoubleTapAt`, given where the second tap was (dp, from the view's top
        // leading corner), as `(x: Double, y: Double)`.
        let double_tap_at = chain.mods.iter().any(|(name, call)| {
            *name == "onDoubleTap"
                && (call.trailing.as_deref().is_some_and(|c| c.params.len() == 1)
                    || call.args.first().is_some_and(|a| {
                        matches!(&a.value.kind, ExprKind::Closure(c) if c.params.len() == 1)
                            || matches!(self.ty_of(&a.value), Some(Ty::Fn(f)) if f.params.len() == 1)
                    }))
        });
        let double_tap_name = if double_tap_at { "onDoubleTapAt" } else { "onDoubleTap" };
        let has_press = chain.mods.iter().any(|(name, _)| *name == "onPress");
        // `.pressFade(…)`: the view's own press at that opacity while pressed (React Native's
        // TouchableOpacity; its `activeOpacity`, 0.2, without one).
        let press_fade = chain.mods.iter().find(|(name, _)| *name == "pressFade").map(|(_, call)| {
            call.args.first().and_then(|a| self.opacity_value(&a.value)).unwrap_or_else(|| "0.2".into())
        });
        // `.interactionStates(true)`: the press draws the state layer (a row's, `docs/interaction-states.mdx`); none written is no
        // layer (the runtime's `states = false`), as a view with only `.onPress` is a picture, a count or a mark, not a row.
        // A tab (`.role(.tab)`) takes none even if it asks: its selection is its state.
        let tab = chain.mods.iter().any(|(name, call)| {
            *name == "role"
                && matches!(call.args.first().map(|a| &a.value.kind), Some(ExprKind::ImplicitMember(m)) if m.name == "tab")
        });
        let states = if tab {
            Some("false".to_string())
        } else {
            chain.mods.iter().find(|(name, _)| *name == "interactionStates").map(|(_, call)| {
                call.args.first().map(|a| self.expr(&a.value)).unwrap_or_else(|| "true".into())
            })
        };
        // `.onBack(action)`: the platform's BACK (the button, the gesture) runs `action` while it is
        // set; `none` leaves BACK to what is under it: an outer view's `.onBack`, the navigation
        // host's Back, then the activity (it leaves the app). The runtime's `OnBack` goes before
        // the view, so a view's handler registers before its content's and the innermost wins
        // (Compose's back dispatcher runs the handler registered last). On the island target the
        // host's screen (React Native's) handles BACK, as it draws the rest of the screen's chrome.
        let mut on_back = String::new();
        if !self.island_target && !node_owns(chain.name, "onBack") {
            // Two on one view: the first (the innermost) registers last, so it wins.
            for (_, call) in chain.mods.iter().filter(|(name, _)| *name == "onBack").rev() {
                let action = match call.trailing.as_deref() {
                    Some(c) => self.closure(c),
                    None => call.args.first().map_or_else(|| "null".into(), |a| self.press_action(&a.value)),
                };
                let _ = writeln!(on_back, "{p}OnBack({action})");
            }
        }
        // `.borderStyle(.dashed)`: the view's border's line (React Native's `borderStyle`), drawn
        // by its `.border`.
        let mut border_style: Option<String> = None;
        // `.rotation(…).anchor(.top)` (`.rotationEffect(_:anchor:)`), `.scale(…).anchor(.bottomTrailing)` (`.scaleEffect(_:anchor:)`), and a
        // timing's or a track's scale and turn: each is about the anchor (the DOM's `transform-origin`).
        let rotates = chain.mods.iter().any(|(name, _)| matches!(*name, "rotation" | "scale" | "keyframes"));
        let anchor = chain
            .mods
            .iter()
            .rev()
            .find(|(name, _)| *name == "anchor")
            .filter(|_| rotates)
            .and_then(|(_, call)| call.args.first())
            .and_then(|a| {
                self.file.checked.swift_tokens.get(&a.value.id).cloned().or(match &a.value.kind {
                    ExprKind::ImplicitMember(m) => Some(m.name.clone()),
                    ExprKind::Str { parts, .. } => match parts.as_slice() {
                        [StrPart::Text(t)] => Some(t.clone()),
                        _ => None,
                    },
                    _ => None,
                })
            })
            .map(|t| format!("Anchor.{}", token_name(&t)));
        // This chain's own, restored after it (a view drawn inside it sets its own, and a path
        // that reaches `layout_modifier` with no chain of its own reads none).
        let outer_anchor = std::mem::replace(&mut self.rotation_anchor, anchor);
        // `.hint(…)`: what the view's press does, said by a screen reader (React Native's
        // `accessibilityHint`), as the press's click label; a view with no press has none to say.
        let hint = chain
            .mods
            .iter()
            .find(|(name, _)| *name == "hint")
            .and_then(|(_, call)| call.args.first())
            .map(|a| self.expr(&a.value));
        // `.hidden()`, and what a `.when(…)` variant's `v.hidden()` makes of it: one expression, the last
        // variant that holds deciding (a variant overrides the chain before it).
        let mut hidden_chain: Option<String> = None;
        // The states this chain's variants read (`.when(.hovered)`) and its node's own modifiers in them, its own: a view
        // drawn inside it has its own.
        let outer_states = std::mem::take(&mut self.view_states);
        let outer_node_variants = std::mem::take(&mut self.node_variants);
        let motion = self.motion_modifier(&chain.mods);
        // A variant's background over the view's own (`.background(a).when(.hovered) { v in v.background(b) }`).
        let base_paint = chain.mods.iter().any(|(name, _)| *name == "background");
        let mut variant_paints: Vec<String> = Vec::new();
        for (name, call) in &chain.mods {
            match *name {
                // A view's tracks, timing and opacity: one motion, where the last of them is written.
                "keyframes" | "animation" | "opacity" if let Some((at, motion)) = &motion => {
                    if std::ptr::eq(*call, *at) {
                        layout.push(motion.clone());
                    }
                }
                // Under a timing, the offset is the motion's too: it transitions as the opacity does.
                "offset" if motion.is_some() && chain.mods.iter().any(|(n, _)| *n == "animation") => {}
                // So are its scale and its corners (one radius): they move on the timing in the motion's layer (`motion_modifier`).
                "scale" if motion.is_some() && chain.mods.iter().any(|(n, _)| *n == "animation") => {}
                "corner"
                    if call.args.len() == 1
                        && motion.is_some()
                        && chain.mods.iter().any(|(n, _)| *n == "animation") => {}
                // The view a matched sheet unfolds: the DOM grows it alone from the control's; Android's sheet unfolds whole for now.
                "matchedGeometry" => {}
                // `.sharedElement(id)`: the same view on two screens of a stack moves between them (`SharedElements.kt`), from the
                // corner of the one it leaves to its own (the chain's `.corner`, else square).
                "sharedElement" => {
                    if let [id] = call.args.as_slice() {
                        let id = self.expr(&id.value);
                        let corner = chain
                            .mods
                            .iter()
                            .find(|(n, c)| *n == "corner" && c.args.len() == 1)
                            .map(|(_, c)| self.token_or_expr(chain.name, "corner", &c.args[0].value));
                        layout.push(match corner {
                            Some(corner) => format!(".bloomSharedElement({id}, {corner})"),
                            None => format!(".bloomSharedElement({id})"),
                        });
                    } else {
                        self.unsupported(call.callee.span, "sharedElement needs an ID");
                    }
                }
                "glassID" => {
                    if let [id, namespace] = call.args.as_slice() {
                        glass_source = Some((self.expr(&id.value), self.expr(&namespace.value)));
                    } else {
                        self.unsupported(call.callee.span, "glassID needs an ID and a namespace");
                    }
                }
                // `.badge(Badge(…))`: a badge on a corner of the view (`BloomBadged`), beside the overlays in the chain's order.
                "overlay" | "badge"
                    if !node_owns(chain.name, name)
                        && matches!(
                            call.args.first().and_then(|a| self.ty_of(&a.value)),
                            Some(Ty::View(_))
                        ) =>
                {
                    overlays.push((name, call))
                }
                "sheet" => self.collect_sheet(call, indent, &mut presentations, &mut related),
                "dialog" => presentations.push_str(&self.dialog_presentation(call, indent)),
                "fullScreenCover" => {
                    let (decl, cover, scope) = self.cover_presentation(call, indent);
                    popover_decls.push_str(&decl);
                    presentations.push_str(&cover);
                    gallery_scopes.extend(scope);
                }
                // `.popover($open, Popover { … })`: the view records where it is, the popover is drawn after it against that.
                "popover" => {
                    let (decl, anchor, popover) = self.popover_presentation(call, indent);
                    popover_decls.push_str(&decl);
                    layout.push(anchor);
                    presentations.push_str(&popover);
                }
                "borderStyle"
                    if let [a] = call.args.as_slice()
                        && let ExprKind::ImplicitMember(m) = &a.value.kind =>
                {
                    border_style = (m.name != "solid").then(|| format!("BorderStyle.{}", m.name));
                }
                // A `BorderStyle` value (the runtime's own enum).
                "borderStyle" if let [a] = call.args.as_slice() => {
                    border_style = Some(self.expr(&a.value));
                }
                // Read with the view's `.onPress` (above); with no press it has nothing to fade.
                "pressFade" if pressable => {}
                // Read with the view's `.onPress` (above); a node that owns its press draws its own states.
                "interactionStates" => {}
                // A media card's hover is the web's (a mouse's, `docs/interaction-states.mdx`): Android draws none.
                "mediaCardHover" => {}
                // Read by the drag it is beside (`gesture_modifier`); alone it changes nothing.
                "mouseDrags" | "dragFromScrollTop" => {}
                // `.hitSlop(.md)`, `.hitSlop(.top, 12)`: Compose widens every press to 48 dp around its view
                // (the minimum touch target, centred, which moves no layout), which is what a slop of the
                // control scale asks for (a 24 dp control and the `lg` slop, 12 each side, are 48). A press
                // reaches no further without moving layout: Compose reads `touchBoundsExpansion` for a
                // stylus only, so a view that needs more is padded (`docs/bloom-language-modifiers.mdx`).
                "hitSlop" => {}
                // `.role(.button)`: what a screen reader calls the view.
                "role"
                    if let [a] = call.args.as_slice()
                        && let ExprKind::ImplicitMember(m) = &a.value.kind =>
                {
                    layout.push(format!(".bloomRole(AccessibilityRole.{})", m.name));
                }
                // `.role(pressable ? .button : .none)`: the role chosen by a condition, each branch a role.
                "role"
                    if let [a] = call.args.as_slice()
                        && let ExprKind::Ternary(cond, yes, no) = &a.value.kind
                        && let ExprKind::ImplicitMember(yes) = &yes.kind
                        && let ExprKind::ImplicitMember(no) = &no.kind =>
                {
                    let cond = self.expr(cond);
                    layout.push(format!(
                        ".bloomRole(if ({cond}) AccessibilityRole.{} else AccessibilityRole.{})",
                        yes.name, no.name
                    ));
                }
                // A `Role` value: the runtime's role of the token it holds.
                "role" if let [a] = call.args.as_slice() => {
                    let token = self.token_string("role", &a.value);
                    layout.push(format!(
                        ".bloomRole(AccessibilityRole.entries.firstOrNull {{ it.name == {token} }} ?: AccessibilityRole.none)"
                    ));
                }
                // `.headingLevel(2)` on a view (a top toolbar's and a screen's is its title's): a heading for TalkBack and nothing drawn,
                // as the web's `role="heading"`. Compose has no level: `semantics { heading() }`.
                "headingLevel" if !matches!(chain.name, "TopToolbar" | "Group") => {
                    layout.push(".bloomRole(AccessibilityRole.header)".to_string());
                }
                // Read with the chain's `.rotation`, `.scale` or `.keyframes` above.
                "anchor" if rotates => {}
                // Under a timing, the turn in depth is the motion's: it transitions as the opacity does (`motion_modifier`).
                "rotation3DEffect"
                    if motion.is_some() && chain.mods.iter().any(|(n, _)| *n == "animation") => {}
                "accessibilityHidden" if call.args.len() <= 1 => {
                    let hidden =
                        call.args.first().map_or_else(|| "true".to_string(), |a| self.expr(&a.value));
                    layout.push(format!(".bloomAccessibilityHidden({hidden})"));
                }
                "onLongPress" if pressable => {
                    if !has_press && let Some(action) = &long_press {
                        layout.push(format!(".bloomOnLongPress({action})"));
                    }
                }
                "onDoubleTap" if pressable => {
                    if !has_press && let Some(action) = &double_tap {
                        let at = if double_tap_at { "At" } else { "" };
                        layout.push(format!(".bloomOnDoubleTap{at}({action})"));
                    }
                }
                // `.glyphBadge(badge, selected)`: a destination's mark on a glyph, the bottom bar's own (`Chrome.kt`'s `destinationMark`).
                "glyphBadge" if !node_owns(chain.name, name) => {
                    if let Some(a) = call.args.first() {
                        let badge = self.expr(&a.value);
                        match call.args.get(1) {
                            Some(selected) => {
                                let selected = self.expr(&selected.value);
                                layout.push(format!(".bloomGlyphBadge({badge}, {selected})"));
                            }
                            None => layout.push(format!(".bloomGlyphBadge({badge})")),
                        }
                    }
                }
                // `.help("…")`: the view's tooltip, shown by a hold, and its spoken description (`Help.kt`).
                "help" if !node_owns(chain.name, name) => {
                    if let Some(a) = call.args.first() {
                        layout.push(format!(".bloomHelp({})", self.expr(&a.value)));
                    }
                }
                // `.onVisible { visible in … }`, `.onVisible(0.6) { … }`: whether the view is on screen past that share of it
                // (`bloomOnVisible`, half without one).
                "onVisible" if !node_owns(chain.name, name) => {
                    let action = match call.trailing.as_deref() {
                        Some(c) => Some(self.closure(c)),
                        None => call.args.last().map(|a| self.expr(&a.value)),
                    };
                    let threshold = (call.trailing.is_some() || call.args.len() == 2)
                        .then(|| call.args.first())
                        .flatten()
                        .map(|a| match &a.value.kind {
                            ExprKind::Int(n) => format!("{n}.0"),
                            _ if matches!(self.ty_of(&a.value), Some(Ty::Int)) => {
                                format!("({}).toDouble()", self.expr(&a.value))
                            }
                            _ => self.expr(&a.value),
                        });
                    if let Some(action) = action {
                        layout.push(match threshold {
                            Some(t) => format!(".bloomOnVisible({t}, {action})"),
                            None => format!(".bloomOnVisible(action = {action})"),
                        });
                    }
                }
                // One gesture per family (`LayerGestures.kt`), at the position of its first callback in the chain.
                "drag" | "onDragEnded" | "onPinchBegan" | "pinch" | "onPinchEnded"
                    if !node_owns(chain.name, name) =>
                {
                    let pinch = matches!(*name, "onPinchBegan" | "pinch" | "onPinchEnded");
                    let (moving, ended) =
                        if pinch { ("pinch", "onPinchEnded") } else { ("drag", "onDragEnded") };
                    let first = chain
                        .mods
                        .iter()
                        .find(|(n, _)| *n == moving || *n == ended || (pinch && *n == "onPinchBegan"));
                    if first.is_some_and(|(_, c)| std::ptr::eq(*c, *call)) {
                        layout.push(self.gesture_modifier(&chain.mods, pinch, moving, ended));
                    }
                }
                // `.keyboardShortcut("k", .command, .textFields)`: a key of a physical keyboard that presses the view (the runtime's
                // `BloomShortcut`, beside the view: it registers while the view is drawn and lets go with it). The press is the view's
                // `.onPress`, or a button's own action.
                "keyboardShortcut" => {
                    let mut flags: Vec<String> = call
                        .args
                        .iter()
                        .skip(1)
                        .filter_map(|a| match &a.value.kind {
                            ExprKind::ImplicitMember(m) => Some(m.name.clone()),
                            ExprKind::Str { parts, .. } => match parts.as_slice() {
                                [StrPart::Text(t)] => Some(t.clone()),
                                _ => None,
                            },
                            _ => None,
                        })
                        .collect();
                    let mut key = call.args.first().map(|a| self.expr(&a.value));
                    // A chord written in the key's text (`"Shift+Enter"`, `"Mod+K"`, the DOM's `chord.ts`): its modifiers are the
                    // shortcut's flags and its last part the key (`Mod` is `.command`, Ctrl or Meta on Android). A sequence of keys
                    // (`"g h"`) is not drawn on Android.
                    let text = call.args.first().and_then(|a| match &a.value.kind {
                        ExprKind::Str { parts, .. } => match parts.as_slice() {
                            [StrPart::Text(t)] => Some(t.clone()),
                            _ => None,
                        },
                        _ => None,
                    });
                    if let Some(text) = text {
                        if text.trim().contains(char::is_whitespace) {
                            self.unsupported(
                                call.callee.span,
                                "`.keyboardShortcut` with a key sequence written in its text",
                            );
                            continue;
                        }
                        if let Some((mods, last)) = chord_parts(&text) {
                            let mut unknown = None;
                            for m in mods {
                                match chord_flag(&m) {
                                    Some(flag) => flags.push(flag.to_string()),
                                    None => unknown = Some(m),
                                }
                            }
                            if let Some(m) = unknown {
                                self.unsupported(
                                    call.callee.span,
                                    format!("`.keyboardShortcut`'s modifier `{m}`"),
                                );
                                continue;
                            }
                            key = Some(format!("{last:?}"));
                        }
                    }
                    // `.scoped`: the shortcut fires only while the focus is inside the view (a find bar's Enter), the view's own
                    // `bloomScopedShortcut`, which reads where the focus is.
                    let scoped = flags.iter().any(|f| f == "scoped");
                    // A closure runs in place of the press; without one the view's own press runs.
                    let press = call
                        .trailing
                        .as_deref()
                        .map(|cl| self.closure(cl))
                        .or_else(|| {
                            chain.mods.iter().find(|(n, _)| *n == "onPress").map(|(_, c)| {
                                match c.trailing.as_deref() {
                                    Some(cl) => self.closure(cl),
                                    None => c
                                        .args
                                        .first()
                                        .map(|a| self.press_action(&a.value))
                                        .unwrap_or_default(),
                                }
                            })
                        })
                        .or_else(|| {
                            matches!(chain.name, "Button" | "FAB" | "Action" | "Item")
                                .then(|| chain.call.trailing.as_deref().map(|cl| self.closure(cl)))
                                .flatten()
                        });
                    match (key, press) {
                        (Some(key), Some(action)) => {
                            let on = |flag: &str| flags.iter().any(|f| f == flag);
                            // `.disabled(cond)` on the view: while it holds the key is no shortcut of it.
                            let enabled = chain
                                .mods
                                .iter()
                                .find(|(n, _)| *n == "disabled")
                                .map(|(_, c)| match c.args.first() {
                                    Some(a) => format!("!({})", self.expr(&a.value)),
                                    None => "false".to_string(),
                                })
                                .unwrap_or_else(|| "true".to_string());
                            if scoped {
                                layout.push(format!(
                                    ".bloomScopedShortcut({key}, command = {}, control = {}, option = {}, shift = {}, textFields = {}, enabled = {enabled}, action = {})",
                                    on("command"),
                                    on("control"),
                                    on("option"),
                                    on("shift"),
                                    on("textFields"),
                                    lambda_value(action),
                                ));
                            } else {
                                let _ = writeln!(
                                    effects,
                                    "{p}BloomShortcut({key}, command = {}, control = {}, option = {}, shift = {}, global = {}, textFields = {}, enabled = {enabled}, action = {})",
                                    on("command"),
                                    on("control"),
                                    on("option"),
                                    on("shift"),
                                    on("global"),
                                    on("textFields"),
                                    lambda_value(action),
                                );
                            }
                        }
                        _ => {
                            self.unsupported(
                                call.callee.span,
                                "`.keyboardShortcut` on a view with no press to run",
                            );
                        }
                    }
                }
                // `.documentTitle(title)`: the activity's title while the view is composed (the runtime's `BloomDocumentTitle`, beside the view). The
                // rest of the document's head (`.documentMeta`, `.documentLink`, `.documentLanguage`, `.documentStructuredData`) is the web's:
                // Android has no document, so they draw nothing.
                "documentTitle" => {
                    if let Some(title) = call.args.first() {
                        // The title read in a scope of its own (`BloomDocumentTitle { … }`): a state it reads recomposes the title, not the view.
                        let _ = writeln!(effects, "{p}BloomDocumentTitle {{ {} }}", self.expr(&title.value));
                    }
                }
                "documentMeta" | "documentLink" | "documentLanguage" | "documentStructuredData" => {}
                // An item's way in and out of its list: the `for` around it draws it (`BloomItems`, `ItemPresence.kt`).
                "transition" if self.in_item_transition => {}
                // A colour's palette solved where it was saved: Android solves a recipe on the device, in its first frame.
                "colorPalette" => {}
                "task" | "onAppear" => {
                    let body = call.trailing.as_deref().map(|c| c.body.clone()).unwrap_or_default();
                    // `.task(id: v)`: the effect restarts (the old one cancelled) when `v` changes. `v` is read in the runtime's
                    // `BloomTask`, a scope of its own: a state it reads (a pager's page in front) recomposes the effect, not the view.
                    let key = call
                        .args
                        .iter()
                        .find(|a| a.label.as_ref().is_some_and(|l| l.name == "id"))
                        .map(|a| self.expr(&a.value));
                    // A `return` in it (`if isCancelled(error) { return }`) leaves the effect's
                    // lambda, not the composable around it: `return@LaunchedEffect` (`return@BloomTask`).
                    // `.onAppear` is an effect (the runtime's `BloomEffect`, whose throw goes to the `ErrorBoundary` around the view, as
                    // the DOM's effect's does); a `.task`'s throw is the task's, logged (`bloomCatching`).
                    let appear = *name == "onAppear" && key.is_none();
                    let label = if key.is_some() {
                        "BloomTask"
                    } else if appear {
                        "BloomEffect"
                    } else {
                        "LaunchedEffect"
                    };
                    let saved = self.return_label.replace(label.into());
                    let inner = self.block(&body, indent + 1, Mode::Unit);
                    self.return_label = saved;
                    let _ = match key {
                        Some(key) => {
                            write!(
                                effects,
                                "{p}BloomTask({{ {key} }}) {{ bloomCatching {{\n{inner}{p}}} }}\n"
                            )
                        }
                        None if appear => write!(effects, "{p}BloomEffect(Unit) {{\n{inner}{p}}}\n"),
                        None => {
                            write!(effects, "{p}LaunchedEffect(Unit) {{ bloomCatching {{\n{inner}{p}}} }}\n")
                        }
                    };
                }
                "onChange" => {
                    let of = call.args.first().map(|a| self.expr(&a.value)).unwrap_or_default();
                    let closure = call.trailing.as_deref();
                    let names: Vec<String> = closure
                        .map(|c| c.params.iter().map(|p| kw(&p.name.name)).collect())
                        .unwrap_or_default();
                    let names = if names.len() == 2 { names.join(", ") } else { "_, _".into() };
                    let body = closure.map(|c| c.body.clone()).unwrap_or_default();
                    // A `return` in it leaves the handler's lambda: `return@OnChange`.
                    let saved = self.return_label.replace("OnChange".into());
                    let inner = self.block(&body, indent + 1, Mode::Unit);
                    self.return_label = saved;
                    let _ = write!(effects, "{p}OnChange({of}) {{ {names} ->\n{inner}{p}}}\n");
                }
                // Buttons own their explicit style. A group or app view instead sets
                // the default for controls throughout that subtree.
                "buttonStyle"
                    if chain.name != "Button"
                        && chain.name != "FollowButton"
                        && let [a] = call.args.as_slice() =>
                {
                    let style = self.token_or_expr("Button", "buttonStyle", &a.value);
                    env_provides.push(format!("LocalBloomButtonStyle provides {style}"));
                }
                "animatesColors" => {
                    let on = call.args.first().map_or_else(|| "true".into(), |a| self.expr(&a.value));
                    if !chain.mods.iter().any(|(n, _)| *n == "background") {
                        self.unsupported(call.callee.span, "animated colors without a background");
                    }
                    for m in &mut layout {
                        if let Some(color) =
                            m.strip_prefix(".bloomBackground(").and_then(|v| v.strip_suffix(')'))
                        {
                            *m = format!(".bloomBackground(bloomAnimatedColor({color}, {on}))");
                        }
                    }
                }
                // `.sticky(.top)`: held at its scroll's edge on the web (CSS `position: sticky`). React
                // Native has no sticky position and draws the view in place (the language's
                // `sticky`), and so does Compose; a scroll's own sticky rows are `.stickyIndices()`.
                "sticky" => {}
                // `.panelGap(g)`: the room the web's pinned panel frames keep inside it (`--bl-panel-gap`); Android's shell draws
                // its own panes' room (`AiChatShell`'s `paneGap`).
                "panelGap" => {}
                // A request for room in the web shell. A single-panel host already gives the screen its whole width.
                "expandedPanel" => {}
                // What a screen reader says for the view and a UI test finds it by (React Native's
                // `accessibilityLabel` and `testID`).
                // A node whose runtime takes its own `label` (`EmptyState`'s) keeps it as its argument.
                // A labelled view that is pressed or has a role is read once, as one element (React
                // Native's accessible view), its children's texts merged into it.
                "label" | "testID"
                    if !owns_label(chain.name, name)
                        && !(*name == "label"
                            && chain.name == "Button"
                            && chain
                                .call
                                .args
                                .first()
                                .is_none_or(|a| matches!(self.ty_of(&a.value), Some(Ty::View(_)))))
                        && !node_owns(chain.name, name)
                        && let [a] = call.args.as_slice() =>
                {
                    let value = self.expr(&a.value);
                    let group = *name == "label"
                        && (has_press || chain.mods.iter().any(|(m, _)| *m == "role"))
                        && pressable;
                    let group = if group { ", group = true" } else { "" };
                    layout.push(format!(".bloom{}({value}{group})", upper_first(name)));
                }
                // Read with the view's `.onPress` (above); a node that takes its own press (`Button`)
                // and a view with none say nothing more.
                "hint" => {}
                // `.accessibilityAction("Refresh") { … }`: every one of the chain, in its order, as ONE list of custom
                // actions where the first is written (a second `customActions` on the node would replace the first).
                "accessibilityAction" => {
                    let first = chain.mods.iter().find(|(n, _)| *n == "accessibilityAction").map(|(_, c)| *c);
                    if first.is_some_and(|c| std::ptr::eq(c, *call)) {
                        let actions: Vec<String> = chain
                            .mods
                            .iter()
                            .filter(|(n, _)| *n == "accessibilityAction")
                            .filter_map(|(_, c)| {
                                let name = self.expr(&c.args.first()?.value);
                                let action = match c.trailing.as_deref() {
                                    Some(closure) => self.closure(closure),
                                    None => self.expr(&c.args.get(1)?.value),
                                };
                                Some(format!("({name}) to {action}"))
                            })
                            .collect();
                        if !actions.is_empty() {
                            layout.push(format!(".bloomAccessibilityActions({})", actions.join(", ")));
                        }
                    }
                }
                // `.liveRegion(.polite)`: a screen reader announces the view's changes; `.none`
                // announces nothing, React Native's default.
                "liveRegion"
                    if let [a] = call.args.as_slice()
                        && let ExprKind::ImplicitMember(m) = &a.value.kind =>
                {
                    match m.name.as_str() {
                        "polite" => layout.push(".bloomLiveRegion()".into()),
                        "assertive" => layout.push(".bloomLiveRegion(assertive = true)".into()),
                        _ => {}
                    }
                }
                // `.underlay(view)` is a screen's layer (a paint modifier of the spec): the native host's `ScreenChrome` draws it.
                "underlay" if self.island.is_none() && !node_owns(chain.name, "underlay") => {
                    screen_mods.push((name, call));
                }
                // `.toastHost()`: around the view and its screen chrome, whose bottom toolbar claims its room to it. In an island the
                // host app's toaster draws the toasts.
                "toastHost" => toast_host = self.island.is_none(),
                // `.tabBarStyle(.bare)` on a `NavigationStack`: its own option (the style of its tab bar).
                "tabBarStyle" if chain.name == "NavigationStack" => node_mods.push((name, call)),
                "font" | "weight" | "leading" | "tracking" if !self.draws_text_trait(chain.name, name) => {
                    text_traits.push((name, call))
                }
                "hidden" if !node_owns(chain.name, "hidden") => {
                    hidden_chain =
                        Some(call.args.first().map_or_else(|| "true".to_string(), |a| self.expr(&a.value)));
                }
                "basis" if zero_basis_grows(call, &chain.mods) => {}
                n if universal(n) && !node_owns(chain.name, n) => {
                    layout.push(self.layout_modifier(chain.name, n, call))
                }
                // `.when(on) { v in v.padding(4) }`: the variant's layout while `on` holds (its paint
                // is reported; a platform's variant is settled by `unwind`).
                "when" => {
                    if let Some(m) = self.bool_variant(
                        chain.name,
                        call,
                        &mut hidden_chain,
                        base_paint.then_some(&mut variant_paints),
                    ) {
                        layout.push(m);
                    }
                }
                // `.cursor(.pointer)`: the web's pointer shape. React Native draws none on Android,
                // so neither does Compose: nothing to pass, on any view.
                "cursor" => {}
                // `.id(v)`: the view's identity, Compose's `key(v) { … }` (a new `v` is a new view).
                "id" if call.args.len() == 1 => identity = Some(self.expr(&call.args[0].value)),
                // ADR 0004 (the fully native host): the screen's chrome (`.title`, `.topToolbar(false)`,
                // `.toolbar`) becomes a native title, top toolbar and toolbar there. On the island target
                // the host's screen (React Native's) draws it, so an island's view ignores it; on any
                // other target it is reported until that host exists.
                // (A node that gives one its own meaning keeps it: `GroupedSection`'s `title`.)
                // The colour recipe and the scheme: the view is drawn in a `ColorScope` of its own.
                // A preset, a seed or a scheme that is not a literal (the person's accent, read from the
                // app's storage) is the value the app computes.
                // `.haptics(false)`: the device does not vibrate for what is inside (an environment value).
                "haptics" if let [a] = call.args.as_slice() => {
                    haptics = Some(self.expr(&a.value));
                }
                // `.rootToolbarLeading { view }`: what leads the top toolbar of every root screen within (a shell's menu button), Compose's
                // `LocalRootToolbarLeading` (`Chrome.kt`); `none` takes it away within.
                "rootToolbarLeading" => {
                    let value = match (call.args.first(), &call.trailing) {
                        (Some(a), _) => self.root_leading_value(&a.value),
                        (None, Some(trailing)) => self.view_closure(trailing, 1),
                        (None, None) => "null".to_string(),
                    };
                    env_provides.push(format!("LocalRootToolbarLeading provides {value}"));
                }
                // `.rootToolbarTrailing { view }`: what ends the top toolbar of every screen within, after its own actions (an app's notification
                // bell), Compose's `LocalRootToolbarTrailing` (`Chrome.kt`); `none` takes it away within.
                "rootToolbarTrailing" => {
                    let value = match (call.args.first(), &call.trailing) {
                        (Some(a), _) => self.root_leading_value(&a.value),
                        (None, Some(trailing)) => self.view_closure(trailing, 1),
                        (None, None) => "null".to_string(),
                    };
                    env_provides.push(format!("LocalRootToolbarTrailing provides {value}"));
                }
                // `.replacesRootToolbarLeading(active) { view }`: while `active`, the view in place of the shell's control within; once false, the
                // control around (`LocalRootToolbarLeading.current`, read where the value is provided: the shell's) is there again.
                "replacesRootToolbarLeading" => {
                    let Some(active) = call.args.first() else { continue };
                    let content = match (call.args.get(1), &call.trailing) {
                        (Some(a), _) => self.root_leading_value(&a.value),
                        (None, Some(trailing)) => self.view_closure(trailing, 1),
                        (None, None) => continue,
                    };
                    let active = self.expr(&active.value);
                    env_provides.push(format!(
                        "LocalRootToolbarLeading provides (if ({active}) ({content}) else LocalRootToolbarLeading.current)"
                    ));
                }
                // A container sets the size of its controls, including controls a child view builds.
                // A leaf's own size still belongs to that control.
                "controlSize"
                    if let [a] = call.args.as_slice()
                        && (matches!(
                            chain.name,
                            "HStack" | "VStack" | "ZStack" | "Group" | "ButtonGroup"
                        ) || self.decls.views.contains_key(chain.name)) =>
                {
                    let size = self.token_or_expr(chain.name, "controlSize", &a.value);
                    env_provides.push(format!("LocalBloomControlSize provides {size}"));
                }
                // `.environment(\.k, v)` or `.environment(k, v)` (an app's `EnvironmentKey`): `v` is what
                // `@Environment(\.k)` reads inside, Compose's `CompositionLocalProvider(k.local provides v)`.
                "environment" if let [k, v] = call.args.as_slice() => {
                    let key = match &k.value.kind {
                        ExprKind::KeyPath { root: None, path, .. } if path.len() == 1 => {
                            Some(path[0].name.clone())
                        }
                        ExprKind::Name(n) => Some(n.clone()),
                        _ => None,
                    };
                    match key
                        .and_then(|k| self.environment_package(&k).map(|package| (package.to_owned(), k)))
                    {
                        Some((package, k)) => {
                            // CompositionLocal.provides is infix in Kotlin. Comparisons,
                            // boolean expressions and ?: must stay in the right operand.
                            let value = infix_operand(&v.value, self.expr(&v.value));
                            env_provides.push(format!("{package}.{}.local provides {value}", kw(&k)));
                        }
                        None => {
                            self.unsupported(
                                k.value.span,
                                "an environment key that is not the app's own `EnvironmentKey`",
                            );
                        }
                    }
                }
                "colorPreset" | "seed" | "colorScope" | "secondarySeed" | "tertiarySeed" | "colorVariant"
                | "contrast" | "imageSeed"
                    if let [a] = call.args.as_slice() =>
                {
                    let value = match *name {
                        "seed" | "secondarySeed" | "tertiarySeed" | "imageSeed" => self.expr(&a.value),
                        // The engine's contrast level is a `Double`; a whole number written as one is an integer.
                        "contrast" => format!("({})?.toDouble()", self.expr(&a.value)),
                        _ => self.token_or_expr(chain.name, name, &a.value),
                    };
                    let param = match *name {
                        "colorPreset" => "preset",
                        "colorScope" => "scope",
                        "colorVariant" => "variant",
                        other => other,
                    };
                    theme.push(format!("{param} = {value}"));
                }
                // `.onBack` is the platform's BACK as well, drawn above (`on_back`).
                n if category(n) == "screen" && !node_owns(chain.name, n) => {
                    // In an island the host's screen (React Native's) draws it; in a module of the
                    // native host (one that is not an island) the runtime's `ScreenChrome` does
                    // (below). `.onBack` gives the top toolbar its back arrow only on the screen's root
                    // view; on an inner view it is only the platform's BACK (`on_back`).
                    let inner_back = n == "onBack" && !self.root_views.contains(&e.span);
                    if self.island.is_none() && !inner_back {
                        screen_mods.push((n, call));
                    }
                }
                // `.link(href)` on a stack: a link drawn as it is. With the view's own `.onPress` the
                // press replaces the opening (the web keeps the address) and the view is announced as
                // a link while `href` is one (`bloomLinkRole`); alone, a tap opens `href` with the
                // platform's opener (`bloomLink`; none: no link).
                "link" if matches!(chain.name, "HStack" | "VStack") => {
                    // A written `.role` stays the view's: the link adds none.
                    let has_role = chain.mods.iter().any(|(name, _)| *name == "role");
                    if let Some(a) = call.args.first() {
                        let href = self.expr(&a.value);
                        if !has_press {
                            let announce = if has_role { ", announce = false" } else { "" };
                            layout.push(format!(".bloomLink({href}{announce})"));
                        } else if !has_role {
                            // Announced as a link only while there is one (`none`: the press alone).
                            layout.push(format!(".bloomLinkRole({href})"));
                        }
                    }
                }
                // A press on a view of the app (`MediaBox(…).onPress { }`): the view's modifier.
                "onPress" if pressable => {
                    let mut press = self.layout_modifier(chain.name, "onTapGesture", call);
                    if let Some(action) = &long_press
                        && press.ends_with(')')
                    {
                        press.pop();
                        press.push_str(&format!(", onLongPress = {action})"));
                    }
                    if let Some(action) = &double_tap
                        && press.ends_with(')')
                    {
                        press.pop();
                        press.push_str(&format!(", {double_tap_name} = {action})"));
                    }
                    if let Some(label) = &hint
                        && press.ends_with(')')
                    {
                        press.pop();
                        press.push_str(&format!(", onClickLabel = {label})"));
                    }
                    if let Some(fade) = &press_fade
                        && press.ends_with(')')
                    {
                        press.pop();
                        let fade = if fade.parse::<f64>().is_ok() {
                            format!("{fade}f")
                        } else {
                            format!("({fade}).toFloat()")
                        };
                        press.push_str(&format!(", pressFade = {fade})"));
                    }
                    if let Some(on) = &states
                        && press.ends_with(')')
                    {
                        press.pop();
                        press.push_str(&format!(", states = {on})"));
                    }
                    layout.push(press)
                }
                _ => node_mods.push((name, call)),
            }
        }
        if let Some(hidden) = hidden_chain.take() {
            layout.push(format!(".bloomHidden({hidden})"));
        }
        // `.linkTone(…)` gives way to a `.tint(…)` beside it, as React Native's Button reads the link
        // palette only with no tone set: the runtime's tint defaults to primary and can't tell.
        if chain.name == "Button" && node_mods.iter().any(|(name, _)| *name == "tint") {
            node_mods.retain(|(name, _)| *name != "linkTone");
        }
        // A dashed or dotted border (`.border(…).borderStyle(.dashed)`); `solid` is the default.
        if let Some(style) = border_style {
            for m in layout.iter_mut().filter(|m| m.starts_with(".bloomBorder(") && m.ends_with(')')) {
                m.pop();
                m.push_str(&format!(", style = {style})"));
            }
        }
        self.rotation_anchor = outer_anchor;
        // The variants' backgrounds inside the view's own (drawn over it, the last variant on top), within its corner.
        let at = layout.iter().position(|m| m.starts_with(".bloomBackground(")).unwrap_or(layout.len());
        for paint in variant_paints {
            layout.insert(at, paint);
        }
        // Several `.corner`s on one view (`.corner(.xl).corner(.xs, .topTrailing)`, a bubble in its run): one shape, set corner by
        // corner, a later side over an earlier one (`CornerRadii`), where two clips would cut each corner by the larger radius.
        let merged = merge_corners(&mut layout);
        let mut unclipped_corner = false;
        // A border on a rounded view follows its corner (`.border(…).corner(.lg)`), and the
        // corners it rounds (`.corner(.sm, .bottomLeading)`).
        if let Some((at, corner)) = layout.iter().enumerate().find_map(|(i, m)| {
            m.strip_prefix(".bloomCorner(").and_then(|r| r.strip_suffix(')')).map(|r| (i, r.to_string()))
        }) {
            // The press's state layer is drawn in the view's corner whatever the order (`BloomStateLayer`), as its ring is.
            let state_shape =
                if merged { format!("{corner}.shape") } else { format!("cornerShape({corner})") };
            for m in layout.iter_mut().filter(|m| m.starts_with(".bloomOnPress(") && m.ends_with(')')) {
                m.pop();
                m.push_str(&format!(", stateShape = {state_shape})"));
            }
            let (radius, side) = if merged { (corner, None) } else { corner_parts(&corner) };
            let rounds = side.map(|s| format!(", cornerSide = {s}")).unwrap_or_default();
            for m in layout.iter_mut().filter(|m| m.starts_with(".bloomBorder(") && m.ends_with(')')) {
                m.pop();
                m.push_str(&format!(", corner = {radius}{rounds})"));
            }
            // A background written after the corner (`.corner(.infinite).when(c, { v in
            // v.background(…) })`) is drawn outside its clip; React Native rounds a view's
            // background whatever the order. Without a clip, even earlier backgrounds need that shape.
            unclipped_corner = layout[at + 1..]
                .iter()
                .rfind(|m| m.starts_with(".bloomClipped("))
                .is_some_and(|m| m == ".bloomClipped(false)");
            let start = if unclipped_corner { 0 } else { at + 1 };
            for m in layout.iter_mut().skip(start) {
                *m = round_calls(m, ".bloomBackground(", &radius, &rounds);
            }
            // A ring follows the corner whatever the order, as a box shadow follows the border radius.
            for m in layout.iter_mut() {
                *m = round_calls(m, ".bloomRing(", &radius, &rounds);
            }
            // The material's surface too (`.glass().corner(.lg)`, the island `.blur()`): a capsule otherwise. A shape set corner by
            // corner keeps the material's own (it takes one radius). A Gaussian blur of a radius (`.blur(0.5)`) is no material: its
            // pixels are blurred past the view's bounds whatever the corner.
            for m in layout.iter_mut().filter(|m| {
                !merged && (m.starts_with(".bloomGlass(") || m.as_str() == ".bloomBlur()") && m.ends_with(')')
            }) {
                m.pop();
                let sep = if m.ends_with('(') { "" } else { ", " };
                m.push_str(&format!("{sep}corner = {radius})"));
            }
        }
        // A view the D-pad can focus (its press, `.focusable()`) wears Bloom's focus look while a key's focus is on it (`Focus.kt`): it
        // grows and rings in its own corner. It is the chain's outermost modifier (Bloom's order: the last), outside the view's clip, so
        // the growth is not cut off; it reads the focus of the press or the focusable inside it. `.focusable(false)` takes none, nor
        // does a view that draws its own focused look (`.when(.focused) { … }`).
        let focus_target = !layout.iter().any(|m| m == ".bloomFocusable(false)")
            && !self.view_states.contains(&"focused")
            && layout.iter().any(|m| m.starts_with(".bloomOnPress(") || m.starts_with(".bloomFocusable("));
        // A press is a stop already: a `.focusable()` beside it would be a second one.
        if layout.iter().any(|m| m.starts_with(".bloomOnPress(")) {
            layout.retain(|m| m != ".bloomFocusable()" && m != ".bloomFocusable(true)");
        }
        // The press is then the view's focus target, and what reads or asks for the view's own focus (`.onFocusChange`, `.focused($x)`,
        // `.defaultFocus()`) goes outside it, in the order written: Compose's focus observer and requester reach only the targets inside
        // them, so one the chain put inside the press (written before `.onPress`, or beside the `.focusable()` it replaced) never heard
        // of the view's focus, nor could move it there.
        if let Some(press) = layout.iter().rposition(|m| m.starts_with(".bloomOnPress(")) {
            let own_focus = |m: &str| {
                m.starts_with(".bloomOnFocusChange(")
                    || m.starts_with(".bloomFocused(")
                    || m.starts_with(".bloomDefaultFocus(")
            };
            let inside: Vec<String> = layout[..press].iter().filter(|m| own_focus(m)).cloned().collect();
            if !inside.is_empty() {
                let rest = layout.split_off(press);
                layout.retain(|m| !own_focus(m));
                let mut rest = rest.into_iter();
                layout.extend(rest.next());
                layout.extend(inside);
                layout.extend(rest);
            }
        }
        if focus_target {
            let look = match layout.iter().find_map(|m| {
                m.strip_prefix(".bloomCorner(").and_then(|r| r.strip_suffix(')')).map(str::to_string)
            }) {
                Some(corner) if corner.starts_with("CornerRadii(") => {
                    format!(".bloomFocusLook(corner = {corner})")
                }
                Some(corner) => match corner_parts(&corner) {
                    (radius, Some(side)) => {
                        format!(".bloomFocusLook(corner = {radius}, cornerSide = {side})")
                    }
                    (corner, None) => format!(".bloomFocusLook(corner = {corner})"),
                },
                None => ".bloomFocusLook()".to_string(),
            };
            layout.push(look);
        }
        // A final explicit `.clipped(false)` leaves the content free to overflow. Only discard Compose's
        // clipping modifiers once the fill, press and focus shapes have all read the corner.
        if unclipped_corner {
            layout.retain(|m| !m.starts_with(".bloomCorner(") && !m.starts_with(".bloomClipped("));
        }
        // A border's width is room in the view's layout on React Native, as its padding is (the
        // runtime's `room`). A frame inside the border (`.frame(height: h).border(…, .bottom)`) is
        // the whole box there, border included (Yoga's border-box): that border takes no room, or
        // the box would grow past its frame. One on its side's axis counts, and either for an
        // outline.
        let fixes = |m: &str, side: &str| {
            m.starts_with(".bloomFrame(")
                && (m.contains(&format!("({side} = ")) || m.contains(&format!(", {side} = ")))
        };
        for i in 0..layout.len() {
            if !(layout[i].starts_with(".bloomBorder(") && layout[i].ends_with(')')) {
                continue;
            }
            let has = |e: &str| layout[i].contains(&format!("BorderEdge.{e}"));
            let vertical = has("top") || has("bottom");
            let horizontal = has("leading") || has("trailing") || has("left") || has("right");
            let outline = !vertical && !horizontal;
            let framed = layout[..i].iter().any(|f| {
                ((vertical || outline) && fixes(f, "height"))
                    || ((horizontal || outline) && fixes(f, "width"))
            });
            if framed {
                layout[i].pop();
                layout[i].push_str(", room = false)");
            }
        }
        // A view of the app whose body's root grows (`.grow()` there, React Native's root
        // `flex: 1`): the weight is the caller's stack's, so the call passes it in, unless the
        // call sizes it in the stack itself.
        if self.decls.grows.contains(chain.name)
            && matches!(self.scopes.last(), Some(&"row" | &"column"))
            && !layout.iter().any(|m| m.starts_with(".weight(") || m.starts_with(".flexShrink("))
        {
            layout.push(".weight(1f)".into());
        }
        coalesce_grow(&mut layout);
        // Bloom's modifiers wrap outward (the last is outermost), Compose's chain runs from the
        // outside in: reversed.
        in_compose_order(&mut layout);
        let states = std::mem::replace(&mut self.view_states, outer_states);
        if !states.is_empty() {
            layout = vec![in_view_states(&states, layout.concat())];
        }
        let node_variants = std::mem::replace(&mut self.node_variants, outer_node_variants);
        // With an overlay, the parent's modifier is the overlay's box (it is what the parent lays out), not the node's.
        let mut outer = outer;
        let overlay_outer = if overlays.is_empty() { None } else { outer.take() };
        let source_modifier = outer.unwrap_or("Modifier");
        let outer = if glass_source.is_some() { None } else { outer };
        let modifier = match (outer, layout.is_empty()) {
            (Some(o), true) => Some(o.to_string()),
            (Some(o), false) => Some(format!("{o}{}", layout.concat())),
            (None, true) => None,
            (None, false) => Some(format!("Modifier{}", layout.concat())),
        };
        // A group's views, where it is (`group_applies` let through nothing that would need its box).
        let drawn = if group {
            let mut views = String::new();
            let outer_each = std::mem::replace(&mut self.group_each, each.clone());
            for a in &chain.call.args {
                views.push_str(&self.view_stmt(&a.value, indent, each.as_deref()));
            }
            if let Some(c) = chain.call.trailing.as_deref() {
                views.push_str(&self.view_block(&c.body, indent, each.as_deref()));
            }
            self.group_each = outer_each;
            views
        // A view the program declares under a node's name (its own `Section`) is the program's.
        // Lowered composer calls must still fill their slots when the app imports ChatComposer.
        } else if (chain.name == "PortableComposer" && composer_slots.is_some())
            || (NODES.contains(&chain.name) && !self.decls.views.contains_key(chain.name))
        {
            self.node_variants = node_variants;
            self.node(&chain, &node_mods, modifier, indent, composer_slots)
        } else if self.decls.views.contains_key(chain.name) || self.is_local_view_fn(chain.name) {
            for (_, name, call) in &node_variants {
                self.unsupported(call.callee.span, format!("`.{name}` in a `.when(…)` variant"));
            }
            // `.foregroundStyle(.primary)` on a view of the app: what it draws takes the colour unless it names its own (CSS's
            // inherited `color`), the foreground the runtime's nodes read.
            let mut ink: Option<String> = None;
            for (name, call) in &node_mods {
                if *name == "foregroundStyle"
                    && let [a] = call.args.as_slice()
                {
                    ink = Some(self.token_or_expr("Text", "foreground", &a.value));
                    continue;
                }
                let span = call.callee.span;
                self.unsupported(span, format!("`.{name}` on a view of the app"));
            }
            let mut args = self.call_args(chain.name, chain.call);
            if chain.name == "PortableComposer" && !args.iter().any(|a| a.starts_with("inDock = ")) {
                args.push("inDock = LocalFloatingBottomToolbarInput.current".into());
                if !args.iter().any(|a| a.starts_with("dockEdge = ")) {
                    args.push("dockEdge = dockControlEdge".into());
                }
                if !args.iter().any(|a| a.starts_with("dockActionEdge = ")) {
                    args.push("dockActionEdge = dockActionEdge".into());
                }
            }
            let view = self.decls.view_aliases.get(chain.name).map_or(chain.name, String::as_str);
            let drawn = match modifier {
                // A view's own `func pick(…) -> some View` takes no modifier: its view is drawn in a
                // box that has it, as SwiftUI's modifiers apply to the view the function returns.
                Some(m) if !self.decls.views.contains_key(chain.name) => {
                    let args = args.join(", ");
                    format!(
                        "{p}androidx.compose.foundation.layout.Box(modifier = {m}) {{\n{p}  {view}({args})\n{p}}}\n"
                    )
                }
                Some(m) => {
                    args.push(format!("modifier = {m}"));
                    format!("{p}{view}({})\n", args.join(", "))
                }
                None => format!("{p}{view}({})\n", args.join(", ")),
            };
            match ink {
                Some(ink) => {
                    let inner: String = drawn.lines().map(|l| format!("  {l}\n")).collect();
                    format!("{p}CompositionLocalProvider(LocalForeground provides {ink}) {{\n{inner}{p}}}\n")
                }
                None => drawn,
            }
        } else {
            return None;
        };
        let drawn = if text_traits.is_empty() {
            drawn
        } else {
            let args = self.text_trait_args(&text_traits);
            let inner: String = drawn.lines().map(|l| format!("  {l}\n")).collect();
            format!("{p}BloomTextTraits({}) {{\n{inner}{p}}}\n", args.join(", "))
        };
        // The screen's chrome (ADR 0004's native host): its top toolbar floating over it.
        let drawn = if screen_mods.is_empty() {
            drawn
        } else {
            self.screen_chrome(chain.name, &screen_mods, drawn, indent)
        };
        let drawn = if toast_host { toast_host_around(drawn, indent) } else { drawn };
        let drawn = match glass_source {
            Some((id, namespace)) => {
                let inner: String = drawn.lines().map(|l| format!("  {l}\n")).collect();
                format!("{p}BloomGlassSource({id}, {namespace}, {source_modifier}) {{\n{inner}{p}}}\n")
            }
            None => drawn,
        };
        // Each overlay over what is drawn so far, the outermost last (the order the chain writes them).
        let drawn = overlays.into_iter().fold(drawn, |drawn, (name, call)| {
            let view = self.view_arg(&call.args[0].value, indent);
            if name == "badge" {
                // The badge on the corner its `.placement` names, 4 past it (`BloomBadged`, `Display.kt`).
                let inner: String = drawn.lines().map(|l| format!("  {l}\n")).collect();
                let modifier = overlay_outer.map(|m| format!("modifier = {m}, ")).unwrap_or_default();
                return format!("{p}BloomBadged({modifier}badge = {view}) {{\n{inner}{p}}}\n");
            }
            let alignment = call.args.get(1).map_or("Align.center".to_string(), |a| match &a.value.kind {
                ExprKind::ImplicitMember(m) => format!("Align.{}", m.name),
                _ => self.expr(&a.value),
            });
            let inner: String = drawn.lines().map(|l| format!("  {l}\n")).collect();
            let modifier = overlay_outer.map(|m| format!(", modifier = {m}")).unwrap_or_default();
            format!("{p}BloomOverlay({alignment}{modifier}, overlay = {view}) {{\n{inner}{p}}}\n")
        });
        let drawn = in_gallery_scopes(&gallery_scopes, drawn, indent);
        let drawn = self.in_related_sheets(related, drawn, indent);
        let drawn = popover_decls + &drawn + &presentations;
        let drawn = if theme.is_empty() {
            drawn
        } else {
            // The app's root view (`App`'s body, or the view that is all of it: Mention's `MentionRoot`) also sets the system bars' scheme.
            if self.app_root && self.root_views.contains(&e.span) {
                theme.push("systemBars = true".into());
            }
            // A screen's colour (the view has screen chrome: `.title`, `.topToolbar`) is the screen's claim as on the web
            // (`theme.ts`): the app's root scope takes it while the screen is in front, so the bars around the screen are in its colour too.
            if !screen_mods.is_empty() {
                theme.push("claim = true".into());
            }
            let inner: String = drawn.lines().map(|l| format!("  {l}\n")).collect();
            format!("{p}ColorScope({}) {{\n{inner}{p}}}\n", theme.join(", "))
        };
        let drawn = match haptics {
            Some(enabled) => {
                let inner: String = drawn.lines().map(|l| format!("  {l}\n")).collect();
                format!("{p}BloomHaptics({enabled}) {{\n{inner}{p}}}\n")
            }
            None => drawn,
        };
        let drawn = if env_provides.is_empty() {
            drawn
        } else {
            let inner: String = drawn.lines().map(|l| format!("  {l}\n")).collect();
            format!(
                "{p}androidx.compose.runtime.CompositionLocalProvider({}) {{\n{inner}{p}}}\n",
                env_provides.join(", ")
            )
        };
        let drawn = match identity {
            Some(k) => {
                let inner: String = drawn.lines().map(|l| format!("  {l}\n")).collect();
                format!("{p}key({k}) {{\n{inner}{p}}}\n")
            }
            None => drawn,
        };
        Some(format!("{on_back}{drawn}{effects}"))
    }

    /// `.fullScreenCover($open, Gallery(items).page($page).mediaCorner(.full).pageIndicator(.dots).style(.page))`: the media
    /// viewer over the screen while the binding holds (the runtime's `GalleryCover`), drawn after the view as a sheet is.
    /// `.popover($open, Popover { … })` (`Popover.kt`): the anchor's declaration, the modifier that makes the view record it, and the
    /// popover drawn after the view against it.
    fn popover_presentation(&mut self, call: &Call, indent: usize) -> (String, String, String) {
        let p = pad(indent);
        let popover = match crate::sheet::PopoverPresentation::parse(call) {
            Ok(popover) => popover,
            Err(what) => {
                return (
                    String::new(),
                    String::new(),
                    format!("{p}{}\n", self.unsupported(call.callee.span, what)),
                );
            }
        };
        let anchor = format!("bloomPopover{}", call.callee.span.start);
        let mut args =
            vec![format!("anchor = {anchor}"), format!("presented = {}", self.expr(popover.presented))];
        // The runtime takes the side and the alignment as their spec strings: a value's is its `.token`.
        if let Some(side) = &popover.side {
            let side =
                side.render(&mut |c| self.expr(c), &|t| format!("{t:?}"), &|v| format!("({v}).token"), true);
            args.push(format!("side = {side}"));
        }
        if let Some(align) = &popover.align {
            let align =
                align.render(&mut |c| self.expr(c), &|t| format!("{t:?}"), &|v| format!("({v}).token"), true);
            args.push(format!("align = {align}"));
        }
        if let Some(offset) = popover.side_offset {
            args.push(format!(
                "sideOffset = bloomPopoverDp({})",
                self.token_or_expr("VStack", "spacing", offset)
            ));
        }
        if let Some(offset) = popover.align_offset {
            args.push(format!(
                "alignOffset = bloomPopoverDp({})",
                self.token_or_expr("VStack", "spacing", offset)
            ));
        }
        // `.frame(width: .full)`: as wide as the view it hangs from (the runtime's `viewWide`), not the length scale's `full`;
        // `.frame(width: .fit)`: as wide as its content, which every popover is (nothing to pass).
        let named = |name: &str| {
            popover.width.is_some_and(|w| match &w.kind {
                ExprKind::ImplicitMember(m) => m.name == name,
                ExprKind::Str { parts, .. } => matches!(parts.as_slice(), [StrPart::Text(t)] if t == name),
                _ => false,
            })
        };
        if named("full") {
            args.push("viewWide = true".to_string());
        } else if let Some(width) = popover.width.filter(|_| !named("fit")) {
            // `"280"`: points written as a length token; any other token is the length scale's.
            let points = match &width.kind {
                ExprKind::Str { parts, .. } => match parts.as_slice() {
                    [StrPart::Text(t)] => t.parse::<f64>().ok().map(|n| format!("{n:?}")),
                    _ => None,
                },
                _ => None,
            };
            let width = points.unwrap_or_else(|| self.token_or_expr("VStack", "length", width));
            args.push(format!("width = bloomPopoverDp({width})"));
        }
        if let Some(label) = popover.label {
            args.push(format!("label = {}", self.expr(label)));
        }
        let mut body = String::new();
        for view in &popover.views {
            body.push_str(&self.view_stmt(view, indent + 1, None));
        }
        if let Some(block) = popover.block {
            body.push_str(&self.view_block(block, indent + 1, None));
        }
        (
            format!("{p}val {anchor} = rememberBloomPopoverAnchor()\n"),
            format!(".bloomPopoverAnchor({anchor})"),
            format!("{p}BloomPopover({}) {{\n{body}{p}}}\n", args.join(", ")),
        )
    }

    /// `.fullScreenCover($open, Gallery(items)…)`: the declaration of the view's pictures (`rememberGallerySources()`), the
    /// viewer drawn after the view, and the name the view's scope takes so its pictures are the ones the viewer flies from.
    fn cover_presentation(&mut self, call: &Call, indent: usize) -> (String, String, Option<String>) {
        let p = pad(indent);
        let [open, content] = call.args.as_slice() else {
            let what =
                self.unsupported(call.callee.span, "`.fullScreenCover` other than a binding and a `Gallery`");
            return (String::new(), format!("{p}{what}\n"), None);
        };
        let Some(gallery) = unwind(&content.value).filter(|c| c.name == "Gallery") else {
            let what =
                self.unsupported(content.value.span, "a `.fullScreenCover` of a view other than `Gallery`");
            return (String::new(), format!("{p}{what}\n"), None);
        };
        let Some(items) = gallery.call.args.first() else {
            let what = self.unsupported(gallery.call.callee.span, "a `Gallery` without its items");
            return (String::new(), format!("{p}{what}\n"), None);
        };
        // A tap can set both the album and its presentation. Read the album in
        // the cover's own composition so the row under it is not redrawn too.
        let mut args = vec![
            format!("open = {}", self.expr(&open.value)),
            format!("items = {{ {} }}", self.expr(&items.value)),
        ];
        // A token (`.full`, `.dots`) or a string literal (`"15"`) as the runtime's name of it.
        let token = |e: &Expr| match &e.kind {
            ExprKind::ImplicitMember(m) => Some(m.name.clone()),
            ExprKind::Str { parts, .. } => match parts.as_slice() {
                [StrPart::Text(t)] => Some(t.clone()),
                _ => None,
            },
            _ => None,
        };
        for (name, modifier) in &gallery.mods {
            let value = modifier.args.first().map(|a| &a.value);
            match (*name, value) {
                ("page", Some(v)) => args.push(format!("page = {}", self.expr(v))),
                ("labels", Some(Expr { kind: ExprKind::Record(entries), .. })) => {
                    for entry in entries {
                        if let RecordEntry::Field { key, value } = entry
                            && matches!(key.name.as_str(), "close" | "share" | "previous" | "next")
                        {
                            args.push(format!("{}Label = {}", key.name, self.expr(value)));
                        } else {
                            self.unsupported(modifier.callee.span, "this Gallery label");
                        }
                    }
                }
                ("mediaCorner", Some(v)) if token(v).is_some() => {
                    args.push(format!("corner = {:?}", token(v).unwrap_or_default()))
                }
                ("pageIndicator", Some(v)) if token(v).is_some() => {
                    args.push(format!("thumbnails = {}", token(v).as_deref() == Some("thumbnails")))
                }
                ("style", Some(v)) if token(v).is_some() => {
                    let style = token(v);
                    args.push(format!("opaque = {}", matches!(style.as_deref(), Some("page" | "adaptive"))));
                    if style.as_deref() == Some("adaptive") {
                        args.push("adaptive = true".into());
                    }
                }
                ("id", _) => {}
                (other, _) => {
                    self.unsupported(modifier.callee.span, format!("`Gallery`'s `.{other}`"));
                }
            }
        }
        let sources = format!("bloomGallery{}", call.callee.span.start);
        args.push(format!("sources = {sources}"));
        (
            format!("{p}val {sources} = rememberGallerySources()\n"),
            format!("{p}GalleryCover({})\n", args.join(", ")),
            Some(sources),
        )
    }

    // Ordinary sheets are siblings. A related sheet lays out its opener too, so it must wrap the completed view.
    fn collect_sheet<'call>(
        &mut self,
        call: &'call Call,
        indent: usize,
        presentations: &mut String,
        related: &mut Vec<crate::sheet::Presentation<'call>>,
    ) {
        match crate::sheet::Presentation::parse(call) {
            Ok(sheet) if sheet.related.is_some() || sheet.beside.is_some() => related.push(sheet),
            Ok(sheet) => presentations.push_str(&self.sheet_presentation(sheet, indent, None)),
            Err(what) => presentations.push_str(&format!(
                "{}{}\n",
                pad(indent),
                self.unsupported(call.callee.span, what)
            )),
        }
    }

    fn in_related_sheets(
        &mut self,
        related: Vec<crate::sheet::Presentation<'_>>,
        drawn: String,
        indent: usize,
    ) -> String {
        related.into_iter().fold(drawn, |view, sheet| self.sheet_presentation(sheet, indent, Some(&view)))
    }

    fn sheet_presentation(
        &mut self,
        sheet: crate::sheet::Presentation<'_>,
        indent: usize,
        opener: Option<&str>,
    ) -> String {
        let p = pad(indent);
        let on_close = match sheet.on_dismiss {
            None => match self.local_of(sheet.open).and_then(|id| self.file.checked.locals.get(id)) {
                Some(local) if matches!(local.kind, bloom_lang::backend::LocalKind::State) => {
                    format!("{{ _ -> {} = false }}", kw(&local.name))
                }
                Some(local) if matches!(local.kind, bloom_lang::backend::LocalKind::Bound) => {
                    format!("{{ _ -> {}.set(false) }}", kw(&local.name))
                }
                _ => "{ _ -> }".to_string(),
            },
            Some(e) if matches!(e.kind, ExprKind::None) => "{ _ -> }".to_string(),
            Some(e) => format!("{{ _ -> ({})() }}", self.press_action(e)),
        };
        let detached = match sheet.detached {
            None => "false".to_string(),
            Some(None) => "true".to_string(),
            Some(Some(value)) => self.expr(value),
        };
        let mut args = vec![
            format!("open = {}", self.expr(sheet.open)),
            format!("onOpenChange = {on_close}"),
            format!("detached = {detached}"),
        ];
        if let Some(label) = sheet.label {
            args.push(format!("label = {}", self.expr(label)));
        }
        if let Some(call) = sheet.on_dismissed {
            match self.dismissed_action(call) {
                Some(action) => args.push(format!("onDismissed = {action}")),
                None => {
                    return format!(
                        "{p}{}\n",
                        self.unsupported(call.callee.span, "`.onDismissed` with no action")
                    );
                }
            }
        }
        if let Some((id, namespace)) = sheet.glass_id {
            args.push(format!("sourceID = {}, namespace = {}", self.expr(id), self.expr(namespace)));
        }
        // A token each modifier took, as written or chosen by a condition (`.sizing(creating ? .fill : .content)`).
        if let Some(transition) = &sheet.glass_transition {
            let v =
                transition.render(&mut |c| self.expr(c), &|t| format!("GlassTransition.{t}"), &|v| v, true);
            args.push(format!("transition = {v}"));
        }
        if let Some(material) = &sheet.material {
            let v = material.render(&mut |c| self.expr(c), &|t| format!("SheetMaterial.{t}"), &|v| v, true);
            args.push(format!("material = {v}"));
        }
        let indicator = |t: &str| format!("{}.{}", token_set_class("dragIndicator"), token_name(t));
        if sheet.drag_indicator.always("hidden") != Some(false) {
            let visible = sheet.drag_indicator.is_not("hidden", &mut |c| self.expr(c), &indicator, true);
            args.push(format!("showDragIndicator = {visible}"));
        }
        if sheet.drag_indicator.always("handleOnly") != Some(false) {
            let only = sheet.drag_indicator.is("handleOnly", &mut |c| self.expr(c), &indicator, true);
            args.push(format!("handleOnly = {only}"));
        }
        if sheet.sizing.always("fullScreen") != Some(false) {
            let v = sheet.sizing.is(
                "fullScreen",
                &mut |c| self.expr(c),
                &|t| format!("{}.{}", token_set_class("sheetSizing"), token_name(t)),
                true,
            );
            args.push(format!("fullScreen = {v}"));
        }
        if sheet.sizing.always("fill") != Some(false) {
            let v = sheet.sizing.is(
                "fill",
                &mut |c| self.expr(c),
                &|t| format!("{}.{}", token_set_class("sheetSizing"), token_name(t)),
                true,
            );
            args.push(format!("fill = {v}"));
        }
        match sheet.scrollable {
            None => {}
            Some(None) => args.push("scrollable = true".to_string()),
            Some(Some(value)) => args.push(format!("scrollable = {}", self.expr(value))),
        }
        if let Some(ratio) = sheet.max_height_ratio {
            args.push(format!("maxHeightRatio = ({}).toFloat()", self.expr(ratio)));
        }
        // `.presentationDetents([.medium, .fraction(0.3)], selection: $detent)`: the runtime's `SheetDetent`s, and the standard library's
        // `PresentationDetent` binding seen as one of them.
        if !sheet.detents.is_empty() {
            let detents: Vec<String> = sheet
                .detents
                .iter()
                .map(|d| match d {
                    crate::sheet::Detent::Medium => "SheetDetent.Medium".to_string(),
                    crate::sheet::Detent::Large => "SheetDetent.Large".to_string(),
                    crate::sheet::Detent::Fraction(x) => {
                        format!("SheetDetent.Fraction(({}).toFloat())", self.expr(x))
                    }
                    crate::sheet::Detent::Height(x) => {
                        format!(
                            "SheetDetent.Height(androidx.compose.ui.unit.Dp(({}).toFloat()))",
                            self.expr(x)
                        )
                    }
                    crate::sheet::Detent::Value(x) => {
                        let v = self.expr(x);
                        format!("({v}).let {{ SheetDetent.of(it.kind, it.value) }}")
                    }
                })
                .collect();
            args.push(format!("detents = listOf({})", detents.join(", ")));
        } else if let Some(list) = sheet.detents_value {
            // A `[PresentationDetent]` value: each the runtime's `SheetDetent` of its kind and value.
            let v = self.expr(list);
            args.push(format!("detents = ({v}).map {{ SheetDetent.of(it.kind, it.value) }}"));
        }
        if (!sheet.detents.is_empty() || sheet.detents_value.is_some())
            && let Some(selection) = sheet.detent_selection
        {
            args.push(format!(
                "detentSelection = sheetDetentBinding({}, {{ it.kind }}, {{ it.value }}) {{ kind, value -> PresentationDetent(kind = kind, value = value) }}",
                self.expr(selection)
            ));
        }
        if let Some(radius) = sheet.corner_radius {
            args.push(format!(
                "cornerRadius = androidx.compose.ui.unit.Dp(({}).toFloat())",
                self.expr(radius)
            ));
        }
        match sheet.bleed {
            None => {}
            Some(None) => args.push("bleed = true".to_string()),
            Some(Some(value)) => args.push(format!("bleed = {}", self.expr(value))),
        }
        match sheet.keyboard_avoiding {
            None => {}
            Some(None) => args.push("keyboardAvoiding = true".to_string()),
            Some(Some(value)) => args.push(format!("keyboardAvoiding = {}", self.expr(value))),
        }
        if let Some(fill) = sheet.background {
            let fill = self.token_or_expr("Text", "foregroundStyle", fill);
            args.push(format!("background = {fill}"));
        }
        if let Some(color) = sheet.backdrop {
            let color = self.token_or_expr("Text", "foregroundStyle", color);
            args.push(format!("backdrop = {color}"));
        }
        if let Some(view) = opener {
            if let Some(related) = sheet.related {
                args.push(format!("related = {}", self.expr(related)));
            }
            if let Some(beside) = sheet.beside {
                args.push(format!("beside = {}", self.expr(beside)));
            }
            let inner: String = view.lines().map(|line| format!("  {line}\n")).collect();
            args.push(format!("opener = {{\n{inner}{p}}}"));
        }
        let mut body = String::new();
        for view in &sheet.views {
            body.push_str(&self.view_stmt(view, indent + 1, None));
        }
        if let Some(block) = sheet.block {
            body.push_str(&self.view_block(block, indent + 1, None));
        }
        // `.id(v)`: what the sheet draws is a new view for a new `v` (Compose's `key`), as `.id` on any view.
        let body = match sheet.id {
            Some(id) => {
                let k = self.expr(id);
                let inner: String = body.lines().map(|l| format!("  {l}\n")).collect();
                format!("{p}  key({k}) {{\n{inner}{p}  }}\n")
            }
            None => body,
        };
        format!("{p}BloomSheet({}) {{\n{body}{p}}}\n", args.join(", "))
    }

    /// `HoverCard(trigger) { card }` and its own modifiers, as `BloomHoverCard`'s arguments (`Popover.kt`). Its delays are the
    /// runtime's (400 and 150 ms), as the web's defaults; a modifier that would need a box of the trigger's is reported.
    fn hover_card(&mut self, chain: &Chain, trigger: &Expr, outer: Option<&str>, indent: usize) -> String {
        let p = pad(indent);
        let mut args = Vec::new();
        let mut modifier = outer.unwrap_or("Modifier").to_string();
        for (name, call) in &chain.mods {
            let first = call.args.first().map(|a| &a.value);
            match *name {
                "presented" if let Some(b) = first => args.push(format!("presented = {}", self.expr(b))),
                "padded" | "disabled" => {
                    let on = first.map_or_else(|| "true".to_string(), |v| self.expr(v));
                    args.push(format!("{name} = {on}"));
                }
                "side" | "align" if let Some(v) = first => {
                    let set = if *name == "side" { "tooltipSide" } else { "floatingAlign" };
                    match crate::sheet::Chosen::parse(
                        v,
                        &crate::sheet::set_tokens(set),
                        &format!("a hover card's {name}"),
                    ) {
                        Ok(chosen) => {
                            let v = chosen.render(
                                &mut |c| self.expr(c),
                                &|t| format!("{t:?}"),
                                &|v| format!("({v}).token"),
                                true,
                            );
                            args.push(format!("{name} = {v}"));
                        }
                        Err(what) => {
                            self.unsupported(call.callee.span, what);
                        }
                    }
                }
                "label" if let Some(v) = first => args.push(format!("label = {}", self.expr(v))),
                "testID" if let Some(v) = first => {
                    modifier.push_str(&format!(".bloomTestID({})", self.expr(v)))
                }
                // The web's shared card of one person's triggers; each trigger here has its own.
                "id" | "openDelay" | "closeDelay" => {}
                _ => {
                    let what = format!("`.{name}` on `HoverCard`");
                    return format!("{p}{}\n", self.unsupported(call.callee.span, what));
                }
            }
        }
        if modifier != "Modifier" {
            args.push(format!("modifier = {modifier}"));
        }
        let drawn = self.view_stmt(trigger, indent + 1, None);
        args.push(format!("trigger = {{\n{drawn}{p}}}"));
        let mut card = String::new();
        if let Some(view) = chain.call.args.get(1) {
            card.push_str(&self.view_stmt(&view.value, indent + 1, None));
        }
        if let Some(c) = chain.call.trailing.as_deref() {
            card.push_str(&self.view_block(&c.body, indent + 1, None));
        }
        format!("{p}BloomHoverCard({}) {{\n{card}{p}}}\n", args.join(", "))
    }

    /// `.onDismissed(action)` or `.onDismissed { … }` on a `Dialog` or a `BottomSheet`: the runtime's `onDismissed`, run once the
    /// presentation has gone (its exit motion finished), however it was closed.
    fn dismissed_action(&mut self, call: &Call) -> Option<String> {
        match (call.trailing.as_deref(), call.args.first()) {
            (Some(closure), _) => Some(self.closure(closure)),
            (None, Some(arg)) => Some(self.press_action(&arg.value)),
            (None, None) => None,
        }
    }

    /// `Dialog(content).presented(binding)`: `BloomDialog`, which presents while the binding holds and
    /// writes it false when asked to close. Its modifiers are its own arguments; one the runtime does not
    /// take is reported.
    fn dialog_node(&mut self, chain: &Chain, indent: usize) -> String {
        self.dialog_presented(chain, indent, None)
    }

    /// `.dialog($open, Dialog(…))`: the dialog the view presents, drawn after it as `Dialog(…).presented($open)` would be.
    fn dialog_presentation(&mut self, call: &Call, indent: usize) -> String {
        let p = pad(indent);
        let (Some(open), Some(dialog)) = (call.args.first(), call.args.get(1)) else {
            return format!(
                "{p}{}\n",
                self.unsupported(call.callee.span, "`.dialog` without its binding and its `Dialog`")
            );
        };
        let Some(chain) = unwind(&dialog.value).filter(|c| c.name == "Dialog") else {
            return format!(
                "{p}{}\n",
                self.unsupported(dialog.value.span, "`.dialog` with a view other than a `Dialog(…)`")
            );
        };
        let presented = self.expr(&open.value);
        self.dialog_presented(&chain, indent, Some(presented))
    }

    /// `.presentAt(.bottom, { md: .right })`: the runtime's `DialogPlacements`, the base and each breakpoint's placement as a token.
    fn dialog_placement(&mut self, call: &Call) -> Result<String, String> {
        let token = |this: &Self, e: &Expr| -> Option<String> {
            this.file.checked.swift_tokens.get(&e.id).cloned().or(match &e.kind {
                ExprKind::ImplicitMember(m) => Some(m.name.clone()),
                ExprKind::Str { parts, .. } => match parts.as_slice() {
                    [StrPart::Text(t)] => Some(t.clone()),
                    _ => None,
                },
                _ => None,
            })
        };
        // A written placement, or a `DialogPlacement` value (the runtime's own enum) or a choice of them.
        let Some(base) = call.args.first() else {
            return Err(self.unsupported(call.callee.span, "a dialog with no placement"));
        };
        let base = match token(self, &base.value) {
            Some(t) => format!("DialogPlacement.{t}"),
            None => self.expr(&base.value),
        };
        let mut args = vec![base];
        if let Some(map) = call.args.get(1) {
            let ExprKind::Record(entries) = &map.value.kind else {
                return Err(self.unsupported(
                    map.value.span,
                    "a dialog's placements by breakpoint other than a literal",
                ));
            };
            for entry in entries {
                let RecordEntry::Field { key, value } = entry else {
                    return Err(self.unsupported(map.value.span, "a spread in a dialog's placements"));
                };
                let placement = match token(self, value) {
                    Some(t) => format!("DialogPlacement.{t}"),
                    None => self.expr(value),
                };
                args.push(format!("{} = {placement}", key.name));
            }
        }
        Ok(format!("DialogPlacements({})", args.join(", ")))
    }

    fn dialog_presented(&mut self, chain: &Chain, indent: usize, given: Option<String>) -> String {
        let p = pad(indent);
        let mut args = Vec::new();
        let mut presented = given;
        for (name, call) in &chain.mods {
            let first = call.args.first().map(|a| &a.value);
            match (*name, first) {
                ("presented", Some(binding)) => presented = Some(self.expr(binding)),
                ("presentAt", Some(_)) => match self.dialog_placement(call) {
                    Ok(placement) => args.push(format!("placement = {placement}")),
                    Err(e) => return format!("{p}{e}\n"),
                },
                ("label", Some(v)) => args.push(format!("label = {}", self.expr(v))),
                ("title", Some(v)) => args.push(format!("title = {}", self.expr(v))),
                // `.message(text)`: the muted line under the title (the DOM's `bl-dialog-message`, SwiftUI's `messageText`).
                ("message", Some(v)) => args.push(format!("message = {}", self.expr(v))),
                // `.illustration(view)`: the art above the title, a composable lambda.
                ("illustration", Some(v)) => {
                    let view = self.view_arg(v, indent);
                    args.push(format!("illustration = {view}"));
                }
                ("dismissOnBackdrop", v) => {
                    args.push(format!("dismissOnBackdrop = {}", v.map_or("true".into(), |v| self.expr(v))))
                }
                ("scrollable", v) => {
                    args.push(format!("scrollable = {}", v.map_or("true".into(), |v| self.expr(v))))
                }
                // `.detached()`: a bottom dialog floats above the window's safe area, every corner round, gutters beside it.
                ("detached", v) => {
                    args.push(format!("detached = {}", v.map_or("true".into(), |v| self.expr(v))))
                }
                ("padding", Some(v)) if call.args.len() == 1 => {
                    args.push(format!("padding = {}", self.length_arg(v)))
                }
                ("maxHeightRatio", Some(v)) => {
                    args.push(format!("maxHeightRatio = ({}).toFloat()", self.expr(v)))
                }
                // `.frame(width:, maxWidth:)`: the dialog's width (its card's, a side sheet's) and its ceiling, as the DOM's
                // `--bl-dialog-width` and `--bl-dialog-max-width`.
                ("frame", _)
                    if !call.args.is_empty()
                        && call.args.iter().all(|a| {
                            a.label.as_ref().is_some_and(|l| matches!(l.name.as_str(), "width" | "maxWidth"))
                        }) =>
                {
                    for a in &call.args {
                        let name = a.label.as_ref().map_or("", |l| l.name.as_str());
                        // `.full` and `.auto` are the dialog's own width (all its room); a share or a fit has no twin here.
                        let token = self.file.checked.swift_tokens.get(&a.value.id).cloned().or(
                            match &a.value.kind {
                                ExprKind::ImplicitMember(m) => Some(m.name.clone()),
                                _ => None,
                            },
                        );
                        match token.as_deref() {
                            Some("full" | "auto") => {}
                            Some(t) if t == "fit" || t.contains('/') || t.ends_with('%') => {
                                let what = format!("`.frame({name}: {t})` on a `Dialog`");
                                return format!("{p}{}\n", self.unsupported(call.callee.span, what));
                            }
                            _ => args.push(format!("{name} = {}", self.length_arg(&a.value))),
                        }
                    }
                }
                ("buttons", Some(v)) => match self.dialog_buttons(v) {
                    Ok(list) => args.push(format!("buttons = {list}")),
                    Err(e) => return format!("{p}{e}\n"),
                },
                ("onDismissed", _) => match self.dismissed_action(call) {
                    Some(action) => args.push(format!("onDismissed = {action}")),
                    None => {
                        return format!(
                            "{p}{}\n",
                            self.unsupported(call.callee.span, "`.onDismissed` with no action")
                        );
                    }
                },
                // `.testID("…")`, `.id(key)`: the dialog's body tagged (the DOM's `data-testid`, `data-bl-id`), the key written as text.
                ("testID" | "id", Some(v)) => {
                    let key = self.expr(v);
                    let key = if matches!(self.ty_of(v), Some(Ty::Str)) {
                        key
                    } else {
                        format!("({key}).toString()")
                    };
                    args.push(format!("testID = {key}"));
                }
                ("testID" | "id", None) => {}
                (name, _) => {
                    let what = format!("`.{name}` on a `Dialog`");
                    return format!("{p}{}\n", self.unsupported(call.callee.span, what));
                }
            }
        }
        let Some(presented) = presented else {
            let what = "a `Dialog` that is not `.presented(…)` or `.dialog(…)` (`.control(…)`)";
            return format!("{p}{}\n", self.unsupported(chain.call.callee.span, what));
        };
        args.insert(0, format!("presented = {presented}"));
        let mut body = String::new();
        for arg in &chain.call.args {
            body.push_str(&self.view_stmt(&arg.value, indent + 1, None));
        }
        if let Some(content) = chain.call.trailing.as_deref() {
            body.push_str(&self.view_block(&content.body, indent + 1, None));
        }
        format!("{p}BloomDialog({}) {{\n{body}{p}}}\n", args.join(", "))
    }

    /// A dialog's `.buttons([{ label, color, onPress, disabled, loading, shouldCloseOnPress }])` (the spec's `dialogButton`,
    /// Bloom's DialogAction) as the runtime's `listOf(DialogButton(…))`; `initialFocus` and `testID` say nothing on a phone.
    fn dialog_buttons(&mut self, v: &Expr) -> Result<String, String> {
        let ExprKind::List(items) = &v.kind else {
            return Err(self.unsupported(v.span, "`.buttons` on a `Dialog` other than a list literal"));
        };
        let mut buttons = Vec::new();
        for item in items {
            let ExprKind::Record(entries) = &item.kind else {
                return Err(self.unsupported(item.span, "a `Dialog` button other than a record literal"));
            };
            let mut fields = Vec::new();
            for entry in entries {
                let RecordEntry::Field { key, value } = entry else {
                    return Err(self.unsupported(item.span, "a spread in a `Dialog` button"));
                };
                let text = match key.name.as_str() {
                    "initialFocus" | "testID" => continue,
                    // The runtime takes the colour's spec string: a written token's own, a choice's of each branch
                    // (`cond ? .destructive : .primary`), a value's `.token`, never the token class itself.
                    "color" => match self.file.checked.swift_tokens.get(&value.id).cloned() {
                        Some(t) => format!("\"{t}\""),
                        None => self.token_string("dialogActionColor", value),
                    },
                    "label" | "onPress" | "disabled" | "loading" | "shouldCloseOnPress" => self.expr(value),
                    other => {
                        return Err(self.unsupported(value.span, format!("a `Dialog` button's `{other}`")));
                    }
                };
                fields.push(format!("{} = {text}", key.name));
            }
            buttons.push(format!("DialogButton({})", fields.join(", ")));
        }
        Ok(format!("listOf({})", buttons.join(", ")))
    }

    /// Whether a node draws a text trait itself, or lowers it its own way: else the trait is handed to the texts inside it
    /// (`BloomTextTraits`). A view of the app draws none of its own; a node whose runtime composable does not take it (a stack)
    /// neither; a node with no composable of its name is the lowering's.
    fn draws_text_trait(&self, node: &str, trait_name: &str) -> bool {
        if !NODES.contains(&node) || self.decls.views.contains_key(node) {
            return !(self.decls.views.contains_key(node) || self.is_local_view_fn(node));
        }
        crate::android::runtime_params(node).is_none_or(|params| params.contains(trait_name))
    }

    /// `BloomTextTraits`'s arguments from a view's text traits: its fonts as one style (as a text's), and the last weight,
    /// leading and tracking written (a tracking in points, `.tracking(0.5)`, as `trackingPoints`).
    fn text_trait_args(&mut self, traits: &[(&str, &Call)]) -> Vec<String> {
        let mut args = Vec::new();
        let fonts: Vec<&Call> = traits.iter().filter(|(n, _)| *n == "font").map(|(_, c)| *c).collect();
        if !fonts.is_empty() {
            args.push(format!("font = {}", self.text_font(&fonts)));
        }
        for name in ["weight", "leading", "tracking"] {
            let Some(a) = traits.iter().rev().find(|(n, _)| *n == name).and_then(|(_, c)| c.args.first())
            else {
                continue;
            };
            let token = matches!(a.value.kind, ExprKind::ImplicitMember(_) | ExprKind::Str { .. })
                || self.file.checked.swift_tokens.contains_key(&a.value.id);
            if name == "tracking" && !token {
                let points = match &a.value.kind {
                    ExprKind::Int(n) => format!("{n}.0"),
                    _ if matches!(self.ty_of(&a.value), Some(Ty::Int)) => {
                        format!("({}).toDouble()", self.expr(&a.value))
                    }
                    _ => self.expr(&a.value),
                };
                args.push(format!("trackingPoints = {points}"));
            } else {
                args.push(format!("{name} = {}", self.token_or_expr("Text", name, &a.value)));
            }
        }
        args
    }

    /// A text's `.font(…)`s, in order, as one style: a size or a role (`"36"`, `.title`) and a face (`.display`, `.mono`,
    /// the spec's `fontFamily`), each the last written, as the DOM's font size and family are two properties. A font chosen by
    /// a condition (Orbit's `.font(mono ? "mono" : "body-2")`) is the style of each branch, chosen by it: a face in one branch
    /// keeps the size written before it.
    fn text_font(&mut self, fonts: &[&Call]) -> String {
        let values: Vec<&Expr> = fonts.iter().filter_map(|c| c.args.first().map(|a| &a.value)).collect();
        self.font_style(&values, None, None)
    }

    fn font_style(
        &mut self,
        values: &[&Expr],
        mut size: Option<String>,
        mut face: Option<&'static str>,
    ) -> String {
        for (i, value) in values.iter().enumerate() {
            if let ExprKind::Ternary(cond, then, otherwise) = &value.kind
                && !self.file.checked.swift_tokens.contains_key(&value.id)
            {
                let rest = &values[i + 1..];
                let mut then_values = vec![then.as_ref()];
                then_values.extend_from_slice(rest);
                let mut else_values = vec![otherwise.as_ref()];
                else_values.extend_from_slice(rest);
                let cond = self.expr(cond);
                let then = self.font_style(&then_values, size.clone(), face);
                let otherwise = self.font_style(&else_values, size, face);
                return format!("(if ({cond}) {then} else {otherwise})");
            }
            match self.face_of(value) {
                Some(named) => face = Some(named),
                None => size = Some(self.token_or_expr("Text", "font", value)),
            }
        }
        let size = size.unwrap_or_else(|| "Font.body".to_string());
        // A heading is a title: the display face, whatever step it is set in.
        let face = face.or(self.text_heading.then_some("TextFace.display"));
        match face {
            Some(face) => format!("{size}.inFace({face})"),
            None => size,
        }
    }

    /// The first node `e` builds (outside its closures) that the runtime does not draw, and where.
    fn undrawn_node(&self, e: &Expr) -> Option<(String, bloom_lang::Span)> {
        let mut found = None;
        bloom_lang::analysis::walk_expr(e, &mut |node| {
            let bloom_lang::analysis::Node::Expr(x) = node else { return };
            if found.is_some() || !matches!(x.kind, ExprKind::Call(_)) {
                return;
            }
            // The checker's node is the language's even where a constant of the app takes its name
            // (`let EmptyState = EmptyStateView`); a view the app declares under it is its own.
            if let Some(bloom_lang::backend::CallRes::Node(n)) = self.file.checked.calls.get(&x.id)
                && !NODES.contains(n)
                && (!self.decls.views.contains_key(*n) || self.decls.view_aliases.contains_key(*n))
            {
                found = Some((n.to_string(), x.span));
            }
        });
        found
    }

    /// The screen's chrome around `drawn`, the screen's root view (ADR 0004's native host):
    /// `ScreenChrome` with Bloom's floating `TopToolbar`, from the screen's `.title`, `.toolbar`,
    /// `.toolbarLeading` and `.onBack`, or from `.topToolbar(TopToolbar(…))` (its title, a text or a
    /// view, and its own toolbars and `.titleAlign`); `.topToolbar(false)` draws none.
    /// A `TopToolbar(…)` chain's arguments for the runtime's `TopToolbar`, and the scroll edge and presentation it asks of
    /// the screen around it.
    fn top_toolbar_args(&mut self, h: &Chain, indent: usize) -> Vec<String> {
        let mut args: Vec<String> = Vec::new();
        // The bar's own modifiers (`.frame(maxWidth:)`, `.testID`), in one chain.
        let mut bar_mods = String::new();
        if let Some(t) = h.call.args.first() {
            if matches!(self.ty_of(&t.value), Some(Ty::View(_))) {
                let view = self.view_arg(&t.value, indent + 2);
                args.push(format!("titleView = {view}"));
            } else {
                let v = self.expr(&t.value);
                args.push(format!("title = {v}"));
            }
        }
        for (m, c) in &h.mods {
            match *m {
                "toolbar" | "toolbarLeading" => {
                    let slot = if *m == "toolbar" { "toolbar" } else { "leading" };
                    let views = self.toolbar_views(c, indent + 2);
                    args.push(format!("{slot} = {views}"));
                }
                "search" => {
                    let view = self.chrome_views(c, indent + 2);
                    args.push(format!("search = {view}"));
                }
                // `.accessory { … }`: a row under the bar's row (a page's tabs), its room told to the screen (`Chrome.kt`).
                "accessory" => {
                    let views = self.chrome_views(c, indent + 2);
                    args.push(format!("accessory = {views}"));
                }
                // `.frame(maxWidth: W)`: the bar is as wide as the column under it and sits in the middle of the screen, so its title is
                // centred on the column, not on the window.
                "frame" => {
                    bar_mods.push_str(&self.layout_modifier("TopToolbar", "frame", c));
                }
                "titleAlign" => {
                    if let Some(a) = c.args.first() {
                        let v = self.token_or_expr("TopToolbar", "textAlign", &a.value);
                        args.push(format!("titleAlign = {v}"));
                    }
                }
                // `.titleWeight(.bold)`: the title in a weight of Text's `.weight` set (`Weight.bold`, a `FontWeight`).
                "titleWeight" => {
                    if let Some(a) = c.args.first() {
                        let v = self.token_or_expr("TopToolbar", "weight", &a.value);
                        args.push(format!("titleWeight = {v}"));
                    }
                }
                "onBack" => {
                    let action = match c.trailing.as_deref() {
                        Some(cl) => self.closure(cl),
                        None => c.args.first().map(|a| self.expr(&a.value)).unwrap_or_default(),
                    };
                    args.push(format!("onBack = {action}"));
                }
                // `.titleAction("label") { … }`: the whole title (visual, capsule and label) is one button.
                "titleAction" => {
                    let action = match c.trailing.as_deref() {
                        Some(cl) => self.closure(cl),
                        None => c.args.last().map(|a| self.expr(&a.value)).unwrap_or_default(),
                    };
                    if c.trailing.is_some()
                        && let Some(a) = c.args.first()
                    {
                        args.push(format!("titleLabel = {}", self.expr(&a.value)));
                    }
                    args.push(format!("onTitle = {action}"));
                }
                // When the title shows (`.onDock`: as the first sticky row
                // docks under the top toolbar, which turns opaque), and the scrim.
                // The title's visual (an avatar, a cluster of them), drawn with the label:
                // beside it, or above it when the layout is stacked; the label in a glass capsule.
                "titleVisual" => {
                    let views = self.chrome_views(c, indent + 2);
                    args.push(format!("titleVisual = {views}"));
                }
                // `.subtitle(…)`: the line under the name, in the title's capsule. A text is passed as a lambda that
                // the line reads itself, so a status that changes ("Thinking…") recomposes the line and not the bar; a
                // view takes the line's place as it is.
                "subtitle" => {
                    if let Some(a) = c.args.first() {
                        if matches!(self.ty_of(&a.value), Some(Ty::View(_))) {
                            let view = self.view_arg(&a.value, indent + 2);
                            args.push(format!("subtitleView = {view}"));
                        } else {
                            let v = self.expr(&a.value);
                            args.push(format!("subtitle = {{ {v} }}"));
                        }
                    }
                }
                "titleLayout" | "titleAppearance" => {
                    if let Some(a) = c.args.first() {
                        let v = self.token_or_expr("TopToolbar", m, &a.value);
                        args.push(format!("{m} = {v}"));
                    }
                }
                // `.tone(.onImage)`: the toolbar floats over a picture (`Chrome.kt`'s `TopToolbarTone`).
                "tone" => {
                    if let Some(a) = c.args.first() {
                        let v = self.token_or_expr("TopToolbar", "tone", &a.value);
                        args.push(format!("tone = {v}"));
                    }
                }
                "titleReveal" | "scrollEdge" => {
                    if let Some(a) = c.args.first() {
                        let v = self.token_or_expr("TopToolbar", m, &a.value);
                        args.push(format!("{m} = {v}"));
                    }
                }
                "backLabel" => {
                    if let Some(a) = c.args.first() {
                        let v = self.expr(&a.value);
                        args.push(format!("backLabel = {v}"));
                    }
                }
                // `TopToolbar(…).navigationBarBackButtonHidden()`: this toolbar draws no Back of the stack's.
                "navigationBarBackButtonHidden" => {
                    let v = c.args.first().map_or_else(|| "true".to_string(), |a| self.expr(&a.value));
                    args.push(format!("backHidden = {v}"));
                }
                // `.titleDisplay(.large)`: the large title is the screen's first row and the bar's title fades in as it scrolls under the bar
                // (`Chrome.kt`'s `TitleDisplay`), as the DOM and SwiftUI draw it; a token written or computed (`large ? .large : .inline`).
                "titleDisplay" => {
                    if let Some(a) = c.args.first() {
                        let v = self.token_or_expr("TopToolbar", "titleDisplay", &a.value);
                        if v != "TitleDisplay.inline" {
                            args.push(format!("titleDisplay = {v}"));
                        }
                    }
                }
                "presentation" => {
                    if let Some(a) = c.args.first() {
                        let v = self.token_or_expr("TopToolbar", "presentation", &a.value);
                        if v != "TopToolbarPresentation.floating" {
                            args.push(format!("presentation = {v}"));
                        }
                    }
                }
                // Android draws the top toolbar inside its screen.
                "inPage" => {}
                // The bar's title is a heading for TalkBack (`Chrome.kt`'s `TopToolbar`), which has no levels: the level a page gives its bar's
                // title (2 under a page whose own title is its level-1 heading, the web's `<h1>`) keeps it one, and `none` takes it off.
                "headingLevel" => {
                    if let Some(a) = c.args.first() {
                        args.push(format!("headingLevel = {}", self.expr(&a.value)));
                    }
                }
                // A bar drawn in the page pads by nothing on Android (the screen's chrome owns the status bar), as
                // `.safeArea(false)` asks. `.safeArea(true)` (a bar that pads by the device's whole safe area, a full-screen sheet's) is the
                // screen's: its chrome draws the bar below the status bar (`ScreenChrome`'s `topToolbarSafeArea`, read where the screen is emitted).
                "safeArea" => {} // ScreenChrome owns the top inset, including bound Bool values.
                "testID" => bar_mods.push_str(&self.layout_modifier("TopToolbar", "testID", c)),
                // `.id(key)`: the bar's identity, its test tag (the DOM's `data-bl-id`, a `BottomBar`'s `.id` here), the key written as text.
                "id" if let [a] = c.args.as_slice() => {
                    let key = self.expr(&a.value);
                    let key = if matches!(self.ty_of(&a.value), Some(Ty::Str)) {
                        key
                    } else {
                        format!("({key}).toString()")
                    };
                    bar_mods.push_str(&format!(".bloomTestID({key})"));
                }
                other => {
                    self.unsupported(
                        c.callee.span,
                        format!("the top toolbar's `.{other}` on the native host"),
                    );
                }
            }
        }
        if !bar_mods.is_empty() {
            args.push(format!("modifier = Modifier{bar_mods}"));
        }
        // A toolbar that names no `.backLabel` names its Back with Bloom's word, in the person's language (`bloomui`'s lowering on the web).
        if !args.iter().any(|a| a.starts_with("backLabel = ")) && !self.decls.views.contains_key("TopToolbar")
        {
            args.push("backLabel = String__common(CommonString.back)".into());
        }
        args
    }

    fn screen_chrome(&mut self, root: &str, mods: &[(&str, &Call)], drawn: String, indent: usize) -> String {
        let p = pad(indent);
        let mut args: Vec<String> = Vec::new();
        let mut none = false;
        let mut toolbar_view: Option<String> = None;
        // `.screenScroll(…)`: who scrolls the screen. `auto` (the default) is the screen's own
        // viewport: a stack at its root scrolls in a `ScrollView`, which keeps the chrome's room at
        // either end (a list at the root scrolls itself). A bounded canvas keeps its own
        // scroll views below an inset toolbar, even once their content is moving.
        let mut scrolls = root == "VStack";
        let mut scroll_asked = false;
        let mut stack_scroll = None;
        // The screen's own arguments (not its top toolbar's): `.ownScreen()` and `.screenBackground(…)`.
        let mut own: Vec<String> = Vec::new();
        for (name, call) in mods {
            match *name {
                // A surface of its own (a reel's player): drawn as it is, under the status bar, with
                // no chrome. `.ownScreen(false)` keeps the screen.
                "ownScreen" => {
                    let v = call.args.first().map_or_else(|| "true".to_string(), |a| self.expr(&a.value));
                    own.push(format!("ownScreen = {v}"));
                }
                "screenBackground" => {
                    if let Some(a) = call.args.first() {
                        let v = self.token_or_expr("Text", "foregroundStyle", &a.value);
                        own.push(format!("background = {v}"));
                    }
                }
                // `.underlay(view)`: a layer behind the whole screen, its toolbars included (a wallpaper).
                "underlay" => {
                    let view = self.bottom_toolbar_view(call, indent + 1);
                    own.push(format!("underlay = {view}"));
                }
                // `.bottomToolbar(.reply(…))`: what the screen asks of the app's one bottom toolbar (a `BottomToolbarMode`, the
                // toolbar contract §10). The screen hands it to its chrome, which tells the stack the mode of its route; the
                // stack's toolbar morphs to it.
                "bottomToolbar"
                    if call.trailing.is_none()
                        && call.args.len() == 1
                        && self.is_bottom_toolbar_mode(&call.args[0].value) =>
                {
                    let mode = self.expr(&call.args[0].value);
                    own.push(format!("bottomToolbarMode = {mode}"));
                }
                // `.bottomToolbar { … }`: the screen's own bar at its foot (a sign-in banner, a compose
                // screen's Publish row), over the content, which keeps its room clear. It takes the tabs'
                // place unless its options say `tabs: true` (Gemies' chat composer over its tab bar). Its
                // options (placement, keyboard) are the web's and React Native's.
                "bottomToolbar" => {
                    if let Some(options) = call.args.get(1) {
                        if let ExprKind::Record(entries) = &options.value.kind {
                            for entry in entries {
                                if let RecordEntry::Field { key, value } = entry {
                                    let (field, ty, fallback) = match key.name.as_str() {
                                        "placement" => ("bottomToolbarPlacement", "ChromePlacement", "inset"),
                                        "scrollEdge" => ("bottomToolbarScrollEdge", "ScrollEdge", "auto"),
                                        "foot" => ("bottomToolbarFoot", "ChromeFoot", "inset"),
                                        // `scope: "panel"`: at the foot of the view's panel, which on a phone is its screen.
                                        "scope" => continue,
                                        // `role: "bar"`: the shell's bottom bar, which on the web reserves the edge above it and the page's clearance
                                        // (`nodes.css`). A phone's screen already keeps the room of the bar it measures; the reservation is the web shell's.
                                        "role" => continue,
                                        "keyboard" => {
                                            ("bottomToolbarKeyboard", "BottomToolbarKeyboard", "hide")
                                        }
                                        // `keyboardGap: 8`: the room the bar keeps from the keyboard it follows, in points.
                                        "keyboardGap" => {
                                            let gap = self.expr(value);
                                            own.push(format!("bottomToolbarKeyboardGap = {gap}"));
                                            continue;
                                        }
                                        // `tabs: true`: the app's tabs stay under the screen's own bar (a chat's composer over the tab
                                        // bar); without it the bar takes the tabs' place.
                                        "tabs" => {
                                            let tabs = self.expr(value);
                                            own.push(format!("bottomToolbarTabs = {tabs}"));
                                            continue;
                                        }
                                        _ => {
                                            self.unsupported(
                                                value.span,
                                                format!("bottom toolbar option `{}`", key.name),
                                            );
                                            continue;
                                        }
                                    };
                                    let choice = match crate::sheet::toolbar_choice(&key.name, value) {
                                        Ok(choice) => choice,
                                        Err(message) => {
                                            self.unsupported(value.span, message);
                                            continue;
                                        }
                                    };
                                    let value = choice.render(
                                        &mut |e| self.expr(e),
                                        &|token| format!("{ty}.{token}"),
                                        &|value| if ty == "ChromePlacement" {
                                            format!("(if ({value} == \"overlay\") ChromePlacement.overlay else ChromePlacement.inset)")
                                        } else {
                                            format!("(({value}).let {{ token -> {ty}.entries.firstOrNull {{ it.name == token }} ?: {ty}.{fallback} }})")
                                        },
                                        true,
                                    );
                                    own.push(format!("{field} = {value}"));
                                } else {
                                    self.unsupported(
                                        entry.value().span,
                                        "spread screen bottom toolbar options",
                                    );
                                }
                            }
                        } else {
                            self.unsupported(
                                options.value.span,
                                "screen bottom toolbar options outside a record literal",
                            );
                        }
                    }
                    let view = self.bottom_toolbar_view(call, indent + 1);
                    own.push(format!("bottomToolbar = {view}"));
                }
                // `.topToolbarPlacement(.overlay)`: the top toolbar paints over the content, which starts at
                // the screen's top (a profile's banner under it); a list's sticky rows still pin
                // below it.
                "topToolbarPlacement" => {
                    if let Some(a) = call.args.first() {
                        let v = self.token_or_expr("Screen", "topToolbarPlacement", &a.value);
                        own.push(format!("topToolbarPlacement = {v}"));
                    }
                }
                "screenScroll" => {
                    scroll_asked = true;
                    if let Some(value) = call.args.first().map(|a| &a.value) {
                        if let ExprKind::ImplicitMember(m) = &value.kind {
                            if m.name.as_str() == "none" {
                                own.push("boundedCanvas = true".into());
                            }
                            scrolls = root == "VStack" && m.name.as_str() == "auto";
                        } else {
                            // A shared panel can choose between a reading viewport and a fixed tool row.
                            // A stack consults the mode twice. Evaluate the caller's expression only once.
                            let mode = self.expr(value);
                            let class = token_set_class("screenScroll");
                            let mode = if root == "VStack" {
                                self.fresh += 1;
                                let name = format!("c{}", self.fresh);
                                stack_scroll = Some((mode, name.clone()));
                                name
                            } else {
                                mode
                            };
                            own.push(format!("boundedCanvas = {mode} == {class}.none"));
                            scrolls = false;
                        }
                    }
                }
                "title" => {
                    if let Some(a) = call.args.first() {
                        let v = self.expr(&a.value);
                        args.push(format!("title = {v}"));
                    }
                }
                // `.subtitle(…)`: the line under the screen's title, as the `TopToolbar(…)`'s own (below).
                "subtitle" => {
                    if let Some(a) = call.args.first() {
                        if matches!(self.ty_of(&a.value), Some(Ty::View(_))) {
                            let view = self.view_arg(&a.value, indent + 2);
                            args.push(format!("subtitleView = {view}"));
                        } else {
                            let v = self.expr(&a.value);
                            args.push(format!("subtitle = {{ {v} }}"));
                        }
                    }
                }
                "toolbar" | "toolbarLeading" => {
                    let slot = if *name == "toolbar" { "toolbar" } else { "leading" };
                    let views = self.toolbar_views(call, indent + 2);
                    args.push(format!("{slot} = {views}"));
                }
                "onBack" => {
                    let action = match call.trailing.as_deref() {
                        Some(c) => self.closure(c),
                        None => call.args.first().map(|a| self.expr(&a.value)).unwrap_or_default(),
                    };
                    args.push(format!("onBack = {action}"));
                }
                // `.scrollEdge(…)`: the floating top toolbar's scrim over the content scrolled under it.
                "scrollEdge" => {
                    if let Some(a) = call.args.first() {
                        let v = self.token_or_expr("Screen", "scrollEdge", &a.value);
                        args.push(format!("scrollEdge = {v}"));
                    }
                }
                // `.backLabel(…)`: the back button's accessible name (over the toolbar's default, read before it).
                "backLabel" => {
                    if let Some(a) = call.args.first() {
                        let v = self.expr(&a.value);
                        args.retain(|a| !a.starts_with("backLabel = "));
                        args.push(format!("backLabel = {v}"));
                    }
                }
                // `.navigationBarBackButtonHidden()`: a pushed screen draws no Back of its own.
                "navigationBarBackButtonHidden" => {
                    let v = call.args.first().map_or_else(|| "true".to_string(), |a| self.expr(&a.value));
                    // The top toolbars within the screen draw no Back of the stack's either (`ScreenChrome`'s `backHidden`).
                    own.push(format!("backHidden = {v}"));
                    args.push(format!("backHidden = {v}"));
                }
                "topToolbar" => match call.args.first().map(|a| &a.value) {
                    Some(v) if matches!(&v.kind, ExprKind::Bool(false)) => none = true,
                    Some(v) if matches!(&v.kind, ExprKind::Bool(true)) => {}
                    Some(v) => match unwind(v) {
                        Some(h) if h.name == "TopToolbar" => {
                            // `.safeArea(true)`: the bar pads by the device's safe area wherever it is (a full-screen sheet's, which owes
                            // the status bar nothing of its own): the screen draws it below the status bar and its content below the bar.
                            if let Some((_, call)) = h.mods.iter().find(|(name, _)| *name == "safeArea") {
                                // A floating panel can opt out dynamically. Omission
                                // still inherits the containing screen's safe edge.
                                let safe = call
                                    .args
                                    .first()
                                    .map_or_else(|| "true".to_string(), |a| self.expr(&a.value));
                                own.push(format!("topToolbarSafeArea = {safe}"));
                            }
                            // The screen's own `.backLabel` (read before it) names the Back over the toolbar's default.
                            let named = args.iter().any(|a| a.starts_with("backLabel = "));
                            let bar = self.top_toolbar_args(&h, indent);
                            args.extend(
                                bar.into_iter().filter(|a| !(named && a.starts_with("backLabel = "))),
                            );
                        }
                        // A view that is the screen's top toolbar (`.topToolbar(toolbar())`, a function that returns one): drawn in
                        // the toolbar's place.
                        _ if matches!(self.ty_of(v), Some(Ty::View(_))) => {
                            toolbar_view = Some(self.view_arg(v, indent + 1));
                        }
                        _ => {
                            self.unsupported(
                                v.span,
                                "a `.topToolbar` other than `false` or a `TopToolbar(…)` on the native host",
                            );
                        }
                    },
                    None => {}
                },
                other => {
                    self.unsupported(
                        call.callee.span,
                        format!("`.{other}` (the screen's chrome) on the native host"),
                    );
                }
            }
        }
        // A screen whose only chrome modifiers are its own (`.ownScreen()`, `.screenBackground`,
        // `.bottomToolbar`) draws no top toolbar.
        let chromed = mods.iter().any(|(n, _)| {
            !matches!(
                *n,
                "ownScreen"
                    | "screenBackground"
                    | "bottomToolbar"
                    | "underlay"
                    | "topToolbarPlacement"
                    | "screenScroll"
                    | "scrollEdge"
            )
        });
        let top_toolbar = if none || !chromed {
            "null".to_string()
        } else if let Some(view) = toolbar_view {
            view
        } else {
            format!(
                "{{
{p}  TopToolbar({})
{p}}}",
                args.join(", ")
            )
        };
        // A root stack that holds a scroll that grows (`VStack { Header(); ScrollView { … }.grow() }`) is already the screen's canvas: the list
        // takes what the header leaves, and wrapped in a second vertical scroll it would have no height (it draws nothing). A list without
        // `.grow()` under other views is the screen's scroll as before (`virtual_list_in_screen`). `.screenScroll(.auto)` asks for the wrapper by name.
        // So is one that holds a list that pages (`.scrollTargetBehavior(.paging)`, a reel a page): each page is the screen's height, which a
        // vertical scroll around it would make unbounded (pages of no height, nothing drawn or played).
        let holds_scroll = !scroll_asked && {
            let child = pad(indent + 1);
            drawn.contains(", paging = true")
                || drawn.lines().any(|l| {
                    l.strip_prefix(child.as_str())
                        .is_some_and(|rest| rest.starts_with("ScrollView(") && rest.contains("weight("))
                })
        };
        let drawn = if scrolls && !holds_scroll {
            let inner: String = drawn.lines().map(|l| format!("  {l}\n")).collect();
            format!("{p}ScrollView {{\n{inner}{p}}}\n")
        } else {
            drawn
        };
        let inner: String = drawn.lines().map(|l| format!("  {l}\n")).collect();
        let own: String = own.iter().map(|a| format!(", {a}")).collect();
        let screen = format!("ScreenChrome(topToolbar = {top_toolbar}{own})");
        if let Some((mode, name)) = stack_scroll {
            let class = token_set_class("screenScroll");
            let body = format!("{name}Body");
            let nested: String = inner.lines().map(|l| format!("  {l}\n")).collect();
            return format!(
                "{p}val {name} = {mode}\n{p}{screen} {{\n{p}  val {body}: @Composable () -> Unit = {{\n{nested}{p}  }}\n{p}  if ({name} == {class}.auto) ScrollView {{ {body}() }} else {body}()\n{p}}}\n"
            );
        }
        format!("{p}{screen} {{\n{inner}{p}}}\n")
    }

    /// Whether `.bottomToolbar(value)`'s value is a `BottomToolbarMode` (`.reply(…)`, `reel ? .docked : .tabs`), not a view.
    fn is_bottom_toolbar_mode(&self, value: &Expr) -> bool {
        self.ty_of(value).is_some_and(|ty| {
            strip_type_args(self.bloom_name(ty).trim_end_matches('?')) == "BottomToolbarMode"
        })
    }

    /// A toolbar's views (`.toolbar { … }` or `.toolbar(a, b)`), as a composable lambda.
    /// `.bottomToolbar`'s view, its trailing closure or its first argument, as a composable lambda.
    fn bottom_toolbar_view(&mut self, call: &Call, indent: usize) -> String {
        let p = pad(indent);
        let mut inner = String::new();
        if let Some(c) = call.trailing.as_deref() {
            self.scopes.push("other");
            inner.push_str(&self.view_block(&c.body, indent + 1, None));
            self.scopes.pop();
        } else if let Some(a) = call.args.first() {
            // A view, or one the program holds (`main.bottomToolbar(footer, …)`), drawn as a view statement draws it.
            inner.push_str(&self.view_stmt(&a.value, indent + 1, None));
        }
        format!("{{\n{inner}{p}}}")
    }

    /// A top toolbar's item slot: its views as [`Self::chrome_views`] draws them, an `if` with no `else` written directly in it appearing and
    /// leaving with a motion (`ToolbarItemPresence`).
    fn toolbar_views(&mut self, call: &Call, indent: usize) -> String {
        let outer = self.toolbar_items.replace(indent + 1);
        let views = self.chrome_views(call, indent);
        self.toolbar_items = outer;
        views
    }

    fn chrome_views(&mut self, call: &Call, indent: usize) -> String {
        let p = pad(indent);
        let mut inner = String::new();
        if let Some(c) = call.trailing.as_deref() {
            self.scopes.push("row");
            inner.push_str(&self.view_block(&c.body, indent + 1, None));
            self.scopes.pop();
        }
        for a in &call.args {
            inner.push_str(&self.view_stmt(&a.value, indent + 1, None));
        }
        format!("{{\n{inner}{p}}}")
    }

    /// In a `ViewModifier`'s body, `content` with its modifiers (`content.padding(.md)`): the
    /// wrapped view, drawn with them.
    fn content_expr(&mut self, e: &Expr, indent: usize, outer: Option<&str>) -> Option<String> {
        let content = self.modifier_content.clone()?;
        let mut mods = Vec::new();
        let mut at = e;
        loop {
            match &at.kind {
                ExprKind::Call(call) => match &call.callee.kind {
                    ExprKind::Field(inner, name) => {
                        mods.push((name.name.as_str(), call));
                        at = inner;
                    }
                    _ => return None,
                },
                ExprKind::Name(n) if kw(n) == content => break,
                ExprKind::Paren(inner) => at = inner,
                _ => return None,
            }
        }
        mods.reverse();
        let mut layout = Vec::new();
        for (name, call) in mods {
            if universal(name) {
                layout.push(self.layout_modifier("content", name, call));
            } else {
                self.unsupported(call.callee.span, format!("`.{name}` on a modifier's content"));
            }
        }
        in_compose_order(&mut layout);
        let modifier = format!("{}{}", outer.unwrap_or("Modifier"), layout.concat());
        Some(format!("{}{content}({modifier})\n", pad(indent)))
    }

    fn is_local_view_fn(&self, name: &str) -> bool {
        // A view's own `func row(…) -> some View` (emitted as a local @Composable function).
        !name.is_empty() && name.chars().next().is_some_and(|c| c.is_lowercase())
    }

    /// A press's action given by name (`.onPress(openAbout)`): a view's own `func` is a local
    /// Kotlin function, which is not a value, so it is called from a lambda (`{ openAbout() }`),
    /// in the view's coroutine scope when it is `async`. Any other action (a closure, a
    /// closure-typed prop, a program function's `::f`) is passed as it is.
    fn press_action(&mut self, e: &Expr) -> String {
        // `.onPress(c ? none : openAbout)`, `.onPress(c ? openA : openB)`: each branch a press of its
        // own (a handler by name wrapped in a lambda), `none` no press; a lambda branch is
        // parenthesised.
        if let ExprKind::Ternary(c, a, b) = &e.kind {
            let branch = |me: &mut Self, e: &Expr| match &e.kind {
                ExprKind::None => "null".to_string(),
                _ => lambda_value(me.press_action(e)),
            };
            let cond = self.expr(c);
            let (a, b) = (branch(self, a), branch(self, b));
            return format!("(if ({cond}) {a} else {b})");
        }
        let text = self.expr(e);
        let handler = self
            .local_of(e)
            .and_then(|l| self.file.checked.locals.get(l))
            .is_some_and(|l| matches!(l.kind, bloom_lang::backend::LocalKind::Handler));
        let (name, is_async) = match (&e.kind, self.ty_of(e)) {
            (ExprKind::Name(n), Some(Ty::Fn(f))) if handler && f.params.is_empty() => (kw(n), f.is_async),
            _ => return text,
        };
        // Called by its own name: as a value it would be its reference (`::openAbout`).
        if is_async {
            self.needs_scope = true;
            format!("{{ bloomScope.launch {{ {name}() }} }}")
        } else {
            format!("{{ {name}() }}")
        }
    }

    /// `.when(on) { v in v.padding(4) }` on a `Bool`: the variant's layout modifiers while `on`
    /// holds (`.then(if (on) Modifier… else Modifier)`). A breakpoint is the window's width, `.dark`
    /// and `.light` the scheme it is drawn in, and `.hovered` and `.focused` the view's state
    /// (`bloomViewStates`); another condition the view settles as it renders (`.pressed`) is
    /// reported until the runtime has it.
    ///
    /// With `paints`, the variant's background is drawn over the view's own (the DOM's: one element, one background, the
    /// variant's in its place): it is pushed there as a variant of its own, for the chain to draw inside the view's own
    /// background, and the rest is returned.
    fn bool_variant(
        &mut self,
        node: &str,
        call: &Call,
        hidden_chain: &mut Option<String>,
        paints: Option<&mut Vec<String>>,
    ) -> Option<String> {
        // A breakpoint (`.lg`: the window is at least that wide, the web's min-width media query at the same
        // rung) is the window's width in dp; the schemes and states are reported until the runtime has them.
        let mut settled = None;
        if let Some(condition) = condition_token(call) {
            match (breakpoint_width(condition), view_state(condition)) {
                (Some(width), _) => settled = Some(format!("Environment.windowWidthDp >= {width}")),
                // The scheme the view is drawn in (`ColorScope`'s, the app's).
                (None, None) if condition == "dark" => settled = Some("LocalDark.current".to_string()),
                (None, None) if condition == "light" => settled = Some("!LocalDark.current".to_string()),
                // A pointer over the view, a key's focus on it: what its chain's `bloomViewStates` follows.
                (None, Some(state)) => {
                    if !self.view_states.contains(&state) {
                        self.view_states.push(state);
                    }
                    settled = Some(format!("bloomViewState.{state}"));
                }
                (None, None) => {
                    self.unsupported(
                        call.callee.span,
                        format!("`.when(\"{condition}\")` (a variant the view settles as it renders)"),
                    );
                    return None;
                }
            }
        }
        let Some(mods) = variant_mods(call) else {
            self.unsupported(
                call.callee.span,
                "a `.when(…)` whose variant is not one chain on its parameter",
            );
            return None;
        };
        let on = match settled {
            Some(on) => on,
            None => self.expr(&call.args.first()?.value),
        };
        let mut layout = Vec::new();
        let mut paint = Vec::new();
        for (name, inner) in mods {
            if self.untyped_variant(inner, true) {
                continue;
            }
            if name == "hidden" && !node_owns(node, "hidden") {
                let value = inner.args.first().map_or_else(|| "true".to_string(), |a| self.expr(&a.value));
                let before = hidden_chain.take().unwrap_or_else(|| "false".to_string());
                *hidden_chain = Some(format!("if ({on}) {value} else ({before})"));
            } else if universal(name) && !node_owns(node, name) {
                // The checker leaves the variant's `v` untyped: a token written as text
                // (`v.background("background/80")`, `.zIndex("floating")`) is the parameter's token.
                self.text_tokens = true;
                let modifier = self.layout_modifier(node, name, inner);
                self.text_tokens = false;
                if name == "background" && paints.is_some() {
                    paint.push(modifier);
                } else {
                    layout.push(modifier);
                }
            } else {
                // The node's own (`v.font("48")`): its argument while `on` holds (`node`).
                self.node_variants.push((on.clone(), name.to_string(), inner.clone()));
            }
        }
        if let Some(paints) = paints
            && !paint.is_empty()
        {
            paint.reverse();
            paints.push(format!(".then(if ({on}) Modifier{} else Modifier)", paint.concat()));
        }
        if layout.iter().all(String::is_empty) {
            return None;
        }
        in_compose_order(&mut layout);
        Some(format!(".then(if ({on}) Modifier{} else Modifier)", layout.concat()))
    }

    /// Report a modifier token that reaches the emitter as a plain string, since the runtime
    /// would read it as no length. With `named`, a string that names a token
    /// (`"background/80"`, `"floating"`: [token_text]) is read as one and not reported.
    fn untyped_variant(&mut self, call: &Call, named: bool) -> bool {
        let untyped = call.args.iter().find(|a| {
            matches!(&a.value.kind, ExprKind::Str { parts, .. } if match parts.as_slice() {
                [StrPart::Text(t)] => !(named && token_text(t)),
                _ => false,
            }) && !matches!(self.ty_of(&a.value), Some(Ty::Strings(set)) if set.token)
                && !self.file.checked.swift_tokens.contains_key(&a.value.id)
        });
        let Some(a) = untyped else { return false };
        let span = a.value.span;
        self.unsupported(span, "a token in a `.when(…)` variant, until the checker types the variant's view");
        true
    }

    /// A drag or pinch shares one gesture across its callbacks (`LayerGestures.kt`).
    /// A drag's axis is `.drag(.horizontal) { … }`'s first argument.
    fn gesture_modifier(&mut self, mods: &[(&str, &Call)], pinch: bool, moving: &str, ended: &str) -> String {
        let handler = |this: &mut Self, name: &str| -> Option<String> {
            let (_, call) = mods.iter().find(|(n, _)| *n == name)?;
            Some(match call.trailing.as_deref() {
                Some(c) => this.closure(c),
                None => call.args.last().map(|a| this.expr(&a.value))?,
            })
        };
        let mut args = Vec::new();
        if !pinch
            && let Some((_, call)) = mods.iter().find(|(n, _)| *n == moving)
            && call.trailing.is_some()
            && let Some(a) = call.args.first()
        {
            let axis = self.file.checked.swift_tokens.get(&a.value.id).cloned().or(match &a.value.kind {
                ExprKind::ImplicitMember(m) => Some(m.name.clone()),
                ExprKind::Str { parts, .. } => match parts.as_slice() {
                    [StrPart::Text(t)] => Some(t.clone()),
                    _ => None,
                },
                _ => None,
            });
            match axis.as_deref() {
                Some(axis @ ("horizontal" | "vertical")) => args.push(format!("axis = \"{axis}\"")),
                Some(_) => {
                    self.unsupported(a.value.span, "a drag's axis other than `.horizontal` or `.vertical`");
                }
                None => args.push(format!("axis = {}", self.expr(&a.value))),
            }
        }
        // `.mouseDrags(false)`: a mouse never starts the drag (`LayerGestures.kt`'s `mouse`).
        if !pinch && let Some((_, call)) = mods.iter().find(|(n, _)| *n == "mouseDrags") {
            let value = call.args.first().map_or_else(|| "true".to_string(), |a| self.expr(&a.value));
            args.push(format!("mouse = {value}"));
        }
        if !pinch && let Some((_, call)) = mods.iter().find(|(n, _)| *n == "dragFromScrollTop") {
            let value = call.args.first().map_or_else(|| "true".to_string(), |a| self.expr(&a.value));
            args.push(format!("fromScrollTop = {value}"));
        }
        if pinch && let Some(action) = handler(self, "onPinchBegan") {
            args.push(format!("onBegan = {action}"));
        }
        if let Some(action) = handler(self, moving) {
            args.push(format!("onChange = {action}"));
        }
        if let Some(action) = handler(self, ended) {
            args.push(format!("onEnded = {action}"));
        }
        format!(".bloom{}({})", if pinch { "Pinch" } else { "Drag" }, args.join(", "))
    }

    fn layout_modifier(&mut self, node: &str, name: &str, call: &Call) -> String {
        // `.background(.card, .center)`: a colour fills the whole box, which its alignment does not place (it places a view
        // background, the web's `background-position`): the colour alone. It was written as the fill's corner, and kotlinc refused it.
        if name == "background"
            && let [color, alignment] = call.args.as_slice()
            && color.label.is_none()
            && alignment.label.is_none()
            && !matches!(self.ty_of(&color.value), Some(Ty::View(_)))
        {
            let mut colour = call.clone();
            colour.args.truncate(1);
            return self.layout_modifier(node, name, &colour);
        }
        // `.allowsHitTesting(false)`; `.children` is the view's presses and its children's, as `true`.
        if name == "allowsHitTesting" {
            let v = match call.args.first().map(|a| &a.value) {
                None => "true".to_string(),
                Some(Expr { kind: ExprKind::ImplicitMember(m), .. }) if m.name == "children" => {
                    "true".to_string()
                }
                Some(e) => self.expr(e),
            };
            return format!(".bloomAllowsHitTesting({v})");
        }
        // `.accessibilityState({ checked: on, selected: s })` (the spec's object, React Native's): its keys as the runtime's
        // parameters, as the labelled form (`.accessibilityState(checked: on)`) passes them.
        if name == "accessibilityState"
            && let [a] = call.args.as_slice()
            && a.label.is_none()
            && let ExprKind::Record(entries) = &a.value.kind
        {
            let mut args = Vec::new();
            for entry in entries {
                match entry {
                    RecordEntry::Field { key, value }
                        if matches!(
                            key.name.as_str(),
                            "selected" | "checked" | "expanded" | "busy" | "disabled" | "current"
                        ) =>
                    {
                        args.push(format!("{} = {}", key.name, self.expr(value)));
                    }
                    RecordEntry::Field { key, .. } => {
                        self.unsupported(key.span, format!("the accessibility state `{}`", key.name));
                    }
                    RecordEntry::Spread(value) => {
                        self.unsupported(value.span, "a spread accessibility state");
                    }
                }
            }
            return format!(".bloomAccessibilityState({})", args.join(", "));
        }
        // `.disabled(busy)`: no input, at Bloom's disabled opacity (`DISABLED_OPACITY`).
        if name == "disabled" {
            let v = call.args.first().map_or_else(|| "true".to_string(), |a| self.expr(&a.value));
            return format!(".bloomDisabled({v})");
        }
        // A stack's immediate children use its RowScope or ColumnScope. A slot passed to another
        // view has no such scope: carry its FlexItem data to the actual parent, which may be a stack.
        // `.flex("1")`, `.flex(.auto)`: the spec's flex tokens as grow and shrink (`scales.flex`:
        // `1`, `auto` and `grow` grow, `initial` only shrinks, `none` does neither).
        // `.flex(2)`, `.flex(share)`: a weight in the stack (Compose's `RowScope`/`ColumnScope` `weight`), twice a `.flex(1)` sibling's
        // share of the room left, as CSS's `flex: 2`.
        if name == "flex"
            && let Some(a) = call.args.first()
            && (matches!(a.value.kind, ExprKind::Int(_) | ExprKind::Float(_))
                || matches!(self.ty_of(&a.value), Some(Ty::Int | Ty::Float)))
        {
            let weight =
                if matches!(self.scopes.last(), Some(&"row" | &"column")) { "weight" } else { "bloomGrow" };
            return match &a.value.kind {
                // No share: Compose refuses a weight that is not positive.
                ExprKind::Int(n) if *n <= 0 => String::new(),
                ExprKind::Float(n) if *n <= 0.0 => String::new(),
                ExprKind::Int(n) => format!(".{weight}({n}f)"),
                ExprKind::Float(n) => format!(".{weight}({n}f)"),
                _ => format!(".{weight}(({}).toFloat().coerceAtLeast(0.0001f))", self.expr(&a.value)),
            };
        }
        // `.flex(v)` of a `Flex` value: its token read where it is drawn, as a written one is read here.
        if name == "flex"
            && let Some(a) = call.args.first()
            && !matches!(&a.value.kind, ExprKind::ImplicitMember(_))
            && !matches!(&a.value.kind, ExprKind::Str { parts, .. } if matches!(parts.as_slice(), [StrPart::Text(_)]))
        {
            let v = self.expr(&a.value);
            let (grow, shrink) = match self.scopes.last() {
                Some(&"column") => ("weight(1f)", "weight(1f, fill = false)"),
                Some(&"row") => ("weight(1f)", "flexShrink(1f)"),
                _ => ("bloomGrow()", "flexShrink(1f)"),
            };
            return format!(
                ".then(when (({v}).token) {{ \"1\", \"auto\", \"grow\" -> Modifier.{grow}; \"initial\" -> Modifier.{shrink}; else -> Modifier }})"
            );
        }
        let name = if name == "flex" {
            let token = call.args.first().and_then(|a| match &a.value.kind {
                ExprKind::Str { parts, .. } => match parts.as_slice() {
                    [StrPart::Text(t)] => Some(t.clone()),
                    _ => None,
                },
                ExprKind::ImplicitMember(m) => Some(m.name.clone()),
                _ => None,
            });
            match token.as_deref() {
                Some("1" | "one" | "auto" | "grow") => "grow",
                Some("initial") => "shrink",
                Some("none") => return String::new(),
                _ => {
                    self.unsupported(call.callee.span, "`.flex` other than a token of `scales.flex`");
                    return String::new();
                }
            }
        } else {
            name
        };
        if matches!(name, "grow" | "shrink") {
            // Outside a stack's scope (the root of a view a helper function returns, a slot its owner draws, e.g. a search in a
            // toolbar row) the view still lays out in whatever stack draws it: its grow and its shrink are the stacks' own parent
            // data (`FlexItem`), which `FlexRow`, `FlexColumn` and `FlexWrapRow` read wherever the view is. A shrink is a row's
            // factor there, which a column gives way by as it gives way by its own shrink.
            let lexical = matches!(self.scopes.last(), Some(&"row" | &"column"));
            if name == "grow" {
                return if lexical { ".weight(1f)" } else { ".bloomGrow()" }.into();
            }
            // In a row, React Native's flex-shrink (the runtime's `FlexRow`): `.first` gives way
            // before `.normal`. In a column only shrinking children take a weight.
            // A `Shrink` value: its token read where it is drawn.
            if let Some(a) = call.args.first()
                && !matches!(&a.value.kind, ExprKind::ImplicitMember(_))
            {
                let v = self.expr(&a.value);
                return if self.scopes.last() != Some(&"column") {
                    format!(
                        ".flexShrink(when (({v}).token) {{ \"first\" -> 10f; \"never\", \"none\" -> 0f; else -> 1f }})"
                    )
                } else {
                    format!(
                        ".then(when (({v}).token) {{ \"never\", \"none\" -> Modifier.flexShrink(0f); else -> Modifier.weight(1f, fill = false) }})"
                    )
                };
            }
            if self.scopes.last() != Some(&"column") {
                let factor = match call.args.first().map(|a| &a.value.kind) {
                    Some(ExprKind::ImplicitMember(m)) if m.name == "first" => "10f",
                    Some(ExprKind::ImplicitMember(m)) if m.name == "never" || m.name == "none" => "0f",
                    _ => "1f",
                };
                return format!(".flexShrink({factor})");
            }
            // A nonshrinking frame keeps its fixed height even in a smaller clipping column.
            // It must not take a weight away from a growing sibling (a sidebar's list).
            if matches!(call.args.first().map(|a| &a.value.kind), Some(ExprKind::ImplicitMember(m)) if m.name == "never" || m.name == "none")
            {
                return ".flexShrink(0f)".into();
            }
            return ".weight(1f, fill = false)".into();
        }
        // `.basis(length)`: the view's length along its stack's axis before the room left is shared (CSS's `flex-basis`): its
        // width in a row, its height in a column (a weight after it still shares the room left); outside a stack's scope, the
        // runtime's `bloomBasis`, which takes the side of the stack that draws it, and nothing outside a stack.
        if name == "basis"
            && let [a] = call.args.as_slice()
        {
            let side = match self.scopes.last() {
                Some(&"row") => "width",
                Some(&"column") => "height",
                // Outside a stack's scope (a helper's root, a slot): the side of the stack that lays it out, read there.
                _ => "",
            };
            let length = self.token_or_expr(node, "length", &a.value);
            return if side.is_empty() {
                format!(".bloomBasis({length})")
            } else {
                format!(".bloomFrame({side} = {length})")
            };
        }
        if name == "scrollLinked" {
            return self.scroll_linked(call);
        }
        if name == "cutout" {
            return self.cutout(call);
        }
        // `.aspectRatio(1)`: the runtime's ratio is a `Double`; a whole number is one too.
        if name == "aspectRatio"
            && let [a] = call.args.as_slice()
        {
            let ratio = match &a.value.kind {
                ExprKind::Int(n) => format!("{n}.0"),
                _ if matches!(self.ty_of(&a.value), Some(Ty::Int)) => {
                    format!("({}).toDouble()", self.expr(&a.value))
                }
                _ => self.expr(&a.value),
            };
            return format!(".bloomAspectRatio({ratio})");
        }
        // `.safeAreaPadding(.bottom)`: the edge keeps clear of the system bars (the runtime's `bloomSafeAreaPadding`).
        if name == "safeAreaPadding" {
            // A written edge is checked here; a `PhysicalEdge` value (or a choice of edges) is read as its token where it is drawn.
            let written = |e: &Expr| match &e.kind {
                ExprKind::ImplicitMember(m) => Some(m.name.clone()),
                ExprKind::Str { parts, .. } => match parts.as_slice() {
                    [StrPart::Text(t)] => Some(t.clone()),
                    _ => None,
                },
                _ => None,
            };
            let edge = match call.args.first() {
                None => "\"all\"".to_string(),
                Some(a) => match written(&a.value) {
                    Some(e)
                        if ["all", "top", "bottom", "horizontal", "vertical", "left", "right"]
                            .contains(&e.as_str()) =>
                    {
                        format!("{e:?}")
                    }
                    Some(_) => {
                        self.unsupported(call.callee.span, "this `.safeAreaPadding` edge");
                        return String::new();
                    }
                    None => self.token_string("physicalEdge", &a.value),
                },
            };
            // `.safeAreaPadding(edge, .content)`: the content's safe area, the chrome's room over the content as well as the
            // device's; a `SafeArea` value chooses where it is drawn.
            return match call.args.get(1) {
                None => format!(".bloomSafeAreaPadding({edge})"),
                Some(a) => match written(&a.value) {
                    Some(area) if area == "content" => format!(".bloomSafeAreaPadding({edge}, \"content\")"),
                    Some(_) => format!(".bloomSafeAreaPadding({edge})"),
                    None => {
                        format!(".bloomSafeAreaPadding({edge}, {})", self.token_string("safeArea", &a.value))
                    }
                },
            };
        }
        // `.position({ top: .none, leading: .none })`, `.position(right: .lg, top: insets.top + 8)`:
        // pinned to the parent's edges, out of its flow (the runtime's `bloomPosition`).
        if name == "position" {
            return self.position_modifier(call);
        }
        // `.zIndex(.raised)`, `.zIndex("20")`: the scale's token (`spec.scales.zIndex`) is its
        // level; a computed order is passed as it is.
        if name == "zIndex"
            && let [a] = call.args.as_slice()
        {
            let token = match &a.value.kind {
                ExprKind::Str { parts, .. } => match parts.as_slice() {
                    [StrPart::Text(t)] => Some(t.clone()),
                    _ => None,
                },
                ExprKind::ImplicitMember(m) => Some(m.name.clone()),
                _ => None,
            };
            let level = token.as_deref().and_then(|t| match t {
                "base" | "auto" => Some(0),
                "raised" => Some(1),
                "floating" => Some(10),
                "dropdown" => Some(40),
                n => n.parse::<i64>().ok(),
            });
            if let Some(n) = level {
                return format!(".bloomZIndex({n}L)");
            }
            // A `ZIndex` value: each token's level, chosen by the token it holds.
            if token.is_none() && matches!(self.ty_of(&a.value), Some(Ty::Strings(set)) if set.token) {
                let held = self.token_string("zIndex", &a.value);
                return format!(
                    ".bloomZIndex(when ({held}) {{ \"raised\" -> 1L; \"floating\" -> 10L; \"dropdown\" -> 40L; \"base\", \"auto\" -> 0L; else -> {held}.toLongOrNull() ?: 0L }})"
                );
            }
        }
        // `.rotationEffect(.degrees(a))`, `.rotationEffect(.radians(r), anchor: .top)` (SwiftUI's, as
        // written): the same turn, its anchor its own.
        if name == "rotationEffect"
            && let Some(angle) = call.args.first().filter(|a| a.label.is_none())
        {
            let degrees = self.angle_degrees(&angle.value);
            let anchor = call
                .args
                .iter()
                .find(|a| a.label.as_ref().is_some_and(|l| l.name == "anchor"))
                .and_then(|a| {
                    self.file.checked.swift_tokens.get(&a.value.id).cloned().or(match &a.value.kind {
                        ExprKind::ImplicitMember(m) => Some(m.name.clone()),
                        _ => None,
                    })
                })
                .map(|t| format!("Anchor.{}", token_name(&t)));
            return match anchor {
                Some(anchor) => format!(".bloomRotation({degrees}, {anchor})"),
                None => format!(".bloomRotation({degrees})"),
            };
        }
        // `.rotation3DEffect(.degrees(a), axis: (x: 0, y: 1, z: 0), anchor: .leading, perspective: 850)` (SwiftUI's, as
        // written): the turn in depth in the view's draw layer.
        if name == "rotation3DEffect" {
            let turn = self.turn_3d(call);
            return format!(".bloomRotation3D({turn})");
        }
        // `.rotation(.quarter)`, `.rotation(angle)` (`.rotationEffect(.degrees(angle))`): a turn in
        // degrees, a token as its degrees, about the chain's `.anchor` (its centre by default).
        if name == "rotation"
            && let [a] = call.args.as_slice()
        {
            let degrees = self.rotation_degrees(&a.value);
            return match self.rotation_anchor.clone() {
                Some(anchor) => format!(".bloomRotation({degrees}, {anchor})"),
                None => format!(".bloomRotation({degrees})"),
            };
        }
        // `.scale(1.2).anchor(.bottomTrailing)`: the view drawn that many times its size about the chain's anchor (a bubble's arrival
        // grows from its corner).
        if name == "scale"
            && let [a] = call.args.as_slice()
            && a.label.is_none()
            && let Some(anchor) = self.rotation_anchor.clone()
        {
            let value = self.token_or_expr(node, "scale", &a.value);
            return format!(".bloomScale({value}, {anchor})");
        }
        // `.opacity(.half)`, `.opacity("55")`, `.opacity(busy ? .half : .opaque)`: each token as
        // its fraction of the opacity scale.
        if name == "opacity"
            && let [a] = call.args.as_slice()
            && let Some(value) = self.opacity_value(&a.value)
        {
            return format!(".bloomOpacity({value})");
        }
        let args: Vec<String> = call
            .args
            .iter()
            .enumerate()
            .map(|(i, a)| {
                let param = match (name, a.label.as_ref().map(|l| l.name.as_str())) {
                    // `.border(color, width, edge)`.
                    ("border", None) => {
                        ["borderColor", "borderWidth", "borderEdge"].get(i).copied().unwrap_or("value")
                    }
                    // `.ring(color, width, offset)`.
                    ("ring", None) => {
                        ["borderColor", "borderWidth", "spacing"].get(i).copied().unwrap_or("value")
                    }
                    ("padding" | "margin", _)
                        if (i == 0 && call.args.len() == 2)
                            || matches!(&a.value.kind, ExprKind::ImplicitMember(m) if is_edge(&m.name)) =>
                    {
                        "edge"
                    }
                    ("frame", Some(_)) => "length",
                    ("corner", None) if i == 1 => "cornerSide",
                    ("corner", _) => "corner",
                    // `.aliaLight(.xl, busy)`: the outline's corner, then whether the light rests.
                    ("aliaLight", None) if i == 0 => "corner",
                    ("padding" | "margin", _) => "spacing",
                    ("background", _) => "background",
                    ("rotation", _) => "rotation",
                    ("scale", _) => "scale",
                    ("liveRegion", _) => "liveRegion",
                    ("alignSelf", _) => "alignSelf",
                    _ => "value",
                };
                let value = if matches!(name, "onTapGesture" | "onPress") && a.label.is_none() {
                    self.press_action(&a.value)
                } else {
                    self.token_or_expr(node, param, &a.value)
                };
                match &a.label {
                    Some(l) => format!("{} = {value}", kw(&l.name)),
                    // The ring's offset by name: a corner the view sets is added after it (`, corner = …`).
                    None if name == "ring" && i == 2 => format!("offset = {value}"),
                    None => value,
                }
            })
            .collect();
        let kname = match name {
            "onTapGesture" => "bloomOnPress".to_string(),
            other => format!("bloom{}", upper_first(other)),
        };
        // A modifier the runtime has no function for is not drawn on Android: reported here (`bloom check --platform android`
        // fails on it), never written as a call kotlinc refuses in the app's build.
        if !crate::android::runtime_function(&kname) {
            self.unsupported(call.callee.span, format!("`.{name}` (the runtime has no `{kname}`)"));
            return String::new();
        }
        let mut args = args;
        if let Some(closure) = call.trailing.as_deref() {
            args.push(self.closure(closure));
        }
        format!(".{kname}({})", args.join(", "))
    }

    /// `.position(…)`'s edges, written as a record (`{ top: .none, leading: .none }`) or as
    /// labelled arguments (`right: .lg, top: insets.top + 8`), each a distance ([Self::edge_distance]).
    fn position_modifier(&mut self, call: &Call) -> String {
        let entries: Vec<(String, &Expr, Span)> = match call.args.as_slice() {
            [a] if a.label.is_none()
                && let ExprKind::Record(entries) = &a.value.kind =>
            {
                entries
                    .iter()
                    .filter_map(|en| match en {
                        RecordEntry::Field { key, value } => Some((key.name.clone(), value, key.span)),
                        RecordEntry::Spread(_) => {
                            self.unsupported(a.value.span, "a spread in `.position`'s edges");
                            None
                        }
                    })
                    .collect()
            }
            args => args
                .iter()
                .filter_map(|a| match &a.label {
                    Some(l) => Some((l.name.clone(), &a.value, l.span)),
                    None => {
                        self.unsupported(a.value.span, "this argument of `.position`");
                        None
                    }
                })
                .collect(),
        };
        let mut edges = Vec::new();
        for (edge, value, span) in entries {
            if !matches!(
                edge.as_str(),
                "top" | "bottom" | "leading" | "trailing" | "left" | "right" | "horizontal" | "vertical"
            ) {
                self.unsupported(span, format!("`.position`'s `{edge}`"));
                continue;
            }
            let distance = self.edge_distance(value);
            edges.push(format!("{edge} = {distance}"));
        }
        format!(".bloomPosition({})", edges.join(", "))
    }

    /// An edge distance (the spec's `EdgeDistance`): a space token (`.lg`, `"none"`; `"-sm"` the
    /// other way, past the edge), a number written as text (`"8"`), or points computed at render.
    fn edge_distance(&mut self, e: &Expr) -> String {
        let token = self.file.checked.swift_tokens.get(&e.id).cloned().or(match &e.kind {
            ExprKind::ImplicitMember(m) => Some(m.name.clone()),
            ExprKind::Str { parts, .. } => match parts.as_slice() {
                [StrPart::Text(t)] => Some(t.clone()),
                _ => None,
            },
            _ => None,
        });
        if let ExprKind::Ternary(c, a, b) = &e.kind {
            let cond = self.expr(c);
            let a = self.edge_distance(a);
            let b = self.edge_distance(b);
            return format!("(if ({cond}) {a} else {b})");
        }
        let Some(token) = token else { return self.expr(e) };
        let (sign, rung) = match token.strip_prefix('-') {
            Some(rest) => ("-", rest),
            None => ("", token.as_str()),
        };
        match rung.parse::<f64>() {
            Ok(n) => format!("{sign}{}.dp", kotlin_number(n)),
            Err(_) if sign.is_empty() => format!("Space.{}", token_name(rung)),
            Err(_) => format!("(-Space.{})", token_name(rung)),
        }
    }

    /// A slice of `b` (core19a's `slices`): a partial range drops or takes, any other range is the
    /// runtime's `bloomSlice`. `dot` is `.`, or `?.` through an optional receiver.
    fn slice(&mut self, b: &str, dot: &str, index: &Expr, string: bool) -> String {
        // A string's slice is in characters (the runtime's `bloomDrop`/`bloomTake`/`bloomSlice`).
        if string {
            return match &index.kind {
                ExprKind::PartialRange { lo: Some(lo), hi: None, .. } => {
                    format!("{b}{dot}bloomDrop({})", self.expr(lo))
                }
                ExprKind::PartialRange { lo: None, hi: Some(hi), closed } => {
                    let hi = self.expr(hi);
                    if *closed {
                        format!("{b}{dot}bloomTake({hi} + 1L)")
                    } else {
                        format!("{b}{dot}bloomTake({hi})")
                    }
                }
                _ => format!("{b}{dot}bloomSlice({})", self.expr(index)),
            };
        }
        match &index.kind {
            ExprKind::PartialRange { lo: Some(lo), hi: None, .. } => {
                format!("{b}{dot}drop(({}).toInt())", self.expr(lo))
            }
            ExprKind::PartialRange { lo: None, hi: Some(hi), closed } => {
                let hi = self.expr(hi);
                if *closed {
                    format!("{b}{dot}take(({hi}).toInt() + 1)")
                } else {
                    format!("{b}{dot}take(({hi}).toInt())")
                }
            }
            _ => format!("{b}{dot}bloomSlice({})", self.expr(index)),
        }
    }

    /// SwiftUI's `Angle` as written (`.degrees(a)`, `.radians(r)`, `.zero`, with or without
    /// `Angle.`) in degrees, a Kotlin Double.
    fn angle_degrees(&mut self, e: &Expr) -> String {
        let unit = |callee: &Expr| -> Option<String> {
            match &callee.kind {
                ExprKind::ImplicitMember(m) => Some(m.name.clone()),
                ExprKind::Field(object, m) if matches!(&object.kind, ExprKind::Name(n) if n == "Angle") => {
                    Some(m.name.clone())
                }
                _ => None,
            }
        };
        match &e.kind {
            ExprKind::Call(call)
                if let [value] = call.args.as_slice()
                    && let Some(unit) = unit(&call.callee) =>
            {
                let v = match &value.value.kind {
                    ExprKind::Int(n) => format!("{n}.0"),
                    ExprKind::Float(f) => format!("{f:?}"),
                    _ => format!("({}).toDouble()", self.expr(&value.value)),
                };
                match unit.as_str() {
                    "degrees" => v,
                    "radians" => format!("Math.toDegrees({v})"),
                    other => self.unsupported(e.span, format!("the angle `.{other}`")),
                }
            }
            _ if unit(e).as_deref() == Some("zero") => "0.0".into(),
            _ => self.unsupported(e.span, "this `Angle`"),
        }
    }

    /// `.rotation3DEffect(angle, axis: (x:y:z:), anchor:, perspective:)` as written, as the runtime's `Turn3D`: the angle in
    /// degrees about the one axis written (Compose's layer turns about x, y and z, not about any axis: an axis with more
    /// than one of them is not drawn), negative when the axis is; the perspective in points and the anchor, when written.
    fn turn_3d(&mut self, call: &Call) -> String {
        let span = call.callee.span;
        let Some(angle) = call.args.first().filter(|a| a.label.is_none()) else {
            return self.unsupported(span, "a `.rotation3DEffect` with no angle");
        };
        let labelled =
            |name: &str| call.args.iter().find(|a| a.label.as_ref().is_some_and(|l| l.name == name));
        let written = |e: &Expr| -> Option<f64> {
            match &e.kind {
                ExprKind::Int(n) => Some(*n as f64),
                ExprKind::Float(f) => Some(*f),
                ExprKind::Unary(UnaryOp::Neg, inner) => match &inner.kind {
                    ExprKind::Int(n) => Some(-(*n as f64)),
                    ExprKind::Float(f) => Some(-*f),
                    _ => None,
                },
                _ => None,
            }
        };
        let axis = match labelled("axis").map(|a| &a.value.kind) {
            Some(ExprKind::Tuple(values, _)) if values.len() == 3 => {
                values.iter().map(written).collect::<Option<Vec<f64>>>()
            }
            _ => None,
        };
        let Some(axis) = axis else {
            return self.unsupported(span, "a `.rotation3DEffect` whose axis is not written out as numbers");
        };
        let turned: Vec<(usize, f64)> = axis.iter().copied().enumerate().filter(|(_, v)| *v != 0.0).collect();
        let [(at, sign)] = turned.as_slice() else {
            return self.unsupported(span, "a `.rotation3DEffect` about an axis that is not x, y or z alone");
        };
        let degrees = self.angle_degrees(&angle.value);
        let degrees = if *sign < 0.0 { format!("-({degrees})") } else { degrees };
        let mut fields = vec![format!("{} = {degrees}", ["x", "y", "z"][*at])];
        if let Some(p) = labelled("perspective") {
            let p = match written(&p.value) {
                Some(n) => format!("{n:?}"),
                None => format!("({}).toDouble()", self.expr(&p.value)),
            };
            fields.push(format!("perspective = {p}"));
        }
        if let Some(anchor) = labelled("anchor").and_then(|a| {
            self.file.checked.swift_tokens.get(&a.value.id).cloned().or(match &a.value.kind {
                ExprKind::ImplicitMember(m) => Some(m.name.clone()),
                _ => None,
            })
        }) {
            fields.push(format!("anchor = Anchor.{}", token_name(&anchor)));
        }
        format!("Turn3D({})", fields.join(", "))
    }

    /// A turn in degrees as a Kotlin Double: a rotation token as its degrees (`spec.scales.rotation`),
    /// through a ternary's branches, or the number computed.
    fn rotation_degrees(&mut self, e: &Expr) -> String {
        let token = self.file.checked.swift_tokens.get(&e.id).cloned().or(match &e.kind {
            ExprKind::Str { parts, .. } => match parts.as_slice() {
                [StrPart::Text(t)] => Some(t.clone()),
                _ => None,
            },
            ExprKind::ImplicitMember(m) => Some(m.name.clone()),
            _ => None,
        });
        if let Some(token) = token {
            return match token.as_str() {
                "none" => "0.0".into(),
                "quarter" => "90.0".into(),
                "half" => "180.0".into(),
                n => match n.parse::<f64>() {
                    Ok(d) => format!("{d:?}"),
                    Err(_) => self.unsupported(e.span, format!("the rotation `{n}`")),
                },
            };
        }
        match &e.kind {
            ExprKind::Paren(inner) => self.rotation_degrees(inner),
            ExprKind::Ternary(cond, a, b) => {
                let (a, b) = (self.rotation_degrees(a), self.rotation_degrees(b));
                format!("(if ({}) {a} else {b})", self.expr(cond))
            }
            // A `Rotation` value (the runtime's enum of the scale): its degrees.
            _ if matches!(self.ty_of(e), Some(Ty::Strings(set)) if set.token && set.name == "rotation") => {
                format!("({}).degrees.toDouble()", self.expr(e))
            }
            _ => format!("({}).toDouble()", self.expr(e)),
        }
    }

    /// An opacity token's fraction as a Kotlin Double, through a ternary's branches.
    /// `.keyframes(track, trigger)` and `.animation(timing, value)` on a view, with the view's `.opacity`, as one
    /// `bloomMotion` (the standard library's `AnimationModifiers.kt`). On the DOM they are one element's properties: a
    /// track plays over the element's own opacity (never under it), a timing transitions it, and a change of the
    /// timing's value that resizes the element plays its size. Compose draws them in one layer, where the last of them is
    /// written, so the opacity is the motion's and not a layer of its own. `None` without a track or a timing; else the
    /// last of them (its call) and the modifier it stands for.
    fn motion_modifier(&mut self, mods: &[(&str, &Call)]) -> Option<(*const Call, String)> {
        let last = mods.iter().rev().find(|(name, _)| matches!(*name, "keyframes" | "animation"))?.1;
        let mut args = Vec::new();
        if let Some((_, call)) = mods.iter().rev().find(|(name, _)| *name == "opacity")
            && let [a] = call.args.as_slice()
            && let Some(value) = self.opacity_value(&a.value)
        {
            args.push(format!("opacity = {value}"));
        }
        // The last timing written is the view's (CSS's custom properties, set again).
        if let Some((_, call)) = mods.iter().rev().find(|(name, _)| *name == "animation") {
            match call.args.as_slice() {
                [timing] if timing.label.is_none() => {
                    args.push(format!("animation = {}", self.expr(&timing.value)));
                }
                [timing, value] if timing.label.is_none() && value.label.is_none() => {
                    args.push(format!("animation = {}", self.expr(&timing.value)));
                    args.push(format!("key = {}", self.expr(&value.value)));
                }
                _ => {
                    self.unsupported(call.callee.span, "an `.animation` that is not a timing and its value");
                }
            }
            // `.offset({ x, y })` under it: drawn shifted as `.offset` is, and moved to a new place on the timing.
            if let Some((_, call)) = mods.iter().rev().find(|(name, _)| *name == "offset") {
                let shifted = self.layout_modifier("", "offset", call);
                match shifted.strip_prefix(".bloomOffset(").and_then(|rest| rest.strip_suffix(')')) {
                    Some(inner) => args.push(format!("offset = MotionOffset({inner})")),
                    None if shifted.is_empty() => {}
                    None => {
                        self.unsupported(
                            call.callee.span,
                            "an `.offset` under an `.animation` that is not `{ x, y }`",
                        );
                    }
                }
            }
            // `.scale(s)` under it: drawn scaled about its centre, as `.scale` is, and scaled to a new size on the timing.
            if let Some((_, call)) = mods.iter().rev().find(|(name, _)| *name == "scale") {
                // The factor alone: the anchor is the motion's own `origin`, below.
                let anchor = self.rotation_anchor.take();
                let scaled = self.layout_modifier("", "scale", call);
                self.rotation_anchor = anchor;
                match scaled.strip_prefix(".bloomScale(").and_then(|rest| rest.strip_suffix(')')) {
                    Some(inner) => args.push(format!("scale = {inner}")),
                    None => {
                        self.unsupported(
                            call.callee.span,
                            "a `.scale` under an `.animation` that is not a factor",
                        );
                    }
                }
            }
            // `.corner(r)` under it: the view clipped to its rounded shape in the motion's layer, the radius moving on the timing
            // (SwiftUI animates its clip shape's radius, the DOM transitions its `border-radius`).
            if let Some((_, call)) = mods.iter().rev().find(|(name, _)| *name == "corner") {
                match call.args.as_slice() {
                    [a] if a.label.is_none() => {
                        let radius = self.token_or_expr("", "corner", &a.value);
                        args.push(format!("corner = {radius}"));
                    }
                    _ => {
                        self.unsupported(call.callee.span, "a `.corner` with a side under an `.animation`");
                    }
                }
            }
            for (name, call) in mods {
                if matches!(*name, "rotation" | "rotationEffect") {
                    self.unsupported(
                        call.callee.span,
                        format!("`.{name}` under an `.animation` (Compose plays the opacity and the size of a timing)"),
                    );
                }
            }
        }
        // `.rotation3DEffect(…)` under a timing: drawn in the motion's one layer and turned to a new angle on the timing.
        if mods.iter().any(|(name, _)| *name == "animation")
            && let Some((_, call)) = mods.iter().rev().find(|(name, _)| *name == "rotation3DEffect")
        {
            let turn = self.turn_3d(call);
            args.push(format!("turn3D = {turn}"));
        }
        let tracks: Vec<String> = mods
            .iter()
            .filter(|(name, _)| *name == "keyframes")
            .filter_map(|(_, call)| match call.args.as_slice() {
                [track, trigger] => Some(format!(
                    "BloomKeyframes({}, {})",
                    self.expr(&track.value),
                    self.expr(&trigger.value)
                )),
                _ => {
                    self.unsupported(call.callee.span, "a `.keyframes` that is not a track and its trigger");
                    None
                }
            })
            .collect();
        if !tracks.is_empty() {
            args.push(format!("keyframes = listOf({})", tracks.join(", ")));
        }
        // `.anchor(…)`: the point the motion's scale and turn are about.
        if !args.is_empty()
            && let Some(anchor) = self.rotation_anchor.clone()
        {
            args.push(format!("origin = {anchor}"));
        }
        Some((last as *const Call, format!(".bloomMotion({})", args.join(", "))))
    }

    fn opacity_value(&mut self, e: &Expr) -> Option<String> {
        let token = self.file.checked.swift_tokens.get(&e.id).cloned().or(match &e.kind {
            ExprKind::Str { parts, .. } => match parts.as_slice() {
                [StrPart::Text(t)] => Some(t.clone()),
                _ => None,
            },
            ExprKind::ImplicitMember(m) => Some(m.name.clone()),
            _ => None,
        });
        if let Some(f) = token.as_deref().and_then(opacity_fraction) {
            return Some(format!("{f:?}"));
        }
        match &e.kind {
            ExprKind::Paren(inner) => self.opacity_value(inner),
            ExprKind::Ternary(cond, a, b) => {
                let (a, b) = (self.opacity_value(a)?, self.opacity_value(b)?);
                Some(format!("(if ({}) {a} else {b})", self.expr(cond)))
            }
            // An `Opacity` value: each token's fraction, chosen by the token it holds.
            _ if matches!(self.ty_of(e), Some(Ty::Strings(set)) if set.token && set.name == "opacity") => {
                let held = self.expr(e);
                let arms: Vec<String> = bloom_language_compiler::spec::TOKEN_SETS
                    .iter()
                    .find(|(set, _)| *set == "opacity")
                    .map(|(_, tokens)| {
                        tokens
                            .iter()
                            .filter_map(|t| opacity_fraction(t).map(|f| format!("{t:?} -> {f:?}")))
                            .collect()
                    })
                    .unwrap_or_default();
                Some(format!("when (({held}).token) {{ {}; else -> 1.0 }}", arms.join("; ")))
            }
            _ => None,
        }
    }

    /// `.scrollLinked(over: 0...120, scale: 0.45, y: 16)` (core18f's spec entry): the runtime's
    /// `bloomScrollLinked`, which follows the enclosing vertical scroll's offset in the draw layer.
    /// `over` is a `ClosedRange` of the offset in points; the numbers are Doubles; `opacity` is a
    /// token of the opacity scale, as its fraction; `anchor` is the runtime's `Anchor`.
    fn scroll_linked(&mut self, call: &Call) -> String {
        let mut args = Vec::new();
        for a in &call.args {
            let Some(label) = a.label.as_ref().map(|l| l.name.as_str()) else { continue };
            let value = match label {
                "over" => self.expr(&a.value),
                "scale" | "x" | "y" => format!("({}).toDouble()", self.expr(&a.value)),
                "opacity" => {
                    let token =
                        self.file.checked.swift_tokens.get(&a.value.id).cloned().or(match &a.value.kind {
                            ExprKind::Str { parts, .. } => match parts.as_slice() {
                                [StrPart::Text(t)] => Some(t.clone()),
                                _ => None,
                            },
                            ExprKind::ImplicitMember(m) => Some(m.name.clone()),
                            _ => None,
                        });
                    match token.as_deref().and_then(opacity_fraction) {
                        Some(f) => format!("{f:?}"),
                        None => self.unsupported(a.value.span, "this `.scrollLinked` opacity"),
                    }
                }
                "anchor" => {
                    let token =
                        self.file.checked.swift_tokens.get(&a.value.id).cloned().or(match &a.value.kind {
                            ExprKind::ImplicitMember(m) => Some(m.name.clone()),
                            _ => None,
                        });
                    match token {
                        Some(t) => format!("Anchor.{}", token_name(&t)),
                        None => self.unsupported(a.value.span, "this `.scrollLinked` anchor"),
                    }
                }
                other => {
                    self.unsupported(a.value.span, format!("`.scrollLinked`'s `{other}:`"));
                    continue;
                }
            };
            args.push(format!("{label} = {value}"));
        }
        format!(".bloomScrollLinked({})", args.join(", "))
    }

    /// `.cutout(diameter: 90, x: 61, y: 170, over: 0...120, scale: 0.45, dy: 16)`: the runtime's `bloomCutout`, which
    /// clears the circle in the view's own offscreen layer, following the enclosing vertical scroll's offset with `over`. The
    /// numbers are Doubles; `over` is a `ClosedRange` of the offset in points, as `.scrollLinked`'s.
    fn cutout(&mut self, call: &Call) -> String {
        let mut args = Vec::new();
        for a in &call.args {
            let Some(label) = a.label.as_ref().map(|l| l.name.as_str()) else { continue };
            let value = match label {
                "over" => self.expr(&a.value),
                "diameter" | "width" | "height" | "corner" | "x" | "y" | "scale" | "dx" | "dy" => {
                    format!("({}).toDouble()", self.expr(&a.value))
                }
                other => {
                    self.unsupported(a.value.span, format!("`.cutout`'s `{other}:`"));
                    continue;
                }
            };
            args.push(format!("{label} = {value}"));
        }
        format!(".bloomCutout({})", args.join(", "))
    }

    /// Whether a Button's tint written as more than one member (`mine ? .inverse : .accent`, `(…)`, `if … { } else { }`,
    /// `held ?? .accent`) may be `.inverse`, which no `Tone` names: a branch that is `.inverse`, or a `ButtonTint` value.
    fn may_invert(&self, e: &Expr) -> bool {
        match &e.kind {
            ExprKind::ImplicitMember(m) => m.name == "inverse",
            ExprKind::Paren(inner) => self.may_invert(inner),
            ExprKind::Ternary(_, a, b) => self.may_invert(a) || self.may_invert(b),
            ExprKind::Binary(BinaryOp::Default, held, fallback) => {
                self.may_invert(held) || self.may_invert(fallback)
            }
            ExprKind::If(i) => {
                let last = |stmts: &[Stmt]| match stmts.last() {
                    Some(Stmt { kind: StmtKind::Expr(e), .. }) => self.may_invert(e),
                    _ => false,
                };
                last(&i.then.stmts)
                    || match i.otherwise.as_deref() {
                        Some(Else::Block(b)) => last(&b.stmts),
                        Some(Else::If(x)) => self.may_invert(x),
                        None => false,
                    }
            }
            _ => matches!(self.ty_of(e).map(|t| match t {
                Ty::Option(inner) => inner.as_ref(),
                t => t,
            }), Some(Ty::Strings(set)) if set.name == "buttonTint"),
        }
    }

    /// An argument that may be a token (`.lg`): the runtime's token constant, by where it is.
    /// The spec string of the token an expression of the token set `set` holds, as a Kotlin `String`: a written token's own
    /// (`.md` is `"md"`), a choice's of each branch, and a value's `.token` (`TokenTypes.kt`'s classes hold it).
    fn token_string(&mut self, set: &str, value: &Expr) -> String {
        match &value.kind {
            ExprKind::Paren(inner) => self.token_string(set, inner),
            ExprKind::Str { parts, .. } if let [StrPart::Text(t)] = parts.as_slice() => format!("{t:?}"),
            ExprKind::ImplicitMember(m) => {
                format!("{:?}", bloom_lang::backend::swift_token(set, &m.name).unwrap_or(m.name.as_str()))
            }
            ExprKind::Ternary(c, a, b) => {
                let c = self.expr(c);
                let (a, b) = (self.token_string(set, a), self.token_string(set, b));
                format!("(if ({c}) {a} else {b})")
            }
            _ => format!("({}).token", self.expr(value)),
        }
    }

    /// The class a parameter's tokens are read from: the node's own (`token_class`), else the class of the token set the value is
    /// typed as (`token_set_class`: the runtime's own or `TokenTypes.kt`'s), never a `Tokens` nothing declares (`.ring(.primary)`
    /// and a table's widths named it, and kotlinc refused the app).
    fn param_token_class(&self, node: &str, param: &str, value: &Expr, token: &str) -> String {
        let class = length_or_space(token_class(node, param), token);
        if class != "Tokens" {
            return class.to_string();
        }
        match self.ty_of(value).map(|t| match t {
            Ty::Option(inner) => inner.as_ref(),
            t => t,
        }) {
            Some(Ty::Strings(set)) if set.token => {
                let class = token_set_class(&set.name);
                if class == "Length" && !matches!(token, "full" | "auto" | "fit") {
                    "Space".to_string()
                } else {
                    class
                }
            }
            _ => class.to_string(),
        }
    }

    fn token_or_expr(&mut self, node: &str, param: &str, value: &Expr) -> String {
        // The checker's token for a Swift-named one (`.xxl` is "2xl", `.caption1` "caption-1",
        // `.muted.opacity(0.1)` "muted/10").
        if let Some(token) = self.file.checked.swift_tokens.get(&value.id).cloned() {
            let class = self.param_token_class(node, param, value, &token);
            if class == "Tokens" {
                return self.unsupported(
                    value.span,
                    format!("the token `{token}` of `{node}`'s `.{param}` (no class holds it on Android)"),
                );
            }
            return match token.split_once('/') {
                Some((role, pct)) => {
                    let alpha = opacity_fraction(pct).unwrap_or(1.0);
                    format!("{class}.{}.copy(alpha = {alpha}f)", token_name(role))
                }
                None => token_value(&class, accent_default(&class, param, &token)),
            };
        }
        match &value.kind {
            ExprKind::ImplicitMember(m) => {
                let class = self.param_token_class(node, param, value, &m.name);
                if class == "Tokens" {
                    return self.unsupported(
                        value.span,
                        format!(
                            "the token `{}` of `{node}`'s `.{param}` (no class holds it on Android)",
                            m.name
                        ),
                    );
                }
                token_value(&class, accent_default(&class, param, &m.name))
            }
            ExprKind::Str { parts, .. }
                if self.text_tokens
                    && let [StrPart::Text(token)] = parts.as_slice() =>
            {
                let class = self.param_token_class(node, param, value, token);
                if class == "Tokens" {
                    return self.unsupported(
                        value.span,
                        format!(
                            "the token `{token}` of `{node}`'s `.{param}` (no class holds it on Android)"
                        ),
                    );
                }
                match token.split_once('/') {
                    Some((role, pct)) => {
                        let alpha = opacity_fraction(pct).unwrap_or(1.0);
                        format!("{class}.{}.copy(alpha = {alpha}f)", token_name(role))
                    }
                    None => token_value(&class, token),
                }
            }
            // A token chosen by a condition (`Icon(muted ? .volumeMute : .volumeUp)`): each
            // branch is the parameter's token.
            ExprKind::Ternary(c, a, b) => {
                let cond = self.expr(c);
                let a = self.token_or_expr(node, param, a);
                let b = self.token_or_expr(node, param, b);
                format!("(if ({cond}) {a} else {b})")
            }
            // The parameter's token through what hands its type on, as Swift's contextual type
            // does (`(mine ? .inverse : .accent)`, `held ?? .muted`, `if on { .lg } else { .sm }`):
            // each token there is read from the parameter's class, as the direct one is, never from
            // the checker's name for it (which the runtime may spell otherwise).
            ExprKind::Paren(inner) => wrap_postfix(&self.token_or_expr(node, param, inner)),
            ExprKind::Binary(BinaryOp::Default, held, fallback)
                if matches!(
                    fallback.kind,
                    ExprKind::ImplicitMember(_)
                        | ExprKind::Ternary(..)
                        | ExprKind::Paren(_)
                        | ExprKind::If(_)
                ) =>
            {
                let held = self.expr(held);
                let fallback = self.token_or_expr(node, param, fallback);
                format!("({held} ?: {fallback})")
            }
            ExprKind::If(i)
                if matches!(i.cond, Cond::Expr(_))
                    && let [Stmt { kind: StmtKind::Expr(then), .. }] = i.then.stmts.as_slice()
                    && let Some(otherwise) = i.otherwise.as_deref()
                    && match otherwise {
                        Else::Block(b) => {
                            matches!(b.stmts.as_slice(), [Stmt { kind: StmtKind::Expr(_), .. }])
                        }
                        Else::If(_) => true,
                    } =>
            {
                let (cond, _) = self.cond(&i.cond, 0);
                let then = self.token_or_expr(node, param, then);
                let otherwise = match otherwise {
                    Else::Block(b) => match b.stmts.as_slice() {
                        [Stmt { kind: StmtKind::Expr(e), .. }] => self.token_or_expr(node, param, e),
                        _ => unreachable!("a block of one value, matched above"),
                    },
                    Else::If(x) => self.token_or_expr(node, param, x),
                };
                format!("(if ({cond}) {then} else {otherwise})")
            }
            // An app's leading token (`.leading(sizes.leading.titleLine)`): its points, held as a `Double`, as the line height.
            ExprKind::Field(scale, _)
                if param == "leading"
                    && let ExprKind::Field(table, scale) = &scale.kind
                    && scale.name == "leading"
                    && let ExprKind::Name(table) = &table.kind
                    && self.is_token_table(table) =>
            {
                format!("leadingOf({})", self.expr(value))
            }
            // A colour role held as a value (`.background(tint)`, `tint: ColorRole`): its colour, read here.
            _ if token_class(node, param) == "Colors"
                && matches!(self.ty_of(value), Some(Ty::Strings(set)) if set.name == "colorRole") =>
            {
                format!("{}.color", wrap_postfix(&self.expr(value)))
            }
            // A value of a token set `TokenTypes.kt` declares (`let a: Alignment`), where the parameter takes the
            // runtime's own type (`SelfAlign`, a `Double`): each token as the parameter writes it when it is written, chosen by the
            // token the value holds.
            _ if let Some(Ty::Strings(set)) = self.ty_of(value).cloned()
                && generated_token_set(&set.name) =>
            {
                let held = self.expr(value);
                let names: Vec<&'static str> = bloom_lang::backend::swift_names(&set.name).collect();
                let mut arms = Vec::new();
                let mut first = None;
                for name in names {
                    let Some(token) = bloom_lang::backend::swift_token(&set.name, name) else { continue };
                    // As a written token is read (the checker's token, `.xxs` is "2xs"): the parameter's class's constant, where
                    // the runtime has one (a token it has none for falls to the first's).
                    let class = length_or_space(token_class(node, param), token);
                    let arm = token_value(class, token);
                    if let Some(member) = arm.strip_prefix(&format!("{class}.")).map(|m| {
                        m.split(|c: char| !c.is_alphanumeric() && c != '_' && c != '`')
                            .next()
                            .unwrap_or_default()
                            .trim_matches('`')
                    }) && crate::android::runtime_declares(class)
                        && !crate::android::runtime_member(class, member)
                    {
                        continue;
                    }
                    first.get_or_insert_with(|| arm.clone());
                    arms.push(format!("{token:?} -> {arm}"));
                }
                match first {
                    Some(first) => {
                        format!("when (({held}).token) {{ {}; else -> {first} }}", arms.join("; "))
                    }
                    None => held,
                }
            }
            _ => self.expr(value),
        }
    }

    /// BloomUI's SwiftUI forms that the web lowers before checking (`bloom_lang`'s `bloomui.rs`) and the native tree keeps as
    /// written, drawn as that lowering draws them: `Label("12", icon: .like)` is `HStack { Icon(.like); Text("12") }.spacing(.xs)`,
    /// `Toggle("Sync", isOn: $on)` is `HStack { Text("Sync"); Spacer(); Toggle($on).label("Sync") }` (with `description:`, its title
    /// a `VStack` of the title and the description, muted). None for any other call.
    fn swiftui_form(
        &mut self,
        node: &str,
        call: &Call,
        mods: &[(&str, &Call)],
        modifier: Option<&str>,
        indent: usize,
    ) -> Option<String> {
        let p = pad(indent);
        let labelled = |name: &str| {
            call.args.iter().find(|a| a.label.as_ref().is_some_and(|l| l.name == name)).map(|a| &a.value)
        };
        let unlabelled: Vec<&Expr> =
            call.args.iter().filter(|a| a.label.is_none()).map(|a| &a.value).collect();
        let modifier = modifier.map(|m| format!(", modifier = {m}")).unwrap_or_default();
        let form = match node {
            "Label" if call.trailing.is_none() => {
                let icon = labelled("icon").or_else(|| labelled("systemImage"))?;
                let [text] = unlabelled.as_slice() else { return None };
                if call.args.len() != 2 {
                    return None;
                }
                let glyph = self.token_or_expr("Icon", "icon", icon);
                let text = self.expr(text);
                format!(
                    "{p}HStack(spacing = Space.xs{modifier}) {{
{p}  Icon({glyph})
{p}  Text({text})
{p}}}
"
                )
            }
            "Toggle" => {
                let binding = labelled("isOn")?;
                let [title] = unlabelled.as_slice() else { return None };
                if !matches!(self.ty_of(title), Some(Ty::Str)) {
                    return None;
                }
                let written = labelled("description");
                if call.args.len() != 2 + usize::from(written.is_some()) {
                    return None;
                }
                // `.description(d)` (SwiftUI's `Toggle` has none; BloomUI's lowering takes it into the row's title).
                let description = written.or_else(|| {
                    mods.iter()
                        .find(|(n, _)| *n == "description")
                        .and_then(|(_, m)| m.args.first())
                        .map(|a| &a.value)
                });
                let title = self.expr(title);
                let on = self.expr(binding);
                let heading = match description {
                    Some(d) => {
                        let d = self.expr(d);
                        format!(
                            "{p}  VStack(alignment = HAlign.leading) {{
{p}    Text({title})
{p}    Text({d}, font = Font.body2, foreground = Colors.muted)
{p}  }}
"
                        )
                    }
                    None => format!(
                        "{p}  Text({title})
"
                    ),
                };
                // The switch's own `.tint` is the `Toggle`'s, as the lowering moves it.
                let mut extra = String::new();
                for (name, m) in mods {
                    let value = m.args.first().map(|a| self.token_or_expr("Toggle", name, &a.value));
                    match (*name, value) {
                        ("tint", Some(v)) => extra.push_str(&format!(", tint = {v}")),
                        ("description", _) => {}
                        _ => {
                            self.unsupported(m.callee.span, format!("`.{name}` of `Toggle(_:isOn:)`"));
                        }
                    }
                }
                format!(
                    "{p}HStack({}) {{
{heading}{p}  Spacer()
{p}  Toggle({on}, label = {title}{extra})
{p}}}
",
                    modifier.trim_start_matches(", ")
                )
            }
            _ => return None,
        };
        if node == "Label" {
            for (name, m) in mods {
                self.unsupported(m.callee.span, format!("`.{name}` of `Label(_:icon:)`"));
            }
        }
        Some(form)
    }

    /// Actions are data in the caller's module. Bind callbacks directly, keeping
    /// the Compose runtime independent of that module and its generated names.
    fn message_actions(&mut self, value: &Expr) -> String {
        if let ExprKind::List(items) = &value.kind
            && items.iter().all(|i| matches!(i.kind, ExprKind::Record(_)))
        {
            let mut rows = Vec::new();
            for item in items {
                let ExprKind::Record(entries) = &item.kind else { unreachable!() };
                let mut fields = Vec::new();
                for entry in entries {
                    let RecordEntry::Field { key, value } = entry else {
                        return self.unsupported(item.span, "a spread message action");
                    };
                    let text = match key.name.as_str() {
                        "icon" => self.token_or_expr("Icon", "icon", value),
                        "label" | "onPress" | "hidden" | "destructive" | "startsGroup" => self.expr(value),
                        other => {
                            return self.unsupported(value.span, format!("a message action's `{other}`"));
                        }
                    };
                    fields.push(format!("{} = {text}", key.name));
                }
                rows.push(format!("BloomMessageAction({})", fields.join(", ")));
            }
            return format!("listOf({})", rows.join(", "));
        }
        let actions = self.expr(value);
        format!(
            "({actions}).map {{ BloomMessageAction(it.label, it.onPress, it.icon, it.hidden, it.destructive, it.startsGroup) }}"
        )
    }

    fn node(
        &mut self,
        chain: &Chain,
        mods: &[(&str, &Call)],
        modifier: Option<String>,
        indent: usize,
        composer_slots: Option<&HashMap<String, String>>,
    ) -> String {
        let p = pad(indent);
        let variants = std::mem::take(&mut self.node_variants);
        self.text_heading = false;
        // `RawText(…)` is `Text`'s other spelling (spec: one node).
        let node = match chain.name {
            "RawText" => "Text",
            "ToolbarGroup" => "ButtonGroup",
            other => other,
        };
        let call = chain.call;
        if let Some(text) = self.swiftui_form(node, call, mods, modifier.as_deref(), indent) {
            return text;
        }
        let mut args: Vec<String> = Vec::new();
        // `Text("a ", Text("b").foregroundStyle(.primary))`, `Text(..runs.map { … })`: one text
        // of runs (an `AnnotatedString`), each run a string or a styled `Text`.
        let runs = node == "Text"
            && (call.args.len() > 1
                || call.args.iter().any(|a| a.spread || matches!(self.ty_of(&a.value), Some(Ty::View(_)))));
        if runs {
            args.push(self.text_runs(&call.args));
        }
        // The constructor's own arguments.
        let mut positional = 0;
        let mut children: Vec<&Expr> = Vec::new();
        // `Pager($page, count) { index in … }`: the pages' count, and the closure the pager calls for the pages near the one in front (`Pager.kt`).
        let pages = node == "Pager"
            && call.trailing.as_deref().is_some_and(|t| self.file.checked.pager_pages.contains(&t.span));
        // `Button(Icon(.link), Text(site))`: a button given more than one view lays them side by side, as its trailing
        // builder's (one content, in a `ButtonRow`), not one composable lambda each.
        // An admonition's views (`Admonition(Text(title).weight(.medium), Text(text))`) are its content too, one under the other.
        let button_views = if matches!(node, "Button" | "Admonition") {
            call.args
                .iter()
                .filter(|a| a.label.is_none() && matches!(self.ty_of(&a.value), Some(Ty::View(_))))
                .count()
        } else {
            0
        };
        // `Button(icon: .close, label: "Close")` (`bloomui::icon_button`): its icon is its content, its label (or the glyph's word of
        // Bloom's) its name, and it is icon-only; the configuration it takes by default is added after its modifiers (below).
        let icon_button = (node == "Button" && !self.decls.views.contains_key("Button"))
            .then(|| bloom_lang::bloomui::icon_button(call))
            .flatten();
        if let Some(form) = &icon_button {
            let glyph = self.token_or_expr("Icon", "icon", form.icon);
            args.push(format!("{{\n{}Icon({glyph})\n{p}}}", pad(indent + 1)));
            args.push("iconOnly = true".into());
            if !mods.iter().any(|(n, _)| *n == "label") {
                let label = match (form.label, form.word) {
                    (Some(label), _) => self.expr(label),
                    (None, word) => format!("String__common(CommonString.{})", word.unwrap_or("more")),
                };
                args.push(format!("label = {label}"));
            }
        }
        for a in call.args.iter().filter(|_| !runs && icon_button.is_none()) {
            let label = a.label.as_ref().map(|l| l.name.as_str());
            let text = match (node, label) {
                ("Menu" | "ContextMenu" | "HoldPicker" | "HoldOption", None) if positional == 0 => {
                    self.view_arg(&a.value, indent)
                }
                ("MessageContextMenu", None) if positional == 0 => {
                    format!("content = {}", self.view_arg(&a.value, indent))
                }
                ("MessageContextMenu", None) if positional == 1 => {
                    format!("actions = {}", self.message_actions(&a.value))
                }
                ("MessageContextMenu", None) if positional == 2 => {
                    let ExprKind::Record(options) = &a.value.kind else {
                        self.unsupported(a.value.span, "message menu options outside a record literal");
                        continue;
                    };
                    for option in options {
                        let RecordEntry::Field { key, value } = option else {
                            self.unsupported(a.value.span, "spread options in a message menu");
                            continue;
                        };
                        let (param, text) = match key.name.as_str() {
                            "picker" => (
                                "picker",
                                format!(
                                    "({})?.let {{ BloomMessagePicker(it.label, it.icon, it.content) }}",
                                    self.expr(value)
                                ),
                            ),
                            "label" => ("menuLabel", self.expr(value)),
                            "speaker" => ("speaker", self.expr(value)),
                            "reactionTint" => {
                                ("reactionTint", self.token_or_expr("Button", "foreground", value))
                            }
                            option @ ("mine" | "reactionLabel" | "reactions" | "selected" | "selection"
                            | "onReact" | "onOpen") => (option, self.expr(value)),
                            other => {
                                self.unsupported(value.span, format!("message menu option `{other}`"));
                                continue;
                            }
                        };
                        args.push(format!("{param} = {text}"));
                    }
                    continue;
                }
                ("AiChatShell", None) if positional == 0 => self.view_arg(&a.value, indent),
                ("AiChatShell", None) if positional == 1 => {
                    positional += 1;
                    let ExprKind::Record(options) = &a.value.kind else {
                        self.unsupported(a.value.span, "AiChatShell options outside a record literal");
                        continue;
                    };
                    for option in options {
                        let RecordEntry::Field { key, value } = option else {
                            self.unsupported(a.value.span, "spread options in AiChatShell");
                            continue;
                        };
                        let name = key.name.as_str();
                        let v = match name {
                            "sidebar" | "mobileSidebar" | "rail" => self.view_arg(value, indent),
                            // A token's length, or points (`collapsedSidebarWidth: gemiesSidebarWidth(true)`).
                            "sidebarWidth"
                            | "collapsedSidebarWidth"
                            | "railWidth"
                            | "pageMaxWidth"
                            | "paneGap" => self.length_arg(value),
                            "sidebarCollapsed" | "navOpen" | "plain" | "drawerOnly" => self.expr(value),
                            "labels" => {
                                if let ExprKind::Record(labels) = &value.kind {
                                    for label in labels {
                                        if let RecordEntry::Field { key, value } = label
                                            && key.name == "closeNavigation"
                                        {
                                            args.push(format!("closeLabel = {}", self.expr(value)));
                                        }
                                    }
                                } else {
                                    self.unsupported(
                                        value.span,
                                        "AiChatShell labels outside a record literal",
                                    );
                                }
                                continue;
                            }
                            _ => {
                                self.unsupported(value.span, format!("AiChatShell option `{name}`"));
                                continue;
                            }
                        };
                        args.push(format!("{name} = {v}"));
                    }
                    continue;
                }
                ("Icon" | "IconCircle" | "Action" | "GroupedSectionIcon", None) if positional == 0 => {
                    self.token_or_expr(node, "icon", &a.value)
                }
                // `ListItem(Text(n.title).weight(.semibold).lines(1))`: a view as the title, drawn in the title's place (the
                // runtime's `titleView`), as the DOM draws it; the runtime's `title` is the text's.
                ("ListItem", None)
                    if positional == 0 && matches!(self.ty_of(&a.value), Some(Ty::View(_))) =>
                {
                    positional += 1;
                    let view = self.view_arg(&a.value, indent);
                    args.push(format!("titleView = {view}"));
                    continue;
                }
                ("Pager", None) if pages && positional == 1 => format!("count = {}", self.expr(&a.value)),
                // `EdgeScrim(.bottom)`: the edge its colour is solid at, an `Edge`.
                ("EdgeScrim", None) if positional == 0 => {
                    format!("edge = {}", self.token_or_expr(node, "edge", &a.value))
                }
                ("VStack" | "HStack" | "ZStack", Some(l)) => {
                    format!("{} = {}", kw(l), self.token_or_expr(node, l, &a.value))
                }
                // #1122's `VirtualList(people, renderRow)` (`rowContent:` too): a function of the
                // item, handed the runtime's row's item.
                ("VirtualList" | "List", None | Some("rowContent"))
                    if (positional == 1 || label.is_some())
                        && self.file.checked.row_values.contains(&a.value.id) =>
                {
                    positional += 1;
                    let f = self.expr(&a.value);
                    args.push(format!("row = {{ row__ -> {}(row__.item) }}", wrap_postfix(&f)));
                    continue;
                }
                ("VirtualList" | "List", None) if positional == 1 => {
                    // The row: a closure drawing a view.
                    match &a.value.kind {
                        ExprKind::Closure(c) => {
                            positional += 1;
                            let row = self.view_closure(c, indent);
                            args.push(format!("row = {row}"));
                            continue;
                        }
                        _ => self.expr(&a.value),
                    }
                }
                ("NavigationStack", Some("root")) => format!("root = {}", self.expr(&a.value)),
                // `leading:`, the page before the first tab (a camera before Home): a content the pager draws there.
                ("NavigationStack", Some("leading")) => {
                    format!("leading = {}", self.view_arg(&a.value, indent))
                }
                // `action:`, the bar's primary action (Bloom's FAB beside the tabs): a content the bar draws, as `BottomBar(…).action(…)`'s.
                ("NavigationStack", Some("action")) => {
                    format!("action = {}", self.view_arg(&a.value, indent))
                }
                // `Divider(Text("or"))`, `Admonition(Text("…"))`: a plain text is the node's own
                // label (drawn in its type, as the TypeScript runtime's `dividerLabel` reads it);
                // any other view is drawn as it is.
                ("Admonition", None)
                    if button_views > 1 && matches!(self.ty_of(&a.value), Some(Ty::View(_))) =>
                {
                    positional += 1;
                    children.push(&a.value);
                    continue;
                }
                ("Divider" | "Admonition", None) if positional == 0 => {
                    positional += 1;
                    let param = if node == "Divider" { "label" } else { "text" };
                    match plain_text(&a.value) {
                        Some(t) => args.push(format!("{param} = {}", self.expr(t))),
                        None if matches!(self.ty_of(&a.value), Some(Ty::View(_))) => {
                            let view = self.view_arg(&a.value, indent);
                            let param = if node == "Divider" { "label" } else { "content" };
                            args.push(format!("{param} = {view}"));
                        }
                        None => args.push(format!("{param} = {}", self.expr(&a.value))),
                    }
                    continue;
                }
                // `Grid(cells…)`, `Grid(xs.map { … })`: its cells are its content.
                ("Grid" | "BottomToolbar" | "ButtonGroup" | "FAB", None) => {
                    positional += 1;
                    children.push(&a.value);
                    continue;
                }
                // `AmbientField({ entrance: true, paused: false, intensity: 0.8, layout: "sheet", state: "idle", input: level,
                // output: level })`: the field's options as the runtime's parameters, its two kinds written as words.
                ("AmbientField", None) if positional == 0 => {
                    positional += 1;
                    let ExprKind::Record(fields) = &a.value.kind else {
                        self.unsupported(a.value.span, "ambient field options that are not a record literal");
                        continue;
                    };
                    for field in fields {
                        match field {
                            RecordEntry::Field { key, value }
                                if matches!(
                                    key.name.as_str(),
                                    "entrance" | "paused" | "intensity" | "input" | "output"
                                ) =>
                            {
                                args.push(format!("{} = {}", key.name, self.expr(value)));
                            }
                            RecordEntry::Field { key, value }
                                if matches!(key.name.as_str(), "layout" | "state") =>
                            {
                                let class =
                                    if key.name == "layout" { "AmbientLayout" } else { "AmbientState" };
                                let word = match &value.kind {
                                    ExprKind::Str { parts, .. }
                                        if let [StrPart::Text(w)] = parts.as_slice() =>
                                    {
                                        Some(token_name(w))
                                    }
                                    ExprKind::ImplicitMember(w) => Some(w.name.clone()),
                                    _ => None,
                                };
                                match word {
                                    Some(w) => args.push(format!("{} = {class}.{w}", key.name)),
                                    None => args.push(format!("{} = {}", key.name, self.expr(value))),
                                }
                            }
                            RecordEntry::Field { key, .. } => {
                                self.unsupported(key.span, format!("the ambient field's `{}`", key.name));
                            }
                            RecordEntry::Spread(value) => {
                                self.unsupported(value.span, "a spread ambient field option");
                            }
                        }
                    }
                    continue;
                }
                // `AiChatUserMessage(view, { animate: false, actions: view })`, `AiChatAssistantMessage(view, { animate, feedback: view })`:
                // the turn's lines, then its options (the views of the app's, `actions` and `feedback`, as composable lambdas).
                ("AiChatUserMessage" | "AiChatAssistantMessage", None) if positional == 0 => {
                    positional += 1;
                    children.push(&a.value);
                    continue;
                }
                ("AiChatUserMessage" | "AiChatAssistantMessage", None) if positional == 1 => {
                    positional += 1;
                    let ExprKind::Record(fields) = &a.value.kind else {
                        self.unsupported(
                            a.value.span,
                            format!("{node}'s options that are not a record literal"),
                        );
                        continue;
                    };
                    let view_option = if node == "AiChatUserMessage" { "actions" } else { "feedback" };
                    for field in fields {
                        match field {
                            RecordEntry::Field { key, value } if key.name == "animate" => {
                                args.push(format!("animate = {}", self.expr(value)));
                            }
                            // `feedback: false` is the React default's absence: no row; `true` is the like, dislike and
                            // copy row, which needs the app's handlers and is the app's to draw.
                            RecordEntry::Field { key, value }
                                if key.name == "feedback" && matches!(value.kind, ExprKind::Bool(false)) => {}
                            RecordEntry::Field { key, value }
                                if key.name == view_option && !matches!(value.kind, ExprKind::Bool(_)) =>
                            {
                                let view = self.view_arg(value, indent);
                                args.push(format!("{} = {view}", key.name));
                            }
                            RecordEntry::Field { key, value } => {
                                self.unsupported(
                                    value.span,
                                    format!("{node}'s option `{}` (the row under the turn is a view of the app's: `{view_option}`)", key.name),
                                );
                            }
                            RecordEntry::Spread(value) => {
                                self.unsupported(value.span, format!("a spread {node} option"));
                            }
                        }
                    }
                    continue;
                }
                // `AiChatMessageLine("text")`, `AiChatMessageLine(view)`: a paragraph of the turn, or a block of it.
                ("AiChatMessageLine", None) if matches!(self.ty_of(&a.value), Some(Ty::Str)) => {
                    positional += 1;
                    args.push(format!("text = {}", self.expr(&a.value)));
                    continue;
                }
                ("AiChatMessageLine", None) if matches!(self.ty_of(&a.value), Some(Ty::View(_))) => {
                    positional += 1;
                    children.push(&a.value);
                    continue;
                }
                // Whether the composer holds files to send (the `attachments` option, non-empty): the action is then send even with an
                // empty draft. The slots hold it as the Kotlin condition; a custom preview instead supplies its own flag.
                ("PortableComposer", Some("hasAttachments")) => {
                    let held = composer_slots.and_then(|s| s.get("hasAttachments")).cloned();
                    let value = held.unwrap_or_else(|| self.expr(&a.value));
                    args.push(format!("hasAttachments = {value}"));
                    continue;
                }
                // A composer's own parts (`leading`, `modeControl`, `trailing`, `emptyAction`): a view held as a
                // composable lambda, or `null` when the option is not given.
                (
                    "PortableComposer",
                    Some(
                        slot @ ("leading" | "modeControl" | "compactModeControl" | "trailing" | "emptyAction"
                        | "above" | "outside" | "recordingRow"),
                    ),
                ) => {
                    if let Some(drawn) = composer_slots.and_then(|s| s.get(slot)) {
                        args.push(format!("{slot} = {drawn}"));
                    } else if matches!(a.value.kind, ExprKind::None) {
                        args.push(format!("{slot} = null"));
                    } else {
                        let view = self.view_arg(&a.value, indent);
                        args.push(format!("{slot} = {view}"));
                    }
                    continue;
                }
                // `MessageBubble("incoming", "hello")`: the side, then its text (a view is its content).
                ("MessageBubble", None) if positional == 0 => {
                    positional += 1;
                    match &a.value.kind {
                        ExprKind::ImplicitMember(side) => {
                            args.push(format!("direction = MessageTone.{}", side.name))
                        }
                        // The language takes the side as a word (`MessageBubble("incoming", …)`).
                        ExprKind::Str { parts, .. } if let [StrPart::Text(side)] = parts.as_slice() => {
                            args.push(format!("direction = MessageTone.{}", token_name(side)))
                        }
                        _ => args.push(format!("direction = {}", self.expr(&a.value))),
                    }
                    continue;
                }
                ("MessageBubble", None) if matches!(self.ty_of(&a.value), Some(Ty::Str)) => {
                    positional += 1;
                    args.push(format!("text = {}", self.expr(&a.value)));
                    continue;
                }
                ("MessageBubble", None) if matches!(self.ty_of(&a.value), Some(Ty::View(_))) => {
                    positional += 1;
                    children.push(&a.value);
                    continue;
                }
                // `ImageMessage("file:///photo.jpg")`, `ImageMessage(urls)`, `ImageMessage(url, 0.75)`: a photo, or the
                // album of a list; then the picture's aspect ratio (width over height) when it is known.
                ("ImageMessage", None) if positional == 0 => {
                    positional += 1;
                    if matches!(self.ty_of(&a.value), Some(Ty::List(_))) {
                        args.push(format!("sources = {}", self.expr(&a.value)));
                    } else {
                        args.push(format!("sources = listOf({})", self.expr(&a.value)));
                    }
                    continue;
                }
                ("ImageMessage", None) if positional == 1 => {
                    positional += 1;
                    args.push(format!("aspectRatio = ({}).toFloat()", self.expr(&a.value)));
                    continue;
                }
                // `ComposerBanner("reply", "Ada", { preview, onClose, closeLabel })`.
                ("ComposerBanner", None) if positional == 0 => {
                    positional += 1;
                    let kind = match &a.value.kind {
                        ExprKind::Str { parts, .. } if let [StrPart::Text(k)] = parts.as_slice() => {
                            format!("BannerKind.{}", token_name(k))
                        }
                        ExprKind::ImplicitMember(k) => format!("BannerKind.{}", k.name),
                        _ => format!("BannerKind.valueOf({})", self.expr(&a.value)),
                    };
                    args.push(format!("kind = {kind}"));
                    continue;
                }
                ("ComposerBanner", None) if positional == 1 => {
                    positional += 1;
                    args.push(format!("title = {}", self.expr(&a.value)));
                    continue;
                }
                ("ComposerBanner" | "SuggestionList", None) if positional == 2 => {
                    positional += 1;
                    let ExprKind::Record(fields) = &a.value.kind else {
                        self.unsupported(
                            a.value.span,
                            format!("{node}'s options other than a record literal"),
                        );
                        continue;
                    };
                    let list = call.args.get(1).map(|x| &x.value);
                    for field in fields {
                        match field {
                            RecordEntry::Field { key, value }
                                if node == "ComposerBanner"
                                    && matches!(key.name.as_str(), "preview" | "closeLabel") =>
                            {
                                args.push(format!("{} = {}", key.name, self.expr(value)));
                            }
                            RecordEntry::Field { key, value }
                                if node == "ComposerBanner" && key.name == "onClose" =>
                            {
                                args.push(format!("onClose = {}", self.handler(value)));
                            }
                            RecordEntry::Field { key, value }
                                if node == "SuggestionList" && key.name == "onSelectSuggestion" =>
                            {
                                // The app's handler takes its own suggestion (its struct) and the row's index.
                                let f = self.handler(value);
                                let items = list.map(|l| self.expr(l)).unwrap_or_default();
                                args.push(format!("onSelect = {{ id -> val at = {items}.indexOfFirst {{ it.id == id }}; if (at >= 0) {items}[at].selectedAt(at.toLong(), {f}) }}"));
                            }
                            RecordEntry::Field { key, value }
                                if node == "SuggestionList" && key.name == "activeIndex" =>
                            {
                                args.push(format!("activeIndex = {}", self.expr(value)));
                            }
                            // Searching and nothing found, their words, the list's name and its tallest (the DOM's options).
                            RecordEntry::Field { key, value }
                                if node == "SuggestionList"
                                    && matches!(
                                        key.name.as_str(),
                                        "loading" | "showEmpty" | "loadingLabel" | "emptyLabel" | "label"
                                    ) =>
                            {
                                args.push(format!("{} = {}", key.name, self.expr(value)));
                            }
                            RecordEntry::Field { key, value }
                                if node == "SuggestionList" && key.name == "maxHeight" =>
                            {
                                args.push(format!("maxHeight = ({}).toDouble()", self.expr(value)));
                            }
                            // The arrows' highlighted row: a hardware keyboard's, which a touch list has none of to report.
                            RecordEntry::Field { key, value }
                                if node == "SuggestionList" && key.name == "onActiveIndexChange" =>
                            {
                                args.push(format!("onActiveIndexChange = {}", self.handler(value)));
                            }
                            RecordEntry::Field { key, .. } => {
                                self.unsupported(key.span, format!("{node}'s option `{}`", key.name));
                            }
                            RecordEntry::Spread(value) => {
                                self.unsupported(value.span, format!("a spread {node} option"));
                            }
                        }
                    }
                    continue;
                }
                // `SuggestionList("mention", people)`: what it lists, then the app's rows.
                ("SuggestionList", None) if positional == 0 => {
                    positional += 1;
                    let kind = match &a.value.kind {
                        ExprKind::Str { parts, .. } if let [StrPart::Text(k)] = parts.as_slice() => {
                            format!("SuggestionKind.{}", token_name(k))
                        }
                        ExprKind::ImplicitMember(k) => format!("SuggestionKind.{}", k.name),
                        _ => format!("SuggestionKind.valueOf({})", self.expr(&a.value)),
                    };
                    args.push(format!("kind = {kind}"));
                    continue;
                }
                // `ActivityHeatmap(days)`: the app's days (structs with a `date` and a `count`) as the runtime's.
                ("ActivityHeatmap", None) if positional == 0 => {
                    positional += 1;
                    // A list of the standard library's `ActivityHeatmapDay`s: their date and count, as any struct's.
                    let std_days = match self.ty_of(&a.value) {
                        Some(Ty::List(inner)) => matches!(inner.as_ref(), Ty::Adt(id, _)
                            if self.file.checked.defs.get(*id).is_some_and(|d| d.name == "ActivityHeatmapDay")),
                        _ => false,
                    };
                    if std_days {
                        let list = self.expr(&a.value);
                        args.push(format!(
                            "data = {list}.map {{ so.oxy.bloom.ui.HeatmapDay(date = it.date, count = it.count) }}"
                        ));
                        continue;
                    }
                    let days = self.struct_list(
                        &a.value,
                        "HeatmapDay",
                        &["date", "count"],
                        "an activity heatmap's days",
                    );
                    args.push(format!("data = {days}"));
                    continue;
                }
                ("SuggestionList", None) if positional == 1 => {
                    positional += 1;
                    let rows = self.struct_list(
                        &a.value,
                        "ComposerSuggestion",
                        &["id", "label", "handle", "description", "emoji", "group", "disabled", "avatar"],
                        "a suggestion list",
                    );
                    args.push(format!("suggestions = {rows}"));
                    continue;
                }
                // `ChatEmptyState({ title, description, notice, illustration, action })`: its options as the
                // runtime's parameters, the views as composable lambdas.
                ("ChatEmptyState", None) if positional == 0 => {
                    positional += 1;
                    let ExprKind::Record(fields) = &a.value.kind else {
                        self.unsupported(
                            a.value.span,
                            "chat empty state options that are not a record literal",
                        );
                        continue;
                    };
                    for field in fields {
                        match field {
                            RecordEntry::Field { key, value }
                                if matches!(key.name.as_str(), "title" | "description" | "notice") =>
                            {
                                args.push(format!("{} = {}", key.name, self.expr(value)));
                            }
                            RecordEntry::Field { key, value }
                                if matches!(key.name.as_str(), "illustration" | "action") =>
                            {
                                let view = self.view_arg(value, indent);
                                args.push(format!("{} = {view}", key.name));
                            }
                            RecordEntry::Field { key, .. } => {
                                self.unsupported(key.span, format!("the chat empty state's `{}`", key.name));
                            }
                            RecordEntry::Spread(value) => {
                                self.unsupported(value.span, "a spread chat empty state option");
                            }
                        }
                    }
                    continue;
                }
                // `SubscriptionPlans($plan, { productName, plans, selectorLabel, heroBackground, controls, primaryAction, moreBenefits,
                // terms, footer, fallback })`: the options as the runtime's parameters, the app's plans (a list of its structs, their
                // benefits a list of its structs) as the runtime's, the views as composable lambdas, the actions as its `SubscriptionAction`.
                ("SubscriptionPlans", None) if positional == 1 => {
                    positional += 1;
                    let ExprKind::Record(fields) = &a.value.kind else {
                        self.unsupported(
                            a.value.span,
                            "subscription plans options that are not a record literal",
                        );
                        continue;
                    };
                    for field in fields {
                        match field {
                            RecordEntry::Field { key, value }
                                if matches!(key.name.as_str(), "productName" | "selectorLabel") =>
                            {
                                args.push(format!("{} = {}", key.name, self.expr(value)));
                            }
                            RecordEntry::Field { key, value } if key.name == "heroBackgroundHeight" => {
                                args.push(format!("heroHeight = ({}).toInt()", self.expr(value)));
                            }
                            RecordEntry::Field { key, value } if key.name == "plans" => {
                                let plans = self.subscription_plans(value);
                                args.push(format!("plans = {plans}"));
                            }
                            RecordEntry::Field { key, value } if key.name == "terms" => {
                                let text = match self.ty_of(value) {
                                    Some(Ty::Str) => true,
                                    Some(Ty::Option(inner)) => matches!(inner.as_ref(), Ty::Str),
                                    _ => false,
                                };
                                if text {
                                    args.push(format!("terms = {}", self.expr(value)));
                                } else {
                                    let view = self.view_arg(value, indent);
                                    args.push(format!("termsContent = {view}"));
                                }
                            }
                            RecordEntry::Field { key, value }
                                if matches!(
                                    key.name.as_str(),
                                    "heroBackground" | "controls" | "footer" | "fallback"
                                ) =>
                            {
                                let view = self.view_arg(value, indent);
                                args.push(format!("{} = {view}", key.name));
                            }
                            RecordEntry::Field { key, value }
                                if matches!(key.name.as_str(), "primaryAction" | "moreBenefits") =>
                            {
                                let ExprKind::Record(parts) = &value.kind else {
                                    self.unsupported(
                                        value.span,
                                        format!("a `{}` that is not a record literal", key.name),
                                    );
                                    continue;
                                };
                                let mut action = Vec::new();
                                for part in parts {
                                    match part {
                                        RecordEntry::Field { key: k, value: v } if k.name == "onPress" => {
                                            action.push(format!("onPress = {}", self.handler(v)));
                                        }
                                        RecordEntry::Field { key: k, value: v }
                                            if matches!(
                                                k.name.as_str(),
                                                "label" | "disabled" | "loading"
                                            ) =>
                                        {
                                            action.push(format!("{} = {}", k.name, self.expr(v)));
                                        }
                                        RecordEntry::Field { key: k, .. } => {
                                            self.unsupported(
                                                k.span,
                                                format!("the subscription action's `{}`", k.name),
                                            );
                                        }
                                        RecordEntry::Spread(v) => {
                                            self.unsupported(v.span, "a spread subscription action");
                                        }
                                    }
                                }
                                args.push(format!(
                                    "{} = SubscriptionAction({})",
                                    key.name,
                                    action.join(", ")
                                ));
                            }
                            RecordEntry::Field { key, .. } => {
                                self.unsupported(key.span, format!("the subscription plans' `{}`", key.name));
                            }
                            RecordEntry::Spread(value) => {
                                self.unsupported(value.span, "a spread subscription plans option");
                            }
                        }
                    }
                    continue;
                }
                // `AgentAvatar({ preset: "blue_beret", color: "violet", accessory: "none" })`: the character, in its paint and
                // accessory. (`bodyColor` is a `#rrggbb`, `color` a Bloom colour name or a hex.) A character built from parts
                // (`shape:`, `eyes:`, `eyewear:`, `eyeSpacing:`) is drawn live by the runtime (`AvatarLive.kt`).
                ("AgentAvatar" | "AgentAvatarSelection", None) if positional == 0 => {
                    positional += 1;
                    let ExprKind::Record(fields) = &a.value.kind else {
                        self.unsupported(a.value.span, "an avatar character that is not a record literal");
                        continue;
                    };
                    for field in fields {
                        match field {
                            RecordEntry::Field { key, value }
                                if matches!(
                                    key.name.as_str(),
                                    "preset" | "color" | "bodyColor" | "accessory" | "accountColor"
                                ) || node == "AgentAvatar"
                                    && matches!(key.name.as_str(), "shape" | "eyes" | "eyewear") =>
                            {
                                args.push(format!("{} = {}", key.name, self.expr(value)));
                            }
                            RecordEntry::Field { key, value }
                                if node == "AgentAvatar" && key.name == "eyeSpacing" =>
                            {
                                args.push(format!("eyeSpacing = ({})?.toDouble()", self.expr(value)));
                            }
                            RecordEntry::Field { key, .. } => {
                                self.unsupported(key.span, format!("the avatar character's `{}`", key.name));
                            }
                            RecordEntry::Spread(value) => {
                                self.unsupported(value.span, "a spread avatar character");
                            }
                        }
                    }
                    continue;
                }
                // `Sparkline(series, { width: 50, height: 24 })`: its size, a rung of the space scale or points.
                ("Sparkline", None) if positional == 1 => {
                    positional += 1;
                    let ExprKind::Record(fields) = &a.value.kind else {
                        self.unsupported(a.value.span, "sparkline options that are not a record literal");
                        continue;
                    };
                    for field in fields {
                        match field {
                            RecordEntry::Field { key, value }
                                if matches!(key.name.as_str(), "width" | "height") =>
                            {
                                let length = self.length_arg(value);
                                args.push(format!("{} = {length}", key.name));
                            }
                            RecordEntry::Field { key, value } if key.name == "accessibilityLabel" => {
                                args.push(format!("label = {}", self.expr(value)));
                            }
                            RecordEntry::Field { key, .. } => {
                                self.unsupported(key.span, format!("the sparkline option `{}`", key.name));
                            }
                            RecordEntry::Spread(value) => {
                                self.unsupported(value.span, "a spread sparkline option");
                            }
                        }
                    }
                    continue;
                }
                // `AgentAvatar(character, { reactionKey: n, workingKey: n })`: what plays when a key changes.
                ("AgentAvatar", None) if positional == 1 => {
                    positional += 1;
                    let ExprKind::Record(fields) = &a.value.kind else {
                        self.unsupported(a.value.span, "avatar options that are not a record literal");
                        continue;
                    };
                    for field in fields {
                        match field {
                            RecordEntry::Field { key, value }
                                if matches!(
                                    key.name.as_str(),
                                    "reactionKey"
                                        | "workingKey"
                                        | "idleKey"
                                        | "entranceKey"
                                        | "workingCycles"
                                ) =>
                            {
                                args.push(format!("{} = {}", key.name, self.expr(value)));
                            }
                            RecordEntry::Field { key, .. } => {
                                self.unsupported(key.span, format!("the agent avatar option `{}`", key.name));
                            }
                            RecordEntry::Spread(value) => {
                                self.unsupported(value.span, "a spread agent avatar option");
                            }
                        }
                    }
                    continue;
                }
                // `AgentAvatarSelection(character, $selected, "Select Mira")`: the binding it toggles and its name.
                ("AgentAvatarSelection", None) if positional == 1 => {
                    positional += 1;
                    args.push(format!("selected = {}", self.expr(&a.value)));
                    continue;
                }
                ("AgentAvatarSelection", None) if positional == 2 => {
                    positional += 1;
                    args.push(format!("label = {}", self.expr(&a.value)));
                    continue;
                }
                // `Chip("Swift")`: the label; any views (`Chip(Icon(.star), Text("Swift"))`) its content.
                ("Chip", None) if matches!(self.ty_of(&a.value), Some(Ty::Str)) => {
                    positional += 1;
                    args.push(format!("label = {}", self.expr(&a.value)));
                    continue;
                }
                // `EmptyState("Title", Text("…"))`: the title, then the views between the explanation
                // and the actions; `SkeletonGroup(shapes…)`: its shapes.
                ("Chip" | "EmptyState" | "SkeletonGroup", None)
                    if matches!(self.ty_of(&a.value), Some(Ty::View(_))) =>
                {
                    positional += 1;
                    children.push(&a.value);
                    continue;
                }
                ("Button", None) if button_views > 1 && matches!(self.ty_of(&a.value), Some(Ty::View(_))) => {
                    positional += 1;
                    children.push(&a.value);
                    continue;
                }
                // `Tooltip(trigger, "words")`: the trigger is its content and the words its bubble's (a view as the bubble's
                // content is the web's alone).
                ("Tooltip", None) if positional == 0 && matches!(self.ty_of(&a.value), Some(Ty::View(_))) => {
                    positional += 1;
                    children.push(&a.value);
                    continue;
                }
                ("Tooltip", None) if positional == 1 => {
                    positional += 1;
                    if matches!(self.ty_of(&a.value), Some(Ty::View(_))) {
                        args.push(self.unsupported(
                            a.value.span,
                            "a view as a `Tooltip`'s bubble (its words are drawn)",
                        ));
                    } else {
                        args.push(format!("text = {}", self.expr(&a.value)));
                    }
                    continue;
                }
                // `ScrollArea(HStack { … })`, `ScrollView(VStack { … })`: its views are its content, as a trailing
                // builder's. Passed as a lambda in the first place they filled the runtime's first parameter (`ScrollArea`'s `axis`) and left `content` empty.
                ("ScrollArea" | "ScrollView", None) if matches!(self.ty_of(&a.value), Some(Ty::View(_))) => {
                    positional += 1;
                    children.push(&a.value);
                    continue;
                }
                // `Card(VStack { … })`: its views are its content.
                ("Card", None) if matches!(self.ty_of(&a.value), Some(Ty::View(_))) => {
                    positional += 1;
                    children.push(&a.value);
                    continue;
                }
                // `Field("Email", TextField(…))`: the children after the label are its content.
                ("Field", None) if positional >= 1 && matches!(self.ty_of(&a.value), Some(Ty::View(_))) => {
                    positional += 1;
                    children.push(&a.value);
                    continue;
                }
                // `LinearGradient(colors: […] | stops: […], startPoint:, endPoint:)`: the colours as the
                // runtime's `Colors`, each stop the runtime's `GradientStop`, the points `Anchor`s.
                (node @ ("LinearGradient" | "RadialGradient"), Some(l @ ("colors" | "stops"))) => {
                    let ExprKind::List(items) = &a.value.kind else {
                        args.push(
                            self.unsupported(a.value.span, "gradient colours that are not a list literal"),
                        );
                        continue;
                    };
                    let mut drawn = Vec::new();
                    for item in items {
                        let text = match &item.kind {
                            ExprKind::Call(stop) if self.file.checked.gradient_stops.contains(&item.id) => {
                                let [color, location] = stop.args.as_slice() else {
                                    drawn.push(self.unsupported(item.span, "this gradient stop"));
                                    continue;
                                };
                                let color = self.token_or_expr(node, "color", &color.value);
                                let location = self.expr(&location.value);
                                format!("GradientStop({color}, ({location}).toFloat())")
                            }
                            _ => self.token_or_expr(node, "color", item),
                        };
                        drawn.push(text);
                    }
                    format!("{l} = listOf({})", drawn.join(", "))
                }
                ("LinearGradient", Some(l @ ("startPoint" | "endPoint"))) => {
                    format!("{l} = {}", self.token_or_expr("LinearGradient", "anchor", &a.value))
                }
                // `RadialGradient(…, center: .center, startRadius: 0, endRadius: 120)`: the centre an `Anchor`, or the runtime's
                // `UnitPoint` for `UnitPoint(x: 0.37, y: 0.32)`; the radii in dp.
                ("RadialGradient", Some("center")) => match &a.value.kind {
                    ExprKind::Call(point)
                        if matches!(&point.callee.kind, ExprKind::Name(n) if n == "UnitPoint")
                            && point.args.len() == 2 =>
                    {
                        let x = self.expr(&point.args[0].value);
                        let y = self.expr(&point.args[1].value);
                        format!("center = UnitPoint(({x}).toDouble(), ({y}).toDouble())")
                    }
                    _ => format!("center = {}", self.token_or_expr("RadialGradient", "anchor", &a.value)),
                },
                ("RadialGradient", Some(l @ ("startRadius" | "endRadius"))) => {
                    format!("{l} = ({}).toDouble()", self.expr(&a.value))
                }
                // `Video(url:, poster:)` take the stdlib's `URL`s; the runtime plays their text.
                ("Video", Some(l @ ("url" | "poster"))) => format!("{l} = {}", self.url_text(&a.value)),
                // `FollowButton($following, { label:, followingLabel:, … })`: its labels, what it
                // says to assistive technology, and whether it is disabled.
                ("FollowButton", None) if positional == 1 => {
                    positional += 1;
                    if let ExprKind::Record(entries) = &a.value.kind {
                        for entry in entries {
                            match entry {
                                RecordEntry::Field { key, value }
                                    if matches!(
                                        key.name.as_str(),
                                        "label"
                                            | "followingLabel"
                                            | "accessibilityLabel"
                                            | "accessibilityHint"
                                            | "disabled"
                                    ) =>
                                {
                                    args.push(format!("{} = {}", key.name, self.expr(value)));
                                }
                                RecordEntry::Field { key, .. } => {
                                    self.unsupported(
                                        key.span,
                                        format!("the follow button option `{}`", key.name),
                                    );
                                }
                                RecordEntry::Spread(value) => {
                                    self.unsupported(value.span, "a spread follow button option");
                                }
                            }
                        }
                    } else {
                        self.unsupported(a.value.span, "follow button options that are not a record literal");
                    }
                    continue;
                }
                // `SuggestionStack(cards, { greeting:, subtitle:, onSelect:, onReadingChange:, foldRequest:, heading:, summary:, detail: })`:
                // the app's cards (a struct with `id`, `title`, `body` and `actionLabel` strings, and an `icon` it may leave
                // out), read field by field; the deck's options, and the app's own parts in place of the defaults: `heading` a
                // view, `summary` a function of the card, `detail` a function of the card and the action to call.
                ("SuggestionStack", None) if positional == 0 => {
                    positional += 1;
                    let fields = match self.ty_of(&a.value) {
                        Some(Ty::List(inner)) if let Ty::Adt(id, _) = inner.as_ref() => {
                            self.file.checked.defs.get(*id).map(|d| d.fields())
                        }
                        _ => None,
                    };
                    let has = |name: &str| {
                        fields
                            .as_ref()
                            .is_some_and(|f| f.iter().any(|field| field.name == name && field.ty == Ty::Str))
                    };
                    if !["id", "title", "body", "actionLabel"].iter().all(|n| has(n)) {
                        self.unsupported(
                            a.value.span,
                            "SuggestionStack cards without string id, title, body and actionLabel fields",
                        );
                    }
                    args.push(format!("items = {}", self.expr(&a.value)));
                    args.push("itemId = { it.id }".into());
                    args.push(if has("icon") {
                        "itemIcon = { it.icon }".into()
                    } else {
                        "itemIcon = { \"\" }".to_string()
                    });
                    args.push("itemTitle = { it.title }".into());
                    args.push("itemBody = { it.body }".into());
                    args.push("itemAction = { it.actionLabel }".into());
                    continue;
                }
                ("SuggestionStack", None) if positional == 1 => {
                    positional += 1;
                    let ExprKind::Record(options) = &a.value.kind else {
                        self.unsupported(a.value.span, "SuggestionStack options outside a record literal");
                        continue;
                    };
                    for option in options {
                        let RecordEntry::Field { key, value } = option else {
                            self.unsupported(a.value.span, "spread options in SuggestionStack");
                            continue;
                        };
                        let name = key.name.as_str();
                        let v = match name {
                            "greeting" | "subtitle" | "foldRequest" => self.expr(value),
                            "onSelect" | "onReadingChange" => self.handler(value),
                            "heading" => match &value.kind {
                                ExprKind::Closure(c) => self.view_closure(c, indent),
                                _ => self.view_arg(value, indent),
                            },
                            "summary" | "detail" => match &value.kind {
                                ExprKind::Closure(c) => self.view_closure(c, indent),
                                _ => {
                                    self.unsupported(
                                        value.span,
                                        format!("SuggestionStack `{name}` that is not a closure"),
                                    );
                                    continue;
                                }
                            },
                            _ => {
                                self.unsupported(value.span, format!("SuggestionStack option `{name}`"));
                                continue;
                            }
                        };
                        args.push(format!("{name} = {v}"));
                    }
                    continue;
                }
                // Project each choice lazily. The app owns its choice type (struct or record);
                // the shared select reads the same value/label fields as the DOM renderer.
                ("SettingsSelect", None) if positional == 2 => {
                    positional += 1;
                    if matches!(&a.value.kind, ExprKind::List(items) if items.is_empty()) {
                        args.extend(
                            ["items = emptyList<String>()", "itemValue = { it }", "itemLabel = { it }"]
                                .map(str::to_owned),
                        );
                    } else {
                        let fields = match self.ty_of(&a.value) {
                            Some(Ty::List(inner)) if let Ty::Adt(id, _) = inner.as_ref() => {
                                self.file.checked.defs.get(*id).map(|d| d.fields())
                            }
                            _ => None,
                        };
                        // A choice's `value` is what the binding holds (a string, an enum's case), its `label` the text shown.
                        if !fields.is_some_and(|fields| {
                            fields.iter().any(|field| field.name == "value")
                                && fields.iter().any(|field| field.name == "label" && field.ty == Ty::Str)
                        }) {
                            self.unsupported(
                                a.value.span,
                                "SettingsSelect choices without value and string label fields",
                            );
                        }
                        args.push(format!("items = {}", self.expr(&a.value)));
                        args.push("itemValue = { it.value }".into());
                        args.push("itemLabel = { it.label }".into());
                    }
                    continue;
                }
                // `AvatarGroup(faces)`: the app's members as the runtime's `AvatarFace`s.
                ("AvatarGroup", None) if positional == 0 => {
                    positional += 1;
                    let items = self.avatar_faces(&a.value);
                    args.push(format!("items = {items}"));
                    continue;
                }
                // `Avatar(url, { name: n, initials: i })`: the fallback disc's name and initials.
                ("Avatar", None) if positional == 1 => {
                    positional += 1;
                    if let ExprKind::Record(entries) = &a.value.kind {
                        for entry in entries {
                            match entry {
                                RecordEntry::Field { key, value }
                                    if matches!(key.name.as_str(), "name" | "initials") =>
                                {
                                    args.push(format!("{} = {}", key.name, self.expr(value)));
                                }
                                RecordEntry::Field { key, .. } => {
                                    self.unsupported(key.span, format!("the avatar option `{}`", key.name));
                                }
                                RecordEntry::Spread(value) => {
                                    self.unsupported(value.span, "a spread avatar option");
                                }
                            }
                        }
                    } else {
                        self.unsupported(a.value.span, "avatar options that are not a record literal");
                    }
                    continue;
                }
                (_, Some(l)) => format!("{} = {}", kw(l), self.expr(&a.value)),
                // A node's views spread from a list (`SortableChipRow(..links.map { link in SortableChip(…) })`): one content, each
                // element's view drawn in a loop, as a trailing builder's `for`.
                (_, None)
                    if a.spread
                        && matches!(self.ty_of(&a.value), Some(Ty::List(inner)) if matches!(**inner, Ty::View(_))) =>
                {
                    positional += 1;
                    children.push(&a.value);
                    continue;
                }
                // A view passed to a node (`Button(Text("Like"))`): a composable lambda. A node whose runtime function takes no view
                // in any overload (`AccordionTrigger(label: String)` once) is reported, not written as a call kotlinc refuses.
                (_, None) if matches!(self.ty_of(&a.value), Some(Ty::View(_))) => {
                    if crate::android::runtime_takes_view(node) == Some(false) {
                        self.unsupported(
                            a.value.span,
                            format!("a view as `{node}`'s argument (the runtime's `{node}` takes none)"),
                        );
                        continue;
                    }
                    self.view_arg(&a.value, indent)
                }
                (_, None) => self.expr(&a.value),
            };
            if label.is_none() {
                positional += 1;
            }
            args.push(text);
        }
        // A `ScrollArea`'s `.contentMargins`, one padding each, in order.
        let mut content_margins: Vec<String> = Vec::new();
        // A card's padding, inside its fill (`contentModifier`), in the order written.
        let mut card_padding: Vec<String> = Vec::new();
        // A text's `.font(…)`s, one style (`text_font`), where the first is written.
        let mut text_fonts: Vec<&Call> = Vec::new();
        let mut font_at = None;
        // The node's own modifiers, as its parameters.
        for (name, m) in mods {
            let arg = m.args.first();
            // A text editor's and a text field's `.font`s are one style as a text's are (a size and a face: `.font("28").font(.mono)`),
            // the words typed in them.
            if matches!(node, "Text" | "TextEditor" | "TextField" | "SecureField") && *name == "font" {
                if font_at.is_none() {
                    font_at = Some(args.len());
                    args.push(String::new());
                }
                text_fonts.push(m);
                continue;
            }
            if node == "BottomToolbar" && *name == "toolbar" {
                let mut content = String::new();
                for item in &m.args {
                    content.push_str(&self.view_expr(&item.value, indent + 1, None).unwrap_or_default());
                }
                if let Some(children) = &m.trailing {
                    content.push_str(&self.view_block(&children.body, indent + 1, None));
                }
                args.push(format!("actions = {{\n{content}{p}}}"));
                continue;
            }
            if node == "Card" && *name == "padding" {
                card_padding.push(self.layout_modifier(node, name, m));
                continue;
            }
            // A search's tokens and its trailing action are not drawn yet; the field, and its
            // collapsible button with `.presented`, are.
            if node == "Search"
                && matches!(*name, "tokens" | "trigger" | "trailing" | "inputRef" | "onSelectionChange")
            {
                self.unsupported(m.callee.span, format!("Search's `.{name}`"));
                continue;
            }
            // `.refreshable({ refreshing: r, onRefresh: { … }, onPull: { p in … } })`: the list's (or the scroll's) `refreshing`,
            // `onRefresh` and `onPull` (the app's own indicator, told the pull's progress). (On a list, a binding, or Swift's
            // `.refreshable { await … }`, not yet; a scroll's `.refreshable { await … }` is its own `refreshable`.)
            if *name == "refreshable"
                && (node == "VirtualList"
                    || (node == "ScrollView"
                        && matches!(arg.map(|a| &a.value.kind), Some(ExprKind::Record(_)))))
            {
                match arg.map(|a| &a.value.kind) {
                    Some(ExprKind::Record(entries)) => {
                        for entry in entries {
                            match entry {
                                RecordEntry::Field { key, value }
                                    if matches!(key.name.as_str(), "refreshing" | "onRefresh" | "onPull") =>
                                {
                                    let text = match &value.kind {
                                        ExprKind::Closure(c) => self.closure(c),
                                        _ => self.expr(value),
                                    };
                                    args.push(format!("{} = {text}", key.name));
                                }
                                RecordEntry::Field { key, .. } => {
                                    self.unsupported(key.span, format!("the refresh option `{}`", key.name));
                                }
                                RecordEntry::Spread(value) => {
                                    self.unsupported(value.span, "a spread refresh option");
                                }
                            }
                        }
                    }
                    _ => {
                        self.unsupported(
                            m.callee.span,
                            "`.refreshable` other than `{ refreshing, onRefresh }`",
                        );
                    }
                }
                continue;
            }
            // `.contentView { v in v.padding(.bottom, "64").spacing(.md) }` (the spec's `contentView`):
            // the layout of the view inside the scroll's content container, as the scroll's
            // `contentModifier` (its padding, frame and flex), `contentSpacing` and `contentAlignment`.
            if node == "ScrollView" && *name == "contentView" {
                let chain = m.trailing.as_deref().and_then(|c| match c.body.as_slice() {
                    [Stmt { kind: StmtKind::Expr(e), .. }] if c.params.len() == 1 => {
                        Some((c.params[0].name.name.clone(), e.clone()))
                    }
                    _ => None,
                });
                let Some((param, mut e)) = chain else {
                    self.unsupported(m.callee.span, "`.contentView` other than `{ v in v.… }`");
                    continue;
                };
                let mut layout = Vec::new();
                while let ExprKind::Call(call) = &e.kind {
                    let ExprKind::Field(object, member) = &call.callee.kind else { break };
                    match member.name.as_str() {
                        // The closure's `v` is untyped: its tokens are written as text (`"md"`).
                        "spacing" | "align" => {
                            let (param, class, node_name) = match member.name.as_str() {
                                "spacing" => ("contentSpacing", "Space", "ScrollView"),
                                _ => ("contentAlignment", "HAlign", "VStack"),
                            };
                            let value = call.args.first().map(|a| match &a.value.kind {
                                ExprKind::Str { parts, .. } if let [StrPart::Text(t)] = parts.as_slice() => {
                                    format!("{class}.{}", token_name(t))
                                }
                                _ => self.token_or_expr(node_name, member.name.as_str(), &a.value),
                            });
                            args.push(format!("{param} = {}", value.unwrap_or_default()));
                        }
                        // `v.padding("bottom", "64")`: tokens written as text (an edge, then a size)
                        // inside the closure, which the checker reads as strings.
                        "padding"
                            if !call.args.is_empty()
                                && call.args.iter().all(|a| {
                                    matches!(&a.value.kind, ExprKind::Str { parts, .. }
                                        if matches!(parts.as_slice(), [StrPart::Text(_)]))
                                }) =>
                        {
                            let texts: Vec<String> = call
                                .args
                                .iter()
                                .filter_map(|a| match &a.value.kind {
                                    ExprKind::Str { parts, .. } => match parts.as_slice() {
                                        [StrPart::Text(t)] => Some(t.clone()),
                                        _ => None,
                                    },
                                    _ => None,
                                })
                                .collect();
                            match texts.as_slice() {
                                [edge, size] if is_edge(edge) => layout
                                    .push(format!(".bloomPadding(Edge.{edge}, Space.{})", token_name(size))),
                                [size] => layout.push(format!(".bloomPadding(Space.{})", token_name(size))),
                                _ => {
                                    self.unsupported(
                                        call.callee.span,
                                        "this `.padding` in a scroll's `.contentView`",
                                    );
                                }
                            }
                        }
                        n @ ("padding" | "frame" | "flex" | "grow" | "shrink" | "basis" | "alignSelf") => {
                            layout.push(self.layout_modifier("ScrollView", n, call));
                        }
                        n => {
                            self.unsupported(
                                call.callee.span,
                                format!("`.{n}` in a scroll's `.contentView`"),
                            );
                        }
                    }
                    e = object.as_ref().clone();
                }
                if !matches!(&e.kind, ExprKind::Name(n) if *n == param) {
                    self.unsupported(m.callee.span, "`.contentView` other than `{ v in v.… }`");
                    continue;
                }
                if !layout.is_empty() {
                    // Written outermost last, as a view's chain is read.
                    in_compose_order(&mut layout);
                    args.push(format!("contentModifier = Modifier{}", layout.concat()));
                }
                continue;
            }
            // `.contentMargins(.horizontal, .lg)`: room inside the scroll's content, around what it
            // scrolls (React Native's `contentContainerStyle` padding), as a padding has it.
            if node == "ScrollArea" && *name == "contentMargins" {
                content_margins.push(self.layout_modifier("ScrollView", "padding", m));
                continue;
            }
            // `.safeAreaInset(.bottom, view, spacing)`: the view pinned at the scroll's edge, the content
            // inset by its measured height (and the spacing), so it scrolls clear of it. A `ScrollView`'s;
            // the other scrolls take it when they are drawn with the same parameters.
            if *name == "safeAreaInset" || *name == "safeAreaBar" {
                if node != "ScrollView" || *name == "safeAreaBar" {
                    self.unsupported(m.callee.span, format!("`.{name}` on `{node}`"));
                    continue;
                }
                let (edge, view, spacing) = match m.args.as_slice() {
                    [e, v] | [e, v, _] => (e, v, m.args.get(2)),
                    _ => {
                        self.unsupported(
                            m.callee.span,
                            "`.safeAreaInset` other than `(edge, view, spacing)`",
                        );
                        continue;
                    }
                };
                // A written edge, or an `InsetEdge` value (the runtime's own enum).
                let edge = match &edge.value.kind {
                    ExprKind::ImplicitMember(edge) => format!("InsetEdge.{}", edge.name),
                    _ => self.expr(&edge.value),
                };
                args.push(format!("insetEdge = {edge}"));
                args.push(format!("inset = {}", self.view_arg(&view.value, indent)));
                if let Some(spacing) = spacing {
                    args.push(format!(
                        "insetSpacing = {}",
                        self.token_or_expr("VStack", "spacing", &spacing.value)
                    ));
                }
                continue;
            }
            // `.scrollbar(.never)`: the platform's scroll indicator hidden. Compose draws none, so
            // `never` is what it does; an indicator shown (`scroll`, `hover`, `always`) is not yet.
            if node == "ScrollArea" && *name == "scrollbar" {
                let never = matches!(arg.map(|a| &a.value.kind),
                    Some(ExprKind::ImplicitMember(v)) if v.name == "never");
                if !never {
                    self.unsupported(m.callee.span, "a scroll indicator shown (`.scrollbar`)");
                }
                continue;
            }
            // `.scrollTargetBehavior(.paging)`: the list pages ([PagingList]); `.scrollPosition(id:
            // $current)`: the page in front, both ways, a `Binding`; on a list that does not page, a
            // row to scroll to the top, a request each time it is written.
            if node == "VirtualList" && *name == "scrollTargetBehavior" {
                args.push("paging = true".to_string());
                continue;
            }
            // `.keyboardNavigation(.rows)`: the rows are one focus group for a keyboard or a D-pad (j/k and ↓/↑ row by
            // row, Enter or the D-pad's centre opens the row), its only token.
            if node == "VirtualList" && *name == "keyboardNavigation" {
                args.push("keyboardNavigation = true".to_string());
                continue;
            }
            // `.screen()`: on the web the list scrolls the window (and binds the header to it); on
            // Kotlin the first scroll of a screen is the screen's already, so it draws nothing.
            if node == "VirtualList" && *name == "screen" {
                continue;
            }
            // `.estimatedItemSize(96)` (the room a row never drawn holds, FlashList's): a lazy column measures each row it composes,
            // so it has nothing to say here.
            if node == "VirtualList" && *name == "estimatedItemSize" {
                continue;
            }
            // `.headerFitsContent()`: the header's container stretched across the list at its content's height.
            if node == "VirtualList" && *name == "headerFitsContent" {
                args.push("headerFitsContent = true".to_string());
                continue;
            }
            if node == "VirtualList" && *name == "scrollPosition" {
                let id = m.args.iter().find(|a| a.label.as_ref().is_some_and(|l| l.name == "id"));
                match id {
                    Some(a) => args.push(format!("position = {}", self.expr(&a.value))),
                    None => {
                        self.unsupported(m.callee.span, "`.scrollPosition` without `id:`");
                    }
                }
                continue;
            }
            // `DatePicker`'s own modifiers: `.bounds(min, max)` is its two ends (either may be
            // `none`, `max` may be left out); `.unavailable` a function of the day, written as a
            // closure or a function of the program; `.labels({ … })` its own wording.
            if node == "DatePicker" && *name == "bounds" {
                for (param, a) in ["minDate", "maxDate"].iter().zip(m.args.iter()) {
                    args.push(format!("{param} = {}", self.expr(&a.value)));
                }
                continue;
            }
            // `Slider`'s own `.bounds(min, max)`, `.step(_)` and `.keyboardStep(_)`: numbers, an `Int` widened.
            if node == "Slider" && *name == "bounds" {
                for (param, a) in ["min", "max"].iter().zip(m.args.iter()) {
                    args.push(format!("{param} = ({}).toDouble()", self.expr(&a.value)));
                }
                continue;
            }
            if node == "Slider" && matches!(*name, "step" | "keyboardStep") {
                if let Some(a) = arg {
                    args.push(format!("{name} = ({}).toDouble()", self.expr(&a.value)));
                }
                continue;
            }
            // `TimeField`'s own `.bounds(min, max)`: its earliest and latest `"HH:mm"`.
            if node == "TimeField" && *name == "bounds" {
                for (param, a) in ["min", "max"].iter().zip(m.args.iter()) {
                    args.push(format!("{param} = {}", self.expr(&a.value)));
                }
                continue;
            }
            if node == "DatePicker" && *name == "unavailable" {
                let f = match (m.trailing.as_deref(), arg.map(|a| &a.value.kind)) {
                    (Some(c), _) => self.closure(c),
                    (None, Some(ExprKind::Name(n))) if self.decls.funcs.contains_key(n.as_str()) => {
                        format!("::{}", kw(n))
                    }
                    (None, Some(_)) => arg.map(|a| self.expr(&a.value)).unwrap_or_default(),
                    (None, None) => {
                        self.unsupported(m.callee.span, "`.unavailable` without a function");
                        continue;
                    }
                };
                args.push(format!("unavailable = {f}"));
                continue;
            }
            if node == "DatePicker" && *name == "labels" {
                let Some(ExprKind::Record(entries)) = arg.map(|a| &a.value.kind) else {
                    self.unsupported(m.callee.span, "date picker labels that are not a record literal");
                    continue;
                };
                let mut fields = Vec::new();
                for entry in entries {
                    match entry {
                        RecordEntry::Field { key, value }
                            if matches!(
                                key.name.as_str(),
                                "cancel" | "apply" | "previousMonth" | "nextMonth"
                            ) =>
                        {
                            fields.push(format!("{} = {}", key.name, self.expr(value)));
                        }
                        RecordEntry::Field { key, .. } => {
                            self.unsupported(key.span, format!("the date picker label `{}`", key.name));
                        }
                        RecordEntry::Spread(value) => {
                            self.unsupported(value.span, "a spread date picker label");
                        }
                    }
                }
                args.push(format!("labels = DatePickerLabels({})", fields.join(", ")));
                continue;
            }
            // `.hoverHighlight(active)` on a stack: the wash while `active`; bare, the pointer's, which Android has none of (`null`).
            if matches!(node, "VStack" | "HStack" | "ZStack") && *name == "hoverHighlight" {
                let value = arg.map(|a| self.expr(&a.value)).unwrap_or_else(|| "null".to_string());
                args.push(format!("hoverHighlight = {value}"));
                continue;
            }
            // `.portrait()`, `.paused()`, `.interactive()`: a still, a held pose, a tap that plays the reaction.
            if node == "AgentAvatar" && matches!(*name, "portrait" | "paused" | "interactive") {
                let value = arg.map(|a| self.expr(&a.value)).unwrap_or_else(|| "true".to_string());
                args.push(format!("{name} = {value}"));
                continue;
            }
            // `.selecting(inSelection)`, `.revealOnHover()`, `.onToggle { next in … }` of a selection avatar.
            if node == "AgentAvatarSelection" && matches!(*name, "selecting" | "revealOnHover" | "onToggle") {
                let value = match (*name, m.trailing.as_deref(), arg) {
                    (_, Some(c), _) => self.closure(c),
                    ("onToggle", None, Some(a)) => self.expr(&a.value),
                    (_, None, Some(a)) => self.expr(&a.value),
                    (_, None, None) => "true".to_string(),
                };
                args.push(format!("{name} = {value}"));
                continue;
            }
            // `.tint(.secondary)` on a reply's line: the interface talking, a status or a step.
            if node == "AiChatMessageLine" && *name == "tint" {
                let word = match arg.map(|a| &a.value.kind) {
                    Some(ExprKind::ImplicitMember(w)) => Some(w.name.clone()),
                    Some(ExprKind::Str { parts, .. }) => match parts.as_slice() {
                        [StrPart::Text(w)] => Some(token_name(w)),
                        _ => None,
                    },
                    _ => None,
                };
                match word {
                    Some(w) => args.push(format!("tone = AiChatLineTone.{w}")),
                    None => {
                        self.unsupported(m.callee.span, "a line's tint that is not a token");
                    }
                }
                continue;
            }
            // `.onLinkPress { url in … }`, `.onLinkPress(open)`: what a link does.
            if node == "Markdown" && *name == "onLinkPress" {
                let action = match (m.trailing.as_deref(), arg.map(|a| &a.value.kind)) {
                    (Some(c), _) => self.closure(c),
                    (None, Some(ExprKind::Name(n))) if self.decls.funcs.contains_key(n.as_str()) => {
                        format!("::{}", kw(n))
                    }
                    (None, Some(_)) => arg.map(|a| self.expr(&a.value)).unwrap_or_default(),
                    (None, None) => {
                        self.unsupported(m.callee.span, "`.onLinkPress` without an action");
                        continue;
                    }
                };
                args.push(format!("onLinkPress = {action}"));
                continue;
            }
            // What the display nodes do not draw yet is reported, not left for Gradle to find.
            if matches!(
                (node, *name),
                ("MessageBubble", "tail" | "metaOverlay" | "senderTint")
                    | ("Markdown", "codeBlock")
                    | ("Badge", "color")
                    | ("Chip", "hue")
                    | ("EmptyState", "suggestions" | "suggestionsLabel")
                    | ("Meter" | "ProgressBar", "indeterminate" | "fillDuration" | "reveal" | "revealMotion")
                    | (
                        "MeterRing" | "ProgressRing",
                        "indeterminate" | "fillDuration" | "cap" | "content" | "onStop" | "progress"
                    )
            ) {
                self.unsupported(m.callee.span, format!("{node}'s `.{name}`"));
                continue;
            }
            // `.rangeLabels("0", "100")`: the labels under a progress bar's ends.
            if node == "StatBar" && *name == "rangeLabels" {
                if let Some(min) = m.args.first() {
                    args.push(format!("minLabel = {}", self.expr(&min.value)));
                }
                if let Some(max) = m.args.get(1) {
                    args.push(format!("maxLabel = {}", self.expr(&max.value)));
                }
                continue;
            }
            // `.thickness(.sm)`: the bar's height, a rung of the space scale or points.
            // A list row's `.compactPadding(.xs)`: a rung of the space scale, points, or an app's length token, as a `Dp`.
            if node == "ListItem" && *name == "compactPadding" {
                if let Some(a) = arg {
                    // An app's token (`sidebarTree.space.row`) is a `Dp` in Kotlin already.
                    let token = matches!(&a.value.kind, ExprKind::Field(scale, _)
                        if matches!(&scale.kind, ExprKind::Field(table, _)
                            if matches!(&table.kind, ExprKind::Name(t) if self.is_token_table(t))));
                    let length = if token { self.expr(&a.value) } else { self.length_arg(&a.value) };
                    args.push(format!("compactPadding = {length}"));
                }
                continue;
            }
            // A ring's `.size(.xl)` across and `.thickness(.xxs)` stroke: rungs of the space scale or points.
            if matches!(node, "MeterRing" | "ProgressRing") && matches!(*name, "size" | "thickness") {
                if let Some(a) = arg {
                    let length = self.length_arg(&a.value);
                    args.push(format!("{name} = {length}"));
                }
                continue;
            }
            // `.segments(values, tints)`: the fill drawn as shares of the total, each in its tint (a `ColorRole` each).
            if matches!(node, "Meter" | "ProgressBar") && *name == "segments" {
                if let Some(values) = m.args.first() {
                    args.push(format!("segments = {}", self.expr(&values.value)));
                }
                if let Some(tints) = m.args.get(1) {
                    args.push(format!("segmentTints = {}", self.expr(&tints.value)));
                }
                continue;
            }
            // `.barCorner(.sm)`: the track's and the fill's corner, a rung of the corner scale (half the thickness by default).
            if matches!(node, "Meter" | "ProgressBar") && *name == "barCorner" {
                if let Some(a) = arg {
                    let corner = self.token_or_expr("Meter", "corner", &a.value);
                    args.push(format!("barCorner = {corner}"));
                }
                continue;
            }
            if matches!(node, "StatBar" | "SplitBar" | "Meter" | "ProgressBar") && *name == "thickness" {
                if let Some(a) = arg {
                    let length = self.length_arg(&a.value);
                    args.push(format!("thickness = {length}"));
                }
                continue;
            }
            // `.onClose { remove() }`, `.onClose(remove, "Remove tag")`: a remove button and its name.
            // `.footerAction("See all") { openAll() }`, `.footerAction("See all", openAll)`: the card's last row and what it does.
            if node == "GroupedSection" && *name == "footerAction" {
                let Some(label) = arg else {
                    self.unsupported(m.callee.span, "GroupedSection's `.footerAction` with no label");
                    continue;
                };
                let action = match (m.trailing.as_deref(), m.args.get(1)) {
                    (Some(c), _) => self.closure(c),
                    (None, Some(a)) => self.press_action(&a.value),
                    (None, None) => {
                        self.unsupported(m.callee.span, "GroupedSection's `.footerAction` with no action");
                        continue;
                    }
                };
                args.push(format!("footerLabel = {}", self.expr(&label.value)));
                args.push(format!("onFooterAction = {action}"));
                continue;
            }
            if node == "Chip" && *name == "onClose" {
                let action = match m.trailing.as_deref() {
                    Some(c) => self.closure(c),
                    None => arg.map(|a| self.press_action(&a.value)).unwrap_or_default(),
                };
                args.push(format!("onClose = {action}"));
                if let Some(label) = m.args.get(1) {
                    args.push(format!("closeLabel = {}", self.expr(&label.value)));
                }
                continue;
            }
            // `.action(Button("Retry").onPress { … })`: a button view, drawn in its place.
            if node == "EmptyState"
                && matches!(*name, "action" | "secondaryAction" | "illustration" | "caption")
            {
                if let Some(a) = arg {
                    // `.action(searching ? none : Button(…))`: the view while there is one.
                    let view = match &a.value.kind {
                        ExprKind::Ternary(c, then, otherwise)
                            if matches!(then.kind, ExprKind::None)
                                || matches!(otherwise.kind, ExprKind::None) =>
                        {
                            let cond = self.expr(c);
                            // A branch's view is a composable lambda, not the `if`'s block.
                            let branch = |me: &mut Self, e: &Expr| match e.kind {
                                ExprKind::None => "null".to_string(),
                                _ => match me.view_arg(e, indent) {
                                    v if v.starts_with('{') => format!("(@Composable {v})"),
                                    v => v,
                                },
                            };
                            let (a, b) = (branch(self, then), branch(self, otherwise));
                            format!("(if ({cond}) {a} else {b})")
                        }
                        _ => self.view_arg(&a.value, indent),
                    };
                    args.push(format!("{name} = {view}"));
                }
                continue;
            }
            // A Deck panel's or separator's `.resizeRange(min, max)`, and the row's `.revealPanel(id, key)`: their two values.
            if matches!(node, "DeckPanel" | "DeckSeparator")
                && *name == "resizeRange"
                && let [min, max] = m.args.as_slice()
            {
                let (min, max) = (self.expr(&min.value), self.expr(&max.value));
                args.push(format!("resizeMin = ({min}).toDouble()"));
                args.push(format!("resizeMax = ({max}).toDouble()"));
                continue;
            }
            if node == "DeckRow"
                && *name == "revealPanel"
                && let [id, key] = m.args.as_slice()
            {
                let (id, key) = (self.expr(&id.value), self.expr(&key.value));
                args.push(format!("revealPanel = ({id} to {key})"));
                continue;
            }
            // `.colors(background, foreground)` on a button: a brand's own fill and label, as a pair.
            if node == "Button"
                && *name == "colors"
                && let [background, foreground] = m.args.as_slice()
            {
                let (background, foreground) = (
                    self.token_or_expr("Button", "background", &background.value),
                    self.token_or_expr("Button", "foreground", &foreground.value),
                );
                // Infix `to` binds before `?:`. Group each fallback as a Pair argument.
                args.push(format!("colors = Pair({background}, {foreground})"));
                continue;
            }
            // `.tracking(0.5)`, `.tracking(spread)`: a letter spacing in points (the runtime's `trackingPoints`), beside an em token (`.wide`).
            if *name == "tracking"
                && let Some(a) = arg
                && !matches!(a.value.kind, ExprKind::ImplicitMember(_) | ExprKind::Str { .. })
                && !self.file.checked.swift_tokens.contains_key(&a.value.id)
            {
                let points = match &a.value.kind {
                    ExprKind::Int(n) => format!("{n}.0"),
                    _ if matches!(self.ty_of(&a.value), Some(Ty::Int)) => {
                        format!("({}).toDouble()", self.expr(&a.value))
                    }
                    _ => self.expr(&a.value),
                };
                args.push(format!("trackingPoints = {points}"));
                continue;
            }
            // A TrustBadge's press is a button's tap: no hold or double tap of its own.
            if node == "TrustBadge" && matches!(*name, "onLongPress" | "onDoubleTap") {
                self.unsupported(m.callee.span, format!("`.{name}` on a TrustBadge"));
                continue;
            }
            // A node that presses as itself takes a hold as its own `onLongPress` (`bloomNodePress`); a menu's row does not, and no
            // node takes a double tap: a parameter the runtime does not have would not compile.
            if (*name == "onLongPress" && node == "Item")
                || (*name == "onDoubleTap"
                    && matches!(
                        node,
                        "Button"
                            | "Chip"
                            | "FAB"
                            | "Action"
                            | "Item"
                            | "GroupedSectionItem"
                            | "Row"
                            | "ListItem"
                    ))
            {
                self.unsupported(m.callee.span, format!("`.{name}` on {node}"));
                continue;
            }
            // `Item(…).avatar(DestinationAvatar(…), .squircle)`: the row's picture in its glyph's place, and its silhouette.
            if node == "Item"
                && *name == "avatar"
                && let Some(a) = arg
            {
                let picture = self.expr(&a.value);
                args.push(format!("avatar = {picture}"));
                if let Some(shape) = m.args.get(1) {
                    let shape = self.avatar_shape(&shape.value);
                    args.push(format!("avatarShape = {shape}"));
                }
                continue;
            }
            let value = match (node, *name, arg) {
                // Width describes the anchored web popover; the Android select owns its sheet width.
                ("SettingsSelect", "width", _) => continue,
                // `.keyboardTaps(.handled)`: a tap reaches the row while the keyboard is up, which on Compose it always does.
                ("ScrollArea" | "ScrollView" | "ChipRow", "keyboardTaps", _) => continue,
                // The web's pointer buttons. A finger scrolls the row directly.
                ("ScrollArea", "scrollButtons", _) => continue,
                // `.openDelay(…)`: how long a pointer rests on a tooltip's trigger; a finger's hold waits the platform's long-press time.
                ("Tooltip", "openDelay", _) => continue,
                // `.revealMotion(…)` on a collapsible: Android plays the kit's reveal (300 ms ease-in-out); a named motion is the web's (the
                // standard library's `Motion` is in an app only when it animates).
                ("Collapsible", "revealMotion", _) => continue,
                // A button's press is its own on Compose already: a `clickable` inside a pressable row consumes the tap.
                ("Button", "stopPropagation", _) => continue,
                // `.tint(.inverse)`: the theme's text colour as the fill and its background as the label, the runtime's `inverted`.
                ("Button", "tint", Some(a)) if matches!(&a.value.kind, ExprKind::ImplicitMember(m) if m.name == "inverse") =>
                {
                    args.push("inverted = true".into());
                    continue;
                }
                // A tint chosen as a value (`mine ? .inverse : .accent`, `(…)`, `t ?? .accent`, a `ButtonTint`): the runtime's
                // `ButtonTint`, each member typed by the checker as Swift types it, its tone and whether it inverts read from it.
                // Any `.inverse` in it named a `Tone` that has none (`Unresolved reference 'inverse'`).
                ("Button", "tint", Some(a)) if self.may_invert(&a.value) => {
                    let tint = wrap_postfix(&self.expr(&a.value));
                    args.push(format!("inverted = {tint}.inverted"));
                    format!("{tint}.tone")
                }
                // Without a cap an auto-growing editor measures all its lines.
                ("TextEditor", "autoResize", None) => "Long.MAX_VALUE".to_string(),
                ("Search", "collapsible", None) => "true".to_string(),
                ("GroupedSectionItem", "wrapControl" | "chevron", None) => "true".to_string(),
                // A group's diameter and gap: a token's length, a number of dp, or an app's own token.
                ("AvatarGroup", "size" | "spacing", Some(a)) => self.dp_arg(node, name, &a.value),
                // `.size(small ? .lg : appTokens.avatarSize.row)`: a token and an app's `Dp`, so
                // both as a diameter in dp (Avatar's `Dp` overload); `.size(64)`, a diameter past the rungs, too.
                // An agent's avatar too (its `Dp` overload): `AgentAvatar(…).size(162)`, an editor's live preview.
                ("Avatar" | "AgentAvatar" | "AgentAvatarSelection", "size", Some(a))
                    if matches!(a.value.kind, ExprKind::Ternary(..))
                        || matches!(self.ty_of(&a.value), Some(Ty::Int | Ty::Float)) =>
                {
                    self.dp_arg(node, name, &a.value)
                }
                // `.shape(.heart)`, `.shape("4-sided-cookie")`: every one of Bloom's silhouettes (`Shapes.kt`), by its
                // name as the spec spells it.
                ("Avatar", "shape", Some(a)) => self.avatar_shape(&a.value),
                // `SpinnerIcon().size(.xl)`: an icon rung, as its side in dp.
                ("SpinnerIcon", "size", Some(a)) => {
                    let side = self.token_or_expr(node, name, &a.value);
                    if side.starts_with("IconSize.") { format!("{side}.dp") } else { format!("({side}).dp") }
                }
                // `Shape(…).stroke(.primary, .thick)`: the border's colour, and its width (a hairline rung) when given.
                ("Shape", "stroke", Some(a)) => {
                    if let Some(width) = m.args.get(1) {
                        // A written rung, or a `BorderWidth` value (a `Dp`, as the rungs are), never dropped for the thin one.
                        let width = match &width.value.kind {
                            ExprKind::ImplicitMember(w) => format!("BorderWidth.{}", token_name(&w.name)),
                            ExprKind::Str { parts, .. } if let [StrPart::Text(t)] = parts.as_slice() => {
                                format!("BorderWidth.{}", token_name(t))
                            }
                            _ => self.token_or_expr(node, "strokeWidth", &width.value),
                        };
                        args.push(format!("strokeWidth = {width}"));
                    }
                    self.token_or_expr(node, name, &a.value)
                }
                // A rendition for an image resolver (`"thumb"`): Kotlin loads the URL as it is.
                ("AvatarGroup", "variant", _) => continue,
                // `.pinned()`: a panel's frame behind a page that scrolls as a document: the web's. A card is its box here.
                ("Card", "pinned", _) => continue,
                ("AvatarGroup", "initials", _) => "true".to_string(),
                // A press on a member, its hover card and its rendition are not drawn on Kotlin yet.
                ("AvatarGroup", "onPressItem" | "hoverCard" | "itemAction" | "shape", _) => {
                    self.unsupported(m.callee.span, format!("AvatarGroup's `.{name}`"));
                    continue;
                }
                // The runtime draws every layout (`AvatarGroupLayout`), the cluster's magnetic bubbles too.
                // A written layout outside them is refused; an `AvatarLayout` value is read as the token it holds (`token_or_expr`).
                ("AvatarGroup", "layout", Some(a)) if matches!(&a.value.kind, ExprKind::ImplicitMember(l) if !matches!(l.name.as_str(), "stack" | "row" | "conversation" | "cluster")) =>
                {
                    self.unsupported(a.value.span, "an AvatarGroup layout that is not one of its own");
                    continue;
                }
                // A list row's leading slot: a view drawn in it (`.trailing` is every node's).
                // A list row's slot given only when a condition holds (`.trailing(if isActive {
                // Icon(…) })`): no slot otherwise, as React's `Item` drops a null one and its gap.
                ("Row" | "GroupedSectionItem", "leadingView" | "trailing", Some(a))
                    if let ExprKind::If(i) = &a.value.kind
                        && i.otherwise.is_none()
                        && let Cond::Expr(c) = &i.cond =>
                {
                    let test = self.expr(c);
                    let inner = self.view_block(&i.then.stmts, indent + 1, None);
                    format!("if ({test}) {{ {{\n{inner}{p}}} }} else null")
                }
                ("Row" | "GroupedSectionItem", "leadingView", Some(a)) => self.view_arg(&a.value, indent),
                // `.density("compact")`: the row's own density set, by name.
                ("Row", "density", Some(a)) => match &a.value.kind {
                    ExprKind::Str { parts, .. } if let [StrPart::Text(t)] = parts.as_slice() => {
                        format!("RowDensity.{}", token_name(t))
                    }
                    _ => format!("RowDensity.valueOf({})", self.expr(&a.value)),
                },
                ("Row", "subtitle", Some(a)) if matches!(self.ty_of(&a.value), Some(Ty::View(_))) => {
                    self.unsupported(a.value.span, "a list row's subtitle view (a string is drawn)");
                    continue;
                }
                // A menu row's key chord and a menu's own actions are not drawn on Kotlin yet.
                ("Item", "shortcut", _) => {
                    self.unsupported(m.callee.span, format!("a menu row's `.{name}`"));
                    continue;
                }
                ("Menu", "actions", _) => {
                    self.unsupported(m.callee.span, format!("a menu's `.{name}`"));
                    continue;
                }
                // The card's rung by default (`panel` is the same 20 on a phone; `concentric` is the
                // web's).
                ("Card", "radius", Some(a))
                    if matches!(
                        self.file.checked.swift_tokens.get(&a.value.id).map(String::as_str).or(
                            match &a.value.kind {
                                ExprKind::ImplicitMember(m) => Some(m.name.as_str()),
                                _ => None,
                            }
                        ),
                        Some("panel" | "concentric")
                    ) =>
                {
                    continue;
                }
                ("Card", "tint", Some(a)) if matches!(&a.value.kind, ExprKind::ImplicitMember(m) if m.name == "neutral") =>
                {
                    continue;
                }
                ("Card", "elevation", Some(a)) if matches!(&a.value.kind, ExprKind::ImplicitMember(m) if m.name == "floating") =>
                {
                    self.unsupported(a.value.span, "a card's `floating` elevation");
                    continue;
                }
                ("Card", "tint" | "align" | "justify" | "cornerCurve", _) => {
                    self.unsupported(m.callee.span, format!("a card's `.{name}`"));
                    continue;
                }
                // A list row's slots: views drawn in it.
                ("ListItem", "prefix" | "content" | "trailing", Some(a)) => self.view_arg(&a.value, indent),
                // The literal arms of a conditional are typed densities already.
                // Only a runtime string needs an enum lookup.
                ("ListItem", "density", Some(a)) => {
                    if matches!(
                        &a.value.kind,
                        ExprKind::Ternary(..)
                            | ExprKind::If(_)
                            | ExprKind::Paren(_)
                            | ExprKind::ImplicitMember(_)
                    ) || self.file.checked.swift_tokens.contains_key(&a.value.id)
                        || matches!(&a.value.kind, ExprKind::Str { parts, .. } if matches!(parts.as_slice(), [StrPart::Text(_)]))
                    {
                        let previous = std::mem::replace(&mut self.text_tokens, true);
                        let density = self.token_or_expr(node, name, &a.value);
                        self.text_tokens = previous;
                        density
                    } else {
                        format!("ListItemDensity.valueOf({})", self.expr(&a.value))
                    }
                }
                ("ListItem", "supporting", Some(a)) if matches!(self.ty_of(&a.value), Some(Ty::View(_))) => {
                    self.unsupported(a.value.span, "a list row's supporting view (a string is drawn)");
                    continue;
                }
                (
                    "ListItem",
                    "footnote" | "attachments" | "link" | "onPrefetch" | "rowActions" | "swipeActions"
                    | "swipeEnabled" | "contextMenu",
                    _,
                ) => {
                    self.unsupported(m.callee.span, format!("a list row's `.{name}`"));
                    continue;
                }
                // The material's own button and the glyph-only toggle are not drawn on Kotlin yet.
                ("FollowButton", "material" | "iconOnly", _) => {
                    self.unsupported(m.callee.span, format!("the follow button's `.{name}()`"));
                    continue;
                }
                // A contribution graph's cell and gap (`.cellSize("11")`, `.spacing(.sm)`): a rung of the space scale or points.
                ("ActivityHeatmap", "cellSize" | "spacing", Some(a)) => self.length_arg(&a.value),
                // Its thresholds, as numbers whatever their type.
                ("ActivityHeatmap", "levels", Some(a)) => match &a.value.kind {
                    ExprKind::List(items) => {
                        let items: Vec<String> = items.iter().map(|i| self.expr(i)).collect();
                        format!("listOf<Number>({})", items.join(", "))
                    }
                    _ => self.expr(&a.value),
                },
                // The colour of a day with none, and the colours of its steps (`[.info, .warning, .error]`): each a colour token or value.
                ("ActivityHeatmap", "emptyTint", Some(a)) => self.token_or_expr(node, name, &a.value),
                ("ActivityHeatmap", "colorScale", Some(a)) => match &a.value.kind {
                    ExprKind::List(items) => {
                        let items: Vec<String> =
                            items.iter().map(|i| self.token_or_expr(node, name, i)).collect();
                        format!("listOf<androidx.compose.ui.graphics.Color>({})", items.join(", "))
                    }
                    _ => self.expr(&a.value),
                },
                // Words of the app's own: a struct (or record) with `months` and `weekdays`, as the runtime's labels.
                ("ActivityHeatmap", "labels", Some(a)) => self.activity_heatmap_labels(&a.value),
                // What pressing a populated day does, given the day as the standard library's `ActivityHeatmapDay` (the runtime's
                // `HeatmapDay` turned into it), so `day.date` and `day.count` read as the app's own value.
                ("ActivityHeatmap", "onPressDay", _) => {
                    let action = match m.trailing.as_deref() {
                        Some(c) => self.closure(c),
                        None => arg.map(|a| self.expr(&a.value)).unwrap_or_default(),
                    };
                    // The closure is bound to a typed value first: an untyped `{ day -> … }` called in place has no type for `day`
                    // (kotlinc: "An explicit type is required on a value parameter").
                    format!(
                        "{{ d__: so.oxy.bloom.ui.HeatmapDay -> val pressed__: (so.oxy.bloom.std.ActivityHeatmapDay) -> Unit = {action}; pressed__(so.oxy.bloom.std.ActivityHeatmapDay(date = d__.date, count = d__.count)) }}"
                    )
                }
                // `.onError { error, info in … }`: called with what was thrown.
                ("ErrorBoundary", "onError", _) => match m.trailing.as_deref() {
                    Some(c) => self.closure(c),
                    None => arg.map(|a| self.expr(&a.value)).unwrap_or_default(),
                },
                // `.fallback { context in View }`: drawn in place of the content.
                // `.fallback(Image(still))`: the view drawn until the animation is (`Lottie.kt`).
                ("Lottie", "fallback", Some(a)) => self.view_arg(&a.value, indent),
                ("Lottie", "speed", Some(a)) => format!("({}).toDouble()", self.expr(&a.value)),
                ("ErrorBoundary", "fallback", _) => match m.trailing.as_deref() {
                    Some(c) => self.view_closure(c, indent),
                    None => arg.map(|a| self.view_arg(&a.value, indent)).unwrap_or_default(),
                },
                // `.selection(Binding(get:, set:))` of a menu's section: its getter may be `none`
                // (no row chosen) and its setter takes a chosen value (`MenuSelection`).
                ("Section", "selection", Some(a)) => match &a.value.kind {
                    ExprKind::Call(b)
                        if matches!(&b.callee.kind, ExprKind::Name(n) if n == "Binding")
                            && b.args.len() == 2 =>
                    {
                        let get = self.expr(&b.args[0].value);
                        let set = self.expr(&b.args[1].value);
                        format!("MenuSelection({{ {get} }}, {set})")
                    }
                    _ => {
                        let b = self.expr(&a.value);
                        format!("MenuSelection({{ {b}.get() }}, {{ {b}.set(it) }})")
                    }
                },
                // A grouped section's density and radius are not drawn on Kotlin yet (the
                // comfortable card, radius 28).
                ("GroupedSection", "density" | "radius", _) => {
                    self.unsupported(m.callee.span, format!("GroupedSection's `.{name}`"));
                    continue;
                }
                (_, "trailing" | "leadingView" | "decoration", Some(a)) => {
                    // `.trailing(if isActive { Icon(…) })`: drawn when its condition holds.
                    let inner = self.view_stmt(&a.value, indent + 1, None);
                    format!("{{\n{inner}{p}}}")
                }
                // A breadcrumb item's `.hoverMenu { … }` (the rows of the menu a long press opens) and a video's `.playerShelf { … }` (what
                // its TV player shows under its chrome while it is paused) and `.playerAuthorCard { … }` (the card its author opens): the
                // app's views, a composable lambda.
                ("BreadcrumbItem", "hoverMenu", None)
                | ("Video", "playerShelf", None)
                | ("Video", "playerAuthorCard", None)
                    if m.trailing.is_some() =>
                {
                    let c = m.trailing.as_deref().unwrap_or_else(|| unreachable!());
                    let inner = self.view_block(&c.body, indent + 1, None);
                    format!("{{\n{inner}{p}}}")
                }
                // `.trailing { … }`: a builder of views, a composable lambda.
                (_, "trailing", None) if m.trailing.is_some() => {
                    let c = m.trailing.as_deref().unwrap_or_else(|| unreachable!());
                    self.scopes.push("row");
                    let inner = self.view_block(&c.body, indent + 1, None);
                    self.scopes.pop();
                    format!("{{\n{inner}{p}}}")
                }
                // `.countFormat(compact)`: a function of the program, passed by reference.
                // A phone number's wording and its choosable countries: the runtime's own types, from record literals.
                ("PhoneInput", "labels", Some(a)) => {
                    self.record_as("PhoneInputLabels", &a.value, &["phoneNumber", "countryCode", "required"])
                }
                // A video's controls' wording (`VideoLabels`, the runtime's own type), from a record literal.
                ("Video", "labels", Some(a)) => self.record_as("VideoLabels", &a.value, VIDEO_LABEL_KEYS),
                ("PhoneInput", "countries", Some(a)) => match &a.value.kind {
                    ExprKind::List(items) => {
                        let items: Vec<String> = items
                            .iter()
                            .map(|item| self.record_as("PhoneCountry", item, &["iso2", "name", "dial"]))
                            .collect();
                        format!("listOf({})", items.join(", "))
                    }
                    _ => self.unsupported(a.value.span, "countries that are not a list literal"),
                },
                (_, "countFormat", Some(a)) => match &a.value.kind {
                    ExprKind::Name(n) if self.decls.funcs.contains_key(n.as_str()) => format!("::{}", kw(n)),
                    _ => self.expr(&a.value),
                },
                (_, "onPress", _) => match m.trailing.as_deref() {
                    Some(c) => self.closure(c),
                    None => arg.map(|a| self.press_action(&a.value)).unwrap_or_default(),
                },
                // A column's or a cell's width written as a token (`"120"`, `.fit`): a rung of the space scale, or `Length.fit`.
                ("TableColumn" | "TableCell", "width", Some(a))
                    if let ExprKind::Str { parts, .. } = &a.value.kind
                        && let [StrPart::Text(t)] = parts.as_slice() =>
                {
                    token_value(length_or_space("Length", t), t)
                }
                // `.contentTransition(.numeric, price)`: how a change of the text rolls (`RollingText`), and the value whose rise
                // or fall says which way.
                ("Text", "contentTransition", Some(a)) => {
                    if let Some(v) = m.args.get(1) {
                        let v = self.expr(&v.value);
                        args.push(format!("contentTransitionValue = {v}"));
                    }
                    // The chain's `.animation` timing (the last written, as the view's motion takes it): the roll plays over it, as
                    // the web reads the view's `--bl-motion-*`.
                    if let Some((_, call)) = chain.mods.iter().rev().find(|(n, _)| *n == "animation")
                        && let Some(timing) = call.args.first()
                        && timing.label.is_none()
                    {
                        let timing = self.expr(&timing.value);
                        args.push(format!("contentTransitionDuration = ({timing}).duration"));
                        args.push(format!("contentTransitionCurve = ({timing}).curve"));
                    }
                    self.token_or_expr(node, name, &a.value)
                }
                // `.sort(.descending) { … }`: the column's order, and what pressing its header does.
                ("TableColumn", "sort", Some(a)) => {
                    let action = match m.trailing.as_deref() {
                        Some(c) => Some(self.closure(c)),
                        None => m.args.get(1).map(|b| self.press_action(&b.value)),
                    };
                    if let Some(action) = action {
                        args.push(format!("onSort = {action}"));
                    }
                    self.token_or_expr(node, name, &a.value)
                }
                // A table body's empty band: a view, or a string in the band's type.
                ("TableBody", "emptyState", Some(a)) => {
                    if matches!(self.ty_of(&a.value), Some(Ty::View(_))) {
                        self.view_arg(&a.value, indent)
                    } else {
                        let text = self.expr(&a.value);
                        args.push(format!("emptyStateText = {text}"));
                        continue;
                    }
                }
                // What sits between a breadcrumb's items, and a column's or a breadcrumb item's leading view.
                ("Breadcrumb", "separatorView", Some(a))
                | ("TableColumn" | "BreadcrumbItem", "prefix", Some(a)) => self.view_arg(&a.value, indent),
                // A list's slots (`.headerContent(FocalPost(…))`): a view, a composable lambda,
                // drawn as the list's first or last item, or in place of its rows when it has none;
                // `.floatingContent(pill)` floats over the rows under the screen's top toolbar.
                (
                    "VirtualList",
                    "headerContent" | "footerContent" | "emptyState" | "floatingContent",
                    Some(a),
                ) => self.view_arg(&a.value, indent),
                // `.onEndReached(load, 2)`: the action, and how many viewports before the end.
                ("VirtualList" | "ScrollView", "onEndReached", _) => {
                    let action = match m.trailing.as_deref() {
                        Some(c) => self.closure(c),
                        None => arg.map(|a| self.expr(&a.value)).unwrap_or_default(),
                    };
                    if let Some(t) = m.args.get(1) {
                        let t = self.expr(&t.value);
                        args.push(format!("endThreshold = ({t}).toDouble()"));
                    }
                    action
                }
                // `.traceStroke("M…", 8)`: the stroke a traced mark's track and dash follow, and its width in the view box.
                ("SVGIcon", "traceStroke", Some(a)) => {
                    if let Some(w) = m.args.get(1) {
                        let w = self.expr(&w.value);
                        args.push(format!("traceWidth = ({w}).toDouble()"));
                    }
                    self.expr(&a.value)
                }
                (_, "lineLimit", Some(a)) => self.expr(&a.value),
                ("Video", "poster", Some(a)) => self.url_text(&a.value),
                // `.textShadow('0 1px 3px rgb(0 0 0 / 0.8)')`: the token is its CSS text-shadow
                // (`spec.scales.textShadow`), read here into the runtime's points.
                ("Text" | "TextEditor", "textShadow", Some(a)) => match &a.value.kind {
                    ExprKind::Str { parts, .. }
                        if let [StrPart::Text(css)] = parts.as_slice()
                            && let Some(spec) = text_shadow_spec(css) =>
                    {
                        spec
                    }
                    ExprKind::Str { .. } => {
                        self.unsupported(
                            a.value.span,
                            "a `.textShadow` other than a token of `scales.textShadow`",
                        );
                        continue;
                    }
                    // A `TextShadow` value or a choice of them: each token's spec, chosen by the token it holds.
                    _ => {
                        let token = self.token_string("textShadow", &a.value);
                        let arms: Vec<String> = bloom_language_compiler::spec::TOKEN_SETS
                            .iter()
                            .find(|(set, _)| *set == "textShadow")
                            .map(|(_, tokens)| {
                                tokens
                                    .iter()
                                    .filter_map(|t| {
                                        text_shadow_spec(t).map(|spec| format!("{t:?} -> {spec}"))
                                    })
                                    .collect()
                            })
                            .unwrap_or_default();
                        format!("when ({token}) {{ {}; else -> null }}", arms.join("; "))
                    }
                },
                (_, mname, Some(a)) => self.token_or_expr(node, mname, &a.value),
                // An action written as a trailing closure (`.onSubmit { … }`, `.onComplete { code in … }`).
                (_, _, None) if m.trailing.is_some() => {
                    self.closure(m.trailing.as_deref().unwrap_or_else(|| unreachable!()))
                }
                (_, _, None) => "true".to_string(),
            };
            let param = match *name {
                "foregroundStyle" => "foreground",
                "lineLimit" => "lines",
                "align" => "alignment",
                "controlSize" => "size",
                "buttonStyle" => "style",
                other => other,
            };
            // A parameter the runtime's node does not take is not drawn on Android: reported, never written for kotlinc to refuse.
            if let Some(params) = crate::android::runtime_params(node)
                && !params.contains(param)
            {
                self.unsupported(
                    m.callee.span,
                    format!("`.{name}` on `{node}` (the runtime's `{node}` takes no `{param}`)"),
                );
                continue;
            }
            args.push(format!("{param} = {value}"));
        }
        // A heading's face is the display face, its size the `.font` it has (`text_font`), or the body's when it has none.
        self.text_heading = node == "Text" && chain.mods.iter().any(|(name, m)| is_heading(name, m));
        if let Some(at) = font_at {
            args[at] = format!("font = {}", self.text_font(&text_fonts));
        } else if self.text_heading {
            args.push(format!("font = {}", self.text_font(&[])));
        }
        // `Divider()` directly in an `HStack`: a line from top to bottom, as the DOM's `.bl-h > .bl-divider` draws it, unless its
        // own `.axis(…)` names another (a variant's `.axis` then turns it from this one).
        if node == "Divider"
            && self.scopes.last() == Some(&"row")
            && !args.iter().any(|a| a.starts_with("axis = "))
        {
            args.push("axis = Axis.vertical".into());
        }
        // A variant's own modifier (`.when(.md) { v in v.font("48") }`): the argument is the variant's while its
        // condition holds, the last variant that holds deciding, as the chain reads.
        for (on, name, m) in &variants {
            let param = match name.as_str() {
                "foregroundStyle" => "foreground",
                "align" => "alignment",
                other => other,
            };
            let value = if node == "Text" && name == "font" {
                let mut fonts = text_fonts.clone();
                fonts.push(m);
                self.text_tokens = true;
                let font = self.text_font(&fonts);
                self.text_tokens = false;
                Some(font)
            } else {
                m.args.first().filter(|_| m.args.len() == 1).map(|a| {
                    self.text_tokens = true;
                    let value = self.token_or_expr(node, name, &a.value);
                    self.text_tokens = false;
                    value
                })
            };
            let head = format!("{param} = ");
            match (value, args.iter_mut().find(|a| a.starts_with(&head))) {
                (Some(value), Some(arg)) => {
                    let base = arg[head.len()..].to_string();
                    *arg = format!("{head}if ({on}) {value} else ({base})");
                }
                _ => {
                    self.unsupported(
                        m.callee.span,
                        format!("`.{name}` in a `.when(…)` variant, on a view with no `.{name}` of its own"),
                    );
                }
            }
        }
        if !card_padding.is_empty() {
            card_padding.reverse();
            args.push(format!("contentModifier = Modifier{}", card_padding.concat()));
        }
        // An icon button's configuration (`ICON_BUTTON_DEFAULTS`), each unless a modifier gave its own.
        if icon_button.is_some() {
            for (param, value) in bloom_lang::bloomui::ICON_BUTTON_DEFAULTS {
                let head = format!("{param} = ");
                let given = args.iter().any(|a| a.starts_with(&head))
                    || (param == "tint" && args.iter().any(|a| a == "inverted = true"));
                if !given {
                    let class = match param {
                        "tint" => "Tone",
                        "style" => "ButtonStyle",
                        "shape" => "ButtonShape",
                        _ => "ButtonSize",
                    };
                    args.push(format!("{head}{class}.{value}"));
                }
            }
        }
        // `Button(Icon(.more))`: an icon-only button, React's square (`isSquare`, the icon
        // variant): as wide as it is high, with the icon button's glyph.
        // The button holds one icon, or one view that is one (`Button(MyGlyph(kind))` with `MyGlyph`'s body an `Icon`), or says it is (`.iconOnly()`, which is
        // already an argument above and is not repeated).
        if node == "Button"
            && !args.iter().any(|a| a.starts_with("iconOnly = "))
            && matches!(call.args.as_slice(), [a] if a.label.is_none() && unwind(&a.value).is_some_and(|c| c.name == "Icon" || self.decls.icon_views.contains(c.name)))
        {
            args.push("iconOnly = true".into());
        }
        if !children.is_empty() {
            let mut inner = String::new();
            for child in children {
                match self.mapped_views(child, indent + 1) {
                    Some(text) => inner.push_str(&text),
                    None => match self.view_expr(child, indent + 1, None) {
                        Some(text) => inner.push_str(&text),
                        // A view the program holds (a stored property of type `View`) is drawn by calling it:
                        // `ToolbarGroup(a, b)` with `a` and `b` held drew an empty group.
                        None if matches!(self.ty_of(child), Some(Ty::View(_))) => {
                            let held = self.expr(child);
                            inner.push_str(&format!("{}{held}()\n", pad(indent + 1)));
                        }
                        None => {}
                    },
                }
            }
            if node == "Button" {
                args.insert(0, format!("content = {{ ButtonRow {{\n{inner}{p}}} }}"));
            } else {
                args.push(format!("content = {{\n{inner}{p}}}"));
            }
        }
        if !content_margins.is_empty() {
            args.push(format!("contentModifier = Modifier{}", content_margins.concat()));
        }
        // The editor's default form fill lives inside its shape. A declared background is
        // already in the modifier chain and must remain visible, including transparent glass.
        if node == "TextEditor" && chain.mods.iter().any(|(name, _)| *name == "background") {
            args.push("useDefaultBackground = false".to_string());
        }
        // `.frame(width: .fit)`: the editor as wide as its words (a story's words on their plate), not its parent's width.
        if node == "TextEditor"
            && chain.mods.iter().any(|(name, m)| {
                *name == "frame"
                    && m.args.iter().any(|a| {
                        a.label.as_ref().is_some_and(|l| l.name == "width")
                            && matches!(&a.value.kind, ExprKind::ImplicitMember(m) if m.name == "fit")
                    })
            })
        {
            args.push("fit = true".to_string());
        }
        if let Some(m) = modifier {
            args.push(format!("modifier = {m}"));
        }
        // An option given twice (`VStack(alignment: .center) { … }.alignment(.center)`): the later one, as a modifier set again on the DOM.
        let named = |a: &String| {
            let (head, _) = a.split_once(" = ")?;
            head.chars().all(|c| c.is_alphanumeric() || c == '_').then(|| head.to_string())
        };
        let mut seen = HashSet::new();
        let mut kept: Vec<String> = Vec::new();
        for a in args.into_iter().rev() {
            if let Some(n) = named(&a)
                && !seen.insert(n)
            {
                continue;
            }
            kept.push(a);
        }
        kept.reverse();
        let mut args = kept;
        if node == "PortableComposer" && !args.iter().any(|a| a.starts_with("inDock = ")) {
            args.push("inDock = LocalFloatingBottomToolbarInput.current".into());
            if !args.iter().any(|a| a.starts_with("dockEdge = ")) {
                args.push("dockEdge = dockControlEdge".into());
            }
            if !args.iter().any(|a| a.starts_with("dockActionEdge = ")) {
                args.push("dockActionEdge = dockActionEdge".into());
            }
        }
        // Children: a trailing builder, or a Button's action.
        let trailing = call.trailing.as_deref();
        match (node, trailing) {
            // `Button { Icon(.arrowUp); Text("New") }.onPress(f)`: with no label, or a press given
            // by `.onPress`, the trailing closure is the button's content (its views, in a row as
            // React Native's button lays its children), not its action.
            // `Button(action: like) { Label("12", icon: .like) }` (SwiftUI's): the action is its press, the trailing closure its content.
            // One `Label(_:icon:)` as its content is its icon and its text in a quiet button (`.style(.plain).size(.sm)`), as
            // BloomUI's lowering draws it on the web.
            ("Button", Some(c))
                if call.args.iter().any(|a| a.label.as_ref().is_some_and(|l| l.name == "action")) =>
            {
                let label = match c.body.as_slice() {
                    [Stmt { kind: StmtKind::Expr(only), .. }] => match &only.kind {
                        ExprKind::Call(l)
                            if matches!(&l.callee.kind, ExprKind::Name(n) if n == "Label")
                                && l.trailing.is_none()
                                && l.args.len() == 2 =>
                        {
                            let icon = l.args.iter().find(|a| {
                                a.label.as_ref().is_some_and(|n| n.name == "icon" || n.name == "systemImage")
                            });
                            let text = l.args.iter().find(|a| a.label.is_none());
                            icon.zip(text).map(|(i, t)| (&i.value, &t.value))
                        }
                        _ => None,
                    },
                    _ => None,
                };
                let content = match label {
                    Some((icon, text)) => {
                        args.push("style = ButtonStyle.plain".into());
                        args.push("size = ButtonSize.compact".into());
                        let glyph = self.token_or_expr("Icon", "icon", icon);
                        let text = self.expr(text);
                        format!("{{\n{p}  Icon({glyph})\n{p}  Text({text})\n{p}}}")
                    }
                    None => self.view_closure(c, indent),
                };
                for a in &mut args {
                    if let Some(action) = a.strip_prefix("action = ") {
                        *a = format!("onPress = {action}");
                    }
                }
                args.insert(0, format!("content = {{ ButtonRow {content} }}"));
                format!("{p}Button({})\n", args.join(", "))
            }
            ("Button", Some(c)) if call.args.is_empty() || mods.iter().any(|(n, _)| *n == "onPress") => {
                let content = self.view_closure(c, indent);
                args.insert(0, format!("content = {{ ButtonRow {content} }}"));
                format!("{p}Button({})\n", args.join(", "))
            }
            ("Button", Some(c)) => {
                args.push(format!("onPress = {}", self.closure(c)));
                format!("{p}Button({})\n", args.join(", "))
            }
            // `NavigationLink(route) { content }`: the runtime's pressable that pushes the route.
            ("NavigationLink", Some(c)) => {
                let content = self.view_closure(c, indent);
                format!("{p}NavigationLink({}) {content}\n", args.join(", "))
            }
            // `NavigationPanel(id:, …) { stacks }`: the runtime's panel, whose stacks keep a history of their own.
            ("NavigationPanel", Some(c)) => {
                let content = self.view_closure(c, indent);
                format!("{p}NavigationPanel({}) {content}\n", args.join(", "))
            }
            ("NavigationStack", Some(c)) => {
                let content = self.view_closure(c, indent);
                // The routes' type, written: Kotlin would take `root = Route.Home`'s own (the case's
                // object) and cast every other route to it.
                let routes = call
                    .args
                    .iter()
                    .find(|a| a.label.as_ref().is_some_and(|l| l.name == "root"))
                    .and_then(|a| self.ty_of(&a.value))
                    .and_then(|t| self.kty(t))
                    .map(|t| format!("<{t}>"))
                    .unwrap_or_default();
                format!("{p}NavigationStack{routes}({}) {content}\n", args.join(", "))
            }
            // Swift's trailing row (`VirtualList(people) { person in … }`, and with
            // `.enumerated()` `{ i, person in … }`): the runtime's row is handed
            // `VirtualListRow(item, index)`, its fields bound to the closure's names.
            ("VirtualList", Some(c)) if c.params.len() <= 2 => {
                let names: Vec<String> = c.params.iter().map(|q| kw(&q.name.name)).collect();
                // Over `.enumerated()` the row is `{ i, person in }`, Swift's (offset, element); over
                // the list itself (#1122's `indexed_rows`) it is `{ person, i in }`, FlashList's
                // `{ item, index }`: the item first.
                let mut enumerated = false;
                if names.len() == 2
                    && let Some(first) = args.first_mut()
                    && let Some(base) = first.strip_suffix(".enumerated()")
                {
                    *first = base.to_string();
                    enumerated = true;
                }
                let inner = pad(indent + 1);
                let mut bind = String::new();
                match names.as_slice() {
                    [item] => bind.push_str(&format!("{inner}val {item} = row__.item\n")),
                    [index, item] if enumerated => {
                        bind.push_str(&format!("{inner}val {index} = row__.index\n"));
                        bind.push_str(&format!("{inner}val {item} = row__.item\n"));
                    }
                    [item, index] => {
                        bind.push_str(&format!("{inner}val {item} = row__.item\n"));
                        bind.push_str(&format!("{inner}val {index} = row__.index\n"));
                    }
                    _ => {}
                }
                self.scopes.push("other");
                let body = self.view_block(&c.body, indent + 1, None);
                self.scopes.pop();
                args.insert(1.min(args.len()), format!("row = {{ row__ ->\n{bind}{body}{p}}}"));
                format!("{p}VirtualList({})\n", args.join(", "))
            }
            // `Pager($page, count) { index in … }`: the closure is the page at each index, which the pager composes only while it is
            // in front or beside the page in front.
            ("Pager", Some(c)) if pages && c.params.len() == 1 => {
                let index = kw(&c.params[0].name.name);
                self.scopes.push("other");
                let body = self.view_block(&c.body, indent + 1, None);
                self.scopes.pop();
                format!("{p}Pager({}) {{ {index} ->\n{body}{p}}}\n", args.join(", "))
            }
            (_, Some(c)) => {
                // A column in a row whose child fills its width (`.frame(width: .full)`: a tab's
                // underline): React Native's column is as wide as its content there, and the
                // child stretches to that, not to the row's room.
                if node == "VStack" && self.scopes.last() == Some(&"row") && c.body.iter().any(fills_width) {
                    args.push("fitContent = true".into());
                }
                self.scopes.push(match node {
                    "HStack" => "row",
                    "VStack" | "ScrollView" => "column",
                    _ => "other",
                });
                let body = self.view_block(&c.body, indent + 1, None);
                self.scopes.pop();
                format!("{p}{node}({}) {{\n{body}{p}}}\n", args.join(", "))
            }
            // `Row` is Bloom's `Item`, the runtime's `ItemRow` (Compose's `Row` is a layout).
            ("Row", None) => format!("{p}ItemRow({})\n", args.join(", ")),
            ("PowerSelector", None) => format!("{p}PortablePowerSelector({})\n", args.join(", ")),
            (_, None) => format!("{p}{node}({})\n", args.join(", ")),
        }
    }

    /// A `Dp`: a rung of the space scale, a number of points written out (`24`, `"8"`), or a number
    /// the program computes.
    fn length_arg(&mut self, e: &Expr) -> String {
        let dp = |n: f64| format!("androidx.compose.ui.unit.Dp({}f)", kotlin_number(n));
        match &e.kind {
            ExprKind::Int(n) => return dp(*n as f64),
            ExprKind::Float(n) => return dp(*n),
            _ => {}
        }
        let token = self.file.checked.swift_tokens.get(&e.id).cloned().or(match &e.kind {
            ExprKind::ImplicitMember(m) => Some(m.name.clone()),
            ExprKind::Str { parts, .. } => match parts.as_slice() {
                [StrPart::Text(t)] => Some(t.clone()),
                _ => None,
            },
            _ => None,
        });
        if let Some(token) = token {
            return match token.parse::<f64>() {
                Ok(n) => dp(n),
                Err(_) => format!("Space.{}", token_name(&token)),
            };
        }
        match self.ty_of(e) {
            Some(Ty::Int | Ty::Float) => format!("androidx.compose.ui.unit.Dp(({}).toFloat())", self.expr(e)),
            _ => self.expr(e),
        }
    }

    /// A length in dp: a token of the parameter's scale (`.md` is `AvatarSize.md.dp`, `.sm` of
    /// spacing `Space.sm`), a `Dp` the app declares (`feedCardSizes.avatarSize.member`), or a number of dp.
    fn dp_arg(&mut self, node: &str, param: &str, e: &Expr) -> String {
        if let ExprKind::Ternary(c, a, b) = &e.kind {
            let c = self.expr(c);
            let (a, b) = (self.dp_arg(node, param, a), self.dp_arg(node, param, b));
            return format!("(if ({c}) {a} else {b})");
        }
        // A number of points (an avatar's `.size(64)`, a diameter past the rungs): that many dp.
        if matches!(self.ty_of(e), Some(Ty::Int | Ty::Float)) {
            return format!("androidx.compose.ui.unit.Dp(({}).toFloat())", self.expr(e));
        }
        let text = self.token_or_expr(node, param, e);
        if text.starts_with("AvatarSize.") { format!("{text}.dp") } else { text }
    }

    /// One of Bloom's silhouettes as the runtime's `AvatarShape` (`Shapes.kt`), by its name as the spec spells it: a token
    /// (`.heart`), a literal (`"4-sided-cookie"`), a choice between them (`person ? .circle : .squircle`), or a string.
    fn avatar_shape(&mut self, e: &Expr) -> String {
        match &e.kind {
            ExprKind::Ternary(c, a, b) => {
                let c = self.expr(c);
                let (a, b) = (self.avatar_shape(a), self.avatar_shape(b));
                format!("(if ({c}) {a} else {b})")
            }
            ExprKind::ImplicitMember(m) => {
                let token = self.file.checked.swift_tokens.get(&e.id).cloned();
                format!("AvatarShape({:?})", token.unwrap_or_else(|| m.name.to_string()))
            }
            ExprKind::Str { parts, .. } if let [StrPart::Text(t)] = parts.as_slice() => {
                format!("AvatarShape({t:?})")
            }
            // A `ShapeName` value: the shape of the token it holds.
            _ if matches!(self.ty_of(e), Some(Ty::Strings(set)) if set.token && generated_token_set(&set.name)) =>
            {
                format!("AvatarShape(({}).token)", self.expr(e))
            }
            _ => format!("AvatarShape({})", self.expr(e)),
        }
    }

    /// `AvatarGroup(faces)`: the app's members (a list of its own struct, `FeedCardFace(id:, uri:)`)
    /// as the runtime's `AvatarFace`s, each field Bloom's `AvatarGroupItem` reads taken by its
    /// name. A list that is not of one of the app's structs is reported.
    fn avatar_faces(&mut self, e: &Expr) -> String {
        const FIELDS: [&str; 11] = [
            "id",
            "uri",
            "name",
            "displayName",
            "username",
            "initials",
            "preset",
            "color",
            "bodyColor",
            "accessory",
            "accountColor",
        ];
        let element = match self.ty_of(e) {
            Some(Ty::List(inner)) => match inner.as_ref() {
                Ty::Adt(id, _) => self.file.checked.defs.get(*id).map(|d| d.name.clone()),
                _ => None,
            },
            _ => None,
        };
        let Some(fields) = element.and_then(|n| self.decls.structs.get(&n).cloned()) else {
            return self.unsupported(e.span, "AvatarGroup's members other than a list of the app's structs");
        };
        let list = self.expr(e);
        let named: Vec<String> = fields
            .iter()
            .filter(|f| FIELDS.contains(&f.name.as_str()))
            .map(|f| format!("{n} = it.{k}", n = f.name, k = kw(&f.name)))
            .collect();
        format!("{list}.map {{ AvatarFace({}) }}", named.join(", "))
    }

    /// `ActivityHeatmap(…).labels(…)`: words of the app's own as the runtime's `ActivityHeatmapLabels`, from a record literal
    /// (`{ months: […], weekdays: […] }`) or a value of the app's struct with those fields (each it has).
    fn activity_heatmap_labels(&mut self, e: &Expr) -> String {
        if let ExprKind::Record(entries) = &e.kind {
            let mut named = Vec::new();
            for entry in entries {
                if let RecordEntry::Field { key, value } = entry
                    && matches!(key.name.as_str(), "months" | "weekdays")
                {
                    named.push(format!("{} = {}", key.name, self.expr(value)));
                }
            }
            return format!("ActivityHeatmapLabels({})", named.join(", "));
        }
        let fields = match self.ty_of(e) {
            Some(Ty::Adt(id, _)) => match &self.file.checked.defs.get(*id).map(|d| &d.kind) {
                Some(bloom_lang::backend::DefKind::Struct(fields)) => {
                    Some(fields.iter().map(|f| f.name.clone()).collect::<Vec<_>>())
                }
                _ => None,
            },
            _ => None,
        };
        let Some(fields) = fields else {
            return self
                .unsupported(e.span, "activity heatmap labels other than a record or the app's struct");
        };
        let named: Vec<String> = fields
            .iter()
            .filter(|f| matches!(f.as_str(), "months" | "weekdays"))
            .map(|f| format!("{f} = it.{}", kw(f)))
            .collect();
        format!("({}).let {{ ActivityHeatmapLabels({}) }}", self.expr(e), named.join(", "))
    }

    /// A list of the app's own structs as the runtime's `class` of `fields` (`ComposerAttachment`,
    /// `ComposerSuggestion`): each field the struct has under one of those names is taken by it, as
    /// `avatar_faces` takes a member's. A list of anything else is reported.
    fn struct_list(&mut self, e: &Expr, class: &str, fields: &[&str], what: &str) -> String {
        let element = match self.ty_of(e) {
            Some(Ty::List(inner)) => match inner.as_ref() {
                Ty::Adt(id, _) => self.file.checked.defs.get(*id).map(|d| d.name.clone()),
                _ => None,
            },
            _ => None,
        };
        let Some(declared) = element.and_then(|n| self.decls.structs.get(&n).cloned()) else {
            return self.unsupported(e.span, format!("{what} other than a list of the app's structs"));
        };
        let list = self.expr(e);
        let named: Vec<String> = declared
            .iter()
            .filter(|f| fields.contains(&f.name.as_str()))
            .map(|f| format!("{n} = it.{k}", n = f.name, k = kw(&f.name)))
            .collect();
        // The runtime's class by its full name: an app type of the same name may be the file's (its package's, or imported by
        // its name: `runtime_named`).
        format!("{list}.map {{ so.oxy.bloom.ui.{class}({}) }}", named.join(", "))
    }

    /// The app's plans as the runtime's (`SubscriptionPlan`): each field of its struct that the runtime takes, its `benefits` (a list of the
    /// app's structs) as `SubscriptionBenefit`s, an amount as a `Double` and a disabled flag as a `Boolean` whether optional or not.
    fn subscription_plans(&mut self, e: &Expr) -> String {
        let Some(plan) = self.list_struct_fields(self.ty_of(e)) else {
            return self.unsupported(e.span, "subscription plans other than a list of the app's structs");
        };
        let list = self.expr(e);
        let mut named = Vec::new();
        for (name, ty) in &plan {
            let at = format!("p__.{}", kw(name));
            match name.as_str() {
                "id" | "label" | "heroTitle" | "subtitle" | "price" | "currency" | "locale" | "suffix"
                | "priceDescription" => {
                    named.push(format!("{name} = {at}"));
                }
                "amount" if matches!(ty, Ty::Option(_)) => named.push(format!("amount = {at}?.toDouble()")),
                "amount" => named.push(format!("amount = {at}.toDouble()")),
                "disabled" => named.push(format!("disabled = {at} == true")),
                "benefits" => {
                    let Some(benefit) = self.list_struct_fields(Some(ty)) else {
                        named.push(
                            self.unsupported(e.span, "plan benefits other than a list of the app's structs"),
                        );
                        continue;
                    };
                    let parts: Vec<String> = benefit
                        .iter()
                        .filter(|(n, _)| matches!(n.as_str(), "id" | "title" | "description" | "icon"))
                        .map(|(n, _)| format!("{n} = b__.{}", kw(n)))
                        .collect();
                    named.push(format!(
                        "benefits = {at}.map {{ b__ -> SubscriptionBenefit({}) }}",
                        parts.join(", ")
                    ));
                }
                _ => {}
            }
        }
        format!("{list}.map {{ p__ -> SubscriptionPlan({}) }}", named.join(", "))
    }

    /// The fields of the struct a list's elements are (`[Plan]`), with their types as the checker resolved them.
    fn list_struct_fields(&self, ty: Option<&Ty>) -> Option<Vec<(String, Ty)>> {
        let Some(Ty::List(inner)) = ty else { return None };
        let Ty::Adt(id, _) = inner.as_ref() else { return None };
        match &self.file.checked.defs.get(*id)?.kind {
            bloom_lang::backend::DefKind::Struct(fields) => {
                Some(fields.iter().map(|f| (f.name.clone(), f.ty.clone())).collect())
            }
            _ => None,
        }
    }

    /// The arguments of a `ChatComposerStack` that a `ChatComposer`'s options ask for: `banner` (a view),
    /// `attachments` and `onRemoveAttachment`, `suggestions` with its kind and `onSelectSuggestion`.
    fn chat_composer_extras(&mut self, call: &Call, indent: usize) -> Vec<String> {
        let Some(ExprKind::Record(fields)) = call.args.get(1).map(|a| &a.value.kind) else {
            return Vec::new();
        };
        let find = |name: &str| {
            fields.iter().find_map(|f| match f {
                RecordEntry::Field { key, value } if key.name == name => Some(value),
                _ => None,
            })
        };
        let mut out = Vec::new();
        if let Some(banner) = find("banner") {
            let view = self.view_arg(banner, indent);
            out.push(format!("banner = {view}"));
        }
        if let Some(files) = find("attachments") {
            let rows = self.struct_list(
                files,
                "ComposerAttachment",
                &["id", "name", "caption", "progress"],
                "attachments",
            );
            let remove = find("onRemoveAttachment").map(|r| self.handler(r));
            let remove = remove.map(|r| format!(", onRemove = {r}")).unwrap_or_default();
            out.push(format!("attachments = {{ ComposerAttachments({rows}{remove}) }}"));
        }
        if let Some(rows) = find("suggestions") {
            let kind = match find("suggestionKind").map(|k| &k.kind) {
                Some(ExprKind::Str { parts, .. }) if let [StrPart::Text(k)] = parts.as_slice() => {
                    format!("SuggestionKind.{}", token_name(k))
                }
                Some(ExprKind::ImplicitMember(k)) => format!("SuggestionKind.{}", k.name),
                _ => "SuggestionKind.mention".to_string(),
            };
            let list = self.struct_list(
                rows,
                "ComposerSuggestion",
                &["id", "label", "handle", "description", "emoji", "group", "disabled", "avatar"],
                "suggestions",
            );
            let items = self.expr(rows);
            let select = find("onSelectSuggestion").map(|f| {
                let f = self.handler(f);
                format!(", onSelect = {{ id -> val at = {items}.indexOfFirst {{ it.id == id }}; if (at >= 0) {items}[at].selectedAt(at.toLong(), {f}) }}")
            });
            let active =
                find("activeIndex").map(|a| format!(", activeIndex = {}", self.expr(a))).unwrap_or_default();
            out.push(format!(
                "suggestions = {{ SuggestionList({kind}, {list}{}{active}) }}",
                select.unwrap_or_default()
            ));
        }
        out
    }

    /// Whether a composer's `attachments` option holds files, as a Kotlin condition (`attachments.isNotEmpty()`), or `None` when the
    /// composer has no such option: what makes its action send while the draft is empty.
    fn composer_attachments_held(&mut self, call: &Call) -> Option<String> {
        let Some(ExprKind::Record(fields)) = call.args.get(1).map(|a| &a.value.kind) else { return None };
        let files = fields.iter().find_map(|f| match f {
            RecordEntry::Field { key, value } if key.name == "attachments" => Some(value),
            _ => None,
        })?;
        Some(format!("{}.isNotEmpty()", wrap_postfix(&self.expr(files))))
    }

    /// The slots a pill `Composer`'s options draw: `attachments` (the app's list of structs, with `onRemoveAttachment`) as the
    /// tile row in the card, `suggestions` (with `onSelectSuggestion`) over the card, and `recording` (a Bool, with `levels` and
    /// `onCancelRecording`, `onStopRecording`, `onSendRecording`) as the row that takes the field's place.
    fn composer_pill_slots(
        &mut self,
        call: &Call,
        indent: usize,
    ) -> std::collections::HashMap<String, String> {
        let mut slots = std::collections::HashMap::new();
        let Some(ExprKind::Record(fields)) = call.args.get(1).map(|a| &a.value.kind) else { return slots };
        let find = |name: &str| {
            fields.iter().find_map(|f| match f {
                RecordEntry::Field { key, value } if key.name == name => Some(value),
                _ => None,
            })
        };
        let p = pad(indent);
        if let Some(files) = find("attachments") {
            // A single editor can switch between host previews and file tiles.
            // As on the web, the explicit flag still enables Send for custom media.
            let held = format!("{}.isNotEmpty()", wrap_postfix(&self.expr(files)));
            let active = match find("hasAttachments") {
                Some(explicit) => format!("{held} || ({})", self.expr(explicit)),
                None => held.clone(),
            };
            slots.insert("hasAttachments".into(), active);
            let rows = self.struct_list(files, "ComposerTile", &["id", "name", "kind", "src"], "attachments");
            let remove = find("onRemoveAttachment").map(|r| self.handler(r));
            let remove = remove.map(|r| format!(", onRemove = {r}")).unwrap_or_default();
            let tiles = format!("{{ ComposerTiles({rows}{remove}) }}");
            let above = match find("above") {
                Some(preview) => format!("if ({held}) ({tiles}) else {}", self.view_arg(preview, indent)),
                None => tiles,
            };
            slots.insert("above".into(), above);
        }
        if let Some(rows) = find("suggestions") {
            let list = self.struct_list(
                rows,
                "ComposerSuggestion",
                &["id", "label", "emoji", "disabled"],
                "suggestions",
            );
            let items = self.expr(rows);
            let select = find("onSelectSuggestion").map(|f| {
                let f = self.handler(f);
                format!(", onSelect = {{ id -> val at = {items}.indexOfFirst {{ it.id == id }}; if (at >= 0) {items}[at].selectedAt(at.toLong(), {f}) }}")
            });
            slots.insert(
                "outside".into(),
                format!("{{ ComposerSuggestionRows({list}{}) }}", select.unwrap_or_default()),
            );
        }
        if let Some(on) = find("recording") {
            let on = self.expr(on);
            let levels = find("levels").map(|l| self.expr(l)).unwrap_or_else(|| "emptyList()".to_string());
            let mut parts = vec![format!("levels = {levels}")];
            for (option, param) in [
                ("onCancelRecording", "onCancel"),
                ("onStopRecording", "onStop"),
                ("onSendRecording", "onSend"),
            ] {
                if let Some(handler) = find(option) {
                    let handler = self.handler(handler);
                    parts.push(format!("{param} = {handler}"));
                }
            }
            slots.insert(
                "recordingRow".into(),
                format!("(if ({on}) ({{\n{p}  ComposerRecordingRow({})\n{p}}}) else null)", parts.join(", ")),
            );
        }
        slots
    }

    /// A handler written as a closure, a function of the program or an expression.
    fn handler(&mut self, e: &Expr) -> String {
        match &e.kind {
            ExprKind::Closure(c) => self.closure(c),
            ExprKind::Name(n) if self.decls.funcs.contains_key(n.as_str()) => format!("::{}", kw(n)),
            _ => self.expr(e),
        }
    }

    /// A view value as an argument: `{ Text("Like") }`.
    /// A record literal (`{ iso2: "US", name: "United States", dial: "1" }`) as the runtime's type `ty`, its fields among `keys`.
    fn record_as(&mut self, ty: &str, value: &Expr, keys: &[&str]) -> String {
        let ExprKind::Record(entries) = &value.kind else {
            return self.unsupported(value.span, format!("a `{ty}` that is not a record literal"));
        };
        let mut fields = Vec::new();
        for entry in entries {
            match entry {
                RecordEntry::Field { key, value } if keys.contains(&key.name.as_str()) => {
                    fields.push(format!("{} = {}", key.name, self.expr(value)));
                }
                RecordEntry::Field { key, .. } => {
                    self.unsupported(key.span, format!("the `{ty}` field `{}`", key.name));
                }
                RecordEntry::Spread(value) => {
                    self.unsupported(value.span, format!("a spread `{ty}`"));
                }
            }
        }
        format!("{ty}({})", fields.join(", "))
    }

    fn view_arg(&mut self, e: &Expr, indent: usize) -> String {
        let p = pad(indent);
        // `.headerContent(header ?? VStack {})`: one content that draws the view held, else the other.
        if matches!(&e.kind, ExprKind::Binary(BinaryOp::Default, ..))
            && matches!(self.ty_of(e), Some(Ty::View(_)))
        {
            let drawn = self.view_stmt(e, indent + 1, None);
            return format!("{{\n{drawn}{p}}}");
        }
        // `Button(open ? Icon(.close) : Icon(.menu))`: each branch's view, drawn in one content.
        if let ExprKind::Ternary(cond, then, otherwise) = &e.kind
            && [then, otherwise].iter().all(|b| matches!(self.ty_of(b), Some(Ty::View(_))))
        {
            let c = self.expr(cond);
            let q = pad(indent + 1);
            let a = self.view_stmt(then, indent + 2, None);
            let b = self.view_stmt(otherwise, indent + 2, None);
            return format!("{{\n{q}if ({c}) {{\n{a}{q}}} else {{\n{b}{q}}}\n{p}}}");
        }
        match self.view_expr(e, indent + 1, None) {
            Some(text) => format!("{{\n{text}{p}}}"),
            // A view a closure draws (`Button(second.icon(.md))`): drawn where the node draws its content.
            None if matches!(&e.kind, ExprKind::Call(c) if matches!(self.ty_of(&c.callee), Some(Ty::Fn(_))))
                && matches!(self.ty_of(e), Some(Ty::View(_))) =>
            {
                format!("{{ {} }}", self.expr(e))
            }
            None => self.expr(e),
        }
    }

    /// A view as a value (a view prop's, `(@Composable () -> Unit)?`): none, a branch of a condition each its own, a held view with
    /// its fallback (`held ?: { … }`), a view built in place as the lambda that draws it, or a value that holds one.
    fn view_value(&mut self, e: &Expr) -> String {
        match &e.kind {
            ExprKind::None => "null".to_string(),
            ExprKind::Paren(inner) => self.view_value(inner),
            ExprKind::Ternary(c, a, b) => {
                let c = self.expr(c);
                let (a, b) = (self.view_value(a), self.view_value(b));
                format!("(if ({c}) {a} else {b})")
            }
            ExprKind::Binary(BinaryOp::Default, held, other) => {
                let held = self.expr(held);
                let other = self.view_value(other);
                format!("({held} ?: {other})")
            }
            ExprKind::Name(_) | ExprKind::Field(..) => self.expr(e),
            _ if let Some((value, closure)) = self.optional_view_map(e) => {
                let value = wrap_postfix(&self.expr(value));
                let lambda = self.view_closure(closure, 1);
                // `{ q -> … }` with the view drawn in it, as the composable the prop holds.
                let (head, drawn) = lambda.split_once('\n').unwrap_or((&lambda, ""));
                format!("{value}?.let {head} @Composable {{\n{drawn} }}")
            }
            // A nullable composable is already the slot. Wrapping it would turn null into
            // an empty but present control (the composer would still reserve the gap).
            _ if self.holds_view_slot(e) => self.expr(e),
            _ => {
                let drawn = self.view_stmt(e, 1, None);
                format!("(@Composable {{\n{drawn}}})")
            }
        }
    }

    /// `quote.map { q in Body(text: q) }`: an Optional's `map` whose closure builds a view, where a view value is wanted (a view
    /// prop's `View?`): the Optional and the closure.
    fn optional_view_map<'e>(&self, e: &'e Expr) -> Option<(&'e Expr, &'e Closure)> {
        let ExprKind::Call(call) = &e.kind else { return None };
        let ExprKind::Field(value, method) = &call.callee.kind else { return None };
        if method.name != "map" || !matches!(self.ty_of(value), Some(Ty::Option(_))) {
            return None;
        }
        let closure = match (&call.trailing, call.args.as_slice()) {
            (Some(c), []) => c.as_ref(),
            (None, [arg]) if arg.label.is_none() => match &arg.value.kind {
                ExprKind::Closure(c) => c,
                _ => return None,
            },
            _ => return None,
        };
        let view = |t: &Ty| matches!(t, Ty::View(_));
        match self.ty_of(e) {
            Some(Ty::Option(inner)) if view(inner) => Some((value, closure)),
            Some(t) if view(t) => Some((value, closure)),
            _ => None,
        }
    }

    /// A closure that draws a view: `{ post -> PostRow(…) }`.
    /// The builder `.rootToolbarLeading(…)` (and `.rootToolbarTrailing(…)`) provides: a closure is the composable that draws its view, `none` is `null`, a condition each of its
    /// branches (`menu ? { … } : none`), and anything else the builder it holds.
    fn root_leading_value(&mut self, e: &Expr) -> String {
        match &e.kind {
            ExprKind::None => "null".to_string(),
            ExprKind::Paren(inner) => self.root_leading_value(inner),
            ExprKind::Closure(c) => self.view_closure(c, 1),
            // Each branch in parentheses: `if (c) { … }` would read a lambda as the branch's block, not as the value it is.
            ExprKind::Ternary(c, a, b) => {
                let c = self.expr(c);
                let (a, b) = (self.root_leading_value(a), self.root_leading_value(b));
                format!("(if ({c}) ({a}) else ({b}))")
            }
            _ => self.expr(e),
        }
    }

    fn view_closure(&mut self, c: &Closure, indent: usize) -> String {
        let p = pad(indent);
        let params: Vec<String> = c.params.iter().map(|q| kw(&q.name.name)).collect();
        let head = if params.is_empty() { String::new() } else { format!(" {} ->", params.join(", ")) };
        self.scopes.push("other");
        let body = self.view_block(&c.body, indent + 1, None);
        self.scopes.pop();
        format!("{{{head}\n{body}{p}}}")
    }

    // ---- expressions --------------------------------------------------------------

    fn receiver_type(&self, e: &Expr) -> Option<String> {
        if let Some(t) = self.ty_of(e) {
            return Some(self.bloom_name(t));
        }
        if let Some(t) = self.type_at(e.span) {
            return Some(t.to_string());
        }
        match &e.kind {
            ExprKind::Name(n) => self.locals.iter().rev().find_map(|s| s.get(n).cloned()),
            _ => None,
        }
    }

    /// A call with `..r` among its arguments (`Row(..last, replyBranch: b)`), each parameter named:
    /// the spread struct's field of its name, or an argument written for it, the later one winning
    /// (as the checker orders them). The spread is read once per field, so it is a name or a path.
    fn spread_record_args(&mut self, params: &[ParamInfo], call: &Call) -> Vec<String> {
        let mut slots: Vec<Option<String>> = vec![None; params.len()];
        let mut at = 0usize;
        for a in &call.args {
            if a.spread && a.label.is_none() {
                let Some(Ty::Adt(def, _)) = self.ty_of(&a.value).cloned() else { continue };
                if !is_path(&a.value) {
                    self.unsupported(
                        a.value.span,
                        "a spread of a computed value into a call (`let` it first)",
                    );
                    continue;
                }
                let base = self.expr(&a.value);
                let fields: Vec<String> = self
                    .file
                    .checked
                    .defs
                    .get(def)
                    .map(|d| d.fields().iter().map(|f| f.name.clone()).collect())
                    .unwrap_or_default();
                for (i, p) in params.iter().enumerate() {
                    if fields.contains(&p.name) {
                        slots[i] = Some(format!("{}.{}", wrap_postfix(&base), ident(&p.name)));
                    }
                }
                continue;
            }
            let label = a.label.as_ref().map(|l| l.name.clone());
            let slot = match &label {
                Some(l) => params.iter().position(|p| {
                    p.label.as_deref() == Some(l.as_str()) || (p.label.is_none() && p.name == *l)
                }),
                None => params.iter().enumerate().skip(at).find(|(_, p)| p.label.is_none()).map(|(i, _)| i),
            };
            let Some(i) = slot else {
                self.unsupported(a.value.span, "an argument this call has no parameter for");
                continue;
            };
            if label.is_none() {
                at = i + 1;
            }
            let value = self.expr(&a.value);
            slots[i] = Some(value);
        }
        params
            .iter()
            .zip(slots)
            .filter_map(|(p, v)| {
                let name = p.label.clone().unwrap_or(p.name.clone());
                v.map(|v| format!("{} = {v}", kw(&name)))
            })
            .collect()
    }

    fn call_args(&mut self, callee: &str, call: &Call) -> Vec<String> {
        // A struct two modules declare: which one is this file's the table cannot tell, so each argument goes by its label.
        // So is a view two files declare (`FeedCard` of `Cards` and of `widgets`).
        if (self.decls.shared_struct_names.contains(callee) || self.decls.shared_view_names.contains(callee))
            && call.args.iter().all(|a| a.label.is_some())
        {
            return self.args_by(None, call);
        }
        let params: Option<Vec<ParamInfo>> = self
            .view_method_params
            .get(callee)
            .or_else(|| self.decls.funcs.get(callee))
            .or_else(|| self.decls.views.get(callee))
            .or_else(|| self.decls.structs.get(callee))
            // A class's construction with a trailing closure (`Mutation(failure:) { … }`): the closure is its init's parameter by name.
            .or_else(|| call.trailing.as_ref().and_then(|_| self.decls.class_inits.get(callee)))
            .cloned();
        self.args_by(params.as_deref(), call)
    }

    /// The arguments of a call, positional while they follow the declaration in order and
    /// named once one is skipped; a label of an unknown callee (the runtime's) is its name.
    fn args_by(&mut self, params: Option<&[ParamInfo]>, call: &Call) -> Vec<String> {
        let mut out = Vec::new();
        let mut named = false;
        let mut at = 0usize;
        // The callee's parameter types, for a struct passed where a record shape is wanted.
        let callee_params: Vec<Ty> = match self.ty_of(&call.callee) {
            Some(Ty::Fn(f)) => f.params.iter().map(|p| p.ty.clone()).collect(),
            _ => Vec::new(),
        };
        let fn_arity = |t: Option<&Ty>| match t {
            Some(Ty::Fn(f)) => Some(f.params.len()),
            _ => None,
        };
        // `Row(..last, replyBranch: b)`: a struct's fields spread as the arguments, each named.
        let record_spread = call
            .args
            .iter()
            .any(|a| a.spread && a.label.is_none() && matches!(self.ty_of(&a.value), Some(Ty::Adt(..))));
        if let Some(params) = params
            && record_spread
        {
            out = self.spread_record_args(params, call);
            named = true;
        }
        for (k, a) in call.args.iter().enumerate().filter(|_| !(record_spread && params.is_some())) {
            let label = a.label.as_ref().map(|l| l.name.clone());
            // The parameter this argument fills: the first one from here on with its label
            // (Swift's order). A view's props have no labels of their own: an argument's label is
            // a prop's name (`FeedRow(post:, onIntent:)` past a defaulted `thread`).
            let found = params.and_then(|params| {
                params
                    .iter()
                    .enumerate()
                    .skip(at)
                    .find(|(_, p)| p.label == label)
                    .or_else(|| {
                        let l = label.as_deref()?;
                        params.iter().enumerate().skip(at).find(|(_, p)| p.label.is_none() && p.name == l)
                    })
                    .map(|(i, _)| i)
            });
            // Its type is the filled parameter's, not the k-th one's: past a skipped default
            // (`PostItem(post:, onLike: { … })`) the k-th is another parameter, of another arity.
            let target = callee_params.get(found.unwrap_or(k));
            // A view built in place (`Header(followButton: Text("Follow"))`) for a view prop, which
            // Kotlin holds as a composable lambda: `{ Text("Follow") }`.
            // A `-> View?` function already returns a nullable lambda. Forward it as is.
            let built_view = !a.spread
                && matches!(a.value.kind, ExprKind::Call(_))
                && matches!(self.ty_of(&a.value), Some(Ty::View(_)));
            // A view chosen by a condition or held with a fallback (`context ?? RightBar(…)`, `signedIn ? none : banner`) for a
            // view prop: each branch the lambda that draws it, or none. So is a view an Optional's `map` builds (`trimmed:
            // quote.map { q in Body(text: q) }`): the lambda that draws it when there is a value, never the drawing (a `Unit?`).
            let chosen_view = !a.spread
                && matches!(target, Some(Ty::View(_)))
                    | matches!(target, Some(Ty::Option(inner)) if matches!(inner.as_ref(), Ty::View(_)))
                && (matches!(
                    a.value.kind,
                    ExprKind::Ternary(..) | ExprKind::Binary(BinaryOp::Default, ..) | ExprKind::Paren(_)
                ) || self.optional_view_map(&a.value).is_some());
            let value = if chosen_view {
                self.view_value(&a.value)
            } else if built_view {
                let inner = self.view_stmt(&a.value, 1, None);
                format!("{{\n{inner}}}")
            } else {
                let value = self.fit_arity(&a.value, fn_arity(target));
                // `f(i < n, i > 0)`: Kotlin reads `< n, i >` as type arguments.
                if a.spread { value } else { comparison_apart(&a.value, value) }
            };
            // `f(..xs)` into a variadic parameter: Kotlin's spread of an array.
            let value = if a.spread {
                let to = match self.ty_of(&a.value) {
                    Some(Ty::List(t)) => match t.as_ref() {
                        Ty::Int => "toLongArray",
                        Ty::Float => "toDoubleArray",
                        Ty::Bool => "toBooleanArray",
                        _ => "toTypedArray",
                    },
                    _ => "toTypedArray",
                };
                format!("*{}.{to}()", wrap_postfix(&value))
            } else {
                value
            };
            let value = match target {
                Some(target) if self.file.checked.widened.contains(&a.value.id) => {
                    self.widened(value, target)
                }
                // An `Int` where a `Double` is taken (`.milliseconds(WELCOME_EXIT_MS)`): Kotlin converts none itself.
                Some(Ty::Float) if !a.spread && matches!(self.ty_of(&a.value), Some(Ty::Int)) => {
                    format!("({value}).toDouble()")
                }
                // An app's length token where a `Double` is taken (`OxyMark(size: sizes.space.logo)`): Kotlin holds the token as a `Dp`.
                Some(Ty::Float)
                    if !a.spread
                        && let ExprKind::Field(scale, _) = &a.value.kind
                        && let ExprKind::Field(table, scale) = &scale.kind
                        && let ExprKind::Name(table) = &table.kind
                        && matches!(
                            scale.name.as_str(),
                            "space" | "iconSize" | "avatarSize" | "length" | "corner"
                        )
                        && self.is_token_table(table) =>
                {
                    format!("({value}).value.toDouble()")
                }
                _ => value,
            };
            match params {
                Some(params) => match found {
                    Some(i) if !named && i == at => {
                        out.push(value);
                        at = i + 1;
                    }
                    Some(i) => {
                        named = true;
                        let name = params[i].label.clone().unwrap_or(params[i].name.clone());
                        out.push(format!("{} = {value}", kw(&name)));
                    }
                    None => out.push(value),
                },
                None => match label {
                    Some(l) => out.push(format!("{} = {value}", kw(&l))),
                    None => out.push(value),
                },
            }
        }
        if let Some(c) = call.trailing.as_deref() {
            // The parameter the trailing closure fills (Swift's rule below), found before the closure is written: its arity is
            // that parameter's (`usePagedQuery(key:, initialPage:, nextPage:) { page, signal in … }` fills `_ fetch:`, two
            // parameters, not the 4 of `nextPage`, the first function-typed one past the arguments).
            let slot = match params {
                Some(params) => {
                    let given: Vec<Option<String>> =
                        call.args.iter().map(|a| a.label.as_ref().map(|l| l.name.clone())).collect();
                    let slot = params.iter().position(|p| p.label.is_some() && !given.contains(&p.label));
                    // A slot that takes no function: the first parameter not given that does (an
                    // unlabelled one first in the declaration, `useKeyedQuery(_ fetch:, key:, …)`).
                    let slot = match slot {
                        Some(i) if !params[i].closure => {
                            // Unlabelled arguments fill the unlabelled parameters in order.
                            let positional = given.iter().filter(|l| l.is_none()).count();
                            let mut unlabelled = 0;
                            params
                                .iter()
                                .position(|p| match &p.label {
                                    Some(l) => p.closure && !given.contains(&Some(l.clone())),
                                    None => {
                                        unlabelled += 1;
                                        p.closure && unlabelled > positional
                                    }
                                })
                                .or(slot)
                        }
                        other => other,
                    };
                    // Whether an argument names `p`: by its label, or a view's prop (no label of its
                    // own) by its name.
                    let named_by = |p: &ParamInfo| {
                        given.contains(&Some(p.label.clone().unwrap_or_else(|| p.name.clone())))
                    };
                    // No labelled slot (a view's props): the first function prop no argument names,
                    // past the unlabelled ones the positional arguments fill
                    // (`FlowAction(label:, pending:) { … }` past a defaulted `disabled`).
                    let slot = slot.or_else(|| {
                        let positional = given.iter().filter(|l| l.is_none()).count();
                        let mut unlabelled = 0;
                        params.iter().position(|p| {
                            if p.label.is_none() && !named_by(p) {
                                unlabelled += 1;
                                if unlabelled <= positional {
                                    return false;
                                }
                            }
                            p.closure && !named_by(p)
                        })
                    });
                    // A default before a parameter still to fill (`init(a:enabled: = true, _ f:)` called
                    // `S(a: 1) { … }`): the closure is that later one's, the default left out.
                    slot.map(|i| {
                        let later =
                            (i + 1..params.len()).find(|&j| !params[j].has_default && !named_by(&params[j]));
                        match later {
                            Some(j) if params[i].has_default => j,
                            _ => i,
                        }
                    })
                }
                None => None,
            };
            // A callee only the checker knows (the standard library's `usePagedQuery`, not this program's): the first
            // function-typed parameter no argument fills, by its label or, unlabelled, by position.
            let by_type = match self.ty_of(&call.callee) {
                Some(Ty::Fn(f)) => {
                    let labels: Vec<&str> =
                        call.args.iter().filter_map(|a| a.label.as_ref().map(|l| l.name.as_str())).collect();
                    let positional = call.args.iter().filter(|a| a.label.is_none()).count();
                    let mut unlabelled = 0;
                    f.params
                        .iter()
                        .find(|p| {
                            if p.labelled {
                                !p.name.as_deref().is_some_and(|n| labels.contains(&n))
                            } else {
                                unlabelled += 1;
                                unlabelled > positional
                            }
                        } && matches!(p.ty, Ty::Fn(_)))
                        .and_then(|p| fn_arity(Some(&p.ty)))
                }
                _ => None,
            };
            // Else the first function-typed parameter past the arguments.
            self.closure_arity = slot
                .and_then(|i| fn_arity(callee_params.get(i)))
                .or(by_type)
                .or_else(|| callee_params.iter().skip(call.args.len()).find_map(|t| fn_arity(Some(t))));
            let closure = self.closure(c);
            match params {
                Some(params) => match slot {
                    Some(i) if named || i != out.len() => {
                        let name = params[i].label.clone().unwrap_or(params[i].name.clone());
                        out.push(format!("{} = {closure}", kw(&name)));
                    }
                    _ => out.push(closure),
                },
                None => out.push(closure),
            }
        }
        out
    }

    /// A list of views as a node's children (`Grid([0, 1].map { i in Cell(i) })`): a loop over the
    /// list drawing the closure's views for each element, as a `for` in a builder does.
    fn mapped_views(&mut self, e: &Expr, indent: usize) -> Option<String> {
        let ExprKind::Call(call) = &e.kind else { return None };
        let ExprKind::Field(base, method) = &call.callee.kind else { return None };
        // A list's or an array's `.map` only: an optional's `.map` is one value or none, not a loop.
        if method.name != "map" || !matches!(self.ty_of(base), Some(Ty::List(_))) {
            return None;
        }
        let c = call.trailing.as_deref().or(match call.args.as_slice() {
            [x] => match &x.value.kind {
                ExprKind::Closure(c) => Some(c),
                _ => None,
            },
            _ => None,
        })?;
        if c.params.len() > 1 {
            return None;
        }
        let p = pad(indent);
        let list = self.expr(base);
        let param = c.params.first().map_or_else(|| "it".to_string(), |q| kw(&q.name.name));
        self.scopes.push("other");
        let body = self.view_block(&c.body, indent + 1, None);
        self.scopes.pop();
        Some(format!("{p}for ({param} in {list}) {{\n{body}{p}}}\n"))
    }

    /// `InlineMarkdown(source)` as runs (`inlineMarkdownRuns`): the spans of the source, with its `.streaming` and `.onLinkPress`.
    fn inline_markdown_runs(&mut self, e: &Expr) -> Option<String> {
        let chain = unwind(e).filter(|c| c.name == "InlineMarkdown")?;
        let source = chain.call.args.first()?;
        // `Text(InlineMarkdown(reply))`: the spans of the source are the runs of this text.
        let mut options = Vec::new();
        for (name, call) in &chain.mods {
            match *name {
                "streaming" => options.push(format!(
                    "streaming = {}",
                    call.args.first().map_or_else(|| "true".to_string(), |x| self.expr(&x.value))
                )),
                "onLinkPress" => {
                    let action = match (call.trailing.as_deref(), call.args.first().map(|x| &x.value.kind)) {
                        (Some(c), _) => self.closure(c),
                        (None, Some(ExprKind::Name(n))) if self.decls.funcs.contains_key(n.as_str()) => {
                            format!("::{}", kw(n))
                        }
                        (None, _) => call.args.first().map(|x| self.expr(&x.value)).unwrap_or_default(),
                    };
                    options.push(format!("onLinkPress = {action}"));
                }
                other => {
                    self.unsupported(call.callee.span, format!("InlineMarkdown's `.{other}`"));
                }
            }
        }
        let source = self.expr(&source.value);
        let options: String = options.iter().map(|o| format!(", {o}")).collect();
        Some(format!("inlineMarkdownRuns({source}{options})"))
    }

    /// The runs one element of a spread gives (`..runs.map { r in … }`): a condition's branch each its own, inline Markdown its
    /// spans, a hover card's text its run (a pointer's preview, which a touch screen has not), any other one run.
    fn element_runs(&mut self, e: &Expr) -> String {
        match &e.kind {
            ExprKind::Paren(inner) => self.element_runs(inner),
            ExprKind::Ternary(c, a, b) => {
                let c = self.expr(c);
                let (a, b) = (self.element_runs(a), self.element_runs(b));
                format!("(if ({c}) {a} else {b})")
            }
            ExprKind::Call(call)
                if matches!(&call.callee.kind, ExprKind::Name(n) if n == "ProfileHoverCard")
                    && let Some(c) = call.trailing.as_deref()
                    && let [Stmt { kind: StmtKind::Expr(inner), .. }] = c.body.as_slice() =>
            {
                self.element_runs(inner)
            }
            _ => match self.inline_markdown_runs(e) {
                Some(runs) => runs,
                None => format!("listOf({})", self.text_run(e)),
            },
        }
    }

    /// A `Text`'s runs as the runtime's `List<TextRun>`: each argument a run, a spread
    /// (`..xs.map { x in … }`) its runs in place.
    fn text_runs(&mut self, args: &[Arg]) -> String {
        let mut out = String::from("buildList<TextRun> {");
        for a in args {
            if a.spread {
                // `..xs.map { x in run }`: each element's run.
                if let ExprKind::Call(call) = &a.value.kind
                    && let ExprKind::Field(base, method) = &call.callee.kind
                    && method.name == "map"
                    && let Some(c) = call.trailing.as_deref().or_else(|| {
                        call.args.first().and_then(|x| match &x.value.kind {
                            ExprKind::Closure(c) => Some(c),
                            _ => None,
                        })
                    })
                    && let [Stmt { kind: StmtKind::Expr(body), .. }] = c.body.as_slice()
                {
                    let list = self.expr(base);
                    let param = c.params.first().map_or_else(|| "it".to_string(), |p| kw(&p.name.name));
                    // One run an element, or several where an element's runs are inline Markdown (or a hover card's text).
                    if spreads_runs(body) {
                        let runs = self.element_runs(body);
                        let _ = write!(out, " addAll({list}.flatMap {{ {param} -> {runs} }});");
                    } else {
                        let run = self.text_run(body);
                        let _ = write!(out, " addAll({list}.map {{ {param} -> {run} }});");
                    }
                } else if let ExprKind::Call(call) = &a.value.kind
                    && let ExprKind::Field(_, method) = &call.callee.kind
                    && method.name == "flatMap"
                {
                    // `..xs.flatMap { x in …; return [Text(" · "), named] }`: the closure's views are runs.
                    let outer =
                        (std::mem::replace(&mut self.runs_mode, true), std::mem::take(&mut self.run_lets));
                    let list = self.expr(&a.value);
                    (self.runs_mode, self.run_lets) = outer;
                    let _ = write!(out, " addAll({list});");
                } else {
                    let list = self.expr(&a.value);
                    let _ = write!(out, " addAll({list});");
                }
            } else if let Some(runs) = self.inline_markdown_runs(&a.value) {
                let _ = write!(out, " addAll({runs});");
            } else {
                let run = self.text_run(&a.value);
                let _ = write!(out, " add({run});");
            }
        }
        out.push_str(" }");
        out
    }

    /// The face a `.font(…)` names (`.mono`, `Text("now on TV").font(.hand)`: the spec's `fontFamily`) as the runtime's
    /// `TextFace`; none for a size or a step.
    fn face_of(&self, value: &Expr) -> Option<&'static str> {
        let token = self.file.checked.swift_tokens.get(&value.id).cloned().or(match &value.kind {
            ExprKind::ImplicitMember(m) => Some(m.name.clone()),
            ExprKind::Str { parts, .. } => match parts.as_slice() {
                [StrPart::Text(t)] => Some(t.clone()),
                _ => None,
            },
            _ => None,
        })?;
        match token.as_str() {
            "display" => Some("TextFace.display"),
            "mono" => Some("TextFace.mono"),
            "system-mono" => Some("TextFace.systemMono"),
            "hand" => Some("TextFace.hand"),
            _ => None,
        }
    }

    /// One run: a string, or `Text(s)` with its colour, weight, size, highlight, decoration, link
    /// or press.
    fn text_run(&mut self, e: &Expr) -> String {
        match &e.kind {
            ExprKind::Paren(inner) => return self.text_run(inner),
            ExprKind::Ternary(c, a, b) => {
                let (c, a, b) = (self.expr(c), self.text_run(a), self.text_run(b));
                return format!("(if ({c}) {a} else {b})");
            }
            _ => {}
        }
        let Some(chain) = unwind(e).filter(|c| c.name == "Text") else {
            // An absent string draws nothing (`Text(name)` of a `String?`, as React Native's).
            if matches!(self.ty_of(e), Some(Ty::Option(_))) {
                return format!("TextRun({} ?: \"\")", self.expr(e));
            }
            return format!("TextRun({})", self.expr(e));
        };
        let text = chain.call.args.first().map(|a| self.expr(&a.value)).unwrap_or_else(|| "\"\"".into());
        let mut parts = vec![text];
        for (name, call) in &chain.mods {
            let arg = call.args.first();
            match (*name, arg) {
                ("foregroundStyle" | "foreground", Some(a)) => {
                    parts.push(format!("color = {}", self.token_or_expr("Text", "foregroundStyle", &a.value)))
                }
                ("weight", Some(a)) => {
                    parts.push(format!("weight = {}", self.token_or_expr("Text", "weight", &a.value)))
                }
                // `.italic()`, or `.italic(r.italic)`: a flag of the run's own.
                ("underline" | "italic" | "strikethrough", arg) => {
                    let param = if *name == "strikethrough" { "strike" } else { name };
                    let value = arg.map_or_else(|| "true".to_string(), |a| self.expr(&a.value));
                    parts.push(format!("{param} = {value}"));
                }
                ("link", Some(a)) => parts.push(format!("href = {}", self.expr(&a.value))),
                // `.font("11")`: the run's size (and the token's weight when the run sets none); `.font(.hand)`, a face
                // (the spec's `fontFamily`), the run's face at the paragraph's size.
                ("font", Some(a)) => match self.face_of(&a.value) {
                    Some(face) => parts.push(format!("face = {face}")),
                    None => parts.push(format!("font = {}", self.token_or_expr("Text", "font", &a.value))),
                },
                // `.background(.surface)`: a highlight behind the run's glyphs (SpanStyle's).
                ("background", Some(a)) => {
                    parts.push(format!("background = {}", self.token_or_expr("Text", "background", &a.value)))
                }
                // React Native's Android ignores `borderRadius` on a nested Text, and a span has no
                // accessibility label of its own (the paragraph's text is read): neither draws.
                ("corner" | "label", _) => {}
                ("onPress", _) => {
                    let action = match call.trailing.as_deref() {
                        Some(c) => self.closure(c),
                        None => arg.map(|a| self.press_action(&a.value)).unwrap_or_default(),
                    };
                    parts.push(format!("onPress = {action}"));
                }
                _ => {
                    self.unsupported(call.callee.span, format!("`.{name}` on a run of a text"));
                }
            }
        }
        format!("TextRun({})", parts.join(", "))
    }

    /// A `@State` holding a generic class built by its `init` (`Mutation(onSuccess: { _, _ in … })
    /// { … }`), typed as the checker solved it (`<Mutation<String, Boolean>>`): Kotlin infers a
    /// constructor's type arguments from the expected type, and with none it cannot type the
    /// lambdas given before the one that fixes them.
    fn generic_class_state_ty(&self, value: &Expr) -> String {
        // A state that starts as one case of an enum with payloads (`@State var step = .opening`): the enum's type, as
        // Kotlin would infer the case's own class and take no other case after.
        if let Some(t) = self.enum_case_ty(value) {
            return format!("<{t}>");
        }
        if !matches!(value.kind, ExprKind::Call(_)) {
            return String::new();
        }
        let checked = &self.file.checked;
        match checked.types.get(&value.id) {
            Some(ty @ Ty::Adt(def, args)) if !args.is_empty() && checked.defs[*def].class.is_some() => {
                self.kty(ty).map(|t| format!("<{t}>")).unwrap_or_default()
            }
            _ => String::new(),
        }
    }

    /// The Kotlin type of `value` when it is an enum with payloads (a sealed class, whose cases are classes of their own).
    fn enum_case_ty(&self, value: &Expr) -> Option<String> {
        let t @ Ty::Adt(def, _) = self.ty_of(value)? else { return None };
        let d = self.file.checked.defs.get(*def)?;
        if !self.enum_info(&d.name).is_some_and(|e| e.has_payload()) {
            return None;
        }
        self.kty(t)
    }

    /// A `@State` instance's callbacks given again after each composition that commits
    /// (`bloom_lang::refresh`), in a `SideEffect` as TS's `useLatest` writes at commit: plain
    /// fields, never observed, and a composition Compose throws away never reaches them.
    fn state_refresh(&mut self, name: &str, value: &Expr, indent: usize) -> String {
        let refreshes = bloom_lang::refresh::state_refreshes(&self.file.checked, value);
        if refreshes.is_empty() {
            return String::new();
        }
        let p = pad(indent);
        let inner = pad(indent + 1);
        let mut out = format!("{p}SideEffect {{\n");
        for (field, value) in refreshes {
            let value = match value {
                bloom_lang::refresh::RefreshValue::Arg(e) => self.expr(e),
                bloom_lang::refresh::RefreshValue::Trailing(c) => self.closure(c),
            };
            let _ = writeln!(out, "{inner}{}.{} = {value}", kw(name), kw(&field));
        }
        let _ = writeln!(out, "{p}}}");
        out
    }

    /// A dictionary entry, `k to v`.
    fn pair(&mut self, k: &Expr, v: &Expr) -> String {
        let (key, value) = (self.expr(k), self.expr(v));
        format!("{} to {}", infix_operand(k, key), infix_operand(v, value))
    }

    fn closure(&mut self, c: &Closure) -> String {
        let annotate = std::mem::take(&mut self.annotate_closure);
        self.closure_with(c, annotate)
    }

    /// A closure; `annotate`: its parameters typed (a closure bound to a name, which Kotlin cannot
    /// infer them for), from the checker's function type.
    fn closure_with(&mut self, c: &Closure, annotate: Option<Vec<String>>) -> String {
        let arity = self.closure_arity.take();
        // A builder (`{ Text("a"); Text("b") }` where a `() -> View` goes), or a closure that returns a view
        // (`RichCard(title:) { VStack { … } }` for a `content: () -> View`): a composable lambda that draws its lines.
        if self.file.checked.closures.get(&c.span).is_some_and(|i| i.builder || matches!(i.ret, Ty::View(_)))
        {
            return self.view_closure(c, 1);
        }
        let shorthand = !c.has_in && c.params.len() == 1 && c.params[0].name.name == "$0";
        let saved = self.shorthand_it;
        self.shorthand_it = shorthand;
        // A parameter's written type is kept (`{ (name: String) -> String in … }` is
        // `{ name: String -> … }`): a lambda held in a `val` has no expected type to infer it from.
        // Otherwise a closure bound to a name takes the checker's types (`annotate`).
        let annotate = annotate.filter(|t| t.len() == c.params.len() && !c.tuple && !shorthand);
        let params: Vec<String> = c
            .params
            .iter()
            .enumerate()
            .map(|(i, q)| {
                let name = kw(&q.name.name.replace('$', "p"));
                match (&q.ty, &annotate) {
                    (Some(t), _) if !c.tuple => format!("{name}: {}", self.ty(t)),
                    (_, Some(types)) => format!("{name}: {}", types[i]),
                    _ => name,
                }
            })
            .collect();
        // Passed where its function type takes more (TS's rule, which the checker follows: `h { a, b
        // in a }` for a 4-parameter `g`): Kotlin's lambda takes them all, the rest unused (`_`).
        let mut params = params;
        if let Some(n) = arity.filter(|&n| n > c.params.len().max(usize::from(shorthand)) && !c.tuple) {
            if shorthand {
                params = vec!["it".to_string()];
            }
            params.resize(n, "_".to_string());
        }
        let padded = params.len() > c.params.len();
        let head = if (shorthand && !padded) || params.is_empty() {
            String::new()
        } else if c.tuple || self.file.checked.splat_closures.contains(&c.span) {
            // `{ (i, x) in … }`: one tuple (a `Pair`, `xs.enumerated()`'s), destructured.
            format!("({}) -> ", params.join(", "))
        } else {
            format!("{} -> ", params.join(", "))
        };
        // It awaits where a function that is not `async` is expected (`.onPress { await load() }`): its body runs as a task of the view's
        // scope, as the web's promise starts by itself; a Compose callback is not a coroutine.
        // A closure bound to a name (`let reload = { await load() }`) is an async function of its own, awaited where it is called.
        let fires = !self.binding_closure && self.file.checked.closures.get(&c.span).is_some_and(|i| i.fires);
        let outer_binding = std::mem::replace(&mut self.binding_closure, false);
        if fires {
            self.needs_scope = true;
            self.fresh += 1;
            let label = format!("f{}", self.fresh);
            let saved_label = self.return_label.replace(label.clone());
            let body = self.block(&c.body, 2, Mode::Unit);
            self.return_label = saved_label;
            self.shorthand_it = saved;
            self.binding_closure = outer_binding;
            return format!("{{ {head}bloomScope.launch {label}@{{\n{body}}} }}");
        }
        // A closure that gives back a view or none (`{ n in row(n) }` where `(String) -> View?` goes): a view it draws is handed back
        // as the composable lambda that draws it, a view value or `none` as it is.
        let optional_view = self
            .file
            .checked
            .closures
            .get(&c.span)
            .is_some_and(|i| matches!(&i.ret, Ty::Option(inner) if matches!(**inner, Ty::View(_))));
        let text = if c.body.len() == 1
            && let StmtKind::Expr(e) = &c.body[0].kind
            && !matches!(e.kind, ExprKind::If(_) | ExprKind::Match(_))
        {
            if optional_view && matches!(self.ty_of(e), Some(Ty::View(_))) {
                format!("{{ {head}{{ {} }} }}", self.expr(e))
            } else {
                format!("{{ {head}{} }}", self.expr(e))
            }
        } else {
            // A `return` in it is the lambda's own: `return@fN`, the lambda labelled `fN@`.
            self.fresh += 1;
            let label = format!("f{}", self.fresh);
            let saved_label = self.return_label.replace(label.clone());
            // A closure that gives nothing back (`{ d in if let d, !busy { Task { … } } }`): its `if` and `switch` are statements, not
            // a value (a `launch`'s `Job`) that Kotlin would hold against the lambda's `Unit`.
            let unit = self
                .file
                .checked
                .closures
                .get(&c.span)
                .is_some_and(|i| matches!(i.ret, Ty::Unit) && !i.builder && !i.returns_first);
            let body = self.block(&c.body, 2, if unit { Mode::Unit } else { Mode::Lambda });
            self.return_label = saved_label;
            if body.contains(&format!("return@{label}")) {
                format!("({label}@{{ {head}\n{body}}})")
            } else {
                format!("{{ {head}\n{body}}}")
            }
        };
        self.shorthand_it = saved;
        self.binding_closure = outer_binding;
        text
    }

    fn string(&mut self, parts: &[StrPart]) -> String {
        let mut out = String::from("\"");
        for part in parts {
            match part {
                StrPart::Text(t) => {
                    for ch in t.chars() {
                        match ch {
                            '"' => out.push_str("\\\""),
                            '\\' => out.push_str("\\\\"),
                            '$' => out.push_str("\\$"),
                            '\n' => out.push_str("\\n"),
                            '\r' => out.push_str("\\r"),
                            '\t' => out.push_str("\\t"),
                            c if (c as u32) < 0x20 => {
                                let _ = write!(out, "\\u{:04x}", c as u32);
                            }
                            c => out.push(c),
                        }
                    }
                }
                // A `Double` reads as the TypeScript backend's does (JS's `Number#toString`: `20`, not
                // `20.0`).
                StrPart::Interp(e) if matches!(self.ty_of(e), Some(Ty::Float)) => {
                    let _ = write!(out, "${{jsNumber(({}).toDouble())}}", self.expr(e));
                }
                StrPart::Interp(e) => {
                    let _ = write!(out, "${{{}}}", self.expr(e));
                }
            }
        }
        out.push('"');
        out
    }

    fn implicit(&mut self, e: &Expr, name: &Ident) -> String {
        use bloom_lang::backend::FieldRes;
        // `.teamLine` where a `Glyph` goes (#1205's `glyphs`): that glyph, as `Icon(.teamLine)` draws it.
        // `.quillPen` as the argument of a `.icon(…)` (or `.trailingIcon(…)`) call of any receiver, which the language's lowering
        // reads as a glyph before checking (`slot.icon(.quillPen)`, a method taking a `Glyph`): the glyph too.
        if self.file.checked.glyphs.contains_key(&e.id)
            || self.file.checked.ui_forms.get(&e.id).is_some_and(|f| f.written == "icon")
        {
            return format!("{}.{}", token_class("Icon", "icon"), token_name(&name.name));
        }
        // `.dateTime` where a `DateFormat` goes: the type's static (`DateFormat__dateTime`).
        match self.file.checked.fields.get(&e.id) {
            Some(FieldRes::Static(n)) if let Some(k) = kotlin_static(n) => return k.into(),
            Some(FieldRes::Static(n)) => return static_name(n),
            Some(FieldRes::StaticGet(n)) => return static_name(&n.replacen("$$get$", "$$", 1)),
            _ => {}
        }
        if let Some(ty) = self.ty_of(e).map(|t| self.bloom_name(t)) {
            let ty = ty.trim_end_matches('?');
            for lowered in [format!("{ty}$$get${}", name.name), format!("{ty}$$${}", name.name)] {
                if self.decls.static_lets.contains(&lowered) || self.decls.static_getters.contains(&lowered) {
                    return static_name(&lowered.replacen("$$get$", "$$", 1));
                }
            }
        }
        // A token where the spec takes one (`.muted`, `.lg`): the runtime's token constant. A colour role as a value
        // (`LegalPolicy(tint: .success)`) is the role (`ColorRole`), its colour read where it is drawn.
        if let Some(Ty::Strings(set)) = self.ty_of(e).map(|t| match t {
            Ty::Option(inner) => inner.as_ref(),
            t => t,
        }) && set.token
        {
            // The spec's token the Swift-style name stands for (`.xxs` is "2xs", `.caption1` "caption-1"), as an argument's is
            // read (`token_or_expr`): a token returned from a function, held in a `let` or chosen by a ternary is the runtime's
            // same constant (`Corner._2xs`), never the written name (`Corner.xxs`, which no runtime class has).
            let token = self
                .file
                .checked
                .swift_tokens
                .get(&e.id)
                .cloned()
                .or_else(|| bloom_lang::backend::swift_token(&set.name, &name.name).map(str::to_string))
                .unwrap_or_else(|| name.name.clone());
            // An avatar's size as a value (`let size: AvatarSize`) is its diameter, as an app's own token is (`Dp`).
            if set.name == "avatarSize" {
                return format!("AvatarSize.{}.dp", token_name(&token));
            }
            let class =
                if set.name == "colorRole" { "ColorRole".to_string() } else { token_set_class(&set.name) };
            return format!("{class}.{}", token_name(&token));
        }
        let ty = self.ty_of(e).map(|t| self.bloom_name(t)).or_else(|| self.type_at(e.span).map(String::from));
        match ty.map(|t| strip_type_args(t.trim_end_matches('?'))) {
            Some(ty) => {
                let info = self.enum_info(&ty).cloned();
                if info.is_some() {
                    self.implicit_types.insert(ty.clone());
                }
                match info {
                    Some(info) if info.has_payload() => format!("{ty}.{}", info.class(&name.name)),
                    Some(_) => format!("{ty}.{}", case_ident(&name.name)),
                    _ => format!("{ty}.{}", kw(&name.name)),
                }
            }
            None => self.unsupported(e.span, format!("`.{}` (its type is unknown here)", name.name)),
        }
    }

    fn expr(&mut self, e: &Expr) -> String {
        if let Some(bound) = self.chained.get(&e.id) {
            return bound.clone();
        }
        // A list of a text's views in a runs closure (`[Text(" · "), named]`): their runs, one after the other.
        if self.runs_mode
            && let ExprKind::List(items) = &e.kind
            && !items.is_empty()
            && items.iter().all(|i| matches!(self.ty_of(i), Some(Ty::View(_))))
        {
            let parts: Vec<String> = items
                .iter()
                .map(|i| match &i.kind {
                    ExprKind::Name(n) if self.run_lets.contains(n) => kw(n),
                    _ => self.element_runs(i),
                })
                .collect();
            return format!("({})", parts.join(" + "));
        }
        if !self.dropped_refs.is_empty() && self.reads_dropped_ref(e) {
            return "TODO()".into();
        }
        let mut text = self.expr_kind(e);
        // A value of a type declared `Error` where an `Error` (a `Throwable`) is taken: in the
        // `BloomError` a throw puts it in, which a `catch` and `as?` read it back from.
        if self.file.checked.error_values.contains(&e.id) {
            text = format!("BloomError({text})");
        }
        // `d.map { … }`, `s.filter { … }`: a dictionary's or a set's elements, a list
        // (`elements_of`; a dictionary's are `Pair`s, Swift's `(key:, value:)`). A range is
        // Kotlin's `Iterable` already.
        if let Some(own) = self.file.checked.elements_of.get(&e.id)
            && matches!(own, Ty::Map(_) | Ty::JsMap(..) | Ty::Dict(..) | Ty::Set(_))
        {
            text = format!("{}.toList()", wrap_postfix(&text));
        }
        // `d.filter { … }`: the elements made back into the receiver's kind.
        if let Some(own) = self.file.checked.collected.get(&e.id)
            && Coll::of(Some(own)) != Coll::List
        {
            text = format!("{}.{}()", wrap_postfix(&text), copy_member(Some(own), false));
        }
        text
    }

    fn expr_kind(&mut self, e: &Expr) -> String {
        match &e.kind {
            // An integer literal is a `Long` (`Int` is 64-bit), or a `Double` where one is expected.
            ExprKind::Int(n) => match self.ty_of(e) {
                Some(Ty::Float) => format!("{n}.0"),
                _ => format!("{n}L"),
            },
            ExprKind::Float(f) => {
                let s = f.to_string();
                if s.contains('.') || s.contains('e') { s } else { format!("{s}.0") }
            }
            ExprKind::Bool(b) => b.to_string(),
            ExprKind::None => "null".into(),
            ExprKind::Unit => "Unit".into(),
            // `"xs"` where a token goes (a space, a colour): the runtime's token constant.
            ExprKind::Str { parts, .. }
                if let [StrPart::Text(t)] = parts.as_slice()
                    && let Some(Ty::Strings(set)) = self.ty_of(e)
                    && set.token =>
            {
                let class = token_set_class(&set.name);
                // A token of a set `TokenTypes.kt` declares: its value of that string (a text shadow's CSS has no
                // member name).
                if generated_token_set(&set.name) {
                    return format!("{class}({t:?})");
                }
                // A fraction of the parent (`.frame(width: "3/4")`, React's `75%`): the runtime's
                // `LengthFraction`, not a space token (`Space._3/4` would divide 3 dp by 4).
                if class == "Length"
                    && let Some((n, d)) = t.split_once('/')
                    && let (Ok(n), Ok(d)) = (n.parse::<u32>(), d.parse::<u32>())
                    && d > 0
                {
                    return format!("LengthFraction({n}f / {d}f)");
                }
                // A percentage token (`"80%"`, `"90%"`): the same, its hundredths.
                if class == "Length"
                    && let Some(n) = t.strip_suffix('%')
                    && let Ok(n) = n.parse::<f32>()
                {
                    return format!("LengthFraction({}f)", kotlin_number(f64::from(n) / 100.0));
                }
                // A length's token of the space scale (`.frame(minHeight: "44")`).
                let class = if class == "Length" && !matches!(t.as_str(), "full" | "auto") {
                    "Space".to_string()
                } else {
                    class
                };
                // A colour at an opacity (`"primary/10"`): the role's colour at that alpha.
                match t.split_once('/') {
                    Some((role, pct)) if class == "Colors" => {
                        let alpha = opacity_fraction(pct).unwrap_or(1.0);
                        format!("{class}.{}.copy(alpha = {alpha}f)", token_name(role))
                    }
                    _ => token_value(&class, t),
                }
            }
            ExprKind::Str { parts, .. } => self.string(parts),
            ExprKind::Name(n) if n == "self" && self.init_mode.is_some() => self.init_result(),
            // A stored field by its bare name in an `init` that sets `self` whole.
            ExprKind::Name(n)
                if !self.is_local(e)
                    && self.init_mode.as_ref().is_some_and(|m| m.whole && m.fields.contains(n)) =>
            {
                format!("self.{}", kw(n))
            }
            // In a `Task { … }` (`launch { … }`, whose `this` is the coroutine's scope), the class's own: `this@Store`.
            ExprKind::Name(n)
                if n == "self" && !self.lowered_fn && self.in_launch > 0 && self.this_class.is_some() =>
            {
                format!("this@{}", self.this_class.as_deref().unwrap_or_default())
            }
            ExprKind::Name(n) if n == "self" && !self.lowered_fn => "this".into(),
            // An `async let`'s value, read under its `await` (Swift's: every read is awaited).
            ExprKind::Name(n) if self.is_async_let(e) => format!("{}.await()", kw(n)),
            ExprKind::Name(n) if n == "$0" && self.shorthand_it => "it".into(),
            // A `let code: Binding<String>` prop read where a binding is wanted (the checker types
            // the read `Binding<…>`, `InputOtp(code)`) is the binding itself.
            ExprKind::Name(n)
                if self.binding_props.contains(n) && !matches!(self.ty_of(e), Some(Ty::Binding(_))) =>
            {
                format!("{}.value", kw(n))
            }
            // A lowered static (`String$$decode` in derived code): a function as a value is a
            // reference, a `let` its value.
            // An owned `var` (or an `inout` parameter's box): read in place, or copied where the
            // read escapes (copy-on-write).
            ExprKind::Name(n) if !self.is_local(e) && self.boxed_target.as_deref() == Some(n.as_str()) => {
                format!("{}.value", kw(n))
            }
            ExprKind::Name(_) if self.is_owned(e) || self.is_inout_param(e) => {
                let read = self.place_read(e);
                if self.is_owned(e) && self.cow.copies.contains(&e.id) {
                    format!("{read}.{}()", copy_member(self.ty_of(e), false))
                } else {
                    read
                }
            }
            ExprKind::Name(n) if n.contains("$$") => {
                // A static function as a value: its reference. Another module's too (the standard
                // library's `Double.decode`, which a derived `Codable` passes as a value), and one
                // of a module not loaded beside this one (`JSONValue$$decode` in a derived decoder,
                // without `--std JSON`), told by its type: a function, and no static `let`.
                let function = self.decls.static_fns.contains(n)
                    || self.is_module_fn(e)
                    || (!self.decls.static_lets.contains(n) && matches!(self.ty_of(e), Some(Ty::Fn(_))));
                if function { format!("::{}", static_name(n)) } else { static_name(n) }
            }
            // A top-level function as a value (`xs.map(format)`): a function reference.
            // (A name the checker types as a value, a member field named as a function, is the field.)
            ExprKind::Name(n)
                if self.decls.funcs.contains_key(n)
                    && !self.class_fields.contains(n)
                    && (!self.is_local(e) || self.is_module_fn(e))
                    && !self.deferred.contains(n)
                    && !matches!(self.ty_of(e), Some(t) if !matches!(t, Ty::Fn(_)))
                    && !self.untyped_local(e, n) =>
            {
                format!("::{}", kw(n))
            }
            // A method of the view as a value (`Binding(get: tab, set: go)`): its local function's
            // reference; a bare `go` would be a call missing its arguments.
            ExprKind::Name(n)
                if self.view_methods.contains(n)
                    && matches!(self.ty_of(e), Some(Ty::Fn(_)))
                    && !self.untyped_local(e, n) =>
            {
                format!("::{}", kw(n))
            }
            ExprKind::Name(_) if let Some(text) = self.static_name_of(e) => text,
            // A `@State` optional the checker narrowed here (`if selected != nil { f(selected) }`):
            // Kotlin cannot smart-cast a delegated property, so the read asserts what was tested.
            ExprKind::Name(n) if self.narrowed_state(e) => format!("{}!!", kw(&n.replace('$', "p"))),
            // A field a parameter's label shadows (`collections filed:`, `collections = kept`).
            ExprKind::Name(n)
                if self.shadowing_labels.contains(n)
                    && self.class_fields.contains(n)
                    && !self.is_local(e) =>
            {
                format!("this.{}", kw(n))
            }
            // A member named `field`: in a getter or a setter Kotlin's `field` is the property's own backing field.
            ExprKind::Name(n) if n == "field" && self.class_fields.contains(n) && !self.is_local(e) => {
                "this.field".to_string()
            }
            ExprKind::Name(n) => kw(&n.replace('$', "p")),
            ExprKind::ImplicitMember(name) => self.implicit(e, name),
            ExprKind::Binding(path) if path.len() == 1 && self.binding_props.contains(&path[0].name) => {
                kw(&path[0].name)
            }
            // `$draft.text` of a struct's state: its field read, and written as the state's copy with it changed.
            ExprKind::Binding(path) if path.len() == 2 && self.value_states.contains(&path[0].name) => {
                let (root, field) = (kw(&path[0].name), kw(&path[1].name));
                format!("Binding({{ {root}.{field} }}, {{ {root} = {root}.copy({field} = it) }})")
            }
            ExprKind::Binding(path) => {
                let place: Vec<String> = path.iter().map(|i| kw(&i.name)).collect();
                let place = place.join(".");
                // `$report` where `report` (a `String?`) is narrowed: a binding of the narrowed
                // type, its reads asserting what was tested.
                let narrowed = path.len() == 1
                    && self
                        .file
                        .checked
                        .bindings
                        .get(&e.id)
                        .and_then(|(l, _)| self.file.checked.locals.get(*l))
                        .is_some_and(|l| matches!(l.ty, Ty::Option(_)))
                    && matches!(self.ty_of(e), Some(Ty::Binding(t)) if !matches!(t.as_ref(), Ty::Option(_)));
                let read = if narrowed { format!("{place}!!") } else { place.clone() };
                format!("Binding({{ {read} }}, {{ {place} = it }})")
            }
            ExprKind::Paren(inner) => format!("({})", self.expr(inner)),
            ExprKind::Tuple(items, _) if items.len() == 2 => {
                format!("Pair({}, {})", self.expr(&items[0]), self.expr(&items[1]))
            }
            ExprKind::Tuple(items, _) if items.len() == 3 => {
                format!(
                    "Triple({}, {}, {})",
                    self.expr(&items[0]),
                    self.expr(&items[1]),
                    self.expr(&items[2])
                )
            }
            ExprKind::Tuple(items, _) if (4..=8).contains(&items.len()) => {
                let items: Vec<String> = items.iter().map(|i| self.expr(i)).collect();
                format!("Tuple{}({})", items.len(), items.join(", "))
            }
            // `x as? T` / `x as! T`: a literal union's is a membership test (`as!` is the value
            // itself, as a release build's TypeScript is); any other type's, Kotlin's cast.
            // `error as? HTTPError`: the `cast` of a type that has one (`HTTPError$$cast`) reads the
            // error a `BloomError` holds, as the catch of `catch let e as HTTPError` does. A plain
            // Kotlin `as?` of the `BloomError` itself never matches.
            ExprKind::CastAs(value, _, false)
                if let Some(cast) = self.file.checked.casts.get(&e.id).cloned() =>
            {
                format!("{}({})", static_name(&cast), self.expr(value))
            }
            ExprKind::CastAs(value, ty, forced) => {
                let union = match self.ty_of(e) {
                    Some(Ty::Strings(set)) => Some(set.clone()),
                    Some(Ty::Option(inner)) => match inner.as_ref() {
                        Ty::Strings(set) => Some(set.clone()),
                        _ => None,
                    },
                    _ => None,
                };
                let v = self.expr(value);
                match (union, forced) {
                    (Some(_), true) if matches!(self.ty_of(value), Some(Ty::Str | Ty::Strings(_))) => v,
                    (Some(_), true) => format!("({v} as String)"),
                    (Some(set), false) => {
                        let values: Vec<String> = set.values.iter().map(|x| format!("{x:?}")).collect();
                        format!("({v} as? String)?.takeIf {{ it in setOf({}) }}", values.join(", "))
                    }
                    (None, true) => format!("({v} as {})", self.ty(ty)),
                    (None, false) => format!("({v} as? {})", self.ty(ty)),
                }
            }
            ExprKind::List(items) if self.file.checked.set_literals.contains(&e.id) => {
                self.set_literal(e, items, false)
            }
            ExprKind::Call(_) if let Some(ty) = self.file.checked.empty_inits.get(&e.id).cloned() => {
                self.empty_of(&ty, false)
            }
            // `[..a, x]`: a list built from its parts.
            ExprKind::List(items) if items.iter().any(|i| matches!(i.kind, ExprKind::Spread(_))) => {
                let parts: Vec<String> = items
                    .iter()
                    .map(|i| match &i.kind {
                        ExprKind::Spread(inner) => format!("addAll({})", self.expr(inner)),
                        _ => format!("add({})", self.expr(i)),
                    })
                    .collect();
                format!("buildList {{ {} }}", parts.join("; "))
            }
            // `[]` and `[:]`: typed by the checker, as Kotlin cannot infer an empty `listOf()`'s.
            ExprKind::List(items) if items.is_empty() => match self.ty_of(e).and_then(|t| self.kty(t)) {
                Some(t) if t.starts_with("List<") => format!("listOf<{}>()", &t[5..t.len() - 1]),
                _ => "listOf()".into(),
            },
            ExprKind::Map(entries) if double_keyed(self.ty_of(e)) => {
                let items: Vec<String> = entries.iter().map(|(k, v)| self.pair(k, v)).collect();
                if items.is_empty() {
                    let ty = self.ty_of(e).cloned().unwrap_or(Ty::Unknown);
                    self.empty_of(&ty, false)
                } else {
                    format!("doubleKeyMapOf({})", items.join(", "))
                }
            }
            ExprKind::Map(entries) if entries.is_empty() => match self.ty_of(e).and_then(|t| self.kty(t)) {
                Some(t) if t.starts_with("Map<") => format!("mapOf<{}>()", &t[4..t.len() - 1]),
                _ => "mapOf()".into(),
            },
            ExprKind::List(items) => {
                let items: Vec<String> = items.iter().map(|i| comparison_apart(i, self.expr(i))).collect();
                format!("listOf({})", items.join(", "))
            }
            ExprKind::Map(entries) => {
                let items: Vec<String> = entries.iter().map(|(k, v)| self.pair(k, v)).collect();
                format!("mapOf({})", items.join(", "))
            }
            ExprKind::Unary(_, inner)
                if let Some(func) = self.file.checked.operator_calls.get(&e.id).cloned() =>
            {
                format!("{}({})", static_name(&func), self.expr(inner))
            }
            ExprKind::Binary(_, a, b)
                if let Some(func) = self.file.checked.operator_calls.get(&e.id).cloned() =>
            {
                format!("{}({}, {})", static_name(&func), self.expr(a), self.expr(b))
            }
            // `a < b` of a `Comparable` type (and `>`, `<=`, `>=` through its `<`, as Swift's are).
            ExprKind::Binary(op @ (BinaryOp::Lt | BinaryOp::Gt | BinaryOp::Le | BinaryOp::Ge), a, b)
                if let Some(order) = self.file.checked.orderings.get(&e.id).cloned()
                    && !matches!(
                        order,
                        bloom_lang::backend::Ordering::Native | bloom_lang::backend::Ordering::Cases(_)
                    ) =>
            {
                let (a, b) = (self.expr(a), self.expr(b));
                self.fresh += 1;
                let (l, r) = (format!("l{}", self.fresh), format!("r{}", self.fresh));
                let test = match op {
                    BinaryOp::Lt => self.lt_text(&order, &l, &r),
                    BinaryOp::Gt => self.lt_text(&order, &r, &l),
                    BinaryOp::Le => format!("!({})", self.lt_text(&order, &r, &l)),
                    _ => format!("!({})", self.lt_text(&order, &l, &r)),
                };
                format!("kotlin.run {{ val {l} = {a}; val {r} = {b}; {test} }}")
            }
            ExprKind::Unary(op, inner) => {
                // `-x` of an `Int` traps on `Int.min`, as Swift's does (a literal cannot).
                let int = matches!(self.ty_of(e), Some(Ty::Int)) && literal_int(inner).is_none();
                let inner = self.expr(inner);
                match op {
                    UnaryOp::Not => format!("!{inner}"),
                    UnaryOp::Neg if int => format!("Math.negateExact({inner})"),
                    UnaryOp::Neg => format!("-{inner}"),
                    // `~x`: Long's own inversion.
                    UnaryOp::BitNot => format!("({inner}).inv()"),
                }
            }
            // `a || b` of an optional that is not a `Bool` (spec 4.7): JS's value `||`, the first
            // truthy one (`bloomOr`, `b` evaluated only when `a` is not).
            ExprKind::Binary(BinaryOp::Or, a, b)
                if !matches!(self.ty_of(a), Some(Ty::Bool) | None)
                    && !matches!(self.ty_of(e), Some(Ty::Bool)) =>
            {
                let (a, b) = (self.expr(a), self.expr(b));
                format!("bloomOr({a}) {{ {b} }}")
            }
            // `size ?? 0` of a `Double?`: the fallback is a `Double` too.
            ExprKind::Binary(BinaryOp::Default, a, b)
                if matches!(self.ty_of(e), Some(Ty::Float))
                    && let Some(n) = literal_int(b) =>
            {
                format!("{} ?: {n}.0", self.expr(a))
            }
            // `xs ?? []` and `table ?? [:]`: the empty value takes its type from the left (`JSON.parse(s).array ?? []`, whose `[]`
            // the checker may leave unsolved: `listOf<Any?>()`, which Kotlin will not take as a `List<JSONValue>`).
            ExprKind::Binary(BinaryOp::Default, a, b)
                if matches!(&b.kind, ExprKind::List(items) if items.is_empty())
                    || matches!(&b.kind, ExprKind::Map(entries) if entries.is_empty()) =>
            {
                let solved = |t: &Ty| match t {
                    Ty::List(inner) | Ty::Set(inner) | Ty::Map(inner) => !unsolved(inner),
                    Ty::Dict(k, v) | Ty::JsMap(k, v) => !unsolved(k) && !unsolved(v),
                    _ => false,
                };
                let left = match self.ty_of(a) {
                    Some(Ty::Option(inner)) => Some(inner.as_ref()),
                    other => other,
                };
                let empty = [self.ty_of(b), left, self.ty_of(e)]
                    .into_iter()
                    .flatten()
                    .find(|t| solved(t))
                    .cloned()
                    .map(|t| self.empty_of(&t, false));
                let held = self.expr(a);
                match empty {
                    Some(empty) => format!("{held} ?: {empty}"),
                    None => {
                        let fallback = self.expr(b);
                        format!("{held} ?: {fallback}")
                    }
                }
            }
            // Swift's `date + seconds`, `date - seconds` (the checker's `date_arithmetic`): the instant that much later or earlier,
            // as the web's `new Date(a.getTime() + b * 1000)`. Kotlin's `Date` has no `plus`.
            ExprKind::Binary(op @ (BinaryOp::Add | BinaryOp::Sub), a, b)
                if self.file.checked.date_arithmetic.contains(&e.id) =>
            {
                let (a, b) = (self.expr(a), self.expr(b));
                let sign = if *op == BinaryOp::Sub { "-" } else { "+" };
                format!("Date(({a}).milliseconds {sign} ({b}) * 1000.0)")
            }
            ExprKind::Binary(op, a, b) => {
                let count = literal_int(b);
                let int = matches!(self.ty_of(e), Some(Ty::Int));
                let (a, b) = (self.expr(a), self.expr(b));
                binary(*op, a, b, count, int)
            }
            ExprKind::Ternary(c, a, b) => {
                let (c, a, b) = (self.expr(c), self.expr(a), self.expr(b));
                format!("(if ({c}) {} else {})", lambda_value(a), lambda_value(b))
            }
            // `await (a, b)` of `async let`s: all of them at once.
            ExprKind::Await(inner)
                if let ExprKind::Tuple(items, _) = &inner.kind
                    && items.iter().all(|i| self.is_async_let(i)) =>
            {
                let names: Vec<String> = items
                    .iter()
                    .map(|i| match &i.kind {
                        ExprKind::Name(n) => kw(n),
                        _ => unreachable!("an async let"),
                    })
                    .collect();
                let all = format!("kotlinx.coroutines.awaitAll({})", names.join(", "));
                let parts: Vec<String> = (0..names.len()).map(|k| format!("all[{k}]")).collect();
                let ctor = match names.len() {
                    2 => "Pair".to_string(),
                    3 => "Triple".to_string(),
                    n => format!("Tuple{n}"),
                };
                // Each one's own type back (`awaitAll` gives their common supertype).
                let types: Vec<String> = items
                    .iter()
                    .map(|i| self.ty_of(i).and_then(|t| self.kty(t)).unwrap_or_else(|| "Any?".into()))
                    .collect();
                let parts: Vec<String> =
                    parts.iter().zip(&types).map(|(p, t)| format!("{p} as {t}")).collect();
                format!("kotlin.run {{ val all = {all}; {ctor}({}) }}", parts.join(", "))
            }
            // `await pending` of a platform promise (Concurrency's `Pending<T>`): the runtime's.
            ExprKind::Await(inner)
                if !matches!(inner.kind, ExprKind::Call(_))
                    && matches!(self.ty_of(inner), Some(Ty::Foreign(text)) if text.contains("Promise")) =>
            {
                format!("{}.await()", wrap_postfix(&self.expr(inner)))
            }
            // `await` of main-actor work from off the main actor: run there.
            ExprKind::Await(inner) if self.file.checked.main_awaits.contains(&e.id) => {
                format!("mainIsolated {{ {} }}", self.expr(inner))
            }
            ExprKind::Await(inner) => self.expr(inner),
            ExprKind::Force(inner) => format!("{}!!", self.expr(inner)),
            ExprKind::Throwing(kind, inner) => {
                let inner = self.expr(inner);
                match kind {
                    TryKind::Optional => format!("bloomTry {{ {inner} }}"),
                    TryKind::Plain | TryKind::Force => inner,
                }
            }
            // `self.x` in an `init` that sets fields: the field's local.
            ExprKind::Field(base, field)
                if matches!(&base.kind, ExprKind::Name(n) if n == "self")
                    && self
                        .init_mode
                        .as_ref()
                        .is_some_and(|m| !m.whole && m.fields.contains(&field.name)) =>
            {
                self.init_mode.as_ref().map(|m| m.local(&field.name)).unwrap_or_default()
            }
            // `Task.signal` in a `.task { }`: the coroutine's own cancellation is what stops a request
            // there (`HTTPClient`, `sleep(for:)` take it by themselves when given none, as the
            // Concurrency header says), so no signal is passed; `await Task.cancellation` waits for it.
            ExprKind::Field(base, field)
                if matches!(&base.kind, ExprKind::Name(n) if n == "Task")
                    && matches!(field.name.as_str(), "signal" | "cancellation")
                    && self.is_std_type("Task") =>
            {
                if field.name == "signal" {
                    "null".to_string()
                } else {
                    "kotlinx.coroutines.awaitCancellation()".to_string()
                }
            }
            // An owned class field read where the read escapes (copy-on-write): a copy of its storage.
            ExprKind::Field(base, field) if self.cow.copies.contains(&e.id) && self.is_owned_field(e) => {
                let read = self.field(e, base, field);
                format!("{}.{}()", wrap_postfix(&read), copy_member(self.ty_of(e), false))
            }
            ExprKind::Field(base, field) => self.field(e, base, field),
            // `r?.count`: a built-in member (a range's `count()`) written against `r` bound non-null.
            ExprKind::OptField(base, field)
                if matches!(
                    self.file.checked.fields.get(&e.id),
                    Some(
                        bloom_lang::backend::FieldRes::Prop { .. } | bloom_lang::backend::FieldRes::Index(_)
                    )
                ) =>
            {
                self.bound_non_null(base, |s| s.field(e, base, field))
            }
            // `post?.title` of a `Post` (B0951's warning: read as `.`): Kotlin's `?.` would make it
            // `String?`.
            ExprKind::OptField(base, field) if self.never_none(base) => self.field(e, base, field),
            ExprKind::OptField(base, field) => format!("{}?.{}", self.expr(base), kw(&field.name)),
            // `value["key"]`, `value[i]`, `value?["key"]` of a `JSONValue`: its member or element,
            // `none` when it has none there (TS's `$json`).
            ExprKind::Index(base, index) | ExprKind::OptIndex(base, index)
                if self.file.checked.json_reads.contains(&e.id) =>
            {
                format!("bloomJsonRead({}, {})", self.expr(base), self.expr(index))
            }
            // A record indexed by a union of its keys (TS's `T[K]`): the field the key names.
            ExprKind::Index(base, index)
                if let Some(Ty::Adt(def, _)) = self.ty_of(base).cloned()
                    && self.is_record(def)
                    && matches!(self.ty_of(index), Some(Ty::Strings(_))) =>
            {
                let fields: Vec<String> =
                    self.file.checked.defs[def].fields().iter().map(|f| f.name.clone()).collect();
                let (b, i) = (self.expr(base), self.expr(index));
                self.fresh += 1;
                let r = format!("rec{}", self.fresh);
                let arms: Vec<String> = fields.iter().map(|f| format!("{f:?} -> {r}.{}", ident(f))).collect();
                format!(
                    "kotlin.run {{ val {r} = {b}; when ({i}) {{ {}; else -> kotlin.error(\"no field \" + {i}) }} }}",
                    arms.join("; ")
                )
            }
            // `sk.length["48%"]`: a token of an app's `defineTokens` table, by its Kotlin name.
            ExprKind::Index(base, index)
                if let ExprKind::Field(table, _) = &base.kind
                    && let ExprKind::Name(n) = &table.kind
                    && self.is_token_table(n)
                    && let ExprKind::Str { parts, .. } = &index.kind
                    && let [StrPart::Text(key)] = parts.as_slice() =>
            {
                format!("{}.{}", self.expr(base), token_ident(key))
            }
            // `grid[r, c]` of a type with a `subscript`: its lowered getter (`Grid$subscript`).
            ExprKind::Index(base, index)
                if let Some(bloom_lang::backend::CallRes::Extension { func, .. }) =
                    self.file.checked.calls.get(&e.id).cloned() =>
            {
                self.subscript_call(&func, base, index, None)
            }
            // `xs[1..<3]`, `xs[2...]`, `xs[..<n]`, `xs[r]` (core19a's `slices`): a new list.
            ExprKind::Index(base, index) if self.file.checked.slices.contains(&e.id) => {
                let b = self.expr(base);
                let string = matches!(self.ty_of(base), Some(Ty::Str));
                self.slice(&b, ".", index, string)
            }
            ExprKind::Index(base, index) => format!("{}[{}]", self.expr(base), self.expr(index)),
            // `maybe?[1..<3]` (#1110's slices through an optional), `maybe?[i]`: `none` when the
            // receiver is.
            ExprKind::OptIndex(base, index) if self.file.checked.slices.contains(&e.id) => {
                let b = self.expr(base);
                let string = matches!(self.ty_of(base), Some(Ty::Option(t)) if matches!(t.as_ref(), Ty::Str));
                self.slice(&b, "?.", index, string)
            }
            ExprKind::OptIndex(base, index) => format!("{}?.get({})", self.expr(base), self.expr(index)),
            ExprKind::Call(call) if call.args.iter().any(|a| matches!(a.value.kind, ExprKind::InOut(_))) => {
                self.inout_call(e, call)
            }
            // `Task.run { … }` on the main actor: its work runs there too.
            ExprKind::Call(call) if self.file.checked.main_tasks.contains(&call.callee.id) => {
                let text = self.call(e, call);
                match text.strip_prefix("Task__run(") {
                    Some(args) => format!("Task(spawnMain({args})"),
                    None => {
                        self.unsupported(e.span, "a `Task.run` started on the main actor in this form");
                        text
                    }
                }
            }
            // `.frame(height: .window(0.75))`: that share of the window's height (`bloomFrame` reads the window's).
            ExprKind::Call(call) if self.file.checked.window_lengths.contains(&e.id) => {
                format!("LengthWindow(({}).toFloat())", self.expr(&call.args[0].value))
            }
            ExprKind::Call(call) => self.call(e, call),
            ExprKind::InOut(_) if let Some(b) = self.inout_boxes.get(&e.id) => b.clone(),
            // `{}` where a patch is expected (`Partial<Style>`): an empty one.
            ExprKind::Closure(c)
                if c.params.is_empty()
                    && c.body.is_empty()
                    && let Some(Ty::Partial(t)) = self.ty_of(e) =>
            {
                match self.kty(t) {
                    Some(t) => format!("Partial<{t}>()"),
                    None => "Partial()".into(),
                }
            }
            ExprKind::Closure(c) => self.closure(c),
            ExprKind::If(i) if matches!(i.cond, Cond::List(_) | Cond::Case(..)) => self.if_chain_value(i),
            ExprKind::If(i) if matches!(i.cond, Cond::Let(..)) => self.if_let_value(i),
            ExprKind::If(i) => {
                let (cond, _) = self.cond(&i.cond, 0);
                let then = self.value_of(&i.then.stmts);
                let otherwise = match i.otherwise.as_deref() {
                    Some(Else::Block(b)) => self.value_of(&b.stmts),
                    Some(Else::If(x)) => self.expr(x),
                    None => "Unit".into(),
                };
                format!("(if ({cond}) {then} else {otherwise})")
            }
            ExprKind::Match(m) => {
                let text = self.match_stmt(m, 1, Mode::Lambda, None);
                text.trim().to_string()
            }
            ExprKind::Task(block) => {
                // A `return` in it leaves the task's lambda: `return@launch`.
                let saved = self.return_label.replace("launch".into());
                self.in_launch += 1;
                let body = self.block(&block.stmts, 2, Mode::Unit);
                self.in_launch -= 1;
                self.return_label = saved;
                format!("{}.launch {{\n{body}  }}", self.task_scope())
            }
            ExprKind::Record(entries) => self.record_literal(e, entries),
            ExprKind::KeyPath { path, chained, .. } => self.key_path(e, path, chained),
            // `root[keyPath: k]`: the key path reads it.
            ExprKind::KeyPathIndex(object, key) => format!("{}.get({})", self.expr(key), self.expr(object)),
            _ => self.unsupported(e.span, "this expression"),
        }
    }

    /// `if let x = v { a } else { b }` as a value: `run { val x = v; if (x != null) a else b }`,
    /// so the binding is the smart-cast value in `a` and nothing outside.
    fn if_let_value(&mut self, i: &IfExpr) -> String {
        let Cond::Let(pat, value) = &i.cond else { unreachable!("an if let") };
        if matches!(pat.kind, PatternKind::Wildcard) {
            let v = self.expr(value);
            let then = self.value_of(&i.then.stmts);
            let otherwise = match i.otherwise.as_deref() {
                Some(Else::Block(b)) => self.value_of(&b.stmts),
                Some(Else::If(x)) => self.expr(x),
                None => "Unit".into(),
            };
            return format!("if (({v}) != null) {then} else {otherwise}");
        }
        let PatternKind::Bind(n) = &pat.kind else {
            return self.unsupported(pat.span, "this `if let` pattern");
        };
        let v = self.expr(value);
        self.nullable_bindings.insert(n.span);
        let then = self.value_of(&i.then.stmts);
        let otherwise = match i.otherwise.as_deref() {
            Some(Else::Block(b)) => self.value_of(&b.stmts),
            Some(Else::If(x)) => self.expr(x),
            None => "Unit".into(),
        };
        let name = kw(&n.name);
        format!("kotlin.run {{ val {name} = {v}; if ({name} != null) {then} else {otherwise} }}")
    }

    fn value_of(&mut self, stmts: &[Stmt]) -> String {
        match stmts {
            [Stmt { kind: StmtKind::Expr(e), .. }] => self.expr(e),
            _ => {
                let body = self.block(stmts, 2, Mode::Lambda);
                format!("kotlin.run {{\n{body}}}")
            }
        }
    }

    /// `x.count`, `xs.isEmpty`: the standard library's properties that are Kotlin functions
    /// or other names; a computed property of the app's extension stays a property.
    /// Swift's optional chain: `box?.range.contains(2)` is none when `box` is, and so is every
    /// member and method read after the `?.`. The checker marks each object read through an earlier
    /// `?.` (`chain_links`); a member or method on one that Kotlin cannot spell with `?.` alone (a
    /// call, a range's `count()`) is emitted against the object bound non-null:
    /// `box?.range?.let { c1 -> c1.contains(2L) }`. `None` when `object` is not such a link, or is
    /// already bound.
    fn through_chain(&mut self, object: &Expr, emit: impl FnOnce(&mut Self) -> String) -> Option<String> {
        if !self.file.checked.chain_links.contains(&object.id) || self.chained.contains_key(&object.id) {
            return None;
        }
        Some(self.bound_non_null(object, emit))
    }

    /// `object?.let { cN -> … }`, with `emit` writing the member against `cN`.
    fn bound_non_null(&mut self, object: &Expr, emit: impl FnOnce(&mut Self) -> String) -> String {
        let recv = self.expr(object);
        self.fresh += 1;
        let name = format!("c{}", self.fresh);
        self.chained.insert(object.id, name.clone());
        let body = emit(self);
        self.chained.remove(&object.id);
        // One member or one call on the binding, and nothing after it, is Kotlin's own `?.`.
        match single_member(&body, &name) {
            Some(member) => format!("{recv}?.{member}"),
            None => format!("{recv}?.let {{ {name} -> {body} }}"),
        }
    }

    fn field(&mut self, e: &Expr, base: &Expr, field: &Ident) -> String {
        use bloom_lang::backend::FieldRes;
        // A built-in member read through the chain (`box?.range.count`): against the bound object.
        if matches!(self.file.checked.fields.get(&e.id), Some(FieldRes::Prop { .. } | FieldRes::Index(_)))
            && let Some(chained) = self.through_chain(base, |s| s.field(e, base, field))
        {
            return chained;
        }
        // `PrefKey.allCases` (`CaseIterable`): an enum class's `entries`.
        if field.name == "allCases"
            && let ExprKind::Name(n) = &base.kind
            && self.decls.enums.contains_key(n)
        {
            return self.all_cases(n);
        }
        // `T.m`, a static member: its top-level declaration (`Post.self` is `Post__self`), a
        // function read as a value being a reference to it.
        match self.file.checked.fields.get(&e.id) {
            // `Double.nan`, `Double.infinity`: Kotlin's own constants (the standard library's
            // `NAN`/`INFINITY`, or JS's `NaN`/`Infinity` where it is not in scope).
            Some(FieldRes::Static(name)) if let Some(k) = kotlin_static(name) => return k.into(),
            Some(FieldRes::JsConstant(name)) => {
                return match *name {
                    "NaN" => "Double.NaN".into(),
                    "-Infinity" => "Double.NEGATIVE_INFINITY".into(),
                    _ => "Double.POSITIVE_INFINITY".into(),
                };
            }
            // Swift's Double classification (`x.isNaN`, `x.isFinite`, `x.isInfinite`): Kotlin's.
            Some(FieldRes::Prop { recv: bloom_lang::backend::Recv::Float, name })
                if matches!(*name, "isNaN" | "isFinite" | "isInfinite") =>
            {
                let b = self.expr(base);
                return format!("{}.{name}()", wrap_postfix(&b));
            }
            Some(FieldRes::Static(name)) => {
                return if self.decls.static_fns.contains(name.as_ref()) {
                    format!("::{}", static_name(name))
                } else {
                    static_name(name)
                };
            }
            Some(FieldRes::StaticGet(name)) => return static_name(&name.replacen("$$get$", "$$", 1)),
            // A task's cancellation is its coroutine's: `await Task.cancellation` suspends until
            // the effect is cancelled (its `defer` runs in the `finally`), `Task.isCancelled`
            // reads the job. Work given no cancellation (core12's `implicit_signals`) needs
            // nothing passed: a suspend call is cancelled with its coroutine.
            Some(FieldRes::TaskCancellation) => return "kotlinx.coroutines.awaitCancellation()".into(),
            Some(FieldRes::TaskCancelled) => return "(kotlinx.coroutines.currentCoroutineContext()[kotlinx.coroutines.Job]?.isActive == false)".into(),
            // A dictionary's `keys`, `values` and `entries` are lists (of pairs, for `entries`).
            Some(FieldRes::Prop {
                recv: bloom_lang::backend::Recv::Map | bloom_lang::backend::Recv::JsMap | bloom_lang::backend::Recv::Dict,
                name,
            }) if matches!(*name, "keys" | "values" | "entries") => {
                let b = self.expr(base);
                return match *name {
                    "entries" => format!("{b}.toList()"),
                    other => format!("{b}.{other}.toList()"),
                };
            }
            // A set's or a dictionary's `count`, `isEmpty`, `first`.
            Some(FieldRes::Prop {
                recv:
                    bloom_lang::backend::Recv::Set
                    | bloom_lang::backend::Recv::Dict
                    | bloom_lang::backend::Recv::Map
                    | bloom_lang::backend::Recv::JsMap,
                name,
            }) if matches!(*name, "count" | "isEmpty" | "first") => {
                let b = self.expr(base);
                return match *name {
                    "count" => format!("{b}.count"),
                    "isEmpty" => format!("{b}.isEmpty()"),
                    _ => format!("{b}.firstOrNull()"),
                };
            }
            // A range's bounds and counts (Swift's `Range`/`ClosedRange`). An `Int` range is a
            // `LongRange`, closed in Kotlin: `a..<b`'s upper bound is its `last + 1`.
            Some(FieldRes::Prop { recv: bloom_lang::backend::Recv::Range, name }) => {
                let b = self.expr(base);
                let (int, closed) = match self.ty_of(base) {
                    Some(Ty::Range(t, closed)) => (matches!(t.as_ref(), Ty::Int), *closed),
                    _ => (true, false),
                };
                return match (*name, int, closed) {
                    ("lowerBound", ..) => format!("{b}.start"),
                    ("upperBound", true, true) => format!("{b}.endInclusive"),
                    ("upperBound", true, false) => format!("({b}.last + 1L)"),
                    ("upperBound", false, true) => format!("{b}.endInclusive"),
                    ("upperBound", false, false) => format!("{b}.endExclusive"),
                    ("count", ..) => format!("{b}.count().toLong()"),
                    ("isEmpty", ..) => format!("{b}.isEmpty()"),
                    ("first", ..) => format!("{b}.firstOrNull()"),
                    ("last", ..) => format!("{b}.lastOrNull()"),
                    (other, ..) => format!("{b}.{}", kw(other)),
                };
            }
            // `t.0`: a `Pair`'s or `Triple`'s component.
            Some(FieldRes::Index(i)) => {
                let b = self.expr(base);
                let name = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth"]
                    .get(*i)
                    .copied()
                    .unwrap_or("first");
                return format!("{b}.{name}");
            }
            _ => {}
        }
        // `T.self` of a `Codable` type parameter: its codec, passed as a witness.
        if field.name == "self"
            && let ExprKind::Name(n) = &base.kind
            && let Some(codec) = self.codecs.get(n)
        {
            return codec.clone();
        }
        let ty = self.receiver_type(base).unwrap_or_default();
        let b = self.expr(base);
        // Through an optional chain (`name?.isEmpty`) the receiver is the optional's value.
        let ty = ty.trim_end_matches('?');
        let list = ty.starts_with('[');
        let string = ty == "String";
        // `PostKind.text`: a payload enum's case without a payload is an object.
        if let ExprKind::Name(n) = &base.kind
            && let Some(info) = self.enum_info(n).cloned()
        {
            // `PrefKey.allCases` (`CaseIterable`): an enum class's `entries`.
            if field.name == "allCases" {
                return self.all_cases(n);
            }
            if info.has_payload() {
                return format!("{n}.{}", info.class(&field.name));
            }
        }
        // `summary?.labels.pinned`: Swift's chain stops at the first none, so every member after a
        // `?.` is read through Kotlin's `?.` too.
        let chain = !self.chained.contains_key(&base.id)
            && (in_optional_chain(base) || self.file.checked.chain_links.contains(&base.id));
        let dot = if chain { "?." } else { "." };
        match field.name.as_str() {
            // `count` is the runtime's: a `Long`, and a string's counts grapheme clusters.
            "count" if list || string => format!("{b}{dot}count"),
            "isEmpty" if list || string => format!("{b}{dot}isEmpty()"),
            "first" if list => format!("{b}{dot}firstOrNull()"),
            "indices" if list => format!("{b}{dot}bloomIndices"),
            "last" if list => format!("{b}{dot}lastOrNull()"),
            name => format!("{b}{dot}{}", kw(name)),
        }
    }

    fn call(&mut self, _e: &Expr, call: &Call) -> String {
        // `@State private var id = UniqueID()`: a fresh identity, made once for the view's life (the state's
        // `remember`). The value class has only its string's constructor, so the runtime makes the string.
        if self.file.checked.unique_ids.contains(&_e.id) {
            return "UniqueID(bloomUniqueId())".into();
        }
        // A method read through the optional chain (`box?.range.contains(2)`): against the bound
        // object. A mutating one keeps its own path: it writes its receiver back.
        if let ExprKind::Field(object, _) = &call.callee.kind
            && !matches!(
                self.file.checked.calls.get(&_e.id),
                Some(bloom_lang::backend::CallRes::Mutating { .. })
            )
            && let Some(chained) = self.through_chain(object, |s| s.call(_e, call))
        {
            return chained;
        }
        // `pairs?.sorted()`: the method as `pairs.sorted()` would be written, against `pairs` bound
        // non-null, so its built-in lowering (`sortedWith`, `fold`, …) holds after a `?.` too.
        // `f?()` of an optional function: called when it is there.
        if call.optional && !matches!(call.callee.kind, ExprKind::OptField(..)) {
            let mut plain = call.clone();
            plain.optional = false;
            let callee = self.expr(&call.callee);
            let args = self.args_by(None, &plain);
            return format!("{}?.invoke({})", wrap_postfix(&callee), args.join(", "));
        }
        if let ExprKind::OptField(object, method) = &call.callee.kind {
            let mut plain = call.clone();
            plain.callee.kind = ExprKind::Field(object.clone(), method.clone());
            // `post?.describe()` of a `Post` (B0951's warning): the call as `.` writes it.
            if self.never_none(object) {
                return self.call(_e, &plain);
            }
            let object = object.as_ref().clone();
            return self.bound_non_null(&object, |s| s.call(_e, &plain));
        }
        // `String(localized: "key", count:, args:, defaultValue:)`: the standard library's lookup
        // (`String.localized`, Localization.bloom), as the i18n pass lowers it for TypeScript; this
        // backend emits from the parser's tree, which keeps the call as written. The preferred
        // locale is snapshot state, so a composable that reads it draws again when it changes.
        if matches!(&call.callee.kind, ExprKind::Name(n) if n == "String")
            && call.args.first().is_some_and(|a| a.label.as_ref().is_some_and(|l| l.name == "localized"))
        {
            let mut args = vec![self.expr(&call.args[0].value)];
            for a in &call.args[1..] {
                let Some(label) = a.label.as_ref().map(|l| l.name.clone()) else {
                    return self.unsupported(a.value.span, "an unlabelled argument to `String(localized:)`");
                };
                let value = self.expr(&a.value);
                // `count` is a `Double?` (an `Int` widens to it). A conditional of `Int`s (`isFailed ? failed.count : pending.count`)
                // is typed by the parameter, `Double?`, but its branches are `Long`s to kotlinc: it widens as an `Int` does.
                let int_branches = matches!(&a.value.kind, ExprKind::Ternary(_, then, otherwise)
                    if [then, otherwise].iter().all(|b| matches!(self.ty_of(b), Some(Ty::Int))));
                let value = match (label.as_str(), self.ty_of(&a.value)) {
                    ("count", _) if int_branches => format!("({value}).toDouble()"),
                    ("count", Some(Ty::Int)) => format!("({value}).toDouble()"),
                    ("count", Some(Ty::Option(inner))) if matches!(inner.as_ref(), Ty::Int) => {
                        format!("({value})?.toDouble()")
                    }
                    _ => value,
                };
                args.push(format!("{label} = {value}"));
            }
            return format!("String__localized({})", args.join(", "));
        }
        // `reduce(0, +)` in an extension of a built-in type (Swift's implicit `self`): the member
        // on `this`, as `self.reduce(0, +)` is written.
        if let ExprKind::Name(n) = &call.callee.kind
            && !self.is_local(&call.callee)
            && matches!(
                self.file.checked.calls.get(&_e.id),
                Some(bloom_lang::backend::CallRes::Method { .. })
            )
        {
            let mut on_self = call.clone();
            let this = Expr {
                id: bloom_lang::backend::ExprId(u32::MAX),
                kind: ExprKind::Name("self".into()),
                span: call.callee.span,
            };
            on_self.callee.kind =
                ExprKind::Field(Box::new(this), Ident { name: n.clone(), span: call.callee.span });
            return self.call(_e, &on_self);
        }
        // A Swift spelling of a built-in member (`components(separatedBy:)`, `first(where:)`,
        // `element(at:)`, `firstIndex(of:)`): the member the checker resolves it to (its
        // `swift_builtin`), the runtime's, with the arguments positional.
        if let ExprKind::Field(object, method) = &call.callee.kind
            && let Some(bloom_lang::backend::CallRes::Method { name, .. }) =
                self.file.checked.calls.get(&_e.id)
            && *name != method.name
            && SWIFT_SPELLED.contains(name)
        {
            let mut plain = call.clone();
            plain.callee.kind =
                ExprKind::Field(object.clone(), Ident { name: (*name).to_string(), span: method.span });
            plain.args = call.args.iter().map(|a| Arg { label: None, ..a.clone() }).collect();
            return self.call(_e, &plain);
        }
        match self.file.checked.calls.get(&_e.id) {
            // `push(href: "/post/42")`, `replace(href:)`: the runtime's `navigationAddress`, from a view or any function: the route the
            // path (and its query) names in the stack a bare `push(route)` goes to, a URL with a scheme opened outside the app.
            Some(bloom_lang::backend::CallRes::NavigateHref { replace }) => {
                let href = call
                    .args
                    .iter()
                    .find(|a| a.label.as_ref().is_some_and(|l| l.name == "href"))
                    .or_else(|| call.args.first())
                    .map_or_else(|| "\"/\"".to_string(), |a| self.expr(&a.value));
                let replacing = if *replace { ", replacing = true" } else { "" };
                return format!("so.oxy.bloom.ui.navigationAddress({href}{replacing})");
            }
            // `all(a, b)`, `race(a, b)` and `catching { … }`: not lowered on Android yet, so reported here (`bloom check --platform
            // android`), never written for kotlinc to meet with no function behind it. Concurrent `async let`s and a `Result` returned
            // with `ok`/`err` do the same work and are drawn.
            Some(
                bloom_lang::backend::CallRes::All
                | bloom_lang::backend::CallRes::Race
                | bloom_lang::backend::CallRes::Catching,
            ) => {
                let what = match self.file.checked.calls.get(&_e.id) {
                    Some(bloom_lang::backend::CallRes::All) => "`all(…)` (wait for `async let`s together)",
                    Some(bloom_lang::backend::CallRes::Race) => "`race(…)`",
                    _ => "`catching { … }` (return a `Result` with `ok`/`err`)",
                };
                return self.unsupported(call.callee.span, what);
            }
            // `navigate("/p/[id]", id: post.id, replace: true)`: a press that goes to the place (the DOM's `$navigate`): the runtime's
            // `navigateAddress`, the path's `[name]` segments filled from the labelled arguments and the rest the query (`routeHref`),
            // read when it is pressed.
            Some(bloom_lang::backend::CallRes::Navigate) => {
                let href = call
                    .args
                    .iter()
                    .find(|a| a.label.is_none())
                    .map_or_else(|| "\"/\"".to_string(), |a| self.expr(&a.value));
                let mut params = Vec::new();
                let mut replacing = String::new();
                for a in &call.args {
                    let Some(label) = &a.label else { continue };
                    let value = self.expr(&a.value);
                    if label.name == "replace" {
                        replacing = format!(", replacing = {value}");
                    } else {
                        params.push(format!("{:?} to {value}", label.name));
                    }
                }
                let params =
                    if params.is_empty() { String::new() } else { format!(", mapOf({})", params.join(", ")) };
                return format!("{{ so.oxy.bloom.ui.navigateAddress({href}{params}{replacing}) }}");
            }
            // `Int(exactly: x)`: `x` when it is a whole number in `Int`'s range, else `none`.
            Some(bloom_lang::backend::CallRes::Exactly) if call.args.len() == 1 => {
                return format!("bloomExactly(({}).toDouble())", self.expr(&call.args[0].value));
            }
            // `await Task.yield()`: the coroutine gives way once (Kotlin's `yield()`), as Swift's
            // task does and the TypeScript backend's microtask.
            Some(bloom_lang::backend::CallRes::TaskYield) => return "kotlinx.coroutines.yield()".into(),
            // `Color(hex:)` / `Color(red:green:blue:opacity:)`: Compose's `Color`, as the runtime's
            // `Colors` are; a value written out is its constant (`0xAARRGGBB`).
            Some(bloom_lang::backend::CallRes::Color { argb: Some(argb), .. }) => {
                return format!("androidx.compose.ui.graphics.Color(0x{argb:08X}L)");
            }
            Some(bloom_lang::backend::CallRes::Color { hex, argb: None }) => {
                let args: Vec<String> = call.args.iter().map(|a| self.expr(&a.value)).collect();
                let name = if *hex { "bloomHexColor" } else { "bloomColor" };
                return format!("{name}({})", args.join(", "));
            }
            // `Color(mix: a, with: b, by: t)`: both colours are Compose `Color`s by here (a role
            // is read from the theme in scope, as everywhere), mixed in sRGB as CSS's `color-mix`.
            Some(bloom_lang::backend::CallRes::ColorMix) => {
                let args: Vec<String> = call.args.iter().map(|a| self.expr(&a.value)).collect();
                return format!("bloomColorMix({})", args.join(", "));
            }
            // `Color(light: a, dark: b)`: both are Compose `Color`s by here; the scheme in scope
            // (`LocalDark`) chooses where the view draws.
            Some(bloom_lang::backend::CallRes::ColorPair) => {
                let args: Vec<String> = call.args.iter().map(|a| self.expr(&a.value)).collect();
                return format!("bloomColorPair({})", args.join(", "));
            }
            // `preload(X)`: one APK holds every view, so there is nothing to load.
            Some(bloom_lang::backend::CallRes::Preload) => return "Unit".into(),
            // `Int(x)` / `Double(n)` of a number: `Int` truncates toward zero (Kotlin's `toLong`
            // of a Double does), `Double` is the number itself.
            Some(bloom_lang::backend::CallRes::Convert { int }) if call.args.len() == 1 => {
                let to = if *int { "toLong" } else { "toDouble" };
                return format!("({}).{to}()", self.expr(&call.args[0].value));
            }
            // `Int(s)` / `Double(s)` of a string: the number it spells, or `none`.
            // (Whitespace around the digits is allowed, as the TypeScript backend's `Number` reads.)
            Some(bloom_lang::backend::CallRes::Parse { int }) if call.args.len() == 1 => {
                let to = if *int { "toLongOrNull" } else { "toDoubleOrNull" };
                return format!("({}).trim().{to}()", self.expr(&call.args[0].value));
            }
            Some(bloom_lang::backend::CallRes::Mutating { name, .. })
                if let ExprKind::Field(object, _) = &call.callee.kind =>
            {
                return self.mutating(object, name, call);
            }
            // `add(2)`, `c(by: 5)` of a value whose type has a `callAsFunction` (Swift's), or
            // `add.callAsFunction(2)`: that member's lowered function (a class's a member of it).
            Some(bloom_lang::backend::CallRes::Extension { func, order, .. })
                if bloom_lang::backend::demangle(func)
                    .is_some_and(|(_, m, s)| !s && m == CALL_AS_FUNCTION)
                    && !self.file.checked.mutating_receivers.contains_key(&_e.id) =>
            {
                let (func, order) = (func.to_string(), order.clone());
                let recv = match &call.callee.kind {
                    ExprKind::Field(object, m) if m.name == CALL_AS_FUNCTION => object.as_ref(),
                    _ => call.callee.as_ref(),
                };
                return self.call_as_function(&func, &order, recv, call);
            }
            // `c.bump(by: 2)` of a struct's `mutating func` (`mutating_receivers`): its lowered
            // function on the receiver's place in an `InOut` box, written back after.
            Some(bloom_lang::backend::CallRes::Extension { func, .. })
                if self.file.checked.mutating_receivers.contains_key(&_e.id)
                    && let ExprKind::Field(object, method) = &call.callee.kind =>
            {
                let func = func.clone();
                let recv_ty = self.receiver_type(object).unwrap_or_default();
                let recv_ty = recv_ty.trim_end_matches('?').to_string();
                let params = self.decls.methods.get(&(recv_ty, method.name.clone())).cloned();
                let mut args = self.args_by(params.as_deref(), call);
                args.extend(self.witness_args(_e.id));
                let f = static_name(&func);
                // An `inout` parameter (`self` of another mutating member) passes its own box.
                if self.is_inout_param(object)
                    && let ExprKind::Name(n) = &object.kind
                {
                    args.insert(0, kw(n));
                    return format!("{f}({})", args.join(", "));
                }
                let current = self.expr(object);
                self.fresh += 1;
                let n = self.fresh;
                let r = format!("self{n}");
                args.insert(0, r.clone());
                let back = self.write_back(object, format!("{r}.value"));
                return if matches!(self.ty_of(_e), None | Some(Ty::Unit)) {
                    format!("kotlin.run {{ val {r} = InOut({current}); {f}({}); {back} }}", args.join(", "))
                } else {
                    format!(
                        "kotlin.run {{ val {r} = InOut({current}); val res{n} = {f}({}); {back}; res{n} }}",
                        args.join(", ")
                    )
                };
            }
            // `Array(xs)`: a new list of a list's, a set's or a range's elements.
            Some(bloom_lang::backend::CallRes::ArrayOf) if call.args.len() == 1 => {
                let v = self.expr(&call.args[0].value);
                return format!("{}.toList()", wrap_postfix(&v));
            }
            // `String(x)` (Swift's `String(describing:)`): as `"\(x)"` writes it.
            Some(bloom_lang::backend::CallRes::Describe) if call.args.len() == 1 => {
                let v = self.expr(&call.args[0].value);
                if matches!(self.ty_of(&call.args[0].value), Some(Ty::Float)) {
                    return format!("jsNumber({v})");
                }
                return format!("\"${{{v}}}\"");
            }
            // `Prefs.patch(likes: v)`: a patch of those fields.
            Some(bloom_lang::backend::CallRes::Partial(def)) => {
                let name = self.file.checked.defs.get(*def).map(|d| d.name.clone()).unwrap_or_default();
                let entries: Vec<String> = call
                    .args
                    .iter()
                    .filter_map(|a| {
                        let label = a.label.as_ref()?.name.clone();
                        Some(format!("{label:?} to {}", self.expr(&a.value)))
                    })
                    .collect();
                return format!("Partial<{name}>(mapOf({}))", entries.join(", "));
            }
            // `handle.with(raw: "new")` of a struct: a copy with those fields.
            Some(bloom_lang::backend::CallRes::With(def))
                if let ExprKind::Field(object, _) = &call.callee.kind =>
            {
                let def = *def;
                let b = self.expr(object);
                let args = self.args_by(None, call);
                // A `@Transparent` struct is a value class of its one field: a new one.
                if self.file.checked.transparent.contains(&def) {
                    let name = self.file.checked.defs.get(def).map(|d| d.name.clone()).unwrap_or_default();
                    return format!("{name}({})", args.join(", "));
                }
                return format!("{}.copy({})", wrap_postfix(&b), args.join(", "));
            }
            // `Tab(rawValue: s)`: the case of that raw value, or `none`. The lookup's parameter is
            // named: an implicit `it` would shadow a closure's `$0` in `s` (`{ Kind(rawValue: $0) }`
            // compared each case with itself).
            Some(bloom_lang::backend::CallRes::RawInit(def)) if call.args.len() == 1 => {
                let name = self.file.checked.defs.get(*def).map(|d| d.name.clone()).unwrap_or_default();
                let v = self.expr(&call.args[0].value);
                self.fresh += 1;
                let e = format!("entry{}", self.fresh);
                return format!("{name}.entries.firstOrNull {{ {e} -> {e}.rawValue == {v} }}");
            }
            // `Set(xs)`, `Map(pairs)`, `Set<Int>()`: a collection of the elements, or an empty one.
            Some(bloom_lang::backend::CallRes::Collection(ty)) => {
                let ty = ty.clone();
                return match call.args.first() {
                    None => self.empty_of(&ty, false),
                    Some(a) => {
                        let v = self.expr(&a.value);
                        format!("{}.{}()", wrap_postfix(&v), copy_member(Some(&ty), false))
                    }
                };
            }
            // `xs.reduce(into: r) { acc, x in … }`: the closure changes its first parameter, a
            // `var` here, and gives it back for the next element.
            Some(bloom_lang::backend::CallRes::Method { name: "reduceInto", .. })
                if let ExprKind::Field(object, _) = &call.callee.kind
                    && let [first] = call.args.as_slice()
                    && let Some(c) = call.trailing.as_deref()
                    && c.params.len() == 2 =>
            {
                let list = self.expr(object);
                let initial = self.expr(&first.value);
                let acc = kw(&c.params[0].name.name.replace('$', "p"));
                let x = kw(&c.params[1].name.name.replace('$', "p"));
                let saved = self.shorthand_it;
                self.shorthand_it = false;
                let body = self.block(&c.body, 2, Mode::Unit);
                self.shorthand_it = saved;
                // An accumulator written in place (`counts[word] = n`) is its own mutable copy.
                let start = match self.owned_decl(c.params[0].name.span) {
                    Some(local) => {
                        let ty = self.file.checked.locals[local].ty.clone();
                        format!("{acc}In.{}()", copy_member(Some(&ty), true))
                    }
                    None => format!("{acc}In"),
                };
                return format!(
                    "{}.fold({initial}) {{ {acc}In, {x} ->\n    var {acc} = {start}\n{body}    {acc}\n  }}",
                    wrap_postfix(&list)
                );
            }
            // `.ok(v)`/`.success(v)`, `.err(e)`/`.failure(e)`, `Result.success(v)`: Bloom's Result.
            Some(bloom_lang::backend::CallRes::Ok | bloom_lang::backend::CallRes::Err)
                if call.args.len() == 1 =>
            {
                let case = if matches!(
                    self.file.checked.calls.get(&_e.id),
                    Some(bloom_lang::backend::CallRes::Ok)
                ) {
                    "Ok"
                } else {
                    "Err"
                };
                return format!("BloomResult.{case}({})", self.expr(&call.args[0].value));
            }
            // `Array(repeating: v, count: n)`: `v` evaluated once, `n` copies.
            Some(bloom_lang::backend::CallRes::ArrayRepeating) => {
                let arg = |label: &str| {
                    call.args.iter().find(|a| a.label.as_ref().is_some_and(|l| l.name == label))
                };
                if let (Some(v), Some(n)) = (arg("repeating"), arg("count")) {
                    let (v, n) = (v.value.clone(), n.value.clone());
                    return format!("arrayRepeating({}, {})", self.expr(&v), self.expr(&n));
                }
            }
            _ => {}
        }
        // `Array(0..<n)`, `Array(r)`: a range's elements, a list (core19a's `elements_of`).
        if let ExprKind::Name(n) = &call.callee.kind
            && n == "Array"
            && let [a] = call.args.as_slice()
            && a.label.is_none()
            && matches!(self.ty_of(&a.value), Some(Ty::Range(..)))
        {
            return format!("({}).toList()", self.expr(&a.value));
        }
        match &call.callee.kind {
            // `Cache<String, Int>(table: …)`: the type applied, then constructed.
            ExprKind::TypeApply { name, args: types } => {
                let types: Vec<String> = types.iter().map(|t| self.ty(t)).collect();
                let params = self.decls.structs.get(&name.name).cloned();
                let args = self.args_by(params.as_deref(), call);
                format!("{}<{}>({})", name.name, types.join(", "), args.join(", "))
            }
            // `Paged<String>.Page(items:)`, `Change<Int>.changed(2)`: a nested type of the applied
            // type, or its enum's payload case, constructed with those arguments.
            ExprKind::Field(base, member) if let ExprKind::TypeApply { name, args: types } = &base.kind => {
                let types: Vec<String> = types.iter().map(|t| self.ty(t)).collect();
                // `AsyncStream<Int>.make()`: a static function of the applied type, lowered to
                // `AsyncStream__make`, its type arguments the function's own.
                let lowered = format!("{}$${}", name.name, member.name);
                if self.decls.static_fns.contains(&lowered) {
                    let params = self.decls.lowered_params.get(&lowered).cloned();
                    let args = self.args_by(params.as_deref(), call);
                    return format!("{}<{}>({})", static_name(&lowered), types.join(", "), args.join(", "));
                }
                let (callee, params) = match self.enum_info(&name.name).cloned() {
                    Some(info) if info.has_payload() => {
                        (format!("{}.{}", name.name, info.class(&member.name)), None)
                    }
                    _ => {
                        let nested = format!("{}.{}", name.name, member.name);
                        let params = self.decls.structs.get(&nested).cloned();
                        (nested, params)
                    }
                };
                let args = self.args_by(params.as_deref(), call);
                format!("{callee}<{}>({})", types.join(", "), args.join(", "))
            }
            ExprKind::Name(n) => {
                // `stride(from: 0, through: 9)`: the overload the checker picked by its labels.
                let overload = match self.file.checked.names.get(&call.callee.id) {
                    Some(bloom_lang::backend::NameRes::Local(l))
                        if self.decls.overloaded.contains(n.as_str()) =>
                    {
                        self.file
                            .checked
                            .locals
                            .get(*l)
                            .map(|l| l.name.clone())
                            .filter(|r| r.contains(bloom_lang::backend::OVERLOAD) && !r.contains("$$"))
                            .map(|r| r.replace('$', "_"))
                    }
                    _ => None,
                };
                // `catchUp(from: 1, to: 2)` in a class's own method (Swift's implicit `self`): a method overloaded by its labels, the
                // one the checker picked, by the member name its declaration has (`catchUp_0_from_to`), on the implicit receiver as
                // `self.catchUp(from:to:)` is on `this`.
                if overload.is_none()
                    && let Some(bloom_lang::backend::CallRes::Extension { func, .. }) =
                        self.file.checked.calls.get(&_e.id)
                    && let Some((owner, member)) = func.split_once('$')
                    && member.split_once(bloom_lang::backend::OVERLOAD).is_some_and(|(base, _)| base == n)
                    && self.decls.overloaded_members.contains(&(owner.to_string(), n.clone()))
                {
                    let member = member.replace('$', "_");
                    let params = self.decls.methods.get(&(owner.to_string(), member.clone())).cloned();
                    let mut args = self.args_by(params.as_deref(), call);
                    args.extend(self.witness_args(_e.id));
                    return format!("{member}({})", args.join(", "));
                }
                let n = overload.as_deref().unwrap_or(n.as_str());
                // `Binding(get: v, set: f)`: a value and its setter.
                // `Task { … }` in a handler: launched on the view's scope (outside a view, on the
                // runtime's detached one, fired and forgotten as the TypeScript runtime's).
                if n == "Task"
                    && call.args.is_empty()
                    && let Some(c) = call.trailing.as_deref()
                {
                    // A `return` in it leaves the task's lambda: `return@launch`.
                    let saved = self.return_label.replace("launch".into());
                    self.in_launch += 1;
                    let body = self.block(&c.body, 2, Mode::Unit);
                    self.in_launch -= 1;
                    self.return_label = saved;
                    return format!("{}.launch {{\n{body}  }}", self.task_scope());
                }
                // The stdlib's `VideoPlayer(url:)`: the runtime's media3 player, of the URL's text.
                if n == "VideoPlayer"
                    && !self.decls.declared.contains(n)
                    && let [a] = call.args.as_slice()
                    && a.label.as_ref().is_some_and(|l| l.name == "url")
                {
                    return format!("VideoPlayer({})", self.url_text(&a.value));
                }
                if n == "Binding" {
                    let get = call.args.iter().find(|a| a.label.as_ref().is_some_and(|l| l.name == "get"));
                    let set = call.args.iter().find(|a| a.label.as_ref().is_some_and(|l| l.name == "set"));
                    // The checker's optional selection (`check/call.rs`'s `binding_ctor`, SwiftUI's): a getter that may be `none`
                    // (nothing chosen yet, a `String?`) and a setter of a chosen value (`{ code in onSelect(code) }`, a `String`).
                    // Kotlin would read both lambdas as one `Binding<String?>` and refuse the setter's call: the runtime's
                    // `optionalBinding` is that binding, its setter handed only a value.
                    let optional_get = matches!(
                        self.file.checked.calls.get(&_e.id),
                        Some(bloom_lang::backend::CallRes::Binding { optional_get: true })
                    );
                    let get = get.map(|a| self.expr(&a.value)).unwrap_or_default();
                    let set = set.map(|a| self.expr(&a.value)).unwrap_or_default();
                    if optional_get {
                        return format!("optionalBinding({{ {get} }}, {set})");
                    }
                    return format!("Binding({{ {get} }}, {set})");
                }
                // A name the checker resolved to a lowered static (`Date(timeIntervalSince1970: s)`
                // is `Date$$init$timeIntervalSince1970`).
                let resolved = match self.file.checked.names.get(&call.callee.id) {
                    Some(bloom_lang::backend::NameRes::Local(l)) => {
                        self.file
                            .checked
                            .locals
                            .get(*l)
                            .map(|l| l.name.clone())
                            .filter(|r| r.contains("$$") && r != n)
                            // A class's `init` is its Kotlin constructor (one the runtime gives too,
                            // `VideoPlayer`); a value type's is its factory.
                            .filter(|r| {
                                bloom_lang::backend::demangle(r).is_some_and(|(o, _, _)| {
                                    !self.decls.classes.contains(o)
                                        && !self
                                            .file
                                            .checked
                                            .defs
                                            .iter()
                                            .any(|d| d.name == o && d.class.is_some())
                                })
                            })
                    }
                    _ => None,
                };
                // A default left out before a later argument (`Spec(a: 1) { 2 }` of
                // `init(a:enabled: = true, _ f:)`): each argument by the checker's order, named
                // past the default.
                if let Some(lowered) = &resolved
                    && let Some(bloom_lang::backend::CallRes::Bloom { order, rest }) =
                        self.file.checked.calls.get(&_e.id)
                    && rest.is_empty()
                    && order.iter().skip_while(|o| o.is_some()).any(|o| o.is_some())
                {
                    let (lowered, order) = (lowered.clone(), order.clone());
                    let args = self.ordered_args(&lowered, &order, call);
                    return format!("{}({})", static_name(&lowered), args.join(", "));
                }
                if let Some(lowered) = resolved {
                    let args = self.args_by(
                        None,
                        &Call {
                            args: call.args.iter().map(|a| Arg { label: None, ..a.clone() }).collect(),
                            ..call.clone()
                        },
                    );
                    return format!("{}({})", static_name(&lowered), args.join(", "));
                }
                // `min`, `max`, `abs`, `round`, `floor`, `ceil`: JavaScript's `Math`, which rounds
                // half toward +infinity; an `Int` result is a `Long`.
                if let Some(bloom_lang::backend::CallRes::Math(name)) = self.file.checked.calls.get(&_e.id) {
                    let mut args = self.args_by(None, call);
                    // `max(0, position)` of a `Double`: Kotlin's `maxOf` takes no `Long` beside a `Double`, so an `Int` argument is widened.
                    if matches!(*name, "min" | "max") && matches!(self.ty_of(_e), Some(Ty::Float)) {
                        for (text, arg) in args.iter_mut().zip(&call.args) {
                            if matches!(self.ty_of(&arg.value), Some(Ty::Int)) {
                                *text = format!("({text}).toDouble()");
                            }
                        }
                    }
                    let a = args.join(", ");
                    let int = matches!(self.ty_of(_e), Some(Ty::Int));
                    let text = match *name {
                        "min" => format!("minOf({a})"),
                        "max" => format!("maxOf({a})"),
                        "abs" => format!("kotlin.math.abs({a})"),
                        "round" => format!("kotlin.math.floor(({a}).toDouble() + 0.5)"),
                        other => format!("kotlin.math.{other}(({a}).toDouble())"),
                    };
                    return if int && matches!(*name, "round" | "floor" | "ceil") {
                        format!("{text}.toLong()")
                    } else {
                        text
                    };
                }
                // A lowered static called by name (derived code's `Optional$$decode(…)`).
                if n.contains("$$") {
                    let params = bloom_lang::backend::demangle(n).and_then(|(o, m, _)| {
                        self.decls.methods.get(&(o.to_string(), m.to_string())).cloned()
                    });
                    let mut args = self.args_by(params.as_deref(), call);
                    args.extend(self.witness_args(_e.id));
                    return format!("{}({})", static_name(n), args.join(", "));
                }
                // `Failure()` of a struct with no fields and no generics: its `data object`
                // (`struct_decl`), the one value, named.
                if call.args.is_empty()
                    && call.trailing.is_none()
                    && self.decls.structs.get(n).is_some_and(|p| p.is_empty())
                    && !self.decls.classes.contains(n)
                    && self
                        .file
                        .checked
                        .defs
                        .iter()
                        .any(|d| d.name == *n && d.generics.is_empty() && d.fields().is_empty())
                {
                    return kw(n).to_string();
                }
                let mut args = self.call_args(n, call);
                args.extend(self.witness_args(_e.id));
                // A closure's shorthand parameter called (`starLabel.map { $0(star) }`): read as its name is anywhere else, `it`
                // (or `p0`), never `$0`, which Kotlin reads as no name of the lambda's.
                let shorthand = n
                    .strip_prefix('$')
                    .is_some_and(|d| !d.is_empty() && d.bytes().all(|b| b.is_ascii_digit()));
                let callee = if shorthand && n == "$0" && self.shorthand_it {
                    "it".to_string()
                } else if shorthand {
                    kw(&n.replace('$', "p"))
                } else {
                    kw(n)
                };
                format!("{callee}({})", args.join(", "))
            }
            ExprKind::Field(_, method)
                if let Some(bloom_lang::backend::FieldRes::Static(name)) =
                    self.file.checked.fields.get(&call.callee.id) =>
            {
                let owner =
                    bloom_lang::backend::demangle(name).map(|(o, _, _)| o.to_string()).unwrap_or_default();
                let params = self.decls.methods.get(&(owner, method.name.clone())).cloned();
                let mut args = self.args_by(params.as_deref(), call);
                args.extend(self.witness_args(_e.id));
                format!("{}({})", static_name(name), args.join(", "))
            }
            ExprKind::Field(base, method) => {
                // `PostKind.image(url:aspect:)`: a payload case constructed.
                if let ExprKind::Name(ty) = &base.kind
                    && let Some(info) = self.enum_info(ty).cloned()
                    && info.has_payload()
                {
                    let args = self.args_by(None, call);
                    return format!("{ty}.{}({})", info.class(&method.name), args.join(", "));
                }
                let recv_ty = self.receiver_type(base).unwrap_or_default();
                let recv_ty = recv_ty.trim_end_matches('?').to_string();
                // A method overloaded by its labels: the one the checker picked (`QueryCache$invalidate$0$exactly$refetch`), by the
                // member name its declaration has (`invalidate_0_exactly_refetch`).
                let overload = match self.file.checked.calls.get(&_e.id) {
                    Some(bloom_lang::backend::CallRes::Extension { func, .. })
                        if self
                            .decls
                            .overloaded_members
                            .contains(&(recv_ty.clone(), method.name.clone())) =>
                    {
                        func.split_once('$')
                            .map(|(_, member)| member)
                            .filter(|m| m.contains(bloom_lang::backend::OVERLOAD))
                            .map(|m| m.replace('$', "_"))
                    }
                    _ => None,
                };
                if let Some(member) = overload {
                    let params = self.decls.methods.get(&(recv_ty.clone(), member.clone())).cloned();
                    let b = self.expr(base);
                    let mut args = self.args_by(params.as_deref(), call);
                    args.extend(self.witness_args(_e.id));
                    return format!("{b}.{member}({})", args.join(", "));
                }
                let params = self.decls.methods.get(&(recv_ty.clone(), method.name.clone())).cloned();
                let b = self.expr(base);
                let mut args = self.args_by(params.as_deref(), call);
                args.extend(self.witness_args(_e.id));
                // Swift's `reduce(_ initial:, _ next:)` is Kotlin's `fold`.
                if method.name == "reduce" && call.args.len() + usize::from(call.trailing.is_some()) == 2 {
                    let args = self.args_by(None, call);
                    return format!("{b}.fold({})", args.join(", "));
                }
                if method.name == "enumerated" && call.args.is_empty() {
                    return format!("{b}.enumerated()");
                }
                // The compiler's built-in members where Kotlin's own member of that name means
                // something else (`Long.toFloat()` is a 32-bit `Float`, `List.indexOf` an `Int`).
                if let Some(bloom_lang::backend::CallRes::Method { recv, name }) =
                    self.file.checked.calls.get(&_e.id)
                {
                    use bloom_lang::backend::Recv;
                    let joined = args.join(", ");
                    match (recv, *name) {
                        (Recv::Int, "toFloat") => return format!("{b}.toDouble()"),
                        // `formatted(fractionDigits: 2)`: JS's `toFixed`, never localized.
                        (Recv::Int | Recv::Float, "toFixed") => {
                            let plain = Call {
                                args: call.args.iter().map(|a| Arg { label: None, ..a.clone() }).collect(),
                                ..call.clone()
                            };
                            let d = self.args_by(None, &plain).join(", ");
                            return format!("{b}.bloomToFixed({d})");
                        }
                        (Recv::Str, "toInt") => return format!("{b}.toLongOrNull()"),
                        (Recv::Str, "toFloat") => return format!("{b}.toDoubleOrNull()"),
                        (Recv::List, "indexOf") => return format!("{b}.bloomIndexOf({joined})"),
                        // `contains(where:)` and `allSatisfy`: Kotlin's `any` and `all`.
                        (Recv::List, "any" | "all") => {
                            let plain = Call {
                                args: call.args.iter().map(|a| Arg { label: None, ..a.clone() }).collect(),
                                ..call.clone()
                            };
                            let f = self.args_by(None, &plain).join(", ");
                            return format!("{b}.{name}({f})");
                        }
                        (Recv::List, "find") => return format!("{b}.firstOrNull({joined})"),
                        (Recv::List, "compactMap") => return format!("{b}.mapNotNull({joined})"),
                        (Recv::Option, "map" | "flatMap") => return format!("{b}?.let({joined})"),
                        (Recv::Option, "unwrapOr") => return format!("({b} ?: {joined})"),
                        // core12's natural order (no comparator, over Int, Float, String or
                        // Date): `min`/`max` are `T?`, `sorted` Kotlin's own.
                        (Recv::List, "min" | "max")
                            if self.file.checked.natural_orders.contains(&_e.id)
                                || self.file.checked.orderings.contains_key(&_e.id) =>
                        {
                            return match self.comparator(_e) {
                                Some(c) => format!("{b}.{name}WithOrNull({c})"),
                                None => format!("{b}.{name}OrNull()"),
                            };
                        }
                        // `sorted(by:)`, `min(by:)`, `max(by:)`: Kotlin's through a `Comparator` of the
                        // `areInIncreasingOrder` closure (`bloomComparator`).
                        (Recv::List, "sorted" | "min" | "max")
                            if call.args.len() + usize::from(call.trailing.is_some()) == 1
                                && !self.file.checked.natural_orders.contains(&_e.id)
                                && !self.file.checked.orderings.contains_key(&_e.id) =>
                        {
                            let plain = Call {
                                args: call.args.iter().map(|a| Arg { label: None, ..a.clone() }).collect(),
                                ..call.clone()
                            };
                            let f = self.args_by(None, &plain).join(", ");
                            let member = match *name {
                                "sorted" => "sortedWith",
                                "min" => "minWithOrNull",
                                _ => "maxWithOrNull",
                            };
                            return format!("{b}.{member}(bloomComparator({f}))");
                        }
                        (Recv::List, "sorted")
                            if self.file.checked.natural_orders.contains(&_e.id)
                                || self.file.checked.orderings.contains_key(&_e.id) =>
                        {
                            return match self.comparator(_e) {
                                Some(c) => format!("{b}.sortedWith({c})"),
                                None => format!("{b}.sorted()"),
                            };
                        }
                        _ => {}
                    }
                }
                let name = match (recv_ty.starts_with('['), recv_ty == "String", method.name.as_str()) {
                    (_, true, "lowercased") => "lowercase",
                    (_, true, "uppercased") => "uppercase",
                    (_, true, "replacingOccurrences") => "replacingOccurrences",
                    (_, _, other) => other,
                };
                // `x.squareRoot()` of an extension's computed property (`var squareRoot: Double { … }`): the checker
                // lowers a property and a method alike (`Double$squareRoot(x)`), so the web reads both spellings,
                // and here the property is a Kotlin `val`, read without a call.
                if let Some(bloom_lang::backend::CallRes::Extension { func, .. }) =
                    self.file.checked.calls.get(&_e.id)
                    && call.args.is_empty()
                    && call.trailing.is_none()
                    && let Some((owner, member, false)) = bloom_lang::backend::demangle(func)
                    && self.decls.is_computed(owner, member)
                {
                    return format!("{b}.{}", kw(member));
                }
                let name = match self.file.checked.calls.get(&_e.id) {
                    Some(bloom_lang::backend::CallRes::Extension { func, .. })
                        if func.starts_with("Optional$") =>
                    {
                        format!("Optional_{name}")
                    }
                    _ => kw(name),
                };
                format!("{b}.{name}({})", args.join(", "))
            }
            _ => {
                let callee = self.expr(&call.callee);
                let args = self.args_by(None, call);
                format!("{callee}({})", args.join(", "))
            }
        }
    }
}

/// A binary operation in Kotlin. Swift's bit operators are Long's infix functions, which bind
/// looser than arithmetic in Kotlin, so each is parenthesized (Bloom's tree already holds Swift's
/// precedence). A shift by a literal count in 0..<64 is Kotlin's `shl`/`shr`; any other count goes
/// through the runtime's smart shift (`bloomShl`/`bloomShr`, Swift's rule). The wrapping operators
/// are Long's own, which wrap.
///
/// `int`: an `Int` operation, whose `+`, `-` and `*` trap on overflow as Swift's do (the spec's
/// programming error, docs/bloom-ir.mdx): `Math.addExact` and its kin, JIT intrinsics that throw
/// `ArithmeticException`, a trap no `catch` sees (`bloomUncatchable`). `&+`, `&-` and `&*` wrap.
/// `place op= value` as Kotlin's `place = place op value`. The value is one operand, as it is in
/// Swift, where `op=` binds loosest: `paid += a ?? b` is `paid = paid + (a ?: b)`, never Kotlin's
/// `(paid + a) ?: b`, and `x -= a - b` is `x = x - (a - b)`, never `x - a - b`. A string
/// literal is one already (`s + "!"`), whatever its text holds.
fn compound(op: AssignOp, place: String, value: String, source: &Expr, int: bool) -> String {
    let value = match source.kind {
        ExprKind::Str { .. } => value,
        _ => wrap_postfix(&value),
    };
    match op.binary() {
        Some(bin) => binary(bin, place, value, literal_int(source), int),
        None => format!("{place} {} {value}", op.text().trim_end_matches('=')),
    }
}

fn binary(op: BinaryOp, a: String, b: String, count: Option<i64>, int: bool) -> String {
    let infix = |f: &str| format!("({a} {f} {b})");
    match op {
        BinaryOp::Add if int => format!("Math.addExact({a}, {b})"),
        BinaryOp::Sub if int => format!("Math.subtractExact({a}, {b})"),
        BinaryOp::Mul if int => format!("Math.multiplyExact({a}, {b})"),
        BinaryOp::Default => format!("{a} ?: {b}"),
        // Swift's closed range `a...b` is Kotlin's `a..b` (`..<` is the same in both).
        BinaryOp::Closed => format!("{a}..{b}"),
        BinaryOp::BitAnd => infix("and"),
        BinaryOp::BitOr => infix("or"),
        BinaryOp::BitXor => infix("xor"),
        BinaryOp::Shl if count.is_some_and(|n| (0..64).contains(&n)) => format!("({a} shl {b}.toInt())"),
        BinaryOp::Shr if count.is_some_and(|n| (0..64).contains(&n)) => format!("({a} shr {b}.toInt())"),
        BinaryOp::Shl => format!("bloomShl({a}, {b})"),
        BinaryOp::Shr => format!("bloomShr({a}, {b})"),
        BinaryOp::WrapAdd => format!("{a} + {b}"),
        BinaryOp::WrapSub => format!("{a} - {b}"),
        BinaryOp::WrapMul => format!("{a} * {b}"),
        other => format!("{a} {} {b}", other.text()),
    }
}

/// Whether `e` reads through an optional chain (`a?.b`, `a?.b.c`): a member read on it is one too.
/// `body` as `name.member` or `name.member(…)` with nothing after it: the `member…` part. `None`
/// when `name` is read again, or the member is followed by more (`name.count().toLong()`), which a
/// plain `?.` would apply to a nullable.
fn single_member<'b>(body: &'b str, name: &str) -> Option<&'b str> {
    let rest = body.strip_prefix(name)?.strip_prefix('.')?;
    let ident = rest.find(|c: char| !(c.is_ascii_alphanumeric() || c == '_')).unwrap_or(rest.len());
    if ident == 0 {
        return None;
    }
    let tail = &rest[ident..];
    if !tail.is_empty() {
        // One argument list, closed at the very end (string literals skipped).
        let mut depth = 0i32;
        let mut quoted = false;
        let mut escaped = false;
        for (i, c) in tail.char_indices() {
            if quoted {
                match c {
                    _ if escaped => escaped = false,
                    '\\' => escaped = true,
                    '"' => quoted = false,
                    _ => {}
                }
                continue;
            }
            match c {
                '"' => quoted = true,
                '(' => depth += 1,
                ')' => {
                    depth -= 1;
                    if depth == 0 && i + 1 != tail.len() {
                        return None;
                    }
                }
                _ if depth == 0 => return None,
                _ => {}
            }
        }
        if depth != 0 || !tail.starts_with('(') {
            return None;
        }
    }
    let bound = |text: &str| {
        text.match_indices(name).any(|(at, _)| {
            let before = text[..at].chars().next_back();
            let after = text[at + name.len()..].chars().next();
            let word = |c: Option<char>| c.is_some_and(|c| c.is_ascii_alphanumeric() || c == '_');
            !word(before) && !word(after)
        })
    };
    (!bound(rest)).then_some(rest)
}

/// A `textShadow` token's CSS (`0 1px 3px rgb(0 0 0 / 0.8)`: x, y and blur in points, then the
/// colour) as the runtime's `TextShadowSpec(argb, x, y, radius)`.
fn text_shadow_spec(css: &str) -> Option<String> {
    let (lengths, colour) = css.split_once("rgb(")?;
    let n: Vec<f64> = lengths
        .split_whitespace()
        .map(|t| t.trim_end_matches("px").parse::<f64>())
        .collect::<Result<_, _>>()
        .ok()?;
    let [x, y, radius] = n.as_slice() else { return None };
    let inner = colour.trim_end_matches(')');
    let (rgb, alpha) = inner.split_once('/').unwrap_or((inner, "1"));
    let c: Vec<u8> = rgb.split_whitespace().map(|t| t.parse::<u8>()).collect::<Result<_, _>>().ok()?;
    let [r, g, b] = c.as_slice() else { return None };
    let a = (alpha.trim().parse::<f64>().ok()? * 255.0).round() as u8;
    Some(format!("TextShadowSpec(0x{a:02X}{r:02X}{g:02X}{b:02X}, {x:?}f, {y:?}f, {radius:?}f)"))
}

fn in_optional_chain(e: &Expr) -> bool {
    match &e.kind {
        ExprKind::OptField(..) => true,
        ExprKind::Field(base, _) => in_optional_chain(base),
        _ => false,
    }
}

/// An opacity token's fraction (`spec.scales.opacity`: `"55"` is 0.55, `half` 0.5).
fn opacity_fraction(token: &str) -> Option<f64> {
    match token {
        "transparent" => Some(0.0),
        "half" => Some(0.5),
        "opaque" => Some(1.0),
        n => n.parse::<f64>().ok().map(|p| p / 100.0),
    }
}

/// An integer literal's value (a shift's count, when it is one).
fn literal_int(e: &Expr) -> Option<i64> {
    match &e.kind {
        ExprKind::Int(n) => Some(*n),
        ExprKind::Paren(inner) => literal_int(inner),
        _ => None,
    }
}

/// A field's name as a Kotlin identifier: a keyword or a name that is not one (`aria-label`, a
/// quoted record key) in backticks.
/// A `defineTokens` token's Kotlin name: an identifier as itself, any other name (`"48%"`, `"13"`,
/// `"1.5"`) `_` and its characters, a `%` as `pct` (`_48pct`, `_13`, `_1_5`), so the JVM and dex
/// take it.
fn token_ident(name: &str) -> String {
    let plain = name.chars().next().is_some_and(|c| c.is_ascii_alphabetic() || c == '_')
        && name.chars().all(|c| c.is_ascii_alphanumeric() || c == '_');
    if plain {
        return kw(name);
    }
    let mut out = String::from("_");
    for c in name.chars() {
        match c {
            '%' => out.push_str("pct"),
            c if c.is_ascii_alphanumeric() => out.push(c),
            _ => out.push('_'),
        }
    }
    out
}

/// `"48%"`: 0.48, a percentage's fraction.
fn percent_fraction(text: &str) -> Option<f64> {
    let number: f64 = text.strip_suffix('%')?.parse().ok()?;
    (number.is_finite() && number >= 0.0).then_some(number / 100.0)
}

fn ident(name: &str) -> String {
    let plain = name.chars().next().is_some_and(|c| c.is_ascii_alphabetic() || c == '_')
        && name.chars().all(|c| c.is_ascii_alphanumeric() || c == '_');
    if plain { kw(name) } else { format!("`{name}`") }
}

/// The labels of `params` that are not their names (`saving add: Bool`): Kotlin's parameter takes the label, so in the body a
/// field of that name is `this.saving` (`shadowing_labels`), in every kind of function that rebinds its labels ([`Emitter::rebinds`]).
fn shadowing_labels(params: &[Param], func: bool) -> HashSet<String> {
    params.iter().filter_map(|p| crate::param_info(p, func).label.filter(|l| *l != p.name.name)).collect()
}

/// A Kotlin list, map or set type as its mutable form (`List<Long>` is `MutableList<Long>`).
fn mutable_ty(ty: &str) -> String {
    if let Some(rest) = ty.strip_prefix("List<") {
        format!("MutableList<{rest}")
    } else if let Some(rest) = ty.strip_prefix("Map<") {
        format!("MutableMap<{rest}")
    } else if let Some(rest) = ty.strip_prefix("Set<") {
        format!("MutableSet<{rest}")
    } else {
        ty.to_string()
    }
}

/// Whether `ty` is a dictionary keyed by `Double`: Swift's key, where `-0.0` is `0.0` and each `NaN`
/// a key of its own no lookup finds, which Kotlin's `Map` (by `Double.equals`) is not, so it is the
/// runtime's `DoubleKeyMap` (as the TypeScript backend's is its `KeyedMap`).
fn double_keyed(ty: Option<&Ty>) -> bool {
    matches!(ty, Some(Ty::Dict(k, _) | Ty::JsMap(k, _)) if matches!(k.as_ref(), Ty::Float))
}

/// The member that copies a collection of `ty` (into fresh mutable storage when `mutable`).
fn copy_member(ty: Option<&Ty>, mutable: bool) -> &'static str {
    if double_keyed(ty) {
        return "toDoubleKeyMap";
    }
    let kind = Coll::of(ty);
    if mutable { kind.mutable_copy() } else { kind.copy() }
}

/// The kind of a collection value, as Kotlin stores and copies it: an array is a `List`, every
/// dictionary (`[String: V]`, a TS `Map`, a `[K: V]` of a `Hashable` key) a `Map`, a `Set` a `Set`.
#[derive(Clone, Copy, PartialEq, Eq)]
enum Coll {
    List,
    Map,
    Set,
}

impl Coll {
    fn of(ty: Option<&Ty>) -> Coll {
        match ty {
            Some(Ty::Map(_) | Ty::JsMap(..) | Ty::Dict(..)) => Coll::Map,
            Some(Ty::Set(_)) => Coll::Set,
            _ => Coll::List,
        }
    }

    /// The member that copies a value of this kind (`toList`, `toMap`, `toSet`).
    fn copy(self) -> &'static str {
        match self {
            Coll::List => "toList",
            Coll::Map => "toMap",
            Coll::Set => "toSet",
        }
    }

    /// The member that copies it into fresh mutable storage.
    fn mutable_copy(self) -> &'static str {
        match self {
            Coll::List => "toMutableList",
            Coll::Map => "toMutableMap",
            Coll::Set => "toMutableSet",
        }
    }
}

/// `text` where a postfix member follows it (`.toList()`): parenthesized unless it is a path,
/// a call or already parenthesized.
/// An argument or list element that compares with `<` or `>` at its top level, in parentheses:
/// Kotlin reads `f(i < n, i > 0)` as `i` given the type arguments `<n, i>`.
/// An operand of Kotlin's infix `to` (`k to v`): one of a looser operator (`a ?? ""` is `a ?: ""`, a comparison, `&&`) in
/// parentheses, which `to` would otherwise take only the first part of. (A ternary is written in its own.)
/// `text` parenthesised when an operator looser than an infix call (`to`) is in it: `?:`, a comparison, the logic, a cast.
fn loose_text(text: &str) -> String {
    const LOOSE: &[&str] =
        &[" ?: ", " && ", " || ", " == ", " != ", " < ", " > ", " <= ", " >= ", " as ", " is ", " in "];
    if LOOSE.iter().any(|op| text.contains(op)) { format!("({text})") } else { text.to_string() }
}

fn infix_operand(e: &Expr, text: String) -> String {
    let loose = matches!(&e.kind, ExprKind::Binary(op, ..) if !matches!(
        op,
        BinaryOp::Mul | BinaryOp::Div | BinaryOp::Rem | BinaryOp::Add | BinaryOp::Sub | BinaryOp::HalfOpen | BinaryOp::Closed
    ));
    if loose { format!("({text})") } else { text }
}

fn comparison_apart(e: &Expr, text: String) -> String {
    fn bare(e: &Expr) -> bool {
        match &e.kind {
            ExprKind::Binary(BinaryOp::Lt | BinaryOp::Gt | BinaryOp::Le | BinaryOp::Ge, ..) => true,
            ExprKind::Binary(_, a, b) => bare(a) || bare(b),
            ExprKind::Unary(_, inner) => bare(inner),
            _ => false,
        }
    }
    if bare(e) { format!("({text})") } else { text }
}

/// A name or a path of fields (`last`, `self.row.last`): read twice, it is read the same.
fn is_path(e: &Expr) -> bool {
    match &e.kind {
        ExprKind::Name(_) => true,
        ExprKind::Field(base, _) => is_path(base),
        _ => false,
    }
}

fn wrap_postfix(text: &str) -> String {
    let simple = (text.chars().all(|c| c.is_alphanumeric() || c == '_' || c == '.') && !text.contains(".."))
        || (text.ends_with(')') && balanced_call(text))
        || (text.ends_with(']') && !text.contains(' '));
    if simple { text.to_string() } else { format!("({text})") }
}

/// Whether `text` is one postfix chain ending in a call (`a.b(c).d(e)`), with no operator at
/// its top level.
fn balanced_call(text: &str) -> bool {
    let mut depth = 0i32;
    let mut in_str = false;
    let mut prev = ' ';
    for c in text.chars() {
        if in_str {
            if c == '"' && prev != '\\' {
                in_str = false;
            }
        } else {
            match c {
                '"' => in_str = true,
                '(' | '[' | '{' => depth += 1,
                ')' | ']' | '}' => depth -= 1,
                ' ' | '?' | ':' | '+' | '-' | '*' | '/' | '%' | '<' | '>' | '=' | '!' | '&' | '|'
                    if depth == 0 =>
                {
                    return false;
                }
                // `a..b`: a range, whose member binds tighter than its operator.
                '.' if depth == 0 && prev == '.' => return false,
                _ => {}
            }
        }
        prev = c;
    }
    depth == 0
}

fn lower_first(s: &str) -> String {
    let mut c = s.chars();
    c.next().map(|f| f.to_lowercase().collect::<String>() + c.as_str()).unwrap_or_default()
}

/// A type's name without its arguments: `Paged<String>.Step` is `Paged.Step`.
fn strip_type_args(ty: &str) -> String {
    let mut out = String::new();
    let mut depth = 0;
    for c in ty.chars() {
        match c {
            '<' => depth += 1,
            '>' => depth -= 1,
            c if depth == 0 => out.push(c),
            _ => {}
        }
    }
    out
}

/// Whether `text` uses the identifier `name` (not as part of a longer one).
/// Whether `block` names `field` as a member (`session.stopLifecycle`).
/// Copy-on-write as the Kotlin backend holds it (`bloom_lang::cow`): an owned class field is
/// mutable storage, which every access must see as such. A field the class also names bare
/// (`entries[id] = v` for `self.entries[id] = v`) is not one the analysis follows, so it keeps its
/// copies.
fn kotlin_copy_on_write(file: &File, checked: &bloom_lang::backend::CheckResult) -> bloom_lang::backend::Cow {
    let mut cow = bloom_lang::backend::copy_on_write(file, checked);
    if !cow.fields.is_empty() {
        let mut bare: HashSet<&str> = HashSet::new();
        bloom_lang::analysis::walk_file(file, &mut |node| {
            if let bloom_lang::analysis::Node::Expr(e) = node
                && let ExprKind::Name(n) = &e.kind
                && !checked.names.contains_key(&e.id)
            {
                bare.insert(n.as_str());
            }
        });
        cow.fields.retain(|(_, name)| !bare.contains(name.as_str()));
    }
    cow
}

fn mentions_ident(block: &Block, field: &str) -> bool {
    let mut found = false;
    for stmt in &block.stmts {
        bloom_lang::analysis::walk_stmt(stmt, &mut |node| {
            if let bloom_lang::analysis::Node::Expr(e) = node
                && let ExprKind::Field(_, member) = &e.kind
                && member.name == field
            {
                found = true;
            }
        });
    }
    found
}

/// Whether `body` calls a hook by name (`useModelQuery(…)`).
fn calls_hook(body: &Block) -> bool {
    let mut found = false;
    for stmt in &body.stmts {
        bloom_lang::analysis::walk_stmt(stmt, &mut |node| {
            if let bloom_lang::analysis::Node::Expr(e) = node
                && let ExprKind::Call(c) = &e.kind
                && let ExprKind::Name(n) = &c.callee.kind
            {
                found |= bloom_lang::backend::is_hook_name(n);
            }
        });
    }
    found
}

/// Whether the file calls Bloom's `toast` (`toast(m, type:)`, `toast.error(m)`).
fn calls_toast(file: &File) -> bool {
    let mut found = false;
    bloom_lang::analysis::walk_file(file, &mut |node| {
        if let bloom_lang::analysis::Node::Expr(e) = node
            && let ExprKind::Call(c) = &e.kind
        {
            let callee = match &c.callee.kind {
                ExprKind::Field(object, _) => object,
                _ => &c.callee,
            };
            found |= matches!(&callee.kind, ExprKind::Name(n) if n == "toast");
        }
    });
    found
}

fn mentions(text: &str, name: &str) -> bool {
    let ident = |c: char| c.is_alphanumeric() || c == '_';
    text.match_indices(name).any(|(at, _)| {
        let before = text[..at].chars().next_back();
        let after = text[at + name.len()..].chars().next();
        !before.is_some_and(ident) && !after.is_some_and(ident)
    })
}

fn is_void(t: &TypeExpr) -> bool {
    match &t.kind {
        TypeKind::Named { name, .. } => matches!(name.name.as_str(), "Void" | "Unit"),
        TypeKind::Tuple(items, _) => items.is_empty(),
        _ => false,
    }
}

/// The derived coder of a written type, as a Kotlin function value: its decoder
/// (`(JSONValue, String) -> T`) or its encoder (`(T) -> JSONValue`), as `codable.rs` composes
/// them (`[Post]` is `Array__decoder(::Post__decode)`).
fn coder(t: &TypeExpr, decode: bool) -> Option<String> {
    let (member, list) = if decode { ("decode", "decoder") } else { ("encode", "encoder") };
    Some(match &t.kind {
        TypeKind::Named { name, args, .. } if args.is_empty() => {
            let owner = match name.name.as_str() {
                "Float" => "Double",
                other => other,
            };
            format!("::{owner}__{member}")
        }
        TypeKind::List(e) => format!("Array__{list}({})", coder(e, decode)?),
        TypeKind::Optional(e) => format!("Optional__{list}({})", coder(e, decode)?),
        TypeKind::Map(k, v) if matches!(&k.kind, TypeKind::Named { name, .. } if name.name == "String") => {
            format!("Dictionary__{list}({})", coder(v, decode)?)
        }
        _ => return None,
    })
}

/// A declaration's Kotlin name: a lowered static's (`Post$$decode`) is `Post__decode`.
fn decl_name(name: &str) -> String {
    if name.contains('$') { static_name(name) } else { kw(name) }
}

/// `fun …` of a static member of a generic type, with the type's parameters first.
fn with_type_params(text: String, generics: &[String]) -> String {
    if generics.is_empty() {
        return text;
    }
    let list = generics.join(", ");
    match text.find("fun <") {
        Some(at) if text[..at].lines().count() <= 1 => text.replacen("fun <", &format!("fun <{list}, "), 1),
        _ => text.replacen("fun ", &format!("fun <{list}> "), 1),
    }
}

/// The call a modifier chain starts from (`TopToolbar(…)` of `TopToolbar(…).toolbar(…)`).
fn root_call(e: &Expr) -> Option<&Expr> {
    let ExprKind::Call(call) = &e.kind else { return None };
    match &call.callee.kind {
        ExprKind::Field(inner, _) if matches!(inner.kind, ExprKind::Call(_)) => root_call(inner),
        _ => Some(e),
    }
}

/// A standard library static that is Kotlin's own constant (`Double.nan` is `Double.NaN`).
fn kotlin_static(lowered: &str) -> Option<&'static str> {
    match lowered {
        "Double$$nan" => Some("Double.NaN"),
        "Double$$infinity" => Some("Double.POSITIVE_INFINITY"),
        _ => None,
    }
}

/// A built-in type's Kotlin receiver for its extensions, and the type parameters it brings
/// (`extension Array` is `List<Element>`, generic over `Element`).
fn builtin_receiver(ty: &str) -> (String, &'static [&'static str]) {
    match ty {
        "String" => ("String".into(), &[]),
        "Int" => ("Long".into(), &[]),
        "Double" | "Float" => ("Double".into(), &[]),
        "Bool" => ("Boolean".into(), &[]),
        "Array" => ("List<Element>".into(), &["Element"]),
        "Set" => ("Set<Element>".into(), &["Element"]),
        // Swift's `ClosedRange<Bound>` and `Range<Bound>`: Kotlin's `ClosedRange` and `OpenEndRange`
        // (an `Int` range, a `LongRange`, is both).
        "ClosedRange" => ("ClosedRange<Bound>".into(), &["Bound : Comparable<Bound>"]),
        "Range" => ("OpenEndRange<Bound>".into(), &["Bound : Comparable<Bound>"]),
        "Dictionary" => ("Map<String, Value>".into(), &["Value"]),
        "Optional" => ("Wrapped?".into(), &["Wrapped"]),
        "Result" => ("BloomResult<Success, Failure>".into(), &["Success", "Failure"]),
        "Error" => ("Throwable".into(), &[]),
        other => (other.to_string(), &[]),
    }
}

/// The member a value is called by (Swift's `callAsFunction`).
const CALL_AS_FUNCTION: &str = "callAsFunction";

/// A checker witness name (`$w_T_Codable`) as a Kotlin identifier.
fn witness_name(name: &str) -> String {
    name.replace('$', "_")
}

/// The runtime's class for one of the spec's token sets, by the set's name.
/// The package of `TokenTypes.kt`'s classes, always written in full: a token type's name is often an app's or BloomUI's
/// own type too (`SidebarSize`, `ShellPresentation`), which a wildcard import would make ambiguous.
pub const TOKENS_PACKAGE: &str = "so.oxy.bloom.tokens";

/// The Kotlin class a token set's constants are read from (`SheetSizing.fullScreen`): the runtime's own, or the generated
/// class's full name.
fn token_set_class(set: &str) -> String {
    let class = runtime_token_class(set);
    if is_generated_class(set, &class) { format!("{TOKENS_PACKAGE}.{class}") } else { class }
}

/// Whether the set's class (`runtime_token_class`) is `TokenTypes.kt`'s: the runtime has none, and it holds itself (not a `Dp` or
/// a `TextStyle`).
fn is_generated_class(set: &str, class: &str) -> bool {
    held_type(class, set).is_none() && !crate::android::runtime_declares(class)
}

/// What a runtime token object's constants are, where they are not the class itself.
fn held_type(class: &str, set: &str) -> Option<&'static str> {
    Some(match class {
        "Space" | "Corner" | "BorderWidth" => "androidx.compose.ui.unit.Dp",
        "Font" => "androidx.compose.ui.text.TextStyle",
        "Weight" => "androidx.compose.ui.text.font.FontWeight",
        "Leading" => "androidx.compose.ui.unit.TextUnit",
        "Colors" if set == "colorRole" => "ColorRole",
        "Colors" => "androidx.compose.ui.graphics.Color",
        // An avatar's size as a value is its diameter (`AvatarSize.lg.dp`).
        "AvatarSize" => "androidx.compose.ui.unit.Dp",
        "Scale" | "Tracking" => "Double",
        // A motion token is the runtime's timing (`Motion.fade` is an `Animation`).
        "Motion" => "Animation",
        // A frame's length is a `Dp`, a `LengthFraction` or `LengthFit`, which share no type but `Any`.
        "Length" => "Any",
        _ => return None,
    })
}

fn runtime_token_class(set: &str) -> String {
    match set {
        "color" | "colorRole" | "foreground" => "Colors".into(),
        // A table's widths are the space scale's rungs (or points, which are no token).
        "space" | "spacing" | "padding" | "margin" | "tableWidth" => "Space".into(),
        "font" | "textStyle" => "Font".into(),
        // A corner's radius is the corner scale's rung.
        "corner" | "radius" | "cornerRadius" => "Corner".into(),
        "tone" => "Tone".into(),
        "controlSize" | "size" => "ControlSize".into(),
        "weight" | "fontWeight" => "Weight".into(),
        // `.textAlign`'s tokens are the runtime's `TextAlignment`.
        "textAlign" => "TextAlignment".into(),
        // A ZStack's `.alignment("bottom")`, written as a string: the runtime's `Align`, as `.alignment(.bottom)` is.
        "overlayAlignment" => "Align".into(),
        // The set's Bloom type (`duration` is `DurationToken`, the standard library holding `Duration`).
        other => bloom_lang::backend::token_type_name(other),
    }
}

/// A length's token: `Length`'s own (`full`, `auto`), else the space scale's (`.frame(minHeight:
/// "44")`, `.frame(width: .lg)`), which the TypeScript checker takes for a length too.
fn length_or_space(class: &'static str, token: &str) -> &'static str {
    if class == "Length" && !matches!(token, "full" | "auto" | "fit") { "Space" } else { class }
}

/// A number as Kotlin writes it in a `Dp` or a `Double` (`50` is `50.0`).
fn kotlin_number(n: f64) -> String {
    if n.fract() == 0.0 { format!("{n:.1}") } else { n.to_string() }
}

/// An app colour's text (`defineTokens({ color })`, tokens.ts's `isAppColorValue`) as a Compose
/// `Color`: `#rgb`, `#rrggbb`, `#rrggbbaa`, `rgb(r, g, b)`, `rgba(r, g, b, a)`, or a CSS name.
fn app_color(text: &str) -> Option<String> {
    let t = text.trim();
    if let Some(hex) = t.strip_prefix('#') {
        let full: String = match hex.len() {
            3 | 4 => hex.chars().flat_map(|c| [c, c]).collect(),
            6 | 8 => hex.to_string(),
            _ => return None,
        };
        if !full.chars().all(|c| c.is_ascii_hexdigit()) {
            return None;
        }
        let (rgb, alpha) = full.split_at(6);
        let alpha = if alpha.is_empty() { "FF" } else { alpha };
        return Some(format!(
            "androidx.compose.ui.graphics.Color(0x{}{})",
            alpha.to_uppercase(),
            rgb.to_uppercase()
        ));
    }
    let inner = t.strip_prefix("rgba(").or_else(|| t.strip_prefix("rgb(")).and_then(|r| r.strip_suffix(')'));
    if let Some(inner) = inner {
        let parts: Vec<f64> =
            inner.split(',').map(|p| p.trim().parse::<f64>()).collect::<Result<_, _>>().ok()?;
        let (r, g, b, a) = match parts.as_slice() {
            [r, g, b] => (*r, *g, *b, 1.0),
            [r, g, b, a] => (*r, *g, *b, *a),
            _ => return None,
        };
        // Compose's `Color(red, green, blue, alpha)` of 0–255 ints: the alpha a fraction of that.
        return Some(format!(
            "androidx.compose.ui.graphics.Color({}, {}, {}, {})",
            r.round() as i64,
            g.round() as i64,
            b.round() as i64,
            (a.clamp(0.0, 1.0) * 255.0).round() as i64
        ));
    }
    match t {
        "white" => Some("androidx.compose.ui.graphics.Color.White".into()),
        "black" => Some("androidx.compose.ui.graphics.Color.Black".into()),
        "transparent" => Some("androidx.compose.ui.graphics.Color.Transparent".into()),
        _ => None,
    }
}

/// Each call of `head` in `m` (`.bloomBackground(`, `.bloomRing(`) drawn in a corner's shape: `, corner = radius`
/// (and its `rounds`, `, cornerSide = side`) before its closing parenthesis.
fn round_calls(m: &str, head: &str, radius: &str, rounds: &str) -> String {
    let mut out = String::new();
    let mut rest = m;
    while let Some(i) = rest.find(head) {
        let start = i + head.len();
        out.push_str(&rest[..start]);
        let mut depth = 1;
        let mut end = None;
        for (j, ch) in rest[start..].char_indices() {
            match ch {
                '(' => depth += 1,
                ')' => {
                    depth -= 1;
                    if depth == 0 {
                        end = Some(start + j);
                        break;
                    }
                }
                _ => {}
            }
        }
        let Some(end) = end else {
            out.push_str(&rest[start..]);
            return out;
        };
        out.push_str(&rest[start..end]);
        out.push_str(&format!(", corner = {radius}{rounds})"));
        rest = &rest[end + 1..];
    }
    out.push_str(rest);
    out
}

fn is_edge(name: &str) -> bool {
    matches!(name, "all" | "horizontal" | "vertical" | "top" | "bottom" | "leading" | "trailing")
}

/// A `.bloomCorner(…)`'s arguments as its radius and its side, split at the top-level comma: a radius that is a call
/// (`cornerOf(minOf(radius, 18.0))`) keeps its own commas.
fn corner_parts(corner: &str) -> (String, Option<String>) {
    match top_level_args(corner).as_slice() {
        [radius, side] => (radius.clone(), Some(side.clone())),
        _ => (corner.to_string(), None),
    }
}

/// The arguments of a call, split at its top-level commas (`(if (a) x else y), side(a, b)` is two).
fn top_level_args(args: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut depth = 0i32;
    let mut current = String::new();
    for ch in args.chars() {
        match ch {
            '(' | '[' | '{' => depth += 1,
            ')' | ']' | '}' => depth -= 1,
            ',' if depth == 0 => {
                out.push(current.trim().to_string());
                current.clear();
                continue;
            }
            _ => {}
        }
        current.push(ch);
    }
    if !current.trim().is_empty() {
        out.push(current.trim().to_string());
    }
    out
}

/// A view's `.corner`s in Bloom's order (`.bloomCorner(radius)`, `.bloomCorner(radius, side)`), when it has more than one, made one
/// `.bloomCorner(CornerRadii(…).with(…))` in the first one's place: each sets the corners its side names, a later one over an earlier
/// one. True when it merged.
fn merge_corners(layout: &mut Vec<String>) -> bool {
    let at: Vec<usize> = layout
        .iter()
        .enumerate()
        .filter(|(_, m)| m.starts_with(".bloomCorner(") && m.ends_with(')'))
        .map(|(i, _)| i)
        .collect();
    if at.len() < 2 {
        return false;
    }
    // Square where no `.corner` reaches yet. A Dp written out: an app's file imports no `dp` extension.
    let mut corners = String::from("CornerRadii(androidx.compose.ui.unit.Dp(0f))");
    for &i in &at {
        let call = &layout[i];
        let args = top_level_args(&call[".bloomCorner(".len()..call.len() - 1]);
        corners = match args.as_slice() {
            [radius] => format!("CornerRadii({radius})"),
            [radius, side] => format!("{corners}.with({radius}, {side})"),
            _ => corners,
        };
    }
    layout[at[0]] = format!(".bloomCorner({corners})");
    for &i in at[1..].iter().rev() {
        layout.remove(i);
    }
    true
}

/// `identifier` → `Identifier` (a JVM accessor's name).
fn capitalize(name: &str) -> String {
    let mut c = name.chars();
    c.next().map(|f| f.to_uppercase().collect::<String>() + c.as_str()).unwrap_or_default()
}

/// A branch of an `if` expression that is a lambda (`{ go("/a") }`), in parentheses: a bare `{ … }`
/// after `if (c)` is the branch's block, whose value is its last expression, not the function.
/// Whether a spread element gives several runs (`InlineMarkdown(…)`, a `ProfileHoverCard`'s text, in any branch of a condition).
/// Whether every view `e` can be is a `Text` (`a ? Text(x) : Text(x).weight(.semibold)`): a text's run each.
fn only_texts(e: &Expr) -> bool {
    match &e.kind {
        ExprKind::Paren(inner) => only_texts(inner),
        ExprKind::Ternary(_, a, b) => only_texts(a) && only_texts(b),
        _ => unwind(e).is_some_and(|c| c.name == "Text"),
    }
}

fn spreads_runs(e: &Expr) -> bool {
    match &e.kind {
        ExprKind::Paren(inner) => spreads_runs(inner),
        ExprKind::Ternary(_, a, b) => spreads_runs(a) || spreads_runs(b),
        ExprKind::Call(call) if matches!(&call.callee.kind, ExprKind::Name(n) if n == "ProfileHoverCard") => {
            true
        }
        _ => unwind(e).is_some_and(|c| c.name == "InlineMarkdown"),
    }
}

/// A chord written as text (`"Shift+Enter"`, `"Mod+K"`, `"Ctrl+Shift++"`): its modifiers and its key, the last part (a `+` itself
/// when the text ends in `++`); none for a single key (`"k"`, `"+"`).
fn chord_parts(text: &str) -> Option<(Vec<String>, String)> {
    let text = text.trim();
    if text.len() < 2 || !text.contains('+') {
        return None;
    }
    let (mods, last) = if let Some(head) = text.strip_suffix("++") {
        (head, "+".to_string())
    } else {
        let at = text.rfind('+')?;
        (&text[..at], text[at + 1..].to_string())
    };
    if last.is_empty() || mods.is_empty() {
        return None;
    }
    Some((mods.split('+').map(|m| m.trim().to_string()).collect(), last.trim().to_string()))
}

/// The shortcut's flag a chord's modifier is (the DOM's `chord.ts` names): `Mod` is `.command`, which is Ctrl or Meta on Android.
fn chord_flag(modifier: &str) -> Option<&'static str> {
    Some(match modifier.to_lowercase().as_str() {
        "mod" | "cmd" | "command" | "meta" => "command",
        "ctrl" | "control" => "control",
        "alt" | "option" | "opt" => "option",
        "shift" => "shift",
        _ => return None,
    })
}

/// The transition token and the `.id` of a `for` body that is one view going `.transition(.reveal)` as an item of its list: what
/// `BloomItems` (`ItemPresence.kt`) draws it with. None for any other body.
fn item_transition(stmts: &[Stmt]) -> Option<(&str, &Expr)> {
    let [stmt] = stmts else { return None };
    let StmtKind::Expr(e) = &stmt.kind else { return None };
    let chain = unwind(e)?;
    let transition = chain.mods.iter().find(|(n, _)| *n == "transition").and_then(|(_, c)| {
        match &c.args.first()?.value.kind {
            ExprKind::ImplicitMember(m) if m.name == "reveal" => Some(m.name.as_str()),
            _ => None,
        }
    })?;
    let id =
        chain.mods.iter().find(|(n, _)| *n == "id").and_then(|(_, c)| c.args.first()).map(|a| &a.value)?;
    Some((transition, id))
}

fn lambda_value(text: String) -> String {
    if text.starts_with('{') { format!("({text})") } else { text }
}

/// `Text("or")` with no modifiers: its one text, which a node draws as its own label.
fn plain_text(e: &Expr) -> Option<&Expr> {
    match &e.kind {
        ExprKind::Call(call)
            if matches!(&call.callee.kind, ExprKind::Name(n) if n == "Text")
                && call.trailing.is_none()
                && call.args.len() == 1
                && call.args[0].label.is_none()
                && !call.args[0].spread
                && matches!(&call.args[0].value.kind, ExprKind::Str { .. }) =>
        {
            Some(&call.args[0].value)
        }
        _ => None,
    }
}

/// A token's Kotlin name: `2xl` is not an identifier (`_2xl`), nor is `caption-1` (`caption1`).
/// A token's Kotlin name, as `scripts/native-theme-kotlin.ts` names it: `caption-1` is
/// `caption1`, `large-title` `largeTitle`, `2xl` `_2xl`, `12.5` `_12_5`.
/// The Kotlin type of a value of the token set `set` (`let v: SheetSizing`, `@State var size: ControlSize`, a parameter): what
/// the runtime's token object holds where the set is one (`Space.md` is a `Dp`, `Font.body` a `TextStyle`), else the set's
/// class: the runtime's own (`ControlSize`, `SheetMaterial`) or the one `TokenTypes.kt` declares for it
/// ([`token_types_source`]). Every token type is a Kotlin type, so a value of one compiles wherever the language takes it.
pub fn token_value_type(set: &str) -> String {
    let class = runtime_token_class(set);
    held_type(&class, set).map(str::to_string).unwrap_or_else(|| token_set_class(set))
}

/// Whether `TokenTypes.kt` declares the class of the token set `set` (the runtime has none of its own).
pub fn generated_token_set(set: &str) -> bool {
    is_generated_class(set, &runtime_token_class(set))
}

/// `TokenTypes.kt` (package [`TOKENS_PACKAGE`], its classes always named in full), written into each Android project beside the
/// runtime: a Kotlin type for each token set the runtime has no class
/// for, a value class of the token's spec string (`SheetSizing.fullScreen` is `SheetSizing("full-screen")`, read as
/// `.token`), each token a member by the name Bloom writes it (`.fullScreen`).
pub fn token_types_source() -> String {
    let mut out = String::from(
        "// Generated by bloom_native::kotlin::token_types_source from the language spec's token sets. Do not edit.\n\
         @file:Suppress(\"unused\", \"ObjectPropertyName\")\n\npackage so.oxy.bloom.tokens\n",
    );
    let mut written = std::collections::BTreeSet::new();
    let mut sets: Vec<&(&str, &[&str])> = bloom_language_compiler::spec::TOKEN_SETS.iter().collect();
    sets.sort_by_key(|(set, _)| *set);
    for (set, tokens) in sets {
        let class = runtime_token_class(set);
        if !generated_token_set(set) || !written.insert(class.clone()) {
            continue;
        }
        out.push_str(&format!(
            "\n/** A value of the token set `{set}` (`let v: {class}`): the token's spec string. */\n@JvmInline\nvalue class {class}(val token: String) {{\n  companion object {{\n"
        ));
        let mut members = std::collections::BTreeSet::new();
        for token in tokens.iter() {
            let swift: Vec<&str> = bloom_lang::backend::swift_names(set)
                .filter(|n| bloom_lang::backend::swift_token(set, n) == Some(token))
                .collect();
            for name in swift {
                let member = token_name(name);
                if members.insert(member.clone()) {
                    out.push_str(&format!("    val {member} = {class}({token:?})\n"));
                }
            }
        }
        out.push_str("  }\n}\n");
    }
    out
}

fn token_name(name: &str) -> String {
    let mut flat = String::new();
    let mut upper = false;
    for c in name.chars() {
        match c {
            '-' => upper = !flat.is_empty(),
            '.' => flat.push('_'),
            c if upper => {
                flat.extend(c.to_uppercase());
                upper = false;
            }
            c => flat.push(c),
        }
    }
    let name = flat;
    match name.chars().next() {
        Some(c) if c.is_ascii_digit() => format!("_{name}"),
        _ => kw(&name),
    }
}

/// `(c ? A : B).m1(x).m2(y)` as `c ? A.m1(x).m2(y) : B.m1(x).m2(y)`: a modifier chain on a conditional
/// view belongs to whichever view is drawn (a branch that draws nothing, `none`, has none).
fn ternary_chain(e: &Expr) -> Option<Expr> {
    let mut mods: Vec<(&Call, &Expr)> = Vec::new();
    let mut at = e;
    while let ExprKind::Call(call) = &at.kind
        && let ExprKind::Field(object, _) = &call.callee.kind
    {
        mods.push((call, at));
        at = object;
    }
    if mods.is_empty() {
        return None;
    }
    let mut inner = at;
    while let ExprKind::Paren(next) = &inner.kind {
        inner = next;
    }
    let ExprKind::Ternary(cond, then, otherwise) = &inner.kind else { return None };
    let apply = |branch: &Expr| {
        if matches!(branch.kind, ExprKind::None) {
            return branch.clone();
        }
        let mut current = branch.clone();
        for (call, written) in mods.iter().rev() {
            let ExprKind::Field(_, name) = &call.callee.kind else { continue };
            let mut next = (*call).clone();
            next.callee = Box::new(Expr {
                id: call.callee.id,
                span: call.callee.span,
                kind: ExprKind::Field(Box::new(current), name.clone()),
            });
            current = Expr { id: written.id, span: written.span, kind: ExprKind::Call(next) };
        }
        current
    };
    Some(Expr {
        id: inner.id,
        span: inner.span,
        kind: ExprKind::Ternary(cond.clone(), Box::new(apply(then)), Box::new(apply(otherwise))),
    })
}

fn pad(indent: usize) -> String {
    "  ".repeat(indent)
}

#[allow(dead_code)]
fn names(set: &BTreeSet<String>) -> String {
    set.iter().cloned().collect::<Vec<_>>().join(", ")
}

/// Whether an item is declared `@MainActor`.
fn is_main_actor(item: &Item) -> bool {
    item.modifiers.attrs.iter().any(|a| a.name.name == "MainActor")
}

/// A `Routable` case's path segment: its name in kebab-case (`trendGraph` is `trend-graph`), as
/// the router's table spells it (bloomc's `navigation::segment`, `routing.ts`'s `routeSegment`).
fn route_segment(name: &str) -> String {
    let mut out = String::new();
    for c in name.chars() {
        if c.is_ascii_uppercase() {
            if !out.is_empty() {
                out.push('-');
            }
            out.push(c.to_ascii_lowercase());
        } else {
            out.push(c);
        }
    }
    out
}

/// The words of a video's controls (`.labels({ … })` on a `Video`): the runtime's `VideoLabels`, as the DOM's and SwiftUI's.
const VIDEO_LABEL_KEYS: &[&str] = &[
    "play",
    "pause",
    "seek",
    "mute",
    "unmute",
    "volume",
    "fullscreen",
    "exitFullscreen",
    "pictureInPicture",
    "exitPictureInPicture",
    "playbackSpeed",
    "skipBack",
    "skipForward",
    "unavailable",
    "retry",
    "settings",
    "captions",
    "captionsOff",
    "chapters",
    "autoplay",
    "cast",
    "upNext",
    "cancel",
    "replay",
    "playNext",
    "quality",
    "qualityAuto",
    "loop",
    "sleepTimer",
    "sleepTimerOff",
    "endOfVideo",
    "previous",
    "next",
    "audio",
];

/// Whether the type `ty` is one the checker left unsolved (an inference variable, or unknown): Kotlin's `Any?` for it.
fn unsolved(ty: &Ty) -> bool {
    matches!(ty, Ty::Var(_) | Ty::Unknown)
}
