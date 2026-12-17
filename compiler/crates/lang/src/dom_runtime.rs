//! The DOM renderer's runtime (ADR 0004): `runtime/web/src`, which the modules bloomc emits import
//! from [`MODULE`]; Bloom's glyphs are [`GLYPHS`].
//!
//! The compiler embeds it, read from the runtime's source at build time: `bloom build web` writes it
//! beside the compiled modules (`.bloom/build-dom/.bloom/dom/`) and bundles that copy, so a build
//! needs no install and always draws with the runtime of the compiler that emitted it.

use std::path::{Path, PathBuf};

/// The `@oxy.so/bloom-language` release that publishes this runtime (`runtime/web/package.json`).
pub const LANGUAGE_VERSION: &str = "3.3.0";

/// Where emitted modules import the runtime from.
pub const MODULE: &str = "@oxy.so/bloom-language/dom";

/// Where emitted modules import Bloom's glyphs from, one export each (`Icon(.edit)`'s
/// `GlyphMetaEditprism`), never the React components `@oxy.so/bloom/icons/<Name>` are.
pub const GLYPHS: &str = "@oxy.so/bloom-language/dom/glyphs";

/// The development tools (`bloom dev web`): what a module compiled with [`crate::Options::devtools`]
/// imports its `$dev…` names from. Only `bloom dev web` serves it (the compiler's own `dev.ts`); a
/// production build never emits an import of it, and its modules are not among [`SOURCES`].
pub const DEV: &str = "@oxy.so/bloom-language/dom/dev";

/// The names emitted modules import from [`DEV`] rather than [`MODULE`].
pub const DEV_NAMES: &[&str] = &["$devAt", "$devState", "$devView"];

/// The runtime's files: (file name, contents), every module of `src/dom/` (found by `build.rs`, so a new module needs no entry here). The
/// React host is not among them: a DOM build has no React.
pub const SOURCES: &[(&str, &str)] = include!(concat!(env!("OUT_DIR"), "/dom_sources.rs"));

/// A glyph's path as its table writes it (`"M4 12…"`, a JS string literal), by its export's name (`GlyphMetaEditprism`); none for a name the
/// table does not hold. An emitted module writes the paths it draws in itself (`const GlyphMetaEditprism = "…";`) rather than importing them
/// from the table: the bundler keeps a module with the views that draw it, while the table, read by nearly every view, was split into
/// the chunk every page loads with every glyph the whole app draws (Mention's first load carried 114 KB of paths).
pub fn glyph_path(name: &str) -> Option<&'static str> {
    use std::collections::HashMap;
    use std::sync::OnceLock;
    static PATHS: OnceLock<HashMap<&'static str, &'static str>> = OnceLock::new();
    PATHS
        .get_or_init(|| {
            let table =
                SOURCES.iter().find(|(file, _)| *file == "glyphs.ts").map(|(_, text)| *text).unwrap_or("");
            table
                .lines()
                .filter_map(|line| {
                    let rest = line.strip_prefix("export const ")?;
                    let (name, value) = rest.split_once(" = ")?;
                    let value = value.strip_suffix(';')?;
                    (value.starts_with('"') && value.ends_with('"')).then_some((name, value))
                })
                .collect()
        })
        .get(name)
        .copied()
}

/// The language's string helpers (the strings and their break table, nothing of the UI): what the
/// standard library's `text.ts` re-exports. A DOM build bundles the compiler's copy, under
/// [`TEXT_DIR`], so an app with no `node_modules` resolves it.
pub const TEXT: &str = "@oxy.so/bloom-language/text";

/// Where the embedded copy of [`TEXT`] is, beside the runtime's files.
const TEXT_DIR: &str = "text";

