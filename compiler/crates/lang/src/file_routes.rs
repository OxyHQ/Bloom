//! File routes (ADR 0010): a target's `routes:` folder (`.app("Shop", routes: "app")`) as the `Route` enum and the `RouteScreen` view an app
//! otherwise writes by hand. The toolchain writes them to `<target>/Routes.generated.bloom`, ordinary Bloom, so every backend reads the files
//! as it reads the hand-written form: one router.
//!
//! - `index.bloom` is its folder's address (`/` at the top: the stack's root), `settings.bloom` is `/settings`, `p/[id].bloom` is `/p/:id`,
//!   `@[handle].bloom` is `/@:handle`, `[...rest].bloom` is `/*rest`, a group `(tabs)/` adds no segment. `[[tab]]` is a value the address may leave
//!   off, a file or a folder with only such values under it (`clips/[[postId]]/[[mediaIndex]].bloom` is `/clips`, `/clips/42`, `/clips/42/1`).
//! - `_layout.bloom` is the view around every screen of its folder (its `let content: View`); `+not-found.bloom` is any address no other
//!   route names (`/*path`, tried last). `X.web.bloom` and its siblings are the same route on one platform (`X.tv.bloom` in the TV bundle).
//! - `_tabs.bloom` is a layout that stays: its folder's screens are its tabs (each case gets `@tab` with the folder's address), drawn in one
//!   arm of `RouteScreen` around `TabContent`, so the stack moving between two of them keeps the view and changes only the tab. It may take
//!   its folder's address values (`let username: String` in `@[username]/`).
//! - A route file declares one non-`private` view, its screen. The case is the screen's name without `Screen`, first letter lowercased; its
//!   values are the screen's stored properties without a default, in order. A screen that only draws `Redirect(to: "/")` is a redirect.
//!   `@reuse struct WatchScreen: View` gives its case `@reuse`: the screen stays for every address of the route (another one pushed is a new
//!   entry drawn by the same screen, whose values change in place). A value the path does not hold is the address's query, under its own name
//!   or the one `@query("screen")` gives it (its case's `@route("/login?screen=:startsAt")`): any name an address uses, a keyword included.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use crate::ast::{ExprKind, Item, ItemKind, Param, StmtKind, StrPart, TypeKind, ViewKind, Visibility};
use crate::package::Manifest;

/// The file the toolchain writes beside the routes folder.
pub const GENERATED: &str = "Routes.generated.bloom";

const PLATFORMS: [&str; 5] = ["native", "android", "ios", "web", "tv"];

/// A mistake in a routes folder: its code, the file, what is wrong and what to write.
#[derive(Debug, Clone, PartialEq)]
pub struct Problem {
    pub code: &'static str,
    pub file: PathBuf,
    pub message: String,
    pub help: String,
}

impl std::fmt::Display for Problem {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "error[{}]: {}: {}\n  help: {}", self.code, self.file.display(), self.message, self.help)
    }
}

fn problem(code: &'static str, file: &Path, message: impl Into<String>, help: impl Into<String>) -> Problem {
    Problem { code, file: file.to_path_buf(), message: message.into(), help: help.into() }
}

/// One segment of an address.
#[derive(Debug, Clone, PartialEq)]
enum Seg {
    Literal(String),
    /// `[id]`, `@[handle]`: a literal prefix and a value.
    Value {
        prefix: String,
        name: String,
    },
    /// `[...rest]`: the rest of the path.
    Rest(String),
    /// `[[tab]]`: a value the address may leave off (`/@:username/:tab` is `/@ada` and `/@ada/media`): a file, or a folder whose routes
    /// leave off only such values after it (`clips/[[postId]]/[[mediaIndex]].bloom` is `/clips`, `/clips/42` and `/clips/42/1`).
    Optional {
        prefix: String,
        name: String,
    },
}

impl Seg {
    fn pattern(&self) -> String {
        match self {
            Seg::Literal(text) => text.clone(),
            Seg::Value { prefix, name } | Seg::Optional { prefix, name } => format!("{prefix}:{name}"),
            Seg::Rest(name) => format!("*{name}"),
        }
    }

    /// What makes two addresses the same (the values' names aside).
    fn key(&self) -> String {
        match self {
            Seg::Literal(text) => text.clone(),
            // A value the address may leave off is a value where it is there (`shapes`).
            Seg::Value { prefix, .. } | Seg::Optional { prefix, .. } => format!("{prefix}:"),
            Seg::Rest(_) => "*".into(),
        }
    }
}

/// A query value's name as an address writes it (`screen`, `redirect-uri`): any text but `=`, `&`, `#`, `%`, `?`, `/` and a space.
pub fn is_query_name(text: &str) -> bool {
    !text.is_empty() && !text.contains(['=', '&', '#', '%', '?', '/', ' '])
}

fn is_name(text: &str) -> bool {
    text.chars().next().is_some_and(|c| c.is_ascii_alphabetic() || c == '_')
        && text.chars().all(|c| c.is_ascii_alphanumeric() || c == '_')
}

/// A folder's or a file's name as a segment: `None` for a group or `index`.
fn segment(name: &str) -> Result<Option<Seg>, String> {
    if name.starts_with('(') && name.ends_with(')') {
        return Ok(None);
    }
    if let Some(inner) = name.strip_prefix("[...").and_then(|n| n.strip_suffix(']')) {
        return if is_name(inner) {
            Ok(Some(Seg::Rest(inner.into())))
        } else {
            Err(format!("`{name}`: a catch-all is `[...name]`"))
        };
    }
    if let Some(inner) = name.strip_suffix("]]").and_then(|n| n.rsplit_once("[[")) {
        let (prefix, inner) = inner;
        if !is_name(inner) || prefix.contains([']', '[', ':', '*']) {
            return Err(format!("`{name}`: a value the address may leave off is `[[name]]`"));
        }
        return Ok(Some(Seg::Optional { prefix: prefix.into(), name: inner.into() }));
    }
    if let Some(open) = name.find('[') {
        let inner = name[open + 1..].strip_suffix(']').unwrap_or_default();
        let prefix = &name[..open];
        if !is_name(inner) || prefix.contains([']', ':', '*']) {
            return Err(format!(
                "`{name}`: a value is `[name]`, after a literal prefix at most (`@[handle]`)"
            ));
        }
        return Ok(Some(Seg::Value { prefix: prefix.into(), name: inner.into() }));
    }
    if name.is_empty() || name.contains([']', ':', '*', '?', '#', '%', ' ', '(', ')']) {
        return Err(format!("`{name}`: a segment is a literal, `[name]`, `@[name]` or `[...name]`"));
    }
    Ok(Some(Seg::Literal(name.into())))
}

