//! The Swift backend's golden tests, one per construct: `tests/golden-swift/<case>.bloom` is
//! checked as the only file of a module named after it (`surface_models` is `SurfaceModels`),
//! emitted with `--target swiftui`, and compared with `tests/golden-swift/<case>.swift`.
//! `BLESS=1 cargo test -p bloom_native --test golden_swift` rewrites the expectations; review
//! the diff like any other change. `scripts/typecheck-swift.sh` type-checks every golden with
//! `swiftc` against the iOS runtime.
//!
//! Besides its own cases it runs shared TypeScript language fixtures with an existing Swift snapshot.

use std::path::{Path, PathBuf};

fn manifest(module: &str) -> String {
    format!(
        "let package = Package(\n  name: \"Golden\",\n  platforms: [.iOS(17)],\n  targets: [.module(\"{module}\")]\n)\n"
    )
}

fn module_name(case: &str) -> String {
    case.split('_')
        .map(|w| {
            let mut c = w.chars();
            c.next().map(|f| f.to_uppercase().collect::<String>() + c.as_str()).unwrap_or_default()
        })
        .collect()
}

/// A fixture of the TypeScript emitter whose closure is pure Bloom (no TS import): the same
/// selection as the Kotlin goldens (`tests/golden.rs`).
fn is_native_case(source: &str) -> bool {
    !source.lines().any(|l| l.starts_with("import") || l.contains("from \""))
        && (source.contains("struct ") || source.contains("func "))
}

fn golden_dir() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/golden-swift")
}

fn cases() -> Vec<PathBuf> {
    let dir = golden_dir();
    let mut cases: Vec<PathBuf> = std::fs::read_dir(&dir)
        .expect("tests/golden-swift")
        .filter_map(|e| e.ok().map(|e| e.path()))
        .filter(|p| p.extension().is_some_and(|x| x == "bloom"))
        .collect();
    cases.sort();
    let fixtures = Path::new(env!("CARGO_MANIFEST_DIR")).join("../lang/tests/fixtures/emit");
    let mut found: Vec<PathBuf> = std::fs::read_dir(&fixtures)
        .expect("fixtures")
        .filter_map(|e| e.ok().map(|e| e.path()))
        .filter(|p| p.extension().is_some_and(|x| x == "bloom"))
        .filter(|p| p.file_stem().is_some_and(|n| dir.join(n).with_extension("swift").is_file()))
        .filter(|p| std::fs::read_to_string(p).is_ok_and(|s| is_native_case(&s)))
        .collect();
    found.sort();
    cases.extend(found);
    cases
}

/// The case's Swift, or what stopped it, on a thread with the main thread's room: the checker
/// and the emitter recurse with the tree, past a test thread's 2 MB on the larger cases.
fn emit(case: &Path) -> String {
    let case = case.to_path_buf();
    std::thread::Builder::new()
        .stack_size(64 << 20)
        .spawn(move || emit_on_this_thread(&case))
        .expect("a thread")
        .join()
        .expect("the case emits")
}

fn emit_on_this_thread(case: &Path) -> String {
    let name = case.file_stem().unwrap_or_default().to_string_lossy().into_owned();
    static CALLS: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);
    let call = CALLS.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    let root = std::env::temp_dir().join(format!("bloom-swift-golden-{}-{call}-{name}", std::process::id()));
    let module_dir = module_name(&name);
    let module = root.join("Sources").join(&module_dir);
    std::fs::create_dir_all(&module).expect("temp package");
    std::fs::write(root.join("Package.bloom"), manifest(&module_dir)).expect("manifest");
    let source = std::fs::read_to_string(case).expect("case");
    std::fs::write(module.join(format!("{name}.bloom")), &source).expect("source");
    let text: String = match bloom_native::load(&root) {
        Err(problems) => problems.iter().map(|p| format!("// error: {}\n", p.message)).collect(),
        Ok(mut program) => {
            // `island_*`: the module hosted as an island (its `<Module>__island` entry).
            if name.starts_with("island_") {
                program.islands = vec![module_dir.clone()];
            }
            let (files, problems) = bloom_native::swift::emit_all(&program);
            let mut text: String =
                problems.iter().map(|p| format!("// uncovered: {}\n", p.render(Some(&source)))).collect();
            text.extend(files.into_iter().map(|f| f.text));
            text
        }
    };
    let canonical = root.canonicalize().expect("package root");
    let normalized = text
        .replace(canonical.to_string_lossy().as_ref(), "<package>")
        .replace(root.to_string_lossy().as_ref(), "<package>");
    let _ = std::fs::remove_dir_all(&root);
    format!("{}\n", normalized.trim_end().lines().map(str::trim_end).collect::<Vec<_>>().join("\n"))
}