/// Each published specifier and the file of the embedded copy it resolves to in a DOM build.
pub const SPECIFIERS: &[(&str, &str)] = &[
    (MODULE, "index.ts"),
    // The pool and the picture of a video: the standard library's `VideoPlayer` imports `videoAttach`, `videoPlay`… from here.
    (VIDEO, "video.ts"),
    (GLYPHS, "glyphs.ts"),
    (TEXT, "text/text.ts"),
    // The entry a package file's `defineTokens` is imported from: the DOM's own table of values.
    (APP_TOKENS, "app-tokens.ts"),
    // A module that runs in a worker (`@worker extern module`): the page's side and the worker's.
    (WORKER, "worker-module.ts"),
    // `SecretVault`'s store, which the standard library re-exports and a worker's module opens its keys with.
    (SECRET_VAULT, "secret-vault.ts"),
    // `IsolatedKey`'s store, which the standard library re-exports and a worker's module seals what it holds with.
    (ISOLATED_KEY, "isolated-key.ts"),
];

/// The specifier of a worker module's two sides (`workerModule`, `serveWorkerModule`): what `bloom-worker:<path>` and the worker
/// script the build makes for a `@worker extern module` import.
pub const WORKER: &str = "@oxy.so/bloom-language/dom/worker";

/// The specifier of `SecretVault`'s store on the web, for a module that runs in a worker.
pub const SECRET_VAULT: &str = "@oxy.so/bloom-language/dom/secret-vault";

/// The specifier of `IsolatedKey`'s store on the web (non-extractable `CryptoKey`s), for a module that runs in a worker.
pub const ISOLATED_KEY: &str = "@oxy.so/bloom-language/dom/isolated-key";

/// The prefix of the module the lowering of a `@worker extern module "<path>"` imports (`bloom-worker:<path>`): its one export,
/// `call(name, …args)`, runs the module's function in the module's worker. Each web build resolves it (the bundle's plugin, `bloom
/// dev web`'s resolver, `bloom test`'s preload).
pub const WORKER_PREFIX: &str = "bloom-worker:";

/// The worker script of the module at `module` (a specifier its importer resolves): it imports the module and serves its functions.
pub fn worker_script(module: &str, runtime: &str) -> String {
    format!(
        "// Generated by bloom: the worker of {module}.\nimport * as module from {module:?};\nimport {{ serveWorkerModule }} from {runtime:?};\nserveWorkerModule(module);\n"
    )
}

/// The name a page loads `AudioStream`'s worklets under, from its own origin (`audio-stream.ts`' `AUDIO_STREAM_WORKLET`): never a `blob:`
/// URL, which a page whose policy allows only its own scripts refuses. `bloom build web` writes the file when its bundle names it, and
/// `bloom dev web` serves it.
pub const AUDIO_STREAM_WORKLET: &str = "bloom-audio-stream.js";

/// The worklets' source (`runtime/web/src/audio-stream-worklet.js`), written as [`AUDIO_STREAM_WORKLET`].
pub fn audio_stream_worklet() -> &'static str {
    SOURCES.iter().find(|(file, _)| *file == "audio-stream-worklet.js").map_or("", |(_, text)| *text)
}

/// The specifier of the video pool (`VideoPlayer`'s `videoAttach`, `videoPlay`, `videoPause`, `videoSeek`).
pub const VIDEO: &str = "@oxy.so/bloom-language/video-view";

/// The specifier of `defineTokens` (the language's `/core` entry), which the DOM build resolves to [`SPECIFIERS`]' `app-tokens.ts`.
pub const APP_TOKENS: &str = "@oxy.so/bloom-language/core";

/// The stylesheet's module (`STYLESHEET`, the CSS as a `String.raw` template, which the React
/// host injects).
const STYLES: &str = include_str!("../../../../runtime/web/src/styles.generated.ts");

/// The stylesheet: the theme's variables (light and dark) and the nodes' rules, read from its
/// module between the template's quotes (the generator keeps backticks and `${` out of it).
pub fn stylesheet() -> &'static str {
    let start = STYLES.find("String.raw`").map_or(0, |at| at + "String.raw`".len());
    let end = STYLES.rfind('`').filter(|&end| end >= start).unwrap_or(STYLES.len());
    &STYLES[start..end]
}

/// Where a package's copy of the runtime is.
pub fn dir(root: &Path) -> PathBuf {
    root.join(".bloom").join("dom")
}