/// A file's stem without its platform (`settings.web` is `settings`).
fn base_stem(stem: &str) -> (&str, Option<&str>) {
    for platform in PLATFORMS {
        if let Some(base) = stem.strip_suffix(&format!(".{platform}")) {
            return (base, Some(platform));
        }
    }
    (stem, None)
}

/// A screen or a layout: the file's one non-`private` view.
struct Declared {
    name: String,
    /// Its values: (label, type as written).
    values: Vec<(String, String)>,
    /// Whether it takes `content: View` (a layout's).
    content: bool,
    /// `Redirect(to: "/")` alone: where it sends.
    redirect: Option<String>,
    /// `@reuse struct WatchScreen: View`: its screen stays for every address of the route (the case's `@reuse`).
    reuse: bool,
    /// `@query("screen") let startsAt: String?`: the values whose name in the address's query is not their own, as (name, label).
    query: Vec<(String, String)>,
}

fn declared(file: &Path) -> Result<Declared, Problem> {
    let source = std::fs::read_to_string(file)
        .map_err(|e| problem("B0850", file, e.to_string(), "the routes folder is read by the toolchain"))?;
    let (ast, _, _) = crate::parse(&source, &file.to_string_lossy());
    let views: Vec<(&Item, &crate::ast::ViewDecl)> = ast
        .items
        .iter()
        .filter(|item| item.visibility != Visibility::Private)
        .filter_map(|item| match &item.kind {
            ItemKind::View(v) if v.kind == ViewKind::View => Some((item, v)),
            _ => None,
        })
        .collect();
    let [(item, view)] = views.as_slice() else {
        return Err(problem(
            "B0850",
            file,
            format!(
                "a route file declares one view that is not `private`, and this one declares {}",
                views.len()
            ),
            "declare its screen (`struct PostScreen: View { … }`) and make its helpers `private`",
        ));
    };
    let text = |p: &Param| {
        source.get(p.ty.span.start as usize..p.ty.span.end as usize).unwrap_or_default().trim().to_string()
    };
    let params = view.params.clone().unwrap_or_default();
    let mut values = Vec::new();
    let mut content = false;
    for p in &params {
        if p.name.name == "content"
            && matches!(&p.ty.kind, TypeKind::Named { name, .. } if name.name == "View")
        {
            content = true;
            continue;
        }
        if p.default.is_some() {
            continue;
        }
        if matches!(p.ty.kind, TypeKind::Fn { .. })
            || matches!(&p.ty.kind, TypeKind::Named { name, .. } if name.name == "View")
        {
            return Err(problem(
                "B0852",
                file,
                format!("`{}` of `{}` is no value an address can carry", p.name.name, view.name.name),
                "a screen's values are its address's (text, numbers, `Bool`, an enum with raw values); give this one a default",
            ));
        }
        values.push((p.name.name.clone(), text(p)));
    }
    let redirect = match view.body.stmts.as_slice() {
        [stmt] => match &stmt.kind {
            StmtKind::Expr(e) => match &e.kind {
                ExprKind::Call(call) if matches!(&call.callee.kind, ExprKind::Name(n) if n == "Redirect") => {
                    call.args.first().and_then(|a| match &a.value.kind {
                        ExprKind::Str { parts, .. } => parts
                            .iter()
                            .map(|p| if let StrPart::Text(t) = p { Some(t.as_str()) } else { None })
                            .collect::<Option<String>>(),
                        _ => None,
                    })
                }
                _ => None,
            },
            _ => None,
        },
        _ => None,
    };
    let reuse = item.modifiers.attrs.iter().any(|a| a.name.name == "reuse");
    // `@query("screen")`: the name the address's query gives a value (the parser checked the name).
    let mut query: Vec<(String, String)> = Vec::new();
    for member in view.surface.iter().flat_map(|body| body.members.iter()) {
        let (crate::ast::TypeMemberKind::Stored { name: prop, .. }, Some(attr)) =
            (&member.kind, member.modifiers.attrs.first().filter(|a| a.name.name == "query"))
        else {
            continue;
        };
        let Some(name) = attr.args.first().and_then(|a| match &a.value.kind {
            ExprKind::Str { parts, .. } => parts
                .iter()
                .map(|p| if let StrPart::Text(t) = p { Some(t.as_str()) } else { None })
                .collect::<Option<String>>(),
            _ => None,
        }) else {
            continue;
        };
        if !is_query_name(&name) {
            return Err(problem(
                "B0852",
                file,
                format!(
                    "`@query(\"{name}\")` on `{}`: a query value's name is its text in the address",
                    prop.name
                ),
                "write a name with no `=`, `&`, `#`, `%`, `?`, `/` or space: `@query(\"screen\")`",
            ));
        }
        if !values.iter().any(|(label, _)| *label == prop.name) {
            return Err(problem(
                "B0852",
                file,
                format!(
                    "`@query(\"{name}\")` is on `{}`, which is no value of `{}`'s address",
                    prop.name, view.name.name
                ),
                "a screen's values are its stored properties without a default: give it none, or remove `@query`",
            ));
        }
        query.push((name, prop.name.clone()));
    }
    // Each value reads a name of the query of its own: its label, or the name `@query` gives it.
    let mut read: Vec<&str> = Vec::new();
    for (label, _) in &values {
        let name = query.iter().find(|(_, l)| l == label).map_or(label.as_str(), |(n, _)| n.as_str());
        if read.contains(&name) {
            return Err(problem(
                "B0852",
                file,
                format!("two values of `{}` read the query's `{name}`", view.name.name),
                "each value reads a name of the address's query of its own: change one `@query(\"…\")`",
            ));
        }
        read.push(name);
    }
    Ok(Declared { name: view.name.name.clone(), values, content, redirect, reuse, query })
}

/// One route file (with its platform alternatives).
struct Route {
    file: PathBuf,
    segments: Vec<Seg>,
    screen: Declared,
    case: String,
    /// The layouts around it, outermost first: inside its tabs view when it is a tab.
    layouts: Vec<String>,
    not_found: bool,
    /// The `_tabs.bloom` whose tab it is (its place in [`Walk::tabs`]).
    tabs: Option<usize>,
}

/// A `_tabs.bloom`: the view around its folder's screens that stays while the stack moves between them, its `content` the tab in front.
struct Tabs {
    file: PathBuf,
    name: String,
    /// Its values, each one of its folder's address values: (label, type as written).
    values: Vec<(String, String)>,
    /// Its folder's address (`/@:username`): its tabs' `@tab`.
    pattern: String,
    /// The layouts around it, outermost first.
    layouts: Vec<String>,
}

