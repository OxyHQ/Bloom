//! Hybrid mode: `bloom build android` for an adopted Expo app (`adopt: Expo(…)` in
//! `Package.bloom`, written by `bloom init --adopt`; ADR 0002, sections 2 and 7).
//!
//! An adopted app keeps its JS where it is, installed by its own package manager, and
//! bundled by Metro over its own Metro config. `bloom` generates and drives the native
//! project, as it does for a Bloom app, with three differences:
//!
//! - **Stopgaps.** The Expo packages listed in `stopgaps:` are linked through Expo Modules
//!   autolinking, limited to them and to the Expo modules they depend on. Every other Expo
//!   module is excluded, so a Bloom module replaces an Expo package by removing one line.
//!   Their JS resolves as it does in an Expo build; an Expo package that is neither linked
//!   nor answered by one of Bloom's shims fails the bundle, naming the line to add.
//! - **Overrides.** The app's own native config, which `bloom init --adopt` writes from the
//!   app config's evaluated plugins (`<overrides>/android/`), is a layer over the generated
//!   project: its `AndroidManifest.xml` merges over the app's (as a build-type manifest, so
//!   it wins), and its `res/`, `gradle.properties`, `proguard-rules.pro`, `app.gradle` and
//!   `google-services.json` (with Google's services plugin)
//!   are added.
//! - **The JS.** Metro runs over the app's `metro.config.js` (Expo's default config when it has
//!   none), with the app's `tsconfig.json`
//!   path aliases (which Expo's CLI resolves) and the stopgap rule above layered on top.

use std::collections::{BTreeMap, BTreeSet};
use std::path::{Path, PathBuf};
use std::process::Command;

use bloom_lang::package::Adopt;

use crate::json::{self, Value};
use crate::project::{Package, write};

/// Where a build's JS and npm packages are.
#[derive(Debug, Clone)]
pub struct Layout {
    /// React Native's project root: Metro's, and the app module's `react { root }`.
    pub root: PathBuf,
    /// The bundle's entry file.
    pub entry: PathBuf,
    /// The `node_modules` directories packages resolve from, nearest first.
    pub modules: Vec<PathBuf>,
    /// Metro's server root, which a debug build's bundle URL is relative to: the project
    /// root, or an adopted app's workspace root (as Expo's Metro config serves it).
    pub server_root: PathBuf,
}

impl Layout {
    /// A Bloom app: everything in the generated build directory.
    pub fn bloom(build: &Path) -> Layout {
        Layout {
            root: build.to_path_buf(),
            entry: build.join("index.js"),
            modules: vec![build.join("node_modules")],
            server_root: build.to_path_buf(),
        }
    }

    /// An adopted app: its own root, and the `node_modules` its package manager installed
    /// (the app's own, then each directory above it, as a workspace hoists them).
    pub fn adopted(package: &Package, adopt: &Adopt) -> Result<Layout, String> {
        let modules = package
            .root
            .ancestors()
            .map(|d| d.join("node_modules"))
            .filter(|d| d.is_dir())
            .collect::<Vec<_>>();
        if modules.is_empty() {
            return Err(format!(
                "{}: no node_modules here or above: install the app's packages first",
                package.root.display()
            ));
        }
        let mut layout = Layout {
            root: package.root.clone(),
            entry: PathBuf::new(),
            modules,
            server_root: workspace_root(&package.root),
        };
        layout.entry = layout.entry_file(&package.root, &adopt.entry)?;
        Ok(layout)
    }

    /// The installed package `name`'s directory.
    pub fn resolve(&self, name: &str) -> Option<PathBuf> {
        self.modules.iter().map(|m| m.join(name)).find(|p| p.join("package.json").is_file())
    }

    pub fn require(&self, name: &str) -> Result<PathBuf, String> {
        self.resolve(name).ok_or_else(|| format!("`{name}` is not installed (looked in {})", self.searched()))
    }

    fn searched(&self) -> String {
        self.modules.iter().map(|m| m.display().to_string()).collect::<Vec<_>>().join(", ")
    }

