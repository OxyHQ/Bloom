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
mod package_dependencies;
mod sheet;
pub mod swift;
mod view_chain;
pub mod widgets;

/// `text` with each whole identifier `name` replaced by `with`.
pub(crate) fn replace_ident(text: &str, name: &str, with: &str) -> String {
    let ident = |c: char| c.is_alphanumeric() || c == '_';
    let mut out = String::new();
    let mut rest = text;
    while let Some(at) = rest.find(name) {
        let before = rest[..at].chars().next_back().or_else(|| out.chars().next_back());
        let after = rest[at + name.len()..].chars().next();
        out.push_str(&rest[..at]);
        if !before.is_some_and(ident) && !after.is_some_and(ident) {
            out.push_str(with);
        } else {
            out.push_str(name);
        }
        rest = &rest[at + name.len()..];
    }
    out.push_str(rest);
    out
}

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
    /// The module's directory (its target's): a file below it in a subdirectory is named by its
    /// path from here (`(tabs)/index.bloom`), so two files' Kotlin never share a name.
    pub dir: Option<PathBuf>,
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
    /// `Package.bloom`'s `app: App(…)`: what an Android project says about the app (its name
    /// under the icon, its version, its launcher icon).
    pub app: bloom_lang::package::AppSettings,
    /// The package's directory, which `app`'s files are relative to.
    pub root: PathBuf,
    /// The TV bundle (`bloom build android --tv`, docs/tv.mdx): its `.tv.bloom` files first, a TV launcher's manifest and the TV host.
    pub tv: bool,
}

impl Program {
    /// Resolve file-local declarations the same way for both native backends.
    fn declarations_for(&self, module: &Module, file: &SourceFile) -> Option<Decls> {
        let own: Vec<&Path> = module.files.iter().map(|f| f.path.as_path()).collect();
        let imported: Vec<&Path> = self
            .modules
            .iter()
            .filter(|m| !m.std && file.ast.imports.iter().any(|i| i.source == m.name))
            .flat_map(|m| m.files.iter().map(|f| f.path.as_path()))
            .collect();
        self.decls.seen_by(&own, &imported)
    }

    /// The native bundles share one file list. Only checked expressions from
    /// this package can opt a movie in from the web's public directory.
    pub(crate) fn bundled_resources(&self) -> Vec<PathBuf> {
        // The app's own and its packages' (`build_pictures`: a package's photos, which every app that draws its view packs).
        let mut resources = bloom_lang::modules::build_pictures(&self.root, &self.app.resources);
        // A literal "/film.mp4" can be shared with the web's public/ directory. Only pack
        // direct files named by checked app expressions. Ignore URLs, comments, and interpolations.
        let public = self.root.join("public");
        if public.is_dir() && !public.is_symlink() {
            let mut videos = BTreeSet::new();
            for file in self.modules.iter().flat_map(|m| &m.files) {
                if !file.path.starts_with(&self.root) || !file.source.contains(".mp4") {
                    continue;
                }
                for span in file.types.keys() {
                    let Some(name) = file
                        .source
                        .get(span.start as usize..span.end as usize)
                        .and_then(|s| s.strip_prefix('"'))
                        .and_then(|s| s.strip_suffix('"'))
                        .and_then(|s| s.strip_prefix('/'))
                    else {
                        continue;
                    };
                    if !name.ends_with(".mp4") || name.contains(['/', '\\', '"']) {
                        continue;
                    }
                    let path = public.join(name);
                    if !path.is_symlink()
                        && path.is_file()
                        && !resources.iter().any(|r| r.file_name() == path.file_name())
                    {
                        videos.insert(path);
                    }
                }
            }
            resources.extend(videos);
        }
        resources
    }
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
    /// Its type is a function's (or an optional one): what a trailing closure can fill.
    pub closure: bool,
}

/// Whether `ty` is `View`, or an optional one (`View?`).
fn is_view_type(ty: &TypeExpr) -> bool {
    match &ty.kind {
        TypeKind::Named { name, args, .. } => name.name == "View" && args.is_empty(),
        TypeKind::Optional(inner) => is_view_type(inner),
        _ => false,
    }
}

/// Whether `ty` is a function type, or an optional one (`(() -> Void)?`).
fn is_closure_type(ty: &TypeExpr) -> bool {
    match &ty.kind {
        TypeKind::Fn { .. } => true,
        TypeKind::Optional(inner) => is_closure_type(inner),
        _ => false,
    }
}

/// An enum's cases and their payloads' field names.
#[derive(Debug, Clone, Default)]
pub struct EnumInfo {
    pub cases: Vec<(String, Vec<String>)>,
    /// The names its own declaration writes as types or calls (`Message` in `case message(Message)`, a member's `-> Message?`):
    /// a case class of one of them takes a `_` ([`EnumInfo::class`]).
    pub names: BTreeSet<String>,
}

