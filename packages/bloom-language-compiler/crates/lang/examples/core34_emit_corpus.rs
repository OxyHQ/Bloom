//! core34 scratch (not for main): emit every .bloom under a dir to TS, mirroring paths.
use std::path::{Path, PathBuf};

fn walk(dir: &Path, out: &mut Vec<PathBuf>) {
    let Ok(rd) = std::fs::read_dir(dir) else { return };
    for e in rd.flatten() {
        let p = e.path();
        let name = p.file_name().unwrap().to_string_lossy().to_string();
        if name == "node_modules" || name.starts_with('.') && name != ".bloom" { continue; }
        if p.is_dir() { walk(&p, out); } else if name.ends_with(".bloom") && name != "Package.bloom" && !p.to_string_lossy().contains("/.bloom/") { out.push(p); }
    }
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let (src, dst) = (PathBuf::from(&args[1]), PathBuf::from(&args[2]));
    let mut files = Vec::new();
    walk(&src, &mut files);
    let mut opts = bloom_lang::Options::default();
    opts.root = Some(src.clone());
    opts.paths.insert("@/*".into(), vec!["./*".into()]);
    opts.allow_ts_imports = true;
    opts.modules = true;
    opts.platform = Some(bloom_lang::Platform::Web);
    let (mut ok, mut bad) = (0, 0);
    for f in files {
        let source = std::fs::read_to_string(&f).unwrap();
        let out = bloom_lang::compile(&source, &f.to_string_lossy(), &opts);
        let errors = out.diagnostics.iter().filter(|d| matches!(d.severity, bloom_lang::Severity::Error)).count();
        if errors > 0 { bad += 1; if bad <= 3 { eprintln!("{}: {:?}", f.display(), out.diagnostics.iter().find(|d| matches!(d.severity, bloom_lang::Severity::Error)).map(|d| d.message.clone())); } continue; }
        ok += 1;
        let rel = f.strip_prefix(&src).unwrap().with_extension("ts");
        let o = dst.join(rel);
        std::fs::create_dir_all(o.parent().unwrap()).unwrap();
        std::fs::write(o, out.code).unwrap();
    }
    eprintln!("emitted {ok}, with errors {bad}");
}
