//! `NavigationStack`'s route table, from the module graph (ADR 0002, section 3: `BloomUI`).
//!
//! The app's root view names its routes once: `NavigationStack(root: Route.feed, tabs: […],
//! sheets: […]) { route in … }`, over a `Routable` enum declared in any module of the
//! package. `bloom build` reads that enum and writes the router's table from it: each case
//! is a route, its associated values the route's typed parameters (`case post(id: String)`
//! is `/post/<id>`), so a deep link or a web URL opens the screen the stack's `destination`
//! draws for that case.
//!
//! - A Bloom build (`bloom build android`) installs the Bloom router (`stdlib/Bloom/router.ts`,
//!   over react-native-screens) with the table as its spec: `router_spec`. No file routes.
//! - The Expo path (the web, `--with-expo`) writes expo-router's file routes from the table
//!   (`.bloom/build/app/`): `write_routes`.

use std::collections::BTreeMap;
use std::path::Path;

use bloom_lang::analysis::{Node, walk_file};
use bloom_lang::ast::*;
use bloom_lang::package::TargetKind;
use bloom_lang::route_path::{self, Segment};

use crate::project::{Package, write};

/// One case of the routes enum.
#[derive(Debug, Clone, PartialEq)]
pub struct Case {
    pub name: String,
    /// Its associated values: (label, type name), in order.
    pub params: Vec<(String, String)>,
    /// Its `@path("@{username}/{tab}")`, as written (the checker checks it: B0703-B0707).
    pub path: Option<String>,
}

/// A page of the tab bar.
#[derive(Debug, Clone, PartialEq)]
pub struct Tab {
    pub case: String,
    pub title: String,
    pub icon: String,
}

/// The app's navigation, as its root view declares it.
#[derive(Debug, Clone, PartialEq)]
pub struct Table {
    pub enum_name: String,
    pub cases: Vec<Case>,
    pub root: String,
    pub sheets: Vec<String>,
    pub tabs: Vec<Tab>,
}

/// A case's path segment: its name in kebab-case, a run of capitals one word (`trendGraph` is
/// `trend-graph`, `openURL` is `open-url`), as every router table spells it (the Kotlin host's too).
pub fn segment(name: &str) -> String {
    route_path::kebab(name)
}

impl Case {
    /// Whether its last associated value is Optional: the path may leave it off
    /// (`case search(query: String?)` is `/search` and `/search/<query>`).
    fn optional_last(&self) -> bool {
        self.params.last().is_some_and(|(_, ty)| ty.ends_with('?'))
    }

    /// Its path's segments: its `@path`, else its kebab name and a segment for each value.
    fn segments(&self) -> Vec<Segment> {
        self.path.as_deref().and_then(|p| route_path::parse(p).ok()).unwrap_or_else(|| {
            route_path::default_template(&self.name, self.params.iter().map(|(l, _)| l.as_str()))
        })
    }

    /// A route file's path under `app/` for `segments`, without its extension: `post/[id]`. A
    /// value with literal text around it (`@{username}`) is the whole segment's parameter
    /// (`[username]`, expo-router has no partial one): its file checks and strips the text.
    fn file_of(segments: &[Segment]) -> String {
        segments
            .iter()
            .map(|s| match &s.label {
                Some(label) => format!("[{label}]"),
                None => s.prefix.clone(),
            })
            .collect::<Vec<_>>()
            .join("/")
    }

    /// The route file's path under `app/`, without its extension: `post/[id]`.
    fn file(&self) -> String {
        Self::file_of(&self.segments())
    }

    /// Its route files: [`Case::file`], and, when its last value is Optional, the path without it.
    fn files(&self) -> Vec<String> {
        let segments = self.segments();
        let mut out = vec![Self::file_of(&segments)];
        if self.optional_last() {
            out.push(Self::file_of(&segments[..segments.len() - 1]));
        }
        out
    }