/// A file's alternatives in a folder, by its base stem: the default first, then `native`, `android`, `ios`, `web`, `tv`.
fn alternatives(dir: &Path) -> (BTreeMap<String, Vec<PathBuf>>, Vec<PathBuf>) {
    let mut files: BTreeMap<String, Vec<(usize, PathBuf)>> = BTreeMap::new();
    let mut folders = Vec::new();
    let mut entries: Vec<PathBuf> =
        std::fs::read_dir(dir).into_iter().flatten().flatten().map(|e| e.path()).collect();
    entries.sort();
    for path in entries {
        let name = path.file_name().unwrap_or_default().to_string_lossy().into_owned();
        if name.starts_with('.') {
            continue;
        }
        if path.is_dir() {
            folders.push(path);
            continue;
        }
        let Some(stem) = name.strip_suffix(".bloom") else { continue };
        let (base, platform) = base_stem(stem);
        let order = platform.map_or(0, |p| 1 + PLATFORMS.iter().position(|x| *x == p).unwrap_or(0));
        files.entry(base.to_string()).or_default().push((order, path));
    }
    let files = files
        .into_iter()
        .map(|(stem, mut paths)| {
            paths.sort();
            (stem, paths.into_iter().map(|(_, p)| p).collect())
        })
        .collect();
    (files, folders)
}

/// Reads one alternative set: the same screen in each.
fn declared_all(paths: &[PathBuf]) -> Result<Declared, Problem> {
    let first = declared(&paths[0])?;
    for other in &paths[1..] {
        let alt = declared(other)?;
        if alt.name != first.name {
            return Err(problem(
                "B0850",
                other,
                format!(
                    "this platform's file declares `{}` and `{}` declares `{}`",
                    alt.name,
                    paths[0].display(),
                    first.name
                ),
                "the alternatives of a route declare one screen, with one name",
            ));
        }
    }
    Ok(first)
}

/// What a walk of the folder keeps beyond its routes.
#[derive(Default)]
struct Walk {
    /// The folder is a `bloom.json` app's `app/` (ADR 0012): its top `_layout.bloom` may be the app's root view.
    app_root: bool,
    /// That root view: a top `_layout.bloom` that takes no `content`, which draws the stack itself.
    root_view: Option<String>,
    /// The `_tabs.bloom` files, in the order they were found.
    tabs: Vec<Tabs>,
}

#[allow(clippy::too_many_arguments)]
fn walk(
    dir: &Path,
    segments: &[Seg],
    layouts: &[String],
    tabs: Option<usize>,
    out: &mut Vec<Route>,
    problems: &mut Vec<Problem>,
    state: &mut Walk,
) {
    let (files, folders) = alternatives(dir);
    let mut layouts = layouts.to_vec();
    let mut tabs = tabs;
    let top = segments.is_empty() && layouts.is_empty() && state.root_view.is_none();
    if let Some(paths) = files.get("_layout") {
        match declared_all(paths) {
            Ok(layout) if layout.content && layout.values.is_empty() => layouts.push(layout.name),
            Ok(layout) if state.app_root && top && !layout.content && layout.values.is_empty() => {
                state.root_view = Some(layout.name)
            }
            Ok(layout) => problems.push(problem(
                "B0853",
                &paths[0],
                format!("the layout `{}` takes `let content: View` and nothing else", layout.name),
                "write `let content: View` and draw `content` where its folder's screens go",
            )),
            Err(p) => problems.push(p),
        }
    }
    if let Some(paths) = files.get("_tabs") {
        let address: Vec<&str> = segments
            .iter()
            .filter_map(|s| match s {
                Seg::Value { name, .. } => Some(name.as_str()),
                _ => None,
            })
            .collect();
        match declared_all(paths) {
            _ if tabs.is_some() => problems.push(problem(
                "B0853",
                &paths[0],
                "this `_tabs.bloom` is inside the folder of another, whose tabs its screens already are",
                "keep one `_tabs.bloom` on the way to a screen: its folder's screens, and those of the folders under it, are its tabs",
            )),
            _ if files.contains_key("_layout") => problems.push(problem(
                "B0853",
                &paths[0],
                "this folder has a `_layout.bloom` and a `_tabs.bloom`",
                "a folder's screens have one view around them: draw the layout's part in the `_tabs.bloom`, or move one of them a folder up",
            )),
            Ok(view) if !view.content => problems.push(problem(
                "B0853",
                &paths[0],
                format!("the tabs view `{}` takes no `let content: View`", view.name),
                "write `let content: View` and draw `content` where the tab in front goes",
            )),
            Ok(view) => {
                if let Some((label, _)) = view.values.iter().find(|(label, _)| !address.contains(&label.as_str())) {
                    problems.push(problem(
                        "B0853",
                        &paths[0],
                        format!("the tabs view `{}` takes `{label}`, which its folder's address does not hold", view.name),
                        "a tabs view takes `content` and its folder's address values (`let username: String` in `@[username]/`); give the others a default",
                    ));
                } else {
                    let pattern: Vec<String> = segments.iter().map(Seg::pattern).collect();
                    state.tabs.push(Tabs {
                        file: paths[0].clone(),
                        name: view.name,
                        values: view.values,
                        pattern: format!("/{}", pattern.join("/")),
                        layouts: std::mem::take(&mut layouts),
                    });
                    tabs = Some(state.tabs.len() - 1);
                }
            }
            Err(p) => problems.push(p),
        }
    }
    for (stem, paths) in &files {
        let file = &paths[0];
        if stem == "_layout" || stem == "_tabs" {
            continue;
        }
        let not_found = stem == "+not-found";
        let mut here = segments.to_vec();
        if not_found {
            here.push(Seg::Rest("path".into()));
        } else if stem.starts_with(['_', '+']) {
            problems.push(problem(
                "B0850",
                file,
                format!("`{stem}` is no route file"),
                "a routes folder holds routes, `_layout.bloom`, `_tabs.bloom` and `+not-found.bloom`; move this file out of it",
            ));
            continue;
        } else if stem != "index" {
            match segment(stem) {
                Ok(seg) => here.extend(seg),
                Err(why) => {
                    problems.push(problem(
                        "B0850",
                        file,
                        why,
                        "name it `settings.bloom`, `[id].bloom`, `@[handle].bloom` or `[...rest].bloom`",
                    ));
                    continue;
                }
            }
        }
        if here.iter().rev().skip(1).any(|s| matches!(s, Seg::Rest(_))) {
            problems.push(problem(
                "B0850",
                file,
                "a catch-all is the address's last segment",
                "put no file or folder under a `[...rest]` folder",
            ));
            continue;
        }
        // A value the address may leave off (`[[postId]]/`) has only such values after it: the address leaves them off from its end
        // (`/clips`, `/clips/42`, `/clips/42/1` for `clips/[[postId]]/[[mediaIndex]].bloom`).
        if let Some(at) = here.iter().position(|s| matches!(s, Seg::Optional { .. }))
            && here[at..].iter().any(|s| !matches!(s, Seg::Optional { .. }))
        {
            problems.push(problem(
                "B0850",
                file,
                "a value the address may leave off has only such values after it",
                "under a `[[name]]` folder put `index.bloom` or `[[other]].bloom`, never a literal or a `[name]`",
            ));
            continue;
        }
        let screen = match declared_all(paths) {
            Ok(screen) => screen,
            Err(p) => {
                problems.push(p);
                continue;
            }
        };
        let case = case_name(&screen.name);
        // A redirect and `+not-found` are no tabs: neither is a screen of the tabs view.
        let tab = tabs.filter(|_| !not_found && screen.redirect.is_none());
        out.push(Route {
            file: file.clone(),
            segments: here,
            screen,
            case,
            layouts: layouts.clone(),
            not_found,
            tabs: tab,
        });
    }
    for folder in folders {
        let name = folder.file_name().unwrap_or_default().to_string_lossy().into_owned();
        match segment(&name) {
            Ok(seg) => {
                let mut here = segments.to_vec();
                here.extend(seg);
                walk(&folder, &here, &layouts, tabs, out, problems, state);
            }
            Err(why) => problems.push(problem(
                "B0850",
                &folder,
                why,
                "name the folder `settings`, `[id]`, `@[handle]`, `[...rest]` or a group `(name)`",
            )),
        }
    }
}

