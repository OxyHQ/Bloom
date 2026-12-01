//! The lowering: a checked package's functions, views' bodies and constants, each to Bloom IR.
//!
//! Each patchable entity (a [`Unit`]) lowers on its own into a module of one binding (plus the
//! local functions its closures need), so its encoding is canonical: its SHA-256 is the entity's
//! body hash in the ABI, and a patch's module is the merge of the units that changed
//! ([`merge`]). What a unit's code names outside itself (its imports and types) is what it
//! uses; the ABI's call graph and the patch compiler's checks read that.
//!
//! The lowering reads the tree the checker checked ([`crate::program::SourceFile::lowered`]) and
//! its side tables, as the TypeScript emitter does. A construct it does not cover yet is a
//! [`Problem`] of the unit, never a guess: such a unit is in the ABI (its body hashed from its
//! source) but a patch that changes it is refused.

use std::collections::{BTreeMap, BTreeSet, HashMap};
use std::path::PathBuf;

use bloom_lang::ast::*;

use crate::builder::hash8;
use crate::ir::ImportKind;
use crate::ir::*;
use crate::program::{Program, SourceFile};

mod body;

/// What a unit is.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub enum UnitKind {
    /// A function: free, a method or extension member, static, `init`, getter, setter, derived
    /// (`Codable`'s `T$$decode`).
    Function,
    /// A view's body (`View$body`).
    View,
    /// A module constant's initializer (`x$init`), run once.
    Global,
}

impl UnitKind {
    pub fn word(self) -> &'static str {
        match self {
            UnitKind::Function => "function",
            UnitKind::View => "view",
            UnitKind::Global => "global",
        }
    }
}

/// How often a function runs once it is drawn (docs/bloom-ir.mdx, "Heat"): what a patch that
/// moves it into the VM costs.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum Heat {
    /// An event, a load, a decode: once per action.
    Cold,
    /// A view's body: each time its state changes.
    Render,
    /// A list's row: each row bound while scrolling.
    Row,
    /// A gesture's, a scroll's or an animation's callback: every frame while it runs.
    Frame,
    /// A loop while the app draws its first frames, or what it calls (`crate::startup`): in the
    /// VM it would slow the cold start, so a patch leaves it AOT.
    Startup,
}

impl Heat {
    pub fn word(self) -> &'static str {
        match self {
            Heat::Cold => "cold",
            Heat::Render => "render",
            Heat::Row => "row",
            Heat::Frame => "frame",
            Heat::Startup => "startup",
        }
    }

    pub fn parse(w: &str) -> Option<Heat> {
        Some(match w {
            "cold" => Heat::Cold,
            "render" => Heat::Render,
            "row" => Heat::Row,
            "frame" => Heat::Frame,
            "startup" => Heat::Startup,
            _ => return None,
        })
    }
}

/// A construct the lowering does not cover, where it is.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Problem {
    pub file: PathBuf,
    pub line: u32,
    pub message: String,
}

impl std::fmt::Display for Problem {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}:{}: {}", self.file.display(), self.line, self.message)
    }
}

/// One patchable entity, lowered.
pub struct Unit {
    /// `Feed.likeLabel`, `Feed.PostRow$body`, `Feed.store$init`.
    pub symbol: String,
    pub module: String,
    pub kind: UnitKind,
    /// The signature as the ABI records it (a call site's import carries its hash).
    pub sig: String,
    /// Its module of one binding, or what it does not cover.
    pub ir: Result<Module, Vec<Problem>>,
    /// The SHA-256 of `ir`'s encoding; of its source text when it did not lower.
    pub body: String,
    /// Its own heat: a view's body renders; the rest are cold unless a hotter caller says.
    pub heat: Heat,
    /// The functions and views it calls from a row's or a frame's closure, with that heat.
    pub hot_calls: Vec<(String, Heat)>,
    /// The signatures its code calls each standard library native at, concrete: a generic
    /// function's at the types the program calls it with ([`instantiate`]). A patch is checked
    /// against the store build's (`crate::patch`, P012).
    pub typed: BTreeMap<String, BTreeSet<String>>,
    pub file: PathBuf,
    pub line: u32,
}

