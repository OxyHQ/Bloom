//! Every way the checker resolves a call (`CallRes`), held to both native backends. A builtin a backend does not lower must be a problem
//! `bloom check --platform android|ios` reports, never a call kotlinc or swiftc meets with no function behind it: `navigate(…)` passed the
//! Android check and kotlinc stopped at "Unresolved reference 'navigate'".
//!
//! The variants are read from the checker's own enum (`check.rs`), so a new one fails here until it is classified: a language construct
//! (lowered by the backends' own syntax: a struct's init, a method, a node, a modifier…) or a builtin, which is compiled from a sample on
//! Kotlin and Swift. A builtin's output must report it, or call only what the emitted program or the runtime declares.

use std::collections::BTreeSet;
use std::path::{Path, PathBuf};

/// How a variant reaches a backend.
enum Kind {
    /// Lowered by the language's own constructs (a declaration, a member, a node, a modifier, a conversion the backend spells).
    Construct,
    /// A builtin: a sample using it (statements of an `async throws` function, or views of a body), and the names it must not leave as a
    /// bare call unless the program or the runtime declares them.
    Builtin { sample: Sample, names: &'static [&'static str] },
    /// A builtin a native build never meets, and why.
    NotNative(&'static str),
}

enum Sample {
    Statements(&'static str),
    Views(&'static str),
}

const TABLE: &[(&str, Kind)] = &[
    ("Extension", Kind::Construct),
    ("Bloom", Kind::Construct),
    ("Ts", Kind::NotNative("a TypeScript import, which a native build refuses (B0961)")),
    ("Collection", Kind::Construct),
    (
        "Math",
        Kind::Builtin { sample: Sample::Statements("let m = min(1, 2) + max(3, 4)\n_ = m"), names: &[] },
    ),
    (
        "Regex",
        Kind::Builtin { sample: Sample::Statements("let r = try Regex(\"a+\")\n_ = r"), names: &["Regex"] },
    ),
    ("ArrayOf", Kind::Construct),
    ("ArrayRepeating", Kind::Construct),
    ("Mutating", Kind::Construct),
    (
        "Catching",
        Kind::Builtin {
            sample: Sample::Statements("let r = catching { try await work() }\n_ = r"),
            names: &["catching"],
        },
    ),
    ("Parse", Kind::Construct),
    ("Describe", Kind::Construct),
    ("RawInit", Kind::Construct),
    ("Convert", Kind::Construct),
    ("Exactly", Kind::Builtin { sample: Sample::Statements("let n = Int(exactly: 2.0)\n_ = n"), names: &[] }),
    ("TaskYield", Kind::Builtin { sample: Sample::Statements("await Task.yield()"), names: &[] }),
    ("Color", Kind::Construct),
    ("ColorMix", Kind::Construct),
    ("ColorPair", Kind::Construct),
    ("Struct", Kind::Construct),
    ("Partial", Kind::Construct),
    ("With", Kind::Construct),
    ("Keyed", Kind::Construct),
    ("EnumCase", Kind::Construct),
    ("Node", Kind::Construct),
    ("Modifier", Kind::Construct),
    ("Task", Kind::Construct),
    ("View", Kind::Construct),
    ("Component", Kind::NotNative("a TypeScript component, which a native build refuses (B0961)")),
    (
        "Deferred",
        Kind::NotNative(
            "a lazy module's placeholder, which needs `import lazy` (held by the lazy-module goldens)",
        ),
    ),
    (
        "Preload",
        Kind::NotNative(
            "a lazy module's preload, which needs `import lazy` (held by the lazy-module goldens)",
        ),
    ),
    ("Method", Kind::Construct),
    ("Ok", Kind::Construct),
    ("Err", Kind::Construct),
    ("Toast", Kind::Builtin { sample: Sample::Statements("toast(\"Saved\")"), names: &["toast"] }),
    ("ToastKind", Kind::Builtin { sample: Sample::Statements("toast.error(\"Failed\")"), names: &[] }),
    (
        "Navigate",
        Kind::Builtin {
            sample: Sample::Views(
                "Text(\"Open\").onPress(navigate(\"/posts/[id]\", id: 42, tab: \"replies\", replace: true))",
            ),
            names: &["navigate"],
        },
    ),
    ("Redirect", Kind::Builtin { sample: Sample::Views("Redirect(to: \"/login\")"), names: &["Redirect"] }),
    ("Slot", Kind::Construct),
    ("NavigateHref", Kind::Builtin { sample: Sample::Statements("push(href: \"/posts/42\")"), names: &[] }),
    ("Binding", Kind::Construct),
    (
        "Sleep",
        Kind::Builtin { sample: Sample::Statements("try await sleep(for: .milliseconds(5))"), names: &[] },
    ),
    (
        "Fail",
        Kind::Builtin {
            sample: Sample::Statements("let r = catching { fail(ProbeError()) }\n_ = r"),
            names: &["fail"],
        },
    ),
    (
        "All",
        Kind::Builtin {
            sample: Sample::Statements("let pair = await all(work(), work())\n_ = pair"),
            names: &["all"],
        },
    ),
    (
        "Race",
        Kind::Builtin {
            sample: Sample::Statements("let first = await race(work(), work())\n_ = first"),
            names: &["race"],
        },
    ),
    ("OnChange", Kind::Construct),
    ("Spawn", Kind::Builtin { sample: Sample::Statements("Task { await work() }"), names: &[] }),
    ("EnvironmentKey", Kind::Construct),
    ("New", Kind::Construct),
    ("Witness", Kind::Construct),
];

fn root() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../../..")
}

/// The variants of the checker's `CallRes`, in its order.
fn variants() -> Vec<String> {
    let text = std::fs::read_to_string(root().join("compiler/crates/lang/src/check.rs")).expect("check.rs");
    let start = text.find("pub enum CallRes {").expect("the enum");
    let body = &text[start..];
    let end = body.find("\n}\n").expect("its end");
    body[..end]
        .lines()
        .filter_map(|line| {
            let rest = line.strip_prefix("    ")?;
            let first = rest.chars().next()?;
            if !first.is_ascii_uppercase() {
                return None;
            }
            Some(rest.chars().take_while(|c| c.is_ascii_alphanumeric()).collect())
        })
        .collect()
}

#[test]
fn every_callres_variant_is_classified() {
    let read: BTreeSet<String> = variants().into_iter().collect();
    let listed: BTreeSet<String> = TABLE.iter().map(|(n, _)| (*n).to_string()).collect();
    let unlisted: Vec<_> = read.difference(&listed).collect();
    let gone: Vec<_> = listed.difference(&read).collect();
    assert!(
        unlisted.is_empty(),
        "classify each new CallRes variant here, for Kotlin and Swift: {unlisted:?}"
    );
    assert!(gone.is_empty(), "no longer variants of CallRes: {gone:?}");
    // A variant a native build never meets says why.
    for (name, kind) in TABLE {
        if let Kind::NotNative(why) = kind {
            assert!(!why.trim().is_empty(), "`{name}` is not native: say why");
        }
    }
}

/// Whether a runtime declares `name` as something callable at its top level: a function (`fun name(` in Kotlin, `func name(` in
/// Swift, generic or not), a type one constructs (`class name`, `struct name`), or a value one calls (Kotlin's `object name` with an
/// `invoke`, Swift's `let name = …` with a `callAsFunction`). A member of the same name (`Notifications.all(context)`, a sequence's
/// `all(_:)`) is no declaration of the builtin.
fn runtime_declares(dir: &str, keyword: &str, name: &str) -> bool {
    fn walk(dir: &Path, out: &mut Vec<PathBuf>) {
        for entry in std::fs::read_dir(dir).into_iter().flatten().flatten() {
            let path = entry.path();
            if path.is_dir() {
                walk(&path, out);
            } else {
                out.push(path);
            }
        }
    }
    let mut files = Vec::new();
    walk(&root().join(dir), &mut files);
    files
        .iter()
        .any(|f| std::fs::read_to_string(f).is_ok_and(|t| t.lines().any(|l| declares(l, keyword, name))))
}

/// Whether one line, at the top level (not indented), declares `name` callable.
fn declares(line: &str, keyword: &str, name: &str) -> bool {
    if line.starts_with(char::is_whitespace) {
        return false;
    }
    let words: Vec<&str> = line.split_whitespace().collect();
    let Some(at) = words
        .iter()
        .position(|w| matches!(*w, "fun" | "func" | "class" | "struct" | "object" | "let" | "val"))
    else {
        return false;
    };
    let kind = words[at];
    if (keyword == "fun") != matches!(kind, "fun" | "class" | "object" | "val") {
        return false;
    }
    let mut rest = words[at + 1..].join(" ");
    if rest.starts_with('<') {
        // A generic function: `fun <T> name(`.
        rest = rest.split_once("> ").map(|(_, r)| r.to_string()).unwrap_or_default();
    }
    rest == name || ['(', ' ', '<', ':'].iter().any(|c| rest.starts_with(&format!("{name}{c}")))
}

/// Whether `text` calls `name` bare (not as a member, not as a part of a longer name).
fn calls_bare(text: &str, name: &str) -> bool {
    let bytes = text.as_bytes();
    let pattern = format!("{name}(");
    let mut at = 0;
    while let Some(found) = text[at..].find(&pattern) {
        let start = at + found;
        let before = start.checked_sub(1).map(|i| bytes[i] as char);
        if !before.is_some_and(|c| c.is_ascii_alphanumeric() || c == '_' || c == '.') {
            return true;
        }
        at = start + pattern.len();
    }
    false
}

fn program(
    tag: &str,
    sample: &Sample,
    platform: &str,
    target: bloom_native::Target,
) -> bloom_native::Program {
    let dir: PathBuf =
        std::env::temp_dir().join(format!("bloom-native-callres-{tag}-{platform}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    let module = dir.join("Sources/Probe");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        dir.join("Package.bloom"),
        format!("let package = Package(\n  name: \"Probe\",\n  platforms: [{platform}],\n  targets: [.module(\"Probe\")]\n)\n"),
    )
    .expect("manifest");
    let source = match sample {
        Sample::Statements(body) => format!(
            "struct ProbeError: Error {{}}\n\nfunc work() async -> Int {{ 1 }}\n\npublic func probe() async throws {{\n{}\n}}\n\npublic struct ProbeView: View {{\n  var body: some View {{ Text(\"x\") }}\n}}\n",
            body.lines().map(|l| format!("  {l}")).collect::<Vec<_>>().join("\n")
        ),
        Sample::Views(views) => {
            format!("public struct ProbeView: View {{\n  var body: some View {{\n    {views}\n  }}\n}}\n")
        }
    };
    std::fs::write(module.join("Probe.bloom"), source).expect("source");
    let loaded = bloom_native::load_modules_for_target(&dir, &[], None, target);
    let _ = std::fs::remove_dir_all(&dir);
    loaded.unwrap_or_else(|p| panic!("{tag} ({platform}): {}", p[0].message))
}

#[test]
fn every_builtin_is_lowered_or_reported_on_kotlin_and_swift() {
    let mut failures = Vec::new();
    for (tag, kind) in TABLE {
        let Kind::Builtin { sample, names } = kind else { continue };
        let kotlin = program(tag, sample, ".android(26)", bloom_native::Target::KotlinCompose);
        let (files, problems) = bloom_native::kotlin::emit_all(&kotlin);
        if problems.is_empty() {
            let text: String = files.iter().map(|f| f.text.clone()).collect();
            for name in *names {
                let declared = text.contains(&format!("fun {name}("))
                    || runtime_declares("runtime/android", "fun", name);
                if calls_bare(&text, name) && !declared {
                    failures
                        .push(format!("Kotlin: {tag} leaves `{name}(…)`, which nothing declares:\n{text}"));
                }
            }
        }
        let swift = program(tag, sample, ".iOS(17)", bloom_native::Target::SwiftUI);
        let (files, problems) = bloom_native::swift::emit_all(&swift);
        if problems.is_empty() {
            let text: String = files.iter().map(|f| f.text.clone()).collect();
            for name in *names {
                let declared = text.contains(&format!("func {name}("))
                    || runtime_declares("runtime/ios/Sources", "func", name);
                if calls_bare(&text, name) && !declared {
                    failures
                        .push(format!("Swift: {tag} leaves `{name}(…)`, which nothing declares:\n{text}"));
                }
            }
        }
    }
    assert!(failures.is_empty(), "{}", failures.join("\n\n"));
}

/// `navigate(href, params, replace:)` is a press that goes to the place on both: the runtime's `navigateAddress`, its `[id]` filled from
/// the labelled arguments and the rest the query.
#[test]
fn navigate_is_the_runtimes_navigate_address() {
    let sample = Sample::Views(
        "Text(\"Open\").onPress(navigate(\"/posts/[id]\", id: 42, tab: \"replies\", replace: true))",
    );
    let kotlin = program("navigate", &sample, ".android(26)", bloom_native::Target::KotlinCompose);
    let (files, problems) = bloom_native::kotlin::emit_all(&kotlin);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert!(
        text.contains(
            "so.oxy.bloom.ui.navigateAddress(\"/posts/[id]\", mapOf(\"id\" to 42L, \"tab\" to \"replies\"), replacing = true)"
        ),
        "{text}"
    );
    let swift = program("navigate", &sample, ".iOS(17)", bloom_native::Target::SwiftUI);
    let (files, problems) = bloom_native::swift::emit_all(&swift);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert!(
        text.contains("BloomUI.navigateAddress(\"/posts/[id]\", [(\"id\", 42), (\"tab\", \"replies\")], replacing: true)"),
        "{text}"
    );
    let kt = std::fs::read_to_string(root().join("runtime/android/so/oxy/bloom/ui/Navigation.kt"))
        .expect("Navigation.kt");
    assert!(kt.contains("fun routeHref(") && kt.contains("fun navigateAddress("));
    let sw = std::fs::read_to_string(root().join("runtime/ios/Sources/BloomUI/Nodes/Navigation.swift"))
        .expect("Navigation.swift");
    assert!(sw.contains("public func routeHref(") && sw.contains("public func navigateAddress("));
}
