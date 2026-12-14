//! `NavigationStack`'s route table, from the module graph (ADR 0002, section 3: `BloomUI`).
//!
//! The app's root view names its routes once: `NavigationStack(root: Route.feed, tabs: […],
//! sheets: […]) { route in … }`, over a `Routable` enum declared in any module of the
//! package. `bloom build` reads that enum and writes the router's table from it: each case
//! is a route, its associated values the route's typed parameters (`case post(id: String)`
//! is `/post/<id>`), so a deep link or a web URL opens the screen the stack's `destination`
//! draws for that case.
//!
//! The DOM page's navigator takes the table as its routes (`dom_table`), and `bloom ir` and the
//! native backends read the same enum.

use std::collections::BTreeMap;

use bloom_lang::analysis::{Node, walk_file};
use bloom_lang::ast::*;
use bloom_lang::package::TargetKind;

use crate::project::Package;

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
    /// The address of the screen whose tab the case is, when it has `@tab("/@:handle")`: the DOM's navigator keeps that screen while the stack moves
    /// between two cases whose tab addresses are the same once their values are filled in (Kotlin reads its own, `routeTabOf`).
    pub tab: Option<String>,
    /// `@reuse`: the case's screen stays for every address of the case (a push of another one is a new entry drawn by the same screen). The DOM's
    /// navigator reads it from the table (`reuses`), Kotlin from the case (`routeReuses`).
    pub reuse: bool,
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
    /// The icons every `Tab(…, icon: "…")` of the package names where it is written (a list of tabs an app declares once, for a
    /// `BottomBar(tabs)` and a `NavigationStack(tabs:)`): the DOM imports their glyphs too, so a bar drawn from such a list finds them.
    pub written_icons: Vec<String>,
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

impl Case {}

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
    file: std::path::PathBuf,
}

fn list(e: Option<&Arg>) -> Vec<Expr> {
    match e.map(|a| &a.value.kind) {
        Some(ExprKind::List(xs)) => xs.clone(),
        _ => Vec::new(),
    }
}