    /// An entry as `package.json`'s `main` names it: a path (`./index.js`, or `index.js` as
    /// Node reads `main`: relative to the app) or a package subpath (`expo-router/entry`). A
    /// bare name is the app's own file when there is one, else a package's.
    fn entry_file(&self, root: &Path, entry: &str) -> Result<PathBuf, String> {
        let candidates = |base: PathBuf| {
            let mut out = vec![base.clone()];
            for ext in ["js", "jsx", "ts", "tsx"] {
                out.push(base.with_extension(ext));
                out.push(base.join(format!("index.{ext}")));
            }
            out
        };
        let found = |base: &PathBuf| {
            candidates(base.clone()).into_iter().find(|p| p.is_file()).map(|p| crate::files::normalize(&p))
        };
        let local = root.join(entry);
        let base = if entry.starts_with('.') || entry.starts_with('/') {
            local
        } else if let Some(file) = found(&local) {
            return Ok(file);
        } else {
            let (name, sub) = split_specifier(entry);
            let dir = self.require(name)?;
            if sub.is_empty() {
                dir.join(main_of(&dir).unwrap_or_else(|| "index.js".into()))
            } else {
                dir.join(sub)
            }
        };
        found(&base).ok_or_else(|| {
            format!("the entry `{entry}` (adopt: Expo(entry:)) is not a file: {}", base.display())
        })
    }

    /// The entry as Metro serves it in a debug build: its path from the server root, without
    /// its extension (`index`, `packages/app/index`, `node_modules/expo-router/entry`).
    pub fn main_module(&self) -> String {
        let rel = crate::files::relative_url(&self.server_root, &self.entry);
        rel.strip_suffix(&format!(".{}", self.entry.extension().unwrap_or_default().to_string_lossy()))
            .unwrap_or(&rel)
            .trim_start_matches("./")
            .to_string()
    }
}

/// The root of the workspace `app` is in (the nearest directory above it, or itself, whose
/// `package.json` lists `workspaces` or that has a `pnpm-workspace.yaml`), else `app`: what
/// Expo's Metro config serves from (`getMetroServerRoot`).
pub fn workspace_root(app: &Path) -> PathBuf {
    let app = crate::files::normalize(app);
    app.ancestors()
        .find(|dir| {
            dir.join("pnpm-workspace.yaml").is_file()
                || !matches!(read_json(&dir.join("package.json")).get("workspaces"), Value::Null)
        })
        .unwrap_or(&app)
        .to_path_buf()
}

/// `@scope/name/sub/path` as (`@scope/name`, `sub/path`).
fn split_specifier(spec: &str) -> (&str, &str) {
    let parts = if spec.starts_with('@') { 2 } else { 1 };
    let mut end = 0;
    for (count, (i, _)) in spec.match_indices('/').enumerate() {
        if count + 1 == parts {
            end = i;
            break;
        }
    }
    if end == 0 { (spec, "") } else { (&spec[..end], &spec[end + 1..]) }
}

fn read_json(path: &Path) -> Value {
    std::fs::read_to_string(path).ok().and_then(|t| json::parse(&t).ok()).unwrap_or(Value::Null)
}

fn main_of(dir: &Path) -> Option<String> {
    read_json(&dir.join("package.json")).get("main").as_str().map(str::to_string)
}

fn names(value: &Value) -> Vec<String> {
    match value {
        Value::Object(fields) => fields.keys().cloned().collect(),
        _ => Vec::new(),
    }
}

fn strings(value: &Value) -> Vec<String> {
    value.as_array().iter().filter_map(|v| v.as_str().map(str::to_string)).collect()
}

/// A package Expo owns by its name.
pub fn is_expo_name(name: &str) -> bool {
    super::autolink::is_expo(name)
}

/// What a hybrid build links through Expo Modules autolinking, and which Expo JS it lets
/// through.
#[derive(Debug, Clone, PartialEq)]
pub struct ExpoLink {
    /// `expo-modules-autolinking`'s Gradle plugins (`expo-autolinking-settings`).
    pub gradle_plugin: PathBuf,
    /// The project Expo's autolinking searches from (the app's root).
    pub project_root: PathBuf,
    /// Every Expo module installed (name → directory), linked or not.
    pub modules: BTreeMap<String, PathBuf>,
    /// The Expo modules linked: the stopgaps, `expo`, and the Expo modules they depend on.
    pub linked: BTreeSet<String>,
    /// The Expo modules left out of the build.
    pub excluded: BTreeSet<String>,
    /// The Expo packages whose JS resolves: the linked ones, and the JS-only Expo packages
    /// the stopgaps list or depend on.
    pub allowed: BTreeSet<String>,
}

impl ExpoLink {
    /// Whether `name` is an Expo package (by name, or an Expo module under another name).
    pub fn is_expo(&self, name: &str) -> bool {
        is_expo_name(name) || self.modules.contains_key(name)
    }
}