/// Writes the runtime under `root` (each file only when it differs) and returns its directory.
pub fn ensure(root: &Path) -> std::io::Result<PathBuf> {
    let dir = dir(root);
    std::fs::create_dir_all(&dir)?;
    let text =
        crate::stdlib::LANGUAGE_TEXT.iter().map(|(name, contents)| (format!("{TEXT_DIR}/{name}"), *contents));
    let files = SOURCES
        .iter()
        .map(|(name, contents)| (name.to_string(), *contents))
        .chain([("bloom.css".to_string(), stylesheet())])
        .chain(text);
    for (name, contents) in files {
        let path = dir.join(&name);
        if std::fs::read_to_string(&path).ok().as_deref() == Some(contents) {
            continue;
        }
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        std::fs::write(&path, contents)?;
    }
    Ok(dir)
}

#[cfg(test)]
mod tests {
    /// Every module a runtime file imports with a relative path is embedded too: a runtime module added to the source tree but not to
    /// [`SOURCES`] builds in the repository (the files are all there) and fails in a standalone build (`bloom test`, `bloom build web
    /// --renderer dom`) with `Cannot find module`, as `agent-avatar-account-colors.generated` did.
    #[test]
    fn every_module_the_embedded_runtime_imports_is_embedded() {
        let names: Vec<&str> = super::SOURCES.iter().map(|(name, _)| *name).collect();
        let mut missing = Vec::new();
        for (file, text) in super::SOURCES {
            let dir = std::path::Path::new(file).parent().unwrap_or(std::path::Path::new(""));
            // An import commented out is no import (lottie-web's `// import Howl from '../../3rd_party/howler'`).
            let code: String = text
                .lines()
                .filter(|line| !line.trim_start().starts_with("//"))
                .collect::<Vec<_>>()
                .join("\n");
            let text = code.as_str();
            for marker in ["from '", "from \"", "import('", "import(\""] {
                let quote = marker.chars().last().unwrap();
                for piece in text.split(marker).skip(1) {
                    let Some(path) = piece.split(quote).next() else { continue };
                    if !path.starts_with("./") && !path.starts_with("../") {
                        continue;
                    }
                    let joined = dir.join(path);
                    let mut parts: Vec<String> = Vec::new();
                    for c in joined.components() {
                        match c {
                            std::path::Component::ParentDir => {
                                parts.pop();
                            }
                            std::path::Component::Normal(p) => parts.push(p.to_string_lossy().into_owned()),
                            _ => {}
                        }
                    }
                    let target = parts.join("/");
                    let found = [
                        target.clone(),
                        format!("{target}.ts"),
                        format!("{target}.js"),
                        format!("{target}/index.ts"),
                    ]
                    .iter()
                    .any(|c| names.contains(&c.as_str()));
                    if !found {
                        missing.push(format!("{file} imports {path}"));
                    }
                }
            }
        }
        missing.sort();
        missing.dedup();
        assert!(
            missing.is_empty(),
            "the embedded runtime imports modules it does not embed:\n{}",
            missing.join("\n")
        );
    }

    /// The worklets a page loads for `AudioStream` are the runtime's file, under the name the runtime asks for.
    #[test]
    fn the_audio_stream_worklets_are_served_under_the_name_the_runtime_loads() {
        let worklet = super::audio_stream_worklet();
        for processor in
            ["registerProcessor('bloom-audio-capture'", "registerProcessor('bloom-audio-playback'"]
        {
            assert!(worklet.contains(processor), "{processor}");
        }
        let runtime = super::SOURCES
            .iter()
            .find(|(file, _)| *file == "audio-stream.ts")
            .map(|(_, text)| *text)
            .unwrap();
        assert!(
            runtime.contains(&format!("AUDIO_STREAM_WORKLET = '{}'", super::AUDIO_STREAM_WORKLET)),
            "audio-stream.ts loads another name"
        );
    }

    #[test]
    fn the_stylesheet_is_the_css_of_its_module() {
        let css = super::stylesheet();
        assert!(css.starts_with("/* Generated by scripts/dom/generate.ts"), "{}", &css[..80]);
        assert!(css.ends_with("}\n") && !css.contains('`'), "{}", &css[css.len() - 80..]);
    }
}
