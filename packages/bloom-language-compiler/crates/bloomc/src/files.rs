//! Finding `.bloom` files.

use std::path::{Path, PathBuf};

/// Every `.bloom` file under `paths` (a file is taken as given), sorted, once each.
pub fn bloom_files(paths: &[PathBuf]) -> Result<Vec<PathBuf>, String> {
    let mut out = Vec::new();
    for path in paths {
        let meta = std::fs::metadata(path).map_err(|e| format!("{}: {e}", path.display()))?;
        if meta.is_dir() {
            walk(path, &mut out).map_err(|e| format!("{}: {e}", path.display()))?;
        } else {
            out.push(path.clone());
        }
    }
    out.sort();
    out.dedup();
    Ok(out)
}

fn walk(dir: &Path, out: &mut Vec<PathBuf>) -> std::io::Result<()> {
    for entry in std::fs::read_dir(dir)? {
        let entry = entry?;
        let name = entry.file_name();
        let name = name.to_string_lossy();
        let kind = entry.file_type()?;
        if kind.is_dir() {
            if !name.starts_with('.') && name != "node_modules" {
                walk(&entry.path(), out)?;
            }
        } else if name.ends_with(".bloom") && !bloom_lang::package::is_manifest(&name) {
            // A package's manifest and a module's (`Module.bloom`) are read as manifests, never
            // compiled as module sources (an app target at the package's root, `path: "."`).
            out.push(entry.path());
        }
    }
    Ok(())
}

/// `a/./b/../c` as `a/c`, without touching the file system.
pub fn normalize(path: &Path) -> PathBuf {
    let mut out = PathBuf::new();
    for component in path.components() {
        match component {
            std::path::Component::CurDir => {}
            std::path::Component::ParentDir => {
                out.pop();
            }
            other => out.push(other),
        }
    }
    out
}

/// `path` relative to `base` when it is under it (`a/b/c` from `a` is `b/c`),
/// else `path` itself.
pub fn relative(path: &Path, base: &Path) -> PathBuf {
    path.strip_prefix(base).map(Path::to_path_buf).unwrap_or_else(|_| path.to_path_buf())
}

/// The relative path from directory `from` to `to` (both absolute or both
/// relative to the same directory), with `/` separators.
pub fn relative_url(from: &Path, to: &Path) -> String {
    let from: Vec<_> = from.components().collect();
    let to: Vec<_> = to.components().collect();
    let common = from.iter().zip(&to).take_while(|(a, b)| a == b).count();
    let mut parts: Vec<String> = std::iter::repeat_n("..".to_string(), from.len() - common).collect();
    parts.extend(to[common..].iter().map(|c| c.as_os_str().to_string_lossy().into_owned()));
    parts.join("/")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_package_manifest_is_not_a_module_source() {
        // An app target at the package's root (`path: "."`): its walk holds `Package.bloom`.
        let dir = std::env::temp_dir().join(format!("bloomc-files-{}", std::process::id()));
        std::fs::create_dir_all(dir.join("ui")).unwrap();
        std::fs::write(dir.join("Package.bloom"), "").unwrap();
        std::fs::write(dir.join("Hello.bloom"), "").unwrap();
        std::fs::write(dir.join("ui/Row.bloom"), "").unwrap();
        let found = bloom_files(std::slice::from_ref(&dir)).unwrap();
        std::fs::remove_dir_all(&dir).unwrap();
        assert_eq!(found, vec![dir.join("Hello.bloom"), dir.join("ui/Row.bloom")]);
    }

    #[test]
    fn normalizes_lexically() {
        assert_eq!(normalize(Path::new("/a/b/./../c/d.bloom")), PathBuf::from("/a/c/d.bloom"));
    }

    #[test]
    fn relative_urls_climb_then_descend() {
        assert_eq!(
            relative_url(Path::new("/o/lib/rows"), Path::new("/o/src/rows/Row.bloom")),
            "../../src/rows/Row.bloom"
        );
        assert_eq!(relative_url(Path::new("/o"), Path::new("/o/a.bloom")), "a.bloom");
    }
}
