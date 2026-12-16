//! An `extern module`'s package is imported by the names the module reads, never whole, and
//! each binding is exported: a bundler that drops unused exports (Expo's tree shaking, which
//! keeps every export of a module imported `* as`, and every name a module's own function reads)
//! then drops a binding nothing reads, and the package's names with it.

use bloom_lang::{Options, compile};

fn binding(source: &str) -> String {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("externs_imports");
    let path = root.join("Bindings/Fake/Fake.bloom");
    std::fs::create_dir_all(path.parent().unwrap()).unwrap();
    std::fs::write(&path, source).unwrap();
    let out = compile(source, &path.to_string_lossy(), &Options::default());
    let errors: Vec<_> = out.diagnostics.iter().filter(|d| d.code != "B0602").collect();
    assert!(errors.is_empty(), "{errors:?}");
    out.code
}

#[test]
fn the_package_is_imported_by_the_names_read() {
    let code = binding(
        "extern module \"fake-pkg\" {\n  func open(_ name: String) -> Double\n  @extern(\"closeAll\") func close()\n  let VERSION: String\n}\n\npublic func reopen(_ name: String) -> Double {\n  close()\n  return open(name)\n}\n",
    );
    assert!(!code.contains("import * as"), "{code}");
    assert!(
        code.contains("import { VERSION as __extern0$VERSION, closeAll as __extern0$closeAll, open as __extern0$open } from \"fake-pkg\";"),
        "{code}"
    );
    assert!(code.contains("__extern0$open(name)"), "{code}");
    assert!(!code.contains("__extern0."), "{code}");
}

#[test]
fn a_private_binding_is_exported() {
    let code = binding(
        "extern module \"fake-pkg\" {\n  func open(_ name: String) -> Double\n  let VERSION: String\n}\n\nfunc helper() -> Double { 1 }\n\npublic func reopen(_ name: String) -> Double {\n  open(name) + helper()\n}\n",
    );
    assert!(code.contains("export function open("), "{code}");
    assert!(code.contains("export const VERSION"), "{code}");
    // The module's own functions stay its own.
    assert!(code.contains("function helper(") && !code.contains("export function helper("), "{code}");
}

#[test]
fn two_extern_modules_import_each_its_names() {
    let code = binding(
        "extern module \"fake-a\" {\n  func a() -> Double\n}\n\nextern module \"fake-b\" {\n  func b() -> Double\n}\n\npublic func both() -> Double {\n  a() + b()\n}\n",
    );
    assert!(code.contains("import { a as __extern0$a } from \"fake-a\";"), "{code}");
    assert!(code.contains("import { b as __extern1$b } from \"fake-b\";"), "{code}");
}

/// The diagnostics of `source` as a binding module.
fn binding_errors(source: &str) -> Vec<String> {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("externs_worker_errors");
    let path = root.join("Bindings/Fake/Fake.bloom");
    std::fs::create_dir_all(path.parent().unwrap()).unwrap();
    std::fs::write(&path, source).unwrap();
    let out = compile(source, &path.to_string_lossy(), &Options::default());
    out.diagnostics
        .iter()
        .filter(|d| d.code != "B0602")
        .map(|d| format!("{}: {}", d.code, d.message))
        .collect()
}

#[test]
fn a_worker_module_calls_its_functions_in_its_worker() {
    let code = binding(
        "@worker extern module \"./engine\" {\n  func open(_ name: String, _ size: Int) async throws -> Int\n  @extern(\"closeAll\") func close() async throws -> Bool\n}\n\npublic func reopen(_ name: String) async throws -> Int {\n  let _ = try await close()\n  return try await open(name, 2)\n}\n",
    );
    assert!(code.contains("import { call as __extern0$call } from \"bloom-worker:./engine\";"), "{code}");
    assert!(code.contains("__extern0$call(\"open\", name, size)"), "{code}");
    assert!(code.contains("__extern0$call(\"closeAll\")"), "{code}");
    assert!(!code.contains("__extern0$open"), "{code}");
}

#[test]
fn a_worker_module_is_async_and_declares_no_constants() {
    let errors = binding_errors(
        "@worker extern module \"./engine\" {\n  func now() -> Int\n  let VERSION: String\n}\n\n@worker func misplaced() -> Int { 1 }\n",
    );
    assert!(errors.iter().any(|e| e.contains("B0825") && e.contains("`async throws`")), "{errors:?}");
    assert!(errors.iter().any(|e| e.contains("B0825") && e.contains("functions and types")), "{errors:?}");
    assert!(
        errors.iter().any(|e| e.contains("B0825") && e.contains("runs an `extern module`")),
        "{errors:?}"
    );
    let native = binding_errors("@worker extern native \"Engine\" {\n  func open() async throws -> Int\n}\n");
    assert!(native.iter().any(|e| e.contains("B0825")), "{native:?}");
}
