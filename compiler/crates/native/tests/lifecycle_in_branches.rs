//! A view's lifecycle modifiers (`.task`, `.task(id:)`, `.onChange`) in every position a body's branch puts a view in (`if`,
//! `else if`, `else`, `if let`, a `switch` case, an `if` inside a branch) run on every target: the web, Compose and SwiftUI each
//! write them, so none is dropped. Where the language takes no lifecycle modifier (a `for` row, a view inside a container), the
//! checker says so (B0431): never a silent drop either.

use std::path::PathBuf;

const HOOKS: &[(&str, &str, &str, &str)] = &[
    // (the modifier, what the web writes, what Compose writes, what SwiftUI writes)
    (".task { await load(\"x\") }", "$task(", "LaunchedEffect", ".task {"),
    (".task(id: key) { await load(key) }", "$task(", "BloomTask", ".task(id:"),
    (
        ".onChange(of: key) { old, new in Task { await load(new) } }",
        "$onChange",
        "OnChange(",
        ".onChange(of:",
    ),
];

/// Each position, with `@` where the hooked view goes.
const POSITIONS: &[&str] = &[
    "if on { @ }",
    "if on { Text(\"a\") } else { @ }",
    "if on { Text(\"a\") } else if other { @ } else { Text(\"b\") }",
    "if let name { @ }",
    "switch tab {\n    case .home:\n      @\n    case .search:\n      Text(\"s\")\n    }",
    "if on { if other { @ } else { Text(\"c\") } }",
];

fn source(body: &str) -> String {
    format!(
        "func load(_ what: String) async {{}}\npublic enum Tab {{\n  case home\n  case search\n}}\npublic struct Case: View {{\n  let on: Bool\n  let other: Bool\n  let name: String?\n  let key: String\n  let tab: Tab\n  public var body: some View {{\n    {body}\n  }}\n}}\n"
    )
}

fn native(src: &str) -> (String, String) {
    static N: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);
    let n = N.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    let root: PathBuf = std::env::temp_dir().join(format!("bloom-lifecycle-{}-{n}", std::process::id()));
    let module = root.join("Sources/Cases");
    std::fs::create_dir_all(&module).unwrap();
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(name: \"Cases\", platforms: [.android(26), .iOS(17)], targets: [.module(\"Cases\")])\n",
    )
    .unwrap();
    std::fs::write(module.join("Cases.bloom"), src).unwrap();
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (kotlin, kp) = bloom_native::kotlin::emit_all(&program);
    let (swift, sp) = bloom_native::swift::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    assert!(
        kp.is_empty() && sp.is_empty(),
        "{:?} {:?}",
        kp.iter().map(|p| &p.message).collect::<Vec<_>>(),
        sp.iter().map(|p| &p.message).collect::<Vec<_>>()
    );
    (kotlin.iter().map(|f| f.text.clone()).collect(), swift.iter().map(|f| f.text.clone()).collect())
}

#[test]
fn every_lifecycle_modifier_runs_in_every_branch_on_every_target() {
    let options =
        bloom_lang::Options { platform: Some(bloom_lang::Platform::Web), ..bloom_lang::Options::default() };
    for position in POSITIONS {
        for (hook, web, compose, swiftui) in HOOKS {
            let body = position.replace('@', &format!("Text(\"hooked\"){hook}"));
            let src = source(&body);
            let out = bloom_lang::compile(&src, "Case.bloom", &options);
            assert!(
                out.diagnostics.is_empty(),
                "{body}: {:?}",
                out.diagnostics.iter().map(|d| &d.message).collect::<Vec<_>>()
            );
            assert!(out.code.contains(web), "{body}: the web dropped it:\n{}", out.code);
            let (kotlin, swift) = native(&src);
            assert!(kotlin.contains(compose), "{body}: Compose dropped it:\n{kotlin}");
            assert!(swift.contains(swiftui), "{body}: SwiftUI dropped it:\n{swift}");
        }
    }
}

#[test]
fn a_lifecycle_modifier_where_the_language_takes_none_is_an_error() {
    let options =
        bloom_lang::Options { platform: Some(bloom_lang::Platform::Web), ..bloom_lang::Options::default() };
    for body in [
        "VStack { Text(\"a\").task { await load(\"x\") } }",
        "VStack { for t in [key] { Text(t).task { await load(t) } } }",
        "VStack { if on { Text(\"a\").task { await load(\"x\") } } }",
    ] {
        let out = bloom_lang::compile(&source(body), "Case.bloom", &options);
        assert!(
            out.diagnostics.iter().any(|d| d.code == "B0431"),
            "{body}: {:?}",
            out.diagnostics.iter().map(|d| &d.code).collect::<Vec<_>>()
        );
    }
}