    /// The literal text around each value its path holds with some (`username: ["@", ""]`), as
    /// `routeScreen`'s second argument; empty when there is none.
    fn affixes(&self) -> String {
        let entries: Vec<String> = self
            .segments()
            .iter()
            .filter_map(|s| {
                let label = s.label.as_ref()?;
                (!s.prefix.is_empty() || !s.suffix.is_empty())
                    .then(|| format!("{}: [{}, {}]", quote(label), quote(&s.prefix), quote(&s.suffix)))
            })
            .collect();
        if entries.is_empty() { String::new() } else { format!(", {{ {} }}", entries.join(", ")) }
    }

    /// Its labels in the route table: an Optional last one marked `?` (`["query?"]`).
    fn labels(&self) -> Vec<String> {
        let last = self.params.len().saturating_sub(1);
        self.params
            .iter()
            .enumerate()
            .map(
                |(i, (l, _))| {
                    if i == last && self.optional_last() { quote(&format!("{l}?")) } else { quote(l) }
                },
            )
            .collect()
    }
}

/// A case named in an argument: `Route.feed`, `.feed`.
fn case_name(e: &Expr) -> Option<String> {
    match &e.kind {
        ExprKind::Field(_, member) | ExprKind::ImplicitMember(member) => Some(member.name.clone()),
        ExprKind::Paren(inner) => case_name(inner),
        _ => None,
    }
}

fn enum_of(e: &Expr) -> Option<String> {
    match &e.kind {
        ExprKind::Field(object, _) => match &object.kind {
            ExprKind::Name(n) => Some(n.clone()),
            _ => None,
        },
        _ => None,
    }
}

fn string(e: &Expr) -> Option<String> {
    match &e.kind {
        ExprKind::Str { parts, .. } => {
            let mut out = String::new();
            for part in parts {
                match part {
                    StrPart::Text(t) => out.push_str(t),
                    _ => return None,
                }
            }
            Some(out)
        }
        _ => None,
    }
}

fn type_name(t: &TypeExpr) -> String {
    match &t.kind {
        TypeKind::Named { name, .. } => name.name.clone(),
        TypeKind::Optional(inner) => format!("{}?", type_name(inner)),
        _ => String::new(),
    }
}

/// The `NavigationStack(…)` call's arguments, from the app target's files.
struct Call {
    root: Expr,
    sheets: Vec<Expr>,
    tabs: Vec<Expr>,
    file: std::path::PathBuf,
}

fn list(e: Option<&Arg>) -> Vec<Expr> {
    match e.map(|a| &a.value.kind) {
        Some(ExprKind::List(xs)) => xs.clone(),
        _ => Vec::new(),
    }
}

fn find_call(package: &Package) -> Option<Call> {
    let app = *package.targets_of(|k| matches!(k, TargetKind::App)).first()?;
    for file in package.files(app) {
        let source = std::fs::read_to_string(&file).unwrap_or_default();
        let (ast, _, _) = bloom_lang::parse(&source, "");
        let mut found = None;
        walk_file(&ast, &mut |node| {
            if found.is_some() {
                return;
            }
            let Node::Expr(e) = node else { return };
            let ExprKind::Call(c) = &e.kind else { return };
            if !matches!(&c.callee.kind, ExprKind::Name(n) if n == "NavigationStack") {
                return;
            }
            let arg = |label: &str| c.args.iter().find(|a| a.label.as_ref().is_some_and(|l| l.name == label));
            if let Some(root) = arg("root") {
                found = Some(Call {
                    root: root.value.clone(),
                    sheets: list(arg("sheets")),
                    tabs: list(arg("tabs")),
                    file: file.clone(),
                });
            }
        });
        if found.is_some() {
            return found;
        }
    }
    None
}