impl EnumInfo {
    /// The case's class nested in the enum's `sealed interface` ([`case_class`]).
    pub fn class(&self, case: &str) -> String {
        case_class(case, &self.names)
    }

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
    /// The parameters of every file's lowered static functions (`QuerySpec$$init$key$…`).
    pub lowered_params: BTreeMap<String, Vec<ParamInfo>>,
    pub enums: BTreeMap<String, EnumInfo>,
    /// Every declaration of an enum name two modules both declare with different cases (oxy's `LinkFormResult` in
    /// OxyAccountCenter and Orbit's in CatalogKit): `enums` holds only the last, so a lookup picks the one the file's
    /// checker resolved the name to (`Kotlin::enum_info`).
    pub shared_enums: BTreeMap<String, Vec<EnumInfo>>,
    pub funcs: BTreeMap<String, Vec<ParamInfo>>,
    /// Free functions overloaded by their labels (Swift's, `stride(from:to:)` beside
    /// `stride(from:through:)`): each is declared and called by its overload's Kotlin name
    /// ([`overload_kotlin`]), its parameters in `funcs` under that name.
    pub overloaded: BTreeSet<String>,
    /// `(type, method)`: an extension's or a type's methods. An instance method overloaded by its labels is also here under its
    /// Kotlin name (`invalidate_0_exactly_refetch`, `overloaded_members`).
    pub methods: BTreeMap<(String, String), Vec<ParamInfo>>,
    /// `(type, method)` of a type's instance methods that share a name and differ by their labels (`invalidate(_:refetch:)` and
    /// `invalidate(exactly:refetch:)`): Kotlin overloads by types only, so each is a member named by its labels.
    pub overloaded_members: BTreeSet<(String, String)>,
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
    /// Inline protocols by declaring file for nominal names shared across modules.
    /// These include empty lists: an unadorned struct must not inherit another's `Identifiable`.
    nominal_protocols: BTreeMap<String, Vec<(PathBuf, Vec<String>)>>,
    /// The file that declares each view (`struct Search: View`): whose module a file must see to call it.
    pub views_in: BTreeMap<String, PathBuf>,
    /// The struct names two modules both declare (Mention's `ProfileLink` and OxyCore's): a call names each argument.
    pub shared_struct_names: BTreeSet<String>,
    /// The views two files of the program declare (Mention's `Cards` and `widgets` each have a `FeedCard`).
    pub shared_view_names: BTreeSet<String>,
    /// Each view's props by the file that declares it, and each struct's fields by its file: where two modules declare one name
    /// (an app's `AccountSettings` beside OxyServices' own), a file's call takes the declaration it sees ([`Decls::seen_by`]).
    pub view_decls: BTreeMap<String, Vec<(PathBuf, Vec<ParamInfo>)>>,
    pub struct_decls: BTreeMap<String, Vec<(PathBuf, Vec<ParamInfo>)>>,
    /// The views and structs a file declares without `public` (`internal` or `private`): no other module sees them, so another
    /// module's call of the same name never takes their parameters ([`Decls::seen_by`]).
    pub unexported: BTreeSet<(String, PathBuf)>,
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
    /// The views whose body's root grows (`var body: some View { VStack { … }.grow() }`, React
    /// Native's root `flex: 1`). Compose's weight belongs to the caller's stack scope, which the
    /// view's own function does not have, so a call in a row or column passes it in.
    pub grows: BTreeSet<String>,
    /// The views whose body is one icon (`var body: some View { Icon(.phone).size(.lg) }`), or one such view: a button
    /// holding one is an icon-only button, as if it held the `Icon` itself.
    pub icon_views: BTreeSet<String>,
    /// The app's root views: `App`, and the view each one's body is (`App` is `RootLayout()`, whose body is `MentionRoot(…)`), as the
    /// web's page is the view that is all there is of the app (`theme.ts`). A colour scope on one of their roots is the app's own: the
    /// system bars take its scheme, and a screen's colour claims it.
    pub app_roots: BTreeSet<String>,
    /// Each view's root: the node or view its body is (`Icon`), read before `icon_views` is closed over views of views.
    view_roots: BTreeMap<String, String>,
    /// `typealias PQ = P & Q` (a protocol composition, which declares no type): its protocols.
    pub compositions: BTreeMap<String, Vec<TypeExpr>>,
    /// Protocols' direct parents, resolved into `protocols` once every file is read.
    pub inherits: BTreeMap<String, Vec<String>>,
    /// The classes (reference types: their fields are written in place).
    pub classes: BTreeSet<String>,
    /// Each class's `init` parameters, for its constructions (`Mutation(failure:) { … }`: the trailing closure is `perform`'s).
    pub class_inits: BTreeMap<String, Vec<ParamInfo>>,
    /// The app's environment keys (`let session = EnvironmentKey(…)`), each to the Kotlin package
    /// of the module that declares it (a view of another module reads it from there).
    pub env_keys: BTreeMap<String, String>,
    /// Every static member, by its lowered name (`Post$$decode`, `String$$self`): a static
    /// function is a top-level Kotlin function `Post__decode`, a static `let` a top-level `val`.
    pub static_fns: BTreeSet<String>,
    pub static_lets: BTreeSet<String>,
    /// Static computed properties, lowered `T$$get$m` (Kotlin's `val T__m`).
    pub static_getters: BTreeSet<String>,
    /// The app's token tables (`let sizes = defineTokens(…)`), in any file of the program.
    pub token_tables: BTreeSet<String>,
    /// Each token table's scales (`color`, `space`…), by its name: what an alias of it re-exports.
    pub token_scales: BTreeMap<String, Vec<String>>,
    /// `public let liveRoomTokens = liveTokens`: a token table re-exported under another name, by the alias, its table's name.
    pub token_aliases: BTreeMap<String, String>,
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
    ParamInfo {
        label,
        name: p.name.name.clone(),
        has_default: p.default.is_some(),
        closure: is_closure_type(&p.ty),
    }
}