/// What a unit's code reaches outside itself.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct Uses {
    pub functions: BTreeSet<String>,
    /// Each native, with its signature.
    pub natives: BTreeMap<String, String>,
    pub types: BTreeSet<String>,
    pub globals: BTreeSet<String>,
    pub views: BTreeSet<String>,
    pub envs: BTreeSet<String>,
}

impl Unit {
    /// What its IR names, from its imports and types; nothing when it did not lower.
    pub fn uses(&self, natives: &BTreeMap<String, String>) -> Uses {
        let mut u = Uses::default();
        let Ok(m) = &self.ir else { return u };
        for i in &m.imports {
            let s = m.string(i.symbol).to_string();
            match i.kind {
                ImportKind::Function => {
                    u.functions.insert(s);
                }
                ImportKind::Native => {
                    let sig = natives.get(&s).cloned().unwrap_or_default();
                    u.natives.insert(s, sig);
                }
                ImportKind::Global => {
                    u.globals.insert(s);
                }
                ImportKind::View => {
                    u.views.insert(s);
                }
                ImportKind::Env => {
                    u.envs.insert(s);
                }
            }
        }
        for t in &m.types {
            u.types.insert(m.string(t.symbol).to_string());
        }
        u
    }
}

/// The program lowered: every unit, and each native's signature as its call sites gave it.
pub struct Lowered {
    pub units: Vec<Unit>,
    pub natives: BTreeMap<String, String>,
    /// Each standard library native's call-site signatures, as the checker typed them (a
    /// generic member has one per instantiation).
    pub typed: BTreeMap<String, BTreeSet<String>>,
}

impl Lowered {
    pub fn unit(&self, symbol: &str) -> Option<&Unit> {
        self.units.iter().find(|u| u.symbol == symbol)
    }
}

/// Where an item is: module, file and item indices.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) struct ItemRef {
    pub module: usize,
    pub file: usize,
    pub item: usize,
}

/// The program's items by module and name, to resolve what a file names to its symbol.
pub(crate) struct Index<'p> {
    pub program: &'p Program,
    pub fns: HashMap<(String, String), ItemRef>,
    pub consts: HashMap<(String, String), ItemRef>,
    pub views: HashMap<(String, String), ItemRef>,
    pub types: HashMap<(String, String), ItemRef>,
    /// The `extern native` functions of the app's `.native` targets: name → its module.
    pub native_fns: HashMap<String, (String, ItemRef)>,
    /// Each file's path → its module's index.
    pub file_modules: HashMap<PathBuf, usize>,
}

impl<'p> Index<'p> {
    pub fn new(program: &'p Program) -> Index<'p> {
        let mut ix = Index {
            program,
            fns: HashMap::new(),
            consts: HashMap::new(),
            views: HashMap::new(),
            types: HashMap::new(),
            native_fns: HashMap::new(),
            file_modules: HashMap::new(),
        };
        for (mi, m) in program.modules.iter().enumerate() {
            for (fi, f) in m.files.iter().enumerate() {
                ix.file_modules.insert(normalize(&f.path), mi);
                for (ii, item) in f.lowered.items.iter().enumerate() {
                    let r = ItemRef { module: mi, file: fi, item: ii };
                    let key = |n: &str| (m.name.clone(), n.to_string());
                    match &item.kind {
                        ItemKind::Fn(fd) if m.native => {
                            ix.native_fns.insert(fd.name.name.clone(), (m.name.clone(), r));
                        }
                        ItemKind::Extern(x) if x.native => {
                            for inner in &x.items {
                                if let ItemKind::Fn(fd) = &inner.kind {
                                    ix.native_fns.insert(fd.name.name.clone(), (x.package.name.clone(), r));
                                }
                            }
                        }
                        _ if m.native => {}
                        ItemKind::Fn(fd) => {
                            ix.fns.insert(key(&fd.name.name), r);
                        }
                        ItemKind::Const(c) => {
                            ix.consts.insert(key(&c.name.name), r);
                        }
                        ItemKind::View(v) => {
                            ix.views.insert(key(&v.name.name), r);
                        }
                        ItemKind::Struct(StructDecl { name, .. })
                        | ItemKind::Enum(EnumDecl { name, .. })
                        | ItemKind::Class(ClassDecl { name, .. })
                        | ItemKind::Protocol(ProtocolDecl { name, .. }) => {
                            ix.types.insert(key(&name.name), r);
                        }
                        _ => {}
                    }
                }
            }
        }
        ix
    }

    pub fn file(&self, r: ItemRef) -> &'p SourceFile {
        &self.program.modules[r.module].files[r.file]
    }