/// The Expo modules installed for `root`, as Expo's autolinking finds them: name → directory.
fn search(layout: &Layout, root: &Path) -> Result<BTreeMap<String, PathBuf>, String> {
    let autolinking = layout.require("expo-modules-autolinking")?;
    let bin = autolinking.join("bin/expo-modules-autolinking.js");
    let output = Command::new("node")
        .arg(&bin)
        .args(["search", "--platform", "android", "--json"])
        .current_dir(root)
        .output()
        .map_err(|e| format!("node {}: {e}", bin.display()))?;
    if !output.status.success() {
        return Err(format!(
            "Expo's autolinking search failed:\n{}",
            String::from_utf8_lossy(&output.stderr)
        ));
    }
    let found = json::parse(&String::from_utf8_lossy(&output.stdout))
        .map_err(|e| format!("Expo's autolinking search: {e}"))?;
    let Value::Object(fields) = found else { return Err("Expo's autolinking search: not an object".into()) };
    Ok(fields
        .into_iter()
        .map(|(name, entry)| {
            let path = entry.get("path").as_str().map(PathBuf::from).unwrap_or_default();
            (name, path)
        })
        .collect())
}

/// The Expo surface of a hybrid build: `None` when the package lists no stopgaps.
pub fn expo_link(package: &Package, layout: &Layout) -> Result<Option<ExpoLink>, String> {
    let stopgaps = &package.manifest.stopgaps;
    if stopgaps.is_empty() {
        return Ok(None);
    }
    let modules = search(layout, &package.root)?;
    // The stopgaps stand on `expo` (its core and package list): it must be installed.
    layout.require("expo")?;
    let autolinking = layout.require("expo-modules-autolinking")?;
    let dir_of =
        |name: &str| modules.get(name).cloned().filter(|p| p.is_dir()).or_else(|| layout.resolve(name));
    let mut allowed = BTreeSet::new();
    let mut queue: Vec<String> = vec!["expo".to_string()];
    for stopgap in stopgaps {
        if dir_of(&stopgap.name).is_none() {
            return Err(format!(
                "the stopgap `{}` is not installed: add it to package.json, or remove its `.expo(…)` line from Package.bloom",
                stopgap.name
            ));
        }
        queue.push(stopgap.name.clone());
    }
    while let Some(name) = queue.pop() {
        if !allowed.insert(name.clone()) {
            continue;
        }
        let Some(dir) = dir_of(&name) else { continue };
        let manifest = read_json(&dir.join("package.json"));
        for dep in names(manifest.get("dependencies")) {
            if (is_expo_name(&dep) || modules.contains_key(&dep))
                && !allowed.contains(&dep)
                && dir_of(&dep).is_some()
            {
                queue.push(dep);
            }
        }
    }
    // The app's own exclusions (`expo.autolinking.android.exclude`) stay excluded.
    let app = read_json(&package.root.join("package.json"));
    let app_excluded: BTreeSet<String> =
        strings(app.get("expo").get("autolinking").get("android").get("exclude")).into_iter().collect();
    let linked: BTreeSet<String> =
        modules.keys().filter(|m| allowed.contains(*m) && !app_excluded.contains(*m)).cloned().collect();
    let excluded: BTreeSet<String> = modules.keys().filter(|m| !linked.contains(*m)).cloned().collect();
    Ok(Some(ExpoLink {
        gradle_plugin: autolinking.join("android/expo-gradle-plugin"),
        project_root: package.root.clone(),
        modules,
        linked,
        excluded,
        allowed,
    }))
}

fn quote(s: &str) -> String {
    json::write(&Value::String(s.to_string()))
}

/// The lines `settings.gradle` adds for the stopgaps: Expo's autolinking settings plugin,
/// limited to the linked modules.
pub fn settings_plugin_management(link: &ExpoLink) -> String {
    format!("  includeBuild({})\n", quote(&link.gradle_plugin.to_string_lossy()))
}

pub fn settings_body(link: &ExpoLink) -> String {
    let excluded: Vec<String> = link.excluded.iter().map(|m| quote(m)).collect();
    format!(
        "\n// The stopgaps (Package.bloom `stopgaps:`): Expo modules linked through Expo's own\n// autolinking, limited to them and the Expo modules they depend on. Every other Expo module\n// found is excluded. Linked: {linked}.\nexpoAutolinking.projectRoot = file({root})\nexpoAutolinking.exclude = [{excluded}]\nexpoAutolinking.useExpoModules()\nexpoAutolinking.useExpoVersionCatalog()\n",
        linked = link.linked.iter().cloned().collect::<Vec<_>>().join(", "),
        root = quote(&link.project_root.to_string_lossy()),
        excluded = excluded.join(", "),
    )
}