#[test]
fn every_construct_matches_its_golden() {
    let bless = std::env::var_os("BLESS").is_some();
    let mut failed = Vec::new();
    for case in cases() {
        let got = emit(&case);
        // A fixture the checker rejects as a package's file (a 0.x-mode program) is not a
        // native case; a case of `tests/golden-swift` itself always is (as `tests/golden.rs`).
        if got.contains("// error:") && !case.starts_with(golden_dir()) {
            eprintln!("skipped {}: not a package's program", case.display());
            continue;
        }
        let stem = case.file_stem().unwrap_or_default().to_string_lossy().into_owned();
        let expected_path = golden_dir().join(format!("{stem}.swift"));
        if bless {
            std::fs::write(&expected_path, &got).expect("bless");
            continue;
        }
        let expected = std::fs::read_to_string(&expected_path).unwrap_or_default();
        if got != expected {
            failed.push(format!("--- {}\n{got}", case.display()));
        }
        assert!(!got.contains("// error:"), "{}:\n{got}", case.display());
    }
    assert!(failed.is_empty(), "goldens differ (BLESS=1 to accept):\n{}", failed.join("\n"));
}

/// The constructs the Swift backend does not cover yet, across every case.
#[test]
fn coverage_is_reported() {
    let mut uncovered = 0;
    for case in cases() {
        uncovered += emit(&case).matches("// uncovered:").count();
    }
    eprintln!("swiftui: {uncovered} uncovered constructs over {} cases", cases().len());
}

/// `--ios-project`: the bench's Xcode project (XcodeGen), its modules, the runtime, the fonts.
#[test]
fn the_ios_project_is_written() {
    let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../examples/NativeBench");
    let program = bloom_native::load(&dir).unwrap_or_else(|p| panic!("{}", p[0].message));
    let emitted = bloom_native::emit(&program, bloom_native::Target::SwiftUI)
        .unwrap_or_else(|p| panic!("{}", p[0].message));
    let out = std::env::temp_dir().join(format!("bloom-ios-project-{}", std::process::id()));
    bloom_native::swift::project::write_project(&out, &program, &emitted, "so.bloom.test").expect("project");
    for file in [
        "project.yml",
        "Package.swift",
        "App/NativeBenchApp.swift",
        "App/Fonts/InterVariable.ttf",
        "UITests/NativeBenchBench.swift",
        "Sources/Feed/PostRow.swift",
        "Sources/NativeBench/App.swift",
        "BloomRuntime/Package.swift",
        "BloomRuntime/Sources/BloomUI/Nodes/ActionBar.swift",
    ] {
        assert!(out.join(file).is_file(), "{file}");
    }
    let package = std::fs::read_to_string(out.join("Package.swift")).unwrap_or_default();
    assert!(
        package.contains(".target(name: \"NativeBench\", dependencies: [\"Feed\", \"Settings\""),
        "{package}"
    );
    assert!(!out.join("BloomRuntime/Stubs").exists(), "the SwiftUI stub is never shipped");
    assert!(!out.join("BloomRuntime/Tests").exists(), "a release does not ship test fixtures");
    let _ = std::fs::remove_dir_all(&out);
}
