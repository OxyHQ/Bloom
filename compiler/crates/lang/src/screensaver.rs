//! The app's screensaver (`app.screensaver` in bloom.json, docs/screensaver.mdx): the file its `screen` names is a self-contained entry
//! that declares `public struct Screensaver: View`, drawn by the app's own host after `idle` seconds without input and, with `system`,
//! by the platform's (an Android `DreamService`; OxyOS later). Its file is part of every program the app builds: the web's page compiles
//! it beside the root view, a native build has every module of the package.

use std::path::{Path, PathBuf};

use crate::ast::ItemKind;
use crate::file_routes::Problem;
use crate::package::{Manifest, ScreensaverSettings};

/// The screensaver's file, absolute, where the app declares one.
pub fn file(root: &Path, manifest: &Manifest) -> Option<PathBuf> {
    manifest.app.screensaver.as_ref().map(|s| root.join(&s.screen))
}

/// What is wrong with the app's screensaver (B0870): its file is missing, inside the routes folder (a screen there is a route), or
/// declares no `Screensaver` view that takes no props.
pub fn problems(root: &Path, manifest: &Manifest) -> Vec<Problem> {
    let Some(settings) = &manifest.app.screensaver else { return Vec::new() };
    let file = root.join(&settings.screen);
    let problem = |message: String, help: &str| Problem {
        code: "B0870",
        file: PathBuf::from(&settings.screen),
        message,
        help: help.to_string(),
    };
    let routes = manifest
        .targets
        .iter()
        .find_map(|t| t.routes.as_deref().map(|routes| root.join(t.dir()).join(routes)));
    if routes.is_some_and(|routes| file.starts_with(routes)) {
        return vec![problem(
            format!(
                "the screensaver's screen `{}` is in the routes folder, where a file is a route",
                settings.screen
            ),
            "move it outside the routes folder, such as `screensaver/index.bloom`",
        )];
    }
    let Ok(source) = std::fs::read_to_string(&file) else {
        return vec![problem(
            format!("the screensaver's screen `{}` is not a file of the package", settings.screen),
            "create it, declaring `public struct Screensaver: View`, or name the file that does in `app.screensaver.screen`",
        )];
    };
    let (ast, _, _) = crate::parse(&source, &file.to_string_lossy());
    let view = ast.items.iter().find_map(|item| match &item.kind {
        ItemKind::View(v) if v.name.name == ScreensaverSettings::VIEW => Some(v),
        _ => None,
    });
    match view {
        None => vec![problem(
            format!("`{}` declares no `Screensaver` view", settings.screen),
            "declare `public struct Screensaver: View` in it: the screensaver's root, with its own data and no navigation",
        )],
        Some(view) => {
            let required: Vec<&str> = view
                .params
                .iter()
                .flatten()
                .filter(|p| p.default.is_none())
                .map(|p| p.name.name.as_str())
                .collect();
            if required.is_empty() {
                Vec::new()
            } else {
                vec![problem(
                    format!("`Screensaver` takes `{}`, which no host gives it", required.join("`, `")),
                    "give each of its properties a default, or read what it needs itself (`@Environment`, `.task`)",
                )]
            }
        }
    }
}