// ---- the overrides ---------------------------------------------------------------

/// The app's own native config over the generated project: `<overrides>/android/`.
#[derive(Debug, Clone, Default)]
pub struct Overrides {
    pub manifest: Option<String>,
    pub res: Option<PathBuf>,
    pub gradle_properties: Option<String>,
    pub proguard: Option<String>,
    pub app_gradle: Option<PathBuf>,
    /// The app's Firebase config (`google-services.json`, which a symlink to the Expo app
    /// config's `googleServicesFile` may be): FCM and Firebase read it through Google's plugin.
    pub google_services: Option<PathBuf>,
}

impl Overrides {
    pub fn read(package: &Package) -> Overrides {
        let Some(adopt) = &package.manifest.adopt else { return Overrides::default() };
        let dir = package.root.join(&adopt.overrides).join("android");
        let text = |f: &str| std::fs::read_to_string(dir.join(f)).ok();
        Overrides {
            manifest: text("AndroidManifest.xml"),
            res: Some(dir.join("res")).filter(|d| d.is_dir()),
            gradle_properties: text("gradle.properties"),
            proguard: text("proguard-rules.pro"),
            app_gradle: Some(dir.join("app.gradle")).filter(|f| f.is_file()),
            google_services: Some(dir.join("google-services.json")).filter(|f| f.is_file()),
        }
    }

    /// The build-type manifest: the override, with `extra` application attributes (the debug
    /// build's cleartext traffic to Metro) merged into its `<application>`: an attribute the
    /// override sets already takes `extra`'s value, and `tools:replace` lists both.
    pub fn build_type_manifest(&self, extra: &str) -> Option<String> {
        let manifest = self.manifest.as_ref()?;
        let mut text = manifest.clone();
        if !text.contains("xmlns:tools=") {
            text =
                text.replacen("<manifest ", "<manifest xmlns:tools=\"http://schemas.android.com/tools\" ", 1);
        }
        if extra.is_empty() {
            return Some(text);
        }
        let Some(at) = text.find("<application") else {
            return Some(text.replacen("</manifest>", &format!("  <application {extra} />\n</manifest>"), 1));
        };
        let start = at + "<application".len();
        let end = start + tag_end(&text[start..]);
        let existing = attributes(&text[start..end]);
        let mut added = String::new();
        // Replaced from the last, so the earlier spans stay where they are.
        let mut replaced: Vec<(std::ops::Range<usize>, String)> = Vec::new();
        for (name, value) in attributes(extra).into_iter().map(|(n, span)| (n, &extra[span])) {
            match existing.iter().find(|(n, _)| *n == name) {
                Some((_, span)) => {
                    let current = &text[start + span.start..start + span.end];
                    let merged = if name == "tools:replace" {
                        let mut list: Vec<&str> =
                            current.split(',').map(str::trim).filter(|s| !s.is_empty()).collect();
                        for item in value.split(',').map(str::trim) {
                            if !list.contains(&item) {
                                list.push(item);
                            }
                        }
                        list.join(",")
                    } else {
                        value.to_string()
                    };
                    replaced.push((start + span.start..start + span.end, merged));
                }
                None => added.push_str(&format!(" {name}=\"{value}\"")),
            }
        }
        replaced.sort_by_key(|(span, _)| std::cmp::Reverse(span.start));
        for (span, value) in replaced {
            text.replace_range(span, &value);
        }
        // `<application/>` with no children stays self-closed.
        text.insert_str(start, &added);
        Some(text)
    }
}

/// Where a start tag's attributes end (its `>` or `/>`), outside quoted values.
fn tag_end(text: &str) -> usize {
    let mut quote = None;
    for (i, c) in text.char_indices() {
        match (quote, c) {
            (Some(q), c) if c == q => quote = None,
            (None, '"' | '\'') => quote = Some(c),
            (None, '>') => return if text[..i].ends_with('/') { i - 1 } else { i },
            _ => {}
        }
    }
    text.len()
}

