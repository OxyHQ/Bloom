//! `bloom-native emit --target kotlin-compose|swiftui <package> --out <dir>`: the
//! experimental native backends (ADR 0003). `--android-project <dir>` also writes a Gradle
//! project around the emitted sources and the Kotlin runtime.
//!
//! `bloom-native read-patch <patch package> --out <dir>`: reads a `bloom patch` package as a
//! device does (each file checked against the manifest) and writes its modules as `.blir`, the
//! bytes `VmPatch.load` takes (the patch gate's APK ships them as assets).

use std::path::PathBuf;
use std::process::ExitCode;

fn usage() -> ExitCode {
    eprintln!(
        "usage: bloom-native emit --target kotlin-compose|swiftui <package dir> --out <dir> [--module A,B] [--std JSON,Core] [--runtime] [--patchable] [--android-project <dir> --app-id <id>]\n       bloom-native read-patch <patch package> --out <dir>"
    );
    ExitCode::from(2)
}

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    if args.first().map(String::as_str) == Some("read-patch") {
        return read_patch(&args[1..]);
    }
    if args.first().map(String::as_str) != Some("emit") {
        return usage();
    }
    let mut target = None;
    let mut package = None;
    let mut out = None;
    let mut project = None;
    let mut app_id = None;
    let mut std_modules: Vec<String> = Vec::new();
    let mut only: Option<Vec<String>> = None;
    let mut runtime = false;
    let mut patchable = false;
    let mut i = 1;
    while i < args.len() {
        match args[i].as_str() {
            "--target" => {
                i += 1;
                target = args.get(i).and_then(|t| bloom_native::Target::parse(t));
            }
            "--out" => {
                i += 1;
                out = args.get(i).map(PathBuf::from);
            }
            "--android-project" => {
                i += 1;
                project = args.get(i).map(PathBuf::from);
            }
            "--app-id" => {
                i += 1;
                app_id = args.get(i).cloned();
            }
            // `--std JSON,Core`: those standard library modules, compiled through the backend.
            "--std" => {
                i += 1;
                std_modules =
                    args.get(i).map(|s| s.split(',').map(String::from).collect()).unwrap_or_default();
            }
            // `--module FeedIsland,…`: only those modules and the package modules they import.
            "--module" => {
                i += 1;
                only = args.get(i).map(|s| s.split(',').map(String::from).collect());
            }
            // `--runtime`: Bloom's Kotlin runtime (`so.oxy.bloom.ui`, `so.oxy.bloom.std`) into `--out`
            // too, so the output is a complete source set (`bloom build`'s `:bloom-islands`).
            "--runtime" => runtime = true,
            // `--patchable`: a store build Bloom Updates can patch: entry guards and the VM's bindings.
            "--patchable" => patchable = true,
            other => package = Some(PathBuf::from(other)),
        }
        i += 1;
    }
    let (Some(target), Some(package)) = (target, package) else { return usage() };
    let started = std::time::Instant::now();
    let std: Vec<&str> = std_modules.iter().map(String::as_str).collect();
    let loaded = if patchable {
        bloom_native::load_patchable(&package, &std, only.as_deref())
    } else {
        bloom_native::load_modules(&package, &std, only.as_deref())
    };
    let mut program = match loaded {
        Ok(p) => p,
        Err(problems) => {
            for p in problems {
                eprintln!("{}", p.message);
            }
            return ExitCode::FAILURE;
        }
    };
    program.patchable = patchable;
    let emitted = match bloom_native::emit(&program, target) {
        Ok(e) => e,
        Err(problems) => {
            let sources: std::collections::HashMap<_, _> = program
                .modules
                .iter()
                .flat_map(|m| m.files.iter().map(|f| (f.path.clone(), f.source.clone())))
                .collect();
            for p in &problems {
                eprintln!("{}", p.render(sources.get(&p.file).map(String::as_str)));
            }
            eprintln!("bloom-native: {} construct(s) not covered", problems.len());
            return ExitCode::FAILURE;
        }
    };
    let root = match (&project, &out) {
        (Some(project), _) => project.join("app/src/main/kotlin"),
        (None, Some(out)) => out.clone(),
        (None, None) => return usage(),
    };
    if let Some(project) = &project {
        let id = app_id.unwrap_or_else(|| format!("so.bloom.{}.compose", program.name.to_lowercase()));
        if let Err(e) = bloom_native::android::write_project(project, &program, &id) {
            eprintln!("bloom-native: {e}");
            return ExitCode::FAILURE;
        }
    }
    let mut emitted = emitted;
    if runtime {
        emitted.extend(bloom_native::android::runtime_sources(&program));
    }
    for file in &emitted {
        let path = root.join(&file.path);
        if let Some(dir) = path.parent() {
            let _ = std::fs::create_dir_all(dir);
        }
        if let Err(e) = std::fs::write(&path, &file.text) {
            eprintln!("bloom-native: {}: {e}", path.display());
            return ExitCode::FAILURE;
        }
    }
    eprintln!(
        "bloom-native: emitted {} file(s) for {} in {} ms",
        emitted.len(),
        program.name,
        started.elapsed().as_millis()
    );
    ExitCode::SUCCESS
}

/// `read-patch <package> --out <dir>`: the package's modules, read as a device reads them.
fn read_patch(args: &[String]) -> ExitCode {
    let (Some(dir), Some("--out"), Some(out)) = (args.first(), args.get(1).map(String::as_str), args.get(2))
    else {
        return usage();
    };
    let read = match bloom_ir::package::read(std::path::Path::new(dir)) {
        Ok(r) => r,
        Err(e) => {
            eprintln!("bloom-native: {dir}: {e}");
            return ExitCode::FAILURE;
        }
    };
    let out = PathBuf::from(out);
    if let Err(e) = std::fs::create_dir_all(&out) {
        eprintln!("bloom-native: {}: {e}", out.display());
        return ExitCode::FAILURE;
    }
    for (name, bytes) in &read.modules {
        let path = out.join(format!("{name}.blir"));
        if let Err(e) = std::fs::write(&path, bytes) {
            eprintln!("bloom-native: {}: {e}", path.display());
            return ExitCode::FAILURE;
        }
    }
    eprintln!("bloom-native: {} module(s) of the patch in {}", read.modules.len(), out.display());
    ExitCode::SUCCESS
}
