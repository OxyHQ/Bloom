//! A web build's route screens, each in a chunk of its own: the generated `RouteScreen` module imports each screen, layout and tabs
//! view of the routes folder by `import()` through the runtime's `$lazyView` (`route-views.ts`), so the bundler splits them out of
//! the entry, and the entry loads the views of the routes the page's address draws before it mounts the app ([`entry_mount`]). The
//! first frame is the screen, as when the app was one file; the entry stops carrying every screen of the app.
//! `bloom dev web` loads each module by itself and is left as it is.

use std::collections::{BTreeMap, BTreeSet};
use std::path::{Component, Path};

use crate::project::Package;

/// The views each case draws (`file_routes::route_views`), for the targets of `package` with a routes folder: what [`split`] made lazy.
pub(crate) type RouteViews = BTreeMap<String, Vec<String>>;

/// What [`split`] did: each case's views, and the modules of the views the root route draws (paths under the build's output, as the
/// bundler names its inputs), which the page asks for with its entry.
#[derive(Default)]
pub(crate) struct Split {
    pub views: RouteViews,
    pub root_modules: Vec<String>,
}

/// Rewrites each generated `RouteScreen` module of `package` under `out` (the compiled modules, at their paths from `base`) so its
/// route views are imported lazily. Nothing when no target has a routes folder.
pub(crate) fn split(package: &Package, out: &Path, base: &Path) -> Result<Split, String> {
    let manifest = &package.manifest;
    let mut split = Split::default();
    for target in &manifest.targets {
        let Some(routes) = &target.routes else { continue };
        let target_dir = package.root.join(target.dir());
        let table = bloom_lang::file_routes::route_views(&target_dir.join(routes), manifest.layout);
        if table.views.is_empty() {
            continue;
        }
        let screen = if manifest.layout {
            package.root.join(bloom_lang::layout::SCREEN_FILE)
        } else {
            target_dir.join(bloom_lang::file_routes::GENERATED)
        };
        let rel = screen.strip_prefix(base).unwrap_or(&screen);
        let module = out.join(format!("{}.ts", rel.to_string_lossy()));
        let Ok(code) = std::fs::read_to_string(&module) else { continue };
        let names: BTreeSet<&str> = table.views.values().flatten().map(String::as_str).collect();
        if let Some((lazy, specs)) = rewrite(&code, &names, &runtime_from(rel)) {
            std::fs::write(&module, lazy).map_err(|e| format!("{}: {e}", module.display()))?;
            let dir = rel.parent().unwrap_or(Path::new(""));
            for name in table.views.get(&table.root).into_iter().flatten() {
                if let Some(spec) = specs.get(name.as_str()) {
                    split.root_modules.push(format!("{}.ts", normalize(&dir.join(spec))));
                }
            }
        }
        split.views.extend(table.views);
    }
    Ok(split)
}

/// A relative path with its `..` and `.` resolved, `/`-separated.
fn normalize(path: &Path) -> String {
    let mut parts: Vec<String> = Vec::new();
    for c in path.components() {
        match c {
            Component::ParentDir => {
                parts.pop();
            }
            Component::Normal(p) => parts.push(p.to_string_lossy().into_owned()),
            _ => {}
        }
    }
    parts.join("/")
}

/// The runtime's `route-views` module from the module at `rel` (both under the build's output: the runtime is at `.bloom/dom/`).
fn runtime_from(rel: &Path) -> String {
    let depth =
        rel.parent().map_or(0, |p| p.components().filter(|c| matches!(c, Component::Normal(_))).count());
    format!("{}.bloom/dom/route-views", "../".repeat(depth))
}

/// `code` with each `import { Name } from "…";` of a view in `names` as `const Name = $lazyView("Name", () => import("…"));`, and the
/// specifier of each, or none when it imports none of them. The generated module only calls them.
fn rewrite<'a>(
    code: &'a str,
    names: &BTreeSet<&str>,
    runtime: &str,
) -> Option<(String, BTreeMap<&'a str, &'a str>)> {
    let mut out = String::with_capacity(code.len() + 256);
    let mut specs = BTreeMap::new();
    for line in code.split_inclusive('\n') {
        match single_import(line).filter(|(name, _)| names.contains(name)) {
            Some((name, spec)) => {
                out.push_str(&format!("const {name} = $lazyView({name:?}, () => import({spec:?}));\n"));
                specs.insert(name, spec);
            }
            None => out.push_str(line),
        }
    }
    (!specs.is_empty()).then(|| (format!("import {{ $lazyView }} from {runtime:?};\n{out}"), specs))
}