/// A start tag's `name="value"` attributes: each name and its value's span.
fn attributes(text: &str) -> Vec<(&str, std::ops::Range<usize>)> {
    let mut out = Vec::new();
    let mut at = 0;
    while let Some(eq) = text[at..].find('=') {
        let eq = at + eq;
        let name = text[at..eq].trim().rsplit(char::is_whitespace).next().unwrap_or("");
        let Some(open) = text[eq + 1..].find(['"', '\'']).map(|i| eq + 1 + i) else { break };
        let q = text[open..].chars().next().unwrap();
        let Some(close) = text[open + 1..].find(q).map(|i| open + 1 + i) else { break };
        out.push((name, open + 1..close));
        at = close + 1;
    }
    out
}

// ---- the JS layer ----------------------------------------------------------------

/// The Metro config of an adopted app: its own, under the stopgap rule and its tsconfig
/// path aliases; and `bloom-metro.js`, rooted at the app.
pub fn write_js(
    package: &Package,
    link: Option<&ExpoLink>,
    shim_files: &[(&str, &str)],
    shimmed: &[(&str, &str)],
    header: &str,
    driver: &str,
) -> Result<(), String> {
    let build = package.build_dir();
    let shims = build.join("shims");
    // Bloom's shims answer an Expo package only where the build does not link it.
    let linked = |n: &str| link.is_some_and(|l| l.allowed.contains(n));
    let answered: Vec<(&str, &str)> = shimmed.iter().copied().filter(|(n, _)| !linked(n)).collect();
    for (name, text) in shim_files {
        if answered.iter().any(|(_, f)| f == name) || *name == "url.js" {
            write(&shims.join(name), text)?;
        }
    }
    let shim_lines: Vec<String> =
        answered.iter().map(|(n, f)| format!("  {}: {},", quote(n), quote(f))).collect();
    let allowed: Vec<String> = link.map(|l| l.allowed.iter().map(|n| quote(n)).collect()).unwrap_or_default();
    let modules: Vec<String> = link.map(|l| l.modules.keys().map(|n| quote(n)).collect()).unwrap_or_default();
    let root = crate::files::relative_url(&build, &package.root);
    let server_root = crate::files::relative_url(&build, &workspace_root(&package.root));
    write(
        &build.join("metro.config.js"),
        &format!(
            r#"{header}// An adopted Expo app (Package.bloom `adopt:`): its own Metro config, with the stopgap rule
// and its tsconfig path aliases on top (ADR 0002, section 7).
const fs = require('node:fs');
const path = require('node:path');

const appRoot = path.resolve(__dirname, {root});
// The debug build asks for its entry relative to this (jsMainModulePath): the workspace root.
const serverRoot = path.resolve(__dirname, {server_root});
const shims = path.join(__dirname, 'shims');
const shimmed = {{
{shim_lines}
}};
// The Expo packages whose JS resolves (the stopgaps and what they need), and every Expo
// module installed: one that is not allowed has no native code in this build.
const allowed = new Set([{allowed}]);
const expoModules = new Set([{modules}]);
const packageOf = (name) => (name.startsWith('@') ? name.split('/').slice(0, 2).join('/') : name.split('/')[0]);
const isExpo = (pkg) => pkg === 'expo' || pkg.startsWith('expo-') || pkg.startsWith('@expo/') || expoModules.has(pkg);

/** A tsconfig's JSON: its comments and trailing commas removed. */
function readJsonc(file) {{
  let text;
  try {{
    text = fs.readFileSync(file, 'utf8');
  }} catch {{
    return {{}};
  }}
  let out = '';
  let inString = false;
  for (let i = 0; i < text.length; i++) {{
    const c = text[i];
    if (inString) {{
      out += c;
      if (c === '\\') out += text[++i] ?? '';
      else if (c === '"') inString = false;
    }} else if (c === '"') {{
      inString = true;
      out += c;
    }} else if (c === '/' && text[i + 1] === '/') {{
      while (i < text.length && text[i] !== '\n') i++;
      out += '\n';
    }} else if (c === '/' && text[i + 1] === '*') {{
      const end = text.indexOf('*/', i + 2);
      i = end < 0 ? text.length : end + 1;
    }} else {{
      out += c;
    }}
  }}
  return JSON.parse(out.replace(/,(\s*[}}\]])/g, '$1'));
}}

/** `compilerOptions.paths` of the app's tsconfig, or of the relative configs it extends. */
function tsPaths(file) {{
  const config = readJsonc(file);
  const dir = path.dirname(file);
  const options = config.compilerOptions ?? {{}};
  if (options.paths) return {{ base: path.resolve(dir, options.baseUrl ?? '.'), paths: options.paths }};
  for (const parent of [].concat(config.extends ?? [])) {{
    if (!parent.startsWith('.')) continue;
    const found = tsPaths(path.resolve(dir, parent.endsWith('.json') ? parent : `${{parent}}.json`));
    if (found) return found;
  }}
  return null;
}}

