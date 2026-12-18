//! The DOM runtime the compiler embeds (`dom_runtime::SOURCES`) is every module of `@oxy.so/bloom-language`'s `src/dom/`, found here, as a bundler
//! finds what it imports: a module added to the runtime is embedded with no list to keep. Not embedded: the tests, the React interop host (`react.ts`,
//! a DOM build has no React), the declaration files (`*.d.ts`) and the stylesheet's module (`styles.generated.ts`, embedded on its own as `STYLES`).

use std::path::{Path, PathBuf};
use std::{env, fs};

// Each token set's Swift names (`swift_tokens.generated.rs`), written from the spec into OUT_DIR, never committed.
include!("../../scripts/generated-tables.rs");

fn main() {
    generate_tables("generate-swift-tokens.mjs");
    let dom = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/web/src");
    let dom = dom.canonicalize().expect("the language's src/dom");
    println!("cargo:rerun-if-changed={}", dom.display());
    let mut files = Vec::new();
    walk(&dom, &dom, &mut files);
    files.sort();
    // `index.ts` first, as the runtime's entry.
    files.sort_by_key(|f| f != "index.ts");
    let mut out = String::from("&[\n");
    for rel in &files {
        let abs = dom.join(rel);
        out.push_str(&format!("    ({rel:?}, include_str!({:?})),\n", abs.to_string_lossy()));
    }
    out.push_str("]\n");
    let path = PathBuf::from(env::var("OUT_DIR").expect("OUT_DIR")).join("dom_sources.rs");
    fs::write(path, out).expect("write dom_sources.rs");
}

fn walk(root: &Path, dir: &Path, files: &mut Vec<String>) {
    let mut entries: Vec<_> = fs::read_dir(dir).expect("read src/dom").flatten().collect();
    entries.sort_by_key(|e| e.file_name());
    for entry in entries {
        let path = entry.path();
        let name = entry.file_name().to_string_lossy().into_owned();
        if path.is_dir() {
            if name != "__tests__" {
                walk(root, &path, files);
            }
            continue;
        }
        let rel = path.strip_prefix(root).expect("under src/dom").to_string_lossy().replace('\\', "/");
        let module = name.ends_with(".ts") || name.ends_with(".js");
        let excluded = name.ends_with(".d.ts") || rel == "react.ts" || rel == "styles.generated.ts";
        if module && !excluded {
            files.push(rel);
        }
    }
}
