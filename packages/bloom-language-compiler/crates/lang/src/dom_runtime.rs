//! The DOM renderer's runtime (ADR 0004). It is `@oxy.so/bloom-language`'s, published at
//! [`MODULE`] (`src/dom/`), and what the modules bloomc emits with `--renderer dom` import; Bloom's
//! glyphs are [`GLYPHS`], and the React interop host `@oxy.so/bloom-language/dom/react`.
//!
//! The compiler also embeds a copy, read from the language's source at build time: `bloom build
//! web --renderer dom` writes it beside the compiled modules (`.bloom/build-dom/.bloom/dom/`) and
//! bundles that copy, so a standalone build needs no install and always draws with the runtime of
//! the compiler that emitted it. An app that bundles the modules itself (Metro) resolves the
//! published package, pinned to this compiler's release (`bloomc::expo::RUNTIME`).

use std::path::{Path, PathBuf};

/// The `@oxy.so/bloom-language` release this compiler emits for, the one that publishes the runtime
/// it imports: an app that bundles the modules itself (Metro) must resolve this version
/// (`bloomc`'s `expo::RUNTIME` pins it, and its test keeps it equal to the language's version).
pub const LANGUAGE_VERSION: &str = "2.15.0";

/// Where emitted modules import the runtime from.
pub const MODULE: &str = "@oxy.so/bloom-language/dom";

/// Where emitted modules import Bloom's glyphs from, one export each (`Icon(.edit)`'s
/// `RiEditLine`), never the React components `@oxy.so/bloom/icons/<Name>` are.
pub const GLYPHS: &str = "@oxy.so/bloom-language/dom/glyphs";

/// The React interop host (`BloomDomHost`), the migration's temporary bridge: what a module
/// compiled with [`crate::Options::react_exports`] wraps its exported views with.
pub const REACT: &str = "@oxy.so/bloom-language/dom/react";

/// The names emitted modules import from [`REACT`] rather than [`MODULE`].
pub const REACT_NAMES: &[&str] = &["$reactView"];

/// The development tools (`bloom dev web`): what a module compiled with [`crate::Options::devtools`]
/// imports its `$dev…` names from. Only `bloom dev web` serves it (the compiler's own `dev.ts`); a
/// production build never emits an import of it, and its modules are not among [`SOURCES`].
pub const DEV: &str = "@oxy.so/bloom-language/dom/dev";

/// The names emitted modules import from [`DEV`] rather than [`MODULE`].
pub const DEV_NAMES: &[&str] = &["$devAt", "$devState", "$devView"];