/// Every enum of the package, by name: its cases.
fn enums(package: &Package) -> BTreeMap<String, Vec<Case>> {
    let mut out = BTreeMap::new();
    for index in 0..package.manifest.targets.len() {
        for file in package.files(index) {
            let source = std::fs::read_to_string(&file).unwrap_or_default();
            let (ast, _, _) = bloom_lang::parse(&source, "");
            for item in &ast.items {
                let ItemKind::Enum(e) = &item.kind else { continue };
                let cases = e
                    .variants
                    .iter()
                    .map(|v| Case {
                        path: v
                            .attrs
                            .iter()
                            .find(|a| a.name.name == "path")
                            .and_then(|a| a.args.first())
                            .and_then(|a| string(&a.value)),
                        name: v.name.name.clone(),
                        params: v
                            .payload
                            .iter()
                            .map(|p| {
                                (
                                    p.name.as_ref().map(|n| n.name.clone()).unwrap_or_default(),
                                    type_name(&p.ty),
                                )
                            })
                            .collect(),
                    })
                    .collect();
                out.insert(e.name.name.clone(), cases);
            }
        }
    }
    out
}

/// The app's route table, when its root view has a `NavigationStack`.
pub fn table(package: &Package) -> Result<Option<Table>, String> {
    let Some(call) = find_call(package) else { return Ok(None) };
    let at = call.file.display();
    let enum_name = enum_of(&call.root)
        .ok_or_else(|| format!("{at}: `NavigationStack(root:)` names its enum: `root: Route.home`"))?;
    let cases = enums(package).remove(&enum_name).ok_or_else(|| {
        format!("{at}: no enum `{enum_name}` in the package for `NavigationStack`'s routes")
    })?;
    let known = |name: &str| cases.iter().find(|c| c.name == name);
    let root = case_name(&call.root).unwrap_or_default();
    match known(&root) {
        Some(c) if c.params.is_empty() => {}
        Some(_) => {
            return Err(format!(
                "{at}: the root route `.{root}` has associated values; the root is a plain case"
            ));
        }
        None => return Err(format!("{at}: `{enum_name}` has no case `.{root}`")),
    }
    if known(&root).is_some_and(|c| c.path.is_some()) {
        return Err(format!("{at}: the root route `.{root}` is `/`: it takes no `@path`"));
    }
    let mut files: BTreeMap<String, &str> = BTreeMap::new();
    for case in &cases {
        if let Some(path) = &case.path {
            let labels: Vec<(String, bool)> =
                case.params.iter().map(|(l, ty)| (l.clone(), ty.ends_with('?'))).collect();
            if let Err(problem) =
                route_path::parse(path).and_then(|segments| route_path::check_labels(&segments, &labels))
            {
                return Err(format!(
                    "{at}: `{enum_name}.{}`'s `@path(\"{path}\")`: {}",
                    case.name, problem.message
                ));
            }
        }
        // Two cases in one expo-router file (`[username]` and `[slug]` side by side) would shadow
        // each other: the file's parameter name is not what tells them apart.
        if case.name != root {
            for file in case.files() {
                let key = file
                    .split('/')
                    .map(|s| if s.starts_with('[') { "[]" } else { s })
                    .collect::<Vec<_>>()
                    .join("/");
                if let Some(other) = files.insert(key, &case.name) {
                    return Err(format!(
                        "{at}: `{enum_name}.{other}` and `.{}` are the same route file `{file}`: give one its own literal path segment (`@path(\"…\")`)",
                        case.name
                    ));
                }
            }
        }
        if case.params.iter().any(|(label, _)| label.is_empty()) {
            return Err(format!(
                "{at}: `{enum_name}.{}`'s associated values need labels: they are its route's parameters (`case post(id: String)`)",
                case.name
            ));
        }
    }
    let mut sheets = Vec::new();
    for sheet in &call.sheets {
        let name =
            case_name(sheet).ok_or_else(|| format!("{at}: `sheets:` lists cases: `[Route.compose]`"))?;
        known(&name).ok_or_else(|| format!("{at}: `{enum_name}` has no case `.{name}`"))?;
        sheets.push(name);
    }
    let mut tabs = Vec::new();
    for tab in &call.tabs {
        let ExprKind::Call(c) = &tab.kind else {
            return Err(format!("{at}: `tabs:` lists `Tab(route:title:icon:)`s"));
        };
        let arg = |label: &str| c.args.iter().find(|a| a.label.as_ref().is_some_and(|l| l.name == label));
        let (Some(route), Some(title), Some(icon)) = (
            arg("route").and_then(|a| case_name(&a.value)),
            arg("title").and_then(|a| string(&a.value)),
            arg("icon").and_then(|a| string(&a.value)),
        ) else {
            return Err(format!("{at}: a tab is `Tab(route: Route.home, title: \"Home\", icon: \"home\")`"));
        };
        match known(&route) {
            Some(c) if c.params.is_empty() => {}
            _ => {
                return Err(format!(
                    "{at}: a tab's route is a plain case of `{enum_name}`: `.{route}` is not"
                ));
            }
        }
        let glyph = bloom_lang::bloomui::icon_component(&icon);
        if !bloom_lang::bloomui::icon_exists(&glyph) {
            return Err(format!(
                "{at}: the tab icon \"{icon}\" is not an icon of Bloom's set (no `{glyph}`)"
            ));
        }
        tabs.push(Tab { case: route, title, icon });
    }
    if !tabs.is_empty() && !tabs.iter().any(|t| t.case == root) {
        return Err(format!("{at}: with `tabs:`, the root `.{root}` is one of the tabs"));
    }
    Ok(Some(Table { enum_name, cases, root, sheets, tabs }))
}

