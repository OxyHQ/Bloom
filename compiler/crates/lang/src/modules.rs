//! Directory modules (ADR 0002, section 1).
//!
//! A file under a package (a directory with a [`package::MANIFEST`]) belongs to
//! the target whose directory holds it: `Sources/Posts/*.bloom` is module
//! `Posts`. Its names are, besides its own:
//!
//! - every `internal` and `public` item of the other files of its module;
//! - every `public` item of the modules it imports (`import Posts`,
//!   `import Mention.Posts`), each of them a dependency of its target in the
//!   manifest;
//! - the names of a toolchain package it imports (`import BloomRouter`), which
//!   map to today's runtime packages underneath.
//!
//! [`prepare`] rewrites a file's module imports, before it is checked, into the
//! named `.bloom` and runtime imports the checker and the emitter already know,
//! for the names the file uses; so a module is checked and emitted file by file,
//! as before, and the emitted TS imports exactly what it uses. String-path
//! imports are an error in app modules: only binding modules
//! (`.bindings` targets) cross into TS, unless the compile allows it
//! (`--allow-ts-imports`, the migration mode).
//!
//! Without a manifest above it, a file is a 0.x file and keeps its string imports.

use std::cell::RefCell;
use std::collections::{BTreeMap, BTreeSet};
use std::path::{Component, Path, PathBuf};
use std::rc::Rc;

use rustc_hash::{FxHashMap as HashMap, FxHashSet as HashSet};

use crate::Options;
use crate::ast::{File, Ident, Import, ImportKind, ImportSpec, ItemKind, Span, Visibility};
use crate::diagnostic::{Diagnostic, closest};
use crate::lexer::{self, P, Tok};
use crate::package::{self, KnownPackage, Manifest, TargetKind, known_package};

const SPEC: &str = "modules";

/// An item's visibility across files and modules.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub enum Access {
    /// `private`: its file only.
    Private,
    /// unwritten (or `internal`): its whole module.
    Internal,
    /// `public`: the modules that import its module.
    Public,
}

impl Access {
    fn of(visibility: Visibility) -> Access {
        match visibility {
            Visibility::Public | Visibility::PubDefault => Access::Public,
            Visibility::Internal => Access::Internal,
            Visibility::Private => Access::Private,
        }
    }
}

/// A package: its root, its manifest and its modules.
#[derive(Debug)]
pub struct PackageGraph {
    pub root: PathBuf,
    pub manifest: Manifest,
    /// The manifest's text (diagnostics in it are rendered against it).
    pub source: String,
    /// Each target's files ([`Self::files`]) and the walk they were taken from: the same walk gives the same files. Every
    /// file's compile asked for every target's files (its own, its imports', the modules it could import), each time
    /// filtering the package's walk again (a seventh of Mention's cold check).
    files: RefCell<HashMap<usize, TargetFiles>>,
}

/// A target's files and the walk they were taken from ([`PackageGraph::files`]).
type TargetFiles = (Rc<Vec<PathBuf>>, Rc<Vec<PathBuf>>);

impl PackageGraph {
    /// The absolute directory of target `index`.
    /// Target `index`'s directory, `.` and `..` folded (`path: "../types/Sources/MentionTypes"`):
    /// its files are then spelled as a compile names them, so a file is never its own sibling.
    pub fn dir(&self, index: usize) -> PathBuf {
        absolute(&self.root.join(self.manifest.targets[index].dir()))
    }

    /// An app can export its components as a dependency. Its generated router belongs
    /// solely to that app, just like its app target. A hand-written module named
    /// Routes in a library remains importable.
    fn exports_module(&self, index: usize) -> bool {
        let target = &self.manifest.targets[index];
        matches!(target.kind, TargetKind::Module)
            && !(target.name == crate::layout::ROUTES_MODULE
                && self.dir(index) == self.root.join(crate::layout::ROUTES_DIR))
    }

    /// The target whose directory holds `file` (the deepest one; of a `bloom.json` package, a test file is
    /// its module's test target's, and a file the toolchain wrote for a target is that target's).
    pub fn target_of(&self, file: &Path) -> Option<usize> {
        let file = absolute(file);
        // The source walk skips node_modules. A target at "." must also leave an installed
        // dependency's files to their own manifest when resolving a signature's sibling types.
        if file.strip_prefix(&self.root).is_ok_and(|path| path.iter().any(|part| part == "node_modules")) {
            return None;
        }
        let mut candidates: Vec<usize> =
            (0..self.manifest.targets.len()).filter(|&i| file.starts_with(absolute(&self.dir(i)))).collect();
        candidates.sort_by_key(|&i| std::cmp::Reverse(self.manifest.targets[i].depth()));
        let extra = (0..self.manifest.targets.len()).find(|&i| {
            self.manifest.targets[i].extra_files.iter().any(|e| file == absolute(&self.root.join(e)))
        });
        extra.or_else(|| self.manifest.owner_of(&file, &candidates))
    }

    pub fn target(&self, name: &str) -> Option<usize> {
        self.manifest.targets.iter().position(|t| t.name == name)
    }

    /// The `.bloom` files of target `index`, sorted.
    /// [`Self::files`] as the build sees them: the native build (`native`) leaves out the target's
    /// `nativeExclude:` files and directories.
    pub fn files_for(&self, index: usize, native: bool) -> Rc<Vec<PathBuf>> {
        let out = self.files(index);
        let excluded = &self.manifest.targets[index].native_exclude;
        if !native || excluded.is_empty() {
            return out;
        }
        let dir = absolute(&self.dir(index));
        let excluded: Vec<PathBuf> = excluded.iter().map(|e| dir.join(e.trim_end_matches('/'))).collect();
        let mut out = out.as_ref().clone();
        out.retain(|f| {
            let f = absolute(f);
            !excluded.iter().any(|e| f.starts_with(e))
        });
        Rc::new(out)
    }

    pub fn files(&self, index: usize) -> Rc<Vec<PathBuf>> {
        let walked = bloom_files(&self.dir(index));
        if let Some((from, files)) = self.files.borrow().get(&index)
            && Rc::ptr_eq(from, &walked)
        {
            return files.clone();
        }
        // A nested target's files are its own (and a test target's beside its module).
        let files = Rc::new(self.manifest.own_files(&absolute(&self.root), index, walked.as_ref().clone()));
        self.files.borrow_mut().insert(index, (walked, files.clone()));
        files
    }
}

/// The `.bloom` files under `dir` (its dot directories and `node_modules` aside), walked once and
/// kept while no directory of it changed (a file added, removed or renamed changes its directory's
/// modified time): each file's compile asked for its module's files again, walking the tree.
fn bloom_files(dir: &Path) -> Rc<Vec<PathBuf>> {
    // The directories with their modified times, the files, and the generation of frozen files they were checked in.
    type Walked = (Vec<(PathBuf, Option<std::time::SystemTime>)>, Rc<Vec<PathBuf>>, std::cell::Cell<u64>);
    thread_local! {
        static WALKED: RefCell<HashMap<PathBuf, Rc<Walked>>> = RefCell::default();
    }
    let modified = |d: &Path| std::fs::metadata(d).and_then(|m| m.modified()).ok();
    let kept = WALKED.with(|w| w.borrow().get(dir).cloned());
    let generation = crate::ts::frozen();
    if let Some(walked) = kept
        && (generation == Some(walked.2.get()) || walked.0.iter().all(|(d, at)| modified(d) == *at))
    {
        walked.2.set(generation.unwrap_or(0));
        return walked.1.clone();
    }
    let mut dirs = Vec::new();
    let mut files = Vec::new();
    walk_bloom(dir, &mut dirs, &mut files);
    let dirs = dirs.into_iter().map(|d| {
        let at = modified(&d);
        (d, at)
    });
    let files = Rc::new(files);
    let walked = Rc::new((dirs.collect(), files.clone(), std::cell::Cell::new(generation.unwrap_or(0))));
    WALKED.with(|w| w.borrow_mut().insert(dir.to_path_buf(), walked));
    files
}

fn walk_bloom(dir: &Path, dirs: &mut Vec<PathBuf>, out: &mut Vec<PathBuf>) {
    dirs.push(dir.to_path_buf());
    let Ok(entries) = std::fs::read_dir(dir) else { return };
    for entry in entries.flatten() {
        let path = entry.path();
        let name = entry.file_name();
        let name = name.to_string_lossy();
        if name.starts_with('.') || name == "node_modules" {
            continue;
        }
        if path.is_dir() {
            walk_bloom(&path, dirs, out);
        } else if path.extension().is_some_and(|e| e == "bloom") && !crate::package::is_manifest(&name) {
            // `Package.bloom` and `Module.bloom` are manifests, not one of its module's files.
            out.push(path);
        }
    }
}

/// `path` made absolute against the working directory, `.` and `..` folded.
pub fn absolute(path: &Path) -> PathBuf {
    let joined = if path.is_absolute() {
        path.to_path_buf()
    } else {
        std::env::current_dir().unwrap_or_default().join(path)
    };
    let mut out = PathBuf::new();
    for component in joined.components() {
        match component {
            Component::CurDir => {}
            Component::ParentDir => {
                out.pop();
            }
            other => out.push(other),
        }
    }
    out
}

/// `path` with its symlinks followed (its real path), as Node and Cargo read a package's
/// directory; `absolute` where it does not exist. Read once per generation of frozen files: every import of a path dependency's
/// module asked the system for the dependency's real directory again (most of a warm web build's system time).
pub fn real(path: &Path) -> PathBuf {
    thread_local! {
        static REAL: RefCell<HashMap<PathBuf, (u64, PathBuf)>> = RefCell::default();
    }
    let read = || std::fs::canonicalize(path).map(|real| plain(&real)).unwrap_or_else(|_| absolute(path));
    let Some(generation) = crate::ts::frozen() else { return read() };
    if let Some(found) =
        REAL.with(|r| r.borrow().get(path).filter(|(g, _)| *g == generation).map(|(_, p)| p.clone()))
    {
        return found;
    }
    let found = read();
    REAL.with(|r| r.borrow_mut().insert(path.to_path_buf(), (generation, found.clone())));
    found
}