/// The addresses a route's segments name, as keys (the values' names aside): one, and one more for each value at its end that the address may leave
/// off (`clips/[[postId]]` is `/clips` and `/clips/:`).
fn shapes(segments: &[Seg]) -> Vec<Vec<String>> {
    let full: Vec<String> = segments.iter().map(Seg::key).collect();
    let optional = segments.iter().rev().take_while(|s| matches!(s, Seg::Optional { .. })).count();
    (0..=optional).map(|left| full[..full.len() - left].to_vec()).collect()
}

/// `PostScreen` is `post`, `P` is `p`.
fn case_name(screen: &str) -> String {
    let base = screen.strip_suffix("Screen").filter(|b| !b.is_empty()).unwrap_or(screen);
    let mut chars = base.chars();
    chars.next().map_or_else(String::new, |c| c.to_ascii_lowercase().to_string() + chars.as_str())
}

/// The generated source for the routes folder `dir` (`shown` is how its header names it), or what is wrong with it.
pub fn generate(dir: &Path, shown: &str) -> Result<String, Vec<Problem>> {
    generate_parts(dir, shown, false).map(|parts| format!("{}\n{}", parts.routes, parts.screen))
}

/// What a routes folder generates: the `Route` enum (with its header) and the `RouteScreen` view, apart, as a
/// `bloom.json` app writes them into the module `Routes` and into the app (ADR 0012).
#[derive(Debug, Clone, PartialEq)]
pub struct Parts {
    /// The header and `enum Route` (with the module imports its values' types need, for a `bloom.json` app).
    pub routes: String,
    /// `RouteScreen`.
    pub screen: String,
    /// The view of the top `_layout.bloom` that takes no `content`: the app's root view (`app_root` only).
    pub root_view: Option<String>,
    /// The case of the route at `/`.
    pub root_case: String,
}

/// [`generate`], apart. With `app_root`, the folder is a `bloom.json` app's `app/`: its top `_layout.bloom` may take no
/// `content` and be the app's root view, and the enum carries the module imports its values' types need.
pub fn generate_parts(dir: &Path, shown: &str, app_root: bool) -> Result<Parts, Vec<Problem>> {
    let (order, state) = ordered_routes(dir, shown, app_root)?;
    let order: Vec<&Route> = order.iter().collect();
    let (enum_text, screen) = emit(&order, &state.tabs, dir, shown, app_root, &|_| true);
    Ok(Parts { routes: enum_text, screen, root_view: state.root_view, root_case: order[0].case.clone() })
}

/// The TV bundle's `RouteScreen` (docs/tv.mdx §1): only the routes `patterns` names (`app.tv.routes`) are drawn, any other case is
/// nothing, so the files of the others are no part of the bundle ([`tv_left_out`]). The `Route` enum stays the app's: a link to a
/// screen the TV leaves out still compiles. The route at `/`, the stack's root, must be one of them.
pub fn generate_tv_screen(dir: &Path, shown: &str, patterns: &[String]) -> Result<String, Vec<Problem>> {
    let (order, state) = ordered_routes(dir, shown, true)?;
    let keep = |route: &Route| tv_keeps(patterns, &route_stem(dir, &route.file));
    if !keep(&order[0]) {
        return Err(vec![problem(
            "B0854",
            &order[0].file,
            "`app.tv.routes` leaves out `/`, the stack's root",
            "add the root's file (`index`) to `app.tv.routes`",
        )]);
    }
    let refs: Vec<&Route> = order.iter().collect();
    Ok(emit(&refs, &state.tabs, dir, shown, true, &keep).1)
}

/// The files of the routes folder `dir` the TV bundle leaves out (`app.tv.routes`): every alternative of a route `patterns` does not name,
/// and the `_layout` and `_tabs` files of a folder with no route it keeps.
pub fn tv_left_out(dir: &Path, patterns: &[String]) -> Vec<PathBuf> {
    let mut files = Vec::new();
    collect_files(dir, &mut files);
    let kept: Vec<String> = files
        .iter()
        .map(|f| route_stem(dir, f))
        .filter(|stem| !is_layout(stem) && tv_keeps(patterns, stem))
        .collect();
    files
        .into_iter()
        .filter(|file| {
            let stem = route_stem(dir, file);
            if is_layout(&stem) {
                let folder = stem.rsplit_once('/').map_or("", |(f, _)| f);
                !kept.iter().any(|k| folder.is_empty() || k.starts_with(&format!("{folder}/")))
            } else {
                !tv_keeps(patterns, &stem)
            }
        })
        .collect()
}

fn is_layout(stem: &str) -> bool {
    let name = stem.rsplit('/').next().unwrap_or(stem);
    name == "_layout" || name == "_tabs"
}

fn collect_files(dir: &Path, out: &mut Vec<PathBuf>) {
    let mut entries: Vec<PathBuf> =
        std::fs::read_dir(dir).into_iter().flatten().flatten().map(|e| e.path()).collect();
    entries.sort();
    for path in entries {
        if path.is_dir() {
            collect_files(&path, out);
        } else if path.extension().is_some_and(|e| e == "bloom") {
            out.push(path);
        }
    }
}

