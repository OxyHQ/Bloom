//! A patch's package (docs/bloom-ir.mdx, "Packages"): a directory the update service serves.
//!
//! ```text
//! manifest.json                         canonical JSON: the bytes a signature covers
//! modules/<sha256>.blir.zst             each module, whole, as one zstd frame
//! modules/<sha256>.from-<base>.bld.zst  and as a delta against the previous patch's, when smaller
//! ```
//!
//! Files are named by the SHA-256 of what they hold, so a CDN caches them forever. The manifest is
//! written in its canonical form ([`crate::json::Value::canonical`]): CI signs exactly its bytes,
//! prefixed by [`SIGNING_CONTEXT`], with Ed25519 (the update service's lane), and the signature
//! travels beside it (`manifest.json.sig`, or a header). The device verifies the bytes it got
//! against the key compiled into its store build before it parses them, then each file's hash.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use crate::delta;
use crate::json::{self, Value};
use crate::patch::Patch;
use crate::sha256::hex_digest;

pub const FORMAT: i64 = 1;
/// What an Ed25519 signature covers: this, then the manifest's bytes.
pub const SIGNING_CONTEXT: &[u8] = b"bloom-patch/v1\n";
/// The largest module a device decompresses.
pub const MAX_MODULE: usize = 16 << 20;

/// The bytes a signature of `manifest` covers.
pub fn signing_input(manifest: &[u8]) -> Vec<u8> {
    let mut v = SIGNING_CONTEXT.to_vec();
    v.extend_from_slice(manifest);
    v
}

pub struct Options {
    pub channel: String,
    /// The patch's number on its store build: each one is higher than the one before.
    pub number: u64,
    /// The previous patch's package, to write deltas against.
    pub base: Option<PathBuf>,
}

/// What [`write`] wrote.
pub struct Written {
    pub manifest: Vec<u8>,
    /// Each file and its size.
    pub files: Vec<(PathBuf, usize)>,
}

/// Writes `patch`'s package into `out` (made if missing).
pub fn write(patch: &Patch, out: &Path, options: &Options) -> Result<Written, String> {
    if !patch.ok() {
        return Err("a refused patch has no package".into());
    }
    let modules_dir = out.join("modules");
    std::fs::create_dir_all(&modules_dir).map_err(|e| format!("{}: {e}", modules_dir.display()))?;
    let base = match &options.base {
        Some(dir) => Some(read(dir)?),
        None => None,
    };
    if let Some(b) = &base {
        if b.manifest.str("storeBuild") != Some(patch.store_build.as_str()) {
            return Err("the base package is for another store build".into());
        }
        if b.manifest.int("patch").is_some_and(|n| n as u64 >= options.number) {
            return Err(format!(
                "the base package is patch {}; this one must be numbered above it",
                b.manifest.int("patch").unwrap_or(0)
            ));
        }
    }
    let mut files = Vec::new();
    let mut entries = Vec::new();
    let put = |name: String, bytes: &[u8], files: &mut Vec<(PathBuf, usize)>| -> Result<Value, String> {
        let path = modules_dir.join(&name);
        std::fs::write(&path, bytes).map_err(|e| format!("{}: {e}", path.display()))?;
        files.push((PathBuf::from("modules").join(&name), bytes.len()));
        Ok(Value::obj()
            .with("file", format!("modules/{name}"))
            .with("sha256", hex_digest(bytes))
            .with("size", bytes.len()))
    };
    for (name, module) in &patch.modules {
        let bytes = crate::binary::encode(module);
        let sha = hex_digest(&bytes);
        let full = delta::compress(&bytes);
        let mut entry = Value::obj()
            .with("name", name.as_str())
            .with("sha256", sha.as_str())
            .with("size", bytes.len())
            .with("encoding", "zstd")
            .with("full", put(format!("{sha}.blir.zst"), &full, &mut files)?);
        let previous = base.as_ref().and_then(|b| b.modules.get(name));
        match previous {
            Some(old) if old.as_slice() != bytes.as_slice() => {
                let d = delta::compress(&delta::diff(old, &bytes));
                if d.len() < full.len() {
                    let from = hex_digest(old);
                    let mut v = put(format!("{sha}.from-{}.bld.zst", &from[..16]), &d, &mut files)?;
                    v = v.with("base", from);
                    entry = entry.with("delta", v);
                }
            }
            _ => {}
        }
        entries.push(entry);
    }
    let functions: Vec<Value> = patch
        .functions
        .iter()
        .map(|(s, (c, h))| {
            Value::obj().with("symbol", s.as_str()).with("change", c.word()).with("heat", h.word())
        })
        .collect();
    let mut manifest = Value::obj()
        .with("format", "bloom-patch")
        .with("version", FORMAT)
        .with("app", patch.app.as_str())
        .with("platform", patch.platform.as_str())
        .with("storeBuild", patch.store_build.as_str())
        .with("channel", options.channel.as_str())
        .with("patch", options.number as i64)
        .with("ir", format!("{}.{}", crate::ir::MAJOR, crate::ir::MINOR))
        .with("compiler", patch.compiler.as_str())
        .with("apply", patch.apply.word())
        .with("modules", Value::Arr(entries))
        .with("functions", Value::Arr(functions))
        .with("hot", Value::Arr(patch.hot().into_iter().map(|(s, _)| Value::from(s)).collect()));
    if let Some(b) = &base {
        manifest = manifest.with(
            "base",
            Value::obj()
                .with("patch", b.manifest.int("patch").unwrap_or(0))
                .with("manifestSha256", hex_digest(&b.bytes)),
        );
    }
    let bytes = manifest.canonical().into_bytes();
    let path = out.join("manifest.json");
    std::fs::write(&path, &bytes).map_err(|e| format!("{}: {e}", path.display()))?;
    files.insert(0, (PathBuf::from("manifest.json"), bytes.len()));
    Ok(Written { manifest: bytes, files })
}

