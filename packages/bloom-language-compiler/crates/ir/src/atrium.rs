//! Atrium's bundle (ADR 0005, D6): a whole project as Bloom IR, for the app that runs Bloom apps.
//!
//! The manifest is `bloom-atrium/1`, a sibling of the patch manifest ([`crate::package`]): the same
//! canonical JSON, the same SHA-256 of every module, the same IR decoder and verifier. Where a patch
//! replaces a few functions of one build, a bundle carries every module of a project.
//!
//! ```text
//! manifest.json            canonical JSON (the bytes a signature of a preview covers)
//! ir/<sha256>.blir         each module's Bloom IR, named by the SHA-256 of what it holds
//! ```
//!
//! [`build`] writes the manifest and names the files; [`verify`] is what a device does with what a
//! server sent: it checks the manifest's shape and runtime, then each module's size and hash, then
//! decodes and verifies the IR, and returns the modules or the first thing wrong. A development
//! session ships no signature (`source.kind` is `dev`); a preview's manifest carries one, checked
//! by the caller before it calls [`verify`] (the Ed25519 lane of the update service).

use std::collections::BTreeMap;

use crate::binary;
use crate::ir::Module;
use crate::json::{self, Value};
use crate::sha256::hex_digest;
use crate::verify as ir_verify;

pub const FORMAT: &str = "bloom-atrium";
pub const VERSION: i64 = 1;
/// The runtime catalog this compiler builds for (`atriumRuntime`, ADR 0005 D3). An Atrium release
/// declares the highest it supports; a bundle for a higher one is refused with the fix.
pub const RUNTIME: i64 = 1;
/// The largest module a device accepts.
pub const MAX_MODULE: usize = 16 << 20;
/// The most modules a manifest may list.
pub const MAX_MODULES: usize = 4096;

/// What [`build`] says about the project.
pub struct Options {
    pub project: String,
    pub version: String,
    /// The module and view the project starts at.
    pub entry_module: String,
    pub entry_view: String,
    /// `dev` (a development session, unsigned) or `preview` (published, signed).
    pub kind: String,
    /// The development session's random id, or the preview's id.
    pub session: String,
    /// Raised on every rebuild of a session, so a client knows which manifest is newer.
    pub revision: u64,
}

/// A built bundle: the manifest's bytes and each module's bytes by its SHA-256.
pub struct Bundle {
    pub manifest: Vec<u8>,
    pub modules: BTreeMap<String, Vec<u8>>,
}

/// The path a module of the bundle is served at.
pub fn module_path(sha256: &str) -> String {
    format!("ir/{sha256}.blir")
}

pub fn build(modules: &BTreeMap<String, Module>, options: &Options) -> Bundle {
    let mut files = BTreeMap::new();
    let mut entries = Vec::new();
    for (name, module) in modules {
        let bytes = binary::encode(module);
        let sha = hex_digest(&bytes);
        entries.push(
            Value::obj()
                .with("name", name.as_str())
                .with("path", module_path(&sha))
                .with("sha256", sha.as_str())
                .with("size", bytes.len())
                .with("encoding", "identity"),
        );
        files.insert(sha, bytes);
    }
    let manifest = Value::obj()
        .with("format", FORMAT)
        .with("version", VERSION)
        .with(
            "project",
            Value::obj().with("name", options.project.as_str()).with("version", options.version.as_str()),
        )
        .with(
            "runtime",
            Value::obj()
                .with("atrium", RUNTIME)
                .with("ir", format!("{}.{}", crate::ir::MAJOR, crate::ir::MINOR)),
        )
        .with(
            "entry",
            Value::obj()
                .with("module", options.entry_module.as_str())
                .with("view", options.entry_view.as_str()),
        )
        .with("revision", options.revision as i64)
        .with("modules", Value::Arr(entries))
        .with(
            "source",
            Value::obj().with("kind", options.kind.as_str()).with("session", options.session.as_str()),
        );
    Bundle { manifest: manifest.canonical().into_bytes(), modules: files }
}

/// A bundle a device accepted.
#[derive(Debug)]
pub struct Verified {
    pub project: String,
    pub version: String,
    pub entry_module: String,
    pub entry_view: String,
    pub revision: u64,
    pub kind: String,
    pub modules: BTreeMap<String, Module>,
}