    pub fn item(&self, r: ItemRef) -> &'p Item {
        &self.file(r).lowered.items[r.item]
    }

    pub fn module_name(&self, r: ItemRef) -> &'p str {
        &self.program.modules[r.module].name
    }

    /// The module that defines `name` in `table`, as `file` of module `from` sees it: its own
    /// module, then the package modules it imports (`import Feed`, `import App.Feed`).
    pub fn resolve(
        &self,
        table: &HashMap<(String, String), ItemRef>,
        name: &str,
        from: &str,
        file: &SourceFile,
    ) -> Option<ItemRef> {
        if let Some(r) = table.get(&(from.to_string(), name.to_string())) {
            return Some(*r);
        }
        for module in self.imported_modules(file) {
            if let Some(r) = table.get(&(module.to_string(), name.to_string())) {
                return Some(*r);
            }
        }
        None
    }

    /// The package modules `file` imports: its imports name files (`../Feed/FeedScreen.bloom`),
    /// each one of a module's.
    pub fn imported_modules(&self, file: &SourceFile) -> Vec<&'p str> {
        let dir = file.path.parent().unwrap_or(std::path::Path::new("."));
        let mut out: Vec<&'p str> = Vec::new();
        for import in &file.lowered.imports {
            if !import.source.starts_with('.') {
                continue;
            }
            let path = normalize(&dir.join(&import.source));
            if let Some(mi) = self.file_modules.get(&path) {
                let name = self.program.modules[*mi].name.as_str();
                if !out.contains(&name) {
                    out.push(name);
                }
            }
        }
        out
    }
}

/// `a/b/../c` as `a/c`, without touching the file system.
fn normalize(p: &std::path::Path) -> PathBuf {
    let mut out = PathBuf::new();
    for c in p.components() {
        match c {
            std::path::Component::ParentDir => {
                out.pop();
            }
            std::path::Component::CurDir => {}
            c => out.push(c),
        }
    }
    out
}

/// `T` as written, the way a signature records it.
pub fn type_text(t: &TypeExpr) -> String {
    match &t.kind {
        TypeKind::Named { name, args, .. } if args.is_empty() => name.name.clone(),
        TypeKind::Named { name, args, .. } => {
            format!("{}<{}>", name.name, args.iter().map(type_text).collect::<Vec<_>>().join(", "))
        }
        TypeKind::List(e) => format!("[{}]", type_text(e)),
        TypeKind::Map(k, v) => format!("[{}: {}]", type_text(k), type_text(v)),
        TypeKind::Tuple(items, labels) => {
            let parts: Vec<String> = items
                .iter()
                .enumerate()
                .map(|(i, t)| match labels.get(i) {
                    Some(l) => format!("{}: {}", l.name, type_text(t)),
                    None => type_text(t),
                })
                .collect();
            format!("({})", parts.join(", "))
        }
        TypeKind::Fn { is_async, throws, params, ret, .. } => format!(
            "({}){}{} -> {}",
            params.iter().map(type_text).collect::<Vec<_>>().join(", "),
            if *is_async { " async" } else { "" },
            if *throws { " throws" } else { "" },
            type_text(ret)
        ),
        TypeKind::Optional(t) => format!("{}?", type_text(t)),
        TypeKind::Strings(s) => s.iter().map(|x| format!("{x:?}")).collect::<Vec<_>>().join(" | "),
        TypeKind::Record(fields) => format!(
            "{{ {} }}",
            fields
                .iter()
                .map(|(n, t)| format!("{}: {}", n.name, type_text(t)))
                .collect::<Vec<_>>()
                .join(", ")
        ),
        TypeKind::Composition(ps) => ps.iter().map(type_text).collect::<Vec<_>>().join(" & "),
        TypeKind::Error => "<error>".into(),
    }
}