/// `import { Name } from "spec";`: the name and the specifier.
fn single_import(line: &str) -> Option<(&str, &str)> {
    let rest = line.trim_end().strip_prefix("import { ")?;
    let (name, rest) = rest.split_once(" } from \"")?;
    let spec = rest.strip_suffix("\";")?;
    let ident = !name.is_empty() && name.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '$');
    (ident && !spec.contains('"')).then_some((name, spec))
}

/// The entry's mount when the app's routes are split: the views of the routes at the address are loaded with the string catalog, the
/// app mounted once both are there, and the other views loaded when the page is idle.
pub(crate) fn entry_mount(views: &RouteViews, view: &str) -> String {
    let cases: Vec<String> = views
        .iter()
        .map(|(case, names)| {
            let names: Vec<String> = names.iter().map(|n| format!("{n:?}")).collect();
            format!("{case:?}:[{}]", names.join(","))
        })
        .collect();
    format!(
        "import {{ loadRouteViews, preloadViews }} from \"./.bloom/dom/route-views\";\nconst views = loadRouteViews({{{}}});\nPromise.all([catalog.catch(() => {{}}), views]).then(() => {{ mount({view}, document.getElementById(\"root\")!); preloadViews(); }});",
        cases.join(",")
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_route_view_is_imported_when_it_is_drawn_and_the_rest_stays() {
        let code = "import { $switch } from \"@oxy.so/bloom-language/dom\";\nimport { TabContent } from \"../../std/Bloom/Navigation.bloom\";\nimport { Home } from \"../../../app/index.bloom\";\nimport { RootLayout } from \"../../../app/_layout\";\nimport { P } from \"../../../app/p/[id]/index.bloom\";\nexport function App() { return RootLayout(); }\n";
        let names: BTreeSet<&str> = ["Home", "P"].into_iter().collect();
        let (lazy, specs) = rewrite(code, &names, "../../.bloom/dom/route-views").unwrap();
        assert_eq!(specs.get("P"), Some(&"../../../app/p/[id]/index.bloom"));
        assert!(lazy.starts_with("import { $lazyView } from \"../../.bloom/dom/route-views\";\n"), "{lazy}");
        assert!(
            lazy.contains("const Home = $lazyView(\"Home\", () => import(\"../../../app/index.bloom\"));\n"),
            "{lazy}"
        );
        assert!(
            lazy.contains("const P = $lazyView(\"P\", () => import(\"../../../app/p/[id]/index.bloom\"));\n"),
            "{lazy}"
        );
        // The root view, the standard library and the runtime stay imported as they were.
        assert!(lazy.contains("import { RootLayout } from \"../../../app/_layout\";\n"), "{lazy}");
        assert!(
            lazy.contains("import { TabContent } from \"../../std/Bloom/Navigation.bloom\";\n"),
            "{lazy}"
        );
        assert!(rewrite(code, &BTreeSet::new(), "x").is_none());
    }

    #[test]
    fn a_module_path_is_resolved_under_the_output() {
        assert_eq!(
            normalize(&Path::new("Shop/.bloom/routes/Screens").join("../../../app/index.bloom")),
            "Shop/app/index.bloom"
        );
    }

    #[test]
    fn the_runtime_is_found_from_the_module() {
        assert_eq!(
            runtime_from(Path::new("Shop/.bloom/routes/Screens/RouteScreen.bloom")),
            "../../../../.bloom/dom/route-views"
        );
        assert_eq!(runtime_from(Path::new("RouteScreen.bloom")), ".bloom/dom/route-views");
    }

    #[test]
    fn the_entry_mounts_once_the_routes_at_the_address_are_loaded() {
        let views: RouteViews =
            [("home".to_string(), vec!["RootLayout".to_string(), "Home".to_string()])].into();
        let mount = entry_mount(&views, "App");
        assert!(mount.contains("loadRouteViews({\"home\":[\"RootLayout\",\"Home\"]})"), "{mount}");
        assert!(mount.contains("Promise.all([catalog.catch(() => {}), views]).then(() => { mount(App, document.getElementById(\"root\")!); preloadViews(); });"), "{mount}");
    }
}