/// Checks `manifest` and every module it lists, fetched by `fetch` (a path of the bundle to its
/// bytes), against `supported`, the highest runtime catalog this Atrium has.
pub fn verify(
    manifest: &[u8],
    supported: i64,
    fetch: &mut dyn FnMut(&str) -> Result<Vec<u8>, String>,
) -> Result<Verified, String> {
    let text = std::str::from_utf8(manifest).map_err(|_| "the manifest is not UTF-8".to_string())?;
    let m = json::parse(text).map_err(|e| format!("the manifest is not JSON: {e}"))?;
    if m.str("format") != Some(FORMAT) {
        return Err(format!("not a {FORMAT} manifest"));
    }
    match m.int("version") {
        Some(VERSION) => {}
        other => return Err(format!("manifest version {other:?}: this reads {VERSION}")),
    }
    let runtime = m.get("runtime").ok_or("the manifest names no runtime")?;
    let needs = runtime.int("atrium").ok_or("the manifest names no Atrium runtime")?;
    if needs > supported {
        return Err(format!(
            "this project needs Atrium runtime {needs}; this Atrium has {supported}: update Atrium"
        ));
    }
    if needs < 1 {
        return Err(format!("Atrium runtime {needs} does not exist"));
    }
    let ir = runtime.str("ir").ok_or("the manifest names no IR version")?;
    let expected = format!("{}.{}", crate::ir::MAJOR, crate::ir::MINOR);
    let major = |v: &str| v.split('.').next().map(str::to_string);
    if major(ir) != major(&expected) {
        return Err(format!("IR {ir}: this reads {expected}"));
    }
    let entries = m.arr("modules");
    if entries.is_empty() {
        return Err("the manifest lists no modules".into());
    }
    if entries.len() > MAX_MODULES {
        return Err(format!("the manifest lists {} modules; the most is {MAX_MODULES}", entries.len()));
    }
    let entry = m.get("entry").ok_or("the manifest names no entry")?;
    let entry_module = entry.str("module").ok_or("the entry names no module")?.to_string();
    let entry_view = entry.str("view").ok_or("the entry names no view")?.to_string();
    let source = m.get("source").ok_or("the manifest names no source")?;
    let kind = source.str("kind").ok_or("the source names no kind")?.to_string();
    if kind != "dev" && kind != "preview" {
        return Err(format!("source kind `{kind}`: not dev or preview"));
    }
    let project = m.get("project").ok_or("the manifest names no project")?;
    let mut modules = BTreeMap::new();
    for e in entries {
        let name = e.str("name").ok_or("a module entry has no name")?;
        let path = e.str("path").ok_or(format!("module `{name}` has no path"))?;
        let sha = e.str("sha256").ok_or(format!("module `{name}` has no sha256"))?;
        let size = e.int("size").ok_or(format!("module `{name}` has no size"))?;
        if e.str("encoding") != Some("identity") {
            return Err(format!("module `{name}`: encoding {:?} is not supported", e.str("encoding")));
        }
        if path != module_path(sha) {
            return Err(format!("module `{name}`: its path is not the one its hash names"));
        }
        if size < 0 || size as usize > MAX_MODULE {
            return Err(format!("module `{name}`: {size} bytes; the most is {MAX_MODULE}"));
        }
        let bytes = fetch(path).map_err(|e| format!("module `{name}`: {e}"))?;
        if bytes.len() != size as usize {
            return Err(format!("module `{name}`: {} bytes, the manifest says {size}", bytes.len()));
        }
        if hex_digest(&bytes) != sha {
            return Err(format!("module `{name}`: its hash is not the manifest's: refused"));
        }
        let module = binary::decode(&bytes).map_err(|e| format!("module `{name}`: {e}"))?;
        let problems = ir_verify::verify(&module);
        if let Some(first) = problems.first() {
            return Err(format!("module `{name}` does not verify: {first}"));
        }
        if modules.insert(name.to_string(), module).is_some() {
            return Err(format!("module `{name}` is listed twice"));
        }
    }
    if !modules.contains_key(&entry_module) {
        return Err(format!("the entry module `{entry_module}` is not in the bundle"));
    }
    Ok(Verified {
        project: project.str("name").ok_or("the project has no name")?.to_string(),
        version: project.str("version").unwrap_or("0.0.0").to_string(),
        entry_module,
        entry_view,
        revision: m.int("revision").unwrap_or(0).max(0) as u64,
        kind,
        modules,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::builder::Builder;

    fn modules() -> BTreeMap<String, Module> {
        let mut out = BTreeMap::new();
        for name in ["Demo", "DemoKit"] {
            let mut b = Builder::new(name);
            b.string(&format!("hello from {name}"));
            out.insert(name.to_string(), b.finish());
        }
        out
    }

    fn options() -> Options {
        Options {
            project: "Demo".into(),
            version: "0.1.0".into(),
            entry_module: "Demo".into(),
            entry_view: "App".into(),
            kind: "dev".into(),
            session: "s1".into(),
            revision: 3,
        }
    }

    fn serve<'a>(bundle: &'a Bundle) -> impl FnMut(&str) -> Result<Vec<u8>, String> + 'a {
        move |path| {
            let sha =
                path.strip_prefix("ir/").and_then(|p| p.strip_suffix(".blir")).ok_or("not a module path")?;
            bundle.modules.get(sha).cloned().ok_or_else(|| format!("no file {path}"))
        }
    }

    #[test]
    fn a_built_bundle_verifies() {
        let bundle = build(&modules(), &options());
        let v = verify(&bundle.manifest, RUNTIME, &mut serve(&bundle)).expect("verifies");
        assert_eq!((v.project.as_str(), v.revision, v.kind.as_str()), ("Demo", 3, "dev"));
        assert_eq!(v.modules.len(), 2);
        assert_eq!((v.entry_module.as_str(), v.entry_view.as_str()), ("Demo", "App"));
    }

    #[test]
    fn the_manifest_is_canonical_and_stable() {
        let a = build(&modules(), &options());
        let b = build(&modules(), &options());
        assert_eq!(a.manifest, b.manifest);
        let text = String::from_utf8(a.manifest).unwrap();
        assert_eq!(json::parse(&text).unwrap().canonical(), text);
    }

    #[test]
    fn a_tampered_module_is_refused() {
        let bundle = build(&modules(), &options());
        let mut fetch = |path: &str| -> Result<Vec<u8>, String> {
            let mut bytes = serve(&bundle)(path)?;
            let last = bytes.len() - 1;
            bytes[last] ^= 0xff;
            Ok(bytes)
        };
        let error = verify(&bundle.manifest, RUNTIME, &mut fetch).unwrap_err();
        assert!(error.contains("hash"), "{error}");
    }

    #[test]
    fn a_missing_module_is_refused() {
        let bundle = build(&modules(), &options());
        let mut fetch = |_: &str| -> Result<Vec<u8>, String> { Err("404".into()) };
        assert!(verify(&bundle.manifest, RUNTIME, &mut fetch).unwrap_err().contains("404"));
    }

    #[test]
    fn a_newer_runtime_says_to_update_atrium() {
        let bundle = build(&modules(), &options());
        let error = verify(&bundle.manifest, 0, &mut serve(&bundle)).unwrap_err();
        assert!(error.contains("update Atrium"), "{error}");
    }

    #[test]
    fn another_format_is_refused() {
        let manifest = br#"{"format":"bloom-patch","version":1}"#;
        let mut fetch = |_: &str| -> Result<Vec<u8>, String> { Err("unused".into()) };
        assert!(verify(manifest, RUNTIME, &mut fetch).unwrap_err().contains("not a bloom-atrium"));
        assert!(verify(b"\xff", RUNTIME, &mut fetch).is_err());
        assert!(verify(b"{", RUNTIME, &mut fetch).is_err());
    }

    #[test]
    fn a_path_that_is_not_the_hash_is_refused() {
        let bundle = build(&modules(), &options());
        let text = String::from_utf8(bundle.manifest.clone()).unwrap();
        let sha = bundle.modules.keys().next().unwrap().clone();
        let forged = text.replacen(&module_path(&sha), "ir/../../etc/passwd", 1);
        let mut fetch = serve(&bundle);
        let error = verify(forged.as_bytes(), RUNTIME, &mut fetch).unwrap_err();
        assert!(error.contains("path"), "{error}");
    }

    #[test]
    fn the_entry_module_must_be_in_the_bundle() {
        let mut o = options();
        o.entry_module = "Nope".into();
        let bundle = build(&modules(), &o);
        let error = verify(&bundle.manifest, RUNTIME, &mut serve(&bundle)).unwrap_err();
        assert!(error.contains("entry module"), "{error}");
    }

    #[test]
    fn an_unknown_source_kind_is_refused() {
        let mut o = options();
        o.kind = "store".into();
        let bundle = build(&modules(), &o);
        assert!(verify(&bundle.manifest, RUNTIME, &mut serve(&bundle)).is_err());
    }
}