/// A function's signature: its generics, each parameter's label, name, type and default (a
/// default changes its callers, which evaluate it), its result, `async`, `throws`.
pub fn fn_sig(f: &FnDecl) -> String {
    let mut out = String::from("func");
    if !f.generics.is_empty() {
        out.push('<');
        out.push_str(&f.generics.iter().map(|g| g.name.as_str()).collect::<Vec<_>>().join(", "));
        out.push('>');
    }
    out.push('(');
    let params: Vec<String> = f.params.iter().map(param_sig).collect();
    out.push_str(&params.join(", "));
    out.push(')');
    if f.is_async {
        out.push_str(" async");
    }
    if f.throws.is_some() {
        out.push_str(" throws");
    }
    out.push_str(" -> ");
    out.push_str(&f.ret.as_ref().map_or("()".into(), type_text));
    out
}

fn param_sig(p: &Param) -> String {
    let label = p.label.as_ref().map_or(String::new(), |l| format!("{} ", l.name));
    let inout = if p.inout { "inout " } else { "" };
    let rest = if p.rest { ".." } else { "" };
    let default = if p.default.is_some() { " = default" } else { "" };
    format!("{label}{}: {rest}{inout}{}{default}", p.name.name, type_text(&p.ty))
}

/// A view's signature: its props (its body's frame).
pub fn view_sig(v: &ViewDecl) -> String {
    let props: Vec<String> = v.params.iter().flatten().map(param_sig).collect();
    format!("view({})", props.join(", "))
}

/// The symbol of an entity of module `m`.
pub fn symbol(module: &str, name: &str) -> String {
    format!("{module}.{name}")
}

/// Lowers every patchable entity of `program`.
pub fn lower(program: &Program) -> Lowered {
    let index = Index::new(program);
    let mut natives: BTreeMap<String, String> = BTreeMap::new();
    let mut typed: BTreeMap<String, BTreeSet<String>> = BTreeMap::new();
    // A generic function's natives' signatures, and the calls of generic functions: their type
    // parameters are bound at the call sites (`instantiate`).
    let mut generic_typed: Vec<GenericTyped> = Vec::new();
    let mut instances: Vec<Instance> = Vec::new();
    let mut units = Vec::new();
    for (mi, m) in program.modules.iter().enumerate() {
        if m.native {
            continue;
        }
        for (fi, file) in m.files.iter().enumerate() {
            for (ii, item) in file.lowered.items.iter().enumerate() {
                let r = ItemRef { module: mi, file: fi, item: ii };
                let (name, kind, sig) = match &item.kind {
                    ItemKind::Fn(f) => (f.name.name.clone(), UnitKind::Function, fn_sig(f)),
                    ItemKind::View(v) => (format!("{}$body", v.name.name), UnitKind::View, view_sig(v)),
                    ItemKind::Const(c) => (
                        format!("{}$init", c.name.name),
                        UnitKind::Global,
                        format!(
                            "{} {}",
                            if c.mutable { "var" } else { "let" },
                            c.ty.as_ref().map_or("_".into(), type_text)
                        ),
                    ),
                    _ => continue,
                };
                let sym = symbol(&m.name, &name);
                let mut lw = body::Lower::new(&index, r, &sym, &mut natives);
                let (ir, hot_calls) = lw.unit();
                let generics: Vec<String> = match &item.kind {
                    ItemKind::Fn(f) => f.generics.iter().map(|g| g.name.clone()).collect(),
                    _ => Vec::new(),
                };
                let unit_typed = std::mem::take(&mut lw.typed);
                for (callee, pairs) in std::mem::take(&mut lw.instances) {
                    instances.push((sym.clone(), callee, pairs));
                }
                let own_typed = if generics.is_empty() {
                    for (k, v) in &unit_typed {
                        typed.entry(k.clone()).or_default().extend(v.iter().cloned());
                    }
                    unit_typed
                } else {
                    generic_typed.push((sym.clone(), generics, unit_typed));
                    BTreeMap::new()
                };
                let body = match &ir {
                    Ok(module) => body_hash(module),
                    Err(_) => source_hash(file, item),
                };
                units.push(Unit {
                    symbol: sym,
                    module: m.name.clone(),
                    kind,
                    sig,
                    ir,
                    body,
                    heat: if kind == UnitKind::View { Heat::Render } else { Heat::Cold },
                    hot_calls,
                    typed: own_typed,
                    file: file.path.clone(),
                    line: file.line(item.span.start),
                });
            }
        }
    }
    for (sym, natives) in instantiate(&generic_typed, &instances) {
        for (k, v) in natives {
            typed.entry(k.clone()).or_default().extend(v.iter().cloned());
            if let Some(u) = units.iter_mut().find(|u| u.symbol == sym) {
                u.typed.entry(k).or_default().extend(v);
            }
        }
    }
    Lowered { units, natives, typed }
}