/// Windows' canonical path without its verbatim prefix (`\\?\C:\…` read as `C:\…`), so it
/// compares with paths written by hand.
fn plain(path: &Path) -> PathBuf {
    #[cfg(windows)]
    if let Some(rest) = path.to_str().and_then(|p| p.strip_prefix(r"\\?\"))
        && !rest.starts_with("UNC")
    {
        return PathBuf::from(rest);
    }
    path.to_path_buf()
}

/// The directory a `path:` dependency names from the package at `root`: resolved from that
/// package's real directory (a package reached through a symlink resolves its own relative
/// dependencies from where it is, not from where the link is), and itself real, so the same
/// package reached two ways is one package.
pub fn dependency_dir(root: &Path, path: &str) -> PathBuf {
    real(&real(root).join(path))
}

/// The package root above `path`: the nearest directory with a `Package.bloom`.
pub fn find_root(path: &Path) -> Option<PathBuf> {
    let path = absolute(path);
    path.ancestors().skip(1).find(|dir| package::is_package_dir(dir)).map(Path::to_path_buf)
}

type Loaded = Rc<Result<PackageGraph, Vec<Diagnostic>>>;
/// What a package's read depends on: its manifest's and each `Module.bloom`'s stamp.
type Stamps = Vec<(PathBuf, crate::ts::Stamp)>;
/// A file's summary by its path and how its conditionals were read (`#if os(web)`).
type Summaries = HashMap<(PathBuf, crate::conditions::Mode), (crate::ts::Stamp, Rc<Summary>)>;

thread_local! {
    /// Each package read: what its read depends on, the read, and the generation of frozen files it was checked in.
    static PACKAGES: RefCell<HashMap<PathBuf, (Stamps, Loaded, u64)>> = RefCell::default();
    static SUMMARIES: RefCell<Summaries> = RefCell::default();
    /// The Bloom modules npm packages ship (`npm_module`): each module's directory and the
    /// specifier its compiled names are imported from (`@oxy.so/core/bloom`).
    static NPM_MODULES: RefCell<Vec<(PathBuf, String)>> = const { RefCell::new(Vec::new()) };
}

/// `import OxyCore` of `.package("OxyCore", npm: "@oxy.so/core", from: …)`: the module of that
/// name in the Bloom package the npm package ships at `bloom/` (`node_modules/@oxy.so/core/bloom/
/// Package.bloom`), found as Node finds the package (from `root` up). Its files are read for their
/// declarations, as a module of this package's are, and its names are imported from the npm
/// package's compiled `bloom` entry (`@oxy.so/core/bloom`), never compiled into the app.
fn npm_module(root: &Path, npm: &str, name: &str) -> Option<Vec<PathBuf>> {
    let mut at = Some(root);
    while let Some(dir) = at {
        let bloom = dir.join("node_modules").join(npm).join("bloom");
        if package::is_package_dir(&bloom) {
            let loaded = load(&bloom);
            let graph = loaded.as_ref().as_ref().ok()?;
            let t = graph.target(name)?;
            if !matches!(graph.manifest.targets[t].kind, TargetKind::Module) {
                return None;
            }
            let module = graph.dir(t);
            let specifier = format!("{npm}/bloom");
            NPM_MODULES.with(|m| {
                let mut m = m.borrow_mut();
                if !m.iter().any(|(d, _)| *d == module) {
                    m.push((module, specifier));
                }
            });
            return Some(graph.files_for(t, false).as_ref().clone());
        }
        at = dir.parent();
    }
    None
}

/// A module of a package on disk, found by `path_modules`.
struct PathModule {
    /// The dependency's name in `.package(name, path:)`, which a target lists in its `dependencies:`.
    package: String,
    /// The dependency's `Package.bloom`, a cache key of whatever imports the module.
    manifest: PathBuf,
    files: Vec<PathBuf>,
}

/// A path dependency normally belongs to the package declaring it. The installed CLI brings its own
/// BloomUI and BloomSocial: every edge of the graph, even a library written against a sibling Bloom
/// checkout, must see the same source as the app and the embedded runtimes. A source build has no SDK.
pub(crate) fn dependency_root(root: &Path, dependency: &package::PackageDependency) -> Option<PathBuf> {
    let package::Requirement::Path(path) = &dependency.requirement else { return None };
    if dependency.npm.is_none()
        && matches!(dependency.name.as_str(), "BloomUI" | "BloomSocial")
        && let Some(sdk) = std::env::var_os("BLOOM_SDK_ROOT")
    {
        let ui = PathBuf::from(sdk).join("ui");
        return Some(real(&if dependency.name == "BloomSocial" { ui.join("social") } else { ui }));
    }
    Some(dependency_dir(root, path))
}

/// The `.module` named `name` in each `path:` dependency of `graph` that has one: its files (read for
/// their declarations, as a module of this package's are, the standard library's `nativeExclude:`
/// of the build applied). A dependency that is also an npm package (`npm:`) is imported by the TS
/// lane from that package's compiled `bloom` entry (`@oxy.so/core/bloom`) as `npm_module`'s are;
/// otherwise its files are imported where they are, and the native backends compile them with the
/// app's (`dependency_modules`). A dependency whose manifest does not evaluate is an error.
fn path_modules(graph: &PackageGraph, name: &str, native: bool) -> Result<Vec<PathModule>, String> {
    let mut found = Vec::new();
    for dependency in &graph.manifest.dependencies {
        let Some(root) = dependency_root(&graph.root, dependency) else { continue };
        let loaded = load(&root);
        let other = match loaded.as_ref() {
            Ok(other) => other,
            Err(errors) => {
                let first = errors.first().map_or(String::new(), |d| format!(": {}", d.message));
                return Err(format!(
                    "the package `{}` at {} does not evaluate{first}",
                    dependency.name,
                    root.display()
                ));
            }
        };
        let Some(t) = other.target(name) else { continue };
        if !other.exports_module(t) {
            continue;
        }
        if let Some(npm) = dependency.npm.as_deref() {
            let (npm, _) = package::split_npm_spec(npm);
            let module = other.dir(t);
            let specifier = format!("{npm}/bloom");
            NPM_MODULES.with(|m| {
                let mut m = m.borrow_mut();
                if !m.iter().any(|(d, _)| *d == module) {
                    m.push((module, specifier));
                }
            });
        }
        found.push(PathModule {
            package: dependency.name.clone(),
            manifest: manifest_path(&absolute(&root)),
            files: other.files_for(t, native).as_ref().clone(),
        });
    }
    Ok(found)
}

/// A module of a package on disk that an app compiles in: its name, its directory and its files.
#[derive(Debug, Clone)]
pub struct DependencyModule {
    /// The package it is in.
    pub package: String,
    pub name: String,
    pub dir: PathBuf,
    /// Its files as the native build sees them (`nativeExclude:` applied).
    pub files: Vec<PathBuf>,
}

/// A package on disk that `graph` depends on (`.package(…, path:)`), directly or through another.
#[derive(Debug, Clone)]
pub struct DependencyPackage {
    pub name: String,
    pub root: PathBuf,
    /// Its `.module` targets.
    pub modules: Vec<DependencyModule>,
    /// Its `.native` targets' Kotlin and Swift directories, absolute.
    pub native: Vec<(String, PathBuf, PathBuf)>,
    /// The platforms it builds for (its manifest's `platforms`, all three when it says none).
    pub platforms: Vec<package::Platform>,
    /// The pictures it packs (its `assets/` pictures, `App(resources:)`), absolute: an app that depends on it packs them too
    /// ([`build_pictures`]).
    pub pictures: Vec<PathBuf>,
}

/// The packages `graph` depends on by `path:`, transitively and each once by its real directory
/// (the first path that reaches a package names it), in the order they are reached. A package
/// that does not evaluate is an error.
pub fn dependency_packages(graph: &PackageGraph) -> Result<Vec<DependencyPackage>, String> {
    let mut out: Vec<DependencyPackage> = Vec::new();
    let mut seen = BTreeSet::new();
    seen.insert(real(&graph.root));
    collect_dependency_packages(graph, &mut seen, &mut out)?;
    Ok(out)
}

fn collect_dependency_packages(
    graph: &PackageGraph,
    seen: &mut BTreeSet<PathBuf>,
    out: &mut Vec<DependencyPackage>,
) -> Result<(), String> {
    for dependency in &graph.manifest.dependencies {
        let Some(root) = dependency_root(&graph.root, dependency) else { continue };
        if !seen.insert(root.clone()) {
            continue;
        }
        let loaded = load(&root);
        let other = match loaded.as_ref() {
            Ok(other) => other,
            Err(errors) => {
                let first = errors.first().map_or(String::new(), |d| format!(": {}", d.message));
                return Err(format!(
                    "the package `{}` at {} does not evaluate{first}",
                    dependency.name,
                    root.display()
                ));
            }
        };
        let mut modules = Vec::new();
        let mut native = Vec::new();
        for (t, target) in other.manifest.targets.iter().enumerate() {
            match &target.kind {
                TargetKind::Module if other.exports_module(t) => modules.push(DependencyModule {
                    package: dependency.name.clone(),
                    name: target.name.clone(),
                    dir: other.dir(t),
                    files: other.files_for(t, true).as_ref().clone(),
                }),
                TargetKind::Native { .. } => {
                    if let Some((kotlin, swift)) = target.native_sources() {
                        native.push((target.name.clone(), other.root.join(kotlin), other.root.join(swift)));
                    }
                }
                _ => {}
            }
        }
        out.push(DependencyPackage {
            name: dependency.name.clone(),
            root,
            modules,
            native,
            platforms: other.manifest.platforms.clone(),
            pictures: other.manifest.app.resources.iter().map(|file| other.root.join(file)).collect(),
        });
        collect_dependency_packages(other, seen, out)?;
    }
    Ok(())
}

/// The pictures a build of the package at `root` packs, absolute: its own (`own`, its `App(resources:)` relative to `root`), then
/// those of every package it depends on by `path:`, nearest first (a sign-in card's photos in the account package, which every app
/// that shows the card packs). `Image("name")` draws one by its file name without the extension, so the first of a name is the one:
/// the app's own over a package's, a nearer package's over a farther one's. A manifest that does not evaluate gives the app's own.
pub fn build_pictures(root: &Path, own: &[String]) -> Vec<PathBuf> {
    let mut out: Vec<PathBuf> = own.iter().map(|file| root.join(file)).collect();
    let loaded = load(root);
    let Ok(graph) = loaded.as_ref() else { return out };
    let stem = |p: &Path| p.file_stem().map(|s| s.to_string_lossy().into_owned());
    let mut names: BTreeSet<String> = out.iter().filter_map(|p| stem(p)).collect();
    for package in dependency_packages(graph).unwrap_or_default() {
        for picture in package.pictures {
            if let Some(name) = stem(&picture)
                && names.insert(name)
            {
                out.push(picture);
            }
        }
    }
    out
}

/// Points `file`'s imports of an npm package's Bloom module (`../../node_modules/@oxy.so/core/
/// bloom/Sources/OxyCore/UserHandle`, as the checker read it) at the package's compiled entry
/// (`@oxy.so/core/bloom`), once the file is checked: the app imports the package's build.
pub fn npm_imports(file: &mut File, filename: &str) {
    let modules = NPM_MODULES.with(|m| m.borrow().clone());
    if modules.is_empty() {
        return;
    }
    let dir = absolute(Path::new(filename).parent().unwrap_or(Path::new(".")));
    for import in &mut file.imports {
        if !import.source.starts_with('.') {
            continue;
        }
        let target = absolute(&dir.join(&import.source));
        if let Some((_, specifier)) = modules.iter().find(|(module, _)| target.starts_with(module)) {
            import.source = specifier.clone();
        }
    }
}

/// The package at `root`, read once per change of its manifest or of a `Module.bloom` (one
/// added, changed or removed under a `.modules(in:)` directory).
pub fn load(root: &Path) -> Loaded {
    let root = absolute(root);
    let manifest = manifest_path(&root);
    let layout = package::is_json_manifest(&manifest);
    let stamps = |modules_in: &[(String, crate::ast::Span)]| -> Stamps {
        let mut files = vec![manifest.clone(), root.join(package::MANIFEST)];
        for (dir, _) in modules_in {
            files.extend(package::module_manifests(&root, dir));
        }
        // A package laid out by convention (bloom.json) is its folders, and its targets' dependencies its files' imports.
        if layout {
            files.extend(bloom_files(&root).iter().cloned());
        }
        files
            .into_iter()
            .map(|file| {
                let stamp = crate::ts::stamp(&file).unwrap_or((None, 0));
                (file, stamp)
            })
            .collect()
    };
    let cached = PACKAGES.with(|p| p.borrow().get(&root).cloned());
    let generation = crate::ts::frozen();
    if let Some((was, loaded, checked)) = cached {
        // Frozen files: checked once in this generation.
        if generation == Some(checked) {
            return loaded;
        }
        let modules_in =
            loaded.as_ref().as_ref().ok().map(|g| g.manifest.modules_in.as_slice()).unwrap_or_default();
        if stamps(modules_in) == was {
            if let Some(generation) = generation {
                PACKAGES.with(|p| {
                    if let Some(entry) = p.borrow_mut().get_mut(&root) {
                        entry.2 = generation;
                    }
                });
            }
            return loaded;
        }
    }
    let source = std::fs::read_to_string(&manifest).unwrap_or_default();
    let loaded =
        Rc::new(package::parse_package(&source, &manifest.to_string_lossy(), &root).map(|manifest| {
            PackageGraph { root: root.clone(), manifest, source, files: RefCell::default() }
        }));
    // A package that does not evaluate is read again next time: which `Module.bloom` files its
    // fix depends on is not known.
    if let Ok(graph) = loaded.as_ref() {
        // File routes (ADR 0010): the generated `Route` is current for whatever reads the package (a build reports its problems).
        let _ = crate::file_routes::sync(&root, &graph.manifest);
        let now = stamps(&graph.manifest.modules_in);
        PACKAGES.with(|p| p.borrow_mut().insert(root, (now, loaded.clone(), generation.unwrap_or(0))));
    }
    loaded
}

/// The manifest of the package at `root`: its `bloom.json`, else its `Package.bloom` (which a read then reports missing).
pub fn manifest_path(root: &Path) -> PathBuf {
    package::manifest_in(root).unwrap_or_else(|| root.join(package::MANIFEST))
}

/// Forgets every package and file summary this thread read.
pub fn clear() {
    crate::layout::clear();
    PACKAGES.with(|p| p.borrow_mut().clear());
    SUMMARIES.with(|s| s.borrow_mut().clear());
}

/// A file's top-level names, for its module and for importers.
#[derive(Debug, Default)]
pub struct Summary {
    pub items: Vec<(String, Access, Span)>,
    /// The instance member names of each type it declares or extends: what another file's
    /// `extension` of the type reads with an implicit `self`.
    pub members: Vec<(String, Vec<String>)>,
    /// The protocols it declares: an extension of one in any file makes generic members.
    pub protocols: Vec<String>,
    /// Its conformances' witnesses (`Post$$Titled`), with their protocols and who sees them.
    pub witnesses: Vec<(String, String, Access)>,
    /// The names its `public import`s re-export (`public import { X, Y as Z } from "./M"`: `X`,
    /// `Z`): another module's importer sees them as the module's public names.
    pub reexports: Vec<(String, Span)>,
}

/// The top-level items of the file at `path` (read once per change).
pub fn summary(path: &Path) -> Rc<Summary> {
    let stamp = crate::ts::stamp(path).unwrap_or((None, 0));
    // Its conditionals read as this build reads them: one entry per build.
    let key = (path.to_path_buf(), crate::conditions::mode());
    if let Some(found) =
        SUMMARIES.with(|s| s.borrow().get(&key).filter(|(st, _)| *st == stamp).map(|(_, v)| v.clone()))
    {
        return found;
    }
    let source = std::fs::read_to_string(path).unwrap_or_default();
    let (mut file, _, _) = crate::parser::parse(&source);
    crate::externs::lower(&mut file);
    crate::nested::hoist(&mut file);
    let members = crate::extensions::member_names(&file);
    // Its members as the functions other files call (`T$m`).
    crate::extensions::lower(&mut file);
    crate::codable::lower(&mut file, &mut Vec::new());
    let witnesses = crate::extensions::witnesses(&file)
        .into_iter()
        .map(|(name, protocol, visibility)| (name, protocol, Access::of(visibility)))
        .collect();
    let summary = Rc::new(Summary { members, witnesses, ..summarize(&file) });
    SUMMARIES.with(|s| s.borrow_mut().insert(key, (stamp, summary.clone())));
    summary
}

fn summarize(file: &File) -> Summary {
    Summary {
        members: Vec::new(),
        witnesses: Vec::new(),
        reexports: file
            .imports
            .iter()
            .filter(|i| i.public)
            .flat_map(|i| match &i.kind {
                crate::ast::ImportKind::Named(specs) => {
                    specs.iter().map(|s| (s.local().name.clone(), s.local().span)).collect()
                }
                _ => Vec::new(),
            })
            .collect(),
        protocols: file
            .items
            .iter()
            .filter(|i| matches!(i.kind, crate::ast::ItemKind::Protocol(_)))
            .map(|i| i.kind.name().name.clone())
            .collect(),
        items: file
            .items
            .iter()
            .filter(|item| !matches!(item.kind, crate::ast::ItemKind::Extension(_)))
            .map(|item| {
                let name = item.kind.name();
                (name.name.clone(), Access::of(item.visibility), name.span)
            })
            .collect(),
    }
}

/// The names a file declares. An `extension T: P` kept for its conformance (`extensions::lower`)
/// declares nothing: `T` is another file's, or another module's, and is imported as any name is.
fn declared(file: &File) -> impl Iterator<Item = &crate::ast::Ident> {
    file.items
        .iter()
        .filter(|item| !matches!(item.kind, crate::ast::ItemKind::Extension(_)))
        .map(|item| item.kind.name())
}

/// What resolving a file's modules found: errors, and what explains a name
/// the checker could not find.
#[derive(Debug, Default)]
pub struct Resolution {
    pub diagnostics: Vec<Diagnostic>,
    /// Names the file could not see, with why (`internal` elsewhere, not imported).
    hidden: HashMap<String, Hidden>,
    /// The files the resolution read (the manifest and the module's other files): a cache key.
    pub reads: Vec<PathBuf>,
    /// The file is one of a package's modules: compile it as a directory module.
    pub in_module: bool,
    /// The BloomUI forms its lowering rewrote, by their written ids (`bloomui::UiForm`).
    pub ui_forms: Vec<(crate::ast::ExprId, crate::bloomui::UiForm)>,
}

#[derive(Debug, Clone)]
enum Hidden {
    /// `internal` in another module.
    Internal { module: String, file: PathBuf },
    /// `private` in another file of this module.
    Private { file: PathBuf },
    /// `public` in a module this file does not import.
    NotImported { module: String, declared: bool, target: String },
}

/// Rewrites `file`'s module imports (see the module docs) and checks its
/// string imports. Without a package above `filename`, does nothing.
pub fn prepare(file: &mut File, source: &str, filename: &str, options: &Options) -> Resolution {
    let out = prepare_imports(file, source, filename, options);
    // A file outside a package: the protocols it declares itself.
    protocol_members(file, &BTreeMap::new());
    // Its names against the nested types it can now see (`Locale.HourCycle`).
    crate::nested::qualify(file);
    out
}

fn prepare_imports(file: &mut File, source: &str, filename: &str, options: &Options) -> Resolution {
    let mut out = Resolution { diagnostics: crate::externs::lower(file), ..Resolution::default() };
    let mut derived = crate::codable::lower(file, &mut out.diagnostics);
    derived.extend(crate::model::query_names(file));
    derived.extend(crate::extensions::actor_runners(file));
    let path = absolute(Path::new(filename));
    let tests_allowed = in_tests(&path, options);
    out.diagnostics.extend(crate::testing::lower(file, source, tests_allowed));
    if crate::stdlib::contains(&path) {
        // The standard library's files see one another's names, as one module's files do.
        let dir = path.parent().map(Path::to_path_buf).unwrap_or_default();
        let own: BTreeSet<String> = declared(file).map(|n| n.name.clone()).collect();
        let mut offered: BTreeMap<String, Vec<Offer>> = BTreeMap::new();
        for (name, _) in crate::stdlib::SOURCES.iter().filter(|(n, _)| n.ends_with(".bloom")) {
            let sibling = dir.join(name);
            if sibling == path {
                continue;
            }
            for (item, access, _) in &summary(&sibling).items {
                if *access != Access::Private {
                    offered.entry(item.clone()).or_default().push(Offer::Bloom {
                        file: sibling.clone(),
                        module: crate::stdlib::MODULE.to_string(),
                        own: true,
                    });
                }
            }
        }
        foreign_self(file, &offered, &mut derived);
        protocol_members(file, &offered);
        offer_witnesses(&mut offered, Access::Internal);
        import_uses(file, source, &dir, &own, &offered, &derived, &mut out);
        // One module's files: their `internal` names are exported for one another (`for_module`), as offered above. Without it
        // an offered internal name was no import's (B0603), and a file reading a member of its own type that a sibling's type
        // also has (`part.field` beside Time.bloom's `DateFormat.field`) could not compile.
        out.in_module = true;
        return out;
    }
    let Some(root) = options.package.clone().or_else(|| find_root(&path)) else {
        return out;
    };
    // The standard library is the compiled package's own: a file of a package it depends on by path is built with it, and
    // uses its copy (one runtime state, never two), though its modules resolve in its own package.
    let std_root = root.clone();
    let mut root = root;
    let mut loaded = load(&root);
    if loaded.as_ref().as_ref().is_ok_and(|graph| graph.target_of(&path).is_none())
        && let Some(own) = find_root(&path)
        && absolute(&own) != absolute(&root)
    {
        root = own;
        loaded = load(&root);
    }
    out.reads.push(manifest_path(&absolute(&root)));
    let graph = match loaded.as_ref() {
        Ok(graph) => {
            // Each `Module.bloom` is read with the manifest: a compile's cache key holds them.
            out.reads.extend(graph.manifest.module_files.iter().map(|f| absolute(&root).join(&f.path)));
            graph
        }
        Err(errors) => {
            // The manifest's own errors are reported by `bloom check` on it; one here says why.
            let first = errors.first().map_or(String::new(), |d| format!(": {}", d.message));
            let span = file.imports.first().map_or(Span::new(0, 0), |i| i.span);
            out.diagnostics.push(
                Diagnostic::error(
                    "B0810",
                    span,
                    format!("the package's Package.bloom does not evaluate{first}"),
                )
                .label("modules resolve through the manifest")
                .help("run `bloom check` for its errors")
                .toolchain(SPEC),
            );
            return out;
        }
    };
    let Some(index) = graph.target_of(&path) else {
        return out;
    };
    out.in_module = true;
    let (names, forms) = crate::bloomui::lower(file, &mut out.diagnostics);
    derived.extend(names);
    out.ui_forms = forms;
    let locale_names = crate::i18n::lower(file, &absolute(&root), &mut out.diagnostics);
    if locale_names.contains(&crate::i18n::LOCALE_HOOK) || crate::i18n::reads_locale(file) {
        derived.insert("observeLocalization".to_string());
    }
    derived.extend(locale_names.into_iter().map(String::from));
    let target = &graph.manifest.targets[index];
    let bindings = matches!(target.kind, TargetKind::Bindings { .. } | TargetKind::Native { .. });
    let dir = path.parent().map(Path::to_path_buf).unwrap_or_default();

    // The module's files, as walked; canonicalized only if an import names one another way.
    let mut own_files = OwnFiles::new(&graph.files_for(index, options.native));
    // What the file imports, by module.
    let mut imported: Vec<Imported> = Vec::new();
    let mut kept = Vec::new();
    let mut written = Vec::new();
    let mut lazy_from_modules = Vec::new();
    for import in std::mem::take(&mut file.imports) {
        if let ImportKind::Module(segments) = &import.kind {
            written.push(ModuleImport { segments: segments.clone(), span: import.span });
            continue;
        }
        // `import lazy { PostInsightsSheet } from "Insights"`: views of another module, named by the module, resolved below.
        if import.lazy && is_module_name(&import.source) {
            lazy_from_modules.push(import);
            continue;
        }
        // `import { type ListCardData } from "@/components/ListCard"` of a file of this module
        // (a TS import the codemod kept, written before that file was Bloom too): its names are
        // in scope already, as a sibling's are, so the import is dropped rather than read as TS,
        // which would hide them.
        // A `public import` of one is kept, from the `.bloom` file itself: it is the file's
        // re-export (`export { X } from …`).
        if import.public
            && let Some(sibling) = own_file_import(&import, &path, options)
            && own_files.contains(&sibling)
        {
            let mut kept_import = import.clone();
            kept_import.source = relative_specifier(&dir, &sibling);
            kept.push(kept_import);
            continue;
        }
        // `import lazy { Panel } from "./Panel"` of a file written for this platform only (`Panel.web.bloom`): the platform's file.
        if import.lazy
            && let Some(sibling) = own_platform_file(&import, &path, &mut own_files)
        {
            let mut kept_import = import.clone();
            kept_import.source = relative_specifier(&dir, &sibling);
            kept.push(kept_import);
            continue;
        }
        if let Some(sibling) = own_file_import(&import, &path, options)
            && own_files.contains(&sibling)
        {
            // `import lazy { Panel } from "./Panel"`: loaded when first drawn, so the import stays,
            // from the `.bloom` file itself (a sibling's names are otherwise in scope already).
            if import.lazy {
                let mut kept_import = import.clone();
                kept_import.source = relative_specifier(&dir, &sibling);
                kept.push(kept_import);
                continue;
            }
            // `import { ListCard as ListCardComponent, type ListCardData } from "@/…/ListCard"`:
            // a renaming is the only way to rename, so the renamed names stay, imported from the
            // `.bloom` file itself (`./ListCard.bloom`); the others are in scope already.
            if let ImportKind::Named(specs) = &import.kind
                && specs.iter().any(|spec| spec.alias.is_some())
            {
                let renamed: Vec<ImportSpec> =
                    specs.iter().filter(|spec| spec.alias.is_some()).cloned().collect();
                let mut kept_import = import.clone();
                kept_import.kind = ImportKind::Named(renamed);
                kept_import.source = relative_specifier(&dir, &sibling);
                kept.push(kept_import);
                continue;
            }
            out.diagnostics.push(
                Diagnostic::warning(
                    "B0901",
                    import.source_span,
                    format!("\"{}\" is a file of this module: its names are in scope", import.source),
                )
                .label("remove this import")
                .help("a module's files see each other's declarations without importing them")
                .toolchain(SPEC),
            );
            continue;
        }
        let bloom_file = import.source.ends_with(".bloom") || import.source == crate::testing::RUNTIME;
        if !bindings
            && !options.allow_ts_imports
            && !bloom_file
            && !crate::codable::is_synthetic(import.source_span)
        {
            out.diagnostics.push(string_import(&import));
        }
        kept.push(import);
    }
    file.imports = kept;
    if !bindings && !options.allow_ts_imports {
        out.diagnostics.extend(foreign_types(source));
    }
    for module_import in written {
        if let Some(found) = resolve_import(graph, index, &module_import, options.native, &mut out) {
            if imported.iter().any(|i| i.name == found.name) {
                out.diagnostics.push(
                    Diagnostic::warning(
                        "B0901",
                        module_import.span,
                        format!("`{}` is imported twice", found.name),
                    )
                    .label("remove this import")
                    .help("remove the second import")
                    .toolchain(SPEC),
                );
                continue;
            }
            imported.push(found);
        }
    }
    for import in lazy_from_modules {
        file.imports.extend(lazy_from_module(graph, index, &import, &dir, options.native, &mut out));
    }

    // Every name the file's module and imports offer: (name → where).
    let own: BTreeSet<String> = declared(file).map(|n| n.name.clone()).collect();
    let mut offered: BTreeMap<String, Vec<Offer>> = BTreeMap::new();
    let mut hidden = HashMap::default();
    for sibling in graph.files_for(index, options.native).iter() {
        // `X.native.bloom` and `X.web.bloom` are alternatives (one per platform), not siblings.
        if *sibling == path || alternatives(sibling, &path) || absolute(sibling) == absolute(&path) {
            continue;
        }
        out.reads.push(sibling.clone());
        for (name, access, _) in &summary(sibling).items {
            if *access == Access::Private {
                hidden.insert(name.clone(), Hidden::Private { file: sibling.clone() });
            } else {
                offer(
                    &mut offered,
                    name,
                    Offer::Bloom { file: sibling.clone(), module: target.name.clone(), own: true },
                );
            }
        }
    }
    for import in &imported {
        let files = match &import.source {
            Source::Target(t) => Some(graph.files_for(*t, options.native)),
            Source::Npm(files) | Source::Path(files) => Some(Rc::new(files.clone())),
            Source::Known(_) => None,
        };
        match &import.source {
            Source::Target(_) | Source::Npm(_) | Source::Path(_) => {
                let files = files.unwrap_or_default();
                for file_path in files.iter() {
                    out.reads.push(file_path.clone());
                    for (name, access, _) in &summary(file_path).items {
                        if *access == Access::Public {
                            offer(
                                &mut offered,
                                name,
                                Offer::Bloom {
                                    file: file_path.clone(),
                                    module: import.name.clone(),
                                    own: false,
                                },
                            );
                        } else {
                            hidden.entry(name.clone()).or_insert(Hidden::Internal {
                                module: import.name.clone(),
                                file: file_path.clone(),
                            });
                        }
                    }
                }
                // What its files re-export (`public import { X } from "…"`), unless one of its
                // files declares that name public itself: the module's public names too.
                for file_path in files.iter() {
                    for (name, _) in &summary(file_path).reexports {
                        let declared = offered.get(name).is_some_and(|offers| {
                            offers
                                .iter()
                                .any(|o| matches!(o, Offer::Bloom { module, .. } if *module == import.name))
                        });
                        if !declared {
                            hidden.remove(name);
                            offer(
                                &mut offered,
                                name,
                                Offer::Bloom {
                                    file: file_path.clone(),
                                    module: import.name.clone(),
                                    own: false,
                                },
                            );
                        }
                    }
                }
            }
            Source::Known(known) => {
                let Some(specifier) = known.specifier else { continue };
                for name in runtime_exports(&path, known, options) {
                    offered
                        .entry(name)
                        .or_default()
                        .push(Offer::Runtime { specifier, module: import.name.clone() });
                }
            }
        }
    }
    // The modules the file could import, for "add `import X`".
    for (t, other) in graph.manifest.targets.iter().enumerate() {
        if t == index || imported.iter().any(|i| i.name == other.name) {
            continue;
        }
        if matches!(other.kind, TargetKind::App | TargetKind::Tests) {
            continue;
        }
        let declared = target.dependencies.iter().any(|(d, _)| *d == other.name);
        for file_path in graph.files_for(t, options.native).iter() {
            for (name, access, _) in &summary(file_path).items {
                if *access == Access::Public {
                    hidden.entry(name.clone()).or_insert(Hidden::NotImported {
                        module: other.name.clone(),
                        declared,
                        target: target.name.clone(),
                    });
                }
            }
        }
    }

    // The standard library, implicitly (`crate::stdlib`): every module's names shadow it.
    for std_file in crate::stdlib::ensure(&absolute(&std_root)) {
        out.reads.push(std_file.clone());
        for (name, access, _) in &summary(&std_file).items {
            if *access == Access::Public {
                offered.entry(name.clone()).or_default().push(Offer::Bloom {
                    file: std_file.clone(),
                    module: crate::stdlib::MODULE.to_string(),
                    own: false,
                });
            }
        }
    }

    // BloomUI's types and recipes that are the embedded language's own (M8): a package file
    // names them without importing `@oxy.so/bloom-language`, as it names `VStack`.
    for name in BLOOM_UI_NAMES {
        offered.entry((*name).to_string()).or_default().push(Offer::Runtime {
            // From the entry that exports it (`/core`), never the root (`entries::module_of`).
            specifier: bloom_language_compiler::entries::module_of(name),
            module: crate::stdlib::MODULE.to_string(),
        });
    }

    foreign_self(file, &offered, &mut derived);
    protocol_members(file, &offered);
    offer_witnesses(&mut offered, Access::Public);
    import_uses(file, source, &dir, &own, &offered, &derived, &mut out);
    // Two files of a module declaring one name. A `private` declaration is its file's only,
    // as TS's file scope is: it shadows a sibling's internal or public name inside this file
    // (the sibling's is never imported here), and the sibling never sees it.
    for item in &file.items {
        if item.visibility == Visibility::Private || matches!(item.kind, crate::ast::ItemKind::Extension(_)) {
            continue;
        }
        let name = &item.kind.name().name;
        if let Some(offers) = offered.get(name)
            && let Some(Offer::Bloom { file: other, .. }) =
                offers.iter().find(|o| matches!(o, Offer::Bloom { own: true, .. }))
        {
            out.diagnostics.push(
                Diagnostic::error(
                    "B0807",
                    item.kind.name().span,
                    format!("`{name}` is also declared in {}", display(other, &graph.root)),
                )
                .label("a second declaration in this module")
                .help(if matches!(item.kind, crate::ast::ItemKind::Fn(_)) {
                    "a module's files share one namespace: rename one of them, or declare a function's overloads (told apart by their labels) in one file"
                } else {
                    "a module's files share one namespace: rename one of them"
                })
                .toolchain(SPEC),
            );
        }
    }
    out.hidden = hidden;
    out
}

/// The witnesses of the conformances the offered files declare (`Post$$Titled`), offered as the
/// files' other names are: an import of one is kept only where a call passes it. Only a declared
/// protocol's (a built-in one has none). `other`: what another module's must be (its own
/// module's are offered when not private).
fn offer_witnesses(offered: &mut BTreeMap<String, Vec<Offer>>, other: Access) {
    // Each file once, in the order offered (a set of its bytes: comparing paths component by component was a hot spot).
    let mut files: Vec<(PathBuf, Offer)> = Vec::new();
    let mut seen: HashSet<&[u8]> = HashSet::default();
    for offers in offered.values() {
        for o in offers {
            if let Offer::Bloom { file, .. } = o
                && seen.insert(file.as_os_str().as_encoded_bytes())
            {
                files.push((file.clone(), o.clone()));
            }
        }
    }
    let protocols: BTreeSet<String> =
        files.iter().flat_map(|(path, _)| summary(path).protocols.clone()).collect();
    for (path, offer) in files {
        let own = matches!(offer, Offer::Bloom { own: true, .. });
        for (name, protocol, access) in &summary(&path).witnesses {
            let visible = if own { *access != Access::Private } else { *access >= other };
            if visible && protocols.contains(protocol) && !offered.contains_key(name) {
                offered.entry(name.clone()).or_default().push(offer.clone());
            }
        }
    }
}

/// The members the file's extensions of protocols add (its own and those `offered`'s files
/// declare), generic over the conforming type (`crate::extensions::protocol_members`).
fn protocol_members(file: &mut File, offered: &BTreeMap<String, Vec<Offer>>) {
    use crate::ast::ItemKind;
    let mut protocols: BTreeSet<String> = file
        .items
        .iter()
        .filter(|i| matches!(i.kind, ItemKind::Protocol(_)))
        .map(|i| i.kind.name().name.clone())
        .collect();
    let mut files: HashSet<&[u8]> = HashSet::default();
    for offers in offered.values() {
        for o in offers {
            if let Offer::Bloom { file, .. } = o
                && files.insert(file.as_os_str().as_encoded_bytes())
            {
                protocols.extend(summary(file).protocols.iter().cloned());
            }
        }
    }
    crate::extensions::protocol_members(file, &protocols);
}

/// Implicit `self` in the file's extensions of types declared in other files (`crate::extensions`
/// rewrote only the members it could see): their members, from the files that offer the type
/// and its extensions, and each member method the rewrite names imported as if written.
fn foreign_self(file: &mut File, offered: &BTreeMap<String, Vec<Offer>>, derived: &mut BTreeSet<String>) {
    use crate::ast::ItemKind;
    let declared: BTreeSet<&str> = file
        .items
        .iter()
        .filter(|i| {
            matches!(
                i.kind,
                ItemKind::Struct(_)
                    | ItemKind::Enum(_)
                    | ItemKind::Class(_)
                    | ItemKind::View(_)
                    | ItemKind::Protocol(_)
            )
        })
        .map(|i| i.kind.name().name.as_str())
        .collect();
    let mut owners: BTreeSet<String> = BTreeSet::new();
    for item in &file.items {
        if let ItemKind::Fn(f) = &item.kind
            && let Some((owner, _, false)) = crate::extensions::demangle(&f.name.name)
            && f.params.first().is_some_and(|p| p.name.name == "self")
            && !declared.contains(owner)
            && offered.contains_key(owner)
        {
            owners.insert(owner.to_string());
        }
    }
    if owners.is_empty() {
        return;
    }
    let mut files: BTreeSet<&PathBuf> = BTreeSet::new();
    for offers in offered.values() {
        for o in offers {
            if let Offer::Bloom { file, .. } = o {
                files.insert(file);
            }
        }
    }
    let mut members: BTreeMap<String, BTreeSet<String>> = BTreeMap::new();
    for path in files {
        for (owner, names) in &summary(path).members {
            if owners.contains(owner) {
                members.entry(owner.clone()).or_default().extend(names.iter().cloned());
            }
        }
    }
    // This file's own extension members of the type.
    for item in &file.items {
        if let Some((owner, member, false)) = crate::extensions::demangle(&item.kind.name().name)
            && owners.contains(owner)
        {
            let member = crate::extensions::overload_base(member).unwrap_or(member);
            members.entry(owner.to_string()).or_default().insert(member.to_string());
        }
    }
    let members: Vec<(String, Vec<String>)> =
        members.into_iter().map(|(owner, names)| (owner, names.into_iter().collect())).collect();
    for (owner, member) in crate::extensions::foreign_implicit_self(file, &members) {
        derived.insert(crate::extensions::mangle(&owner, &member, false));
    }
}

/// The embedded language's names a package file uses as BloomUI's, without an import.
pub const BLOOM_UI_NAMES: &[&str] = &["IconComponent", "ViewModifier", "defineModifier", "defineTokens"];
/// Those of [`BLOOM_UI_NAMES`] that are TS types only (imported `type`).
const BLOOM_UI_TYPES: &[&str] = &["IconComponent", "ViewModifier"];

/// The members operators' `static func`s lower to (`extensions::operator_name`).
/// Every operator's function name (`extensions::operator_name`'s), which `a + b` and `a /= b` call.
pub(crate) const OPERATOR_MEMBERS: &[&str] = &[
    "lt",
    "add",
    "sub",
    "mul",
    "div",
    "rem",
    "neg",
    "not",
    "addAssign",
    "subAssign",
    "mulAssign",
    "divAssign",
    "remAssign",
];

/// Imports, into `file`, each name it uses (`free_names`, and the extension members
/// written after a dot) from the one place `offered` has it.
fn import_uses(
    file: &mut File,
    source: &str,
    dir: &Path,
    own: &BTreeSet<String>,
    offered: &BTreeMap<String, Vec<Offer>>,
    derived: &BTreeSet<String>,
    out: &mut Resolution,
) {
    // The names the file uses, at their first use; an extension's member (`T$m`, `T$$m`)
    // where `.m` is written.
    let mut uses = free_names(source);
    // The instance members of the file's own types (`exp` of a `TokenClaims`, `log` of an actor):
    // `exp` in its methods is `self.exp`, never the standard library's `exp(_:)`.
    let owners = crate::extensions::member_names(file);
    let local_members: BTreeSet<String> =
        owners.iter().flat_map(|(_, names)| names.iter().cloned()).collect();
    // Where each member is `self`'s: the bodies of the types (and extensions) that declare it. A
    // use of the name anywhere else (`exp(x)` in a free function beside `Claims.exp`) is the
    // standard library's.
    let mut member_scopes: BTreeMap<&str, Vec<Span>> = BTreeMap::new();
    for item in &file.items {
        let owner = match &item.kind {
            ItemKind::Struct(_) | ItemKind::Enum(_) | ItemKind::Class(_) | ItemKind::Protocol(_) => {
                item.kind.name().name.as_str()
            }
            ItemKind::Extension(x) => x.name.name.as_str(),
            _ => continue,
        };
        for (_, names) in owners.iter().filter(|(o, _)| o == owner || crate::extensions::key(owner) == o) {
            for name in names {
                member_scopes.entry(name.as_str()).or_default().push(item.span);
            }
        }
    }
    let all_uses = all_free_names(source);
    let only_a_member = |name: &str| -> bool {
        let scopes = member_scopes.get(name).map(Vec::as_slice).unwrap_or(&[]);
        all_uses
            .iter()
            .filter(|(n, _)| n == name)
            .all(|(_, at)| scopes.iter().any(|s| s.start <= at.start && at.end <= s.end))
    };
    // An enum's case declared (`case confirm(String)`) is no use of a name: a file whose only
    // `confirm` is its case's imports no `confirm` (the web's dialogs).
    let case_decls: Vec<(&str, Span)> = file
        .items
        .iter()
        .filter_map(|item| match &item.kind {
            ItemKind::Enum(e) => Some(e.variants.iter().map(|v| (v.name.name.as_str(), v.name.span))),
            _ => None,
        })
        .flatten()
        .collect();
    let only_a_case = |name: &str| -> bool {
        let decls: Vec<Span> = case_decls.iter().filter(|(n, _)| *n == name).map(|(_, s)| *s).collect();
        !decls.is_empty()
            && all_uses
                .iter()
                .filter(|(n, _)| n == name)
                .all(|(_, at)| decls.iter().any(|d| d.start == at.start))
    };
    // What derived code (`Codable`) names, as if written at the start.
    uses.extend(derived.iter().map(|n| (n.clone(), crate::codable::synthetic(Span::new(0, 0)))));
    let members = member_names(source);
    // `.animation(.linear(duration: 300))`: a motion may be the standard library's `Animation`, named by no word of the
    // file; the checker types the argument as one.
    if let Some(span) = members.get("animation")
        && !own.contains("Animation")
        && offered.contains_key("Animation")
    {
        uses.push(("Animation".to_string(), crate::codable::synthetic(*span)));
    }
    // `.presentationDetents([.medium, .fraction(0.3)])`: each detent is the standard library's `PresentationDetent`, named by no word of
    // the file; the checker types the list as one of them.
    if let Some(span) = members.get("presentationDetents")
        && !own.contains("PresentationDetent")
        && offered.contains_key("PresentationDetent")
    {
        uses.push(("PresentationDetent".to_string(), crate::codable::synthetic(*span)));
    }
    // `.bottomToolbar(.reply("Reply to @nate", text: draft, onText: { … }))`: the standard library's `BottomToolbarMode`, named by no
    // word of the file; the checker types the argument as one when it is written from a member (`docs/toolbar-contract.md` §10).
    if let Some(span) = members.get("bottomToolbar")
        && !own.contains("BottomToolbarMode")
        && offered.contains_key("BottomToolbarMode")
    {
        uses.push(("BottomToolbarMode".to_string(), crate::codable::synthetic(*span)));
    }
    // `@Environment(\.screensaver)`: the standard library's `ScreensaverContext` and its `ScreensaverHost`, named by no word of the file
    // (`screensaver?.host == .system`); the checker types the value as one.
    if let Some(span) = members.get("screensaver") {
        for name in ["ScreensaverContext", "ScreensaverHost"] {
            if !own.contains(name) && offered.contains_key(name) {
                uses.push((name.to_string(), crate::codable::synthetic(*span)));
            }
        }
    }
    let casts = cast_targets(source);
    // `Box(0)` calls the class's `init` (`Box$$init`), declared beside it.
    let called: BTreeMap<String, Span> = uses.iter().map(|(n, s)| (n.clone(), *s)).collect();
    for name in offered.keys() {
        if own.contains(name) {
            continue;
        }
        // Each name taken apart once: the standard library and the modules offer thousands, and each test below took it apart again.
        let demangled = if name.contains('$') { crate::extensions::demangle(name) } else { None };
        // A built-in type's (`Date$$init$timeIntervalSince1970`) too, by its labels.
        if let Some((owner, member, true)) = demangled
            && (member == "init" || member.starts_with("init$"))
            && let Some(span) = called.get(owner)
        {
            // Its own span: the class may be imported as a type only, its `init` never is.
            uses.push((name.clone(), crate::codable::synthetic(*span)));
            continue;
        }
        // `e as? HTTPError` and `catch let e as HTTPError` call its `cast` (`HTTPError$$cast`).
        if let Some((owner, "cast", true)) = demangled
            && let Some(span) = casts.get(owner)
        {
            // Its own span: the type is named where a type goes, its `cast` is a value.
            uses.push((name.clone(), crate::codable::synthetic(*span)));
            continue;
        }
        // `item as? Post` of an `any Titled`: `Post`'s conformance witnesses (`Post$$Titled`),
        // which the cast compares the value's with.
        if let Some((owner, member, true)) = demangled
            && member.starts_with(|c: char| c.is_ascii_uppercase())
            && let Some(span) = casts.get(owner)
        {
            uses.push((name.clone(), crate::codable::synthetic(*span)));
            continue;
        }
        // `describe(count: 2)`: each overload of a free function the file calls
        // (`describe$0$count`), picked among by the checker.
        if let Some(base) = crate::extensions::overload_base(name)
            && !base.contains('$')
            && let Some(span) = called.get(base)
        {
            uses.push((name.clone(), *span));
            continue;
        }
        // `like(id)` of a value whose type has a `callAsFunction`: no `.callAsFunction` is
        // written, so any file with a call may use it (the checker keeps the ones it resolved).
        if let Some((_, crate::check::CALL_AS_FUNCTION, false)) = demangled
            && let Some(at) = source.find('(')
        {
            // A written span (the first call's), so an import no call resolves is dropped.
            uses.push((name.clone(), Span::new(at as u32, at as u32 + 1)));
            continue;
        }
        if let Some((_, member, _)) = demangled
            && let Some(span) = members.get(member)
        {
            uses.push((name.clone(), *span));
        }
    }
    // A nested type (`Locale.HourCycle`), where its parent is used and its own name is written
    // (`Locale.HourCycle`, or `HourCycle` alone in an `extension Locale`), parents first.
    for _ in 0..4 {
        let used: BTreeSet<String> = uses.iter().map(|(n, _)| n.clone()).collect();
        let mut added = false;
        for name in offered.keys() {
            if used.contains(name) || own.contains(name) || name.contains('$') {
                continue;
            }
            let Some((parent, short)) = name.rsplit_once('.') else { continue };
            if !(used.contains(parent) || own.contains(parent)) {
                continue;
            }
            if let Some(span) = members.get(short).or_else(|| called.get(short)) {
                uses.push((name.clone(), *span));
                added = true;
            }
        }
        if !added {
            break;
        }
    }
    // A generic call's codec witness names a type's codec the source never writes
    // (`Post$$self`, `Page$$codec`, through `<T: Decodable>`): offered with the type.
    let types: BTreeMap<String, Span> = uses.iter().map(|(n, s)| (n.clone(), *s)).collect();
    for name in offered.keys() {
        // A conformance's witness (`Post$$Titled`), which a protocol extension's member passes.
        if let Some((owner, member, true)) = crate::extensions::demangle(name)
            && (matches!(member, "self" | "codec" | "init")
                || member.starts_with(|c: char| c.is_ascii_uppercase()) && types.contains_key(owner)
                // An operator's function (`Money$$add`, `Money$$lt`), which `a + b` calls.
                || OPERATOR_MEMBERS.contains(&member) && types.contains_key(owner))
            && (types.contains_key(owner) || builtin_codec(owner).is_some())
        {
            // A span of its own: a value, never the type's (type-only) import.
            let at = types.get(owner).copied().unwrap_or_default();
            uses.push((name.clone(), crate::codable::synthetic(at)));
        }
    }
    if let Some(span) = ["Codable", "Decodable", "Encodable"].iter().find_map(|p| types.get(*p)) {
        uses.push(("Codec".to_string(), *span));
    }
    // `ActivityHeatmap(…).onPressDay { day in … }` gives the day as the standard library's `ActivityHeatmapDay`, which the file names
    // nowhere: imported with the node, so the checker types `day` and a native build links the struct.
    if let Some(span) = types.get("ActivityHeatmap") {
        uses.push(("ActivityHeatmapDay".to_string(), *span));
    }
    let mut seen = BTreeSet::new();
    uses.retain(|(name, _)| seen.insert(name.clone()));
    let mut synthesized: BTreeMap<String, (String, Vec<ImportSpec>)> = BTreeMap::new();
    // `Date` is the standard library's (a JS `Date` itself): a `"js"` import of JS's does not
    // shadow it, and is dropped.
    if offered.get("Date$$get$now").is_some_and(|offers| offers.iter().any(Offer::is_std)) {
        for import in &mut file.imports {
            if import.source == "js"
                && let ImportKind::Named(specs) = &mut import.kind
            {
                specs.retain(|s| s.local().name != "Date");
            }
        }
        file.imports.retain(|i| !matches!(&i.kind, ImportKind::Named(specs) if specs.is_empty()));
    }
    // A name the file imports itself (a TS import kept in the migration mode) is that import.
    let written: BTreeSet<String> = file
        .imports
        .iter()
        .flat_map(|i| match &i.kind {
            ImportKind::Named(specs) => specs.iter().map(|s| s.local().name.clone()).collect(),
            ImportKind::Namespace(name) => vec![name.name.clone()],
            ImportKind::Module(_) => Vec::new(),
        })
        .collect();
    for (name, span) in uses {
        if own.contains(&name) || written.contains(&name) {
            continue;
        }
        let Some(offers) = offered.get(&name) else {
            continue;
        };
        // This module's own names shadow imported ones.
        let mine: Vec<&Offer> =
            offers.iter().filter(|o| matches!(o, Offer::Bloom { own: true, .. })).collect();
        let mut chosen: Vec<&Offer> = if mine.is_empty() { offers.iter().collect() } else { mine };
        if chosen.iter().any(|o| !o.is_std()) {
            chosen.retain(|o| !o.is_std());
        }
        if local_members.contains(&name) && chosen.iter().all(|o| o.is_std()) && only_a_member(&name) {
            continue;
        }
        if only_a_case(&name) {
            continue;
        }
        if chosen.len() > 1 {
            let modules: Vec<String> = chosen.iter().map(|o| format!("`{}`", o.module())).collect();
            out.diagnostics.push(
                Diagnostic::error("B0807", span, format!("`{name}` is declared in more than one place"))
                    .label(format!("in {}", modules.join(" and ")))
                    .help("rename one of them: a module's names are one namespace, and so are its imports")
                    .toolchain(SPEC),
            );
            continue;
        }
        let (key, specifier) = match chosen[0] {
            // A platform alternative is imported by its base name (`./X`): Metro picks the
            // platform's file, and the checker reads one of them.
            Offer::Bloom { file: target_file, .. } => match platform_base(target_file) {
                Some(base) => (base.to_string_lossy().into_owned(), relative_specifier(dir, &base)),
                None => (target_file.to_string_lossy().into_owned(), relative_specifier(dir, target_file)),
            },
            Offer::Runtime { specifier, .. } => (specifier.to_string(), specifier.to_string()),
        };
        let type_only = BLOOM_UI_TYPES.contains(&name.as_str()) && matches!(chosen[0], Offer::Runtime { .. });
        let spec = ImportSpec { type_only, name: Ident { name: name.clone(), span }, alias: None, span };
        synthesized.entry(key).or_insert_with(|| (specifier, Vec::new())).1.push(spec);
    }
    for (_, (specifier, specs)) in synthesized {
        let span = specs[0].span;
        file.imports.push(Import {
            kind: ImportKind::Named(specs),
            lazy: false,
            source: specifier,
            source_span: span,
            span,
            public: false,
        });
    }
}

/// A lazy import's source that names a module (`"Insights"`, `"Package.Insights"`), not a file: each segment a name, the first capitalised as a
/// module's is.
fn is_module_name(source: &str) -> bool {
    source.starts_with(|c: char| c.is_ascii_uppercase())
        && source.split('.').all(|segment| {
            segment.starts_with(|c: char| c.is_ascii_alphabetic())
                && segment.chars().all(|c| c.is_ascii_alphanumeric() || c == '_')
        })
}

/// `import lazy { PostInsightsSheet } from "Insights"`: each view of the module, by its name, imported lazily from the file that declares
/// it public (one import per file), as a lazy import of a sibling file is; a view another module draws (a sheet, a dialog) leaves the
/// importing file's chunk. The module is resolved as `import Insights` resolves it; a name it does not declare public is B0611.
fn lazy_from_module(
    graph: &PackageGraph,
    index: usize,
    import: &Import,
    dir: &Path,
    native: bool,
    out: &mut Resolution,
) -> Vec<Import> {
    let ImportKind::Named(specs) = &import.kind else { return Vec::new() };
    let segments: Vec<Ident> = import
        .source
        .split('.')
        .map(|name| Ident { name: name.to_string(), span: import.source_span })
        .collect();
    let module = ModuleImport { segments, span: import.source_span };
    let Some(found) = resolve_import(graph, index, &module, native, out) else { return Vec::new() };
    let files = match &found.source {
        Source::Target(t) => graph.files_for(*t, native),
        Source::Npm(files) | Source::Path(files) => Rc::new(files.clone()),
        Source::Known(_) => Rc::new(Vec::new()),
    };
    let mut by_file: BTreeMap<PathBuf, Vec<ImportSpec>> = BTreeMap::new();
    for spec in specs {
        let declared = files.iter().find(|file| {
            summary(file)
                .items
                .iter()
                .any(|(name, access, _)| *name == spec.name.name && *access == Access::Public)
        });
        match declared {
            Some(file) => {
                out.reads.push(file.clone());
                by_file.entry(file.clone()).or_default().push(spec.clone());
            }
            None => out.diagnostics.push(
                Diagnostic::error(
                    "B0611",
                    spec.span,
                    format!("`{}` is not a public view of `{}`", spec.name.name, found.name),
                )
                .label("`import lazy` names the module's views")
                .help(format!("name a view `{}` declares `public`", found.name))
                .spec("10-modules-and-interop"),
            ),
        }
    }
    by_file
        .into_iter()
        .map(|(file, specs)| Import {
            kind: ImportKind::Named(specs),
            source: relative_specifier(dir, &file),
            ..import.clone()
        })
        .collect()
}

/// `import lazy { Panel } from "./Panel"` where the module has no `Panel.bloom` but this platform's alternative (`Panel.web.bloom`):
/// that file, when it is one of the module's files as this compile walks them.
fn own_platform_file(import: &Import, from: &Path, own_files: &mut OwnFiles) -> Option<PathBuf> {
    let source = import.source.as_str();
    if !source.starts_with("./") || Path::new(source).extension().is_some() {
        return None;
    }
    let dir = from.parent()?;
    let stem = source.trim_start_matches("./");
    if dir.join(format!("{stem}.bloom")).is_file() {
        return None;
    }
    PLATFORMS
        .iter()
        .map(|platform| dir.join(format!("{stem}.{platform}.bloom")))
        .find(|file| own_files.contains(file))
}

/// Whether tests may be written in the file at `path`: in a `.tests` target, or outside a package.
fn in_tests(path: &Path, options: &Options) -> bool {
    let Some(root) = options.package.clone().or_else(|| find_root(path)) else { return true };
    match load(&root).as_ref() {
        Ok(graph) => {
            graph.target_of(path).is_none_or(|t| matches!(graph.manifest.targets[t].kind, TargetKind::Tests))
        }
        Err(_) => true,
    }
}

/// Turns "cannot find `X`" into why `X` is not visible, when the module knows.
pub fn explain(resolution: &Resolution, diagnostics: &mut [Diagnostic], root: Option<&Path>) {
    if resolution.hidden.is_empty() {
        return;
    }
    for diagnostic in diagnostics.iter_mut() {
        if !matches!(diagnostic.code, "B0202" | "B0204") {
            continue;
        }
        let Some(name) = diagnostic.message.split('`').nth(1) else { continue };
        let Some(why) = resolution.hidden.get(name) else { continue };
        let shown = |p: &Path| root.map_or_else(|| p.display().to_string(), |r| display(p, r));
        match why {
            Hidden::Internal { module, file } => {
                *diagnostic = Diagnostic::error(
                    "B0803",
                    diagnostic.span,
                    format!("`{name}` is internal to module `{module}`"),
                )
                .label("not `public`")
                .help(format!("mark it `public` in {} to use it from another module", shown(file)))
                .toolchain(SPEC);
            }
            Hidden::Private { file } => {
                *diagnostic = Diagnostic::error(
                    "B0804",
                    diagnostic.span,
                    format!("`{name}` is private to {}", shown(file)),
                )
                .label("`private` items are seen only by their file")
                .help("drop `private` to share it with the module's other files")
                .toolchain(SPEC);
            }
            Hidden::NotImported { module, declared, target } => {
                diagnostic.help = Some(if *declared {
                    format!("`{name}` is in module `{module}`: add `import {module}`")
                } else {
                    format!(
                        "`{name}` is in module `{module}`: add `import {module}`, and \"{module}\" to the dependencies of `{target}` in Package.bloom"
                    )
                });
            }
        }
    }
}

#[derive(Debug, Clone)]
enum Offer {
    Bloom { file: PathBuf, module: String, own: bool },
    Runtime { specifier: &'static str, module: String },
}

impl Offer {
    fn is_std(&self) -> bool {
        match self {
            Offer::Bloom { file, .. } => crate::stdlib::contains(file),
            Offer::Runtime { module, .. } => module == crate::stdlib::MODULE,
        }
    }

    fn module(&self) -> &str {
        match self {
            Offer::Bloom { module, .. } | Offer::Runtime { module, .. } => module,
        }
    }
}

#[derive(Debug)]
struct Imported {
    name: String,
    source: Source,
}

#[derive(Debug)]
enum Source {
    Target(usize),
    Known(&'static KnownPackage),
    /// A module an npm package ships (`npm_module`): its files.
    Npm(Vec<PathBuf>),
    /// A module of a package on disk (`.package("OxyCore", path: "../core/bloom")`,
    /// `path_modules`): its files.
    Path(Vec<PathBuf>),
}

/// `import Name` / `import Package.Name`, as written.
#[derive(Debug, Clone)]
pub struct ModuleImport {
    pub segments: Vec<Ident>,
    pub span: Span,
}

fn resolve_import(
    graph: &PackageGraph,
    index: usize,
    import: &ModuleImport,
    native: bool,
    out: &mut Resolution,
) -> Option<Imported> {
    let manifest = &graph.manifest;
    let target = &manifest.targets[index];
    let mut segments: Vec<&str> = import.segments.iter().map(|s| s.name.as_str()).collect();
    let span = import
        .segments
        .first()
        .map_or(import.span, |s| s.span)
        .to(import.segments.last().map_or(import.span, |s| s.span));
    if segments.len() > 1 && segments[0] == manifest.name {
        segments.remove(0);
    }
    let path = segments.join(".");
    if segments.len() != 1 {
        out.diagnostics.push(
            Diagnostic::error("B0801", span, format!("no module `{path}`"))
                .label("a module is `Name` or `Package.Name`")
                .help(format!(
                    "modules of this package are imported as `import {}.Name` or `import Name`",
                    manifest.name
                ))
                .toolchain(SPEC),
        );
        return None;
    }
    let name = segments[0];
    if name == target.name {
        out.diagnostics.push(
            Diagnostic::error("B0801", span, format!("`{name}` is this file's own module"))
                .label("its names are already in scope")
                .help("remove the import")
                .toolchain(SPEC),
        );
        return None;
    }
    if let Some(t) = graph.target(name) {
        let other = &manifest.targets[t];
        if matches!(other.kind, TargetKind::App | TargetKind::Tests) {
            out.diagnostics.push(
                Diagnostic::error("B0802", span, format!("`{name}` is an `.{}` target", other.kind.word()))
                    .label("nothing imports an app or a test target")
                    .help(format!("move what is shared into a `.module` that `{}` depends on", target.name))
                    .toolchain(SPEC),
            );
            return None;
        }
        if !target.dependencies.iter().any(|(d, _)| d == name) {
            out.diagnostics.push(
                Diagnostic::error(
                    "B0802",
                    span,
                    format!("`{}` does not depend on module `{name}`", target.name),
                )
                .label("not in its dependencies")
                .help(match &target.declared_in {
                    Some(file) => {
                        format!("add \"{name}\" to `Module(dependencies: […])` in {}", file.display())
                    }
                    None => format!(
                        "add \"{name}\" to `.{}(\"{}\", dependencies: […])` in Package.bloom",
                        target.kind.word(),
                        target.name
                    ),
                })
                .toolchain(SPEC),
            );
            return None;
        }
        return Some(Imported { name: name.to_string(), source: Source::Target(t) });
    }
    if let Some(known) = known_package(name) {
        let declared = name == "Bloom"
            || manifest.dependencies.iter().any(|d| d.name == name)
            || target.dependencies.iter().any(|(d, _)| d == name);
        if !declared {
            out.diagnostics.push(
                Diagnostic::error("B0802", span, format!("the package does not depend on `{name}`"))
                    .label("not in Package.bloom's dependencies")
                    .help(format!("run `bloom add {name}`"))
                    .toolchain(SPEC),
            );
            return None;
        }
        return Some(Imported { name: name.to_string(), source: Source::Known(known) });
    }
    // `.package("OxyCore", path: "../core/bloom")`: a module of the Bloom package on disk.
    match path_modules(graph, name, native) {
        Ok(found) if found.is_empty() => {}
        Ok(found) if found.len() > 1 => {
            let packages: Vec<&str> = found.iter().map(|f| f.package.as_str()).collect();
            out.diagnostics.push(
                Diagnostic::error(
                    "B0807",
                    span,
                    format!("module `{name}` is in more than one package: {}", packages.join(", ")),
                )
                .label("which one this import means is not known")
                .help("remove one of the dependencies, or rename the module in one of them")
                .toolchain(SPEC),
            );
            return None;
        }
        Ok(mut found) => {
            let found = found.remove(0);
            if !target.dependencies.iter().any(|(d, _)| *d == found.package) {
                out.diagnostics.push(
                    Diagnostic::error(
                        "B0802",
                        span,
                        format!("`{}` does not depend on package `{}`", target.name, found.package),
                    )
                    .label(format!("`{name}` is a module of it"))
                    .help(match &target.declared_in {
                        Some(file) => format!(
                            "add \"{}\" to `Module(dependencies: […])` in {}",
                            found.package,
                            file.display()
                        ),
                        None => format!(
                            "add \"{}\" to `.{}(\"{}\", dependencies: […])` in Package.bloom",
                            found.package,
                            target.kind.word(),
                            target.name
                        ),
                    })
                    .toolchain(SPEC),
                );
                return None;
            }
            out.reads.push(found.manifest);
            return Some(Imported { name: name.to_string(), source: Source::Path(found.files) });
        }
        Err(error) => {
            out.diagnostics.push(
                Diagnostic::error("B0810", span, error)
                    .label("modules of a dependency resolve through its manifest")
                    .help("run `bloom check` in the dependency for its errors")
                    .toolchain(SPEC),
            );
            return None;
        }
    }
    // `.package("OxyCore", npm: "@oxy.so/core", from: …)`: the Bloom module the npm package ships.
    if let Some(dependency) = manifest.dependencies.iter().find(|d| d.name == name)
        && let Some(npm) = dependency.npm.as_deref()
    {
        let (npm, _) = package::split_npm_spec(npm);
        if let Some(files) = npm_module(&graph.root, npm, name) {
            return Some(Imported { name: name.to_string(), source: Source::Npm(files) });
        }
        out.diagnostics.push(
            Diagnostic::error("B0801", span, format!("`{npm}` ships no Bloom module `{name}`"))
                .label("not in the installed package")
                .help(format!(
                    "install the package (a version that ships `bloom/Package.bloom` with `.module(\"{name}\")`)"
                ))
                .toolchain(SPEC),
        );
        return None;
    }
    let candidates: Vec<&str> = manifest
        .targets
        .iter()
        .map(|t| t.name.as_str())
        .chain(package::KNOWN_PACKAGES.iter().map(|k| k.name))
        .collect();
    let help = closest(name, candidates.iter().copied())
        .map(|n| format!("did you mean `{n}`?"))
        .unwrap_or_else(|| match manifest.modules_in.first() {
            Some((dir, _)) => format!(
                "create {dir}/{name}/Module.bloom (`let module = Module(dependencies: [])`) with the module's files beside it"
            ),
            None => {
                format!("declare it in Package.bloom: `.module(\"{name}\")` with its files in Sources/{name}/")
            }
        });
    out.diagnostics.push(
        Diagnostic::error("B0801", span, format!("no module `{name}`"))
            .label("not a target of this package or a package it depends on")
            .help(help)
            .toolchain(SPEC),
    );
    None
}

/// `Foreign<"…">` written in an app module: TS types cross only in binding modules.
fn foreign_types(source: &str) -> Vec<Diagnostic> {
    let tokens = lexer::lex(source, 0, source.len()).tokens;
    tokens
        .windows(2)
        .filter(|w| matches!(&w[0].tok, Tok::Ident(n) if n == "Foreign") && w[1].tok == Tok::P(P::Lt))
        .map(|w| {
            Diagnostic::error("B0822", w[0].span, "an app module names no TS type")
                .label("`Foreign` is for binding modules")
                .help("give the value a Bloom type, and declare the crossing in a binding module (`bloom bind`)")
                .toolchain(SPEC)
        })
        .collect()
}

fn string_import(import: &Import) -> Diagnostic {
    let source = &import.source;
    if matches!(&import.kind, ImportKind::Namespace(ns) if ns.name.starts_with("__extern")) {
        return Diagnostic::error("B0806", import.source_span, "an `extern module` belongs to a binding module")
            .label("this module is an app module")
            .help(format!(
                "move it to Bindings/<Name>/, declared as `.bindings(\"<Name>\", npm: \"{source}@<version>\")` (`bloom bind {source}` writes both)"
            ))
            .toolchain(SPEC);
    }
    let help = if source.starts_with('.') || source.starts_with('@') && source.contains("/src") {
        "import the module that holds it by name (`import Posts`), or, while migrating, compile with `--allow-ts-imports`".to_string()
    } else {
        let (package, _) = package::split_npm_spec(source);
        format!("generate a binding module with `bloom bind {package}` and `import` it by name")
    };
    Diagnostic::error("B0806", import.source_span, format!("an app module does not import \"{source}\""))
        .label("string-path imports are for binding modules")
        .help(help)
        .toolchain(SPEC)
}

/// Every name the file reads, with the span of its first use: an identifier
/// that is not a member (`.name`), a label (`name:`) or a declaration's name.
/// The member names written after `.` or `?.` (`x.padded(…)`, `T.m`), at their first use.
fn member_names(source: &str) -> BTreeMap<String, Span> {
    fn scan(source: &str, start: usize, end: usize, out: &mut BTreeMap<String, Span>) {
        let tokens = lexer::lex(source, start, end).tokens;
        for (i, token) in tokens.iter().enumerate() {
            match &token.tok {
                Tok::Ident(name)
                    if i > 0 && matches!(tokens[i - 1].tok, Tok::P(P::Dot) | Tok::P(P::QuestionDot)) =>
                {
                    out.entry(name.clone()).or_insert(token.span);
                }
                Tok::Str { parts, .. } => {
                    for part in parts {
                        if let lexer::RawPart::Interp(span) = part {
                            scan(source, span.start as usize, span.end as usize, out);
                        }
                    }
                }
                _ => {}
            }
        }
    }
    let mut out = BTreeMap::new();
    scan(source, 0, source.len(), &mut out);
    out
}

/// The types named after `as` (`e as? HTTPError`, `catch let e as HTTPError`), at their first.
fn cast_targets(source: &str) -> BTreeMap<String, Span> {
    let tokens = lexer::lex(source, 0, source.len()).tokens;
    let mut out = BTreeMap::new();
    for (i, token) in tokens.iter().enumerate() {
        if !matches!(&token.tok, Tok::Kw(kw) if kw.word() == "as") {
            continue;
        }
        let next = match tokens.get(i + 1).map(|t| &t.tok) {
            Some(Tok::P(P::Question)) => tokens.get(i + 2),
            _ => tokens.get(i + 1),
        };
        if let Some(lexer::Token { tok: Tok::Ident(name), span, .. }) = next {
            out.entry(name.clone()).or_insert(*span);
        }
    }
    out
}

pub fn free_names(source: &str) -> Vec<(String, Span)> {
    let mut seen = BTreeSet::new();
    let mut out = Vec::new();
    names_in(source, 0, source.len(), &mut seen, &mut out, false);
    out.sort_by_key(|(_, span)| span.start);
    out
}

/// Every use of each free name ([`free_names`] keeps the first).
fn all_free_names(source: &str) -> Vec<(String, Span)> {
    let mut seen = BTreeSet::new();
    let mut out = Vec::new();
    names_in(source, 0, source.len(), &mut seen, &mut out, true);
    out
}

fn names_in(
    source: &str,
    start: usize,
    end: usize,
    seen: &mut BTreeSet<String>,
    out: &mut Vec<(String, Span)>,
    every: bool,
) {
    let tokens = lexer::lex(source, start, end).tokens;
    for (i, token) in tokens.iter().enumerate() {
        let name = match &token.tok {
            Tok::Ident(name) => name,
            Tok::Str { parts, .. } => {
                // `"\(name)"`: the names inside an interpolation.
                for part in parts {
                    if let lexer::RawPart::Interp(span) = part {
                        names_in(source, span.start as usize, span.end as usize, seen, out, every);
                    }
                }
                continue;
            }
            _ => continue,
        };
        let previous = i.checked_sub(1).map(|p| &tokens[p].tok);
        // `@Environment(\.feedMode)`: the key is a name of the module (an `EnvironmentKey`
        // another of its files declares), not a member.
        let back = |n: usize| i.checked_sub(n).map(|p| &tokens[p].tok);
        let environment_key = matches!(back(2), Some(Tok::P(P::Backslash)))
            && matches!(back(3), Some(Tok::P(P::LParen)))
            && matches!(back(4), Some(Tok::Ident(attribute)) if attribute == "Environment")
            && matches!(back(5), Some(Tok::P(P::At)));
        if matches!(previous, Some(Tok::P(P::Dot | P::QuestionDot))) && !environment_key {
            continue;
        }
        if matches!(previous, Some(Tok::Kw(kw)) if kw.word() == "import") {
            continue;
        }
        // A name a declaration binds (`let href: String`, a field; `var log`), or an argument's
        // label or a parameter's name (`(href: p, …)`, `, log: …`): no use of another module's
        // `href` or `log`, which would import it (and what it imports) for nothing.
        if matches!(previous, Some(Tok::Kw(kw)) if matches!(kw.word(), "let" | "var")) {
            continue;
        }
        let next = tokens.get(i + 1).map(|t| &t.tok);
        if matches!(previous, Some(Tok::P(P::LParen | P::Comma))) && matches!(next, Some(Tok::P(P::Colon))) {
            continue;
        }
        if seen.insert(name.clone()) || every {
            out.push((name.clone(), token.span));
        }
    }
}

/// The names a runtime package exports.
fn runtime_exports(from: &Path, known: &KnownPackage, options: &Options) -> Vec<String> {
    let specifier = match known.specifier {
        Some("bloom/router") => "@oxy.so/bloom-language/router",
        _ => known.npm,
    };
    exports_of(from, specifier, options)
}

/// The names the TS module `specifier` (resolved from `from`) exports, through `export *`.
pub(crate) fn exports_of(from: &Path, specifier: &str, options: &Options) -> Vec<String> {
    let mut out = BTreeSet::new();
    let mut queue: Vec<(PathBuf, String, usize)> = vec![(from.to_path_buf(), specifier.to_string(), 0)];
    let mut visited = BTreeSet::new();
    while let Some((from, specifier, depth)) = queue.pop() {
        let Some(path) = crate::ts::resolve(&from, &specifier, options) else { continue };
        if depth > 8 || !visited.insert(path.clone()) {
            continue;
        }
        let Some(ts) = crate::ts::read(&path) else { continue };
        out.extend(ts.exports.keys().cloned());
        for star in &ts.stars {
            queue.push((path.clone(), star.clone(), depth + 1));
        }
    }
    out.into_iter().collect()
}

/// The platforms a file may be written for (`X.native.bloom`, Metro's platform extensions), and the TV bundle's (`X.tv.bloom`, docs/tv.mdx).
pub const PLATFORMS: &[&str] = &["native", "ios", "android", "web", "tv"];

/// `dir/X` for a platform file `dir/X.<platform>.bloom`.
pub fn platform_base(path: &Path) -> Option<PathBuf> {
    let stem = path.file_name()?.to_str()?.strip_suffix(".bloom")?;
    let (base, platform) = stem.rsplit_once('.')?;
    (PLATFORMS.contains(&platform) && !base.is_empty()).then(|| path.with_file_name(base))
}

/// `files` as `platform` (`android`, `ios`, `tv`) compiles them: of a set of alternatives, its own file, else the `native` one, else the default; a
/// file of another platform is left out (as Metro picks them). The TV bundle is an Android build: its `tv` file, else `android`'s, else
/// `native`'s, else the default; a `tv` file enters no other build.
pub fn for_platform(files: Vec<PathBuf>, platform: &str) -> Vec<PathBuf> {
    let rank = |p: &Path| -> Option<u8> {
        let stem = p.file_name()?.to_str()?.strip_suffix(".bloom")?;
        match stem.rsplit_once('.').filter(|(base, x)| PLATFORMS.contains(x) && !base.is_empty()) {
            Some((_, x)) if x == platform => Some(0),
            Some((_, "android")) if platform == "tv" => Some(1),
            Some((_, "native")) if platform != "web" => Some(2),
            Some(_) => None,
            None => Some(3),
        }
    };
    let key = |p: &Path| platform_base(p).unwrap_or_else(|| p.with_extension(""));
    let mut best: BTreeMap<PathBuf, (u8, PathBuf)> = BTreeMap::new();
    for file in files {
        let Some(r) = rank(&file) else { continue };
        let k = key(&file);
        if best.get(&k).is_none_or(|(was, _)| r < *was) {
            best.insert(k, (r, file));
        }
    }
    let mut out: Vec<PathBuf> = best.into_values().map(|(_, f)| f).collect();
    out.sort();
    out
}

/// Whether `a` and `b` are one module's alternatives for different platforms
/// (`X.native.bloom` and `X.web.bloom`, or either beside the default `X.bloom`).
fn alternatives(a: &Path, b: &Path) -> bool {
    let key = |p: &Path| platform_base(p).or_else(|| p.to_str()?.strip_suffix(".bloom").map(PathBuf::from));
    (platform_base(a).is_some() || platform_base(b).is_some()) && key(a).is_some() && key(a) == key(b)
}

/// Adds `offer` for `name`, once for a set of platform alternatives.
fn offer(offered: &mut BTreeMap<String, Vec<Offer>>, name: &str, offer: Offer) {
    let offers = offered.entry(name.to_string()).or_default();
    if let Offer::Bloom { file, .. } = &offer
        && offers.iter().any(|o| matches!(o, Offer::Bloom { file: other, .. } if alternatives(file, other)))
    {
        return;
    }
    offers.push(offer);
}

/// `./Row.bloom` or `../Posts/Row.bloom`: `to` from the directory `from`.
pub(crate) fn relative_specifier(from: &Path, to: &Path) -> String {
    let from: Vec<Component> = from.components().collect();
    let to_parts: Vec<Component> = to.components().collect();
    let common = from.iter().zip(&to_parts).take_while(|(a, b)| a == b).count();
    let mut out = String::new();
    if common == from.len() {
        out.push_str("./");
    }
    for _ in common..from.len() {
        out.push_str("../");
    }
    let rest: Vec<String> =
        to_parts[common..].iter().map(|c| c.as_os_str().to_string_lossy().into_owned()).collect();
    out.push_str(&rest.join("/"));
    out
}

fn display(path: &Path, root: &Path) -> String {
    path.strip_prefix(root).unwrap_or(path).display().to_string()
}

/// A built-in type whose codec a `<T: Codable>` call may pass without naming it.
fn builtin_codec(owner: &str) -> Option<()> {
    matches!(owner, "String" | "Int" | "Double" | "Bool" | "Array" | "Optional" | "Dictionary").then_some(())
}

/// The `.bloom` file a TS-style import names (`"@/zz/Card"` or `"./Card"`, no extension,
/// resolved through the `paths` map as `Card.bloom`), when it names one; `None` for an import
/// that renames a name (`{ Card as C }`), which only an import can do.
fn own_file_import(import: &Import, from: &Path, options: &Options) -> Option<PathBuf> {
    let ImportKind::Named(_) = &import.kind else { return None };
    let source = import.source.as_str();
    if source.ends_with(".bloom") || Path::new(source).extension().is_some() || source.is_empty() {
        return None;
    }
    let found = crate::ts::resolve(from, &format!("{source}.bloom"), options)?;
    (found.extension().is_some_and(|e| e == "bloom") && found.is_file()).then_some(found)
}

/// A module's files, for whether an import names one of them: by its path as walked, else (a
/// symlink, a path through `..`) canonicalized, each file once. Each import compared itself with
/// every file of the module, canonicalizing both, which was most of a compile's module resolution.
struct OwnFiles {
    files: HashSet<PathBuf>,
    canonical: Option<HashSet<PathBuf>>,
}

impl OwnFiles {
    fn new(files: &[PathBuf]) -> OwnFiles {
        OwnFiles { files: files.iter().cloned().collect(), canonical: None }
    }

    fn contains(&mut self, path: &Path) -> bool {
        if self.files.contains(path) {
            return true;
        }
        let Ok(wanted) = path.canonicalize() else { return false };
        let files = &self.files;
        self.canonical
            .get_or_insert_with(|| files.iter().filter_map(|f| f.canonicalize().ok()).collect())
            .contains(&wanted)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_build_takes_its_platforms_file_and_the_tv_bundle_its_own_first() {
        let files =
            |names: &[&str]| names.iter().map(|n| PathBuf::from(format!("/p/{n}.bloom"))).collect::<Vec<_>>();
        let all =
            files(&["Shelf", "Shelf.tv", "Row", "Row.android", "Card", "Card.native", "Card.web", "Rail.tv"]);
        let chosen = |platform: &str| -> Vec<String> {
            for_platform(all.clone(), platform)
                .iter()
                .map(|p| p.file_name().unwrap().to_string_lossy().trim_end_matches(".bloom").to_string())
                .collect()
        };
        assert_eq!(chosen("tv"), ["Card.native", "Rail.tv", "Row.android", "Shelf.tv"]);
        assert_eq!(chosen("android"), ["Card.native", "Row.android", "Shelf"]);
        assert_eq!(chosen("web"), ["Card.web", "Row", "Shelf"]);
        assert_eq!(platform_base(Path::new("/p/Shelf.tv.bloom")), Some(PathBuf::from("/p/Shelf")));
    }

    #[test]
    fn relative_specifiers() {
        let s = |a: &str, b: &str| relative_specifier(Path::new(a), Path::new(b));
        assert_eq!(s("/p/Sources/Feed", "/p/Sources/Feed/Row.bloom"), "./Row.bloom");
        assert_eq!(s("/p/Sources/Feed", "/p/Sources/Posts/Post.bloom"), "../Posts/Post.bloom");
        assert_eq!(
            s("/p/Tests/FeedTests", "/p/Bindings/Sentry/Sentry.bloom"),
            "../../Bindings/Sentry/Sentry.bloom"
        );
    }

    #[test]
    fn free_names_skip_members_and_imports() {
        let names: Vec<String> = free_names("import Posts\nview A { Text(post.title).padding(\"md\") }")
            .into_iter()
            .map(|(n, _)| n)
            .collect();
        assert_eq!(names, ["A", "Text", "post"]);
    }

    #[test]
    fn an_environment_key_is_a_free_name() {
        let names: Vec<String> =
            free_names("struct S: View {\n  @Environment(\\.feedMode) var mode\n  let k = \\.title\n}")
                .into_iter()
                .map(|(n, _)| n)
                .collect();
        assert_eq!(names, ["S", "View", "Environment", "feedMode"]);
    }

    #[test]
    fn free_names_skip_binders_and_labels() {
        let names: Vec<String> =
            free_names("struct P {\n  let href: String\n}\nfunc f(log: Int) -> P { P(href: g(log)) }")
                .into_iter()
                .map(|(n, _)| n)
                .collect();
        assert_eq!(names, ["P", "String", "func", "f", "Int", "g", "log"]);
    }
}