/// A route file's place in its folder without `.bloom` or its platform (`watch/[id]/[[mediaIndex]]`, `@[username]/(tabs)/_tabs`).
fn route_stem(dir: &Path, file: &Path) -> String {
    let relative = file.strip_prefix(dir).unwrap_or(file).to_string_lossy().replace('\\', "/");
    let stem = relative.strip_suffix(".bloom").unwrap_or(&relative);
    let (folder, name) = stem.rsplit_once('/').map_or(("", stem), |(f, n)| (f, n));
    let base = base_stem(name).0;
    if folder.is_empty() { base.to_string() } else { format!("{folder}/{base}") }
}

/// Whether a route's stem matches one of `patterns`: segments compared as written, `*` any one segment, `**` any number of them
/// (`watch/**`, `search/*`, `@[username]/(tabs)/watch`, `index`).
pub fn tv_keeps(patterns: &[String], stem: &str) -> bool {
    fn matches(pattern: &[&str], path: &[&str]) -> bool {
        match (pattern.first(), path.first()) {
            (None, None) => true,
            (Some(&"**"), _) => {
                matches(&pattern[1..], path) || (!path.is_empty() && matches(pattern, &path[1..]))
            }
            (Some(p), Some(s)) if *p == "*" || p == s => matches(&pattern[1..], &path[1..]),
            _ => false,
        }
    }
    let path: Vec<&str> = stem.split('/').collect();
    patterns.iter().any(|p| matches(&p.split('/').collect::<Vec<_>>(), &path))
}

/// The routes of `dir`, checked and ordered as `Route` lists them: the root first, the not-found routes last.
fn ordered_routes(dir: &Path, shown: &str, app_root: bool) -> Result<(Vec<Route>, Walk), Vec<Problem>> {
    let mut routes = Vec::new();
    let mut problems = Vec::new();
    let mut state = Walk { app_root, root_view: None, tabs: Vec::new() };
    walk(dir, &[], &[], None, &mut routes, &mut problems, &mut state);
    // Each address once (a route with values it may leave off is each of its addresses), each case once.
    for (i, route) in routes.iter().enumerate() {
        let mine = shapes(&route.segments);
        if let Some((other, key)) = routes[..i]
            .iter()
            .find_map(|o| shapes(&o.segments).into_iter().find(|k| mine.contains(k)).map(|k| (o, k)))
        {
            problems.push(problem(
                "B0851",
                &route.file,
                format!("this file and {} are both the address `/{}`", other.file.display(), key.join("/")),
                "an address names one screen: remove or rename one of them",
            ));
        } else if let Some(other) = routes[..i].iter().find(|o| o.case == route.case) {
            problems.push(problem(
                "B0851",
                &route.file,
                format!(
                    "`{}` and `{}` ({}) both name `Route.{}`",
                    route.screen.name,
                    other.screen.name,
                    other.file.display(),
                    route.case
                ),
                "rename one of the screens: a screen's name is its case's",
            ));
        }
    }
    // The values the address holds are the screen's.
    for route in &routes {
        let named = |name: &str| route.screen.values.iter().find(|(l, _)| l == name);
        for seg in &route.segments {
            let (Seg::Value { name, .. } | Seg::Rest(name) | Seg::Optional { name, .. }) = seg else {
                continue;
            };
            if route.not_found && named(name).is_none() {
                continue;
            }
            if let Some((query, _)) = route.screen.query.iter().find(|(_, label)| label == name) {
                problems.push(problem(
                    "B0852",
                    &route.file,
                    format!("`{name}` is the address's path value, never its query's `{query}`"),
                    format!("remove `@query(\"{query}\")` from `{name}`"),
                ));
                continue;
            }
            match (seg, named(name)) {
                (_, None) => problems.push(problem(
                    "B0852",
                    &route.file,
                    format!("the address holds `{name}`, which `{}` does not take", route.screen.name),
                    format!(
                        "add `let {name}: {}` to `{}`",
                        if matches!(seg, Seg::Rest(_)) { "[String]" } else { "String" },
                        route.screen.name
                    ),
                )),
                (Seg::Optional { .. }, Some((_, ty))) if !ty.trim_end().ends_with('?') => {
                    problems.push(problem(
                        "B0852",
                        &route.file,
                        format!("the address may leave `{name}` off, so it is Optional, not `{ty}`"),
                        format!("write `let {name}: {ty}?`"),
                    ))
                }
                (Seg::Rest(_), Some((_, ty))) if ty.replace(' ', "") != "[String]" => problems.push(problem(
                    "B0852",
                    &route.file,
                    format!("`{name}` is the rest of the address, so it is `[String]`, not `{ty}`"),
                    format!("write `let {name}: [String]`"),
                )),
                _ => {}
            }
        }
        if route.not_found && route.screen.values.iter().any(|(l, _)| l != "path") {
            problems.push(problem(
                "B0852",
                &route.file,
                format!("`{}` takes values no address gives it", route.screen.name),
                "the screen of `+not-found` takes nothing, or `let path: [String]` (the address's segments)",
            ));
        }
    }
    let root = routes.iter().position(|r| r.segments.is_empty() && !r.not_found);
    match root {
        None => problems.push(problem(
            "B0854",
            dir,
            "no route is at `/`, the stack's root",
            format!("add {shown}/index.bloom: its screen is the first one the app shows"),
        )),
        Some(at) if !routes[at].screen.values.is_empty() => problems.push(problem(
            "B0852",
            &routes[at].file,
            format!("`{}` is at `/`, the stack's root, which takes no values", routes[at].screen.name),
            "give its properties defaults, or move it to an address that holds them",
        )),
        _ => {}
    }
    if !problems.is_empty() {
        return Err(problems);
    }
    // The root first, the not-found routes last.
    let root = root.unwrap_or_default();
    let mut rest: Vec<Route> = Vec::new();
    let mut not_found: Vec<Route> = Vec::new();
    let mut first = None;
    for (i, route) in routes.into_iter().enumerate() {
        if i == root {
            first = Some(route);
        } else if route.not_found {
            not_found.push(route);
        } else {
            rest.push(route);
        }
    }
    let mut order: Vec<Route> = first.into_iter().collect();
    order.extend(rest);
    order.extend(not_found);
    Ok((order, state))
}

/// The views each case's arm of `RouteScreen` draws, outermost first: its folders' layouts, its tabs view and the layouts inside it,
/// and its screen. A web build puts each screen in a chunk of its own and loads the views of the routes the page's address names
/// before it draws the app (`bloom build web`).
#[derive(Debug, Default, Clone, PartialEq)]
pub struct RouteViews {
    /// The case of the route at `/`, the stack's root.
    pub root: String,
    /// Each case's views.
    pub views: BTreeMap<String, Vec<String>>,
}