/// A generic function's symbol, its type parameters, and its natives' signatures.
type GenericTyped = (String, Vec<String>, BTreeMap<String, BTreeSet<String>>);

/// A call of a generic function: the caller, the callee, and each parameter's written type beside
/// its argument's.
type Instance = (String, String, Vec<(String, String)>);

/// The natives' signatures in generic functions, at the types the build calls them with: a
/// signature over a function's type parameter (`([T]) -> [T]` in `greatest<T: Comparable>`) is
/// one signature per binding of them at the calls of that function (`([SemVersion]) ->
/// [SemVersion]`, `([Int]) -> [Int]`), through generic callers too. The IR's values carry no
/// type arguments, so a native is bound per concrete signature and told apart by its arguments
/// at run time; a signature over parameters no call binds (a generic function the build never
/// calls) is left out. By generic function, then by native.
fn instantiate(
    generic_typed: &[GenericTyped],
    instances: &[Instance],
) -> BTreeMap<String, BTreeMap<String, BTreeSet<String>>> {
    let generics: BTreeMap<&str, &[String]> =
        generic_typed.iter().map(|(s, g, _)| (s.as_str(), g.as_slice())).collect();
    // Each generic function's bindings: type parameter to a type, which may still name the
    // caller's own parameters until the caller's are known.
    let mut bindings: BTreeMap<&str, BTreeSet<Vec<(String, String)>>> = BTreeMap::new();
    for _ in 0..8 {
        let mut changed = false;
        for (caller, callee, pairs) in instances {
            let Some(params) = generics.get(callee.as_str()) else { continue };
            let Some(bound) = bind(params, pairs) else { continue };
            // A generic caller's own parameters: each of its bindings in turn.
            let callers: Vec<Vec<(String, String)>> = match generics.get(caller.as_str()) {
                Some(_) => {
                    bindings.get(caller.as_str()).map(|b| b.iter().cloned().collect()).unwrap_or_default()
                }
                None => vec![Vec::new()],
            };
            for outer in callers {
                let b: Vec<(String, String)> =
                    bound.iter().map(|(t, ty)| (t.clone(), substitute(ty, &outer))).collect();
                if b.iter().any(|(_, ty)| generics.get(caller.as_str()).is_some_and(|g| names_any(ty, g))) {
                    continue;
                }
                changed |= bindings.entry(callee.as_str()).or_default().insert(b);
            }
        }
        if !changed {
            break;
        }
    }
    let mut out: BTreeMap<String, BTreeMap<String, BTreeSet<String>>> = BTreeMap::new();
    for (sym, params, typed) in generic_typed {
        let mine = out.entry(sym.clone()).or_default();
        for (native, sigs) in typed {
            for sig in sigs {
                if !names_any(sig, params) {
                    mine.entry(native.clone()).or_default().insert(sig.clone());
                    continue;
                }
                for b in bindings.get(sym.as_str()).into_iter().flatten() {
                    let s = substitute(sig, b);
                    if !names_any(&s, params) {
                        mine.entry(native.clone()).or_default().insert(s);
                    }
                }
            }
        }
    }
    out
}