const aliases = tsPaths(path.join(appRoot, 'tsconfig.json'));
// Each alias with every target it lists, tried in order as TypeScript and Expo's CLI do.
const rules = aliases
  ? Object.entries(aliases.paths).map(([from, targets]) => {{
      const wild = from.endsWith('*');
      const resolved = [].concat(targets).map(
        (to) => path.resolve(aliases.base, to.replace(/\*$/, '')) + (to.endsWith('/*') ? '/' : ''),
      );
      return [wild ? from.slice(0, -1) : from, resolved, wild];
    }})
  : [];

/** The app's Metro config: its own file, else Expo's default config (no file of its own). */
function appConfig() {{
  for (const name of ['metro.config.js', 'metro.config.cjs', 'metro.config.mjs', 'metro.config.json']) {{
    const file = path.join(appRoot, name);
    // Node requires an ES module (`.mjs`) that has no top-level await; its default export is the config.
    if (fs.existsSync(file)) {{
      const loaded = require(file);
      return loaded?.__esModule || name.endsWith('.mjs') ? (loaded.default ?? loaded) : loaded;
    }}
  }}
  for (const name of ['metro.config.ts', 'metro.config.mts', 'metro.config.cts']) {{
    if (fs.existsSync(path.join(appRoot, name))) {{
      throw new Error(`${{name}}: bloom's Metro reads metro.config.js, .cjs, .mjs or .json; rename it or move its config to one of those`);
    }}
  }}
  const expo = require(require.resolve('expo/metro-config', {{ paths: [appRoot] }}));
  return expo.getDefaultConfig(appRoot);
}}