/// The icon names the bottom toolbar draws by name, written as a literal in every target's files, each once: `Tab(…, icon: "…")`
/// and a reply's action (`BottomToolbarMode`'s `.action("image", "Gallery") { … }`, `docs/toolbar-contract.md` §10).
fn written_tab_icons(package: &Package) -> Vec<String> {
    let mut icons = Vec::new();
    for target in package.targets_of(|_| true) {
        for file in package.files(target) {
            let source = std::fs::read_to_string(&file).unwrap_or_default();
            if !source.contains("Tab(") && !source.contains(".action(") {
                continue;
            }
            let (ast, _, _) = bloom_lang::parse(&source, "");
            walk_file(&ast, &mut |node| {
                let Node::Expr(e) = node else { return };
                let ExprKind::Call(c) = &e.kind else { return };
                // `.action("image", "Gallery") { … }`: its glyph and its name, both words.
                if matches!(&c.callee.kind, ExprKind::Field(_, name) if name.name == "action")
                    && let [icon, label] = c.args.as_slice()
                    && icon.label.is_none()
                    && label.label.is_none()
                    && string(&label.value).is_some()
                    && let Some(icon) = string(&icon.value)
                {
                    icons.push(icon);
                    return;
                }
                if !matches!(&c.callee.kind, ExprKind::Name(n) if n == "Tab") {
                    return;
                }
                if let Some(icon) = c
                    .args
                    .iter()
                    .find(|a| a.label.as_ref().is_some_and(|l| l.name == "icon"))
                    .and_then(|a| string(&a.value))
                {
                    icons.push(icon);
                }
            });
        }
    }
    icons.sort();
    icons.dedup();
    icons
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

/// The path a case's `@route("/@:handle")` gives it (its string literal), when it has one.
fn case_route(v: &Variant) -> Option<String> {
    literal(v.route.as_ref()?)
}

/// The address a case's `@tab("/@:handle")` names (its string literal), when it has one.
fn case_tab(v: &Variant) -> Option<String> {
    literal(v.tab.as_ref()?)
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
                    tab: case_tab(v),
                    reuse: v.reuse.is_some(),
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
        // `Tab(route:title:icon:).badge(…)`, `.avatar(…)`: the tab is the call at the foot of the chain (the badge and the picture are the tab's own, not the table's).
        let mut tab = tab;
        while let ExprKind::Call(outer) = &tab.kind
            && let ExprKind::Field(base, field) = &outer.callee.kind
            && matches!(field.name.as_str(), "badge" | "avatar")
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
                    "{at}: the tab icon \"{icon}\" is not an icon of Bloom's set (runtime/icons/glyphs.txt)"
                ));
            }
        }
        tabs.push(Tab { case: route, title, icon });
    }
    if strict && !tabs.is_empty() && !tabs.iter().any(|t| t.case == root) {
        return Err(format!("{at}: with `tabs:`, the root `.{root}` is one of the tabs"));
    }
    Ok(Some(Table { enum_name, cases, root, sheets, tabs, written_icons: written_tab_icons(package) }))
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
    let tab_of: Vec<(String, Value)> =
        table.cases.iter().filter_map(|c| c.tab.as_ref().map(|t| (c.name.clone(), text(t)))).collect();
    if !tab_of.is_empty() {
        fields.push(("tabOf", Value::Object(tab_of.into_iter().collect())));
    }
    let reuses: Vec<Value> = table.cases.iter().filter(|c| c.reuse).map(|c| text(&c.name)).collect();
    if !reuses.is_empty() {
        fields.push(("reuses", Value::Array(reuses)));
    }
    crate::json::write(&Value::Object(fields.into_iter().map(|(k, v)| (k.to_string(), v)).collect()))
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
        let why = super::read(&package, true).unwrap_err();
        assert!(why.contains("`Route.details` has a `@route`"), "{why}");
        // An app with none has no `paths`.
        let plain = dom_table(&super::read(&self::package("plain", APP), true).unwrap().unwrap());
        assert!(!plain.contains("paths"), "{plain}");
    }

    /// A reply's action drawn by the app's bottom toolbar (`.action("image", "Gallery") { … }`) is an icon the toolbar draws by name, as a
    /// tab's: the table names it with the tabs' icons; a bar's action that is a view (`.action(FAB(…))`) names none.
    #[test]
    fn a_reply_action_icon_is_written_with_the_tabs() {
        let app = format!(
            "{APP}\nstruct Reply: View {{\n  var body: some View {{\n    Text(\"post\").bottomToolbar(.reply(\"Reply\", text: \"\", onText: {{ w in }}).action(\"gifBox\", \"GIF\") {{ }})\n  }}\n}}\n"
        );
        let table = routes(&package("reply-actions", &app)).unwrap().unwrap();
        assert!(table.written_icons.contains(&"gifBox".to_string()), "{:?}", table.written_icons);
    }

    /// `@redirect("/")` above a case: the DOM's route table carries where it sends, and the router's (the Expo and RN builds) refuses it.
    #[test]
    fn a_case_can_redirect() {
        let app = APP.replace("  case compose\n}", "  @redirect(\"/\")\n  case deck\n  case compose\n}");
        let package = package("redirect", &app);
        let json = dom_table(&routes(&package).unwrap().unwrap());
        assert!(json.contains("\"redirects\":{\"deck\":\"/\"}"), "{json}");
        let why = super::read(&package, true).unwrap_err();
        assert!(why.contains("`Route.deck` has a `@redirect`"), "{why}");
        let plain = dom_table(&super::read(&self::package("plain-redirect", APP), true).unwrap().unwrap());
        assert!(!plain.contains("redirects"), "{plain}");
    }

    /// `@tab("/@:username")` above the cases of one screen's tabs: the DOM's route table carries each case's tab address (`tabOf`), and an app with
    /// none has no `tabOf`.
    #[test]
    fn a_case_can_be_a_tab_of_a_screen() {
        let app = APP.replace(
            "  case compose\n}",
            "  @route(\"/@:username\")\n  @tab(\"/@:username\")\n  case posts(username: String)\n  @route(\"/@:username/media\")\n  @tab(\"/@:username\")\n  case media(username: String)\n  case compose\n}",
        );
        let json = dom_table(&routes(&package("tabs", &app)).unwrap().unwrap());
        assert!(json.contains("\"tabOf\":{\"media\":\"/@:username\",\"posts\":\"/@:username\"}"), "{json}");
        let plain = dom_table(&routes(&self::package("plain-tabs", APP)).unwrap().unwrap());
        assert!(!plain.contains("tabOf"), "{plain}");
    }

    /// `@reuse` above a case: the DOM's route table lists it (`reuses`), and an app with none has no `reuses`.
    #[test]
    fn a_case_can_reuse_its_screen() {
        let app = APP.replace(
            "  case compose\n}",
            "  @route(\"/watch/:id\")\n  @reuse\n  case watch(id: String)\n  case compose\n}",
        );
        let json = dom_table(&routes(&package("reuse", &app)).unwrap().unwrap());
        assert!(json.contains("\"reuses\":[\"watch\"]"), "{json}");
        let plain = dom_table(&routes(&self::package("plain-reuse", APP)).unwrap().unwrap());
        assert!(!plain.contains("reuses"), "{plain}");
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
        let table = read(&package, true).unwrap().unwrap();
        assert_eq!(table.tabs.iter().map(|t| t.icon.as_str()).collect::<Vec<_>>(), ["home", "settings"]);
    }

    /// The routes enum is the router's route table: the root, the tabs, the sheets.
    #[test]
    fn the_routes_enum_is_the_table() {
        let package = package("routes", APP);
        let table = read(&package, true).unwrap().unwrap();
        assert_eq!(table.root, "feed");
        assert_eq!(table.sheets, ["compose"]);
        assert_eq!(table.tabs.len(), 2);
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
        let table = read(&package, true).unwrap().unwrap();
        assert_eq!(segment("trendGraph"), "trend-graph");
        assert_eq!(segment("liveRoom"), "live-room");
        assert_eq!(segment("p"), "p");
        let json = dom_table(&table);
        assert!(json.contains("\"trendGraph\""), "{json}");
        let _ = std::fs::remove_dir_all(&package.root);
    }

    #[test]
    fn a_route_without_labels_or_an_unknown_tab_icon_is_reported() {
        let unlabeled = APP.replace("case post(id: String, page: Int)", "case post(String)").replace(
            "case .post(let id, let page): Text(\"Post \\(id) \\(page)\")",
            "case .post(let id): Text(id)",
        );
        let package = package("unlabeled", &unlabeled);
        let error = read(&package, true).unwrap_err();
        assert!(error.contains("`Route.post`'s associated values need labels"), "{error}");
        let package = self::package("icon", &APP.replace("icon: \"settings\"", "icon: \"noSuchGlyph\""));
        let error = read(&package, true).unwrap_err();
        assert!(error.contains("\"noSuchGlyph\" is not an icon of Bloom's set"), "{error}");
    }
}