/// The type parameters `params` bound by matching each parameter's written type against its
/// argument's (`[T]` against `[SemVersion]`); none when they disagree or one stays unbound.
fn bind(params: &[String], pairs: &[(String, String)]) -> Option<Vec<(String, String)>> {
    let mut b: Vec<(String, String)> = Vec::new();
    for (pattern, ty) in pairs {
        if !names_any(pattern, params) {
            continue;
        }
        let mut found = Vec::new();
        if !matches_type(pattern.as_bytes(), ty.as_bytes(), params, &mut found) {
            return None;
        }
        for (t, v) in found {
            match b.iter().find(|(n, _)| *n == t) {
                Some((_, old)) if *old != v => return None,
                Some(_) => {}
                None => b.push((t, v)),
            }
        }
    }
    params.iter().all(|p| b.iter().any(|(n, _)| n == p)).then_some(b)
}

/// Whether `ty` matches `pattern`, each of `params` in it standing for a whole type.
fn matches_type(pattern: &[u8], ty: &[u8], params: &[String], found: &mut Vec<(String, String)>) -> bool {
    if pattern.is_empty() {
        return ty.is_empty();
    }
    let word_start = |s: &[u8], i: usize| i == 0 || !is_word(s[i - 1]);
    let param = params
        .iter()
        .find(|p| pattern.starts_with(p.as_bytes()) && pattern.get(p.len()).is_none_or(|c| !is_word(*c)));
    if let Some(p) = param
        && word_start(pattern, 0)
    {
        let rest = &pattern[p.len()..];
        // The shortest balanced prefix of `ty` that lets the rest match.
        let mut depth = 0i32;
        for end in 1..=ty.len() {
            match ty[end - 1] {
                b'(' | b'[' | b'<' | b'{' => depth += 1,
                b')' | b']' | b'}' => depth -= 1,
                b'>' if end >= 2 && ty[end - 2] != b'-' => depth -= 1,
                _ => {}
            }
            if depth < 0 {
                return false;
            }
            if depth != 0 || ty.get(end).is_some_and(|c| is_word(*c)) {
                continue;
            }
            let mut f = found.clone();
            f.push((p.clone(), String::from_utf8_lossy(&ty[..end]).trim().to_string()));
            if matches_type(rest, &ty[end..], params, &mut f) {
                *found = f;
                return true;
            }
        }
        return false;
    }
    // Outside a parameter, the texts agree a byte at a time, and a word as a whole.
    if is_word(pattern[0]) {
        let n = pattern.iter().take_while(|c| is_word(**c)).count();
        return ty.len() >= n
            && pattern[..n] == ty[..n]
            && ty.get(n).is_none_or(|c| !is_word(*c))
            && matches_type(&pattern[n..], &ty[n..], params, found);
    }
    !ty.is_empty() && pattern[0] == ty[0] && matches_type(&pattern[1..], &ty[1..], params, found)
}

fn is_word(c: u8) -> bool {
    c.is_ascii_alphanumeric() || c == b'_'
}

/// Whether `text` names any of `params` as a whole word.
fn names_any(text: &str, params: &[String]) -> bool {
    text.split(|c: char| !c.is_alphanumeric() && c != '_').any(|w| params.iter().any(|p| p == w))
}

/// `text` with each word bound in `b` replaced by its type.
fn substitute(text: &str, b: &[(String, String)]) -> String {
    let mut out = String::new();
    let mut word = String::new();
    let flush = |word: &mut String, out: &mut String| {
        match b.iter().find(|(n, _)| n == word) {
            Some((_, ty)) => out.push_str(ty),
            None => out.push_str(word),
        }
        word.clear();
    };
    for c in text.chars() {
        if c.is_alphanumeric() || c == '_' {
            word.push(c);
        } else {
            flush(&mut word, &mut out);
            out.push(c);
        }
    }
    flush(&mut word, &mut out);
    out
}

/// A unit's body hash: its module's encoding without its line tables, so moving a function
/// down a file (a comment, a function above it) is no change to it.
pub fn body_hash(module: &Module) -> String {
    let mut m = module.clone();
    for f in &mut m.functions {
        f.lines.clear();
    }
    crate::sha256::hex_digest(&crate::binary::encode(&m))
}

