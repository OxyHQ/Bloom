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
pub const LANGUAGE_VERSION: &str = "2.12.0";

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

/// The runtime's files: (file name, contents). The React host is not among them: a DOM build
/// has no React.
pub const SOURCES: &[(&str, &str)] = &[
    ("index.ts", include_str!("../../../../bloom-language/src/dom/index.ts")),
    ("reactive.ts", include_str!("../../../../bloom-language/src/dom/reactive.ts")),
    ("core.ts", include_str!("../../../../bloom-language/src/dom/core.ts")),
    ("nodes.ts", include_str!("../../../../bloom-language/src/dom/nodes.ts")),
    ("modifiers.ts", include_str!("../../../../bloom-language/src/dom/modifiers.ts")),
    ("environment.ts", include_str!("../../../../bloom-language/src/dom/environment.ts")),
    ("tokens.generated.ts", include_str!("../../../../bloom-language/src/dom/tokens.generated.ts")),
    ("icons.generated.ts", include_str!("../../../../bloom-language/src/dom/icons.generated.ts")),
    ("glyphs.generated.ts", include_str!("../../../../bloom-language/src/dom/glyphs.generated.ts")),
    ("overlay.ts", include_str!("../../../../bloom-language/src/dom/overlay.ts")),
    ("floating.ts", include_str!("../../../../bloom-language/src/dom/floating.ts")),
    ("listbox.ts", include_str!("../../../../bloom-language/src/dom/listbox.ts")),
    ("observable.ts", include_str!("../../../../bloom-language/src/dom/observable.ts")),
    ("navigate.ts", include_str!("../../../../bloom-language/src/dom/navigate.ts")),
    ("open-url.ts", include_str!("../../../../bloom-language/src/dom/open-url.ts")),
    ("insets.ts", include_str!("../../../../bloom-language/src/dom/insets.ts")),
    ("navigation.ts", include_str!("../../../../bloom-language/src/dom/navigation.ts")),
    ("menu.ts", include_str!("../../../../bloom-language/src/dom/menu.ts")),
    ("app-tokens.ts", include_str!("../../../../bloom-language/src/dom/app-tokens.ts")),
    ("avatar.ts", include_str!("../../../../bloom-language/src/dom/avatar.ts")),
    ("avatar.generated.ts", include_str!("../../../../bloom-language/src/dom/avatar.generated.ts")),
    ("avatar-group.ts", include_str!("../../../../bloom-language/src/dom/avatar-group.ts")),
    ("sparkline.ts", include_str!("../../../../bloom-language/src/dom/sparkline.ts")),
    ("text-field.ts", include_str!("../../../../bloom-language/src/dom/text-field.ts")),
    ("text-field.generated.ts", include_str!("../../../../bloom-language/src/dom/text-field.generated.ts")),
    ("list-item.ts", include_str!("../../../../bloom-language/src/dom/list-item.ts")),
    ("field.ts", include_str!("../../../../bloom-language/src/dom/field.ts")),
    ("trust-badge.ts", include_str!("../../../../bloom-language/src/dom/trust-badge.ts")),
    ("trust-badge.generated.ts", include_str!("../../../../bloom-language/src/dom/trust-badge.generated.ts")),
    ("action-bar.ts", include_str!("../../../../bloom-language/src/dom/action-bar.ts")),
    ("image.ts", include_str!("../../../../bloom-language/src/dom/image.ts")),
];

/// Whether the DOM's glyph table (`glyphs.generated.ts`) draws `name`: Bloom's one-path glyphs in a
/// 24-unit viewBox. A glyph it lacks is B0960, not a bundle that fails to link.
pub fn has_glyph(name: &str) -> bool {
    let table = SOURCES.iter().find(|(file, _)| *file == "glyphs.generated.ts").map_or("", |(_, t)| t);
    table.contains(&format!("export const {name} = "))
}

/// Each published specifier and the file of the embedded copy it resolves to in a DOM build.
pub const SPECIFIERS: &[(&str, &str)] = &[(MODULE, "index.ts"), (GLYPHS, "glyphs.generated.ts")];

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
    for (name, contents) in SOURCES.iter().copied().chain([("bloom.css", stylesheet())]) {
        let path = dir.join(name);
        if std::fs::read_to_string(&path).ok().as_deref() == Some(contents) {
            continue;
        }
        std::fs::write(&path, contents)?;
    }
    Ok(dir)
}

#[cfg(test)]
mod tests {
    #[test]
    fn the_stylesheet_is_the_css_of_its_module() {
        let css = super::stylesheet();
        assert!(css.starts_with("/* Generated by scripts/dom/generate.ts"), "{}", &css[..80]);
        // The last rule, or the end of a page-only part (`/*end*/`, which `bloom build` prunes by).
        assert!(
            (css.ends_with("}\n") || css.ends_with("/*end*/\n")) && !css.contains('`'),
            "{}",
            &css[css.len() - 80..]
        );
    }
}
