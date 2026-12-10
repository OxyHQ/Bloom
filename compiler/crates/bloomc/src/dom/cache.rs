//! The DOM compile cache (`.bloom/cache/dom/`): each `.bloom` file the DOM build or `bloom check`'s web pass compiled
//! without errors, its text's hash, the files that compile read, and its module (`<key>.ts`). A file whose key still
//! holds is not compiled again: `bloom build web` after `bloom check`, or after another build, compiles only what changed
//! (every build compiled all of the page's modules again).
//!
//! A key is the compiler and how it compiles (`dev`, TS imports), the package's layout (its manifests and every `.bloom`
//! path of its directories and of the packages it depends on, so a file added to a module or a manifest edited compiles
//! everything again), the file's path and text, and the text of every file its compile read, transitively through the
//! files the cache knows what they read. The standard library is the compiler's own (its digest holds it) and is read as
//! its text, as is a file outside those directories.

use std::collections::{BTreeMap, HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use crate::build::{compiler_digest, hash};
use crate::project::Package;

const HEADER: &str = "bloom-dom 2";

struct Entry {
    key: u128,
    /// The hash of the file's text when it was compiled.
    content: u128,
    deps: Vec<PathBuf>,
}

/// A run's view of the cache: what it read, and what it compiled and kept.
pub(crate) struct DomCache {
    dir: PathBuf,
    digest: u128,
    /// The directories whose `.bloom` files are read through what they read, and the standard library's (read as text).
    dirs: Vec<PathBuf>,
    std_dir: PathBuf,
    entries: HashMap<PathBuf, Entry>,
    /// This run's files: what each compile read, and its module.
    used: Mutex<BTreeMap<PathBuf, (Vec<PathBuf>, String)>>,
    /// Files whose entry this run does not trust (their key did not hold).
    forgotten: Mutex<HashSet<PathBuf>>,
    contents: Mutex<HashMap<PathBuf, u128>>,
}

impl DomCache {
    /// The cache of `package`'s DOM modules compiled with `dev` and `allow_ts_imports`.
    pub(crate) fn load(package: &Package, dev: bool, allow_ts_imports: bool) -> Result<DomCache, String> {
        let std_dir = bloom_lang::stdlib::dir(&package.root);
        let dependencies = super::dependency_roots(package)?;
        let dirs: Vec<PathBuf> = package
            .source_dirs()
            .into_iter()
            .chain(dependencies.iter().cloned())
            .chain([std_dir.clone()])
            .collect();
        // The layout: the manifests and every `.bloom` path, sorted.
        let mut layout = Vec::new();
        for root in std::iter::once(&package.root).chain(&dependencies) {
            let manifest = bloom_lang::modules::manifest_path(root);
            layout.extend(manifest.as_os_str().as_encoded_bytes());
            layout.extend(std::fs::read(&manifest).unwrap_or_default());
        }
        let mut files = Vec::new();
        for dir in &dirs {
            if *dir != std_dir {
                walk(dir, &mut files);
            }
        }
        files.sort();
        files.dedup();
        for file in &files {
            layout.extend(file.as_os_str().as_encoded_bytes());
            layout.push(0);
        }
        let digest = hash(&[&compiler_digest(dev).to_le_bytes(), &[u8::from(allow_ts_imports)], &layout]);
        let dir = package.dot().join("cache/dom");
        let entries = read_index(&dir.join("index"), digest);
        Ok(DomCache {
            dir,
            digest,
            dirs,
            std_dir,
            entries,
            used: Mutex::new(BTreeMap::new()),
            forgotten: Mutex::new(HashSet::new()),
            contents: Mutex::new(HashMap::new()),
        })
    }

    /// What `file`'s last compile read (the file read: a `.web.bloom` alternative where there is one), when its text is
    /// the one that compile read: what the file reaches, before its key is known.
    pub(crate) fn known(&self, file: &Path) -> Option<Vec<PathBuf>> {
        let entry = self.entries.get(file)?;
        if self.forgotten.lock().expect("the cache").contains(file) {
            return None;
        }
        (self.keys().content(file) == entry.content).then(|| entry.deps.clone())
    }

    /// The modules compiled from `files` whose keys hold and whose modules are stored (each such file is this run's
    /// then). Asked once every file the build reaches is known ([`Self::known`], [`Self::record`]).
    pub(crate) fn fresh(&self, files: &[PathBuf]) -> Vec<Option<String>> {
        let graph = {
            let used = self.used.lock().expect("the cache");
            Graph::new(&self.entries, &used, &self.keys())
        };
        let forgotten = self.forgotten.lock().expect("the cache").clone();
        files
            .iter()
            .map(|file| {
                let entry = self.entries.get(file)?;
                if forgotten.contains(file) || graph.key(file, &self.keys()) != Some(entry.key) {
                    return None;
                }
                let code = std::fs::read_to_string(self.dir.join(format!("{:032x}.ts", entry.key))).ok()?;
                self.used.lock().expect("the cache").insert(file.clone(), (entry.deps.clone(), code.clone()));
                Some(code)
            })
            .collect()
    }

    /// `file`'s entry is not trusted for the rest of this run: it is compiled again.
    pub(crate) fn forget(&self, file: &Path) {
        self.forgotten.lock().expect("the cache").insert(file.to_path_buf());
    }

    /// `file` compiled now, with no errors: its module and the files its compile read (as the compiler gave them).
    pub(crate) fn record(&self, file: &Path, deps: &[PathBuf], code: &str) {
        let cwd = std::env::current_dir().unwrap_or_default();
        let deps = deps.iter().map(|d| crate::files::normalize(&cwd.join(d))).collect();
        self.used.lock().expect("the cache").insert(file.to_path_buf(), (deps, code.to_string()));
    }

    /// Writes this run's files with their keys (the cache's other files are kept, while their modules are) and drops the
    /// modules no entry names.
    pub(crate) fn save(self) -> Result<(), String> {
        std::fs::create_dir_all(&self.dir).map_err(|e| format!("{}: {e}", self.dir.display()))?;
        let mut index: BTreeMap<PathBuf, Entry> = BTreeMap::new();
        {
            let used = self.used.lock().expect("the cache");
            let keys = self.keys();
            let graph = Graph::new(&self.entries, &used, &keys);
            for (file, (deps, code)) in used.iter() {
                let Some(key) = graph.key(file, &keys) else { continue };
                let path = self.dir.join(format!("{key:032x}.ts"));
                if !path.is_file() {
                    std::fs::write(&path, code).map_err(|e| format!("{}: {e}", path.display()))?;
                }
                index.insert(file.clone(), Entry { key, content: keys.content(file), deps: deps.clone() });
            }
        }
        let forgotten = self.forgotten.into_inner().expect("the cache");
        for (file, entry) in self.entries {
            if !forgotten.contains(&file) {
                index.entry(file).or_insert(entry);
            }
        }
        let keep: HashSet<String> = index.values().map(|e| format!("{:032x}.ts", e.key)).collect();
        if let Ok(read) = std::fs::read_dir(&self.dir) {
            for item in read.flatten() {
                let name = item.file_name().to_string_lossy().into_owned();
                if name.ends_with(".ts") && !keep.contains(&name) {
                    let _ = std::fs::remove_file(item.path());
                }
            }
        }
        let mut text = format!("{HEADER} {:032x}\n", self.digest);
        for (file, entry) in &index {
            text.push_str(&format!("{}\t{:032x}\t{:032x}", file.display(), entry.key, entry.content));
            for dep in &entry.deps {
                text.push('\t');
                text.push_str(&dep.to_string_lossy());
            }
            text.push('\n');
        }
        let path = self.dir.join("index");
        std::fs::write(&path, text).map_err(|e| format!("{}: {e}", path.display()))
    }

    fn keys(&self) -> Keys<'_> {
        Keys { dirs: &self.dirs, std_dir: &self.std_dir, digest: self.digest, contents: &self.contents }
    }
}