/// [`RouteViews`] of a routes folder; a folder with problems names none (its build has already failed).
pub fn route_views(dir: &Path, app_root: bool) -> RouteViews {
    let mut routes = Vec::new();
    let mut problems = Vec::new();
    let mut state = Walk { app_root, root_view: None, tabs: Vec::new() };
    walk(dir, &[], &[], None, &mut routes, &mut problems, &mut state);
    if !problems.is_empty() {
        return RouteViews::default();
    }
    let root = routes
        .iter()
        .find(|r| r.segments.is_empty() && !r.not_found)
        .map(|r| r.case.clone())
        .unwrap_or_default();
    let views = routes
        .iter()
        .map(|route| {
            let mut views = Vec::new();
            if let Some(group) = route.tabs.and_then(|at| state.tabs.get(at)) {
                views.extend(group.layouts.iter().cloned());
                views.push(group.name.clone());
            }
            views.extend(route.layouts.iter().cloned());
            views.push(route.screen.name.clone());
            (route.case.clone(), views)
        })
        .collect();
    RouteViews { root, views }
}

const BUILTIN_VALUES: &[&str] = &["String", "Int", "Double", "Float", "Bool", "[String]"];

/// The `Route` enum of `routes` and its `RouteScreen`, which draws the routes `keep` takes (every other case draws nothing).
fn emit(
    routes: &[&Route],
    tabs: &[Tabs],
    dir: &Path,
    shown: &str,
    app_root: bool,
    keep: &dyn Fn(&Route) -> bool,
) -> (String, String) {
    // A value's type that is not the language's own is a module's: the enum imports the modules its route file imports.
    let mut imports: Vec<String> = Vec::new();
    if app_root {
        for route in routes {
            let custom = route
                .screen
                .values
                .iter()
                .any(|(_, ty)| !BUILTIN_VALUES.contains(&ty.trim_end_matches('?').trim()));
            if custom {
                let source = std::fs::read_to_string(&route.file).unwrap_or_default();
                for path in crate::layout::module_imports(&source) {
                    let line = format!("import {}\n", path.join("."));
                    if !imports.contains(&line) {
                        imports.push(line);
                    }
                }
            }
        }
    }
    let mut cases = String::new();
    let mut arms = String::new();
    let drawn: Vec<&Route> = routes.iter().copied().filter(|r| keep(r)).collect();
    for (i, route) in routes.iter().enumerate() {
        let relative =
            route.file.strip_prefix(dir).unwrap_or(&route.file).to_string_lossy().replace('\\', "/");
        cases.push_str(&format!("  /// {shown}/{relative}\n"));
        // The not-found route always holds its address; its screen may leave it.
        let mut values = route.screen.values.clone();
        if route.not_found && values.is_empty() {
            values.push(("path".into(), "[String]".into()));
        }
        if i > 0 {
            let pattern: Vec<String> = route.segments.iter().map(Seg::pattern).collect();
            // The query values the screen names (`@query("screen")`): `?screen=:startsAt`.
            let query: Vec<String> =
                route.screen.query.iter().map(|(name, label)| format!("{name}=:{label}")).collect();
            let query = if query.is_empty() { String::new() } else { format!("?{}", query.join("&")) };
            cases.push_str(&format!("  @route(\"/{}{query}\")\n", pattern.join("/")));
        }
        if let Some(to) = &route.screen.redirect {
            cases.push_str(&format!("  @redirect(\"{to}\")\n"));
        }
        if let Some(at) = route.tabs {
            cases.push_str(&format!("  @tab(\"{}\")\n", tab_address(tabs, at, dir)));
        }
        let labels: Vec<String> = values.iter().map(|(l, t)| format!("{l}: {t}")).collect();
        let payload = if labels.is_empty() { String::new() } else { format!("({})", labels.join(", ")) };
        if route.screen.reuse {
            cases.push_str("  @reuse\n");
        }
        cases.push_str(&format!("  case {}{payload}\n", route.case));
    }
    for (i, route) in drawn.iter().enumerate() {
        let (pattern, view) = arm(route);
        match route.tabs {
            // The tabs view's cases are one arm, the first time one of them comes: the view stays while the case changes, and draws the tab in front.
            Some(at) if drawn[..i].iter().any(|r| r.tabs == Some(at)) => {}
            Some(at) => {
                let group = &tabs[at];
                let names: Vec<String> =
                    drawn.iter().filter(|r| r.tabs == Some(at)).map(|r| format!(".{}", r.case)).collect();
                let args: Vec<String> = group
                    .values
                    .iter()
                    .map(|(label, _)| format!("{label}: {}(route)!", tabs_value_fn(group, label)))
                    .collect();
                let mut view = format!(
                    "{}({}) {{ TabContent(of: route) {{ tab in {}(route: tab) }} }}",
                    group.name,
                    args.join(", "),
                    tabs_page(group)
                );
                for layout in group.layouts.iter().rev() {
                    view = format!("{layout} {{ {view} }}");
                }
                arms.push_str(&format!("    case {}:\n      {view}\n", names.join(", ")));
            }
            None => arms.push_str(&format!("    case {pattern}:\n      {view}\n")),
        }
    }
    // Each tabs view's tab in front, and its values read from whichever of its cases the route is.
    let mut helpers = String::new();
    for (at, group) in tabs.iter().enumerate() {
        let members: Vec<&&Route> = drawn.iter().filter(|r| r.tabs == Some(at)).collect();
        if members.is_empty() {
            continue;
        }
        let relative =
            group.file.strip_prefix(dir).unwrap_or(&group.file).to_string_lossy().replace('\\', "/");
        let mut pages = String::new();
        for route in &members {
            let (pattern, view) = arm(route);
            pages.push_str(&format!("    case {pattern}:\n      {view}\n"));
        }
        helpers.push_str(&format!(
            "\n/// The tab of `{shown}/{relative}` in front.\nprivate struct {}: View {{\n  let route: Route\n\n  var body: some View {{\n    switch route {{\n{pages}    default:\n      EmptyView()\n    }}\n  }}\n}}\n",
            tabs_page(group)
        ));
        for (label, ty) in &group.values {
            let mut reads = String::new();
            for route in &members {
                let names: Vec<&str> = route
                    .screen
                    .values
                    .iter()
                    .map(|(l, _)| if l == label { l.as_str() } else { "_" })
                    .collect();
                reads.push_str(&format!(
                    "  case let .{}({}): return {label}\n",
                    route.case,
                    names.join(", ")
                ));
            }
            helpers.push_str(&format!(
                "\n/// `{label}` of `{shown}/{relative}`, from whichever of its tabs the route is.\nprivate func {}(_ route: Route) -> {ty}? {{\n  switch route {{\n{reads}  default: return none\n  }}\n}}\n",
                tabs_value_fn(group, label)
            ));
        }
    }
    let header = format!(
        "// Generated by bloom from {shown}/ (file routes, ADR 0010): written on every check and build, never edited.\n\n"
    );
    let imports = if imports.is_empty() { String::new() } else { format!("{}\n", imports.concat()) };
    // A screen this bundle leaves out (the TV's) is nothing.
    let rest = if drawn.len() < routes.len() { "    default:\n      EmptyView()\n" } else { "" };
    (
        format!(
            "{header}{imports}/// The app's screens: one case per file of `{shown}/`.\n\
             public enum Route: Routable {{\n{cases}}}\n"
        ),
        format!(
            "/// A route's screen, inside the layouts of its folders.\n\
             public struct RouteScreen: View {{\n  public let route: Route\n\n  public var body: some View {{\n    switch route {{\n{arms}{rest}    }}\n  }}\n}}\n{helpers}"
        ),
    )
}

