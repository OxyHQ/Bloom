//! File routes (ADR 0010): a target's `routes:` folder (`.app("Shop", routes: "app")`) as the `Route` enum and the `RouteScreen` view an app
//! otherwise writes by hand. The toolchain writes them to `<target>/Routes.generated.bloom`, ordinary Bloom, so every backend reads the files
//! as it reads the hand-written form: one router.
//!
//! - `index.bloom` is its folder's address (`/` at the top: the stack's root), `settings.bloom` is `/settings`, `p/[id].bloom` is `/p/:id`,
//!   `@[handle].bloom` is `/@:handle`, `[...rest].bloom` is `/*rest`, a group `(tabs)/` adds no segment.
//! - `_layout.bloom` is the view around every screen of its folder (its `let content: View`); `+not-found.bloom` is any address no other
//!   route names (`/*path`, tried last). `X.web.bloom` and its siblings are the same route on one platform.
//! - A route file declares one non-`private` view, its screen. The case is the screen's name without `Screen`, first letter lowercased; its
//!   values are the screen's stored properties without a default, in order. A screen that only draws `Redirect(to: "/")` is a redirect.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use crate::ast::{ExprKind, Item, ItemKind, Param, StmtKind, StrPart, TypeKind, ViewKind, Visibility};
use crate::package::Manifest;

/// The file the toolchain writes beside the routes folder.
pub const GENERATED: &str = "Routes.generated.bloom";

const PLATFORMS: [&str; 4] = ["native", "android", "ios", "web"];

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
}

impl Seg {
    fn pattern(&self) -> String {
        match self {
            Seg::Literal(text) => text.clone(),
            Seg::Value { prefix, name } => format!("{prefix}:{name}"),
            Seg::Rest(name) => format!("*{name}"),
        }
    }