module.exports = async () => {{
  let config = appConfig();
  if (typeof config === 'function') config = await config();
  config = await config;
  config.server = {{ ...config.server, unstable_serverRoot: serverRoot }};
  // The app's Babel transformer (Expo's), told the engine is Hermes, as Expo's CLI tells it:
  // babel-preset-expo then transforms for Hermes, not for an older engine.
  if (config.transformer?.babelTransformerPath) {{
    process.env.BLOOM_UPSTREAM_BABEL_TRANSFORMER = config.transformer.babelTransformerPath;
    config.transformer.babelTransformerPath = path.join(__dirname, 'babel-transformer.js');
  }}
  const upstream = config.resolver.resolveRequest;
  config.resolver.resolveRequest = (context, name, platform) => {{
    const resolve = upstream ?? context.resolveRequest;
    if (platform !== 'web') {{
      if (shimmed[name]) return {{ type: 'sourceFile', filePath: path.join(shims, shimmed[name]) }};
      const pkg = packageOf(name);
      if (isExpo(pkg) && !allowed.has(pkg)) {{
        // Not resolved: an optional `require` (in a `try`) falls back, and an import fails the build.
        throw new Error(
          `${{name}} is an Expo package this build does not link: list it in Package.bloom's stopgaps (\`.expo("${{pkg}}")\`), or use its Bloom module (ADR 0002, section 7)`,
        );
      }}
    }}
    for (const [prefix, targets, wild] of rules) {{
      if (wild ? name.startsWith(prefix) : name === prefix) {{
        let failure;
        for (const target of targets) {{
          try {{
            return resolve(context, wild ? target + name.slice(prefix.length) : target, platform);
          }} catch (error) {{
            failure = error;
          }}
        }}
        throw failure;
      }}
    }}
    return resolve(context, name, platform);
  }};
  return config;
}};
"#,
            root = quote(&root),
            server_root = quote(&server_root),
            shim_lines = shim_lines.join("\n"),
            allowed = allowed.join(", "),
            modules = modules.join(", "),
        ),
    )?;
    write(
        &build.join("babel-transformer.js"),
        &format!(
            r#"{header}// The app's Babel transformer, with the engine a Bloom Android build runs (Hermes) in the
// options Expo's preset reads, as Expo's CLI passes it.
const upstream = require(process.env.BLOOM_UPSTREAM_BABEL_TRANSFORMER);

function withEngine(args) {{
  const options = args.options ?? {{}};
  if (options.platform === 'web') return args;
  const custom = {{ engine: 'hermes', ...(options.customTransformOptions ?? {{}}) }};
  return {{ ...args, options: {{ ...options, customTransformOptions: custom }} }};
}}

module.exports = {{
  ...upstream,
  transform: (args) => upstream.transform(withEngine(args)),
  getCacheKey: (...args) => [upstream.getCacheKey ? upstream.getCacheKey(...args) : '', 'bloom-engine-hermes'].join(':'),
}};
"#
        ),
    )?;
    write(
        &build.join("bloom-metro.js"),
        &format!(
            "{header}// Metro's project root is the adopted app's.\nprocess.env.BLOOM_METRO_ROOT = process.env.BLOOM_METRO_ROOT || require('node:path').resolve(__dirname, {root});\n{driver}",
            root = quote(&root),
        ),
    )?;
    write(&build.join(".gitignore"), "*\n")?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_specifier_splits_into_its_package_and_subpath() {
        assert_eq!(split_specifier("expo-router/entry"), ("expo-router", "entry"));
        assert_eq!(split_specifier("@scope/name/a/b"), ("@scope/name", "a/b"));
        assert_eq!(split_specifier("@scope/name"), ("@scope/name", ""));
        assert_eq!(split_specifier("react"), ("react", ""));
    }

    #[test]
    fn the_override_manifest_takes_the_debug_attributes() {
        let overrides = Overrides {
            manifest: Some(
                "<manifest xmlns:android=\"http://schemas.android.com/apk/res/android\">\n  <application>\n    <meta-data android:name=\"a\" android:value=\"b\" />\n  </application>\n</manifest>\n"
                    .into(),
            ),
            ..Overrides::default()
        };
        let debug = overrides.build_type_manifest("android:usesCleartextTraffic=\"true\"").unwrap();
        assert!(debug.contains("<application android:usesCleartextTraffic=\"true\">"), "{debug}");
        assert!(debug.contains("xmlns:tools="), "{debug}");
        let release = overrides.build_type_manifest("").unwrap();
        assert!(release.contains("  <application>\n"), "{release}");
    }

    /// An override that sets the debug attributes itself gets them once, merged: Android
    /// rejects a manifest with an attribute twice.
    #[test]
    fn the_debug_attributes_merge_with_the_overrides_own() {
        let overrides = Overrides {
            manifest: Some(
                "<manifest xmlns:android=\"http://schemas.android.com/apk/res/android\" xmlns:tools=\"http://schemas.android.com/tools\">\n  <application android:usesCleartextTraffic=\"false\" tools:replace=\"android:allowBackup\" android:allowBackup=\"false\">\n  </application>\n</manifest>\n"
                    .into(),
            ),
            ..Overrides::default()
        };
        let debug = overrides
            .build_type_manifest(
                "android:usesCleartextTraffic=\"true\" tools:replace=\"android:usesCleartextTraffic\"",
            )
            .unwrap();
        assert!(
            debug.contains("<application android:usesCleartextTraffic=\"true\" tools:replace=\"android:allowBackup,android:usesCleartextTraffic\" android:allowBackup=\"false\">"),
            "{debug}"
        );
        assert_eq!(debug.matches("usesCleartextTraffic=").count(), 1, "{debug}");
        let closed = Overrides {
            manifest: Some(
                "<manifest xmlns:tools=\"t\">\n  <application android:label=\"a>b\"/>\n</manifest>\n".into(),
            ),
            ..Overrides::default()
        };
        let debug = closed.build_type_manifest("android:usesCleartextTraffic=\"true\"").unwrap();
        assert!(
            debug.contains("<application android:usesCleartextTraffic=\"true\" android:label=\"a>b\"/>"),
            "{debug}"
        );
    }

    fn temp(name: &str, files: &[(&str, &str)]) -> PathBuf {
        let root = std::env::temp_dir().join(format!("bloom-hybrid-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        for (path, text) in files {
            let path = root.join(path);
            std::fs::create_dir_all(path.parent().unwrap()).unwrap();
            std::fs::write(path, text).unwrap();
        }
        std::fs::create_dir_all(root.join("node_modules")).unwrap();
        crate::files::normalize(&root)
    }

    /// `main: "index.js"` (what `bloom init --adopt` writes when package.json has no `main`)
    /// is the app's file, as Node reads it; a package subpath still resolves as a package.
    #[test]
    fn a_bare_entry_is_the_apps_own_file() {
        let root = temp(
            "entry",
            &[
                ("index.js", ""),
                ("node_modules/expo-router/package.json", "{}"),
                ("node_modules/expo-router/entry.js", ""),
            ],
        );
        let layout = Layout {
            root: root.clone(),
            entry: PathBuf::new(),
            modules: vec![root.join("node_modules")],
            server_root: root.clone(),
        };
        assert_eq!(layout.entry_file(&root, "index.js").unwrap(), root.join("index.js"));
        assert_eq!(layout.entry_file(&root, "index").unwrap(), root.join("index.js"));
        let router = layout.entry_file(&root, "expo-router/entry").unwrap();
        assert_eq!(router, root.join("node_modules/expo-router/entry.js"));
        let layout = Layout { entry: router, ..layout };
        assert_eq!(layout.main_module(), "node_modules/expo-router/entry");
        let _ = std::fs::remove_dir_all(&root);
    }

    /// In a workspace (most Oxy apps are `packages/frontend` of one), Metro serves from the
    /// workspace root, so the debug build's entry is named from there, hoisted or not.
    #[test]
    fn a_workspace_apps_entry_is_named_from_the_workspace_root() {
        let root = temp(
            "workspace",
            &[
                ("package.json", "{ \"workspaces\": [\"packages/*\"] }"),
                ("packages/app/package.json", "{ \"main\": \"expo-router/entry\" }"),
                ("packages/app/index.js", ""),
                ("node_modules/expo-router/package.json", "{}"),
                ("node_modules/expo-router/entry.js", ""),
            ],
        );
        let app = root.join("packages/app");
        assert_eq!(workspace_root(&app), root);
        let layout = Layout {
            root: app.clone(),
            entry: PathBuf::new(),
            modules: vec![root.join("node_modules")],
            server_root: workspace_root(&app),
        };
        let hoisted =
            Layout { entry: layout.entry_file(&app, "expo-router/entry").unwrap(), ..layout.clone() };
        assert_eq!(hoisted.main_module(), "node_modules/expo-router/entry");
        let own = Layout { entry: layout.entry_file(&app, "index.js").unwrap(), ..layout };
        assert_eq!(own.main_module(), "packages/app/index");
        let _ = std::fs::remove_dir_all(&root);
    }

    /// The generated Metro config of an adopted app, run by Node: an app with no
    /// `metro.config.js` gets Expo's default config, and a tsconfig alias tries each target.
    #[test]
    fn the_metro_config_falls_back_to_expos_and_to_later_alias_targets() {
        let root = temp(
            "metro",
            &[
                (
                    "Package.bloom",
                    "let package = Package(name: \"Shop\", platforms: [.android(26)], adopt: Expo(entry: \"index.js\"), targets: [])",
                ),
                ("index.js", ""),
                (
                    "tsconfig.json",
                    "{ \"compilerOptions\": { \"paths\": { \"@/*\": [\"./missing/*\", \"./src/*\"] } } }",
                ),
                ("src/thing.ts", ""),
                ("node_modules/expo/package.json", "{ \"name\": \"expo\" }"),
                (
                    "node_modules/expo/metro-config.js",
                    "exports.getDefaultConfig = (root) => ({ projectRoot: root, resolver: {}, transformer: {} });",
                ),
            ],
        )
        .canonicalize()
        .unwrap();
        let package = Package::load(&root).unwrap();
        write_js(&package, None, &[], &[], "", "").unwrap();
        let script = r#"
const fs = require('node:fs');
(async () => {
  const config = await require(process.argv[1])();
  const resolve = (_context, name) => {
    if (!fs.existsSync(`${name}.ts`)) throw new Error(`no ${name}`);
    return { type: 'sourceFile', filePath: `${name}.ts` };
  };
  const found = config.resolver.resolveRequest({ resolveRequest: resolve }, '@/thing', 'android');
  console.log(JSON.stringify({ root: config.projectRoot, server: config.server.unstable_serverRoot, found: found.filePath }));
})().catch((error) => { console.error(error); process.exit(1); });
"#;
        let output = Command::new("node")
            .args(["-e", script])
            .arg(package.build_dir().join("metro.config.js"))
            .output()
            .unwrap();
        let stdout = String::from_utf8_lossy(&output.stdout);
        assert!(output.status.success(), "{stdout}{}", String::from_utf8_lossy(&output.stderr));
        let shown = json::parse(stdout.trim()).unwrap();
        assert_eq!(shown.get("root").as_str(), Some(root.to_str().unwrap()));
        assert_eq!(shown.get("server").as_str(), Some(root.to_str().unwrap()));
        assert_eq!(shown.get("found").as_str(), Some(root.join("src/thing.ts").to_str().unwrap()));
        let _ = std::fs::remove_dir_all(&root);
    }
}
