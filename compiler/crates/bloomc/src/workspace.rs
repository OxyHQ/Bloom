//! What the language server reads of a document's package beyond the document: its pictures,
//! its string catalogs and the public names of its other modules (`complete::Project`).

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use bloom_lang::modules::Access;
use bloom_lang::package::TargetKind;

use crate::complete::{Export, Project};

/// The package a document belongs to: the nearest directory above it with a `bloom.json` or a
/// `Package.bloom`.
pub fn package_root(file: &Path) -> Option<PathBuf> {
    file.ancestors().skip(1).find(|dir| bloom_lang::package::is_package_dir(dir)).map(Path::to_path_buf)
}

/// The image files a package packs, by the name `Image("…")` takes (the file's name without
/// its extension), with the file relative to the package root: `assets/` (a `bloom.json`
/// package) and `Resources/` (a `Package.bloom` one, its targets' too).
pub fn assets(root: &Path) -> Vec<(String, String)> {
    const PICTURES: [&str; 6] = ["png", "jpg", "jpeg", "webp", "gif", "svg"];
    let mut found: BTreeMap<String, String> = BTreeMap::new();
    let mut stack: Vec<PathBuf> = vec![root.join("assets"), root.join("Resources")];
    if let Ok(entries) = std::fs::read_dir(root.join("Sources")) {
        stack.extend(entries.flatten().map(|e| e.path().join("Resources")));
    }
    while let Some(dir) = stack.pop() {
        let Ok(entries) = std::fs::read_dir(&dir) else { continue };
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_dir() {
                // The fonts are no pictures.
                if path.file_name().is_some_and(|n| n != "fonts" && n != "Fonts") {
                    stack.push(path);
                }
                continue;
            }
            let picture = path.extension().and_then(|x| x.to_str()).is_some_and(|x| PICTURES.contains(&x));
            if let (true, Some(stem)) = (picture, path.file_stem().and_then(|s| s.to_str())) {
                // `logo@2x.png` is `logo`'s.
                let name = stem.split('@').next().unwrap_or(stem).to_string();
                let shown = path.strip_prefix(root).unwrap_or(&path).to_string_lossy().replace('\\', "/");
                found.entry(name).or_insert(shown);
            }
        }
    }
    found.into_iter().collect()
}

/// A catalog: its locale, its file and its flat keys with their text.
pub type Catalog = (String, PathBuf, BTreeMap<String, String>);

/// [`catalogs`], read again only when a catalog file changed (an editor asks on every scroll).
pub fn catalogs_cached(root: &Path) -> std::rc::Rc<Vec<Catalog>> {
    type Cached = (Vec<(PathBuf, Option<std::time::SystemTime>, u64)>, std::rc::Rc<Vec<Catalog>>);
    thread_local! {
        static CACHE: std::cell::RefCell<BTreeMap<PathBuf, Cached>> = const { std::cell::RefCell::new(BTreeMap::new()) };
    }
    let stamps: Vec<(PathBuf, Option<std::time::SystemTime>, u64)> = bloom_lang::i18n::catalog_paths(root)
        .into_iter()
        .map(|path| {
            let meta = std::fs::metadata(&path).ok();
            let modified = meta.as_ref().and_then(|m| m.modified().ok());
            let len = meta.map_or(0, |m| m.len());
            (path, modified, len)
        })
        .collect();
    if let Some(found) =
        CACHE.with(|c| c.borrow().get(root).filter(|(s, _)| *s == stamps).map(|(_, v)| v.clone()))
    {
        return found;
    }
    let read = std::rc::Rc::new(catalogs(root));
    CACHE.with(|c| c.borrow_mut().insert(root.to_path_buf(), (stamps, read.clone())));
    read
}

/// A package's catalogs: each locale and its flat keys with their text (a plural key's `other`
/// form), the base locale (`en`, else the first) first.
pub fn catalogs(root: &Path) -> Vec<Catalog> {
    let mut out: Vec<Catalog> = bloom_lang::i18n::catalog_files(root)
        .into_iter()
        .map(|file| {
            let mut keys = BTreeMap::new();
            if let Ok(crate::json::Value::Object(entries)) = crate::json::parse(&file.text) {
                for (key, value) in entries {
                    let text = match &value {
                        crate::json::Value::String(text) => text.clone(),
                        crate::json::Value::Object(_) => {
                            value.get("other").as_str().map(str::to_string).unwrap_or_default()
                        }
                        _ => continue,
                    };
                    keys.insert(key, text);
                }
            }
            (file.locale, file.path, keys)
        })
        .collect();
    if let Some(base) = out.iter().position(|(locale, ..)| locale == "en") {
        let en = out.remove(base);
        out.insert(0, en);
    }
    out
}

/// The public names of each module of the package at `root`, and of the modules of the
/// packages it depends on by path, but `file`'s own module: (name, module).
pub fn exports(root: &Path, file: &Path) -> Vec<Export> {
    let loaded = bloom_lang::modules::load(root);
    let Ok(graph) = loaded.as_ref() else { return Vec::new() };
    let own = graph.target_of(file);
    let mut modules: Vec<(String, Vec<PathBuf>)> = Vec::new();
    for (index, target) in graph.manifest.targets.iter().enumerate() {
        if Some(index) != own && matches!(target.kind, TargetKind::Module) {
            modules.push((target.name.clone(), graph.files(index).as_ref().clone()));
        }
    }
    if let Ok(packages) = bloom_lang::modules::dependency_packages(graph) {
        for package in packages {
            for module in package.modules {
                modules.push((module.name, module.files));
            }
        }
    }
    let mut out = Vec::new();
    for (module, files) in modules {
        for file in files {
            if bloom_lang::package::is_test_file(&file) {
                continue;
            }
            for (name, access, _) in &bloom_lang::modules::summary(&file).items {
                if *access == Access::Public && !name.contains('$') {
                    out.push(Export { name: name.clone(), module: module.clone() });
                }
            }
        }
    }
    out.sort_by(|a, b| (&a.name, &a.module).cmp(&(&b.name, &b.module)));
    out.dedup();
    out
}

/// A document's package, read only for what a completion asks.
pub struct DocumentProject {
    pub file: PathBuf,
    pub root: Option<PathBuf>,
}

impl DocumentProject {
    pub fn of(file: &Path) -> Self {
        DocumentProject { file: file.to_path_buf(), root: package_root(file) }
    }
}

impl Project for DocumentProject {
    fn assets(&self) -> Vec<(String, String)> {
        self.root.as_deref().map(assets).unwrap_or_default()
    }

    fn localized(&self) -> Vec<(String, String)> {
        let Some(root) = self.root.as_deref() else { return Vec::new() };
        catalogs(root).into_iter().next().map(|(_, _, keys)| keys.into_iter().collect()).unwrap_or_default()
    }

    fn exports(&self) -> Vec<Export> {
        self.root.as_deref().map(|root| exports(root, &self.file)).unwrap_or_default()
    }
}
