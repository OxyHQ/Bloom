//! Every composable function the Android build compiles names its applier, so the Compose compiler never infers one.
//!
//! Compose's applier inference (`ComposableTargetAnnotationsTransformer`) gives each unannotated `@Composable` function a scheme
//! that depends on the schemes of the composables it calls, resolved recursively. With nothing named, a whole app is one chain
//! from its root to its leaves: a release compile of Mention overflowed the Kotlin compiler's stack on Linux's 1 MB default
//! (`StackOverflowError` in `compileReleaseKotlin`, 2026-12-11). Named (`@UiComposable`, Compose UI's nodes), a function's scheme
//! is read, not inferred, and the chain stops there. These tests hold the bound: no unnamed top-level composable in the runtime,
//! and none in what the emitter writes for a view (a home-screen widget's views are Glance's, `widgets.rs` holds that).

use std::path::{Path, PathBuf};

const TARGET: &str = "@Composable @androidx.compose.ui.UiComposable";

fn kotlin_files(dir: &Path, out: &mut Vec<PathBuf>) {
    for entry in std::fs::read_dir(dir).unwrap_or_else(|e| panic!("{}: {e}", dir.display())) {
        let path = entry.expect("entry").path();
        if path.is_dir() {
            kotlin_files(&path, out);
        } else if path.extension().is_some_and(|e| e == "kt") {
            out.push(path);
        }
    }
}

/// The top-level composable functions of `text` that name no applier: a line that is `@Composable` alone, then (past other
/// annotations) a `fun`. A `@ReadOnlyComposable` reads and draws nothing, so it needs none.
fn unnamed(text: &str) -> Vec<String> {
    let lines: Vec<&str> = text.lines().collect();
    let mut found = Vec::new();
    for (at, line) in lines.iter().enumerate() {
        if *line != "@Composable" {
            continue;
        }
        let next = lines[at + 1..].iter().find(|l| !l.trim_start().starts_with('@') || l.contains(" fun "));
        let read_only = lines[at + 1..]
            .iter()
            .take_while(|l| l.starts_with('@'))
            .any(|l| l.contains("ReadOnlyComposable"));
        if let Some(next) = next
            && next.contains("fun ")
            && !read_only
        {
            found.push(format!("{}: {}", at + 1, next.trim()));
        }
    }
    found
}

#[test]
fn every_runtime_composable_outside_glance_names_its_applier() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/android/so/oxy/bloom");
    let mut files = Vec::new();
    kotlin_files(&root, &mut files);
    let mut problems = Vec::new();
    let mut named = 0;
    for file in files {
        // Glance's widget subset composes with Glance's applier.
        if file.components().any(|c| c.as_os_str() == "widget") {
            continue;
        }
        let text = std::fs::read_to_string(&file).expect("read");
        named += text.lines().filter(|l| l.starts_with(TARGET)).count();
        for line in unnamed(&text) {
            problems.push(format!("{}:{line}", file.display()));
        }
    }
    assert!(
        problems.is_empty(),
        "composables naming no applier (write `{TARGET}`):\n{}",
        problems.join("\n")
    );
    assert!(named > 300, "the runtime's composables were not found ({named})");
}

#[test]
fn an_emitted_view_names_its_applier() {
    let dir = std::env::temp_dir().join(format!("bloom-native-ui-target-{}", std::process::id()));
    let module = dir.join("Sources/Card");
    std::fs::create_dir_all(&module).expect("dirs");
    std::fs::write(
        dir.join("Package.bloom"),
        "let package = Package(\n  name: \"Card\",\n  platforms: [.android(26)],\n  targets: [.module(\"Card\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("Card.bloom"),
        "public struct Card: View {\n  let title: String\n  public var body: some View {\n    VStack {\n      Label(title: title)\n      Text(title)\n    }\n  }\n}\n\nstruct Label: View {\n  let title: String\n  var body: some View {\n    Text(title)\n  }\n}\n",
    )
    .expect("source");
    let program = bloom_native::load(&dir)
        .unwrap_or_else(|p| panic!("{}", p.iter().map(|p| p.message.clone()).collect::<Vec<_>>().join("\n")));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.into_iter().map(|f| f.text).collect();
    for view in ["Card(", "Label("] {
        let at = text.find(&format!("fun {view}")).unwrap_or_else(|| panic!("no {view}\n{text}"));
        let head = text[..at].lines().rev().find(|l| l.starts_with('@')).unwrap_or_default();
        assert_eq!(head, TARGET, "{view}\n{text}");
    }
    assert!(unnamed(&text).is_empty(), "{:?}\n{text}", unnamed(&text));
    let _ = std::fs::remove_dir_all(&dir);
}
