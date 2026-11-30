//! The DOM renderer's runtime (ADR 0004), embedded as the standard library is: bloomc writes it to
//! a package's `.bloom/dom/` when it builds for the DOM (`--renderer dom`), and the modules it
//! emits import it from there (`crate::stdlib::dom_module`). No package export is involved: the
//! runtime is the compiler's, versioned with it.

use std::path::{Path, PathBuf};

/// The runtime's files: (file name, contents).
pub const SOURCES: &[(&str, &str)] = &[
    ("index.ts", include_str!("../../../runtime/dom/index.ts")),
    ("reactive.ts", include_str!("../../../runtime/dom/reactive.ts")),
    ("core.ts", include_str!("../../../runtime/dom/core.ts")),
    ("nodes.ts", include_str!("../../../runtime/dom/nodes.ts")),
    ("modifiers.ts", include_str!("../../../runtime/dom/modifiers.ts")),
    ("tokens.generated.ts", include_str!("../../../runtime/dom/tokens.generated.ts")),
    ("icons.generated.ts", include_str!("../../../runtime/dom/icons.generated.ts")),
    ("glyphs.ts", include_str!("../../../runtime/dom/glyphs.generated.ts")),
    ("host.ts", include_str!("../../../runtime/dom/host.ts")),
];

/// The stylesheet: the theme's variables (light and dark) and the nodes' rules.
pub const STYLESHEET: &str = include_str!("../../../runtime/dom/bloom.generated.css");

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