struct Keys<'a> {
    dirs: &'a [PathBuf],
    std_dir: &'a Path,
    digest: u128,
    contents: &'a Mutex<HashMap<PathBuf, u128>>,
}

impl Keys<'_> {
    fn content(&self, path: &Path) -> u128 {
        if let Some(&known) = self.contents.lock().expect("the cache").get(path) {
            return known;
        }
        let content = match std::fs::read(path) {
            Ok(bytes) => hash(&[&bytes]),
            Err(_) => 0,
        };
        self.contents.lock().expect("the cache").insert(path.to_path_buf(), content);
        content
    }
}

/// The files a run knows what their compiles read (this run's, else the cache's), by number: a key is the closure of a
/// file through them, and comparing paths component by component made a build of Mention's 500 modules take 9 s.
struct Graph {
    paths: Vec<PathBuf>,
    ids: HashMap<Vec<u8>, usize>,
    /// Each file's place among the paths sorted, the order a key hashes them in.
    rank: Vec<usize>,
    /// What each file's compile read, when the file is one of the package's directories' `.bloom` files and it is known.
    deps: Vec<Option<Vec<usize>>>,
}

impl Graph {
    fn new(
        entries: &HashMap<PathBuf, Entry>,
        used: &BTreeMap<PathBuf, (Vec<PathBuf>, String)>,
        keys: &Keys<'_>,
    ) -> Graph {
        let mut graph = Graph { paths: Vec::new(), ids: HashMap::new(), rank: Vec::new(), deps: Vec::new() };
        let known = used.iter().map(|(file, (deps, _))| (file, deps)).chain(
            entries.iter().filter(|(file, _)| !used.contains_key(*file)).map(|(file, e)| (file, &e.deps)),
        );
        let mut lists = Vec::new();
        for (file, deps) in known {
            let id = graph.id(file);
            let own = file.extension().is_some_and(|e| e == "bloom")
                && !file.starts_with(keys.std_dir)
                && keys.dirs.iter().any(|d| file.starts_with(d));
            if own {
                lists.push((id, deps));
            }
        }
        for (id, deps) in lists {
            let deps = deps.iter().map(|d| graph.id(d)).collect();
            graph.deps[id] = Some(deps);
        }
        let mut order: Vec<usize> = (0..graph.paths.len()).collect();
        order.sort_by(|&a, &b| {
            graph.paths[a].as_os_str().as_encoded_bytes().cmp(graph.paths[b].as_os_str().as_encoded_bytes())
        });
        graph.rank = vec![0; order.len()];
        for (place, id) in order.into_iter().enumerate() {
            graph.rank[id] = place;
        }
        graph
    }