/// What changes when an entity the IR does not cover changes: its source text (a derived one's,
/// its tree). Conservative: a reformat counts as a change, which can only refuse a patch.
fn source_hash(file: &SourceFile, item: &Item) -> String {
    let (s, e) = (item.span.start as usize, item.span.end as usize);
    if s < e && e <= file.source.len() && item.span.start < 0xF000_0000 {
        crate::sha256::hex_digest(&file.source.as_bytes()[s..e])
    } else {
        crate::sha256::hex_digest(format!("{:?}", item.kind).as_bytes())
    }
}

/// The register kind of a value of `ty`.
pub fn body_kind(ty: &bloom_lang::backend::Ty) -> Kind {
    body::kind(Some(ty))
}

/// The modules of a patch: the units given, merged by their Bloom module.
pub fn merge(units: &[&Unit]) -> BTreeMap<String, Module> {
    let mut by_module: BTreeMap<String, crate::builder::Builder> = BTreeMap::new();
    for u in units {
        let Ok(m) = &u.ir else { continue };
        let b = by_module.entry(u.module.clone()).or_insert_with(|| crate::builder::Builder::new(&u.module));
        merge_into(b, m);
    }
    by_module.into_iter().map(|(k, b)| (k, b.finish())).collect()
}

/// Copies `m`'s functions into `b`, each pool index remapped (by [`Opd`], so every operand is).
pub fn merge_into(b: &mut crate::builder::Builder, m: &Module) {
    let strings: Vec<u32> = m.strings.iter().map(|s| b.string(s)).collect();
    let consts: Vec<u32> = m
        .consts
        .iter()
        .map(|c| match c {
            Const::Int(v) => b.int(*v),
            Const::Double(bits) => b.double(f64::from_bits(*bits)),
            Const::Str(s) => b.str_const(&m.strings[*s as usize]),
        })
        .collect();
    let imports: Vec<u32> = m.imports.iter().map(|i| b.import(i.kind, m.string(i.symbol), i.sig)).collect();
    let types: Vec<u32> = m
        .types
        .iter()
        .map(|t| {
            let def = t.def.clone().map(|mut d| {
                for f in d.fields.iter_mut() {
                    f.0 = strings[f.0 as usize];
                }
                for c in d.cases.iter_mut() {
                    c.0 = strings[c.0 as usize];
                    for f in c.1.iter_mut() {
                        f.0 = strings[f.0 as usize];
                    }
                }
                d
            });
            b.type_ref(m.string(t.symbol), t.layout, def)
        })
        .collect();
    // Declare first: functions may name each other (a closure's body, a recursion).
    let functions: Vec<u32> =
        m.functions.iter().map(|f| b.declare(m.string(f.symbol), f.flags, f.params, f.captures)).collect();
    for (fi, f) in m.functions.iter().enumerate() {
        let code = f
            .code
            .iter()
            .map(|i| {
                let mut args = i.args.clone();
                let mut at = 0;
                for o in i.info().operands {
                    match o {
                        Opd::Const => args[at] = consts[args[at] as usize],
                        Opd::Str => args[at] = strings[args[at] as usize],
                        Opd::Imp(_) => args[at] = imports[args[at] as usize],
                        Opd::Type => args[at] = types[args[at] as usize],
                        Opd::Func => args[at] = functions[args[at] as usize],
                        _ => {}
                    }
                    at += match o {
                        Opd::Range => 2,
                        Opd::Table => 1 + args[at] as usize,
                        _ => 1,
                    };
                }
                Instr { op: i.op, args }
            })
            .collect();
        let body = crate::builder::FnBuilder {
            registers: f.registers.clone(),
            code,
            handlers: f.handlers.clone(),
            lines: f.lines.clone(),
        };
        b.define(functions[fi], body);
    }
}

/// A type's layout text, as the ABI records it and a `TypeRef` hashes it.
pub fn layout_hash(text: &str) -> [u8; 8] {
    hash8(text)
}