/// A package read back: its manifest, and each module's bytes (checked against the manifest).
pub struct Read {
    pub bytes: Vec<u8>,
    pub manifest: Value,
    pub modules: BTreeMap<String, Vec<u8>>,
}

/// Reads the package at `dir` as a device would (each file checked by its hash), from the whole
/// modules.
pub fn read(dir: &Path) -> Result<Read, String> {
    let path = dir.join("manifest.json");
    let bytes = std::fs::read(&path).map_err(|e| format!("{}: {e}", path.display()))?;
    let text = std::str::from_utf8(&bytes).map_err(|_| "the manifest is not UTF-8".to_string())?;
    let manifest = json::parse(text)?;
    if manifest.canonical().as_bytes() != bytes.as_slice() {
        return Err("the manifest is not in its canonical form".into());
    }
    if manifest.str("format") != Some("bloom-patch") || manifest.int("version") != Some(FORMAT) {
        return Err("not a Bloom patch manifest of this version".into());
    }
    let mut modules = BTreeMap::new();
    for m in manifest.arr("modules") {
        let name = m.str("name").ok_or("a module without a name")?;
        let full = m.get("full").ok_or("a module without its file")?;
        let file = fetch(dir, full)?;
        let module = delta::decompress(&file, MAX_MODULE)?;
        check(&module, m, name)?;
        modules.insert(name.to_string(), module);
    }
    Ok(Read { bytes, manifest, modules })
}

/// Reads the package at `dir` through its deltas, against `base` (the previous patch's modules
/// on the device): what a device that has the base does.
pub fn read_with_base(
    dir: &Path,
    base: &BTreeMap<String, Vec<u8>>,
) -> Result<BTreeMap<String, Vec<u8>>, String> {
    let read = read(dir)?;
    let mut out = BTreeMap::new();
    for m in read.manifest.arr("modules") {
        let name = m.str("name").unwrap_or_default();
        let module = match (m.get("delta"), base.get(name)) {
            (Some(d), Some(old)) if d.str("base") == Some(hex_digest(old).as_str()) => {
                let frame = fetch(dir, d)?;
                delta::apply(old, &delta::decompress(&frame, MAX_MODULE)?)?
            }
            _ => read.modules[name].clone(),
        };
        check(&module, m, name)?;
        out.insert(name.to_string(), module);
    }
    Ok(out)
}

fn fetch(dir: &Path, entry: &Value) -> Result<Vec<u8>, String> {
    let file = entry.str("file").ok_or("a file entry without its path")?;
    if file.contains("..") || file.starts_with('/') {
        return Err(format!("a file outside the package: {file}"));
    }
    let bytes = std::fs::read(dir.join(file)).map_err(|e| format!("{file}: {e}"))?;
    if Some(hex_digest(&bytes).as_str()) != entry.str("sha256") {
        return Err(format!("{file} is not the file the manifest names"));
    }
    Ok(bytes)
}

fn check(module: &[u8], entry: &Value, name: &str) -> Result<(), String> {
    if Some(hex_digest(module).as_str()) != entry.str("sha256")
        || entry.int("size") != Some(module.len() as i64)
    {
        return Err(format!("the module `{name}` is not the one the manifest names"));
    }
    Ok(())
}