/// A route's arm of a switch: its pattern (`let .post(id)`) and its screen inside its layouts.
fn arm(route: &Route) -> (String, String) {
    let args: Vec<String> = route.screen.values.iter().map(|(l, _)| format!("{l}: {l}")).collect();
    let mut view = format!("{}({})", route.screen.name, args.join(", "));
    for layout in route.layouts.iter().rev() {
        view = format!("{layout} {{ {view} }}");
    }
    let pattern = if route.screen.values.is_empty() {
        format!(".{}", route.case)
    } else {
        let names: Vec<&str> = route.screen.values.iter().map(|(l, _)| l.as_str()).collect();
        format!("let .{}({})", route.case, names.join(", "))
    };
    (pattern, view)
}

/// The `@tab` of a tabs view's cases: its folder's address (`/@:username`), which names the one screen the stack keeps while it moves between them. A
/// group adds no segment, so two `_tabs.bloom` in sibling groups (`@[username]/(tabs)/` and `@[username]/(connections)/`) have the same address and
/// would be one screen: going from `/@ada` to `/@ada/followers` would keep the profile's tabs view and draw no tab of its own. Each of those keeps its
/// groups as literal segments after the address (`/@:username/(connections)`): the key stays the screen's, its values filled in as before.
fn tab_address(tabs: &[Tabs], at: usize, dir: &Path) -> String {
    let group = &tabs[at];
    if !tabs.iter().enumerate().any(|(i, other)| i != at && other.pattern == group.pattern) {
        return group.pattern.clone();
    }
    let folder = group.file.parent().unwrap_or(dir);
    let groups: Vec<String> = folder
        .strip_prefix(dir)
        .unwrap_or(folder)
        .components()
        .map(|c| c.as_os_str().to_string_lossy().into_owned())
        .filter(|name| name.starts_with('(') && name.ends_with(')'))
        .collect();
    if groups.is_empty() {
        return group.pattern.clone();
    }
    let base = group.pattern.trim_end_matches('/');
    format!("{base}/{}", groups.join("/"))
}

/// The generated view that draws a tabs view's tab in front (`TabsOfProfileTabs`).
fn tabs_page(group: &Tabs) -> String {
    format!("TabsOf{}", group.name)
}

/// The generated function that reads one of a tabs view's values from its route (`tabsOfProfileTabsUsername`).
fn tabs_value_fn(group: &Tabs, label: &str) -> String {
    let mut chars = label.chars();
    let upper =
        chars.next().map_or_else(String::new, |c| c.to_ascii_uppercase().to_string() + chars.as_str());
    format!("tabsOf{}{upper}", group.name)
}

/// Writes the generated file of every target of the package at `root` that has `routes:`, when it changed. What is wrong is returned and nothing is
/// written for that target. A `bloom.json` app (ADR 0012) gets two files under `.bloom/routes/`: the `Route` enum, the module `Routes` any module
/// imports, and `RouteScreen` with the app's root view `App`, part of the app. It writes the module `BuildConfig` too
/// (`crate::build_config`), from `bloom.json`'s `config`.
pub fn sync(root: &Path, manifest: &Manifest) -> Vec<Problem> {
    // The build's configuration is written from the manifest beside the routes, by every caller of this one sync.
    let mut problems = crate::build_config::sync(root, manifest);
    for (index, target) in manifest.targets.iter().enumerate() {
        let Some(routes) = &target.routes else { continue };
        let target_dir = root.join(target.dir());
        let dir = target_dir.join(routes);
        let shown = Path::new(&target.dir()).join(routes).to_string_lossy().replace('\\', "/");
        let shown = shown.strip_prefix("./").unwrap_or(&shown).to_string();
        if !dir.is_dir() {
            problems.push(problem(
                "B0850",
                &dir,
                format!("`{}` declares `routes: \"{routes}\"` and there is no such folder", target.name),
                format!("create {shown}/index.bloom, the first screen"),
            ));
            continue;
        }
        let write = |out: PathBuf, text: String, problems: &mut Vec<Problem>| {
            if std::fs::read_to_string(&out).ok().as_deref() == Some(text.as_str()) {
                return;
            }
            if let Some(parent) = out.parent() {
                let _ = std::fs::create_dir_all(parent);
            }
            match std::fs::write(&out, &text) {
                Ok(()) => crate::ts::files_changed(),
                Err(e) => {
                    problems.push(problem("B0850", &out, e.to_string(), "the toolchain writes this file"))
                }
            }
        };
        // The TV bundle's screen, where the app names the routes the TV draws; else none (a list taken away takes its file).
        let tv_screen = root.join(crate::layout::SCREEN_TV_FILE);
        let tv = manifest.app.tv.as_ref().filter(|tv| manifest.layout && !tv.routes.is_empty());
        if tv.is_none() && tv_screen.is_file() && std::fs::remove_file(&tv_screen).is_ok() {
            crate::ts::files_changed();
        }
        let generated = if manifest.layout {
            generate_parts(&dir, &shown, true).and_then(|parts| {
                let header = parts.routes.split("\n\n").next().unwrap_or_default().to_string();
                let root_view = app_view(root, manifest, index).is_none().then(|| match &parts.root_view {
                    Some(view) => format!("{view}()"),
                    None => format!("NavigationStack(root: Route.{}) {{ route in RouteScreen(route: route) }}", parts.root_case),
                });
                let app = root_view.map_or(String::new(), |body| {
                    format!(
                        "\n/// The app's root view: {}.\npublic struct App: View {{\n  public var body: some View {{\n    {body}\n  }}\n}}\n",
                        if parts.root_view.is_some() { format!("`{shown}/_layout.bloom`") } else { "the routes' stack".to_string() }
                    )
                });
                let mut files = vec![
                    (root.join(crate::layout::ROUTE_FILE), parts.routes),
                    (
                        root.join(crate::layout::SCREEN_FILE),
                        format!("{header}\n\nimport {}\n\n{}{app}", crate::layout::ROUTES_MODULE, parts.screen),
                    ),
                ];
                if let Some(tv) = tv {
                    let screen = generate_tv_screen(&dir, &shown, &tv.routes)?;
                    files.push((
                        tv_screen.clone(),
                        format!("{header}\n\nimport {}\n\n{screen}{app}", crate::layout::ROUTES_MODULE),
                    ));
                }
                Ok(files)
            })
        } else {
            generate(&dir, &shown).map(|text| vec![(target_dir.join(GENERATED), text)])
        };
        match generated {
            Ok(files) => {
                for (out, text) in files {
                    write(out, text, &mut problems);
                }
            }
            Err(found) => problems.extend(found.into_iter().map(|mut p| {
                p.file = p.file.strip_prefix(root).map(Path::to_path_buf).unwrap_or(p.file);
                p
            })),
        }
    }
    problems
}