    /// What makes two addresses the same (the values' names aside).
    fn key(&self) -> String {
        match self {
            Seg::Literal(text) => text.clone(),
            Seg::Value { prefix, .. } => format!("{prefix}:"),
            Seg::Rest(_) => "*".into(),
        }
    }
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
    let [(_, view)] = views.as_slice() else {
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
    Ok(Declared { name: view.name.name.clone(), values, content, redirect })
}

/// One route file (with its platform alternatives).
struct Route {
    file: PathBuf,
    segments: Vec<Seg>,
    screen: Declared,
    case: String,
    /// The layouts around it, outermost first.
    layouts: Vec<String>,
    not_found: bool,
}

/// A file's alternatives in a folder, by its base stem: the default first, then `native`, `android`, `ios`, `web`.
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

fn walk(dir: &Path, segments: &[Seg], layouts: &[String], out: &mut Vec<Route>, problems: &mut Vec<Problem>) {
    let (files, folders) = alternatives(dir);
    let mut layouts = layouts.to_vec();
    if let Some(paths) = files.get("_layout") {
        match declared_all(paths) {
            Ok(layout) if layout.content && layout.values.is_empty() => layouts.push(layout.name),
            Ok(layout) => problems.push(problem(
                "B0853",
                &paths[0],
                format!("the layout `{}` takes `let content: View` and nothing else", layout.name),
                "write `let content: View` and draw `content` where its folder's screens go",
            )),
            Err(p) => problems.push(p),
        }
    }
    for (stem, paths) in &files {
        let file = &paths[0];
        if stem == "_layout" {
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
                "a routes folder holds routes, `_layout.bloom` and `+not-found.bloom`; move this file out of it",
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
        let screen = match declared_all(paths) {
            Ok(screen) => screen,
            Err(p) => {
                problems.push(p);
                continue;
            }
        };
        let case = case_name(&screen.name);
        out.push(Route {
            file: file.clone(),
            segments: here,
            screen,
            case,
            layouts: layouts.clone(),
            not_found,
        });
    }
    for folder in folders {
        let name = folder.file_name().unwrap_or_default().to_string_lossy().into_owned();
        match segment(&name) {
            Ok(seg) => {
                let mut here = segments.to_vec();
                here.extend(seg);
                walk(&folder, &here, &layouts, out, problems);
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

/// `PostScreen` is `post`, `P` is `p`.
fn case_name(screen: &str) -> String {
    let base = screen.strip_suffix("Screen").filter(|b| !b.is_empty()).unwrap_or(screen);
    let mut chars = base.chars();
    chars.next().map_or_else(String::new, |c| c.to_ascii_lowercase().to_string() + chars.as_str())
}

/// The generated source for the routes folder `dir` (`shown` is how its header names it), or what is wrong with it.
pub fn generate(dir: &Path, shown: &str) -> Result<String, Vec<Problem>> {
    let mut routes = Vec::new();
    let mut problems = Vec::new();
    walk(dir, &[], &[], &mut routes, &mut problems);
    // Each address once, each case once.
    for (i, route) in routes.iter().enumerate() {
        let key: Vec<String> = route.segments.iter().map(Seg::key).collect();
        if let Some(other) =
            routes[..i].iter().find(|o| o.segments.iter().map(Seg::key).collect::<Vec<_>>() == key)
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
            let (Seg::Value { name, .. } | Seg::Rest(name)) = seg else { continue };
            if route.not_found && named(name).is_none() {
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
    let mut order: Vec<&Route> = vec![&routes[root]];
    order.extend(routes.iter().enumerate().filter(|(i, r)| *i != root && !r.not_found).map(|(_, r)| r));
    order.extend(routes.iter().filter(|r| r.not_found));
    Ok(emit(&order, dir, shown))
}

fn emit(routes: &[&Route], dir: &Path, shown: &str) -> String {
    let mut cases = String::new();
    let mut arms = String::new();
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
            cases.push_str(&format!("  @route(\"/{}\")\n", pattern.join("/")));
        }
        if let Some(to) = &route.screen.redirect {
            cases.push_str(&format!("  @redirect(\"{to}\")\n"));
        }
        let labels: Vec<String> = values.iter().map(|(l, t)| format!("{l}: {t}")).collect();
        let payload = if labels.is_empty() { String::new() } else { format!("({})", labels.join(", ")) };
        cases.push_str(&format!("  case {}{payload}\n", route.case));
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
        arms.push_str(&format!("    case {pattern}:\n      {view}\n"));
    }
    format!(
        "// Generated by bloom from {shown}/ (file routes, ADR 0010): written on every check and build, never edited.\n\n\
         /// The app's screens: one case per file of `{shown}/`.\n\
         public enum Route: Routable {{\n{cases}}}\n\n\
         /// A route's screen, inside the layouts of its folders.\n\
         public struct RouteScreen: View {{\n  public let route: Route\n\n  public var body: some View {{\n    switch route {{\n{arms}    }}\n  }}\n}}\n"
    )
}

/// Writes the generated file of every target of the package at `root` that has `routes:`, when it changed. What is wrong is returned and nothing is
/// written for that target.
pub fn sync(root: &Path, manifest: &Manifest) -> Vec<Problem> {
    let mut problems = Vec::new();
    for target in &manifest.targets {
        let Some(routes) = &target.routes else { continue };
        let target_dir = root.join(target.dir());
        let dir = target_dir.join(routes);
        let shown = Path::new(&target.dir()).join(routes).to_string_lossy().replace('\\', "/");
        if !dir.is_dir() {
            problems.push(problem(
                "B0850",
                &dir,
                format!("`{}` declares `routes: \"{routes}\"` and there is no such folder", target.name),
                format!("create {shown}/index.bloom, the first screen"),
            ));
            continue;
        }
        match generate(&dir, &shown) {
            Ok(text) => {
                let out = target_dir.join(GENERATED);
                if std::fs::read_to_string(&out).ok().as_deref() != Some(text.as_str())
                    && let Err(e) = std::fs::write(&out, &text)
                {
                    problems.push(problem("B0850", &out, e.to_string(), "the toolchain writes this file"));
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
