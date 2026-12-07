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

use crate::project::{Package, write};

/// One case of the routes enum.
#[derive(Debug, Clone, PartialEq)]
pub struct Case {
    pub name: String,
    /// Its associated values: (label, type name), in order.
    pub params: Vec<(String, String)>,
    /// The address the case is served at when it is not its name and its values: its `@route("/@:handle/details")` (a `:label` is that
    /// value, the rest is as written, an `@` too). The Kotlin host, the DOM's navigator and the router's table read it.
    pub path: Option<String>,
    /// Where the case sends, when it has `@redirect("/")`: the case is an address, not a screen of its own, and the DOM's navigator replaces its entry with the route this path names
    /// once its screen has appeared. Kotlin reads none (no address bar: a deep link opens the case's own screen).
    pub redirect: Option<String>,
    /// The values an enum parameter (an enum with raw values) can take, as the text a path holds (its raw values): (label, values).
    pub one_of: Vec<(String, Vec<String>)>,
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
    /// The icon of the bar's action, when the app writes it as a literal (the DOM's navigator needs its glyph).
    pub action_icon: Option<String>,
}

/// A case's path segment: its name in kebab-case (`trendGraph` is `trend-graph`), as every
/// router table spells it (the Kotlin host's too).
pub fn segment(name: &str) -> String {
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

impl Case {
    /// Whether its last associated value is Optional: the path may leave it off
    /// (`case search(query: String?)` is `/search` and `/search/<query>`).
    fn optional_last(&self) -> bool {
        self.params.last().is_some_and(|(_, ty)| ty.ends_with('?'))
    }

    /// The route file's path under `app/`, without its extension: `post/[id]`.
    fn file(&self) -> String {
        let mut out = segment(&self.name);
        for (label, _) in &self.params {
            out.push_str(&format!("/[{label}]"));
        }
        out
    }

    /// Its route files: [`Case::file`], and, when its last value is Optional, the path without it.
    fn files(&self) -> Vec<String> {
        let mut out = vec![self.file()];
        if self.optional_last() {
            let mut short = segment(&self.name);
            for (label, _) in &self.params[..self.params.len() - 1] {
                short.push_str(&format!("/[{label}]"));
            }
            out.push(short);
        }
        out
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
        // A catch-all's value (`*rest`): the rest of the path.
        TypeKind::List(inner) => format!("[{}]", type_name(inner)),
        _ => String::new(),
    }
}

/// The `NavigationStack(…)` call's arguments, from the app target's files.
struct Call {
    root: Expr,
    sheets: Vec<Expr>,
    tabs: Vec<Expr>,
    action: Option<Expr>,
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
                    action: arg("action").map(|a| a.value.clone()),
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

/// The path a case's `@route("/@:handle")` gives it (its string literal), when it has one.
fn case_route(v: &Variant) -> Option<String> {
    literal(v.route.as_ref()?)
}

/// The path a case's `@redirect("/")` sends to (its string literal), when it has one.
fn case_redirect(v: &Variant) -> Option<String> {
    literal(v.redirect.as_ref()?)
}

fn literal(e: &Expr) -> Option<String> {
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

/// Every enum of the package, by name: its cases. A value that is an enum with raw values is its raw type (`String` or `Int`) in a case's
/// parameters: that is what a path holds of it.
fn enums(package: &Package) -> BTreeMap<String, Vec<Case>> {
    let mut parsed = Vec::new();
    for index in 0..package.manifest.targets.len() {
        for file in package.files(index) {
            let source = std::fs::read_to_string(&file).unwrap_or_default();
            parsed.push(bloom_lang::parse(&source, "").0);
        }
    }
    let mut raw: BTreeMap<String, String> = BTreeMap::new();
    let mut raw_values: BTreeMap<String, Vec<String>> = BTreeMap::new();
    for ast in &parsed {
        for item in &ast.items {
            let ItemKind::Enum(e) = &item.kind else { continue };
            let kind = e.conformances.iter().find_map(|c| match &c.kind {
                TypeKind::Named { name, .. } if matches!(name.name.as_str(), "String" | "Int") => {
                    Some(name.name.clone())
                }
                _ => None,
            });
            let Some(kind) = kind else { continue };
            // Each case's raw value as the text of a path segment: written, else its name (`String`) or the one before plus one (`Int`).
            let mut next = 0i64;
            let mut values = Vec::new();
            for v in &e.variants {
                let value = match (kind.as_str(), v.raw.as_ref().map(|r| &r.kind)) {
                    ("String", Some(ExprKind::Str { parts, .. })) => parts
                        .iter()
                        .filter_map(|p| if let StrPart::Text(t) = p { Some(t.as_str()) } else { None })
                        .collect(),
                    ("String", _) => v.name.name.clone(),
                    (_, Some(ExprKind::Int(n))) => {
                        next = *n;
                        n.to_string()
                    }
                    _ => next.to_string(),
                };
                next += 1;
                values.push(value);
            }
            raw.insert(e.name.name.clone(), kind);
            raw_values.insert(e.name.name.clone(), values);
        }
    }
    let param_type = |t: &TypeExpr| {
        let name = type_name(t);
        let optional = name.ends_with('?');
        match raw.get(name.trim_end_matches('?')) {
            Some(kind) => format!("{kind}{}", if optional { "?" } else { "" }),
            None => name,
        }
    };
    let mut out = BTreeMap::new();
    for ast in &parsed {
        for item in &ast.items {
            let ItemKind::Enum(e) = &item.kind else { continue };
            let cases = e
                .variants
                .iter()
                .map(|v| Case {
                    one_of: v
                        .payload
                        .iter()
                        .filter_map(|p| {
                            let values = raw_values.get(type_name(&p.ty).trim_end_matches('?'))?;
                            Some((p.name.as_ref()?.name.clone(), values.clone()))
                        })
                        .collect(),
                    path: case_route(v),
                    redirect: case_redirect(v),
                    name: v.name.name.clone(),
                    params: v
                        .payload
                        .iter()
                        .map(|p| {
                            (p.name.as_ref().map(|n| n.name.clone()).unwrap_or_default(), param_type(&p.ty))
                        })
                        .collect(),
                })
                .collect();
            out.insert(e.name.name.clone(), cases);
        }
    }
    out
}

/// The app's route table, when its root view has a `NavigationStack`.
pub fn table(package: &Package) -> Result<Option<Table>, String> {
    read(package, true)
}

/// [`table`] for a navigator that is handed the tabs, the sheets and the action as values when it
/// starts (the DOM's): a tab's title or icon the app computes is not an error, and only the
/// literal icons are returned (`Tab::icon`), for the glyphs the entry must import.
pub fn routes(package: &Package) -> Result<Option<Table>, String> {
    read(package, false)
}

fn read(package: &Package, strict: bool) -> Result<Option<Table>, String> {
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
    for case in &cases {
        if case.params.iter().any(|(label, _)| label.is_empty()) {
            return Err(format!(
                "{at}: `{enum_name}.{}`'s associated values need labels: they are its route's parameters (`case post(id: String)`)",
                case.name
            ));
        }
    }
    // A case's own address (`@route`) is the DOM's and the Kotlin host's: the router's and expo-router's tables name every case by its
    // name, so a build for them says so instead of serving the wrong URLs.
    if strict && let Some(case) = cases.iter().find(|c| c.path.is_some()) {
        return Err(format!(
            "{at}: `{enum_name}.{}` has a `@route`, which this build's router does not read (the web and the native Kotlin build do)",
            case.name
        ));
    }
    // A redirect is the DOM's (the navigator replaces the entry): the router's and expo-router's tables have no such case, and the Kotlin host draws the case's own screen.
    if strict && let Some(case) = cases.iter().find(|c| c.redirect.is_some()) {
        return Err(format!(
            "{at}: `{enum_name}.{}` has a `@redirect`, which this build's router does not read (the web does; the native Kotlin build draws the case's own screen)",
            case.name
        ));
    }
    let mut sheets = Vec::new();
    for sheet in &call.sheets {
        let Some(name) = case_name(sheet) else {
            if strict {
                return Err(format!("{at}: `sheets:` lists cases: `[Route.compose]`"));
            }
            continue;
        };
        if known(&name).is_none() {
            if strict {
                return Err(format!("{at}: `{enum_name}` has no case `.{name}`"));
            }
            continue;
        }
        sheets.push(name);
    }
    let mut tabs = Vec::new();
    for tab in &call.tabs {
        // `Tab(route:title:icon:).badge(…)`: the tab is the call at the foot of the chain (the badge is the tab's own, not the table's).
        let mut tab = tab;
        while let ExprKind::Call(outer) = &tab.kind
            && let ExprKind::Field(base, field) = &outer.callee.kind
            && field.name == "badge"
        {
            tab = base;
        }
        let ExprKind::Call(c) = &tab.kind else {
            if strict {
                return Err(format!("{at}: `tabs:` lists `Tab(route:title:icon:)`s"));
            }
            continue;
        };
        let arg = |label: &str| c.args.iter().find(|a| a.label.as_ref().is_some_and(|l| l.name == label));
        let route = arg("route").and_then(|a| case_name(&a.value));
        let title = arg("title").and_then(|a| string(&a.value));
        let icon = arg("icon").and_then(|a| string(&a.value));
        let (Some(route), Some(title), Some(icon)) = (route.clone(), title.clone(), icon.clone()) else {
            if strict {
                return Err(format!(
                    "{at}: a tab is `Tab(route: Route.home, title: \"Home\", icon: \"home\")`"
                ));
            }
            // A title the app computes: the navigator is handed it. The icon, when it is written, is the glyph to import.
            if let (Some(route), Some(icon)) = (route, icon) {
                tabs.push(Tab { case: route, title: title.unwrap_or_default(), icon });
            }
            continue;
        };
        if strict {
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
        }
        tabs.push(Tab { case: route, title, icon });
    }
    if strict && !tabs.is_empty() && !tabs.iter().any(|t| t.case == root) {
        return Err(format!("{at}: with `tabs:`, the root `.{root}` is one of the tabs"));
    }
    let action_icon = call.action.as_ref().and_then(|a| match &a.kind {
        ExprKind::Call(c) => c
            .args
            .iter()
            .find(|arg| arg.label.as_ref().is_some_and(|l| l.name == "icon"))
            .and_then(|arg| string(&arg.value)),
        _ => None,
    });
    Ok(Some(Table { enum_name, cases, root, sheets, tabs, action_icon }))
}

/// The table as the DOM runtime's `installRoutes` takes it (`src/dom/navigator.ts`): the root case, each
/// case's associated values (label and type, in order) and the tab bar's pages.
pub fn dom_table(table: &Table) -> String {
    use crate::json::{Value, object};
    let text = |s: &str| Value::String(s.to_string());
    let routes = table
        .cases
        .iter()
        .map(|c| {
            let params = c
                .params
                .iter()
                .map(|(label, ty)| {
                    let mut fields = vec![("label", text(label)), ("type", text(ty))];
                    if let Some((_, values)) = c.one_of.iter().find(|(l, _)| l == label) {
                        fields.push(("oneOf", Value::Array(values.iter().map(|v| text(v)).collect())));
                    }
                    Value::Object(fields.into_iter().map(|(k, v)| (k.to_string(), v)).collect())
                })
                .collect();
            (c.name.clone(), Value::Array(params))
        })
        .collect();
    let tabs = table
        .tabs
        .iter()
        .map(|t| object([("case", text(&t.case)), ("title", text(&t.title)), ("icon", text(&t.icon))]))
        .collect();
    let paths: Vec<(String, Value)> =
        table.cases.iter().filter_map(|c| c.path.as_ref().map(|p| (c.name.clone(), text(p)))).collect();
    let mut fields =
        vec![("root", text(&table.root)), ("routes", Value::Object(routes)), ("tabs", Value::Array(tabs))];
    if !paths.is_empty() {
        fields.push(("paths", Value::Object(paths.into_iter().collect())));
    }
    let redirects: Vec<(String, Value)> =
        table.cases.iter().filter_map(|c| c.redirect.as_ref().map(|r| (c.name.clone(), text(r)))).collect();
    if !redirects.is_empty() {
        fields.push(("redirects", Value::Object(redirects.into_iter().collect())));
    }
    crate::json::write(&Value::Object(fields.into_iter().map(|(k, v)| (k.to_string(), v)).collect()))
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
                    "{header}import {{ screen }} from '@oxy.so/bloom-language/router';\nimport {{ routeScreen }} from '{routing}';\n\n// `{}.{}`\nexport default screen(routeScreen({params} => {}));\n",
                    table.enum_name,
                    case.name,
                    value_of(case)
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
        "const table = {{ root: {}, routes: {{ {} }} }};\nregisterNavigation({{\n  ...table,\n  navigator: layout(() => Stack({})),\n  driver: expoDriver(table),\n}});\n",
        quote(&table.root),
        routes.join(", "),
        stack.join(", ")
    ))
}

/// The tab bar's glyph for a tab, and its filled shape when Bloom's set has one.
fn tab_icons(tab: &Tab) -> (String, Option<String>) {
    let icon = bloom_lang::bloomui::icon_component(&tab.icon);
    let fill = bloom_lang::bloomui::selected_tab_glyph(&icon);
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
            "{{\n  root: {},\n  routes: {{ {} }},\n  sheets: [{}],\n  tabs: {tabs},\n  read: {{\n{}\n  }},\n}}",
            quote(&table.root),
            routes.join(", "),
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
            let name = if t.case == table.root { "index".to_string() } else { segment(&t.case) };
            let href = if t.case == table.root { "/".to_string() } else { format!("/{}", segment(&t.case)) };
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

    /// `@route("/@:handle/details")` above a case is the address it is served at: the DOM's route table carries it, and the router's
    /// (the Expo and RN builds) refuses it. An enum with raw values is its raw type in the table.
    #[test]
    fn a_case_can_name_its_own_address() {
        let app = APP.replace(
            "  case compose\n}",
            "  /// A gemie's page.\n  @route(\"/@:username/details\")\n  case details(username: String)\n  case compose\n}",
        );
        let package = package("paths", &app);
        let table = routes(&package).unwrap().unwrap();
        let table_json = dom_table(&table);
        assert!(table_json.contains("\"paths\":{\"details\":\"/@:username/details\"}"), "{table_json}");
        // The router's table does not read it: the build says so.
        let why = super::table(&package).unwrap_err();
        assert!(why.contains("`Route.details` has a `@route`"), "{why}");
        // An app with none has no `paths`.
        let plain = dom_table(&super::table(&self::package("plain", APP)).unwrap().unwrap());
        assert!(!plain.contains("paths"), "{plain}");
    }

    /// `@redirect("/")` above a case: the DOM's route table carries where it sends, and the router's (the Expo and RN builds) refuses it.
    #[test]
    fn a_case_can_redirect() {
        let app = APP.replace(
            "  case compose\n}",
            "  @redirect(\"/\")\n  case deck\n  case compose\n}",
        );
        let package = package("redirect", &app);
        let json = dom_table(&routes(&package).unwrap().unwrap());
        assert!(json.contains("\"redirects\":{\"deck\":\"/\"}"), "{json}");
        let why = super::table(&package).unwrap_err();
        assert!(why.contains("`Route.deck` has a `@redirect`"), "{why}");
        let plain = dom_table(&super::table(&self::package("plain-redirect", APP)).unwrap().unwrap());
        assert!(!plain.contains("redirects"), "{plain}");
    }

    /// An enum with raw values as a case's value is its raw type in the table, and the values it can be travel with it (`oneOf`).
    #[test]
    fn an_enum_value_carries_its_raw_values() {
        let app = APP
            .replace("  case compose\n}", "  @route(\"/plans/:tier\")\n  case plan(tier: Tier)\n  case compose\n}")
            .replace(
                "public enum Route: Routable {",
                "public enum Tier: String {\n  case free\n  case pro = \"professional\"\n}\n\npublic enum Level: Int {\n  case low = 1\n  case high\n}\n\npublic enum Route: Routable {\n  case lvl(level: Level)",
            );
        let package = package("raw", &app);
        let json = dom_table(&routes(&package).unwrap().unwrap());
        assert!(json.contains("\"tier\"") && json.contains("\"type\":\"String\""), "{json}");
        assert!(json.contains("\"oneOf\":[\"free\",\"professional\"]"), "{json}");
        assert!(json.contains("\"type\":\"Int\"") && json.contains("\"oneOf\":[\"1\",\"2\"]"), "{json}");
    }

    /// A badged tab (`Tab(…).badge(…)`) is still the table's tab: its icon's glyph is imported, not left empty.
    #[test]
    fn a_badged_tab_is_a_tab_of_the_table() {
        let app = APP.replace(
            "Tab(route: Route.settings, title: \"Settings\", icon: \"settings\"),",
            "Tab(route: Route.settings, title: \"Settings\", icon: \"settings\").badge(TabBadge.dot),",
        );
        let package = package("badged", &app);
        let table = table(&package).unwrap().unwrap();
        assert_eq!(table.tabs.iter().map(|t| t.icon.as_str()).collect::<Vec<_>>(), ["home", "settings"]);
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