/// The runtime's files: (file name, contents). The React host is not among them: a DOM build
/// has no React.
pub const SOURCES: &[(&str, &str)] = &[
    ("index.ts", include_str!("../../../../bloom-language/src/dom/index.ts")),
    ("reactive.ts", include_str!("../../../../bloom-language/src/dom/reactive.ts")),
    ("core.ts", include_str!("../../../../bloom-language/src/dom/core.ts")),
    ("app-nodes.ts", include_str!("../../../../bloom-language/src/dom/app-nodes.ts")),
    ("top-toolbar.ts", include_str!("../../../../bloom-language/src/dom/top-toolbar.ts")),
    ("bottom-bar.ts", include_str!("../../../../bloom-language/src/dom/bottom-bar.ts")),
    ("bottom-toolbar.ts", include_str!("../../../../bloom-language/src/dom/bottom-toolbar.ts")),
    ("nodes.ts", include_str!("../../../../bloom-language/src/dom/nodes.ts")),
    ("alia-light.ts", include_str!("../../../../bloom-language/src/dom/alia-light.ts")),
    ("modifiers.ts", include_str!("../../../../bloom-language/src/dom/modifiers.ts")),
    ("rows.ts", include_str!("../../../../bloom-language/src/dom/rows.ts")),
    ("card-frame.ts", include_str!("../../../../bloom-language/src/dom/card-frame.ts")),
    ("actions.ts", include_str!("../../../../bloom-language/src/dom/actions.ts")),
    ("error-boundary.ts", include_str!("../../../../bloom-language/src/dom/error-boundary.ts")),
    ("video.ts", include_str!("../../../../bloom-language/src/dom/video.ts")),
    ("deck.ts", include_str!("../../../../bloom-language/src/dom/deck.ts")),
    ("svg-icon.ts", include_str!("../../../../bloom-language/src/dom/svg-icon.ts")),
    ("variants.ts", include_str!("../../../../bloom-language/src/dom/variants.ts")),
    ("variant-properties.ts", include_str!("../../../../bloom-language/src/dom/variant-properties.ts")),
    ("environment.ts", include_str!("../../../../bloom-language/src/dom/environment.ts")),
    ("tokens.generated.ts", include_str!("../../../../bloom-language/src/dom/tokens.generated.ts")),
    ("icons.generated.ts", include_str!("../../../../bloom-language/src/dom/icons.generated.ts")),
    ("glyphs.generated.ts", include_str!("../../../../bloom-language/src/dom/glyphs.generated.ts")),
    ("overlay.ts", include_str!("../../../../bloom-language/src/dom/overlay.ts")),
    ("sheet-drag.ts", include_str!("../../../../bloom-language/src/dom/sheet-drag.ts")),
    ("glass-presentation.ts", include_str!("../../../../bloom-language/src/dom/glass-presentation.ts")),
    ("sheet.ts", include_str!("../../../../bloom-language/src/dom/sheet.ts")),
    ("floating.ts", include_str!("../../../../bloom-language/src/dom/floating.ts")),
    ("listbox.ts", include_str!("../../../../bloom-language/src/dom/listbox.ts")),
    ("observable.ts", include_str!("../../../../bloom-language/src/dom/observable.ts")),
    ("navigate.ts", include_str!("../../../../bloom-language/src/dom/navigate.ts")),
    ("document-head.ts", include_str!("../../../../bloom-language/src/dom/document-head.ts")),
    ("chord.ts", include_str!("../../../../bloom-language/src/dom/chord.ts")),
    ("kbd.ts", include_str!("../../../../bloom-language/src/dom/kbd.ts")),
    ("shortcuts.ts", include_str!("../../../../bloom-language/src/dom/shortcuts.ts")),
    ("command.ts", include_str!("../../../../bloom-language/src/dom/command.ts")),
    ("toast.ts", include_str!("../../../../bloom-language/src/dom/toast.ts")),
    ("open-url.ts", include_str!("../../../../bloom-language/src/dom/open-url.ts")),
    ("insets.ts", include_str!("../../../../bloom-language/src/dom/insets.ts")),
    ("navigation.ts", include_str!("../../../../bloom-language/src/dom/navigation.ts")),
    ("keyboard-overlay.ts", include_str!("../../../../bloom-language/src/dom/keyboard-overlay.ts")),
    ("chat-shell.ts", include_str!("../../../../bloom-language/src/dom/chat-shell.ts")),
    ("power-selector.ts", include_str!("../../../../bloom-language/src/dom/power-selector.ts")),
    (
        "power-selector.generated.ts",
        include_str!("../../../../bloom-language/src/dom/power-selector.generated.ts"),
    ),
    ("morph.ts", include_str!("../../../../bloom-language/src/dom/morph.ts")),
    ("navigator.ts", include_str!("../../../../bloom-language/src/dom/navigator.ts")),
    (
        "navigation-history.ts",
        include_str!("../../../../bloom-language/src/dom/navigation-history.ts"),
    ),
    ("navigation-url.ts", include_str!("../../../../bloom-language/src/dom/navigation-url.ts")),
    ("route-pattern.ts", include_str!("../../../../bloom-language/src/dom/route-pattern.ts")),
    (
        "scroll-restoration.ts",
        include_str!("../../../../bloom-language/src/dom/scroll-restoration.ts"),
    ),
    ("composer-states.ts", include_str!("../../../../bloom-language/src/dom/composer-states.ts")),
    ("composer.ts", include_str!("../../../../bloom-language/src/dom/composer.ts")),
    (
        "composer-bar.generated.ts",
        include_str!("../../../../bloom-language/src/dom/composer-bar.generated.ts"),
    ),
    (
        "portable-composer.generated.ts",
        include_str!("../../../../bloom-language/src/dom/portable-composer.generated.ts"),
    ),
    ("text-field.ts", include_str!("../../../../bloom-language/src/dom/text-field.ts")),
    ("text-field.generated.ts", include_str!("../../../../bloom-language/src/dom/text-field.generated.ts")),
    ("menu.ts", include_str!("../../../../bloom-language/src/dom/menu.ts")),
    ("display.ts", include_str!("../../../../bloom-language/src/dom/display.ts")),
    ("list.ts", include_str!("../../../../bloom-language/src/dom/list.ts")),
    ("dock.ts", include_str!("../../../../bloom-language/src/dom/dock.ts")),
    ("chat.ts", include_str!("../../../../bloom-language/src/dom/chat.ts")),
    ("markdown.ts", include_str!("../../../../bloom-language/src/dom/markdown.ts")),
    (
        "markdown-parser.generated.js",
        include_str!("../../../../bloom-language/src/dom/markdown-parser.generated.js"),
    ),
    ("agent-avatar.ts", include_str!("../../../../bloom-language/src/dom/agent-avatar.ts")),
    ("agent-avatar-bav.ts", include_str!("../../../../bloom-language/src/dom/agent-avatar-bav.ts")),
    (
        "agent-avatar-account-colors.generated.ts",
        include_str!("../../../../bloom-language/src/dom/agent-avatar-account-colors.generated.ts"),
    ),
    ("agent-avatar-files.ts", include_str!("../../../../bloom-language/src/dom/agent-avatar-files.ts")),
    ("avatar-group.ts", include_str!("../../../../bloom-language/src/dom/avatar-group.ts")),
    ("activity-heatmap.ts", include_str!("../../../../bloom-language/src/dom/activity-heatmap.ts")),
    ("hover-card.ts", include_str!("../../../../bloom-language/src/dom/hover-card.ts")),
    ("user-hover-card.ts", include_str!("../../../../bloom-language/src/dom/user-hover-card.ts")),
    (
        "agent-avatar-selection.ts",
        include_str!("../../../../bloom-language/src/dom/agent-avatar-selection.ts"),
    ),
    (
        "agent-avatars/alfred-loops.generated.ts",
        include_str!("../../../../bloom-language/src/dom/agent-avatars/alfred-loops.generated.ts"),
    ),
    (
        "agent-avatars/alfred-still.generated.ts",
        include_str!("../../../../bloom-language/src/dom/agent-avatars/alfred-still.generated.ts"),
    ),
    (
        "agent-avatars/blue_beret-loops.generated.ts",
        include_str!("../../../../bloom-language/src/dom/agent-avatars/blue_beret-loops.generated.ts"),
    ),
    (
        "agent-avatars/blue_beret-still.generated.ts",
        include_str!("../../../../bloom-language/src/dom/agent-avatars/blue_beret-still.generated.ts"),
    ),
    (
        "agent-avatars/blue_spectacles-loops.generated.ts",
        include_str!("../../../../bloom-language/src/dom/agent-avatars/blue_spectacles-loops.generated.ts"),
    ),
    (
        "agent-avatars/blue_spectacles-still.generated.ts",
        include_str!("../../../../bloom-language/src/dom/agent-avatars/blue_spectacles-still.generated.ts"),
    ),
    (
        "agent-avatars/clippo-loops.generated.ts",
        include_str!("../../../../bloom-language/src/dom/agent-avatars/clippo-loops.generated.ts"),
    ),
    (
        "agent-avatars/clippo-still.generated.ts",
        include_str!("../../../../bloom-language/src/dom/agent-avatars/clippo-still.generated.ts"),
    ),
    (
        "agent-avatars/coral_monocle-loops.generated.ts",
        include_str!("../../../../bloom-language/src/dom/agent-avatars/coral_monocle-loops.generated.ts"),
    ),
    (
        "agent-avatars/coral_monocle-still.generated.ts",
        include_str!("../../../../bloom-language/src/dom/agent-avatars/coral_monocle-still.generated.ts"),
    ),
    (
        "agent-avatars/gus-loops.generated.ts",
        include_str!("../../../../bloom-language/src/dom/agent-avatars/gus-loops.generated.ts"),
    ),
    (
        "agent-avatars/gus-still.generated.ts",
        include_str!("../../../../bloom-language/src/dom/agent-avatars/gus-still.generated.ts"),
    ),
    (
        "agent-avatars/lime_frog-loops.generated.ts",
        include_str!("../../../../bloom-language/src/dom/agent-avatars/lime_frog-loops.generated.ts"),
    ),
    (
        "agent-avatars/lime_frog-still.generated.ts",
        include_str!("../../../../bloom-language/src/dom/agent-avatars/lime_frog-still.generated.ts"),
    ),
    (
        "agent-avatars/lime_headphones-loops.generated.ts",
        include_str!("../../../../bloom-language/src/dom/agent-avatars/lime_headphones-loops.generated.ts"),
    ),
    (
        "agent-avatars/lime_headphones-still.generated.ts",
        include_str!("../../../../bloom-language/src/dom/agent-avatars/lime_headphones-still.generated.ts"),
    ),
    (
        "agent-avatars/purple_heart-loops.generated.ts",
        include_str!("../../../../bloom-language/src/dom/agent-avatars/purple_heart-loops.generated.ts"),
    ),
    (
        "agent-avatars/purple_heart-still.generated.ts",
        include_str!("../../../../bloom-language/src/dom/agent-avatars/purple_heart-still.generated.ts"),
    ),
    ("theme.ts", include_str!("../../../../bloom-language/src/dom/theme.ts")),
    ("paint.ts", include_str!("../../../../bloom-language/src/dom/paint.ts")),
    (
        "paint-engine.generated.js",
        include_str!("../../../../bloom-language/src/dom/paint-engine.generated.js"),
    ),
    ("structure.generated.ts", include_str!("../../../../bloom-language/src/dom/structure.generated.ts")),
    ("app-tokens.ts", include_str!("../../../../bloom-language/src/dom/app-tokens.ts")),
];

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
    (GLYPHS, "glyphs.generated.ts"),
    (TEXT, "text/text.ts"),
    // The entry a package file's `defineTokens` is imported from: the DOM's own table of values.
    (APP_TOKENS, "app-tokens.ts"),
];

/// The specifier of the video pool (`VideoPlayer`'s `videoAttach`, `videoPlay`, `videoPause`, `videoSeek`).
pub const VIDEO: &str = "@oxy.so/bloom-language/video-view";

/// The specifier of `defineTokens` (the language's `/core` entry), which the DOM build resolves to [`SPECIFIERS`]' `app-tokens.ts`.
pub const APP_TOKENS: &str = "@oxy.so/bloom-language/core";

/// The stylesheet's module (`STYLESHEET`, the CSS as a `String.raw` template, which the React
/// host injects).
const STYLES: &str = include_str!("../../../../bloom-language/src/dom/styles.generated.ts");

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
        assert!(missing.is_empty(), "the embedded runtime imports modules it does not embed:\n{}", missing.join("\n"));
    }

    #[test]
    fn the_stylesheet_is_the_css_of_its_module() {
        let css = super::stylesheet();
        assert!(css.starts_with("/* Generated by scripts/dom/generate.ts"), "{}", &css[..80]);
        assert!(css.ends_with("}\n") && !css.contains('`'), "{}", &css[css.len() - 80..]);
    }
}