fn quote(s: &str) -> String {
    crate::json::write(&crate::json::Value::String(s.to_string()))
}

/// The route's value from its URL's parameters (`p`): `{ tag: "post", id: p.id }`.
fn value_of(case: &Case) -> String {
    if case.params.is_empty() {
        return quote(&case.name);
    }
    let fields: Vec<String> = case
        .params
        .iter()
        .enumerate()
        .map(|(i, (label, ty))| {
            let raw = format!("p[{}]", quote(label));
            let base = ty.trim_end_matches('?');
            let mut value = match base {
                "Int" | "Double" | "Float" => format!("Number({raw})"),
                "Bool" => format!("{raw} === 'true'"),
                _ => format!("({raw} ?? '')"),
            };
            // An Optional last value the path left off is `none`.
            if i + 1 == case.params.len() && case.optional_last() {
                value = match base {
                    "Int" | "Double" | "Float" | "Bool" => {
                        format!("({raw} === undefined ? undefined : {value})")
                    }
                    _ => raw.clone(),
                };
            }
            format!("{}: {value}", quote(label))
        })
        .collect();
    format!("({{ tag: {}, {} }})", quote(&case.name), fields.join(", "))
}

/// The Expo path: writes expo-router's route files under `build/app/`, and returns the root
/// layout's registration. `std_routing` is the standard library's `routing-expo` from `app/`.
pub fn write_routes(build: &Path, std_routing: &str, table: &Table) -> Result<String, String> {
    let header =
        "// Generated by bloom from the app's NavigationStack: regenerated on every build, never edited.\n";
    let app = build.join("app");
    let _ = std::fs::remove_dir_all(&app);
    let tabbed = |name: &str| table.tabs.iter().any(|t| t.case == name);
    let depth = |file: &str| "../".repeat(file.matches('/').count());
    for case in &table.cases {
        let files = if case.name == table.root { vec!["index".to_string()] } else { case.files() };
        for file in files {
            let file = if tabbed(&case.name) { format!("(tabs)/{file}") } else { file };
            let routing = format!("{}{}", depth(&file), std_routing);
            let params = if case.params.is_empty() { "()" } else { "(p)" };
            write(
                &app.join(format!("{file}.js")),
                &format!(
                    "{header}import {{ screen }} from '@oxy.so/bloom-language/router';\nimport {{ routeScreen }} from '{routing}';\n\n// `{}.{}`\nexport default screen(routeScreen({params} => {}{}));\n",
                    table.enum_name,
                    case.name,
                    value_of(case),
                    case.affixes()
                ),
            )?;
        }
    }
    if !table.tabs.is_empty() {
        write(
            &app.join("(tabs)/_layout.js"),
            &format!(
                "{header}import {{ createElement }} from 'react';\nimport {{ View }} from 'react-native';\nimport {{ TabPagerBottomBar }} from '@oxy.so/bloom/tab-pager';\nimport {{ layout, TabView }} from '@oxy.so/bloom-language/router';\n\n// The tabs' pages (Bloom's tab pager), over the bar.\nconst Pages = layout(() => TabView());\n\nexport default function Tabs() {{\n  return createElement(View, {{ style: {{ flex: 1 }} }}, createElement(Pages), createElement(TabPagerBottomBar));\n}}\n"
            ),
        )?;
    }
    // The stack: the root (or the tabs), then every other route, sheets presented.
    let mut stack = vec![if table.tabs.is_empty() { quote("index") } else { quote("(tabs)") }];
    for case in &table.cases {
        if case.name == table.root || tabbed(&case.name) {
            continue;
        }
        for file in case.files() {
            if table.sheets.contains(&case.name) {
                stack.push(format!("Sheet({})", quote(&file)));
            } else {
                stack.push(quote(&file));
            }
        }
    }
    let routes: Vec<String> =
        table.cases.iter().map(|c| format!("{}: [{}]", quote(&c.name), c.labels().join(", "))).collect();
    Ok(format!(
        "const table = {{ root: {}, routes: {{ {} }}{} }};\nregisterNavigation({{\n  ...table,\n  navigator: layout(() => Stack({})),\n  driver: expoDriver(table),\n}});\n",
        quote(&table.root),
        routes.join(", "),
        paths(table),
        stack.join(", ")
    ))
}