    fn id(&mut self, path: &Path) -> usize {
        let bytes = path.as_os_str().as_encoded_bytes();
        if let Some(&id) = self.ids.get(bytes) {
            return id;
        }
        let id = self.paths.len();
        self.paths.push(path.to_path_buf());
        self.ids.insert(bytes.to_vec(), id);
        self.deps.push(None);
        id
    }

    /// `file`'s key: the digest, its path, and the text of every file in its closure by path (a `.bloom` file of the
    /// package's directories through what its compile read, where that is known). `None` for a file the graph does
    /// not hold.
    fn key(&self, file: &Path, keys: &Keys<'_>) -> Option<u128> {
        let start = *self.ids.get(file.as_os_str().as_encoded_bytes())?;
        let mut seen = vec![false; self.paths.len()];
        let mut closure = Vec::new();
        let mut stack = vec![start];
        while let Some(id) = stack.pop() {
            if std::mem::replace(&mut seen[id], true) {
                continue;
            }
            closure.push(id);
            if let Some(deps) = &self.deps[id] {
                stack.extend(deps.iter().copied().filter(|&d| !seen[d]));
            }
        }
        closure.sort_by_key(|&id| self.rank[id]);
        // The file itself first: the files of a module read one another, so their closures are the same set.
        let mut bytes = keys.digest.to_le_bytes().to_vec();
        bytes.extend(file.as_os_str().as_encoded_bytes());
        bytes.push(0);
        for id in closure {
            bytes.extend(self.paths[id].as_os_str().as_encoded_bytes());
            bytes.extend(keys.content(&self.paths[id]).to_le_bytes());
        }
        Some(hash(&[&bytes]))
    }
}

fn read_index(path: &Path, digest: u128) -> HashMap<PathBuf, Entry> {
    let Ok(text) = std::fs::read_to_string(path) else { return HashMap::new() };
    let mut lines = text.lines();
    if lines.next() != Some(format!("{HEADER} {digest:032x}").as_str()) {
        return HashMap::new();
    }
    lines
        .filter_map(|line| {
            let mut fields = line.split('\t');
            let file = PathBuf::from(fields.next()?);
            let key = u128::from_str_radix(fields.next()?, 16).ok()?;
            let content = u128::from_str_radix(fields.next()?, 16).ok()?;
            Some((file, Entry { key, content, deps: fields.map(PathBuf::from).collect() }))
        })
        .collect()
}

/// The `.bloom` files under `dir` (dot directories and `node_modules` aside).
fn walk(dir: &Path, out: &mut Vec<PathBuf>) {
    let Ok(entries) = std::fs::read_dir(dir) else { return };
    for entry in entries.flatten() {
        let name = entry.file_name();
        let name = name.to_string_lossy();
        if name.starts_with('.') || name == "node_modules" {
            continue;
        }
        let path = entry.path();
        if entry.file_type().is_ok_and(|t| t.is_dir()) {
            walk(&path, out);
        } else if name.ends_with(".bloom") {
            out.push(path);
        }
    }
}
