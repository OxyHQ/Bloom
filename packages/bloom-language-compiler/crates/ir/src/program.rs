//! A package, checked for one platform: what the lowering and the ABI read.
//!
//! The package's app and module targets (`Sources/<Module>/*.bloom`) are its Bloom modules.
//! Each file is checked by the main checker ([`bloom_lang::backend::checked`]) for the store
//! build's platform, so `#if os(…)` is decided as that build decides it. Binding, native and test
//! targets are not patchable code: a `.native` target's `extern native` interface is the source
//! of the app's own natives ([`Program::natives`]).

use std::path::{Path, PathBuf};

use bloom_lang::Ast;
use bloom_lang::backend::CheckResult;
use bloom_lang::package::{Manifest, TargetKind};

/// One `.bloom` file, checked.
pub struct SourceFile {
    pub path: PathBuf,
    pub source: String,
    /// The tree the checker checked (2.0's members lowered to functions, derived code added).
    pub lowered: Ast,
    /// The tree the native backends compile (`backend::native_tree`'s `file`): members in place,
    /// a view's nodes as written (`List` is a `List`), its ids the checker's.
    pub native: Ast,
    pub checked: CheckResult,
}

impl SourceFile {
    /// The 1-based line of a byte offset.
    pub fn line(&self, offset: u32) -> u32 {
        let upto = &self.source.as_bytes()[..(offset as usize).min(self.source.len())];
        upto.iter().filter(|b| **b == b'\n').count() as u32 + 1
    }
}

pub struct SourceModule {
    pub name: String,
    pub files: Vec<SourceFile>,
    /// A `.native` target: its `extern native` declarations are natives, its code is not patchable.
    pub native: bool,
}

pub struct Program {
    pub root: PathBuf,
    pub manifest: Manifest,
    pub platform: bloom_lang::Platform,
    pub modules: Vec<SourceModule>,
}

/// A check error, or a file that cannot be read.
#[derive(Debug, Clone)]
pub struct LoadError {
    pub file: PathBuf,
    pub message: String,
}

impl std::fmt::Display for LoadError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}: {}", self.file.display(), self.message)
    }
}

/// Reads and checks the package at `root` for `platform`.
pub fn load(root: &Path, platform: bloom_lang::Platform) -> Result<Program, Vec<LoadError>> {
    let root = std::fs::canonicalize(root).unwrap_or_else(|_| root.to_path_buf());
    let manifest_path = bloom_lang::modules::manifest_path(&root);
    let err = |file: &Path, message: String| vec![LoadError { file: file.to_path_buf(), message }];
    let text = std::fs::read_to_string(&manifest_path).map_err(|e| err(&manifest_path, e.to_string()))?;
    let manifest = bloom_lang::package::parse_package(&text, &manifest_path.to_string_lossy(), &root)
        .map_err(|ds| {
            ds.into_iter()
                .map(|d| LoadError { file: manifest_path.clone(), message: d.message })
                .collect::<Vec<_>>()
        })?;
    let build = root.join(".bloom").join("build");
    let options = bloom_lang::Options {
        root: Some(if build.join("node_modules").is_dir() { build } else { root.clone() }),
        package: Some(root.clone()),
        modules: true,
        platform: Some(platform),
        // A store build is a release build.
        debug: Some(false),
        ..Default::default()
    };
    let mut errors = Vec::new();
    let mut modules = Vec::new();
    for target in &manifest.targets {
        let native = matches!(target.kind, TargetKind::Native { .. });
        if !matches!(target.kind, TargetKind::App | TargetKind::Module) && !native {
            continue;
        }
        let dir = root.join(target.dir());
        let index = manifest.targets.iter().position(|t| std::ptr::eq(t, target)).unwrap_or_default();
        // The target's own files: a nested target's are its own (an app at the package's root), and the toolchain's
        // generated ones (the routes of a bloom.json app) are added.
        let paths: Vec<PathBuf> = manifest.own_files(&root, index, walk(&dir));
        let mut files = Vec::new();
        for path in paths {
            let source = match std::fs::read_to_string(&path) {
                Ok(s) => s,
                Err(e) => {
                    errors.push(LoadError { file: path, message: e.to_string() });
                    continue;
                }
            };
            // The tree the native backends compile (`backend::native_tree`): the language's
            // lowerings only, a view's nodes as written (`List` stays a `List`).
            let tree = bloom_lang::backend::native_tree(&source, &path.to_string_lossy(), &options);
            for d in &tree.diagnostics {
                errors.push(LoadError { file: path.clone(), message: d.rendered.clone() });
            }
            files.push(SourceFile {
                path,
                source,
                lowered: tree.lowered,
                native: tree.file,
                checked: tree.result,
            });
        }
        modules.push(SourceModule { name: target.name.clone(), files, native });
    }
    if errors.is_empty() { Ok(Program { root, manifest, platform, modules }) } else { Err(errors) }
}

/// The `.bloom` files under `dir`, nested directories included (a module's subfolders).
fn walk(dir: &Path) -> Vec<PathBuf> {
    let mut out = Vec::new();
    let Ok(entries) = std::fs::read_dir(dir) else { return out };
    for e in entries.flatten() {
        let p = e.path();
        if p.is_dir() {
            if !p.file_name().is_some_and(|n| n.to_string_lossy().starts_with('.')) {
                out.extend(walk(&p));
            }
        } else if p.extension().is_some_and(|x| x == "bloom")
            && !p.file_name().is_some_and(|n| bloom_lang::package::is_manifest(&n.to_string_lossy()))
        {
            // `Package.bloom` and `Module.bloom` are manifests, not module sources.
            out.push(p);
        }
    }
    out
}

/// `android` / `ios` (`web` has no store build: a deploy is its update).
pub fn platform(name: &str) -> Option<bloom_lang::Platform> {
    match name {
        "android" => Some(bloom_lang::Platform::Android),
        "ios" => Some(bloom_lang::Platform::Ios),
        _ => None,
    }
}

pub fn platform_name(p: bloom_lang::Platform) -> &'static str {
    match p {
        bloom_lang::Platform::Android => "android",
        bloom_lang::Platform::Ios => "ios",
        bloom_lang::Platform::Web => "web",
    }
}