/// The app's own root view, when a file of target `index` declares one: `App`, or `<Name>App`.
fn app_view(root: &Path, manifest: &Manifest, index: usize) -> Option<String> {
    let target = &manifest.targets[index];
    let names = ["App".to_string(), format!("{}App", target.name)];
    let files = manifest.own_files(root, index, crate::layout::walk(&root.join(target.dir())));
    // The generated screens are not the app's own: either may hold the `App` the toolchain writes.
    files
        .iter()
        .filter(|f| !f.ends_with(crate::layout::SCREEN_FILE) && !f.ends_with(crate::layout::SCREEN_TV_FILE))
        .find_map(|file| {
            let source = std::fs::read_to_string(file).ok()?;
            source.lines().find_map(|line| {
                let line = line.trim_start();
                let line = line.strip_prefix("public ").unwrap_or(line);
                let rest = line.strip_prefix("struct ")?;
                names
                    .iter()
                    .find(|n| {
                        rest.strip_prefix(n.as_str()).is_some_and(|r| r.trim_start().starts_with([':', '<']))
                    })
                    .cloned()
            })
        })
}

/// Whether `file` is in a routes folder of the package at `root` (a save there may change the generated file).
pub fn in_routes(root: &Path, manifest: &Manifest, file: &Path) -> bool {
    manifest
        .targets
        .iter()
        .filter_map(|t| t.routes.as_ref().map(|r| crate::modules::absolute(&root.join(t.dir()).join(r))))
        .any(|dir| crate::modules::absolute(file).starts_with(dir))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_tv_bundle_keeps_the_routes_it_names_and_their_folders_views() {
        let keep = |stem: &str| {
            tv_keeps(&["index".into(), "watch/**".into(), "@[username]/(tabs)/watch".into()], stem)
        };
        assert!(
            keep("index")
                && keep("watch/index")
                && keep("watch/[id]/[[mediaIndex]]")
                && keep("@[username]/(tabs)/watch")
        );
        assert!(!keep("camera") && !keep("@[username]/(tabs)/index") && !keep("watchlist"));
        assert!(
            tv_keeps(&["search/*".into()], "search/[[query]]")
                && !tv_keeps(&["search/*".into()], "search/a/b")
        );

        let dir = std::env::temp_dir().join(format!("bloom-tv-routes-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let screen = |name: &str| {
            format!("struct {name}: View {{\n  var body: some View {{ Text(\"{name}\") }}\n}}\n")
        };
        for (file, text) in [
            ("index.bloom", screen("HomeScreen")),
            ("camera.bloom", screen("CameraScreen")),
            (
                "watch/[id].bloom",
                "struct WatchScreen: View {\n  let id: String\n  var body: some View { Text(id) }\n}\n"
                    .to_string(),
            ),
            (
                "watch/[id].tv.bloom",
                "struct WatchScreen: View {\n  let id: String\n  var body: some View { Text(id) }\n}\n"
                    .to_string(),
            ),
            (
                "settings/_layout.bloom",
                "struct SettingsLayout: View {\n  let content: View\n  var body: some View { content }\n}\n"
                    .to_string(),
            ),
            ("settings/index.bloom", screen("SettingsScreen")),
        ] {
            let path = dir.join(file);
            std::fs::create_dir_all(path.parent().unwrap()).unwrap();
            std::fs::write(path, text).unwrap();
        }
        let patterns = vec!["index".to_string(), "watch/*".to_string()];
        let left: Vec<String> = tv_left_out(&dir, &patterns)
            .iter()
            .map(|f| f.strip_prefix(&dir).unwrap().to_string_lossy().into_owned())
            .collect();
        assert_eq!(left, ["camera.bloom", "settings/_layout.bloom", "settings/index.bloom"]);
        let tv = generate_tv_screen(&dir, "app", &patterns).unwrap();
        assert!(tv.contains("case let .watch(id):") && tv.contains("case .home:"), "{tv}");
        assert!(!tv.contains("CameraScreen") && !tv.contains("SettingsScreen"), "{tv}");
        assert!(tv.contains("    default:\n      EmptyView()"), "{tv}");
        let all = generate_parts(&dir, "app", true).unwrap();
        assert!(all.screen.contains("CameraScreen") && !all.screen.contains("default:"), "{}", all.screen);
        let rootless = generate_tv_screen(&dir, "app", &["watch/*".to_string()]).unwrap_err();
        assert!(rootless[0].message.contains("leaves out `/`"), "{rootless:?}");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn names_are_segments() {
        assert_eq!(segment("(tabs)"), Ok(None));
        assert_eq!(segment("[id]"), Ok(Some(Seg::Value { prefix: String::new(), name: "id".into() })));
        assert_eq!(segment("@[handle]"), Ok(Some(Seg::Value { prefix: "@".into(), name: "handle".into() })));
        assert_eq!(segment("[...rest]"), Ok(Some(Seg::Rest("rest".into()))));
        assert_eq!(segment("trend-graph"), Ok(Some(Seg::Literal("trend-graph".into()))));
        assert!(segment("[a]b").is_err());
        assert!(segment("a:b").is_err());
        assert_eq!(base_stem("[id].web"), ("[id]", Some("web")));
        assert_eq!(case_name("PostScreen"), "post");
        assert_eq!(case_name("Screen"), "screen");
        assert_eq!(case_name("P"), "p");
    }
}
