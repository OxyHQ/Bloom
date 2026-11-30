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

/// Where emitted modules import the runtime from.
pub const MODULE: &str = "@oxy.so/bloom-language/dom";

/// Where emitted modules import Bloom's glyphs from, one export each (`Icon(.edit)`'s
/// `RiEditLine`), never the React components `@oxy.so/bloom/icons/<Name>` are.
pub const GLYPHS: &str = "@oxy.so/bloom-language/dom/glyphs";

/// The runtime's files: (file name, contents). The React host is not among them: a DOM build
/// has no React.
pub const SOURCES: &[(&str, &str)] = &[
    ("index.ts", include_str!("../../../../bloom-language/src/dom/index.ts")),
    ("reactive.ts", include_str!("../../../../bloom-language/src/dom/reactive.ts")),
    ("core.ts", include_str!("../../../../bloom-language/src/dom/core.ts")),
    ("nodes.ts", include_str!("../../../../bloom-language/src/dom/nodes.ts")),
    ("modifiers.ts", include_str!("../../../../bloom-language/src/dom/modifiers.ts")),
    ("tokens.generated.ts", include_str!("../../../../bloom-language/src/dom/tokens.generated.ts")),
    ("icons.generated.ts", include_str!("../../../../bloom-language/src/dom/icons.generated.ts")),
    ("glyphs.generated.ts", include_str!("../../../../bloom-language/src/dom/glyphs.generated.ts")),
    ("overlay.ts", include_str!("../../../../bloom-language/src/dom/overlay.ts")),
    ("listbox.ts", include_str!("../../../../bloom-language/src/dom/listbox.ts")),
];

/// Each published specifier and the file of the embedded copy it resolves to in a DOM build.
pub const SPECIFIERS: &[(&str, &str)] = &[(MODULE, "index.ts"), (GLYPHS, "glyphs.generated.ts")];

/// The stylesheet: the theme's variables (light and dark) and the nodes' rules.
pub const STYLESHEET: &str = include_str!("../../../../bloom-language/src/dom/bloom.generated.css");

/// Where a package's copy of the runtime is.
pub fn dir(root: &Path) -> PathBuf {
    root.join(".bloom").join("dom")
}

/// Writes the runtime under `root` (each file only when it differs) and returns its directory.
pub fn ensure(root: &Path) -> std::io::Result<PathBuf> {
    let dir = dir(root);
    std::fs::create_dir_all(&dir)?;
    for (name, contents) in SOURCES.iter().copied().chain([("bloom.css", STYLESHEET)]) {
        let path = dir.join(name);
        if std::fs::read_to_string(&path).ok().as_deref() == Some(contents) {
            continue;
        }
        std::fs::write(&path, contents)?;
    }
    Ok(dir)
}