/// The table's `paths`, the `@path` templates of the cases that have one (`, paths: { "profile":
/// "@{username}/{tab}" }`); nothing when no case does, and the router reads each case's default.
fn paths(table: &Table) -> String {
    let entries: Vec<String> = table
        .cases
        .iter()
        .filter_map(|c| c.path.as_ref().map(|p| format!("{}: {}", quote(&c.name), quote(p))))
        .collect();
    if entries.is_empty() { String::new() } else { format!(", paths: {{ {} }}", entries.join(", ")) }
}

/// The tab bar's glyph for a tab, and its filled shape when Bloom's set has one.
fn tab_icons(tab: &Tab) -> (String, Option<String>) {
    let icon = bloom_lang::bloomui::icon_component(&tab.icon);
    let fill = icon
        .strip_suffix("Line")
        .map(|base| format!("{base}Fill"))
        .filter(|f| bloom_lang::bloomui::icon_exists(f));
    (icon, fill)
}

/// A Bloom build: the Bloom router's spec (`stdlib/Bloom/router.ts`'s `RouterSpec`) as a JS
/// expression, and the icon components it names (each imported by the entry).
pub fn router_spec(table: &Table) -> (Vec<String>, String) {
    let mut icons = Vec::new();
    let routes: Vec<String> =
        table.cases.iter().map(|c| format!("{}: [{}]", quote(&c.name), c.labels().join(", "))).collect();
    let read: Vec<String> = table
        .cases
        .iter()
        .map(|c| {
            let params = if c.params.is_empty() { "()" } else { "(p)" };
            format!("    {}: {params} => {},", quote(&c.name), value_of(c))
        })
        .collect();
    let sheets: Vec<String> = table.sheets.iter().map(|s| quote(s)).collect();
    let tabs: Vec<String> = table
        .tabs
        .iter()
        .map(|t| {
            let (icon, fill) = tab_icons(t);
            icons.push(icon.clone());
            let active = match fill {
                Some(f) => {
                    icons.push(f.clone());
                    format!(", activeIcon: {f}")
                }
                None => String::new(),
            };
            format!("    {{ route: {}, title: {}, icon: {icon}{active} }},", quote(&t.case), quote(&t.title))
        })
        .collect();
    let tabs = if tabs.is_empty() { "[]".to_string() } else { format!("[\n{}\n  ]", tabs.join("\n")) };
    (
        icons,
        format!(
            "{{\n  root: {},\n  routes: {{ {} }}{},\n  sheets: [{}],\n  tabs: {tabs},\n  read: {{\n{}\n  }},\n}}",
            quote(&table.root),
            routes.join(", "),
            paths(table),
            sheets.join(", "),
            read.join("\n")
        ),
    )
}