impl Decls {
    /// The table as one file sees it: each view and struct name two files declare (as views, as structs, or as a view in one
    /// module and a struct in another) is the declaration of the file's own module when it has one, else the one public
    /// declaration of a module it imports, and is then no longer shared for that file; another module's `internal` or `private`
    /// one is never seen. A name the file reaches in no way, or in two imported modules, stays shared (each argument named).
    /// `own` holds the paths of the file's module, `imported` those of the modules it imports. None when nothing changes.
    pub fn seen_by(&self, own: &[&Path], imported: &[&Path]) -> Option<Decls> {
        /// What a name is in a file that sees it: a view's props or a struct's fields.
        enum Seen<'a> {
            View(&'a Vec<ParamInfo>),
            Struct(&'a Vec<ParamInfo>),
        }
        // The names two files declare: as views, as structs, or as a view in one module and a struct in another (Gemies' data
        // `NotificationRow` beside NotificationCenter's internal row view).
        let names: BTreeSet<&String> = self
            .shared_view_names
            .iter()
            .chain(&self.shared_struct_names)
            .chain(self.view_decls.keys().filter(|n| self.struct_decls.contains_key(*n)))
            .collect();
        let mut chosen = Vec::new();
        for name in names {
            let all: Vec<(&PathBuf, Seen)> = self
                .view_decls
                .get(name)
                .into_iter()
                .flatten()
                .map(|(p, params)| (p, Seen::View(params)))
                .chain(
                    self.struct_decls
                        .get(name)
                        .into_iter()
                        .flatten()
                        .map(|(p, params)| (p, Seen::Struct(params))),
                )
                .collect();
            // Its own module's declaration first, whatever its visibility; else the one public declaration of a module it imports.
            // Another module's `internal` or `private` one is never seen.
            let seen = match all.iter().position(|(p, _)| own.contains(&p.as_path())) {
                Some(at) => Some(at),
                None => {
                    let mut public = all.iter().enumerate().filter(|(_, (p, _))| {
                        imported.contains(&p.as_path())
                            && !self.unexported.contains(&(name.clone(), (*p).clone()))
                    });
                    match (public.next(), public.next()) {
                        (Some((at, _)), None) => Some(at),
                        _ => None,
                    }
                }
            };
            if let Some(at) = seen {
                let (path, decl) = all.into_iter().nth(at).expect("seen");
                chosen.push((name.clone(), path, decl));
            }
        }
        // The name can also cross kinds (an enum in one module, a struct in
        // another). Scope its interfaces and overrides with the same lookup.
        let mut scoped = None;
        for (name, declarations) in &self.nominal_protocols {
            let Some((path, protocols)) = declarations.iter().find(|(path, _)| own.contains(&path.as_path()))
            else {
                continue;
            };
            let d = scoped.get_or_insert_with(|| self.clone());
            d.declared_in.insert(name.clone(), path.clone());
            d.conforms.insert(name.clone(), protocols.clone());
            for (file, body) in self.extensions.get(name).into_iter().flatten() {
                if own.contains(&file.as_path()) {
                    d.conformances(name, &body.conformances);
                }
            }
        }
        if chosen.is_empty() {
            return scoped;
        }
        let mut d = scoped.unwrap_or_else(|| self.clone());
        for (name, path, decl) in chosen {
            d.shared_view_names.remove(&name);
            d.shared_struct_names.remove(&name);
            match decl {
                Seen::View(params) => {
                    // Another module's struct of the same name is not this file's.
                    d.structs.remove(&name);
                    d.views_in.insert(name.clone(), path.clone());
                    d.views.insert(name, params.clone());
                }
                Seen::Struct(params) => {
                    d.views.remove(&name);
                    d.views_in.remove(&name);
                    d.structs.insert(name, params.clone());
                }
            }
        }
        Some(d)
    }

    /// Whether `ty` is declared in the file at `path` (its extensions there go in its class).
    pub fn declared_here(&self, ty: &str, path: &Path) -> bool {
        self.declared_in.get(ty).is_some_and(|p| p == path)
    }

    fn collect(&mut self, file: &Ast, path: &Path) {
        // Nested types are declared under their qualified names (`Locale.HourCycle`).
        let nested = nested_items(&file.items);
        let all: Vec<&Item> = file.items.iter().chain(nested.iter()).collect();
        for item in all.iter().copied() {
            if let ItemKind::View(v) = &item.kind
                && self
                    .views_in
                    .insert(v.name.name.clone(), path.to_path_buf())
                    .is_some_and(|other| other != path)
            {
                self.shared_view_names.insert(v.name.name.clone());
            }
        }
        for item in all.iter().copied() {
            match &item.kind {
                ItemKind::Struct(s) => {
                    if !matches!(item.visibility, Visibility::Public | Visibility::PubDefault) {
                        self.unexported.insert((s.name.name.clone(), path.to_path_buf()));
                    }
                    let fields: Vec<ParamInfo> = s
                        .fields
                        .iter()
                        .map(|f| ParamInfo {
                            label: Some(f.name.name.clone()),
                            name: f.name.name.clone(),
                            has_default: f.default.is_some(),
                            closure: is_closure_type(&f.ty),
                        })
                        .collect();
                    if self.structs.contains_key(&s.name.name) {
                        self.shared_struct_names.insert(s.name.name.clone());
                    }
                    self.struct_decls
                        .entry(s.name.name.clone())
                        .or_default()
                        .push((path.to_path_buf(), fields.clone()));
                    self.structs.insert(s.name.name.clone(), fields);
                    let written = s.surface.as_ref().map_or(&[][..], |s| s.conformances.as_slice());
                    self.declare_type(path, &s.name.name, written);
                    if let Some(surface) = &s.surface {
                        self.members(&s.name.name, surface);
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
                    let names = enum_names(item, &all);
                    let info = EnumInfo { cases, names };
                    if let Some(earlier) = self.enums.get(&e.name.name)
                        && earlier.cases != info.cases
                    {
                        let all = self.shared_enums.entry(e.name.name.clone()).or_default();
                        if all.is_empty() {
                            all.push(earlier.clone());
                        }
                        all.push(info.clone());
                    }
                    self.enums.insert(e.name.name.clone(), info);
                    self.declare_type(path, &e.name.name, &e.conformances);
                }
                ItemKind::Class(c) => {
                    self.declare_type(path, &c.name.name, &c.body.conformances);
                    self.classes.insert(c.name.name.clone());
                    if let Some(init) = c.body.members.iter().find_map(|m| match &m.kind {
                        TypeMemberKind::Func(f) if f.name.name == "init" => Some(f),
                        _ => None,
                    }) {
                        let params = init.params.iter().map(|p| param_info(p, init.func)).collect();
                        self.class_inits.insert(c.name.name.clone(), params);
                    }
                    self.members(&c.name.name, &c.body);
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
                        if matches!(&call.callee.kind, ExprKind::Name(n) if n == "defineTokens")) =>
                {
                    self.token_tables.insert(c.name.name.clone());
                    if let ExprKind::Call(call) = &c.value.kind {
                        let mut scales: Vec<String> = Vec::new();
                        for arg in &call.args {
                            if let Some(label) = &arg.label {
                                scales.push(label.name.clone());
                            } else if let ExprKind::Record(entries) = &arg.value.kind {
                                for entry in entries {
                                    if let RecordEntry::Field { key, .. } = entry {
                                        scales.push(key.name.clone());
                                    }
                                }
                            }
                        }
                        self.token_scales.insert(c.name.name.clone(), scales);
                    }
                }
                ItemKind::Const(c)
                    if matches!(&c.value.kind, ExprKind::Call(call)
                        if matches!(&call.callee.kind, ExprKind::Name(n) if n == "EnvironmentKey")) =>
                {
                    // Its package is the module's, set once the file is read (`load`).
                    self.env_keys.entry(c.name.name.clone()).or_default();
                }
                ItemKind::View(v) => {
                    if !matches!(item.visibility, Visibility::Public | Visibility::PubDefault) {
                        self.unexported.insert((v.name.name.clone(), path.to_path_buf()));
                    }
                    // A `View` prop is a composable lambda in Kotlin: a trailing closure fills it as it fills a function's.
                    let props = v
                        .params
                        .iter()
                        .flatten()
                        .map(|p| ParamInfo {
                            closure: is_closure_type(&p.ty) || is_view_type(&p.ty),
                            ..param_info(p, false)
                        })
                        .collect::<Vec<_>>();
                    self.view_decls
                        .entry(v.name.name.clone())
                        .or_default()
                        .push((path.to_path_buf(), props.clone()));
                    self.views.insert(v.name.name.clone(), props);
                    if root_grows(&v.body) {
                        self.grows.insert(v.name.name.clone());
                    }
                    if let Some(root) = root_name(&v.body) {
                        self.view_roots.insert(v.name.name.clone(), root);
                    }
                }
                ItemKind::Const(c)
                    if !c.mutable
                        && let ExprKind::Name(target) = &c.value.kind =>
                {
                    self.view_aliases.insert(c.name.name.clone(), target.clone());
                    // `public let liveRoomTokens = liveTokens`: or another name for a token table (resolved once every file is read).
                    self.token_aliases.insert(c.name.name.clone(), target.clone());
                }
                ItemKind::Extension(x) => {
                    self.members(&x.name.name, &x.body);
                    self.conformances(&x.name.name, &x.body.conformances);
                    // A constrained extension (`extension Paged where T: PageOfItems`) is no part of the type's class: its members
                    // are Kotlin extensions of their own (`constrained_extension`).
                    if x.constraints.is_empty() {
                        self.extensions
                            .entry(x.name.name.clone())
                            .or_default()
                            .push((path.to_path_buf(), x.body.clone()));
                    }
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
                    // Its parameters, for a call in another file (`QuerySpec(key:, staleTime:) { … }`
                    // of the standard library's `init`), which reads them by the checker's order.
                    self.lowered_params.insert(
                        f.name.name.clone(),
                        f.params
                            .iter()
                            .filter(|p| p.name.name != "self")
                            .map(|p| param_info(p, true))
                            .collect(),
                    );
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

    fn declare_type(&mut self, path: &Path, ty: &str, protocols: &[TypeExpr]) {
        self.declared.insert(ty.to_string());
        self.declared_in.insert(ty.to_string(), path.to_path_buf());
        self.nominal_protocols
            .entry(ty.to_string())
            .or_default()
            .push((path.to_path_buf(), protocols.iter().filter_map(type_name).collect()));
        self.conformances(ty, protocols);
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
        self.nominal_protocols.retain(|_, decls| decls.len() > 1);
        // A view alias is one whose constant names a view; its calls take the view's props.
        let views = &self.views;
        self.view_aliases.retain(|_, target| views.contains_key(target));
        for (alias, target) in &self.view_aliases {
            if let Some(props) = self.views.get(target).cloned() {
                self.views.insert(alias.clone(), props);
            }
        }
        // A view that is one icon, or one view that is: followed to a fixed point (a view of a view of an `Icon`).
        let roots = std::mem::take(&mut self.view_roots);
        // The app's root views, from `App` down each one's body (`app_roots`).
        let mut root = Some("App");
        while let Some(view) =
            root.filter(|v| self.views.contains_key(*v) && self.app_roots.insert(v.to_string()))
        {
            root = roots.get(view).map(String::as_str);
        }
        for _ in 0..roots.len() {
            let before = self.icon_views.len();
            for (view, root) in &roots {
                if root == "Icon" && !roots.contains_key("Icon") || self.icon_views.contains(root) {
                    self.icon_views.insert(view.clone());
                }
            }
            if self.icon_views.len() == before {
                break;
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

    /// Whether `member` of `ty` is an extension's computed property (`var squareRoot: Double { … }`): the program's, or the
    /// standard library's (the language's `extension Double` in `Math.bloom`, which the runtime's Kotlin answers with a `val`).
    pub fn is_computed(&self, ty: &str, member: &str) -> bool {
        static STD: std::sync::LazyLock<BTreeSet<(String, String)>> = std::sync::LazyLock::new(|| {
            let mut out = BTreeSet::new();
            for (name, text) in bloom_lang::stdlib::SOURCES.iter().filter(|(n, _)| n.ends_with(".bloom")) {
                let (ast, _, _) = bloom_lang::parse(text, name);
                for item in &ast.items {
                    let ItemKind::Extension(x) = &item.kind else { continue };
                    for m in &x.body.members {
                        if let TypeMemberKind::Computed { name, .. } = &m.kind
                            && !m.modifiers.is_static
                        {
                            out.insert((x.name.name.clone(), name.name.clone()));
                        }
                    }
                }
            }
            out
        });
        let key = (ty.to_string(), member.to_string());
        self.computed.contains_key(&key) || STD.contains(&key)
    }

    /// Whether `member` of `ty` implements a requirement of one of its protocols.
    pub fn is_requirement(&self, ty: &str, member: &str) -> bool {
        self.conforms.get(ty).into_iter().flatten().any(|p| {
            self.protocols.get(p).is_some_and(|r| r.iter().any(|n| n == member))
                || (p == "Identifiable" && member == "id")
        })
    }

    fn members(&mut self, ty: &str, body: &TypeBody) {
        let instance = |m: &&TypeMember| {
            !m.modifiers.is_static && matches!(&m.kind, TypeMemberKind::Func(f) if f.name.name != "init")
        };
        for m in body.members.iter().filter(instance) {
            let TypeMemberKind::Func(f) = &m.kind else { continue };
            if body
                .members
                .iter()
                .filter(instance)
                .filter(|o| Self::member_func_name(o) == Some(&f.name.name))
                .count()
                > 1
            {
                self.overloaded_members.insert((ty.to_string(), f.name.name.clone()));
                let params = f.params.iter().map(|p| param_info(p, f.func)).collect();
                self.methods.insert((ty.to_string(), overload_kotlin(&f.name.name, &fn_labels(f))), params);
            }
        }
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

    fn member_func_name(m: &TypeMember) -> Option<&String> {
        match &m.kind {
            TypeMemberKind::Func(f) => Some(&f.name.name),
            _ => None,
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

/// A library reference written in the app. The checker also synthesizes
/// imports for candidate members such as `.shared`. Those don't request the
/// module's permissions or background modes. Keep named overloads (`$0`).
fn imported_std(import: &Import) -> Option<&str> {
    if let ImportKind::Named(names) = &import.kind
        && !names.iter().any(|n| {
            let name = n.name.name.as_str();
            !name.split_once("$0").map_or(name, |(base, _)| base).contains('$')
        })
    {
        return None;
    }
    let path = Path::new(&import.source);
    if path.extension()? != "bloom" || !path.parent()?.ends_with(".bloom/std/Bloom") {
        return None;
    }
    path.file_stem()?.to_str()
}

/// The standard library modules a module's Bloom code calls into: `JSON`'s coders read `URL`s
/// and `Date`s (`Time`), and log an `@unknownCase` enum's unknown values (`Logger`). `--std JSON`
/// brings them.
const STD_DEPENDS: &[(&str, &[&str])] = &[
    ("HTTP", &["JSON"]),
    // The account in front (`AccountScope`): its stores, its key-value stores, its views and the cancellation a scoped request throws.
    ("AccountScope", &["Core", "Storage", "Concurrency", "HTTP"]),
    ("AccountViews", &["AccountScope"]),
    ("WebSocket", &["Concurrency", "Time"]),
    // FileWriter.appendText encodes UTF-8 bytes with SecureRandom's base64Encoded.
    ("Documents", &["URL", "SecureRandom"]),
    ("Media", &["Documents", "URL"]),
    ("Camera", &["URL", "Documents"]),
    // RecordedAudio.release discards its local file through PickedDocument.
    ("Audio", &["Documents", "Permissions"]),
    ("AudioStream", &["Concurrency", "Permissions"]),
    ("LiveAudio", &["Concurrency", "Permissions"]),
    ("PeerMedia", &["Concurrency", "Permissions"]),
    ("GroupMedia", &["PeerMedia"]),
    ("Geolocation", &["Permissions"]),
    ("Map", &["Geography"]),
    ("DeviceContacts", &["Permissions"]),
    ("DeviceCalendar", &["Permissions", "Time"]),
    ("ImageManipulator", &["URL"]),
    // BlurHash's BMP `data:` URL is `SecureRandom`'s `base64Encoded`.
    ("BlurHash", &["URL", "SecureRandom"]),
    ("MediaRender", &["URL"]),
    ("AvatarFlight", &["Core"]),
    ("FileDrop", &["Documents", "URL"]),
    ("ActivityHeatmap", &["Core"]),
    ("JSON", &["Core", "URL", "Time", "Logger"]),
    ("URL", &["Core"]),
    ("Time", &["Core", "Localization"]),
    ("Localization", &["Core"]),
    ("Validation", &["JSON", "Core", "Localization", "Regex", "URL"]),
    ("SecureRandom", &["Core"]),
    ("ImageSource", &["SecureRandom"]),
    ("SecretVault", &["Core"]),
    ("IsolatedKey", &["Core"]),
    ("InstalledApps", &["Core"]),
    ("Notifications", &["Core"]),
    ("CallNotification", &["Time"]),
    ("Haptics", &["Core", "Storage"]),
    ("Device", &["Core"]),
    ("QRCode", &["Core"]),
    ("Appearance", &["Core", "Storage"]),
    ("AppLifecycle", &["Core"]),
    ("AudioSession", &["Core"]),
    ("ScreensaverSettings", &["Core"]),
    ("Browser", &["Core", "JSON", "URL", "Concurrency"]),
    ("WebContent", &["Core", "JSON", "URL"]),
    // A proxied image's address is `SecureRandom`'s `base64Encoded`.
    ("HTML", &["Core", "JSON", "URL", "SecureRandom"]),
    ("RichText", &["Core", "JSON", "URL", "HTML"]),
    ("BigInt", &["Core", "JSON"]),
    ("SocketIO", &["Core", "JSON", "WebSocket", "HTTP", "URL", "Concurrency", "Time", "AppLifecycle"]),
    ("Live", &["Core", "JSON", "Concurrency", "Time"]),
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
    load_modules_for_target(dir, std, only, Target::KotlinCompose)
}

/// Load under the compile conditions of the requested emitter. The Kotlin entry point keeps
/// its original module selection contract. Swift derives island entries from the manifest.
pub fn load_modules_for_target(
    dir: &Path,
    std: &[&str],
    only: Option<&[String]>,
    target: Target,
) -> Result<Program, Vec<Problem>> {
    load_program(dir, std, only, target, false)
}

/// [`load_modules_for_target`] for the app's TV bundle (`tv`, Android only): of a file's platform alternatives, `X.tv.bloom` first.
pub fn load_program(
    dir: &Path,
    std: &[&str],
    only: Option<&[String]>,
    target: Target,
    tv: bool,
) -> Result<Program, Vec<Problem>> {
    load_program_for_build(dir, std, only, target, BuildConditions { tv, ..Default::default() })
}

/// Compile-time choices independent of the source backend. Tools which do not
/// request a particular build retain the release, non-TV defaults.
#[derive(Clone, Copy, Default)]
pub struct BuildConditions {
    pub tv: bool,
    pub debug: bool,
}

/// Compile the app and its entire module closure with the same `#if DEBUG` value.
pub fn load_program_for_build(
    dir: &Path,
    std: &[&str],
    only: Option<&[String]>,
    target: Target,
    build: BuildConditions,
) -> Result<Program, Vec<Problem>> {
    let platform = match target {
        Target::KotlinCompose => bloom_lang::Platform::Android,
        Target::SwiftUI => bloom_lang::Platform::Ios,
    };
    load_for(dir, std, only, platform, build)
}

/// A package checked as `platform` compiles it (its files for that platform: `X.web.bloom` before `X.bloom` on the web), for a
/// tool that reads what the checker resolved there (which apps call which modifier, `examples/modifier_uses.rs`) rather than emit.
pub fn load_program_on(dir: &Path, platform: bloom_lang::Platform) -> Result<Program, Vec<Problem>> {
    load_for(dir, &[], None, platform, BuildConditions::default())
}

fn load_for(
    dir: &Path,
    std: &[&str],
    only: Option<&[String]>,
    platform: bloom_lang::Platform,
    build: BuildConditions,
) -> Result<Program, Vec<Problem>> {
    let BuildConditions { tv, debug } = build;
    // The app and its dependencies need the same absolute path representation. On Windows
    // canonicalize alone gives the app a verbatim drive prefix (`\\?\D:`), while imports use `D:`.
    let dir = &bloom_lang::modules::real(dir);
    let manifest_path = bloom_lang::modules::manifest_path(dir);
    let manifest = std::fs::read_to_string(&manifest_path).map_err(|e| {
        vec![Problem { file: manifest_path.clone(), span: Span::default(), message: e.to_string() }]
    })?;
    // The app's settings (`bloom build` checks the manifest itself; here a manifest that does
    // not evaluate leaves the defaults).
    let parsed = if bloom_lang::package::is_json_manifest(&manifest_path) {
        bloom_lang::package::parse_package(&manifest, &manifest_path.to_string_lossy(), dir).ok()
    } else {
        bloom_lang::package::parse(&manifest, &manifest_path.to_string_lossy()).ok()
    };
    let name = parsed
        .as_ref()
        .map(|m| m.name.clone())
        .or_else(|| package_name(&manifest))
        .unwrap_or_else(|| "App".into());
    let mut app = parsed.as_ref().map(|manifest| manifest.app.clone()).unwrap_or_default();
    // Resolve once, before either emitter writes the platform network policy.
    // A URL in BuildConfig alone never grants permission for plain HTTP.
    let debug_hosts = std::mem::take(&mut app.debug_cleartext_hosts);
    if debug {
        for host in debug_hosts {
            if !app.cleartext_hosts.contains(&host) {
                app.cleartext_hosts.push(host);
            }
        }
    }
    // File routes (ADR 0010): the generated `Route` and `RouteScreen` are written before the modules are read.
    if let Some(parsed) = &parsed {
        let mut problems = bloom_lang::file_routes::sync(dir, parsed);
        problems.extend(bloom_lang::screensaver::problems(dir, parsed));
        if !problems.is_empty() {
            return Err(problems
                .into_iter()
                .map(|p| Problem {
                    file: dir.join(&p.file),
                    span: Span::default(),
                    message: format!("{}: {}\n  help: {}", p.code, p.message, p.help),
                })
                .collect());
        }
    }
    let sources = dir.join("Sources");
    // `Sources/`'s directories that no target of the manifest names: a module each, its files
    // those at its top.
    let mut module_dirs: Vec<PathBuf> = std::fs::read_dir(&sources)
        .into_iter()
        .flatten()
        .filter_map(|e| e.ok().map(|e| e.path()))
        .filter(|p| p.is_dir())
        .collect();
    module_dirs.sort();
    let options = bloom_lang::Options {
        root: Some(dir.to_path_buf()),
        platform: Some(platform),
        debug: Some(debug),
        native: true,
        ..Default::default()
    };
    let mut problems = Vec::new();
    let mut modules: Vec<Module> = Vec::new();
    let mut sets: Vec<(String, Vec<PathBuf>, bool)> = Vec::new();
    let mut dirs: HashMap<String, PathBuf> = HashMap::new();
    // The modules of the packages it depends on by `path:`: only those something imports are loaded.
    let mut dependency_modules: BTreeSet<String> = BTreeSet::new();
    // The manifest's app and module targets, with the files the React Native build compiles (every
    // `.bloom` under the target's directory, a nested target's apart), less their `nativeExclude:`.
    if let Ok(graph) = bloom_lang::modules::load(dir).as_ref() {
        for (index, target) in graph.manifest.targets.iter().enumerate() {
            if !matches!(
                target.kind,
                bloom_lang::package::TargetKind::App | bloom_lang::package::TargetKind::Module
            ) {
                continue;
            }
            let target_dir = bloom_lang::modules::absolute(&graph.dir(index));
            // A directory of `Sources/` inside a target is that target's (or a nested one's).
            module_dirs.retain(|d| !d.starts_with(&target_dir));
            dirs.insert(target.name.clone(), target_dir);
            sets.push((target.name.clone(), graph.files_for(index, true).as_ref().clone(), false));
        }
        // The modules of the packages it depends on by `path:` (`.package("OxyCore", path: "../core/bloom")`),
        // compiled with the app's as modules of its program: a module's Kotlin package is the app's
        // and its own name, and the closure below keeps the ones the app imports.
        match bloom_lang::modules::dependency_packages(graph) {
            Ok(packages) => {
                for module in packages.into_iter().flat_map(|package| package.modules) {
                    if sets.iter().any(|(name, _, _)| *name == module.name) {
                        problems.push(Problem {
                            file: module.dir.clone(),
                            span: Span::default(),
                            message: format!(
                                "module `{}` of the package `{}` has the name of another module of the program",
                                module.name, module.package
                            ),
                        });
                        continue;
                    }
                    dirs.insert(module.name.clone(), module.dir);
                    dependency_modules.insert(module.name.clone());
                    sets.push((module.name, module.files, false));
                }
            }
            Err(message) => {
                problems.push(Problem { file: manifest_path.clone(), span: Span::default(), message })
            }
        }
    }
    for module_dir in module_dirs {
        let module_name = module_dir.file_name().unwrap_or_default().to_string_lossy().into_owned();
        let mut paths: Vec<PathBuf> = std::fs::read_dir(&module_dir)
            .into_iter()
            .flatten()
            .filter_map(|e| e.ok().map(|e| e.path()))
            .filter(|p| p.extension().is_some_and(|x| x == "bloom"))
            .filter(|p| {
                !p.file_name().is_some_and(|n| bloom_lang::package::is_manifest(&n.to_string_lossy()))
            })
            .collect();
        paths.sort();
        sets.push((module_name, paths, false));
    }
    sets.sort_by(|a, b| a.0.cmp(&b.0));
    // Of a file's platform alternatives (`X.web.bloom`, `X.native.bloom`, `X.tv.bloom`), the one this platform compiles, before the
    // modules the program needs are worked out: a module only another platform's file imports is not this program's. The TV bundle
    // also leaves out the routes `app.tv.routes` does not name (docs/tv.mdx §1), and with them the modules only they import.
    let platform_word = match platform {
        bloom_lang::Platform::Android if tv => "tv",
        bloom_lang::Platform::Android => "android",
        bloom_lang::Platform::Ios => "ios",
        _ => "web",
    };
    let left_out: Vec<PathBuf> = match (&parsed, tv) {
        (Some(manifest), true) => manifest
            .app
            .tv
            .as_ref()
            .filter(|settings| !settings.routes.is_empty())
            .and_then(|settings| {
                let app = manifest.targets.iter().find(|t| t.routes.is_some())?;
                let folder = dir.join(app.dir()).join(app.routes.as_deref()?);
                Some(bloom_lang::file_routes::tv_left_out(&folder, &settings.routes))
            })
            .unwrap_or_default()
            .iter()
            .map(|f| bloom_lang::modules::absolute(f))
            .collect(),
        _ => Vec::new(),
    };
    for (_, paths, is_std) in sets.iter_mut() {
        if !*is_std {
            let chosen = bloom_lang::modules::for_platform(std::mem::take(paths), platform_word);
            *paths = chosen
                .into_iter()
                .filter(|p| !left_out.contains(&bloom_lang::modules::absolute(p)))
                .collect();
        }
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
    // Without a module named, every module of the program is loaded, and of a dependency the ones they
    // import: a module of a library that nothing here imports is not this program's, and may not
    // build against this toolchain.
    if only.is_none() && !dependency_modules.is_empty() {
        let own: Vec<String> = sets
            .iter()
            .filter(|(n, _, std)| !std && !dependency_modules.contains(n))
            .map(|(n, _, _)| n.clone())
            .collect();
        let keep = module_closure(&sets, &own);
        sets.retain(|(n, _, std)| *std || !dependency_modules.contains(n) || keep.contains(n));
    }
    // An app's widgets are a module nothing imports (`widgets/`): an Android build of the app compiles it beside the app.
    let widened: Option<Vec<String>> = only.map(|only| {
        let mut modules = only.to_vec();
        let widget_module = bloom_lang::widgets::MODULE.to_string();
        if platform == bloom_lang::Platform::Android
            && !app.widgets.is_empty()
            && sets.iter().any(|(n, _, std)| !std && *n == widget_module)
            && !modules.contains(&widget_module)
        {
            modules.push(widget_module);
        }
        // The app's screensaver is an entry of its own that nothing imports (docs/screensaver.mdx): its module is compiled beside
        // the app's, the TV bundle's too (whose `app.tv.routes` names only the routes and the modules they import).
        if platform == bloom_lang::Platform::Android
            && let Some(screen) = app.screensaver.as_ref()
        {
            let base = bloom_lang::modules::absolute(&dir.join(&screen.screen)).with_extension("");
            let holds = |p: &PathBuf| {
                let path = bloom_lang::modules::absolute(p);
                path.with_extension("") == base
                    || bloom_lang::modules::platform_base(&path).is_some_and(|b| b == base)
            };
            if let Some((name, _, _)) = sets.iter().find(|(_, paths, std)| !std && paths.iter().any(holds))
                && !modules.contains(name)
            {
                modules.push(name.clone());
            }
        }
        modules
    });
    let only = widened.as_deref();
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
        let _conditions = bloom_lang::conditions::enter(bloom_lang::conditions::Conditions {
            platform: options.platform,
            debug: Some(options.debug.unwrap_or(options.dev)),
        });
        let keep = module_closure(&sets, only);
        sets.retain(|(n, _, is_std)| *is_std || keep.contains(n));
    }
    // Only a standalone app is a closed set of consumers. Libraries and islands
    // keep all entry points for their hosts. Always type-check the full graph.
    let standalone = matches!(only, Some([entry]) if parsed.as_ref().is_some_and(|manifest| {
        manifest.targets.iter().any(|t| t.name == *entry && t.kind == bloom_lang::package::TargetKind::App)
            && !manifest.targets.iter().any(|t| t.island)
    }));
    let link_before_std = platform == bloom_lang::Platform::Android && !std.is_empty();
    for (module_name, mut paths, is_std) in sets {
        // The standard-library set follows the app modules. An app links the standard-library
        // modules it imports (`import Storage` is `.bloom/std/Bloom/Storage.bloom`, whether the
        // import is in the app's own file or in a dependency's) and the modules those need
        // (`std_closure`): nothing else is compiled into the app. Only the modules the Android runtime
        // has Kotlin for are linked (`android::links_std`): `Navigation`'s names are the runtime's stack.
        if is_std && link_before_std {
            let std_dir = bloom_lang::stdlib::dir(dir);
            // Android links runtime code and infers permissions from the files that
            // remain. An unused voice editor next to a shutter cannot require a mic.
            if standalone && problems.is_empty() {
                package_dependencies::retain(&mut modules, &dependency_modules);
            }
            let imported: BTreeSet<String> = modules
                .iter()
                .flat_map(|m| &m.files)
                .flat_map(|f| &f.lowered.imports)
                .filter_map(imported_std)
                .map(str::to_owned)
                .filter(|module| android::links_std(module))
                .collect();
            let wanted: Vec<&str> = imported.iter().map(String::as_str).collect();
            for module in std_closure(&wanted) {
                let file = std_dir.join(format!("{module}.bloom"));
                if file.is_file() && !paths.contains(&file) {
                    paths.push(file);
                }
            }
            paths.sort();
        }
        let mut files = Vec::new();
        for path in paths {
            let source = match std::fs::read_to_string(&path) {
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
            // Brand marks (`Icon(.whatsapp.brand)`) and property wrappers are lowered before checking: the same nodes here, so the
            // backend emits what the checker typed (the mark's glyph and colour, the storage and the computed property).
            bloom_lang::backend::lower_brand_marks(&mut ast);
            bloom_lang::backend::lower_wrappers(&mut ast);
            for d in &syntax {
                problems.push(Problem { file: path.clone(), span: d.span, message: d.rendered.clone() });
            }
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
        let dir = dirs.remove(&module_name);
        modules.push(Module { name: module_name, dir, files, std: is_std });
    }
    if platform == bloom_lang::Platform::Android {
        problems.extend(widgets::problems(&modules, &app, dir));
    }
    if standalone && problems.is_empty() && !link_before_std {
        package_dependencies::retain(&mut modules, &dependency_modules);
    }
    // Only linked declarations can shadow a native node. Otherwise an omitted
    // file's private ProgressBar can still intercept every system ProgressBar.
    let mut decls = Decls::default();
    for module in &modules {
        let package = if module.std {
            "so.oxy.bloom.std".to_string()
        } else {
            crate::kotlin::package_of(&name, &module.name)
        };
        for file in &module.files {
            decls.collect(&file.ast, &file.path);
            decls.collect_statics(&file.lowered);
        }
        for p in decls.env_keys.values_mut().filter(|p| p.is_empty()) {
            p.clone_from(&package);
        }
    }
    decls.resolve();
    let islands = match platform {
        bloom_lang::Platform::Android => only
            .map(<[String]>::to_vec)
            .unwrap_or_default()
            .into_iter()
            .filter(|m| m != bloom_lang::widgets::MODULE || app.widgets.is_empty())
            .collect(),
        bloom_lang::Platform::Ios => parsed
            .into_iter()
            .flat_map(|manifest| manifest.targets)
            .filter(|target| target.island && modules.iter().any(|module| module.name == target.name))
            .map(|target| target.name)
            .collect(),
        _ => Vec::new(),
    };
    if problems.is_empty() {
        Ok(Program { name, modules, decls, islands, app, root: dir.to_path_buf(), tv })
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

/// A payload enum's case class (`image` → `Image`), nested in its `sealed interface`. Inside the
/// interface a nested class hides any type of its name, so `case list(id: String)` as `List` turns
/// every `List<String>` in the enum's members into the case, and `case string(s: String)` makes its
/// own field a `Route.String`. A case named like a type Kotlin imports by default, or one the
/// runtime's field types use, takes a `_` (`List_`); so does one named like a type the enum's own
/// declaration writes (`names`, [`enum_names`]): `case message(Message)` as `Message` was
/// `data class Message(val _0: Message)`, a case holding itself, and no `.message(m)` compiled
/// (Inbosh's thread entries).
pub(crate) fn case_class(name: &str, names: &BTreeSet<String>) -> String {
    let class = upper_first(name);
    if SHADOWED_TYPES.contains(&class.as_str()) || names.contains(&class) {
        format!("{class}_")
    } else {
        class
    }
}

/// The names an enum's declaration writes as types (its payloads', its members' and its extensions' in its own file, which go in
/// its class) or as values (`Message(id:)`, `Message.empty`): inside its `sealed interface` Kotlin resolves each one against the
/// nested case classes first. Read from the enum's own file alone, so a case's class is the same in every program that compiles
/// it (the standard library's in any app).
fn enum_names(item: &Item, file: &[&Item]) -> BTreeSet<String> {
    use bloom_lang::analysis::{Node, walk_item, walk_members};
    let mut names = BTreeSet::new();
    let mut note = |node: Node<'_>| match node {
        Node::Type(TypeExpr { kind: TypeKind::Named { name, .. }, .. }) => {
            // `Paged.Page`: its first name is the one Kotlin resolves here.
            names.insert(name.name.split('.').next().unwrap_or_default().to_string());
        }
        Node::Expr(Expr { kind: ExprKind::Name(n), .. }) => {
            names.insert(n.clone());
        }
        _ => {}
    };
    walk_item(item, &mut note);
    let ItemKind::Enum(e) = &item.kind else { return names };
    walk_members(&e.members, &mut note);
    for other in file {
        if let ItemKind::Extension(x) = &other.kind
            && x.name.name == e.name.name
            && x.constraints.is_empty()
        {
            walk_members(&x.body.members, &mut note);
        }
    }
    names
}

/// The types the emitter writes unqualified in an enum's fields and members: Kotlin's default
/// imports and the runtime's own. A common case name the emitter never writes as a type
/// (`error`, `result`) keeps its plain class, which a host's own Kotlin may name.
const SHADOWED_TYPES: &[&str] = &[
    "Any",
    "Array",
    "Boolean",
    "Char",
    "Comparable",
    "Double",
    "Float",
    "Int",
    "List",
    "Long",
    "Map",
    "MutableList",
    "MutableMap",
    "MutableSet",
    "Nothing",
    "Pair",
    "Set",
    "String",
    "Throwable",
    "Triple",
    "Unit",
    "Binding",
    "Glyph",
    "InOut",
    "JSONValue",
    "Modifier",
];

/// `image` → `Image`.
pub(crate) fn upper_first(name: &str) -> String {
    let mut chars = name.chars();
    match chars.next() {
        Some(c) => c.to_uppercase().collect::<String>() + chars.as_str(),
        None => String::new(),
    }
}

/// The name a view's body is rooted in: its one expression's base call, under its modifiers (`Icon(.phone).size(.lg)` is `Icon`).
fn root_name(body: &Block) -> Option<String> {
    let [stmt] = body.stmts.as_slice() else { return None };
    let StmtKind::Expr(root) = &stmt.kind else { return None };
    let mut at = root;
    loop {
        match &at.kind {
            ExprKind::Paren(inner) => at = inner,
            ExprKind::Call(call) => match &call.callee.kind {
                ExprKind::Field(inner, _) => at = inner,
                ExprKind::Name(name) => return Some(name.clone()),
                _ => return None,
            },
            _ => return None,
        }
    }
}

/// Whether a view's body is one view whose own chain has `.grow()` (`VStack { … }.grow()
/// .padding(…)`): its root takes the room left in the caller's stack. A body that is one `if` (or
/// `if let`, `else if`) grows when every branch's root grows, so the call passes the weight in
/// whichever branch draws; a branch that does not grow, or a missing `else`, passes none.
fn root_grows(body: &Block) -> bool {
    let [stmt] = body.stmts.as_slice() else { return false };
    let StmtKind::Expr(root) = &stmt.kind else { return false };
    expr_grows(root)
}

fn expr_grows(root: &Expr) -> bool {
    let mut at = root;
    loop {
        match &at.kind {
            ExprKind::Paren(inner) => at = inner,
            ExprKind::If(branch) => {
                return root_grows(&branch.then)
                    && match branch.otherwise.as_deref() {
                        Some(Else::Block(block)) => root_grows(block),
                        Some(Else::If(next)) => expr_grows(next),
                        None => false,
                    };
            }
            ExprKind::Call(call) => match &call.callee.kind {
                ExprKind::Field(_, name) if name.name == "grow" => return true,
                ExprKind::Field(inner, _) => at = inner,
                _ => return false,
            },
            _ => return false,
        }
    }
}