/// The tab pager's destinations (its pages and the bar's items).
pub fn destinations(table: &Table) -> (Vec<String>, String) {
    let mut icons = Vec::new();
    let items: Vec<String> = table
        .tabs
        .iter()
        .map(|t| {
            let (icon, fill) = tab_icons(t);
            icons.push(icon.clone());
            let active = match &fill {
                Some(f) => {
                    icons.push(f.clone());
                    format!(", activeIcon: {f}")
                }
                None => String::new(),
            };
            let file =
                table.cases.iter().find(|c| c.name == t.case).map_or_else(|| segment(&t.case), Case::file);
            let name = if t.case == table.root { "index".to_string() } else { file.clone() };
            let href = if t.case == table.root { "/".to_string() } else { format!("/{file}") };
            format!(
                "  {{ name: {}, href: {}, label: {}, icon: {icon}{active}, page: true, bar: true }}",
                quote(&name),
                quote(&href),
                quote(&t.title)
            )
        })
        .collect();
    (icons, format!("[\n{},\n]", items.join(",\n")))
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;

    pub(crate) const APP: &str = r#"public enum Route: Routable {
  case feed
  case post(id: String, page: Int)
  case settings
  case compose
}

public struct App: View {
  var body: some View {
    NavigationStack(
      root: Route.feed,
      tabs: [
        Tab(route: Route.feed, title: "Home", icon: "home"),
        Tab(route: Route.settings, title: "Settings", icon: "settings"),
      ],
      sheets: [Route.compose]
    ) { route in
      switch route {
      case .feed: Text("Feed")
      case .post(let id, let page): Text("Post \(id) \(page)")
      case .settings: Text("Settings")
      case .compose: Text("Compose")
      }
    }
  }
}
"#;

    pub(crate) fn package(name: &str, app: &str) -> Package {
        let root = std::env::temp_dir().join(format!("bloom-nav-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(root.join("Sources/Shop")).unwrap();
        std::fs::write(root.join("Sources/Shop/App.bloom"), app).unwrap();
        let source =
            "let package = Package(name: \"Shop\", platforms: [.web, .android(26)], targets: [.app(\"Shop\")])".to_string();
        Package { root, manifest: bloom_lang::package::parse(&source, "x").unwrap(), source }
    }

    /// The routes enum is the router's route table: each case a file, its associated values
    /// the route's typed parameters, the tabs a group, the sheets presented.
    #[test]
    fn the_routes_enum_writes_the_route_files() {
        let package = package("routes", APP);
        let table = table(&package).unwrap().unwrap();
        assert_eq!(table.root, "feed");
        assert_eq!(table.sheets, ["compose"]);
        assert_eq!(table.tabs.len(), 2);
        crate::expo::generate(&package).unwrap();
        let app = package.build_dir().join("app");
        let read = |p: &str| std::fs::read_to_string(app.join(p)).unwrap_or_else(|_| panic!("no app/{p}"));
        assert!(read("(tabs)/index.js").contains("routeScreen(() => \"feed\")"));
        assert!(read("(tabs)/settings.js").contains("routeScreen(() => \"settings\")"));
        assert!(read("(tabs)/_layout.js").contains("TabView()"));
        let post = read("post/[id]/[page].js");
        assert!(
            post.contains("({ tag: \"post\", \"id\": (p[\"id\"] ?? ''), \"page\": Number(p[\"page\"]) })"),
            "{post}"
        );
        assert!(post.contains("from '../../../../std/Bloom/routing-expo'"), "{post}");
        assert!(read("compose.js").contains("\"compose\""));
        let root = read("_layout.js");
        assert!(
            root.contains(
                "navigator: layout(() => Stack(\"(tabs)\", \"post/[id]/[page]\", Sheet(\"compose\")))"
            ),
            "{root}"
        );
        assert!(
            root.contains(
                "routes: { \"feed\": [], \"post\": [\"id\", \"page\"], \"settings\": [], \"compose\": [] }"
            ),
            "{root}"
        );
        assert!(root.contains("import { RiHomeLine } from '@oxy.so/bloom/icons/RiHomeLine'"), "{root}");
        assert!(root.contains("name: \"settings\", href: \"/settings\", label: \"Settings\", icon: RiSettingsLine, page: true"), "{root}");
        assert!(root.contains("TabPagerProvider"), "{root}");
        // The tab bar's taps reach it through the gesture handler's root (Android drops them without).
        assert!(root.contains("createElement(\n    GestureHandlerRootView,"), "{root}");
        let index = std::fs::read_to_string(package.build_dir().join("index.js")).unwrap();
        assert_eq!(index.lines().last(), Some("import 'expo-router/entry';"));
        let app_json = std::fs::read_to_string(package.build_dir().join("app.json")).unwrap();
        assert!(app_json.contains("\"scheme\": \"shop\""), "{app_json}");
        let _ = std::fs::remove_dir_all(&package.root);
    }

    /// The one list both route tables hold to (the Kotlin host's RouteTable has the same cases): a
    /// case's segment is its name in kebab-case, and an Optional last value may be left off.
    #[test]
    fn a_multi_word_case_is_kebab_and_an_optional_last_value_may_be_absent() {
        let app = APP
            .replace("  case compose\n", "  case compose\n  case trendGraph\n  case search(query: String?)\n  case liveRoom(id: String, tab: String?)\n")
            .replace(
                "      case .compose: Text(\"Compose\")\n",
                "      case .compose: Text(\"Compose\")\n      case .trendGraph: Text(\"Trends\")\n      case .search(let q): Text(q ?? \"\")\n      case .liveRoom(let id, let tab): Text(id)\n",
            );
        let package = package("kebab", &app);
        let table = table(&package).unwrap().unwrap();
        assert_eq!(segment("trendGraph"), "trend-graph");
        assert_eq!(segment("liveRoom"), "live-room");
        assert_eq!(segment("p"), "p");
        crate::expo::generate(&package).unwrap();
        let app_dir = package.build_dir().join("app");
        let read =
            |p: &str| std::fs::read_to_string(app_dir.join(p)).unwrap_or_else(|_| panic!("no app/{p}"));
        assert!(read("trend-graph.js").contains("\"trendGraph\""));
        // An Optional last value: a route file with it and one without.
        assert!(read("search/[query].js").contains("({ tag: \"search\", \"query\": p[\"query\"] })"));
        assert!(read("search.js").contains("({ tag: \"search\", \"query\": p[\"query\"] })"));
        assert!(read("live-room/[id]/[tab].js").contains("\"tab\": p[\"tab\"]"));
        assert!(read("live-room/[id].js").contains("\"id\": (p[\"id\"] ?? '')"));
        let root = read("_layout.js");
        assert!(
            root.contains("\"trendGraph\": [], \"search\": [\"query?\"], \"liveRoom\": [\"id\", \"tab?\"]"),
            "{root}"
        );
        assert!(root.contains("\"search/[query]\", \"search\""), "{root}");
        let (_, spec) = router_spec(&table);
        assert!(spec.contains("\"search\": [\"query?\"]"), "{spec}");
        let _ = std::fs::remove_dir_all(&package.root);
    }

    /// `@path` (mention.org's profile links): the template's literal text around a value is the
    /// value's whole route file segment, which the file checks and strips; the tables carry the
    /// templates; a run of capitals is one word in a default path.
    #[test]
    fn a_case_path_template_writes_its_route_files_and_tables() {
        let app = APP
            .replace(
                "  case compose\n",
                "  case compose\n  @path(\"@{username}/{tab}\")\n  case profile(username: String, tab: String?)\n  @path(\"@{username}/connections/{list}\")\n  case connections(username: String, list: String)\n  case openURL(url: String)\n",
            )
            .replace(
                "      case .compose: Text(\"Compose\")\n",
                "      case .compose: Text(\"Compose\")\n      case .profile(let username, let tab): Text(username)\n      case .connections(let username, let list): Text(list)\n      case .openURL(let url): Text(url)\n",
            );
        let package = package("path", &app);
        let table = table(&package).unwrap().unwrap();
        assert_eq!(segment("openURL"), "open-url");
        crate::expo::generate(&package).unwrap();
        let app_dir = package.build_dir().join("app");
        let read =
            |p: &str| std::fs::read_to_string(app_dir.join(p)).unwrap_or_else(|_| panic!("no app/{p}"));
        let profile = read("[username]/[tab].js");
        assert!(profile.contains("{ \"username\": [\"@\", \"\"] }"), "{profile}");
        assert!(read("[username].js").contains("\"tab\": p[\"tab\"]"));
        assert!(read("[username]/connections/[list].js").contains("\"list\": (p[\"list\"] ?? '')"));
        assert!(!read("open-url/[url].js").contains("{ \""), "no affixes on a plain path");
        let root = read("_layout.js");
        assert!(
            root.contains(
                "paths: { \"profile\": \"@{username}/{tab}\", \"connections\": \"@{username}/connections/{list}\" }"
            ),
            "{root}"
        );
        let (_, spec) = router_spec(&table);
        assert!(spec.contains("paths: { \"profile\": \"@{username}/{tab}\""), "{spec}");
        let _ = std::fs::remove_dir_all(&package.root);

        // Two cases in one route file, and an `@path` on the root, are reported.
        let clash = app.replace("@path(\"@{username}/connections/{list}\")", "@path(\"+{username}/{list}\")");
        let error = super::table(&self::package("path-clash", &clash)).unwrap_err();
        assert!(error.contains("are the same route file `[username]/[list]`"), "{error}");
        let rooted = APP.replace("  case feed\n", "  @path(\"home\")\n  case feed\n");
        let error = super::table(&self::package("path-root", &rooted)).unwrap_err();
        assert!(error.contains("takes no `@path`"), "{error}");
    }

    #[test]
    fn a_route_without_labels_or_an_unknown_tab_icon_is_reported() {
        let unlabeled = APP.replace("case post(id: String, page: Int)", "case post(String)").replace(
            "case .post(let id, let page): Text(\"Post \\(id) \\(page)\")",
            "case .post(let id): Text(id)",
        );
        let package = package("unlabeled", &unlabeled);
        let error = table(&package).unwrap_err();
        assert!(error.contains("`Route.post`'s associated values need labels"), "{error}");
        let package = self::package("icon", &APP.replace("icon: \"settings\"", "icon: \"noSuchGlyph\""));
        let error = table(&package).unwrap_err();
        assert!(error.contains("\"noSuchGlyph\" is not an icon of Bloom's set"), "{error}");
    }
}
